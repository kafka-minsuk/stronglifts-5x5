/**
 * Google Sheets workout logger via Google Apps Script Web App webhook.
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

/**
 * Send a completed session to the user's Google Apps Script Web App.
 * @param {string} webhookUrl
 * @param {string} passcode
 * @param {import('./domain.js').SessionRecord} record
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function syncSessionToSheets(webhookUrl, passcode, record) {
  const url = String(webhookUrl || '').trim();
  if (!url) {
    return { ok: false, message: 'Google Sheets Web App URL not configured.' };
  }

  const payload = {
    action: 'log_session',
    passcode,
    sessionId: record.id,
    rows: buildSheetRows(record),
  };

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });

    const text = await res.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Apps Script may return HTML on auth/URL errors
    }

    if (!res.ok || (parsed && parsed.ok === false)) {
      return {
        ok: false,
        message: parsed?.error || `Sync failed (HTTP ${res.status})`,
      };
    }

    return {
      ok: true,
      message: parsed?.message || 'Synced to Google Sheets',
    };
  } catch (err) {
    return {
      ok: false,
      message: err?.message || 'Network error while syncing to Google Sheets',
    };
  }
}

/**
 * Verify connectivity & passcode with the deployed Google Apps Script Web App.
 * @param {string} webhookUrl
 * @param {string} passcode
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function testSheetsConnection(webhookUrl, passcode) {
  const url = String(webhookUrl || '').trim();
  if (!url) {
    return { ok: false, message: 'Enter your Google Apps Script Web App URL first.' };
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'ping', passcode }),
    });
    const text = await res.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Ignore parse error
    }
    if (!res.ok || !parsed?.ok) {
      return {
        ok: false,
        message: parsed?.error || `Connection failed (HTTP ${res.status})`,
      };
    }
    return { ok: true, message: parsed.message || 'Connected to Google Sheets!' };
  } catch (err) {
    return { ok: false, message: err?.message || 'Could not reach webhook URL.' };
  }
}

/**
 * Pull all workout rows from the Google Sheet for two-way restore.
 * @param {string} webhookUrl
 * @param {string} passcode
 * @returns {Promise<{ ok: boolean, rows: any[], message: string }>}
 */
export async function pullHistoryFromSheets(webhookUrl, passcode) {
  const url = String(webhookUrl || '').trim();
  if (!url) {
    return { ok: false, rows: [], message: 'Google Sheets Web App URL not configured.' };
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'pull_history', passcode }),
    });
    const text = await res.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Ignore parse error
    }
    if (!res.ok || !parsed?.ok || !Array.isArray(parsed.rows)) {
      return {
        ok: false,
        rows: [],
        message: parsed?.error || `Restore failed (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      rows: parsed.rows,
      message: `Restored ${parsed.rows.length} rows from Google Sheets`,
    };
  } catch (err) {
    return {
      ok: false,
      rows: [],
      message: err?.message || 'Network error while restoring from Google Sheets',
    };
  }
}
