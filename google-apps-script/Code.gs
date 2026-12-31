/**
 * Google Apps Script — Personal 5x5 StrongLift Workout Logger
 *
 * SETUP (1 minute):
 * 1. Open your personal Google Sheet (or create a new one at https://sheets.new).
 * 2. Go to Extensions -> Apps Script.
 * 3. Paste this entire file into Code.gs and click Save.
 * 4. Click Deploy -> New deployment -> Select type: Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Authorize when prompted, copy the Web App URL (https://script.google.com/macros/s/.../exec),
 *    and paste it into the 5x5 app under Settings -> Google Sheets Sync.
 */

const SHEET_NAME = 'Workouts';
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

const EXPECTED_PASSCODE_HASH =
  'b52302c051b87a50e339f8831de8f5c788ac8977a201295a7eeace467a6c27ae';

function sha256Hex(text) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(text || ''),
    Utilities.Charset.UTF_8
  );
  return bytes
    .map(function (b) {
      const v = b < 0 ? b + 256 : b;
      return (v < 16 ? '0' : '') + v.toString(16);
    })
    .join('');
}

function isAuthorized(passcode) {
  const props = PropertiesService.getScriptProperties();
  const customPasscode = props.getProperty('PASSCODE');
  if (customPasscode) {
    return String(passcode || '') === customPasscode;
  }
  return sha256Hex(String(passcode || '').trim()) === EXPECTED_PASSCODE_HASH;
}

function getOrCreateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  } else if (sheet.getLastColumn() < HEADERS.length) {
    sheet.getRange(1, HEADERS.length).setValue('Notes').setFontWeight('bold');
  }
  return sheet;
}

function formatCellDate(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(val || '');
}

function formatCellTime(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'HH:mm:ss');
  }
  return String(val || '');
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function doPost(e) {
  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(raw);

    if (!payload.passcode || !isAuthorized(payload.passcode)) {
      return jsonResponse({ ok: false, error: 'Unauthorized: invalid passcode' });
    }

    const sheet = getOrCreateSheet();

    if (payload.action === 'ping') {
      return jsonResponse({
        ok: true,
        message: 'Connected to sheet "' + sheet.getName() + '"',
      });
    }

    if (payload.action === 'pull_history') {
      const lastRow = sheet.getLastRow();
      if (lastRow <= 1) {
        return jsonResponse({ ok: true, rows: [] });
      }
      const raw = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
      const rows = raw
        .filter(function (r) {
          return String(r[3] || '').trim() !== '';
        })
        .map(function (r) {
          return {
            date: formatCellDate(r[0]),
            time: formatCellTime(r[1]),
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
      return jsonResponse({ ok: true, rows: rows });
    }

    if (payload.action === 'log_session' && Array.isArray(payload.rows)) {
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
        message: 'Logged ' + values.length + ' exercise rows to Google Sheets',
      });
    }

    return jsonResponse({ ok: false, error: 'Unsupported action' });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}
