/**
 * Google Apps Script — Multi-User 5x5 StrongLift Master Auth & Sheet Router
 *
 * Uses a private "5x5 StrongLift Accounts" Google Sheet (Users tab) to authenticate
 * users with salted SHA-256 passwords, issue signed 30-day HMAC-SHA256 session tokens,
 * and route every workout log / history pull strictly to that account's own spreadsheet.
 *
 * Adding a new user (10 seconds):
 * 1. Open "5x5 StrongLift Accounts" -> Users tab.
 * 2. Add a row: Username (col A), temporary Initial Password (col B),
 *    their Google Sheet URL (col F, shared with this Google account as Editor),
 *    and TRUE (col H).
 * 3. On their first login, Initial Password is automatically salted, hashed into
 *    cols C & D, and cleared from col B.
 */

const DEFAULT_ACCOUNTS_SPREADSHEET_ID =
  '1wi8G3EiHps8sT0zw9gU4gSav8Jd-Rh5nb7qrKGt3Gho';
const USERS_TAB_NAME = 'Users';
const WORKOUTS_TAB_NAME = 'Workouts';
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const HEADERS = [
  'Date',
  'Time',
  'Duration (min)',
  'Exercise',
  'Mode',
  'Weight (lb)',
  'Target Reps',
  'Set 1',
  'Set 2',
  'Set 3',
  'Set 4',
  'Set 5',
  'Total Reps',
  'Result',
  'Next Weight (lb)',
  'Weight Delta (lb)',
  'Session ID',
  'Notes',
];

function bytesToHex(bytes) {
  return bytes
    .map(function (b) {
      const v = b < 0 ? b + 256 : b;
      return (v < 16 ? '0' : '') + v.toString(16);
    })
    .join('');
}

function sha256Hex(text) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(text || ''),
    Utilities.Charset.UTF_8
  );
  return bytesToHex(bytes);
}

function hmacSha256Hex(message, secret) {
  const bytes = Utilities.computeHmacSha256Signature(
    String(message || ''),
    String(secret || ''),
    Utilities.Charset.UTF_8
  );
  return bytesToHex(bytes);
}

function constantTimeEquals(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function getSigningSecret() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('TOKEN_SECRET');
  if (!secret) {
    secret =
      Utilities.getUuid() +
      '-' +
      Utilities.getUuid() +
      '-' +
      String(Date.now());
    props.setProperty('TOKEN_SECRET', secret);
  }
  return secret;
}

function issueToken(username) {
  const payloadObj = {
    u: String(username).toLowerCase(),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const payloadB64 = Utilities.base64EncodeWebSafe(JSON.stringify(payloadObj));
  const sig = hmacSha256Hex(payloadB64, getSigningSecret());
  return payloadB64 + '.' + sig;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') {
    return { ok: false, error: 'Missing session token' };
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { ok: false, error: 'Invalid session token' };
  }
  const payloadB64 = parts[0];
  const sig = parts[1];
  const expected = hmacSha256Hex(payloadB64, getSigningSecret());
  if (!constantTimeEquals(sig, expected)) {
    return { ok: false, error: 'Invalid session token' };
  }
  try {
    const decoded = Utilities.newBlob(
      Utilities.base64DecodeWebSafe(payloadB64)
    ).getDataAsString();
    const obj = JSON.parse(decoded);
    if (!obj || !obj.u || !obj.exp || Date.now() > Number(obj.exp)) {
      return { ok: false, error: 'Session expired. Please sign in again.' };
    }
    return { ok: true, username: String(obj.u).toLowerCase() };
  } catch (err) {
    return { ok: false, error: 'Corrupt session token' };
  }
}

function getAccountsSheet() {
  const props = PropertiesService.getScriptProperties();
  const id =
    props.getProperty('ACCOUNTS_SPREADSHEET_ID') ||
    DEFAULT_ACCOUNTS_SPREADSHEET_ID;
  const ss = SpreadsheetApp.openById(id);
  const sheet = ss.getSheetByName(USERS_TAB_NAME);
  if (!sheet) {
    throw new Error('Users tab not found in accounts spreadsheet.');
  }
  return sheet;
}

function extractSpreadsheetId(idOrUrl) {
  const raw = String(idOrUrl || '').trim();
  if (!raw) return '';
  const match = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  return raw;
}

function findUserRow(username) {
  const needle = String(username || '').trim().toLowerCase();
  if (!needle) return null;

  const sheet = getAccountsSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;

  const data = sheet.getRange(2, 1, lastRow - 1, 8).getValues();
  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    const rowUser = String(row[0] || '').trim().toLowerCase();
    if (rowUser === needle) {
      const spreadsheetId =
        extractSpreadsheetId(row[4]) || extractSpreadsheetId(row[5]);
      const sheetUrl =
        String(row[5] || '').trim() ||
        (spreadsheetId
          ? 'https://docs.google.com/spreadsheets/d/' + spreadsheetId + '/edit'
          : '');
      const activeRaw = String(row[7] === undefined ? 'TRUE' : row[7])
        .trim()
        .toUpperCase();
      return {
        sheet: sheet,
        rowNumber: i + 2,
        username: rowUser,
        initialPassword: String(row[1] || ''),
        salt: String(row[2] || '').trim(),
        passwordHash: String(row[3] || '').trim().toLowerCase(),
        spreadsheetId: spreadsheetId,
        sheetUrl: sheetUrl,
        active: activeRaw !== 'FALSE',
      };
    }
  }
  return null;
}

function verifyAndMigratePassword(user, password) {
  const pwd = String(password || '');
  if (!pwd) return false;

  if (user.passwordHash) {
    const computed = sha256Hex(user.salt + pwd);
    return constantTimeEquals(computed, user.passwordHash);
  }

  // First-time login with temporary Initial Password in col B -> hash & wipe col B
  if (user.initialPassword && constantTimeEquals(pwd, user.initialPassword)) {
    const newSalt = sha256Hex(Utilities.getUuid() + String(Date.now())).slice(0, 24);
    const newHash = sha256Hex(newSalt + pwd);
    user.sheet.getRange(user.rowNumber, 2, 1, 3).setValues([['', newSalt, newHash]]);
    if (user.spreadsheetId && !user.sheet.getRange(user.rowNumber, 5).getValue()) {
      user.sheet.getRange(user.rowNumber, 5).setValue(user.spreadsheetId);
    }
    return true;
  }

  return false;
}

function openUserWorkoutsSheet(user) {
  if (!user.spreadsheetId) {
    throw new Error('No Google Sheet linked to account "' + user.username + '".');
  }
  const ss = SpreadsheetApp.openById(user.spreadsheetId);
  let sheet = ss.getSheetByName(WORKOUTS_TAB_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(WORKOUTS_TAB_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  } else if (sheet.getLastColumn() < HEADERS.length) {
    sheet.getRange(1, HEADERS.length).setValue('Notes').setFontWeight('bold');
  }
  return { ss: ss, sheet: sheet };
}

function formatCellDate(val, tz) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
  }
  return String(val || '');
}

function formatCellTime(val, tz) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, tz, 'HH:mm:ss');
  }
  return String(val || '');
}

function readWorkoutRows(ss, sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  const tz = ss.getSpreadsheetTimeZone() || Session.getScriptTimeZone();
  const raw = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
  return raw
    .filter(function (r) {
      return String(r[3] || '').trim() !== '';
    })
    .map(function (r) {
      return {
        date: formatCellDate(r[0], tz),
        time: formatCellTime(r[1], tz),
        durationMin: r[2],
        exercise: String(r[3] || ''),
        mode: String(r[4] || ''),
        weightLb: r[5],
        targetReps: r[6],
        set1: r[7],
        set2: r[8],
        set3: r[9],
        set4: r[10],
        set5: r[11],
        totalReps: r[12],
        result: String(r[13] || ''),
        nextWeightLb: r[14],
        weightDeltaLb: r[15],
        sessionId: String(r[16] || ''),
        notes: String(r[17] || ''),
      };
    });
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function requireAuthenticatedUser(payload) {
  const auth = verifyToken(payload.token);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }
  const user = findUserRow(auth.username);
  if (!user || !user.active) {
    return { ok: false, error: 'Account disabled or not found.' };
  }
  return { ok: true, user: user };
}

function doPost(e) {
  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(raw);
    const action = String(payload.action || '');

    if (action === 'login') {
      const user = findUserRow(payload.username);
      if (!user || !user.active || !verifyAndMigratePassword(user, payload.password)) {
        return jsonResponse({ ok: false, error: 'Invalid username or password.' });
      }
      const opened = openUserWorkoutsSheet(user);
      const rows = readWorkoutRows(opened.ss, opened.sheet);
      const token = issueToken(user.username);
      return jsonResponse({
        ok: true,
        token: token,
        username: user.username,
        sheetUrl: user.sheetUrl,
        sheetTitle: opened.ss.getName(),
        rows: rows,
      });
    }

    const authResult = requireAuthenticatedUser(payload);
    if (!authResult.ok) {
      return jsonResponse({ ok: false, error: authResult.error });
    }
    const user = authResult.user;

    if (action === 'change_password') {
      const currentPwd = String(payload.currentPassword || '');
      const newPwd = String(payload.newPassword || '');
      if (newPwd.length < 4) {
        return jsonResponse({ ok: false, error: 'New password must be at least 4 characters.' });
      }
      if (!verifyAndMigratePassword(user, currentPwd)) {
        return jsonResponse({ ok: false, error: 'Current password is incorrect.' });
      }
      const newSalt = sha256Hex(Utilities.getUuid() + String(Date.now())).slice(0, 24);
      const newHash = sha256Hex(newSalt + newPwd);
      user.sheet.getRange(user.rowNumber, 2, 1, 3).setValues([['', newSalt, newHash]]);
      return jsonResponse({
        ok: true,
        token: issueToken(user.username),
        message: 'Password updated',
      });
    }

    const opened = openUserWorkoutsSheet(user);

    if (action === 'ping') {
      return jsonResponse({
        ok: true,
        username: user.username,
        sheetUrl: user.sheetUrl,
        message: 'Connected to "' + opened.ss.getName() + '" (' + user.username + ')',
      });
    }

    if (action === 'pull_history') {
      const rows = readWorkoutRows(opened.ss, opened.sheet);
      return jsonResponse({
        ok: true,
        username: user.username,
        sheetUrl: user.sheetUrl,
        rows: rows,
      });
    }

    if (action === 'log_session' && Array.isArray(payload.rows)) {
      const sheet = opened.sheet;
      const sessionId = String(payload.sessionId || '');
      const sessionIdCol = 17;
      if (sessionId && sheet.getLastRow() > 1) {
        const existingIds = sheet
          .getRange(2, sessionIdCol, sheet.getLastRow() - 1, 1)
          .getValues()
          .flat();
        if (existingIds.includes(sessionId)) {
          return jsonResponse({ ok: true, message: 'Session already logged (deduplicated)' });
        }
      }

      const values = payload.rows.map(function (r) {
        return [
          r.date || '',
          r.time || '',
          r.durationMin || '',
          r.exercise || '',
          r.mode || '',
          r.weightLb !== undefined ? r.weightLb : '',
          r.targetReps !== undefined ? r.targetReps : '',
          r.set1 !== undefined ? r.set1 : '',
          r.set2 !== undefined ? r.set2 : '',
          r.set3 !== undefined ? r.set3 : '',
          r.set4 !== undefined ? r.set4 : '',
          r.set5 !== undefined ? r.set5 : '',
          r.totalReps !== undefined ? r.totalReps : '',
          r.result || '',
          r.nextWeightLb !== undefined ? r.nextWeightLb : '',
          r.weightDeltaLb !== undefined ? r.weightDeltaLb : '',
          r.sessionId || sessionId,
          r.notes || '',
        ];
      });

      if (values.length > 0) {
        sheet
          .getRange(sheet.getLastRow() + 1, 1, values.length, HEADERS.length)
          .setValues(values);
      }

      return jsonResponse({
        ok: true,
        message: 'Logged ' + values.length + ' exercise rows to "' + opened.ss.getName() + '"',
      });
    }

    return jsonResponse({ ok: false, error: 'Unsupported action' });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}
