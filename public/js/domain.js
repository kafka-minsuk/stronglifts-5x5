/**
 * Pure domain types, defaults, and state transitions for StrongLifts 5x5.
 * Zero DOM or storage dependencies so every rule is deterministic and testable.
 */

export const STATE_VERSION = 4;
export const SETS_PER_EXERCISE = 5;
export const DELOAD_STRIKE_THRESHOLD = 3;
export const DEFAULT_REST_SECONDS = 90;
export const DEFAULT_WEIGHT_INCREMENT_LB = 5;
export const DEADLIFT_WEIGHT_INCREMENT_LB = 5;
export const DEFAULT_BAR_WEIGHT_LB = 44.1;
export const STANDARD_PLATES_LB = [45, 25, 10, 5, 2.5, 1.25];
export const DEFAULT_SHEETS_WEBHOOK_URL =
  'https://script.google.com/macros/s/AKfycbzGDr7oy6GkCs6maY1xYu2qMCwKfT060LvV3VbAePWsUqEpw_O2HgraHwLx9wtcokcX/exec';

/**
 * @typedef {'weighted' | 'bodyweight_reps'} ExerciseMode
 *
 * @typedef {Object} Exercise
 * @property {string} id
 * @property {string} name
 * @property {ExerciseMode} mode
 * @property {number | null} currentWeight - Weight in lb (null until initialized on first use)
 * @property {number} incrementLb - Auto-progression increment on 5x5 success
 * @property {number | null} targetReps - Target reps per set
 * @property {number} failStreak - Consecutive failed sessions at current weight
 *
 * @typedef {Object} ActiveExercise
 * @property {string} exerciseId
 * @property {string} name
 * @property {ExerciseMode} mode
 * @property {number | null} weight
 * @property {number} incrementLb
 * @property {number} targetReps
 * @property {(number | null)[]} sets - Always length 5
 *
 * @typedef {Object} ActiveSession
 * @property {string} id
 * @property {number} startedAt
 * @property {ActiveExercise[]} exercises
 * @property {string} notes
 *
 * @typedef {Object} RestTimer
 * @property {number} startedAt
 * @property {number} durationMs
 * @property {number} endsAt
 * @property {string} sourceKey
 * @property {boolean} completedAlertSent
 *
 * @typedef {Object} CompletedExerciseSummary
 * @property {string} exerciseId
 * @property {string} name
 * @property {ExerciseMode} mode
 * @property {number | null} weight
 * @property {number} targetReps
 * @property {(number | null)[]} sets
 * @property {boolean} succeeded
 * @property {number | null} nextWeight
 * @property {number} weightDelta
 * @property {number} [failStreak]
 * @property {boolean} [deloadRecommended]
 * @property {number | null} [deloadWeight]
 *
 * @typedef {Object} SessionRecord
 * @property {string} id
 * @property {number} startedAt
 * @property {number} finishedAt
 * @property {CompletedExerciseSummary[]} exercises
 * @property {string} [notes]
 * @property {'none' | 'pending' | 'synced' | 'failed'} [syncStatus]
 * @property {string} [syncError]
 *
 * @typedef {Object} Settings
 * @property {number} restSeconds
 * @property {boolean} soundEnabled
 * @property {'light' | 'dark'} theme
 * @property {string} sheetsWebhookUrl
 * @property {number} barWeightLb
 * @property {boolean} hasMicroPlates
 *
 * @typedef {Object} AppState
 * @property {number} version
 * @property {Exercise[]} exercises
 * @property {ActiveSession | null} activeSession
 * @property {RestTimer | null} restTimer
 * @property {SessionRecord[]} history
 * @property {Settings} settings
 * @property {string[]} lastSelectedIds
 */

/**
 * Create the default 5 exercises matching the user's routine and post-Dec 28 progression.
 * @returns {Exercise[]}
 */
export function createDefaultExercises() {
  return [
    {
      id: 'pull-ups',
      name: 'Pull Ups',
      mode: 'bodyweight_reps',
      currentWeight: null,
      incrementLb: 0,
      targetReps: 4,
      failStreak: 0,
    },
    {
      id: 'squat',
      name: 'Squats',
      mode: 'weighted',
      currentWeight: 119.1,
      incrementLb: DEFAULT_WEIGHT_INCREMENT_LB,
      targetReps: 5,
      failStreak: 0,
    },
    {
      id: 'overhead-press',
      name: 'Military Press',
      mode: 'weighted',
      currentWeight: 69.1,
      incrementLb: DEFAULT_WEIGHT_INCREMENT_LB,
      targetReps: 5,
      failStreak: 0,
    },
    {
      id: 'bench-press',
      name: 'Bench Press',
      mode: 'weighted',
      currentWeight: 99.1,
      incrementLb: DEFAULT_WEIGHT_INCREMENT_LB,
      targetReps: 5,
      failStreak: 0,
    },
    {
      id: 'deadlift',
      name: 'Deadlifts',
      mode: 'weighted',
      currentWeight: 99.1,
      incrementLb: DEADLIFT_WEIGHT_INCREMENT_LB,
      targetReps: 5,
      failStreak: 0,
    },
  ];
}

/**
 * Initial seeded session from 2026-12-28 (already synced to Google Sheets).
 * @returns {SessionRecord[]}
 */
export function createInitialHistory() {
  const startedAt = new Date('2026-12-28T18:15:00-05:00').getTime();
  const finishedAt = new Date('2026-12-28T19:00:00-05:00').getTime();
  return [
    {
      id: 'seed-2026-12-28',
      startedAt,
      finishedAt,
      notes: '20kg bar baseline session',
      syncStatus: 'synced',
      syncError: '',
      exercises: [
        {
          exerciseId: 'pull-ups',
          name: 'Pull Ups',
          mode: 'bodyweight_reps',
          weight: null,
          targetReps: 4,
          sets: [3, 3, 4, 3, 3],
          succeeded: false,
          nextWeight: null,
          weightDelta: 0,
        },
        {
          exerciseId: 'squat',
          name: 'Squats',
          mode: 'weighted',
          weight: 114.1,
          targetReps: 5,
          sets: [5, 5, 5, 5, 5],
          succeeded: true,
          nextWeight: 119.1,
          weightDelta: 5,
        },
        {
          exerciseId: 'overhead-press',
          name: 'Military Press',
          mode: 'weighted',
          weight: 64.1,
          targetReps: 5,
          sets: [5, 5, 5, 5, 5],
          succeeded: true,
          nextWeight: 69.1,
          weightDelta: 5,
        },
        {
          exerciseId: 'bench-press',
          name: 'Bench Press',
          mode: 'weighted',
          weight: 94.1,
          targetReps: 5,
          sets: [5, 5, 5, 5, 5],
          succeeded: true,
          nextWeight: 99.1,
          weightDelta: 5,
        },
        {
          exerciseId: 'deadlift',
          name: 'Deadlifts',
          mode: 'weighted',
          weight: 94.1,
          targetReps: 5,
          sets: [5, 5, 5, 5, 5],
          succeeded: true,
          nextWeight: 99.1,
          weightDelta: 5,
        },
      ],
    },
  ];
}

/**
 * @returns {AppState}
 */
export function createDefaultState() {
  const exercises = createDefaultExercises();
  return {
    version: STATE_VERSION,
    exercises,
    activeSession: null,
    restTimer: null,
    history: createInitialHistory(),
    settings: {
      restSeconds: DEFAULT_REST_SECONDS,
      soundEnabled: true,
      theme: 'light',
      sheetsWebhookUrl: DEFAULT_SHEETS_WEBHOOK_URL,
      barWeightLb: DEFAULT_BAR_WEIGHT_LB,
      hasMicroPlates: false,
    },
    lastSelectedIds: ['pull-ups', 'squat', 'overhead-press', 'bench-press', 'deadlift'],
  };
}

/**
 * Round weights cleanly to nearest 0.5 lb to avoid floating point artifacts.
 * @param {number} value
 * @returns {number}
 */
export function roundWeight(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Format weight neatly (e.g., 135 -> "135", 137.5 -> "137.5").
 * @param {number | null} weight
 * @returns {string}
 */
export function formatWeight(weight) {
  if (weight === null || Number.isNaN(weight)) return 'Set weight';
  return Number.isInteger(weight) ? `${weight} lb` : `${weight.toFixed(1)} lb`;
}

/**
 * Check whether an exercise has its required initial values configured.
 * Weighted exercises require starting weight (>= 0) and target reps (>= 1).
 * Bodyweight rep-goal exercises (Pull-Ups) require target reps (>= 1).
 * @param {Exercise} exercise
 * @returns {boolean}
 */
export function isExerciseConfigured(exercise) {
  const hasValidReps =
    typeof exercise.targetReps === 'number' &&
    Number.isInteger(exercise.targetReps) &&
    exercise.targetReps >= 1;
  if (!hasValidReps) return false;
  if (exercise.mode === 'weighted') {
    return (
      typeof exercise.currentWeight === 'number' &&
      Number.isFinite(exercise.currentWeight) &&
      exercise.currentWeight >= 0
    );
  }
  return true;
}

/**
 * Tap cycle for a single set circle:
 *   null -> targetReps (full completion / success!)
 *   n (> 0) -> n - 1 (reducing reps down to indicate failure)
 *   0 -> null (reset to unlogged)
 *
 * @param {number | null} current
 * @param {number} targetReps
 * @returns {{ next: number | null, isSuccess: boolean }}
 */
export function cycleSetRep(current, targetReps) {
  const goal = Math.max(1, Math.floor(targetReps));
  if (current === null) {
    return { next: goal, isSuccess: true };
  }
  if (current > 0) {
    return { next: current - 1, isSuccess: false };
  }
  return { next: null, isSuccess: false };
}

/**
 * Check if all 5 sets of an active exercise met or exceeded targetReps.
 * @param {ActiveExercise} activeExercise
 * @returns {boolean}
 */
export function isExerciseSucceeded(activeExercise) {
  return (
    activeExercise.sets.length === SETS_PER_EXERCISE &&
    activeExercise.sets.every(
      (reps) => reps !== null && reps >= activeExercise.targetReps
    )
  );
}

/**
 * Create a clean unconfigured catalog for a brand-new user account before syncing their Sheet.
 * @returns {AppState}
 */
export function createBlankAccountState() {
  return {
    version: STATE_VERSION,
    exercises: [
      {
        id: 'pull-ups',
        name: 'Pull Ups',
        mode: 'bodyweight_reps',
        currentWeight: null,
        incrementLb: 0,
        targetReps: null,
        failStreak: 0,
      },
      {
        id: 'squat',
        name: 'Squats',
        mode: 'weighted',
        currentWeight: null,
        incrementLb: DEFAULT_WEIGHT_INCREMENT_LB,
        targetReps: 5,
        failStreak: 0,
      },
      {
        id: 'overhead-press',
        name: 'Military Press',
        mode: 'weighted',
        currentWeight: null,
        incrementLb: DEFAULT_WEIGHT_INCREMENT_LB,
        targetReps: 5,
        failStreak: 0,
      },
      {
        id: 'bench-press',
        name: 'Bench Press',
        mode: 'weighted',
        currentWeight: null,
        incrementLb: DEFAULT_WEIGHT_INCREMENT_LB,
        targetReps: 5,
        failStreak: 0,
      },
      {
        id: 'deadlift',
        name: 'Deadlifts',
        mode: 'weighted',
        currentWeight: null,
        incrementLb: DEADLIFT_WEIGHT_INCREMENT_LB,
        targetReps: 5,
        failStreak: 0,
      },
    ],
    activeSession: null,
    restTimer: null,
    history: [],
    settings: {
      restSeconds: DEFAULT_REST_SECONDS,
      soundEnabled: true,
      theme: 'light',
      sheetsWebhookUrl: DEFAULT_SHEETS_WEBHOOK_URL,
      barWeightLb: DEFAULT_BAR_WEIGHT_LB,
      hasMicroPlates: false,
    },
    lastSelectedIds: ['pull-ups', 'squat', 'overhead-press', 'bench-press', 'deadlift'],
  };
}

/**
 * Validate and sanitize an incoming state object (from localStorage or import).
 * @param {unknown} raw
 * @param {AppState} [fallbackOverride]
 * @returns {AppState}
 */
export function hydrateState(raw, fallbackOverride = null) {
  const fallback = fallbackOverride || createDefaultState();
  if (!raw || typeof raw !== 'object') return fallback;

  const candidate = /** @type {Record<string, any>} */ (raw);
  const settings = {
    restSeconds: clampInt(candidate.settings?.restSeconds, 10, 600, DEFAULT_REST_SECONDS),
    soundEnabled:
      typeof candidate.settings?.soundEnabled === 'boolean'
        ? candidate.settings.soundEnabled
        : true,
    theme: candidate.settings?.theme === 'dark' ? 'dark' : 'light',
    sheetsWebhookUrl:
      typeof candidate.settings?.sheetsWebhookUrl === 'string' &&
      candidate.settings.sheetsWebhookUrl.trim() !== ''
        ? candidate.settings.sheetsWebhookUrl.trim()
        : DEFAULT_SHEETS_WEBHOOK_URL,
    barWeightLb:
      typeof candidate.settings?.barWeightLb === 'number' &&
      Number.isFinite(candidate.settings.barWeightLb) &&
      candidate.settings.barWeightLb >= 0
        ? roundWeight(candidate.settings.barWeightLb)
        : DEFAULT_BAR_WEIGHT_LB,
    hasMicroPlates:
      typeof candidate.settings?.hasMicroPlates === 'boolean'
        ? candidate.settings.hasMicroPlates
        : false,
  };

  // Seamless one-time migration from earlier unedited seed states -> v4 (+5 lb increments, no micro-plates)
  const rawVersion = typeof candidate.version === 'number' ? candidate.version : 1;
  const rawHistory = Array.isArray(candidate.history) ? candidate.history : [];
  const onlySeedHistory =
    rawHistory.length === 0 ||
    (rawHistory.length === 1 && rawHistory[0]?.id === 'seed-2026-12-28');
  if (rawVersion < STATE_VERSION && onlySeedHistory && !candidate.activeSession) {
    return {
      ...fallback,
      settings: {
        ...settings,
        hasMicroPlates: false,
      },
    };
  }

  const exercises = Array.isArray(candidate.exercises) && candidate.exercises.length > 0
    ? candidate.exercises.map(sanitizeExercise)
    : fallback.exercises;

  const validIds = new Set(exercises.map((e) => e.id));
  const lastSelectedIds = Array.isArray(candidate.lastSelectedIds)
    ? candidate.lastSelectedIds.filter((id) => typeof id === 'string' && validIds.has(id))
    : exercises.map((e) => e.id);

  const history = rawHistory;
  const activeSession = sanitizeActiveSession(candidate.activeSession);
  const restTimer = sanitizeRestTimer(candidate.restTimer);

  return {
    version: STATE_VERSION,
    exercises,
    activeSession,
    restTimer,
    history,
    settings,
    lastSelectedIds: lastSelectedIds.length > 0 ? lastSelectedIds : exercises.map((e) => e.id),
  };
}

function sanitizeExercise(raw) {
  const mode = raw?.mode === 'bodyweight_reps' ? 'bodyweight_reps' : 'weighted';
  const id = typeof raw?.id === 'string' && raw.id.trim() ? raw.id.trim() : makeId('ex');
  const name = typeof raw?.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Exercise';
  const currentWeight =
    mode === 'weighted' && typeof raw?.currentWeight === 'number' && Number.isFinite(raw.currentWeight) && raw.currentWeight >= 0
      ? roundWeight(raw.currentWeight)
      : null;
  const incrementLb =
    mode === 'weighted' && typeof raw?.incrementLb === 'number' && Number.isFinite(raw.incrementLb) && raw.incrementLb >= 0
      ? roundWeight(raw.incrementLb)
      : mode === 'weighted'
        ? DEFAULT_WEIGHT_INCREMENT_LB
        : 0;
  const targetReps =
    typeof raw?.targetReps === 'number' && Number.isInteger(raw.targetReps) && raw.targetReps >= 1
      ? raw.targetReps
      : null;

  const failStreak =
    mode === 'weighted' && typeof raw?.failStreak === 'number' && Number.isInteger(raw.failStreak) && raw.failStreak >= 0
      ? raw.failStreak
      : 0;

  return { id, name, mode, currentWeight, incrementLb, targetReps, failStreak };
}

function sanitizeActiveSession(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.exercises) || raw.exercises.length === 0) {
    return null;
  }
  return {
    id: typeof raw.id === 'string' ? raw.id : makeId('sess'),
    startedAt: typeof raw.startedAt === 'number' ? raw.startedAt : Date.now(),
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    exercises: raw.exercises.map((ex) => ({
      exerciseId: String(ex.exerciseId),
      name: String(ex.name || 'Exercise'),
      mode: ex.mode === 'bodyweight_reps' ? 'bodyweight_reps' : 'weighted',
      weight:
        ex.mode === 'bodyweight_reps'
          ? null
          : typeof ex.weight === 'number' && Number.isFinite(ex.weight)
            ? roundWeight(ex.weight)
            : 0,
      incrementLb:
        ex.mode === 'bodyweight_reps'
          ? 0
          : typeof ex.incrementLb === 'number' && Number.isFinite(ex.incrementLb)
            ? roundWeight(ex.incrementLb)
            : DEFAULT_WEIGHT_INCREMENT_LB,
      targetReps: clampInt(ex.targetReps, 1, 100, 5),
      sets: Array.from({ length: SETS_PER_EXERCISE }, (_, idx) => {
        const val = Array.isArray(ex.sets) ? ex.sets[idx] : null;
        return typeof val === 'number' && Number.isInteger(val) && val >= 0 ? val : null;
      }),
    })),
  };
}

function sanitizeRestTimer(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (
    typeof raw.startedAt !== 'number' ||
    typeof raw.durationMs !== 'number' ||
    typeof raw.endsAt !== 'number'
  ) {
    return null;
  }
  return {
    startedAt: raw.startedAt,
    durationMs: raw.durationMs,
    endsAt: raw.endsAt,
    sourceKey: String(raw.sourceKey || ''),
    completedAlertSent: Boolean(raw.completedAlertSent),
  };
}

function clampInt(val, min, max, fallback) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, Math.round(val)));
}

export function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Start a new workout session with selected exercise IDs and optional initial/override values.
 * Overrides persist back onto the exercise definitions so initial setup is saved immediately.
 *
 * @param {AppState} state
 * @param {string[]} selectedIds
 * @param {Record<string, { weight?: number | null, targetReps?: number | null }>} [overrides]
 * @param {number} [nowMs]
 * @returns {AppState}
 */
export function startSession(state, selectedIds, overrides = {}, nowMs = Date.now()) {
  if (!Array.isArray(selectedIds) || selectedIds.length === 0) {
    throw new Error('Select at least one exercise to start a session.');
  }

  const selectedSet = new Set(selectedIds);
  // Apply any provided starting weight / rep goal overrides onto the catalog
  const updatedExercises = state.exercises.map((ex) => {
    if (!selectedSet.has(ex.id)) return ex;
    const ov = overrides[ex.id];
    if (!ov) return ex;

    const nextWeight =
      ex.mode === 'weighted' && ov.weight !== undefined && ov.weight !== null
        ? roundWeight(Number(ov.weight))
        : ex.currentWeight;
    const nextReps =
      ov.targetReps !== undefined && ov.targetReps !== null
        ? Math.round(Number(ov.targetReps))
        : ex.targetReps;

    return {
      ...ex,
      currentWeight: nextWeight,
      targetReps: nextReps,
    };
  });

  const chosen = updatedExercises.filter((ex) => selectedSet.has(ex.id));
  if (chosen.length === 0) {
    throw new Error('No matching exercises selected.');
  }

  // Validate initial use requirement: every selected exercise must have required weight & reps
  const unconfigured = chosen.filter((ex) => !isExerciseConfigured(ex));
  if (unconfigured.length > 0) {
    const names = unconfigured.map((e) => e.name).join(', ');
    throw new Error(`Enter starting values before starting: ${names}`);
  }

  /** @type {ActiveSession} */
  const activeSession = {
    id: makeId('sess'),
    startedAt: nowMs,
    notes: '',
    exercises: chosen.map((ex) => ({
      exerciseId: ex.id,
      name: ex.name,
      mode: ex.mode,
      weight: ex.mode === 'weighted' ? ex.currentWeight : null,
      incrementLb: ex.mode === 'weighted' ? ex.incrementLb : 0,
      targetReps: /** @type {number} */ (ex.targetReps),
      sets: Array(SETS_PER_EXERCISE).fill(null),
    })),
  };

  return {
    ...state,
    exercises: updatedExercises,
    activeSession,
    restTimer: null,
    lastSelectedIds: chosen.map((ex) => ex.id),
  };
}

/**
 * Tap a set circle in the active session.
 * Every successful set (empty -> targetReps) starts/resets the rest timer to settings.restSeconds.
 *
 * @param {AppState} state
 * @param {string} exerciseId
 * @param {number} setIndex
 * @param {number} [nowMs]
 * @returns {{ state: AppState, timerStarted: boolean, nextReps: number | null }}
 */
export function tapSet(state, exerciseId, setIndex, nowMs = Date.now()) {
  if (!state.activeSession) {
    return { state, timerStarted: false, nextReps: null };
  }
  if (setIndex < 0 || setIndex >= SETS_PER_EXERCISE) {
    return { state, timerStarted: false, nextReps: null };
  }

  let timerStarted = false;
  let nextRepsResult = null;
  let nextTimer = state.restTimer;
  const sourceKey = `${exerciseId}:${setIndex}`;

  const updatedExercises = state.activeSession.exercises.map((ex) => {
    if (ex.exerciseId !== exerciseId) return ex;
    const current = ex.sets[setIndex];
    const { next, isSuccess } = cycleSetRep(current, ex.targetReps);
    nextRepsResult = next;

    const nextSets = [...ex.sets];
    nextSets[setIndex] = next;

    if (isSuccess) {
      timerStarted = true;
      const durationMs = state.settings.restSeconds * 1000;
      nextTimer = {
        startedAt: nowMs,
        durationMs,
        endsAt: nowMs + durationMs,
        sourceKey,
        completedAlertSent: false,
      };
    } else if (next === null && state.restTimer?.sourceKey === sourceKey) {
      // User cleared the exact set that triggered the active timer
      nextTimer = null;
    }

    return { ...ex, sets: nextSets };
  });

  return {
    state: {
      ...state,
      activeSession: {
        ...state.activeSession,
        exercises: updatedExercises,
      },
      restTimer: nextTimer,
    },
    timerStarted,
    nextReps: nextRepsResult,
  };
}

/**
 * Compute a 10% deload weight snapped cleanly to the barbell + plate increment grid.
 * @param {number} weightLb
 * @param {number} [barWeightLb]
 * @param {number} [stepLb]
 * @returns {number}
 */
export function computeDeloadWeight(
  weightLb,
  barWeightLb = DEFAULT_BAR_WEIGHT_LB,
  stepLb = DEFAULT_WEIGHT_INCREMENT_LB
) {
  const safeStep = stepLb > 0 ? stepLb : 5;
  const rawTarget = weightLb * 0.9;
  if (rawTarget <= barWeightLb) return roundWeight(barWeightLb);
  const plates = rawTarget - barWeightLb;
  const snappedPlates = Math.max(0, Math.round(plates / safeStep) * safeStep);
  return roundWeight(barWeightLb + snappedPlates);
}

/**
 * Compute progressive warmup sets for a weighted working lift.
 * Returns empty array if working weight is near empty bar.
 *
 * @param {number | null} workingWeightLb
 * @param {number} [barWeightLb]
 * @param {number} [stepLb]
 * @param {boolean} [hasMicroPlates]
 * @returns {{ label: string, weightLb: number, platesCalc: ReturnType<typeof calculatePlatesPerSide> }[]}
 */
export function calculateWarmupSets(
  workingWeightLb,
  barWeightLb = DEFAULT_BAR_WEIGHT_LB,
  stepLb = DEFAULT_WEIGHT_INCREMENT_LB,
  hasMicroPlates = false
) {
  if (workingWeightLb === null || !Number.isFinite(workingWeightLb)) return [];
  const loadable = roundWeight(workingWeightLb - barWeightLb);
  if (loadable < 15) return [];

  const grid = hasMicroPlates ? 2.5 : Math.max(5, stepLb || 5);
  const snap = (pct) => {
    const rawPlates = workingWeightLb * pct - barWeightLb;
    const steps = Math.max(1, Math.floor(rawPlates / grid));
    return roundWeight(barWeightLb + steps * grid);
  };

  /** @type {{ label: string, weightLb: number }[]} */
  const rawSets = [{ label: '2×5', weightLb: roundWeight(barWeightLb) }];

  if (loadable >= 45) {
    const w50 = snap(0.5);
    if (w50 > barWeightLb && w50 < workingWeightLb) {
      rawSets.push({ label: '1×5', weightLb: w50 });
    }
  }

  const w75 = snap(0.75);
  const prev = rawSets[rawSets.length - 1].weightLb;
  if (w75 > prev && w75 < workingWeightLb) {
    rawSets.push({ label: '1×3', weightLb: w75 });
  }

  return rawSets.map((s) => ({
    ...s,
    platesCalc: calculatePlatesPerSide(s.weightLb, barWeightLb, hasMicroPlates),
  }));
}

/**
 * Update notes attached to the active session.
 * @param {AppState} state
 * @param {string} notes
 * @returns {AppState}
 */
export function updateActiveSessionNotes(state, notes) {
  if (!state.activeSession) return state;
  return {
    ...state,
    activeSession: {
      ...state.activeSession,
      notes: String(notes || '').slice(0, 280),
    },
  };
}

/**
 * Apply a 10% deload to a weighted exercise and reset its failure streak.
 * @param {AppState} state
 * @param {string} exerciseId
 * @returns {AppState}
 */
export function applyDeload(state, exerciseId) {
  const { barWeightLb } = state.settings;
  return {
    ...state,
    exercises: state.exercises.map((ex) => {
      if (ex.id !== exerciseId || ex.mode !== 'weighted' || ex.currentWeight === null) {
        return ex;
      }
      const nextWeight = computeDeloadWeight(ex.currentWeight, barWeightLb, ex.incrementLb);
      return {
        ...ex,
        currentWeight: nextWeight,
        failStreak: 0,
      };
    }),
  };
}

/**
 * Finish the active session:
 * - Logs each exercise's weight, reps, success state, and session notes into history.
 * - Automatically increases weight by incrementLb for each weighted exercise where all 5 sets succeeded.
 * - Tracks consecutive failStreak and flags a 10% deload recommendation on 3 misses in a row.
 *
 * @param {AppState} state
 * @param {number} [nowMs]
 * @returns {{ state: AppState, record: SessionRecord | null }}
 */
export function finishSession(state, nowMs = Date.now()) {
  if (!state.activeSession) {
    return { state, record: null };
  }

  const catalogById = new Map(state.exercises.map((e) => [e.id, e]));
  const progressionMap = new Map();
  /** @type {CompletedExerciseSummary[]} */
  const summaries = state.activeSession.exercises.map((ex) => {
    const succeeded = isExerciseSucceeded(ex);
    const catalogEx = catalogById.get(ex.exerciseId);
    const prevStreak = catalogEx?.failStreak || 0;
    let nextWeight = ex.weight;
    let weightDelta = 0;
    let nextFailStreak = 0;
    let deloadRecommended = false;
    let deloadWeight = null;

    if (ex.mode === 'weighted' && ex.weight !== null) {
      if (succeeded) {
        weightDelta = ex.incrementLb;
        nextWeight = roundWeight(ex.weight + ex.incrementLb);
        nextFailStreak = 0;
      } else {
        nextFailStreak = prevStreak + 1;
        if (nextFailStreak >= DELOAD_STRIKE_THRESHOLD) {
          deloadRecommended = true;
          deloadWeight = computeDeloadWeight(
            ex.weight,
            state.settings.barWeightLb,
            ex.incrementLb
          );
        }
      }
      progressionMap.set(ex.exerciseId, {
        currentWeight: nextWeight,
        targetReps: ex.targetReps,
        failStreak: nextFailStreak,
      });
    } else {
      progressionMap.set(ex.exerciseId, {
        targetReps: ex.targetReps,
        failStreak: 0,
      });
    }

    return {
      exerciseId: ex.exerciseId,
      name: ex.name,
      mode: ex.mode,
      weight: ex.weight,
      targetReps: ex.targetReps,
      sets: [...ex.sets],
      succeeded,
      nextWeight,
      weightDelta,
      failStreak: nextFailStreak,
      deloadRecommended,
      deloadWeight,
    };
  });

  /** @type {SessionRecord} */
  const record = {
    id: state.activeSession.id,
    startedAt: state.activeSession.startedAt,
    finishedAt: nowMs,
    notes: (state.activeSession.notes || '').trim(),
    exercises: summaries,
    syncStatus: state.settings.sheetsWebhookUrl ? 'pending' : 'none',
    syncError: '',
  };

  const nextExercises = state.exercises.map((ex) => {
    const prog = progressionMap.get(ex.id);
    if (!prog) return ex;
    return {
      ...ex,
      ...(ex.mode === 'weighted' && prog.currentWeight !== undefined
        ? { currentWeight: prog.currentWeight }
        : {}),
      targetReps: prog.targetReps,
      failStreak: prog.failStreak,
    };
  });

  return {
    state: {
      ...state,
      exercises: nextExercises,
      activeSession: null,
      restTimer: null,
      history: [record, ...state.history],
    },
    record,
  };
}

/**
 * Cancel/discard the active session without logging or applying progression.
 * @param {AppState} state
 * @returns {AppState}
 */
export function cancelSession(state) {
  return {
    ...state,
    activeSession: null,
    restTimer: null,
  };
}

/**
 * Update an exercise in the catalog (name, mode, currentWeight, incrementLb, targetReps).
 * Also mirrors name/increment changes into the active session if that exercise is live.
 *
 * @param {AppState} state
 * @param {string} exerciseId
 * @param {Partial<Omit<Exercise, 'id'>>} patch
 * @returns {AppState}
 */
export function updateExercise(state, exerciseId, patch) {
  const nextExercises = state.exercises.map((ex) => {
    if (ex.id !== exerciseId) return ex;
    const mode = patch.mode ?? ex.mode;
    const name =
      typeof patch.name === 'string' && patch.name.trim()
        ? patch.name.trim()
        : ex.name;
    const currentWeight =
      mode === 'bodyweight_reps'
        ? null
        : patch.currentWeight !== undefined
          ? patch.currentWeight === null
            ? null
            : roundWeight(Math.max(0, Number(patch.currentWeight)))
          : ex.currentWeight;
    const incrementLb =
      mode === 'bodyweight_reps'
        ? 0
        : patch.incrementLb !== undefined
          ? roundWeight(Math.max(0, Number(patch.incrementLb)))
          : ex.incrementLb || DEFAULT_WEIGHT_INCREMENT_LB;
    const targetReps =
      patch.targetReps !== undefined
        ? patch.targetReps === null
          ? null
          : Math.max(1, Math.round(Number(patch.targetReps)))
        : ex.targetReps;

    return {
      ...ex,
      name,
      mode,
      currentWeight,
      incrementLb,
      targetReps,
      failStreak:
        patch.currentWeight !== undefined && patch.currentWeight !== ex.currentWeight
          ? 0
          : ex.failStreak || 0,
    };
  });

  let nextActive = state.activeSession;
  if (nextActive) {
    const updatedCatalog = nextExercises.find((e) => e.id === exerciseId);
    if (updatedCatalog) {
      nextActive = {
        ...nextActive,
        exercises: nextActive.exercises.map((aex) => {
          if (aex.exerciseId !== exerciseId) return aex;
          return {
            ...aex,
            name: updatedCatalog.name,
            mode: updatedCatalog.mode,
            incrementLb: updatedCatalog.incrementLb,
            weight:
              updatedCatalog.mode === 'weighted'
                ? updatedCatalog.currentWeight ?? aex.weight
                : null,
            targetReps: updatedCatalog.targetReps ?? aex.targetReps,
          };
        }),
      };
    }
  }

  return {
    ...state,
    exercises: nextExercises,
    activeSession: nextActive,
  };
}

/**
 * Adjust the weight or target reps of an exercise during an active session
 * (and keep catalog synced so user edits persist cleanly).
 *
 * @param {AppState} state
 * @param {string} exerciseId
 * @param {{ weight?: number, targetReps?: number }} patch
 * @returns {AppState}
 */
export function updateActiveExerciseTarget(state, exerciseId, patch) {
  if (!state.activeSession) return state;

  const nextActiveExercises = state.activeSession.exercises.map((aex) => {
    if (aex.exerciseId !== exerciseId) return aex;
    const weight =
      aex.mode === 'weighted' && patch.weight !== undefined
        ? roundWeight(Math.max(0, Number(patch.weight)))
        : aex.weight;
    const targetReps =
      patch.targetReps !== undefined
        ? Math.max(1, Math.round(Number(patch.targetReps)))
        : aex.targetReps;
    return { ...aex, weight, targetReps };
  });

  const nextCatalog = state.exercises.map((ex) => {
    if (ex.id !== exerciseId) return ex;
    return {
      ...ex,
      ...(ex.mode === 'weighted' && patch.weight !== undefined
        ? { currentWeight: roundWeight(Math.max(0, Number(patch.weight))) }
        : {}),
      ...(patch.targetReps !== undefined
        ? { targetReps: Math.max(1, Math.round(Number(patch.targetReps))) }
        : {}),
    };
  });

  return {
    ...state,
    exercises: nextCatalog,
    activeSession: {
      ...state.activeSession,
      exercises: nextActiveExercises,
    },
  };
}

/**
 * Add a custom exercise to the catalog.
 * @param {AppState} state
 * @param {{ name: string, mode: ExerciseMode, currentWeight?: number | null, incrementLb?: number, targetReps?: number | null }} input
 * @returns {AppState}
 */
export function addExercise(state, input) {
  const name = String(input.name || '').trim();
  if (!name) throw new Error('Exercise name is required.');

  const mode = input.mode === 'bodyweight_reps' ? 'bodyweight_reps' : 'weighted';
  /** @type {Exercise} */
  const created = {
    id: makeId('ex'),
    name,
    mode,
    currentWeight:
      mode === 'weighted' && input.currentWeight !== undefined && input.currentWeight !== null
        ? roundWeight(Math.max(0, Number(input.currentWeight)))
        : null,
    incrementLb:
      mode === 'weighted'
        ? roundWeight(Math.max(0, Number(input.incrementLb ?? DEFAULT_WEIGHT_INCREMENT_LB)))
        : 0,
    targetReps:
      input.targetReps !== undefined && input.targetReps !== null
        ? Math.max(1, Math.round(Number(input.targetReps)))
        : mode === 'weighted'
          ? 5
          : null,
    failStreak: 0,
  };

  return {
    ...state,
    exercises: [...state.exercises, created],
    lastSelectedIds: [...state.lastSelectedIds, created.id],
  };
}

/**
 * Remove an exercise from the catalog (must keep at least 1 exercise).
 * @param {AppState} state
 * @param {string} exerciseId
 * @returns {AppState}
 */
export function deleteExercise(state, exerciseId) {
  if (state.exercises.length <= 1) {
    throw new Error('Keep at least one exercise.');
  }
  return {
    ...state,
    exercises: state.exercises.filter((e) => e.id !== exerciseId),
    lastSelectedIds: state.lastSelectedIds.filter((id) => id !== exerciseId),
  };
}

/**
 * Move an exercise up (-1) or down (+1) in the catalog order.
 * Keeps lastSelectedIds ordered consistently with the catalog.
 * @param {AppState} state
 * @param {string} exerciseId
 * @param {-1 | 1} direction
 * @returns {AppState}
 */
export function moveExercise(state, exerciseId, direction) {
  const idx = state.exercises.findIndex((e) => e.id === exerciseId);
  if (idx === -1) return state;
  const targetIdx = idx + direction;
  if (targetIdx < 0 || targetIdx >= state.exercises.length) return state;

  const nextExercises = [...state.exercises];
  [nextExercises[idx], nextExercises[targetIdx]] = [
    nextExercises[targetIdx],
    nextExercises[idx],
  ];

  const selectedSet = new Set(state.lastSelectedIds);
  const nextSelectedIds = nextExercises
    .map((e) => e.id)
    .filter((id) => selectedSet.has(id));

  return {
    ...state,
    exercises: nextExercises,
    lastSelectedIds: nextSelectedIds,
  };
}

/**
 * Move an exercise up (-1) or down (+1) inside the currently active session.
 * Preserves all logged sets and weights.
 * @param {AppState} state
 * @param {string} exerciseId
 * @param {-1 | 1} direction
 * @returns {AppState}
 */
export function moveActiveExercise(state, exerciseId, direction) {
  if (!state.activeSession) return state;
  const list = state.activeSession.exercises;
  const idx = list.findIndex((e) => e.exerciseId === exerciseId);
  if (idx === -1) return state;
  const targetIdx = idx + direction;
  if (targetIdx < 0 || targetIdx >= list.length) return state;

  const nextList = [...list];
  [nextList[idx], nextList[targetIdx]] = [nextList[targetIdx], nextList[idx]];

  return {
    ...state,
    activeSession: {
      ...state.activeSession,
      exercises: nextList,
    },
  };
}

/**
 * Update global settings (restSeconds, soundEnabled, theme).
 * @param {AppState} state
 * @param {Partial<Settings>} patch
 * @returns {AppState}
 */
export function updateSettings(state, patch) {
  return {
    ...state,
    settings: {
      restSeconds:
        patch.restSeconds !== undefined
          ? clampInt(Number(patch.restSeconds), 10, 600, state.settings.restSeconds)
          : state.settings.restSeconds,
      soundEnabled:
        patch.soundEnabled !== undefined
          ? Boolean(patch.soundEnabled)
          : state.settings.soundEnabled,
      theme:
        patch.theme === 'dark' || patch.theme === 'light'
          ? patch.theme
          : state.settings.theme,
      sheetsWebhookUrl:
        patch.sheetsWebhookUrl !== undefined
          ? String(patch.sheetsWebhookUrl).trim()
          : state.settings.sheetsWebhookUrl,
      barWeightLb:
        patch.barWeightLb !== undefined &&
        Number.isFinite(Number(patch.barWeightLb)) &&
        Number(patch.barWeightLb) >= 0
          ? roundWeight(Number(patch.barWeightLb))
          : state.settings.barWeightLb,
      hasMicroPlates:
        patch.hasMicroPlates !== undefined
          ? Boolean(patch.hasMicroPlates)
          : state.settings.hasMicroPlates,
    },
  };
}

/**
 * Calculate the exact lb plates needed on EACH side of the barbell.
 * @param {number | null} totalWeightLb
 * @param {number} [barWeightLb]
 * @param {boolean} [hasMicroPlates]
 * @returns {null | { barOnly: boolean, perSideLb: number, plates: number[], remainderLb: number }}
 */
export function calculatePlatesPerSide(
  totalWeightLb,
  barWeightLb = DEFAULT_BAR_WEIGHT_LB,
  hasMicroPlates = true
) {
  if (totalWeightLb === null || !Number.isFinite(totalWeightLb)) return null;
  const loadable = roundWeight(totalWeightLb - barWeightLb);
  if (loadable <= 0.05) {
    return { barOnly: true, perSideLb: 0, plates: [], remainderLb: 0 };
  }

  const perSideLb = Math.round((loadable / 2) * 100) / 100;
  const available = hasMicroPlates
    ? STANDARD_PLATES_LB
    : STANDARD_PLATES_LB.filter((p) => p >= 2.5);

  const plates = [];
  let remaining = perSideLb;
  for (const plate of available) {
    while (remaining + 0.001 >= plate) {
      plates.push(plate);
      remaining = Math.round((remaining - plate) * 100) / 100;
    }
  }

  return {
    barOnly: false,
    perSideLb,
    plates,
    remainderLb: remaining > 0.05 ? remaining : 0,
  };
}

/**
 * Reconstruct session history and latest exercise progression idempotently from
 * rows returned by Google Apps Script pull_history.
 * Guards raw external values at this boundary and produces clean domain records.
 *
 * @param {AppState} state
 * @param {Array<Record<string, any>>} rawRows
 * @returns {{ state: AppState, importedSessions: number }}
 */
export function applyPulledSheetData(state, rawRows) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    return { state, importedSessions: 0 };
  }

  const catalogByLowerName = new Map(
    state.exercises.map((ex) => [ex.name.trim().toLowerCase(), ex])
  );
  const nextExercises = state.exercises.map((ex) => ({ ...ex }));

  /** @type {Map<string, { id: string, startedAt: number, finishedAt: number, notes: string, exercises: CompletedExerciseSummary[] }>} */
  const sessionMap = new Map();

  for (const row of rawRows) {
    const exerciseName = String(row.exercise || '').trim();
    if (!exerciseName) continue;

    const dateStr = String(row.date || '').trim();
    const timeStr = String(row.time || '12:00:00').trim() || '12:00:00';
    const parsedTs = Date.parse(`${dateStr}T${timeStr}`);
    const finishedAt = Number.isFinite(parsedTs) ? parsedTs : Date.now();
    const durationMin = Math.max(1, Number(row.durationMin) || 30);
    const startedAt = finishedAt - durationMin * 60_000;
    const sessionId =
      String(row.sessionId || '').trim() || `sheet-${dateStr || finishedAt}-${timeStr}`;

    const modeStr = String(row.mode || '').toLowerCase();
    const mode = modeStr.includes('rep') ? 'bodyweight_reps' : 'weighted';
    const weightNum =
      mode === 'weighted' && row.weightLb !== '' && row.weightLb !== null && row.weightLb !== undefined
        ? roundWeight(Number(row.weightLb))
        : null;
    const nextWeightNum =
      mode === 'weighted' && row.nextWeightLb !== '' && row.nextWeightLb !== null && row.nextWeightLb !== undefined
        ? roundWeight(Number(row.nextWeightLb))
        : weightNum;
    const deltaNum =
      mode === 'weighted' && row.weightDeltaLb !== '' && row.weightDeltaLb !== null && row.weightDeltaLb !== undefined
        ? roundWeight(Number(row.weightDeltaLb))
        : 0;
    const targetReps = Math.max(1, Math.round(Number(row.targetReps) || 5));

    const parseSet = (v) => {
      if (v === '' || v === null || v === undefined) return null;
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
    };
    const sets = [
      parseSet(row.set1),
      parseSet(row.set2),
      parseSet(row.set3),
      parseSet(row.set4),
      parseSet(row.set5),
    ];
    const succeeded = String(row.result || '').toLowerCase() === 'success';
    const note = String(row.notes || '').trim();

    let catalogEx = catalogByLowerName.get(exerciseName.toLowerCase());
    if (!catalogEx) {
      catalogEx = {
        id: makeId('ex'),
        name: exerciseName,
        mode,
        currentWeight: mode === 'weighted' ? nextWeightNum : null,
        incrementLb: mode === 'weighted' ? (deltaNum > 0 ? deltaNum : DEFAULT_WEIGHT_INCREMENT_LB) : 0,
        targetReps,
        failStreak: 0,
      };
      nextExercises.push(catalogEx);
      catalogByLowerName.set(exerciseName.toLowerCase(), catalogEx);
    }

    let bucket = sessionMap.get(sessionId);
    if (!bucket) {
      bucket = {
        id: sessionId,
        startedAt,
        finishedAt,
        notes: note,
        exercises: [],
      };
      sessionMap.set(sessionId, bucket);
    } else if (!bucket.notes && note) {
      bucket.notes = note;
    }

    bucket.exercises.push({
      exerciseId: catalogEx.id,
      name: exerciseName,
      mode,
      weight: weightNum,
      targetReps,
      sets,
      succeeded,
      nextWeight: nextWeightNum,
      weightDelta: deltaNum,
    });
  }

  /** @type {SessionRecord[]} */
  const pulledRecords = Array.from(sessionMap.values())
    .sort((a, b) => b.finishedAt - a.finishedAt)
    .map((b) => ({
      ...b,
      syncStatus: 'synced',
      syncError: '',
    }));

  // Preserve any local unsynced records not yet in the sheet
  const pulledIds = new Set(pulledRecords.map((r) => r.id));
  const localUnsynced = state.history.filter(
    (r) => !pulledIds.has(r.id) && r.syncStatus !== 'synced'
  );
  const mergedHistory = [...localUnsynced, ...pulledRecords].sort(
    (a, b) => b.finishedAt - a.finishedAt
  );

  // Recompute each exercise's latest working weight, targetReps, and consecutive failStreak chronologically
  const chronological = [...mergedHistory].reverse();
  const exerciseById = new Map(nextExercises.map((e) => [e.id, e]));
  for (const ex of nextExercises) {
    ex.failStreak = 0;
  }

  for (const rec of chronological) {
    for (const item of rec.exercises) {
      const target = exerciseById.get(item.exerciseId);
      if (!target) continue;
      target.targetReps = item.targetReps;
      if (target.mode === 'weighted') {
        if (item.nextWeight !== null && Number.isFinite(item.nextWeight)) {
          target.currentWeight = item.nextWeight;
        }
        target.failStreak = item.succeeded ? 0 : (target.failStreak || 0) + 1;
      }
    }
  }

  return {
    state: {
      ...state,
      exercises: nextExercises,
      history: mergedHistory,
    },
    importedSessions: pulledRecords.length,
  };
}

/**
 * Update the Google Sheets sync status of a logged session record.
 * @param {AppState} state
 * @param {string} recordId
 * @param {'none' | 'pending' | 'synced' | 'failed'} syncStatus
 * @param {string} [syncError]
 * @returns {AppState}
 */
export function setRecordSyncStatus(state, recordId, syncStatus, syncError = '') {
  return {
    ...state,
    history: state.history.map((rec) =>
      rec.id === recordId ? { ...rec, syncStatus, syncError } : rec
    ),
  };
}

/**
 * Adjust the running rest timer by deltaMs (e.g. +30000 or -15000).
 * @param {AppState} state
 * @param {number} deltaMs
 * @param {number} [nowMs]
 * @returns {AppState}
 */
export function adjustTimer(state, deltaMs, nowMs = Date.now()) {
  if (!state.restTimer) return state;
  const remaining = Math.max(0, state.restTimer.endsAt - nowMs);
  const nextRemaining = Math.max(1000, remaining + deltaMs);
  const nextEndsAt = nowMs + nextRemaining;
  const nextDuration = Math.max(state.restTimer.durationMs, nextRemaining);

  return {
    ...state,
    restTimer: {
      ...state.restTimer,
      durationMs: nextDuration,
      endsAt: nextEndsAt,
      completedAlertSent: false,
    },
  };
}

/**
 * Start a manual rest timer using settings.restSeconds.
 * @param {AppState} state
 * @param {number} [nowMs]
 * @returns {AppState}
 */
export function startManualTimer(state, nowMs = Date.now()) {
  const durationMs = state.settings.restSeconds * 1000;
  return {
    ...state,
    restTimer: {
      startedAt: nowMs,
      durationMs,
      endsAt: nowMs + durationMs,
      sourceKey: 'manual',
      completedAlertSent: false,
    },
  };
}

/**
 * Mark the running timer as having played its completion beep.
 * @param {AppState} state
 * @returns {AppState}
 */
export function markTimerAlerted(state) {
  if (!state.restTimer || state.restTimer.completedAlertSent) return state;
  return {
    ...state,
    restTimer: {
      ...state.restTimer,
      completedAlertSent: true,
    },
  };
}

/**
 * Dismiss / stop the rest timer.
 * @param {AppState} state
 * @returns {AppState}
 */
export function dismissTimer(state) {
  if (!state.restTimer) return state;
  return {
    ...state,
    restTimer: null,
  };
}

/**
 * Delete a history record by ID.
 * @param {AppState} state
 * @param {string} recordId
 * @returns {AppState}
 */
export function deleteHistoryRecord(state, recordId) {
  return {
    ...state,
    history: state.history.filter((r) => r.id !== recordId),
  };
}

/**
 * Format seconds as m:ss (e.g., 90 -> "1:30", 5 -> "0:05").
 * @param {number} totalSeconds
 * @returns {string}
 */
export function formatClock(totalSeconds) {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Format a timestamp or Date as local YYYY-MM-DD key.
 * @param {number | Date} input
 * @returns {string}
 */
export function toLocalDateKey(input) {
  const d = input instanceof Date ? input : new Date(input);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Exact integer day difference (keyB - keyA) immune to DST transitions.
 * @param {string} keyA - YYYY-MM-DD
 * @param {string} keyB - YYYY-MM-DD
 * @returns {number}
 */
export function diffDateKeys(keyA, keyB) {
  const [y1, m1, d1] = keyA.split('-').map(Number);
  const [y2, m2, d2] = keyB.split('-').map(Number);
  const utcA = Date.UTC(y1, m1 - 1, d1);
  const utcB = Date.UTC(y2, m2 - 1, d2);
  return Math.round((utcB - utcA) / 86_400_000);
}

/**
 * Build a Monday-first monthly calendar grid with exact workout statuses:
 * - 'worked': day has >= 1 logged session
 * - 'past': day < todayKey and not worked out (greys out cleanly, never hatched)
 * - 'potential': day >= todayKey, not worked out, and falls on every-other-day cadence (빗금질)
 * - 'upcoming': day >= todayKey, not worked out, rest day
 *
 * @param {number} year
 * @param {number} monthIndex0 - 0..11
 * @param {SessionRecord[]} history
 * @param {string} todayKey - Local YYYY-MM-DD
 */
export function buildMonthCalendar(year, monthIndex0, history, todayKey) {
  /** @type {Map<string, SessionRecord[]>} */
  const sessionsByDay = new Map();
  /** @type {string | null} */
  let latestWorkoutKey = null;

  for (const rec of history || []) {
    const key = toLocalDateKey(rec.finishedAt);
    const list = sessionsByDay.get(key) || [];
    list.push(rec);
    sessionsByDay.set(key, list);
    if (!latestWorkoutKey || key > latestWorkoutKey) {
      latestWorkoutKey = key;
    }
  }

  // Anchor future every-other-day cadence:
  // If user worked out today or yesterday, continue every 2 days from latest workout.
  // If user has no history or last worked out 2+ days ago, today is the next planned day.
  let potentialAnchor = todayKey;
  if (latestWorkoutKey) {
    const daysSinceLast = diffDateKeys(latestWorkoutKey, todayKey);
    if (daysSinceLast < 2) {
      potentialAnchor = latestWorkoutKey;
    }
  }

  const firstOfMonth = new Date(year, monthIndex0, 1);
  const daysInMonth = new Date(year, monthIndex0 + 1, 0).getDate();
  // Convert JS Sun=0..Sat=6 to Monday-first Mon=0..Sun=6
  const leadingEmpty = (firstOfMonth.getDay() + 6) % 7;
  const totalSlots = Math.ceil((leadingEmpty + daysInMonth) / 7) * 7;

  const cells = [];
  let workedCountInMonth = 0;
  let plannedCountInMonth = 0;

  for (let slot = 0; slot < totalSlots; slot++) {
    const dayNum = slot - leadingEmpty + 1;
    if (dayNum < 1 || dayNum > daysInMonth) {
      cells.push({
        inMonth: false,
        day: null,
        dateKey: null,
        status: 'empty',
        isToday: false,
        sessions: [],
      });
      continue;
    }

    const dateKey = `${year}-${String(monthIndex0 + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    const sessions = sessionsByDay.get(dateKey) || [];
    const workedOut = sessions.length > 0;
    const isToday = dateKey === todayKey;
    const isPast = dateKey < todayKey;

    /** @type {'worked' | 'past' | 'potential' | 'upcoming'} */
    let status = 'upcoming';
    if (workedOut) {
      status = 'worked';
      workedCountInMonth++;
    } else if (isPast) {
      status = 'past';
    } else {
      const offset = diffDateKeys(potentialAnchor, dateKey);
      if (offset >= 0 && offset % 2 === 0) {
        status = 'potential';
        plannedCountInMonth++;
      }
    }

    cells.push({
      inMonth: true,
      day: dayNum,
      dateKey,
      status,
      isToday,
      sessions,
    });
  }

  const monthLabel = firstOfMonth.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  return {
    year,
    monthIndex0,
    monthLabel,
    workedCountInMonth,
    plannedCountInMonth,
    cells,
  };
}
