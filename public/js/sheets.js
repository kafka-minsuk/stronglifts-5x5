/**
 * Multi-user Google Sheets API client via Master Google Apps Script Web App.
 * Uses text/plain POST to avoid CORS preflight failures on Google Apps Script.
 */

/**
 * Format a completed SessionRecord into flat spreadsheet rows with date & time.
 * @param {import('./domain.js').SessionRecord} record
 */
export function buildSheetRows(record) {
  const finished = new Date(record.finishedAt);
  const dateStr = [
    finished.getFullYear(),
    String(finished.getMonth() + 1).padStart(2, '0'),
    String(finished.getDate()).padStart(2, '0'),
  ].join('-');
  const timeStr = [
    String(finished.getHours()).padStart(2, '0'),
    String(finished.getMinutes()).padStart(2, '0'),
    String(finished.getSeconds()).padStart(2, '0'),
  ].join(':');
  const durationMin = Math.max(
    1,
    Math.round((record.finishedAt - record.startedAt) / 60000)
  );

  return record.exercises.map((ex) => {
    const totalReps = ex.sets.reduce((sum, r) => sum + (typeof r === 'number' ? r : 0), 0);
    return {
      sessionId: record.id,
      date: dateStr,
      time: timeStr,
      isoTimestamp: finished.toISOString(),
      durationMin,
      exercise: ex.name,
      mode: ex.mode === 'bodyweight_reps' ? 'Rep Goal' : 'Weighted',
      weightLb: ex.mode === 'bodyweight_reps' ? '' : ex.weight ?? '',
      targetReps: ex.targetReps,
      set1: ex.sets[0] ?? '',
      set2: ex.sets[1] ?? '',
      set3: ex.sets[2] ?? '',
      set4: ex.sets[3] ?? '',
      set5: ex.sets[4] ?? '',
      totalReps,
      result: ex.succeeded ? 'Success' : 'Failed',
      nextWeightLb: ex.mode === 'bodyweight_reps' ? '' : ex.nextWeight ?? '',
      weightDeltaLb: ex.mode === 'bodyweight_reps' ? '' : ex.weightDelta ?? 0,
      notes: record.notes || '',
    };
  });
}

async function postJson(url, body) {
  const cleanUrl = String(url || '').trim();
  if (!cleanUrl) {
    return { ok: false, error: 'Google Apps Script URL not configured.' };
  }
  try {
    const res = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Apps Script may return HTML on unexpected errors
    }
    if (!res.ok || !parsed) {
      return { ok: false, error: parsed?.error || `Request failed (HTTP ${res.status})` };
    }
    return parsed;
  } catch (err) {
    return { ok: false, error: err?.message || 'Network error contacting server.' };
  }
}

/**
 * Sign in with username + password via Master Apps Script.
 * Returns HMAC token, that account's personal Sheet URL, and its workout rows.
 */
export async function loginAccount(webhookUrl, username, password) {
  const res = await postJson(webhookUrl, {
    action: 'login',
    username: String(username || '').trim(),
    password: String(password || ''),
  });
  if (!res.ok) {
    return { ok: false, message: res.error || 'Invalid username or password.' };
  }
  return {
    ok: true,
    token: res.token,
    username: res.username,
    sheetUrl: res.sheetUrl || '',
    sheetTitle: res.sheetTitle || '',
    rows: Array.isArray(res.rows) ? res.rows : [],
  };
}

/**
 * Send a completed session to the authenticated user's linked Google Sheet.
 */
export async function syncSessionToSheets(webhookUrl, token, record) {
  const res = await postJson(webhookUrl, {
    action: 'log_session',
    token,
    sessionId: record.id,
    rows: buildSheetRows(record),
  });
  if (!res.ok) {
    return { ok: false, message: res.error || 'Sync failed' };
  }
  return { ok: true, message: res.message || 'Synced to Google Sheets' };
}

/**
 * Verify connectivity & token with the user's linked Google Sheet.
 */
export async function testSheetsConnection(webhookUrl, token) {
  const res = await postJson(webhookUrl, { action: 'ping', token });
  if (!res.ok) {
    return { ok: false, message: res.error || 'Connection failed' };
  }
  return {
    ok: true,
    sheetUrl: res.sheetUrl || '',
    message: res.message || 'Connected to Google Sheets!',
  };
}

/**
 * Pull all workout rows from the authenticated user's linked Google Sheet.
 */
export async function pullHistoryFromSheets(webhookUrl, token) {
  const res = await postJson(webhookUrl, { action: 'pull_history', token });
  if (!res.ok || !Array.isArray(res.rows)) {
    return { ok: false, rows: [], message: res.error || 'Restore failed' };
  }
  return {
    ok: true,
    rows: res.rows,
    sheetUrl: res.sheetUrl || '',
    message: `Restored ${res.rows.length} rows from Google Sheets`,
  };
}

/**
 * Change password for the currently authenticated user.
 */
export async function changeAccountPassword(webhookUrl, token, currentPassword, newPassword) {
  const res = await postJson(webhookUrl, {
    action: 'change_password',
    token,
    currentPassword,
    newPassword,
  });
  if (!res.ok) {
    return { ok: false, message: res.error || 'Could not update password.' };
  }
  return {
    ok: true,
    token: res.token,
    message: res.message || 'Password updated',
  };
}
