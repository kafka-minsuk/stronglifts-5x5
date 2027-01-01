import {
  addExercise,
  adjustTimer,
  applyDeload,
  applyPulledSheetData,
  buildMonthCalendar,
  calculatePlatesPerSide,
  calculateWarmupSets,
  cancelSession,
  computeDeloadWeight,
  deleteExercise,
  deleteHistoryRecord,
  DEFAULT_SHEETS_WEBHOOK_URL,
  DELOAD_STRIKE_THRESHOLD,
  dismissTimer,
  finishSession,
  formatClock,
  formatWeight,
  isExerciseConfigured,
  isExerciseSucceeded,
  moveActiveExercise,
  moveExercise,
  setRecordSyncStatus,
  startManualTimer,
  startSession,
  tapSet,
  toLocalDateKey,
  updateActiveExerciseTarget,
  updateActiveSessionNotes,
  updateExercise,
  updateSettings,
} from './domain.js';
import {
  changeAccountPassword,
  loginAccount,
  pullHistoryFromSheets,
  syncSessionToSheets,
  testSheetsConnection,
} from './sheets.js';

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateHeading(ts) {
  return new Date(ts).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatTimeOfDay(ts) {
  return new Date(ts).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatDuration(startMs, endMs) {
  const secs = Math.max(0, Math.round((endMs - startMs) / 1000));
  const mins = Math.floor(secs / 60);
  if (mins < 1) return `${secs}s`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return hrs > 0 ? `${hrs}h ${remMins}m` : `${mins}m`;
}

function getCircleClass(reps, targetReps) {
  if (reps === null) return 'empty';
  if (reps >= targetReps) return 'success';
  if (reps > 0) return 'partial';
  return 'zero';
}

function getPlateChipClass(plate) {
  if (plate === 45) return 'plate-45';
  if (plate === 25) return 'plate-25';
  if (plate === 10) return 'plate-10';
  if (plate === 5) return 'plate-5';
  return 'plate-micro';
}

function renderPlateStrip(weightLb, settings) {
  const calc = calculatePlatesPerSide(weightLb, settings.barWeightLb, settings.hasMicroPlates);
  if (!calc) return '';
  const barLabel = Math.abs(settings.barWeightLb - 44.1) < 0.05 ? '20kg bar' : `${settings.barWeightLb}lb bar`;

  if (calc.barOnly) {
    return `
      <div class="plate-strip">
        <span class="plate-strip-label">${escapeHtml(barLabel)} only</span>
        <span class="plate-chips"><span class="plate-chip">0 lb / side</span></span>
      </div>
    `;
  }

  const perSideFormatted = Number.isInteger(calc.perSideLb)
    ? String(calc.perSideLb)
    : calc.perSideLb.toFixed(2).replace(/0$/, '');

  const chips = calc.plates
    .map((p) => `<span class="plate-chip ${getPlateChipClass(p)}">${p}</span>`)
    .join('');

  const rem = calc.remainderLb
    ? `<span class="plate-chip plate-micro">+${calc.remainderLb}</span>`
    : '';

  return `
    <div class="plate-strip">
      <span class="plate-strip-label">${escapeHtml(barLabel)} · Each side: <strong>${perSideFormatted} lb</strong></span>
      <span class="plate-chips">${chips}${rem}</span>
    </div>
  `;
}

function renderWarmupBox(ex, settings) {
  const warmups = calculateWarmupSets(
    ex.weight,
    settings.barWeightLb,
    ex.incrementLb,
    settings.hasMicroPlates
  );
  if (warmups.length === 0) return '';

  const rows = warmups
    .map((w) => {
      const sideText = w.platesCalc?.barOnly
        ? 'Empty bar'
        : w.platesCalc?.plates?.length
          ? `${w.platesCalc.plates.join(' + ')} lb / side`
          : 'Empty bar';
      return `
        <div class="warmup-row">
          <span><strong>${escapeHtml(w.label)}</strong> · ${escapeHtml(formatWeight(w.weightLb))}</span>
          <span style="color:var(--text-secondary);">${escapeHtml(sideText)}</span>
        </div>
      `;
    })
    .join('');

  return `
    <details class="warmup-box">
      <summary>
        <span>Warmup Sets (${warmups.length})</span>
        <span>Tap to expand ▾</span>
      </summary>
      <div class="warmup-list">${rows}</div>
    </details>
  `;
}

const ICONS = {
  calendar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
  workout: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 6.5h11M6.5 17.5h11M4 9v6M20 9v6M7 4v16M17 4v16"/></svg>`,
  history: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>`,
  settings: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  edit: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>`,
  timer: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5"/><path d="M9 2h6"/></svg>`,
};

/**
 * UI controller. Owns only ephemeral view state (active tab, open modal, picker draft).
 * All persistent workout state lives strictly in AppStore.
 */
export class AppUI {
  /**
   * @param {import('./store.js').AppStore} store
   * @param {import('./audio.js').BeepAudio} audio
   * @param {import('./auth.js').AuthStore} auth
   */
  constructor(store, audio, auth) {
    this.store = store;
    this.audio = audio;
    this.auth = auth;
    const now = new Date();
    this.calYear = now.getFullYear();
    this.calMonth = now.getMonth();
    this.tab = this.store.getState().activeSession ? 'workout' : 'calendar';
    /** @type {null | { type: 'start-picker' | 'edit-exercise' | 'add-exercise' | 'quick-target' | 'session-summary' | 'day-detail' | 'change-password' | 'import-json', payload?: any }} */
    this.modal = null;
    this.pickerDraft = null;
    this.lastTappedKey = null;
    this.lockError = '';
    this.lockUsernameDraft = '';
    this.loginBusy = false;
    this._suppressNextRender = false;

    this.$lockScreen = document.getElementById('lock-screen');
    this.$appShell = document.getElementById('app-shell');
    this.$header = document.getElementById('app-header');
    this.$main = document.getElementById('app-main');
    this.$timerDock = document.getElementById('timer-dock');
    this.$tabBar = document.getElementById('tab-bar');
    this.$modalRoot = document.getElementById('modal-root');
    this.$toastRoot = document.getElementById('toast-root');

    this._bindGlobalEvents();
    this.store.subscribe(() => {
      if (this._suppressNextRender) {
        this._suppressNextRender = false;
        return;
      }
      this.render();
    });
    this.render();
  }

  _bindGlobalEvents() {
    document.addEventListener('click', (e) => {
      const target = /** @type {HTMLElement | null} */ (e.target);
      const btn = target?.closest('[data-action]');
      if (!btn) {
        if (target === this.$modalRoot) {
          this.closeModal();
        }
        return;
      }

      const action = btn.getAttribute('data-action');
      // Synchronously unlock iOS Safari audio on taps (skip redundant unlock right before Test Beep)
      if (action !== 'setting-test-beep') {
        this.audio.unlock();
      }
      this._handleAction(action, btn);
    });

    document.addEventListener('input', (e) => {
      const target = /** @type {HTMLInputElement | null} */ (e.target);
      if (!target) return;
      if (target.getAttribute('data-role') === 'session-notes') {
        this._suppressNextRender = true;
        this.store.update((s) => updateActiveSessionNotes(s, target.value));
        return;
      }
      const draftField = target.getAttribute('data-picker-field');
      const exId = target.getAttribute('data-exercise-id');
      if (draftField && exId && this.pickerDraft) {
        const entry = this.pickerDraft.drafts.get(exId) || { weight: '', targetReps: '' };
        entry[draftField] = target.value;
        this.pickerDraft.drafts.set(exId, entry);
        this.pickerDraft.error = '';
        const errEl = this.$modalRoot.querySelector('.js-picker-error');
        if (errEl) errEl.textContent = '';
      }
    });

    document.addEventListener('submit', (e) => {
      const form = /** @type {HTMLFormElement | null} */ (e.target);
      if (!form) return;
      const formName = form.getAttribute('data-form');
      if (!formName) return;
      e.preventDefault();
      this.audio.unlock();
      this._handleFormSubmit(formName, form);
    });

    document.addEventListener('change', (e) => {
      const target = /** @type {HTMLSelectElement | null} */ (e.target);
      if (target?.getAttribute('data-role') === 'exercise-mode-select') {
        const isBodyweight = target.value === 'bodyweight_reps';
        const weightedFields = this.$modalRoot.querySelectorAll('.js-weighted-only');
        weightedFields.forEach((el) => el.classList.toggle('hidden', isBodyweight));
      }
    });
  }

  toast(message) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    this.$toastRoot.appendChild(el);
    window.setTimeout(() => el.remove(), 2600);
  }

  openModal(modal) {
    this.modal = modal;
    this.renderModal();
  }

  closeModal() {
    this.modal = null;
    this.pickerDraft = null;
    this.renderModal();
  }

  _initPickerDraft() {
    const state = this.store.getState();
    const validLast = state.lastSelectedIds.filter((id) =>
      state.exercises.some((ex) => ex.id === id)
    );
    const selectedIds = new Set(
      validLast.length > 0 ? validLast : state.exercises.map((e) => e.id)
    );
    const drafts = new Map();
    for (const ex of state.exercises) {
      drafts.set(ex.id, {
        weight: ex.currentWeight !== null ? String(ex.currentWeight) : '',
        targetReps: ex.targetReps !== null ? String(ex.targetReps) : '',
      });
    }
    this.pickerDraft = { selectedIds, drafts, error: '' };
  }

  _handleAction(action, el) {
    const state = this.store.getState();

    switch (action) {
      case 'switch-tab': {
        this.tab = el.getAttribute('data-tab') || 'calendar';
        this.render();
        break;
      }

      case 'cal-prev-month': {
        this.calMonth--;
        if (this.calMonth < 0) {
          this.calMonth = 11;
          this.calYear--;
        }
        this.render();
        break;
      }

      case 'cal-next-month': {
        this.calMonth++;
        if (this.calMonth > 11) {
          this.calMonth = 0;
          this.calYear++;
        }
        this.render();
        break;
      }

      case 'cal-today': {
        const now = new Date();
        this.calYear = now.getFullYear();
        this.calMonth = now.getMonth();
        this.render();
        break;
      }

      case 'cal-select-month': {
        const m = Number(el.getAttribute('data-month'));
        if (Number.isInteger(m) && m >= 0 && m <= 11) {
          this.calMonth = m;
          this.render();
        }
        break;
      }

      case 'cal-open-day': {
        const dateKey = el.getAttribute('data-date');
        if (!dateKey) return;
        const sessions = state.history.filter(
          (rec) => toLocalDateKey(rec.finishedAt) === dateKey
        );
        if (sessions.length > 0) {
          this.openModal({ type: 'day-detail', payload: { dateKey, sessions } });
        }
        break;
      }

      case 'resume-workout': {
        this.tab = 'workout';
        this.render();
        break;
      }

      case 'open-start-picker': {
        this._initPickerDraft();
        this.openModal({ type: 'start-picker' });
        break;
      }

      case 'toggle-picker-exercise': {
        if (!this.pickerDraft) return;
        const exId = el.getAttribute('data-exercise-id');
        if (!exId) return;
        if (this.pickerDraft.selectedIds.has(exId)) {
          this.pickerDraft.selectedIds.delete(exId);
        } else {
          this.pickerDraft.selectedIds.add(exId);
        }
        this.pickerDraft.error = '';
        this.renderModal();
        break;
      }

      case 'picker-select-all': {
        if (!this.pickerDraft) return;
        const allIds = state.exercises.map((e) => e.id);
        const allSelected = allIds.every((id) => this.pickerDraft.selectedIds.has(id));
        this.pickerDraft.selectedIds = allSelected ? new Set() : new Set(allIds);
        this.pickerDraft.error = '';
        this.renderModal();
        break;
      }

      case 'confirm-start-session': {
        this._submitStartSession();
        break;
      }

      case 'tap-set': {
        const exId = el.getAttribute('data-exercise-id');
        const setIdx = Number(el.getAttribute('data-set-index'));
        if (!exId || Number.isNaN(setIdx)) return;
        this.lastTappedKey = `${exId}:${setIdx}`;
        let startedTimer = false;
        this.store.update((s) => {
          const res = tapSet(s, exId, setIdx, Date.now());
          startedTimer = res.timerStarted;
          return res.state;
        });
        if (startedTimer) {
          this.updateTimerDockFromState();
        }
        break;
      }

      case 'open-quick-target': {
        const exId = el.getAttribute('data-exercise-id');
        if (!exId) return;
        this.openModal({ type: 'quick-target', payload: { exerciseId: exId } });
        break;
      }

      case 'open-edit-exercise': {
        const exId = el.getAttribute('data-exercise-id');
        if (!exId) return;
        this.openModal({ type: 'edit-exercise', payload: { exerciseId: exId } });
        break;
      }

      case 'open-add-exercise': {
        this.openModal({ type: 'add-exercise' });
        break;
      }

      case 'delete-exercise': {
        const exId = el.getAttribute('data-exercise-id');
        if (!exId) return;
        try {
          this.store.update((s) => deleteExercise(s, exId));
          this.closeModal();
          this.toast('Exercise removed');
        } catch (err) {
          this.toast(err.message);
        }
        break;
      }

      case 'move-exercise': {
        const exId = el.getAttribute('data-exercise-id');
        const dir = Number(el.getAttribute('data-dir'));
        if (!exId || (dir !== -1 && dir !== 1)) return;
        this.store.update((s) => moveExercise(s, exId, dir));
        break;
      }

      case 'move-active-exercise': {
        const exId = el.getAttribute('data-exercise-id');
        const dir = Number(el.getAttribute('data-dir'));
        if (!exId || (dir !== -1 && dir !== 1)) return;
        this.store.update((s) => moveActiveExercise(s, exId, dir));
        break;
      }

      case 'finish-session': {
        let finishedRecord = null;
        this.store.update((s) => {
          const res = finishSession(s, Date.now());
          finishedRecord = res.record;
          return res.state;
        });
        if (finishedRecord) {
          this.openModal({ type: 'session-summary', payload: { record: finishedRecord } });
          this._syncRecordToSheets(finishedRecord);
        }
        break;
      }

      case 'retry-sheet-sync': {
        const recordId = el.getAttribute('data-record-id');
        const rec = state.history.find((r) => r.id === recordId);
        if (rec) {
          this._syncRecordToSheets(rec, true);
        }
        break;
      }

      case 'test-sheets': {
        this._testSheetsConnection();
        break;
      }

      case 'restore-sheets': {
        this._restoreFromSheets();
        break;
      }

      case 'apply-deload': {
        const exId = el.getAttribute('data-exercise-id');
        if (!exId) return;
        this.store.update((s) => applyDeload(s, exId));
        this.toast('10% deload applied');
        break;
      }

      case 'open-change-password': {
        this.openModal({ type: 'change-password' });
        break;
      }

      case 'lock-app': {
        const prevUser = this.auth.getUsername();
        this.auth.logout();
        this.store.switchUser('');
        this.closeModal();
        this.lockError = '';
        this.lockUsernameDraft = prevUser;
        this.loginBusy = false;
        this.render();
        break;
      }

      case 'cancel-session': {
        if (window.confirm('Discard this workout session without saving?')) {
          this.store.update((s) => cancelSession(s));
          this.toast('Session discarded');
        }
        break;
      }

      case 'start-manual-timer': {
        this.store.update((s) => startManualTimer(s, Date.now()));
        this.updateTimerDockFromState();
        break;
      }

      case 'timer-adjust': {
        const deltaSec = Number(el.getAttribute('data-delta'));
        if (Number.isNaN(deltaSec)) return;
        this.store.update((s) => adjustTimer(s, deltaSec * 1000, Date.now()));
        this.updateTimerDockFromState();
        break;
      }

      case 'timer-restart': {
        this.store.update((s) => startManualTimer(s, Date.now()));
        this.updateTimerDockFromState();
        break;
      }

      case 'timer-dismiss': {
        this.store.update((s) => dismissTimer(s));
        this.updateTimerDockFromState();
        break;
      }

      case 'setting-rest-delta': {
        const delta = Number(el.getAttribute('data-delta'));
        this.store.update((s) =>
          updateSettings(s, { restSeconds: s.settings.restSeconds + delta })
        );
        break;
      }

      case 'setting-rest-preset': {
        const secs = Number(el.getAttribute('data-seconds'));
        this.store.update((s) => updateSettings(s, { restSeconds: secs }));
        break;
      }

      case 'setting-toggle-sound': {
        this.store.update((s) =>
          updateSettings(s, { soundEnabled: !s.settings.soundEnabled })
        );
        break;
      }

      case 'setting-test-beep': {
        this.audio.playStartBeep();
        this.toast('Played start beep');
        break;
      }

      case 'setting-theme': {
        const theme = el.getAttribute('data-theme');
        if (theme === 'light' || theme === 'dark') {
          this.store.update((s) => updateSettings(s, { theme }));
        }
        break;
      }

      case 'setting-bar-weight': {
        const barWeightLb = Number(el.getAttribute('data-bar'));
        if (Number.isFinite(barWeightLb)) {
          this.store.update((s) => updateSettings(s, { barWeightLb }));
        }
        break;
      }

      case 'setting-toggle-micro': {
        this.store.update((s) =>
          updateSettings(s, { hasMicroPlates: !s.settings.hasMicroPlates })
        );
        break;
      }

      case 'delete-history': {
        const recordId = el.getAttribute('data-record-id');
        if (!recordId) return;
        if (window.confirm('Delete this workout from history?')) {
          this.store.update((s) => deleteHistoryRecord(s, recordId));
          this.toast('Workout deleted');
        }
        break;
      }

      case 'export-json': {
        const json = this.store.exportJson();
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `stronglifts-5x5-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        this.toast('Backup exported');
        break;
      }

      case 'open-import-json': {
        this.openModal({ type: 'import-json' });
        break;
      }

      case 'reset-all': {
        if (window.confirm('Reset all exercises, settings, and workout history?')) {
          this.store.resetAll();
          this.toast('App reset to defaults');
        }
        break;
      }

      case 'close-modal': {
        this.closeModal();
        break;
      }
    }
  }

  _submitStartSession() {
    if (!this.pickerDraft) return;
    const state = this.store.getState();
    const selectedIds = state.exercises
      .map((e) => e.id)
      .filter((id) => this.pickerDraft.selectedIds.has(id));

    if (selectedIds.length === 0) {
      this.pickerDraft.error = 'Select at least one exercise for today.';
      this.renderModal();
      return;
    }

    const overrides = {};
    for (const id of selectedIds) {
      const ex = state.exercises.find((e) => e.id === id);
      if (!ex) continue;
      const draft = this.pickerDraft.drafts.get(id) || { weight: '', targetReps: '' };

      const parsedReps = draft.targetReps.trim() === '' ? null : Number(draft.targetReps);
      if (parsedReps === null || !Number.isInteger(parsedReps) || parsedReps < 1) {
        this.pickerDraft.error = `Enter a valid rep goal (>= 1) for ${ex.name}.`;
        this.renderModal();
        return;
      }

      if (ex.mode === 'weighted') {
        const parsedWeight = draft.weight.trim() === '' ? null : Number(draft.weight);
        if (parsedWeight === null || !Number.isFinite(parsedWeight) || parsedWeight < 0) {
          this.pickerDraft.error = `Enter a starting weight (lb) for ${ex.name}.`;
          this.renderModal();
          return;
        }
        overrides[id] = { weight: parsedWeight, targetReps: parsedReps };
      } else {
        overrides[id] = { targetReps: parsedReps };
      }
    }

    try {
      this.store.update((s) => startSession(s, selectedIds, overrides, Date.now()));
      this.closeModal();
      this.tab = 'workout';
      this.render();
    } catch (err) {
      this.pickerDraft.error = err.message;
      this.renderModal();
    }
  }

  async _syncRecordToSheets(record, showFeedback = false) {
    const state = this.store.getState();
    const webhookUrl = state.settings.sheetsWebhookUrl || DEFAULT_SHEETS_WEBHOOK_URL;
    const token = this.auth.getToken();
    if (!webhookUrl || !token) return;

    this.store.update((s) => setRecordSyncStatus(s, record.id, 'pending', ''));
    const result = await syncSessionToSheets(webhookUrl, token, record);
    if (result.ok) {
      this.store.update((s) => setRecordSyncStatus(s, record.id, 'synced', ''));
      this.toast('Synced workout to Google Sheets');
    } else {
      this.store.update((s) => setRecordSyncStatus(s, record.id, 'failed', result.message));
      if (showFeedback) {
        this.toast(result.message);
      }
    }
  }

  async _testSheetsConnection() {
    const state = this.store.getState();
    const webhookUrl = state.settings.sheetsWebhookUrl || DEFAULT_SHEETS_WEBHOOK_URL;
    const result = await testSheetsConnection(webhookUrl, this.auth.getToken());
    if (result.ok && result.sheetUrl) {
      this.auth.updateSheetMeta({ sheetUrl: result.sheetUrl });
    }
    this.toast(result.message);
  }

  async _restoreFromSheets() {
    const state = this.store.getState();
    const webhookUrl = state.settings.sheetsWebhookUrl || DEFAULT_SHEETS_WEBHOOK_URL;
    this.toast('Restoring from Google Sheets...');
    const result = await pullHistoryFromSheets(webhookUrl, this.auth.getToken());
    if (!result.ok) {
      this.toast(result.message);
      return;
    }
    if (result.sheetUrl) {
      this.auth.updateSheetMeta({ sheetUrl: result.sheetUrl });
    }
    let count = 0;
    this.store.update((s) => {
      const merged = applyPulledSheetData(s, result.rows);
      count = merged.importedSessions;
      return merged.state;
    });
    this.toast(`Restored ${count} ${count === 1 ? 'session' : 'sessions'} from Google Sheets`);
  }

  async _submitLogin(username, password) {
    if (this.loginBusy) return;
    const cleanUser = String(username || '').trim();
    const cleanPass = String(password || '');
    this.lockUsernameDraft = cleanUser;

    if (!cleanUser || !cleanPass) {
      this.lockError = 'Enter both username and password.';
      this.renderLockScreen(true);
      return;
    }

    this.loginBusy = true;
    this.lockError = '';
    this.renderLockScreen(false);

    const webhookUrl =
      this.store.getState().settings.sheetsWebhookUrl || DEFAULT_SHEETS_WEBHOOK_URL;
    const result = await loginAccount(webhookUrl, cleanUser, cleanPass);
    this.loginBusy = false;

    if (!result.ok) {
      this.lockError = result.message || 'Invalid username or password.';
      this.renderLockScreen(true);
      return;
    }

    this.auth.setSession({
      username: result.username,
      token: result.token,
      sheetUrl: result.sheetUrl,
      sheetTitle: result.sheetTitle,
    });
    this.store.switchUser(result.username);
    if (result.rows.length > 0) {
      this.store.update((s) => applyPulledSheetData(s, result.rows).state);
    }

    const now = new Date();
    this.calYear = now.getFullYear();
    this.calMonth = now.getMonth();
    this.tab = this.store.getState().activeSession ? 'workout' : 'calendar';
    this.lockError = '';
    this.render();
    this.toast(`Signed in as ${result.username}`);
  }

  async _submitChangePassword(currentPassword, newPassword) {
    const webhookUrl =
      this.store.getState().settings.sheetsWebhookUrl || DEFAULT_SHEETS_WEBHOOK_URL;
    const result = await changeAccountPassword(
      webhookUrl,
      this.auth.getToken(),
      currentPassword,
      newPassword
    );
    if (!result.ok) {
      this.toast(result.message);
      return;
    }
    if (result.token) {
      this.auth.updateToken(result.token);
    }
    this.closeModal();
    this.toast('Password updated');
  }

  _handleFormSubmit(formName, form) {
    const fd = new FormData(form);

    if (formName === 'unlock-app') {
      const username = String(fd.get('username') || '');
      const password = String(fd.get('password') || '');
      this._submitLogin(username, password);
      return;
    }

    if (formName === 'change-password') {
      const currentPassword = String(fd.get('currentPassword') || '');
      const newPassword = String(fd.get('newPassword') || '');
      this._submitChangePassword(currentPassword, newPassword);
      return;
    }

    if (formName === 'sheets-settings') {
      const url = String(fd.get('sheetsWebhookUrl') || '').trim();
      this.store.update((s) => updateSettings(s, { sheetsWebhookUrl: url }));
      this.toast(url ? 'Google Sheets URL saved' : 'Google Sheets sync disabled');
      return;
    }

    if (formName === 'edit-exercise') {
      const exId = String(fd.get('exerciseId') || '');
      const name = String(fd.get('name') || '').trim();
      const mode = fd.get('mode') === 'bodyweight_reps' ? 'bodyweight_reps' : 'weighted';
      const weightStr = String(fd.get('currentWeight') || '').trim();
      const incStr = String(fd.get('incrementLb') || '').trim();
      const repsStr = String(fd.get('targetReps') || '').trim();

      if (!name) {
        this.toast('Exercise name cannot be empty');
        return;
      }

      const patch = {
        name,
        mode,
        currentWeight: mode === 'weighted' && weightStr !== '' ? Number(weightStr) : null,
        incrementLb: mode === 'weighted' && incStr !== '' ? Number(incStr) : mode === 'weighted' ? 5 : 0,
        targetReps: repsStr !== '' ? Number(repsStr) : null,
      };

      this.store.update((s) => updateExercise(s, exId, patch));
      this.closeModal();
      this.toast(`Saved ${name}`);
      return;
    }

    if (formName === 'add-exercise') {
      const name = String(fd.get('name') || '').trim();
      const mode = fd.get('mode') === 'bodyweight_reps' ? 'bodyweight_reps' : 'weighted';
      const weightStr = String(fd.get('currentWeight') || '').trim();
      const incStr = String(fd.get('incrementLb') || '').trim();
      const repsStr = String(fd.get('targetReps') || '').trim();

      try {
        this.store.update((s) =>
          addExercise(s, {
            name,
            mode,
            currentWeight: mode === 'weighted' && weightStr !== '' ? Number(weightStr) : null,
            incrementLb: mode === 'weighted' && incStr !== '' ? Number(incStr) : 5,
            targetReps: repsStr !== '' ? Number(repsStr) : mode === 'weighted' ? 5 : null,
          })
        );
        this.closeModal();
        this.toast(`Added ${name}`);
      } catch (err) {
        this.toast(err.message);
      }
      return;
    }

    if (formName === 'quick-target') {
      const exId = String(fd.get('exerciseId') || '');
      const weightStr = String(fd.get('weight') || '').trim();
      const repsStr = String(fd.get('targetReps') || '').trim();
      const patch = {};
      if (weightStr !== '') patch.weight = Number(weightStr);
      if (repsStr !== '') patch.targetReps = Number(repsStr);
      this.store.update((s) => updateActiveExerciseTarget(s, exId, patch));
      this.closeModal();
      return;
    }

    if (formName === 'import-json') {
      const raw = String(fd.get('json') || '').trim();
      try {
        this.store.importJson(raw);
        this.closeModal();
        this.toast('Backup imported');
      } catch {
        this.toast('Invalid backup JSON');
      }
    }
  }

  /**
   * Main render: updates theme, header, active tab body, bottom nav, and modal.
   * Never called on 200ms timer ticks (those only touch #timer-dock).
   */
  render() {
    const state = this.store.getState();
    document.documentElement.setAttribute('data-theme', state.settings.theme);

    if (!this.auth.isAuthenticated()) {
      this.$appShell.classList.add('hidden');
      this.$lockScreen.classList.remove('hidden');
      this.renderLockScreen(false);
      return;
    }

    this.$lockScreen.classList.add('hidden');
    this.$appShell.classList.remove('hidden');

    this._renderHeader(state);
    this._renderMain(state);
    this._renderTabBar(state);
    this.updateTimerDockFromState();
    if (this.modal) {
      this.renderModal();
    }
    this.lastTappedKey = null;
  }

  renderLockScreen(shake) {
    this.$lockScreen.innerHTML = `
      <div class="lock-card ${shake ? 'shake' : ''}">
        <div class="lock-brand">
          <div class="lock-logo">5×5</div>
          <h1 class="lock-title">5×5 StrongLift</h1>
          <p class="lock-sub">Sign in to access your workout log and personal Google Sheet</p>
        </div>
        <form data-form="unlock-app" style="display:flex; flex-direction:column; gap:12px;">
          <label class="field">
            <span class="field-label">Username</span>
            <input
              class="input"
              type="text"
              name="username"
              autocomplete="username"
              autocapitalize="none"
              autocorrect="off"
              spellcheck="false"
              placeholder="Enter username"
              value="${escapeHtml(this.lockUsernameDraft)}"
              required
              ${this.loginBusy ? 'disabled' : ''}
            />
          </label>
          <label class="field">
            <span class="field-label">Password</span>
            <input
              class="input"
              type="password"
              name="password"
              autocomplete="current-password"
              placeholder="Enter password"
              required
              ${this.loginBusy ? 'disabled' : ''}
            />
          </label>
          ${this.lockError ? `<div class="error-text">${escapeHtml(this.lockError)}</div>` : ''}
          <button type="submit" class="btn btn-primary btn-full" ${this.loginBusy ? 'disabled' : ''}>
            ${this.loginBusy ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
      </div>
    `;
  }

  _renderHeader(state) {
    if (this.tab === 'workout' && state.activeSession) {
      const completedCount = state.activeSession.exercises.reduce(
        (acc, ex) => acc + ex.sets.filter((v) => v !== null).length,
        0
      );
      const totalSets = state.activeSession.exercises.length * 5;
      this.$header.innerHTML = `
        <div class="header-brand">
          <button class="btn-ghost" data-action="cancel-session" style="padding-left:0;">Cancel</button>
        </div>
        <div style="text-align:center;">
          <div class="header-title" style="font-size:16px;">Active Workout</div>
          <div class="header-sub">${completedCount} / ${totalSets} sets logged</div>
        </div>
        <div class="header-actions">
          <button class="btn btn-primary btn-sm" data-action="finish-session">Finish</button>
        </div>
      `;
      return;
    }

    const titles = {
      calendar: 'Monthly Planner',
      workout: '5×5 StrongLift',
      history: 'History',
      settings: 'Settings',
    };

    const subtitle =
      this.tab === 'calendar'
        ? `${escapeHtml(this.auth.getUsername())} · ${state.history.length} ${state.history.length === 1 ? 'session' : 'sessions'}`
        : this.tab === 'workout'
          ? `${state.exercises.length} exercises configured`
          : this.tab === 'history'
            ? 'Automatic weight & rep log'
            : `Rest timer ${formatClock(state.settings.restSeconds)}`;

    this.$header.innerHTML = `
      <div class="header-brand">
        <span class="brand-badge">5×5</span>
        <div>
          <h1 class="header-title">${titles[this.tab]}</h1>
          <div class="header-sub">${subtitle}</div>
        </div>
      </div>
      <div class="header-actions">
        ${
          this.tab === 'workout'
            ? `<button class="btn btn-secondary btn-sm" data-action="open-add-exercise">+ Exercise</button>`
            : ''
        }
      </div>
    `;
  }

  _renderMain(state) {
    this.$main.classList.toggle('has-timer', Boolean(state.restTimer));

    if (this.tab === 'calendar') {
      this.$main.innerHTML = this._renderCalendar(state);
    } else if (this.tab === 'workout') {
      this.$main.innerHTML = state.activeSession
        ? this._renderActiveSession(state)
        : this._renderWorkoutIdle(state);
    } else if (this.tab === 'history') {
      this.$main.innerHTML = this._renderHistory(state);
    } else {
      this.$main.innerHTML = this._renderSettings(state);
    }
  }

  _renderCalendar(state) {
    const todayKey = toLocalDateKey(new Date());
    const cal = buildMonthCalendar(this.calYear, this.calMonth, state.history, todayKey);
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const weekdays = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

    const monthPills = months
      .map(
        (label, idx) => `
          <button
            type="button"
            class="month-pill ${idx === this.calMonth ? 'active' : ''}"
            data-action="cal-select-month"
            data-month="${idx}"
          >${label}</button>
        `
      )
      .join('');

    const weekdayHeaders = weekdays
      .map((w) => `<div class="calendar-weekday">${w}</div>`)
      .join('');

    const cellsHtml = cal.cells
      .map((cell) => {
        if (!cell.inMonth) {
          return `<div class="cal-cell outside" aria-hidden="true"></div>`;
        }
        const classes = ['cal-cell', cell.status, cell.isToday ? 'today' : '']
          .filter(Boolean)
          .join(' ');
        const content =
          cell.status === 'worked'
            ? `<span class="cal-worked-mark" aria-hidden="true">✓</span>`
            : '';

        if (cell.status === 'worked') {
          return `
            <button
              type="button"
              class="${classes}"
              data-action="cal-open-day"
              data-date="${escapeHtml(cell.dateKey)}"
              aria-label="${escapeHtml(cell.dateKey)}: worked out"
            >
              <span class="cal-day-num">${cell.day}</span>
              ${content}
            </button>
          `;
        }

        const ariaState =
          cell.status === 'potential'
            ? 'planned workout day'
            : cell.status === 'past'
              ? 'past day'
              : 'upcoming rest day';
        return `
          <div class="${classes}" aria-label="${escapeHtml(cell.dateKey)}: ${ariaState}">
            <span class="cal-day-num">${cell.day}</span>
          </div>
        `;
      })
      .join('');

    const ctaHtml = state.activeSession
      ? `<button class="btn btn-primary btn-full" data-action="resume-workout">Resume Active Workout</button>`
      : `<button class="btn btn-primary btn-full" data-action="open-start-picker">Start Session</button>`;

    return `
      <section class="card planner-card">
        <div class="planner-top">
          <div>
            <div class="planner-kicker">Monthly Planner</div>
            <h2 class="planner-month-title">${escapeHtml(cal.monthLabel)}</h2>
          </div>
          <div class="planner-nav">
            <button type="button" class="planner-nav-btn" data-action="cal-prev-month" aria-label="Previous month">‹</button>
            <button type="button" class="planner-nav-btn" data-action="cal-today">Today</button>
            <button type="button" class="planner-nav-btn" data-action="cal-next-month" aria-label="Next month">›</button>
          </div>
        </div>
        <div class="month-pills">${monthPills}</div>
        <div class="calendar-weekdays">${weekdayHeaders}</div>
        <div class="calendar-grid">${cellsHtml}</div>
        <div class="planner-legend">
          <span class="legend-item"><span class="legend-swatch worked"></span>Worked out (${cal.workedCountInMonth})</span>
          <span class="legend-item"><span class="legend-swatch potential"></span>Planned (${cal.plannedCountInMonth})</span>
          <span class="legend-item"><span class="legend-swatch past"></span>Past</span>
        </div>
      </section>
      <div class="start-cta-bar">
        ${ctaHtml}
      </div>
    `;
  }

  _renderWorkoutIdle(state) {
    const anyUnconfigured = state.exercises.some((ex) => !isExerciseConfigured(ex));
    const banner = anyUnconfigured
      ? `<div class="info-banner">
          <strong>First-time setup:</strong> Tap <strong>Start Session</strong> (or tap any exercise card) to enter your starting weights and Pull-Ups rep goal.
        </div>`
      : '';

    const cards = state.exercises
      .map((ex, idx) => {
        const configured = isExerciseConfigured(ex);
        const isPullup = ex.mode === 'bodyweight_reps';
        const isFirst = idx === 0;
        const isLast = idx === state.exercises.length - 1;
        const pillText = !configured
          ? 'Set up'
          : isPullup
            ? `<span class="scheme">5×${ex.targetReps}</span> reps`
            : `<span class="scheme">5×${ex.targetReps}</span> ${escapeHtml(formatWeight(ex.currentWeight))}`;

        const metaText = isPullup
          ? 'Bodyweight · Custom rep goal'
          : `+${ex.incrementLb} lb on 5×${ex.targetReps ?? 5} success`;

        const previewLabel = ex.targetReps !== null ? String(ex.targetReps) : '?';
        const previewCircles = Array.from(
          { length: 5 },
          () => `<div class="set-circle preview" aria-hidden="true">${previewLabel}</div>`
        ).join('');

        const plateStrip =
          !isPullup && configured ? renderPlateStrip(ex.currentWeight, state.settings) : '';
        const needsDeload =
          !isPullup &&
          configured &&
          (ex.failStreak || 0) >= DELOAD_STRIKE_THRESHOLD;
        const deloadTarget = needsDeload
          ? computeDeloadWeight(ex.currentWeight, state.settings.barWeightLb, ex.incrementLb)
          : null;
        const deloadBanner = needsDeload
          ? `<div class="deload-bar">
              <span>${ex.failStreak} misses in a row · Deload to ${escapeHtml(formatWeight(deloadTarget))}</span>
              <button class="btn btn-secondary btn-sm" data-action="apply-deload" data-exercise-id="${escapeHtml(ex.id)}">Deload</button>
            </div>`
          : '';

        return `
          <section class="card">
            <div class="exercise-card-header">
              <div class="exercise-title-group">
                <div class="exercise-name-row">
                  <h2 class="exercise-name">${escapeHtml(ex.name)}</h2>
                  <button class="icon-btn" data-action="open-edit-exercise" data-exercise-id="${escapeHtml(ex.id)}" aria-label="Edit ${escapeHtml(ex.name)}">
                    ${ICONS.edit}
                  </button>
                  <span class="reorder-group">
                    <button class="reorder-btn" data-action="move-exercise" data-exercise-id="${escapeHtml(ex.id)}" data-dir="-1" ${isFirst ? 'disabled' : ''} aria-label="Move ${escapeHtml(ex.name)} up">↑</button>
                    <button class="reorder-btn" data-action="move-exercise" data-exercise-id="${escapeHtml(ex.id)}" data-dir="1" ${isLast ? 'disabled' : ''} aria-label="Move ${escapeHtml(ex.name)} down">↓</button>
                  </span>
                </div>
                <div class="exercise-meta">${escapeHtml(metaText)}</div>
              </div>
              <button class="weight-pill ${configured ? '' : 'needs-setup'}" data-action="open-edit-exercise" data-exercise-id="${escapeHtml(ex.id)}">
                ${pillText}
              </button>
            </div>
            ${deloadBanner}
            ${plateStrip}
            <div class="sets-row">${previewCircles}</div>
          </section>
        `;
      })
      .join('');

    return `
      ${banner}
      ${cards}
      <div class="start-cta-bar">
        <button class="btn btn-primary btn-full" data-action="open-start-picker">
          Start Session
        </button>
      </div>
    `;
  }

  _renderActiveSession(state) {
    const session = state.activeSession;
    const cards = session.exercises
      .map((ex, cardIdx) => {
        const isPullup = ex.mode === 'bodyweight_reps';
        const succeeded = isExerciseSucceeded(ex);
        const anyFailed = ex.sets.some((v) => v !== null && v < ex.targetReps);

        const pillLabel = isPullup
          ? `<span class="scheme">Goal 5×</span>${ex.targetReps} reps`
          : `<span class="scheme">5×${ex.targetReps}</span> ${escapeHtml(formatWeight(ex.weight))}`;

        const circles = ex.sets
          .map((reps, idx) => {
            const cls = getCircleClass(reps, ex.targetReps);
            const key = `${ex.exerciseId}:${idx}`;
            const popCls = this.lastTappedKey === key ? 'pop' : '';
            const label = reps === null ? String(ex.targetReps) : String(reps);
            return `
              <button
                type="button"
                class="set-circle ${cls} ${popCls}"
                data-action="tap-set"
                data-exercise-id="${escapeHtml(ex.exerciseId)}"
                data-set-index="${idx}"
                aria-label="${escapeHtml(ex.name)} set ${idx + 1}: ${reps === null ? 'not started' : reps + ' reps'}"
              >${label}</button>
            `;
          })
          .join('');

        let footerLeft = '';
        if (succeeded) {
          footerLeft = isPullup
            ? `<span class="badge badge-success">5×${ex.targetReps} Complete!</span>`
            : `<span class="badge badge-success">5×${ex.targetReps} Done → Next ${escapeHtml(formatWeight((ex.weight ?? 0) + ex.incrementLb))} (+${ex.incrementLb} lb)</span>`;
        } else if (anyFailed) {
          footerLeft = isPullup
            ? `<span class="badge badge-warn">Partial set logged</span>`
            : `<span class="badge badge-warn">Missed rep · Weight holds at ${escapeHtml(formatWeight(ex.weight))}</span>`;
        } else {
          footerLeft = isPullup
            ? `Goal: ${ex.targetReps} reps × 5 sets`
            : `All 5×${ex.targetReps} → +${ex.incrementLb} lb next time`;
        }

        const footerRight =
          cardIdx === 0 ? `<span>Tap ${ex.targetReps} · Tap again to lower</span>` : '';

        const isFirst = cardIdx === 0;
        const isLast = cardIdx === session.exercises.length - 1;
        const plateStrip = !isPullup ? renderPlateStrip(ex.weight, state.settings) : '';
        const warmupBox = !isPullup ? renderWarmupBox(ex, state.settings) : '';

        return `
          <section class="card">
            <div class="exercise-card-header">
              <div class="exercise-title-group">
                <div class="exercise-name-row">
                  <h2 class="exercise-name">${escapeHtml(ex.name)}</h2>
                  <button class="icon-btn" data-action="open-edit-exercise" data-exercise-id="${escapeHtml(ex.exerciseId)}" aria-label="Rename or edit ${escapeHtml(ex.name)}">
                    ${ICONS.edit}
                  </button>
                  ${
                    session.exercises.length > 1
                      ? `<span class="reorder-group">
                          <button class="reorder-btn" data-action="move-active-exercise" data-exercise-id="${escapeHtml(ex.exerciseId)}" data-dir="-1" ${isFirst ? 'disabled' : ''} aria-label="Move ${escapeHtml(ex.name)} up">↑</button>
                          <button class="reorder-btn" data-action="move-active-exercise" data-exercise-id="${escapeHtml(ex.exerciseId)}" data-dir="1" ${isLast ? 'disabled' : ''} aria-label="Move ${escapeHtml(ex.name)} down">↓</button>
                        </span>`
                      : ''
                  }
                </div>
              </div>
              <button class="weight-pill" data-action="open-quick-target" data-exercise-id="${escapeHtml(ex.exerciseId)}" title="Tap to adjust">
                ${pillLabel}
              </button>
            </div>
            ${plateStrip}
            ${warmupBox}
            <div class="sets-row">${circles}</div>
            <div class="exercise-card-footer">
              <div>${footerLeft}</div>
              ${footerRight}
            </div>
          </section>
        `;
      })
      .join('');

    return `
      ${cards}
      <section class="card" style="padding:12px 14px;">
        <label class="field">
          <span class="field-label">Session Note (optional)</span>
          <input
            class="input"
            type="text"
            maxlength="280"
            data-role="session-notes"
            placeholder="e.g. Left shoulder tight, used belt on set 5"
            value="${escapeHtml(session.notes || '')}"
          />
        </label>
      </section>
      <div style="display:flex; gap:10px; margin-top:4px;">
        <button class="btn btn-secondary btn-full" data-action="start-manual-timer">
          ${ICONS.timer}
          <span>Rest Timer (${formatClock(state.settings.restSeconds)})</span>
        </button>
      </div>
    `;
  }

  _renderHistory(state) {
    if (state.history.length === 0) {
      return `
        <div class="card empty-state">
          <h3>No Workouts Logged Yet</h3>
          <p>Start a session, complete your 5×5 sets, and tap Finish to log your weights and automatic increases here.</p>
        </div>
      `;
    }

    return state.history
      .map((rec) => {
        const rows = rec.exercises
          .map((ex) => {
            const circles = ex.sets
              .map((reps) => {
                const cls = getCircleClass(reps, ex.targetReps);
                const text = reps === null ? '–' : String(reps);
                return `<span class="mini-circle ${cls}">${text}</span>`;
              })
              .join('');

            const detail =
              ex.mode === 'bodyweight_reps'
                ? `Goal ${ex.targetReps} reps`
                : `${formatWeight(ex.weight)}${
                    ex.weightDelta > 0
                      ? ` → ${formatWeight(ex.nextWeight)} (+${ex.weightDelta} lb)`
                      : ' (Held)'
                  }`;

            return `
              <div class="history-ex-row">
                <div class="history-ex-left">
                  <div class="history-ex-name">${escapeHtml(ex.name)}</div>
                  <div class="history-ex-weight">${escapeHtml(detail)}</div>
                </div>
                <div class="mini-circles">${circles}</div>
              </div>
            `;
          })
          .join('');

        let syncFooter = '';
        if (state.settings.sheetsWebhookUrl) {
          if (rec.syncStatus === 'synced') {
            syncFooter = `<div class="sync-row"><span class="badge badge-success">Synced to Google Sheets ✓</span></div>`;
          } else if (rec.syncStatus === 'pending') {
            syncFooter = `<div class="sync-row"><span class="badge badge-neutral">Syncing to Google Sheets…</span></div>`;
          } else {
            syncFooter = `
              <div class="sync-row">
                <span class="badge badge-warn">${escapeHtml(rec.syncError || 'Not synced to Sheets')}</span>
                <button class="btn btn-secondary btn-sm" data-action="retry-sheet-sync" data-record-id="${escapeHtml(rec.id)}">Sync Now</button>
              </div>`;
          }
        }

        const noteHtml = rec.notes
          ? `<div class="history-note">${escapeHtml(rec.notes)}</div>`
          : '';

        return `
          <article class="card">
            <div class="history-card-header">
              <div>
                <div class="history-date">${escapeHtml(formatDateHeading(rec.finishedAt))}</div>
                <div class="history-sub">${escapeHtml(formatTimeOfDay(rec.finishedAt))} · ${escapeHtml(formatDuration(rec.startedAt, rec.finishedAt))}</div>
              </div>
              <button class="btn-danger-text" data-action="delete-history" data-record-id="${escapeHtml(rec.id)}">Delete</button>
            </div>
            ${rows}
            ${noteHtml}
            ${syncFooter}
          </article>
        `;
      })
      .join('');
  }

  _renderSettings(state) {
    const { restSeconds, soundEnabled, theme } = state.settings;
    const presets = [60, 90, 120, 180];

    const exerciseRows = state.exercises
      .map((ex, idx) => {
        const isFirst = idx === 0;
        const isLast = idx === state.exercises.length - 1;
        const summary =
          ex.mode === 'bodyweight_reps'
            ? `Rep Goal · ${ex.targetReps !== null ? `5×${ex.targetReps}` : 'Not set'}`
            : `${formatWeight(ex.currentWeight)} · +${ex.incrementLb} lb`;
        return `
          <div class="setting-row">
            <div>
              <div style="font-weight:700;">${escapeHtml(ex.name)}</div>
              <div class="field-hint">${escapeHtml(summary)}</div>
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
              <span class="reorder-group">
                <button class="reorder-btn" data-action="move-exercise" data-exercise-id="${escapeHtml(ex.id)}" data-dir="-1" ${isFirst ? 'disabled' : ''} aria-label="Move ${escapeHtml(ex.name)} up">↑</button>
                <button class="reorder-btn" data-action="move-exercise" data-exercise-id="${escapeHtml(ex.id)}" data-dir="1" ${isLast ? 'disabled' : ''} aria-label="Move ${escapeHtml(ex.name)} down">↓</button>
              </span>
              <button class="btn btn-secondary btn-sm" data-action="open-edit-exercise" data-exercise-id="${escapeHtml(ex.id)}">Edit</button>
            </div>
          </div>
        `;
      })
      .join('');

    return `
      <div class="section-title">Rest Timer &amp; Sound</div>
      <section class="card">
        <div class="setting-row">
          <div>
            <div style="font-weight:700;">Rest After Successful Set</div>
            <div class="field-hint">Auto-starts when you complete a set</div>
          </div>
          <div class="stepper">
            <button class="stepper-btn" data-action="setting-rest-delta" data-delta="-15" aria-label="Decrease rest 15 seconds">−</button>
            <span class="stepper-val">${formatClock(restSeconds)}</span>
            <button class="stepper-btn" data-action="setting-rest-delta" data-delta="15" aria-label="Increase rest 15 seconds">+</button>
          </div>
        </div>
        <div class="preset-row">
          ${presets
            .map(
              (sec) => `
            <button class="preset-chip ${restSeconds === sec ? 'active' : ''}" data-action="setting-rest-preset" data-seconds="${sec}">
              ${formatClock(sec)}
            </button>`
            )
            .join('')}
        </div>
        <div class="setting-row" style="margin-top:8px;">
          <div>
            <div style="font-weight:700;">Start Beep at 0:00</div>
            <div class="field-hint">Ducks music briefly without stopping playback</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked="${soundEnabled}"
            class="switch ${soundEnabled ? 'on' : ''}"
            data-action="setting-toggle-sound"
          ></button>
        </div>
        <div class="setting-row">
          <div style="font-weight:600; color:var(--text-secondary);">Verify speaker volume</div>
          <button class="btn btn-secondary btn-sm" data-action="setting-test-beep">Test Beep</button>
        </div>
      </section>

      <div class="section-title">Plate Calculator</div>
      <section class="card">
        <div class="setting-row">
          <div>
            <div style="font-weight:700;">Barbell Weight</div>
            <div class="field-hint">Subtracted before dividing per side</div>
          </div>
          <div class="segmented">
            <button class="segmented-btn ${Math.abs(state.settings.barWeightLb - 44.1) < 0.05 ? 'active' : ''}" data-action="setting-bar-weight" data-bar="44.1">20 kg</button>
            <button class="segmented-btn ${Math.abs(state.settings.barWeightLb - 45) < 0.05 ? 'active' : ''}" data-action="setting-bar-weight" data-bar="45">45 lb</button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div style="font-weight:700;">1.25 lb Micro-Plates</div>
            <div class="field-hint">Include 1.25 lb plates in breakdown</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked="${state.settings.hasMicroPlates}"
            class="switch ${state.settings.hasMicroPlates ? 'on' : ''}"
            data-action="setting-toggle-micro"
          ></button>
        </div>
      </section>

      <div class="section-title">Exercises (Rename &amp; Increments)</div>
      <section class="card">
        ${exerciseRows}
        <div style="margin-top:12px;">
          <button class="btn btn-secondary btn-full btn-sm" data-action="open-add-exercise">+ Add Exercise</button>
        </div>
      </section>

      <div class="section-title">Account &amp; Personal Google Sheet</div>
      <section class="card">
        <div class="setting-row">
          <div>
            <div style="font-weight:700;">Signed in as ${escapeHtml(this.auth.getUsername())}</div>
            <div class="field-hint">${escapeHtml(this.auth.getSheetTitle() || 'Personal workout spreadsheet')}</div>
          </div>
          <button class="btn btn-secondary btn-sm" data-action="lock-app">Sign Out</button>
        </div>
        ${
          this.auth.getSheetUrl()
            ? `<div class="setting-row">
                <a
                  href="${escapeHtml(this.auth.getSheetUrl())}"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn btn-primary btn-full btn-sm"
                  style="text-decoration:none;"
                >Open My Google Sheet ↗</a>
              </div>`
            : ''
        }
        <div class="setting-row" style="gap:8px;">
          <button type="button" class="btn btn-secondary btn-sm" style="flex:1;" data-action="test-sheets">Test Sync</button>
          <button type="button" class="btn btn-secondary btn-sm" style="flex:1;" data-action="restore-sheets">Restore from Sheet</button>
        </div>
        <div class="setting-row">
          <div>
            <div style="font-weight:700;">Password</div>
            <div class="field-hint">Update your login password</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-action="open-change-password">Change</button>
        </div>
      </section>

      <div class="section-title">Appearance</div>
      <section class="card">
        <div class="setting-row">
          <div style="font-weight:700;">Theme</div>
          <div class="segmented">
            <button class="segmented-btn ${theme === 'light' ? 'active' : ''}" data-action="setting-theme" data-theme="light">Light</button>
            <button class="segmented-btn ${theme === 'dark' ? 'active' : ''}" data-action="setting-theme" data-theme="dark">Dark</button>
          </div>
        </div>
      </section>

      <div class="section-title">Sync Endpoint (Advanced)</div>
      <section class="card">
        <form data-form="sheets-settings" style="display:flex; flex-direction:column; gap:10px;">
          <label class="field">
            <span class="field-label">Master Apps Script URL</span>
            <input
              class="input"
              type="url"
              name="sheetsWebhookUrl"
              placeholder="https://script.google.com/macros/s/.../exec"
              value="${escapeHtml(state.settings.sheetsWebhookUrl || '')}"
            />
          </label>
          <button type="submit" class="btn btn-secondary btn-full btn-sm">Save Endpoint URL</button>
        </form>
      </section>

      <div class="section-title">Data &amp; Backup</div>
      <section class="card">
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn btn-secondary btn-sm" style="flex:1;" data-action="export-json">Export JSON</button>
          <button class="btn btn-secondary btn-sm" style="flex:1;" data-action="open-import-json">Import JSON</button>
        </div>
        <div style="margin-top:10px; text-align:center;">
          <button class="btn-danger-text" data-action="reset-all">Reset All App Data</button>
        </div>
      </section>
    `;
  }

  _renderTabBar(state) {
    const items = [
      { id: 'calendar', label: 'Calendar', icon: ICONS.calendar },
      { id: 'workout', label: state.activeSession ? 'Active' : 'Workout', icon: ICONS.workout },
      { id: 'history', label: 'History', icon: ICONS.history },
      { id: 'settings', label: 'Settings', icon: ICONS.settings },
    ];

    this.$tabBar.innerHTML = items
      .map(
        (item) => `
      <button class="tab-btn ${this.tab === item.id ? 'active' : ''}" data-action="switch-tab" data-tab="${item.id}">
        ${item.icon}
        <span>${item.label}</span>
      </button>
    `
      )
      .join('');
  }

  /**
   * Called by RestTimerDriver every 200ms AND on state updates.
   * Updates ONLY #timer-dock so inputs and modals never lose focus.
   */
  updateTimerDock({ active, remainingMs, progress, finished }) {
    if (!active) {
      this.$timerDock.classList.add('hidden');
      this.$timerDock.classList.remove('finished');
      this.$main.classList.remove('has-timer');
      return;
    }

    this.$timerDock.classList.remove('hidden');
    this.$timerDock.classList.toggle('finished', finished);
    this.$main.classList.add('has-timer');

    const clockStr = finished ? '0:00' : formatClock(remainingMs / 1000);
    const labelStr = finished ? 'REST OVER · START NEXT SET' : 'REST TIMER';
    const dismissStr = finished ? 'GO!' : 'Skip';

    // Initialize inner DOM once, then mutate text/styles in place
    if (!this.$timerDock.querySelector('.js-timer-clock')) {
      this.$timerDock.innerHTML = `
        <div class="timer-progress-track">
          <div class="timer-progress-fill js-timer-fill"></div>
        </div>
        <div class="timer-body">
          <div class="timer-left">
            <span class="timer-label js-timer-label"></span>
            <span class="timer-clock js-timer-clock"></span>
          </div>
          <div class="timer-controls">
            <button class="timer-btn" data-action="timer-adjust" data-delta="-15">-15s</button>
            <button class="timer-btn" data-action="timer-adjust" data-delta="30">+30s</button>
            <button class="timer-btn dismiss js-timer-dismiss" data-action="timer-dismiss"></button>
          </div>
        </div>
      `;
    }

    this.$timerDock.querySelector('.js-timer-label').textContent = labelStr;
    this.$timerDock.querySelector('.js-timer-clock').textContent = clockStr;
    this.$timerDock.querySelector('.js-timer-dismiss').textContent = dismissStr;
    this.$timerDock.querySelector('.js-timer-fill').style.width = `${Math.round(progress * 100)}%`;
  }

  updateTimerDockFromState() {
    const timer = this.store.getState().restTimer;
    if (!timer) {
      this.updateTimerDock({ active: false, remainingMs: 0, progress: 0, finished: false });
      return;
    }
    const remainingMs = Math.max(0, timer.endsAt - Date.now());
    const progress =
      timer.durationMs > 0
        ? Math.min(1, Math.max(0, 1 - remainingMs / timer.durationMs))
        : 1;
    this.updateTimerDock({ active: true, remainingMs, progress, finished: remainingMs <= 0 });
  }

  renderModal() {
    if (!this.modal) {
      this.$modalRoot.classList.add('hidden');
      this.$modalRoot.innerHTML = '';
      return;
    }

    this.$modalRoot.classList.remove('hidden');
    const state = this.store.getState();

    if (this.modal.type === 'start-picker') {
      this.$modalRoot.innerHTML = this._renderStartPickerModal(state);
    } else if (this.modal.type === 'edit-exercise') {
      this.$modalRoot.innerHTML = this._renderEditExerciseModal(state, this.modal.payload.exerciseId);
    } else if (this.modal.type === 'add-exercise') {
      this.$modalRoot.innerHTML = this._renderAddExerciseModal();
    } else if (this.modal.type === 'quick-target') {
      this.$modalRoot.innerHTML = this._renderQuickTargetModal(state, this.modal.payload.exerciseId);
    } else if (this.modal.type === 'session-summary') {
      this.$modalRoot.innerHTML = this._renderSessionSummaryModal(this.modal.payload.record);
    } else if (this.modal.type === 'day-detail') {
      this.$modalRoot.innerHTML = this._renderDayDetailModal(
        this.modal.payload.dateKey,
        this.modal.payload.sessions
      );
    } else if (this.modal.type === 'change-password') {
      this.$modalRoot.innerHTML = this._renderChangePasswordModal();
    } else if (this.modal.type === 'import-json') {
      this.$modalRoot.innerHTML = this._renderImportModal();
    }
  }

  _renderStartPickerModal(state) {
    const draft = this.pickerDraft;
    const selectedCount = draft.selectedIds.size;
    const allSelected = state.exercises.every((e) => draft.selectedIds.has(e.id));

    const items = state.exercises
      .map((ex) => {
        const isSelected = draft.selectedIds.has(ex.id);
        const entry = draft.drafts.get(ex.id) || { weight: '', targetReps: '' };
        const isPullup = ex.mode === 'bodyweight_reps';
        const needsInit = !isExerciseConfigured(ex);

        const inputsHtml = isSelected
          ? `
            <div class="picker-inputs">
              ${
                !isPullup
                  ? `<label class="inline-input-group">
                      <span>Weight</span>
                      <input
                        class="input input-sm"
                        type="number"
                        inputmode="decimal"
                        step="0.1"
                        min="0"
                        placeholder="lb"
                        value="${escapeHtml(entry.weight)}"
                        data-picker-field="weight"
                        data-exercise-id="${escapeHtml(ex.id)}"
                      />
                      <span>lb</span>
                    </label>`
                  : ''
              }
              <label class="inline-input-group">
                <span>${isPullup ? 'Goal reps / set' : 'Reps / set'}</span>
                <input
                  class="input input-sm"
                  type="number"
                  inputmode="numeric"
                  step="1"
                  min="1"
                  placeholder="${isPullup ? 'e.g. 8' : '5'}"
                  value="${escapeHtml(entry.targetReps)}"
                  data-picker-field="targetReps"
                  data-exercise-id="${escapeHtml(ex.id)}"
                />
              </label>
            </div>
          `
          : '';

        return `
          <div class="picker-item ${isSelected ? 'selected' : ''}">
            <div class="picker-item-top" data-action="toggle-picker-exercise" data-exercise-id="${escapeHtml(ex.id)}">
              <div class="picker-check-wrap">
                <span class="picker-checkbox">${isSelected ? '✓' : ''}</span>
                <div>
                  <div style="font-weight:700;">${escapeHtml(ex.name)}</div>
                  <div class="field-hint">${isPullup ? 'Pull-Ups · 5 sets rep goal' : `+${ex.incrementLb} lb on 5×5 success`}</div>
                </div>
              </div>
              ${needsInit ? `<span class="badge badge-warn">Setup needed</span>` : ''}
            </div>
            ${inputsHtml}
          </div>
        `;
      })
      .join('');

    return `
      <div class="modal-sheet">
        <div class="modal-header">
          <h2 class="modal-title">Start Session</h2>
          <button class="btn-ghost" data-action="picker-select-all">${allSelected ? 'Clear All' : 'Select All'}</button>
        </div>
        <div class="modal-body">
          <div class="field-hint">Choose the exercises you want to carry out today and verify starting weights / rep goals.</div>
          ${items}
          <div class="error-text js-picker-error">${escapeHtml(draft.error)}</div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-primary btn-full" data-action="confirm-start-session" ${selectedCount === 0 ? 'disabled' : ''}>
            Begin Workout (${selectedCount} ${selectedCount === 1 ? 'Exercise' : 'Exercises'})
          </button>
          <button class="btn btn-secondary btn-full btn-sm" data-action="close-modal">Cancel</button>
        </div>
      </div>
    `;
  }

  _renderEditExerciseModal(state, exerciseId) {
    const ex = state.exercises.find((e) => e.id === exerciseId);
    if (!ex) return '';
    const isBodyweight = ex.mode === 'bodyweight_reps';

    return `
      <div class="modal-sheet">
        <div class="modal-header">
          <h2 class="modal-title">Edit Exercise</h2>
          <button class="btn-ghost" data-action="close-modal">Close</button>
        </div>
        <form data-form="edit-exercise">
          <input type="hidden" name="exerciseId" value="${escapeHtml(ex.id)}" />
          <div class="modal-body">
            <label class="field">
              <span class="field-label">Exercise Name</span>
              <input class="input" type="text" name="name" required value="${escapeHtml(ex.name)}" />
            </label>
            <label class="field">
              <span class="field-label">Tracking Mode</span>
              <select class="select" name="mode" data-role="exercise-mode-select">
                <option value="weighted" ${!isBodyweight ? 'selected' : ''}>Weighted (Auto +lb on 5×5)</option>
                <option value="bodyweight_reps" ${isBodyweight ? 'selected' : ''}>Bodyweight Rep Goal (Pull-Ups)</option>
              </select>
            </label>
            <div class="field-row js-weighted-only ${isBodyweight ? 'hidden' : ''}">
              <label class="field">
                <span class="field-label">Current Weight (lb)</span>
                <input class="input" type="number" inputmode="decimal" step="0.1" min="0" name="currentWeight" placeholder="e.g. 135" value="${ex.currentWeight !== null ? ex.currentWeight : ''}" />
              </label>
              <label class="field">
                <span class="field-label">Auto-Increase (lb)</span>
                <input class="input" type="number" inputmode="decimal" step="0.1" min="0" name="incrementLb" value="${ex.incrementLb}" />
              </label>
            </div>
            <label class="field">
              <span class="field-label">Target Reps per Set (5 sets)</span>
              <input class="input" type="number" inputmode="numeric" step="1" min="1" name="targetReps" placeholder="${isBodyweight ? 'e.g. 8' : '5'}" value="${ex.targetReps !== null ? ex.targetReps : ''}" />
            </label>
          </div>
          <div class="modal-footer">
            <button type="submit" class="btn btn-primary btn-full">Save Changes</button>
            ${
              state.exercises.length > 1 && !state.activeSession
                ? `<button type="button" class="btn-danger-text" data-action="delete-exercise" data-exercise-id="${escapeHtml(ex.id)}">Delete Exercise</button>`
                : ''
            }
          </div>
        </form>
      </div>
    `;
  }

  _renderAddExerciseModal() {
    return `
      <div class="modal-sheet">
        <div class="modal-header">
          <h2 class="modal-title">Add Exercise</h2>
          <button class="btn-ghost" data-action="close-modal">Close</button>
        </div>
        <form data-form="add-exercise">
          <div class="modal-body">
            <label class="field">
              <span class="field-label">Exercise Name</span>
              <input class="input" type="text" name="name" required placeholder="e.g. Barbell Row" />
            </label>
            <label class="field">
              <span class="field-label">Tracking Mode</span>
              <select class="select" name="mode" data-role="exercise-mode-select">
                <option value="weighted" selected>Weighted (Auto +lb on 5×5)</option>
                <option value="bodyweight_reps">Bodyweight Rep Goal (Pull-Ups)</option>
              </select>
            </label>
            <div class="field-row js-weighted-only">
              <label class="field">
                <span class="field-label">Starting Weight (lb)</span>
                <input class="input" type="number" inputmode="decimal" step="0.1" min="0" name="currentWeight" placeholder="e.g. 95" />
              </label>
              <label class="field">
                <span class="field-label">Auto-Increase (lb)</span>
                <input class="input" type="number" inputmode="decimal" step="0.1" min="0" name="incrementLb" value="5" />
              </label>
            </div>
            <label class="field">
              <span class="field-label">Target Reps per Set</span>
              <input class="input" type="number" inputmode="numeric" step="1" min="1" name="targetReps" value="5" />
            </label>
          </div>
          <div class="modal-footer">
            <button type="submit" class="btn btn-primary btn-full">Add Exercise</button>
          </div>
        </form>
      </div>
    `;
  }

  _renderQuickTargetModal(state, exerciseId) {
    const aex = state.activeSession?.exercises.find((e) => e.exerciseId === exerciseId);
    if (!aex) return '';
    const isPullup = aex.mode === 'bodyweight_reps';

    return `
      <div class="modal-sheet">
        <div class="modal-header">
          <h2 class="modal-title">${escapeHtml(aex.name)}</h2>
          <button class="btn-ghost" data-action="close-modal">Close</button>
        </div>
        <form data-form="quick-target">
          <input type="hidden" name="exerciseId" value="${escapeHtml(aex.exerciseId)}" />
          <div class="modal-body">
            ${
              !isPullup
                ? `<label class="field">
                    <span class="field-label">Working Weight (lb)</span>
                    <input class="input" type="number" inputmode="decimal" step="0.1" min="0" name="weight" required value="${aex.weight ?? 0}" />
                  </label>`
                : ''
            }
            <label class="field">
              <span class="field-label">${isPullup ? 'Rep Goal per Set (5 sets)' : 'Target Reps per Set'}</span>
              <input class="input" type="number" inputmode="numeric" step="1" min="1" name="targetReps" required value="${aex.targetReps}" />
            </label>
          </div>
          <div class="modal-footer">
            <button type="submit" class="btn btn-primary btn-full">Update</button>
          </div>
        </form>
      </div>
    `;
  }

  _renderSessionSummaryModal(record) {
    const rows = record.exercises
      .map((ex) => {
        const circles = ex.sets
          .map((reps) => {
            const cls = getCircleClass(reps, ex.targetReps);
            return `<span class="mini-circle ${cls}">${reps === null ? '–' : reps}</span>`;
          })
          .join('');

        let badgeHtml = '';
        if (ex.mode === 'bodyweight_reps') {
          badgeHtml = ex.succeeded
            ? `<span class="badge badge-success">Goal 5×${ex.targetReps} hit!</span>`
            : `<span class="badge badge-neutral">Goal: ${ex.targetReps} reps</span>`;
        } else if (ex.weightDelta > 0) {
          badgeHtml = `<span class="badge badge-success">${escapeHtml(formatWeight(ex.weight))} → ${escapeHtml(formatWeight(ex.nextWeight))} (+${ex.weightDelta} lb)</span>`;
        } else if (ex.deloadRecommended && ex.deloadWeight !== null) {
          badgeHtml = `<span class="badge badge-warn">3 misses · Deload to ${escapeHtml(formatWeight(ex.deloadWeight))}</span>`;
        } else {
          badgeHtml = `<span class="badge badge-warn">Repeat ${escapeHtml(formatWeight(ex.weight))} next time</span>`;
        }

        const deloadBtn =
          ex.deloadRecommended && ex.deloadWeight !== null
            ? `<button class="btn btn-secondary btn-sm" style="margin-top:6px;" data-action="apply-deload" data-exercise-id="${escapeHtml(ex.exerciseId)}">Apply 10% Deload</button>`
            : '';

        return `
          <div class="history-ex-row">
            <div class="history-ex-left">
              <div class="history-ex-name">${escapeHtml(ex.name)}</div>
              <div style="margin-top:4px;">${badgeHtml}</div>
              ${deloadBtn}
            </div>
            <div class="mini-circles">${circles}</div>
          </div>
        `;
      })
      .join('');

    const summaryNote = record.notes
      ? `<div class="history-note">${escapeHtml(record.notes)}</div>`
      : '';

    return `
      <div class="modal-sheet">
        <div class="modal-header">
          <h2 class="modal-title">Workout Logged!</h2>
          <span class="badge badge-success">${escapeHtml(formatDuration(record.startedAt, record.finishedAt))}</span>
        </div>
        <div class="modal-body">
          <div class="field-hint">Weights automatically updated for every completed 5×5 lift.</div>
          ${rows}
          ${summaryNote}
        </div>
        <div class="modal-footer">
          <button class="btn btn-primary btn-full" data-action="close-modal">Done</button>
        </div>
      </div>
    `;
  }

  _renderDayDetailModal(dateKey, sessions) {
    const blocks = sessions
      .map((rec) => {
        const rows = rec.exercises
          .map((ex) => {
            const circles = ex.sets
              .map((reps) => {
                const cls = getCircleClass(reps, ex.targetReps);
                return `<span class="mini-circle ${cls}">${reps === null ? '–' : reps}</span>`;
              })
              .join('');
            const detail =
              ex.mode === 'bodyweight_reps'
                ? `Goal ${ex.targetReps} reps`
                : formatWeight(ex.weight);
            return `
              <div class="history-ex-row">
                <div class="history-ex-left">
                  <div class="history-ex-name">${escapeHtml(ex.name)}</div>
                  <div class="history-ex-weight">${escapeHtml(detail)}</div>
                </div>
                <div class="mini-circles">${circles}</div>
              </div>
            `;
          })
          .join('');
        const note = rec.notes ? `<div class="history-note">${escapeHtml(rec.notes)}</div>` : '';
        return `
          <div>
            <div class="history-sub" style="margin-bottom:6px;">${escapeHtml(formatTimeOfDay(rec.finishedAt))} · ${escapeHtml(formatDuration(rec.startedAt, rec.finishedAt))}</div>
            ${rows}
            ${note}
          </div>
        `;
      })
      .join('');

    return `
      <div class="modal-sheet">
        <div class="modal-header">
          <h2 class="modal-title">${escapeHtml(dateKey)}</h2>
          <button class="btn-ghost" data-action="close-modal">Close</button>
        </div>
        <div class="modal-body">${blocks}</div>
        <div class="modal-footer">
          <button class="btn btn-primary btn-full" data-action="close-modal">Done</button>
        </div>
      </div>
    `;
  }

  _renderChangePasswordModal() {
    return `
      <div class="modal-sheet">
        <div class="modal-header">
          <h2 class="modal-title">Change Password</h2>
          <button class="btn-ghost" data-action="close-modal">Close</button>
        </div>
        <form data-form="change-password">
          <div class="modal-body">
            <label class="field">
              <span class="field-label">Current Password</span>
              <input class="input" type="password" name="currentPassword" autocomplete="current-password" required />
            </label>
            <label class="field">
              <span class="field-label">New Password</span>
              <input class="input" type="password" name="newPassword" autocomplete="new-password" minlength="4" required />
            </label>
          </div>
          <div class="modal-footer">
            <button type="submit" class="btn btn-primary btn-full">Update Password</button>
          </div>
        </form>
      </div>
    `;
  }

  _renderImportModal() {
    return `
      <div class="modal-sheet">
        <div class="modal-header">
          <h2 class="modal-title">Import Backup JSON</h2>
          <button class="btn-ghost" data-action="close-modal">Close</button>
        </div>
        <form data-form="import-json">
          <div class="modal-body">
            <label class="field">
              <span class="field-label">Paste exported JSON</span>
              <textarea class="input" name="json" rows="7" required placeholder='{"version": 1, ...}'></textarea>
            </label>
          </div>
          <div class="modal-footer">
            <button type="submit" class="btn btn-primary btn-full">Import Data</button>
          </div>
        </form>
      </div>
    `;
  }
}
