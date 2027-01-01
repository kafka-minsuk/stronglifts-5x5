import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultState,
  cycleSetRep,
  startSession,
  tapSet,
  finishSession,
  updateExercise,
  updateSettings,
  adjustTimer,
  applyDeload,
  applyPulledSheetData,
  buildMonthCalendar,
  calculatePlatesPerSide,
  calculateWarmupSets,
  computeDeloadWeight,
  createBlankAccountState,
  diffDateKeys,
  hydrateState,
  formatClock,
  moveExercise,
  moveActiveExercise,
  setRecordSyncStatus,
  updateActiveSessionNotes,
} from '../public/js/domain.js';
import { sha256Hex, AuthStore } from '../public/js/auth.js';
import { AppStore, storageKeyForUser } from '../public/js/store.js';
import { buildSheetRows } from '../public/js/sheets.js';
import { generateBeepWavDataUrl } from '../public/js/audio.js';

test('default state provides 5 seeded exercises with Dec 28 progression, Deadlift +5lb, and Pull Ups rep-goal mode', () => {
  const state = createDefaultState();
  assert.equal(state.exercises.length, 5);
  assert.equal(state.settings.restSeconds, 90);
  assert.equal(state.settings.soundEnabled, true);
  assert.equal(state.history.length, 1);
  assert.equal(state.history[0].id, 'seed-2026-12-28');

  const deadlift = state.exercises.find((e) => e.id === 'deadlift');
  assert.equal(deadlift.name, 'Deadlifts');
  assert.equal(deadlift.incrementLb, 5);
  assert.equal(deadlift.currentWeight, 99.1);
  assert.equal(state.history[0].exercises.length, 5);

  const squat = state.exercises.find((e) => e.id === 'squat');
  assert.equal(squat.name, 'Squats');
  assert.equal(squat.incrementLb, 5);
  assert.equal(squat.currentWeight, 119.1);

  const pullups = state.exercises.find((e) => e.id === 'pull-ups');
  assert.equal(pullups.name, 'Pull Ups');
  assert.equal(pullups.mode, 'bodyweight_reps');
  assert.equal(pullups.targetReps, 4);
});

test('initial use requires starting weights for unconfigured exercises', () => {
  let state = createDefaultState();
  state = updateExercise(state, 'deadlift', { currentWeight: null });
  assert.throws(() => startSession(state, ['deadlift']), /starting values/i);

  const started = startSession(
    state,
    ['squat', 'pull-ups', 'deadlift'],
    {
      squat: { weight: 116.6, targetReps: 5 },
      'pull-ups': { targetReps: 4 },
      deadlift: { weight: 135, targetReps: 5 },
    },
    1000
  );
  assert.equal(started.activeSession.exercises.length, 3);
  assert.equal(started.activeSession.exercises[0].targetReps, 4);
  assert.equal(started.activeSession.exercises[1].weight, 116.6);
  assert.equal(started.activeSession.exercises[2].weight, 135);
  assert.deepEqual(started.activeSession.exercises[0].sets, [null, null, null, null, null]);
});

test('cycleSetRep marks target reps on first tap, counts down on failure taps, then resets', () => {
  let step = cycleSetRep(null, 5);
  assert.deepEqual(step, { next: 5, isSuccess: true });

  for (const expected of [4, 3, 2, 1, 0]) {
    step = cycleSetRep(step.next, 5);
    assert.deepEqual(step, { next: expected, isSuccess: false });
  }

  step = cycleSetRep(step.next, 5);
  assert.deepEqual(step, { next: null, isSuccess: false });
});

test('tapSet starts 1:30 rest timer on successful set and respects custom rest setting', () => {
  let state = createDefaultState();
  state = startSession(
    state,
    ['squat', 'pull-ups'],
    {
      squat: { weight: 135, targetReps: 5 },
      'pull-ups': { targetReps: 7 },
    },
    1000
  );

  // Tap Squat set 0 -> marks 5 and starts 90s rest timer
  const first = tapSet(state, 'squat', 0, 5000);
  assert.equal(first.timerStarted, true);
  assert.equal(first.nextReps, 5);
  assert.equal(first.state.restTimer.durationMs, 90_000);
  assert.equal(first.state.restTimer.endsAt, 95_000);

  // Tap again -> decrements to 4 (failure), does not restart timer
  const second = tapSet(first.state, 'squat', 0, 6000);
  assert.equal(second.timerStarted, false);
  assert.equal(second.nextReps, 4);
  assert.equal(second.state.restTimer.endsAt, 95_000);

  // Change rest setting to 2:00 (120s), then succeed on Pull-Ups set 0 -> 7 reps + 120s timer
  let custom = updateSettings(second.state, { restSeconds: 120 });
  const pullupTap = tapSet(custom, 'pull-ups', 0, 10_000);
  assert.equal(pullupTap.timerStarted, true);
  assert.equal(pullupTap.nextReps, 7);
  assert.equal(pullupTap.state.restTimer.durationMs, 120_000);
  assert.equal(pullupTap.state.restTimer.endsAt, 130_000);
});

test('finishSession logs history and auto-increments +2.5lb standard, +5lb deadlift, holds on failure, and leaves pull-ups rep-based', () => {
  let state = createDefaultState();
  state = startSession(
    state,
    ['squat', 'bench-press', 'deadlift', 'pull-ups'],
    {
      squat: { weight: 135, targetReps: 5 },
      'bench-press': { weight: 155, targetReps: 5 },
      deadlift: { weight: 225, targetReps: 5 },
      'pull-ups': { targetReps: 8 },
    },
    1000
  );

  // Squat: 5x5 success
  for (let i = 0; i < 5; i++) {
    state = tapSet(state, 'squat', i, 2000 + i * 1000).state;
  }

  // Bench Press: 5, 5, 5, 4, 3 (failure on sets 4 & 5)
  for (let i = 0; i < 5; i++) {
    state = tapSet(state, 'bench-press', i, 10_000 + i * 1000).state;
  }
  state = tapSet(state, 'bench-press', 3, 20_000).state; // 5 -> 4
  state = tapSet(state, 'bench-press', 4, 21_000).state; // 5 -> 4
  state = tapSet(state, 'bench-press', 4, 22_000).state; // 4 -> 3

  // Deadlift: 5x5 success
  for (let i = 0; i < 5; i++) {
    state = tapSet(state, 'deadlift', i, 30_000 + i * 1000).state;
  }

  // Pull-Ups: 5x8 success
  for (let i = 0; i < 5; i++) {
    state = tapSet(state, 'pull-ups', i, 40_000 + i * 1000).state;
  }

  const { state: after, record } = finishSession(state, 90_000);
  assert.equal(after.activeSession, null);
  assert.equal(after.restTimer, null);
  assert.equal(after.history.length, 2);
  assert.equal(record.exercises.length, 4);

  const squatCatalog = after.exercises.find((e) => e.id === 'squat');
  const benchCatalog = after.exercises.find((e) => e.id === 'bench-press');
  const deadliftCatalog = after.exercises.find((e) => e.id === 'deadlift');
  const pullupCatalog = after.exercises.find((e) => e.id === 'pull-ups');

  assert.equal(squatCatalog.currentWeight, 140);
  assert.equal(benchCatalog.currentWeight, 155);
  assert.equal(deadliftCatalog.currentWeight, 230);
  assert.equal(pullupCatalog.currentWeight, null);
  assert.equal(pullupCatalog.targetReps, 8);
});

test('renaming an exercise updates catalog and active session', () => {
  let state = createDefaultState();
  state = startSession(state, ['overhead-press'], { 'overhead-press': { weight: 95, targetReps: 5 } }, 1000);
  state = updateExercise(state, 'overhead-press', { name: 'Barbell Row' });

  assert.equal(state.exercises.find((e) => e.id === 'overhead-press').name, 'Barbell Row');
  assert.equal(state.activeSession.exercises[0].name, 'Barbell Row');
});

test('adjustTimer and formatClock work accurately', () => {
  let state = createDefaultState();
  state = startSession(state, ['squat'], { squat: { weight: 100, targetReps: 5 } }, 1000);
  state = tapSet(state, 'squat', 0, 10_000).state; // endsAt = 100_000

  state = adjustTimer(state, 30_000, 40_000); // remaining was 60s -> now 90s -> endsAt = 130_000
  assert.equal(state.restTimer.endsAt, 130_000);
  assert.equal(formatClock(90), '1:30');
  assert.equal(formatClock(5), '0:05');
  assert.equal(formatClock(0), '0:00');
});

test('hydrateState safely restores valid JSON and falls back on bad input', () => {
  const initial = createDefaultState();
  const roundTripped = hydrateState(JSON.parse(JSON.stringify(initial)));
  assert.deepEqual(roundTripped, initial);

  const fallback = hydrateState(null);
  assert.equal(fallback.exercises.length, 5);
});

test('auth computes standard SHA-256 and manages multi-user session tokens cleanly', () => {
  // Standard FIPS 180-4 test vector for "abc"
  assert.equal(
    sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );

  const mem = new Map();
  const mockStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };

  const auth = new AuthStore(mockStorage);
  assert.equal(auth.isAuthenticated(), false);

  auth.setSession({
    username: 'Minsuk',
    token: 'tok.123',
    sheetUrl: 'https://docs.google.com/spreadsheets/d/abc/edit',
    sheetTitle: 'My Log',
  });
  assert.equal(auth.isAuthenticated(), true);
  assert.equal(auth.getUsername(), 'minsuk');
  assert.equal(auth.getToken(), 'tok.123');
  assert.equal(auth.getSheetUrl(), 'https://docs.google.com/spreadsheets/d/abc/edit');

  // Persists across reload
  const reloaded = new AuthStore(mockStorage);
  assert.equal(reloaded.isAuthenticated(), true);
  assert.equal(reloaded.getUsername(), 'minsuk');

  reloaded.logout();
  assert.equal(reloaded.isAuthenticated(), false);
  assert.equal(reloaded.getUsername(), '');
});

test('AppStore isolates localStorage state cleanly per user account', () => {
  const mem = new Map();
  const mockStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };

  assert.equal(storageKeyForUser('Alex'), 'stronglifts5x5.state.alex.v1');
  const blank = createBlankAccountState();
  assert.equal(blank.history.length, 0);
  assert.equal(blank.exercises.find((e) => e.id === 'squat').currentWeight, null);

  const store = new AppStore(mockStorage, 'minsuk');
  store.update((s) => updateExercise(s, 'squat', { currentWeight: 124.1 }));
  assert.equal(store.getState().exercises.find((e) => e.id === 'squat').currentWeight, 124.1);

  // Switch to another user -> starts clean without leaking minsuk's weight
  store.switchUser('alex');
  assert.equal(store.getState().exercises.find((e) => e.id === 'squat').currentWeight, null);
  store.update((s) => updateExercise(s, 'squat', { currentWeight: 95 }));

  // Switching back to minsuk restores minsuk's weight
  store.switchUser('minsuk');
  assert.equal(store.getState().exercises.find((e) => e.id === 'squat').currentWeight, 124.1);
});

test('buildSheetRows formats workout date, time, sets, and progression accurately', () => {
  let state = createDefaultState();
  state = updateSettings(state, { sheetsWebhookUrl: 'https://script.google.com/macros/s/test/exec' });
  state = startSession(
    state,
    ['deadlift', 'pull-ups'],
    { deadlift: { weight: 225, targetReps: 5 }, 'pull-ups': { targetReps: 8 } },
    Date.UTC(2026, 11, 29, 14, 0, 0)
  );
  for (let i = 0; i < 5; i++) {
    state = tapSet(state, 'deadlift', i, Date.UTC(2026, 11, 29, 14, 5 + i, 0)).state;
    state = tapSet(state, 'pull-ups', i, Date.UTC(2026, 11, 29, 14, 15 + i, 0)).state;
  }
  const { state: after, record } = finishSession(state, Date.UTC(2026, 11, 29, 14, 30, 0));
  assert.equal(record.syncStatus, 'pending');

  const rows = buildSheetRows(record);
  assert.equal(rows.length, 2);
  assert.match(rows[0].date, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(rows[0].time, /^\d{2}:\d{2}:\d{2}$/);
  assert.equal(rows[0].exercise, 'Pull Ups');
  assert.equal(rows[0].mode, 'Rep Goal');
  assert.equal(rows[0].targetReps, 8);
  assert.equal(rows[0].totalReps, 40);

  assert.equal(rows[1].exercise, 'Deadlifts');
  assert.equal(rows[1].weightLb, 225);
  assert.equal(rows[1].nextWeightLb, 230);
  assert.equal(rows[1].weightDeltaLb, 5);
  assert.equal(rows[1].result, 'Success');
  assert.equal(rows[1].totalReps, 25);

  const synced = setRecordSyncStatus(after, record.id, 'synced', '');
  assert.equal(synced.history[0].syncStatus, 'synced');
});

test('moveExercise and moveActiveExercise reorder exercises cleanly and preserve sets', () => {
  let state = createDefaultState();
  // Default order: pull-ups, squat, overhead-press, bench-press, deadlift
  state = moveExercise(state, 'deadlift', -1);
  assert.deepEqual(
    state.exercises.map((e) => e.id),
    ['pull-ups', 'squat', 'overhead-press', 'deadlift', 'bench-press']
  );

  // Moving top item up is a no-op
  const unchanged = moveExercise(state, 'pull-ups', -1);
  assert.equal(unchanged, state);

  // Start session and log a set on Squat, then move Deadlift above Squat mid-workout
  state = startSession(
    state,
    ['squat', 'deadlift'],
    { squat: { weight: 135, targetReps: 5 }, deadlift: { weight: 225, targetReps: 5 } },
    1000
  );
  state = tapSet(state, 'squat', 0, 2000).state;
  state = moveActiveExercise(state, 'deadlift', -1);

  assert.deepEqual(
    state.activeSession.exercises.map((e) => e.exerciseId),
    ['deadlift', 'squat']
  );
  assert.equal(state.activeSession.exercises[1].sets[0], 5);
});

test('generateBeepWavDataUrl builds a valid PCM RIFF/WAVE data URL', () => {
  const url = generateBeepWavDataUrl();
  assert.ok(url.startsWith('data:audio/wav;base64,'));
  const raw = Buffer.from(url.slice('data:audio/wav;base64,'.length), 'base64');
  assert.equal(raw.toString('ascii', 0, 4), 'RIFF');
  assert.equal(raw.toString('ascii', 8, 12), 'WAVE');
  assert.ok(raw.length > 10000);
});

test('calculatePlatesPerSide computes exact plates per side for 20kg bar (44.1 lb)', () => {
  const squat = calculatePlatesPerSide(119.1, 44.1, false);
  assert.equal(squat.perSideLb, 37.5);
  assert.deepEqual(squat.plates, [25, 10, 2.5]);
  assert.equal(squat.remainderLb, 0);

  const press = calculatePlatesPerSide(69.1, 44.1, false);
  assert.equal(press.perSideLb, 12.5);
  assert.deepEqual(press.plates, [10, 2.5]);

  const bench = calculatePlatesPerSide(99.1, 44.1, false);
  assert.equal(bench.perSideLb, 27.5);
  assert.deepEqual(bench.plates, [25, 2.5]);

  const deadlift = calculatePlatesPerSide(99.1, 44.1, false);
  assert.equal(deadlift.perSideLb, 27.5);
  assert.deepEqual(deadlift.plates, [25, 2.5]);

  const barOnly = calculatePlatesPerSide(44.1, 44.1, false);
  assert.equal(barOnly.barOnly, true);

  const withMicro = calculatePlatesPerSide(96.6, 44.1, true);
  assert.deepEqual(withMicro.plates, [25, 1.25]);
  assert.equal(withMicro.remainderLb, 0);
});

test('3-strike deload triggers after 3 consecutive failed sessions and applyDeload snaps to 5lb plate grid', () => {
  let state = createDefaultState();
  state = updateExercise(state, 'squat', { currentWeight: 164.1 });

  let lastRecord = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    state = startSession(state, ['squat'], {}, attempt * 100_000);
    // Log 4 reps on set 1 -> failure
    state = tapSet(state, 'squat', 0, attempt * 100_000 + 1000).state;
    state = tapSet(state, 'squat', 0, attempt * 100_000 + 2000).state;
    const finished = finishSession(state, attempt * 100_000 + 5000);
    state = finished.state;
    lastRecord = finished.record;
  }

  const squatEx = state.exercises.find((e) => e.id === 'squat');
  assert.equal(squatEx.failStreak, 3);
  assert.equal(lastRecord.exercises[0].deloadRecommended, true);
  // 164.1 * 0.9 = 147.69 -> plates 103.59 -> snapped to 105 -> 44.1 + 105 = 149.1 lb
  assert.equal(computeDeloadWeight(164.1, 44.1, 5), 149.1);
  assert.equal(lastRecord.exercises[0].deloadWeight, 149.1);

  state = applyDeload(state, 'squat');
  const deloaded = state.exercises.find((e) => e.id === 'squat');
  assert.equal(deloaded.currentWeight, 149.1);
  assert.equal(deloaded.failStreak, 0);
});

test('calculateWarmupSets produces progressive sets with balanced per-side plates', () => {
  assert.deepEqual(calculateWarmupSets(44.1, 44.1, 5, false), []);

  const warmups = calculateWarmupSets(144.1, 44.1, 5, false);
  assert.equal(warmups.length, 3);
  assert.equal(warmups[0].label, '2×5');
  assert.equal(warmups[0].weightLb, 44.1);
  assert.equal(warmups[0].platesCalc.barOnly, true);
  assert.ok(warmups[1].weightLb > 44.1 && warmups[1].weightLb < warmups[2].weightLb);
  assert.ok(warmups[2].weightLb < 144.1);
  assert.equal(warmups[2].platesCalc.remainderLb, 0);
});

test('session notes persist on finish and export to Google Sheets rows', () => {
  let state = createDefaultState();
  state = startSession(state, ['squat'], {}, 10_000);
  state = updateActiveSessionNotes(state, 'Felt strong, used belt on set 5');
  for (let i = 0; i < 5; i++) {
    state = tapSet(state, 'squat', i, 20_000 + i * 1000).state;
  }
  const { record } = finishSession(state, 50_000);
  assert.equal(record.notes, 'Felt strong, used belt on set 5');

  const rows = buildSheetRows(record);
  assert.equal(rows[0].notes, 'Felt strong, used belt on set 5');
});

test('applyPulledSheetData restores sessions, custom exercises, and failStreak idempotently', () => {
  const initial = createDefaultState();
  const pulledRows = [
    {
      date: '2026-12-28',
      time: '19:00:00',
      durationMin: 45,
      exercise: 'Squats',
      mode: 'Weighted',
      weightLb: 114.1,
      targetReps: 5,
      set1: 5, set2: 5, set3: 5, set4: 5, set5: 5,
      totalReps: 25,
      result: 'Success',
      nextWeightLb: 119.1,
      weightDeltaLb: 5,
      sessionId: 'seed-2026-12-28',
      notes: 'Baseline',
    },
    {
      date: '2026-12-30',
      time: '18:30:00',
      durationMin: 40,
      exercise: 'Squats',
      mode: 'Weighted',
      weightLb: 119.1,
      targetReps: 5,
      set1: 5, set2: 5, set3: 5, set4: 5, set5: 5,
      totalReps: 25,
      result: 'Success',
      nextWeightLb: 124.1,
      weightDeltaLb: 5,
      sessionId: 'sess-dec-30',
      notes: 'Easy reps',
    },
    {
      date: '2026-12-30',
      time: '18:30:00',
      durationMin: 40,
      exercise: 'Barbell Row',
      mode: 'Weighted',
      weightLb: 94.1,
      targetReps: 5,
      set1: 5, set2: 5, set3: 4, set4: 4, set5: 3,
      totalReps: 21,
      result: 'Failed',
      nextWeightLb: 94.1,
      weightDeltaLb: 0,
      sessionId: 'sess-dec-30',
      notes: 'Easy reps',
    },
  ];

  const first = applyPulledSheetData(initial, pulledRows);
  assert.equal(first.importedSessions, 2);
  assert.equal(first.state.history.length, 2);
  assert.equal(first.state.history[0].id, 'sess-dec-30');
  assert.equal(first.state.history[0].notes, 'Easy reps');
  assert.equal(first.state.exercises.find((e) => e.id === 'squat').currentWeight, 124.1);

  const rowEx = first.state.exercises.find((e) => e.name === 'Barbell Row');
  assert.ok(rowEx);
  assert.equal(rowEx.currentWeight, 94.1);
  assert.equal(rowEx.failStreak, 1);

  // Re-running pull is idempotent
  const second = applyPulledSheetData(first.state, pulledRows);
  assert.equal(second.state.history.length, 2);
  assert.equal(second.state.exercises.length, first.state.exercises.length);
});

test('buildMonthCalendar marks worked days, greys out past days without hatching, and hatches future every-other-day slots', () => {
  const history = [
    {
      id: 'dec-28',
      startedAt: new Date(2026, 11, 28, 18, 0, 0).getTime(),
      finishedAt: new Date(2026, 11, 28, 19, 0, 0).getTime(),
      exercises: [],
    },
  ];

  // Viewing December 2026 when today is 2027-01-01:
  // Dec 28 worked, Dec 29/30/31 are past -> greyed out (never potential!)
  const dec = buildMonthCalendar(2026, 11, history, '2027-01-01');
  const decByDay = new Map(dec.cells.filter((c) => c.inMonth).map((c) => [c.day, c]));
  assert.equal(decByDay.get(28).status, 'worked');
  assert.equal(decByDay.get(29).status, 'past');
  assert.equal(decByDay.get(30).status, 'past');
  assert.equal(decByDay.get(31).status, 'past');
  assert.equal(dec.workedCountInMonth, 1);
  assert.equal(dec.plannedCountInMonth, 0);

  // Viewing January 2027 when today is 2027-01-01 (4 days since Dec 28 -> due today!):
  // Jan 1 (today) potential, Jan 2 upcoming, Jan 3 potential, Jan 4 upcoming, Jan 5 potential
  const jan = buildMonthCalendar(2027, 0, history, '2027-01-01');
  const janByDay = new Map(jan.cells.filter((c) => c.inMonth).map((c) => [c.day, c]));
  assert.equal(janByDay.get(1).status, 'potential');
  assert.equal(janByDay.get(1).isToday, true);
  assert.equal(janByDay.get(2).status, 'upcoming');
  assert.equal(janByDay.get(3).status, 'potential');
  assert.equal(janByDay.get(4).status, 'upcoming');
  assert.equal(janByDay.get(5).status, 'potential');

  // If user worked out yesterday (2026-12-31) and today is 2027-01-01:
  // Jan 1 (today) is rest ('upcoming'), Jan 2 is potential, Jan 3 is rest, Jan 4 is potential
  const historyYesterday = [
    ...history,
    {
      id: 'dec-31',
      startedAt: new Date(2026, 11, 31, 18, 0, 0).getTime(),
      finishedAt: new Date(2026, 11, 31, 19, 0, 0).getTime(),
      exercises: [],
    },
  ];
  const janRestToday = buildMonthCalendar(2027, 0, historyYesterday, '2027-01-01');
  const janRestByDay = new Map(janRestToday.cells.filter((c) => c.inMonth).map((c) => [c.day, c]));
  assert.equal(janRestByDay.get(1).status, 'upcoming');
  assert.equal(janRestByDay.get(2).status, 'potential');
  assert.equal(janRestByDay.get(3).status, 'upcoming');
  assert.equal(janRestByDay.get(4).status, 'potential');

  // Confirm diffDateKeys handles month/year boundaries cleanly
  assert.equal(diffDateKeys('2026-12-28', '2027-01-01'), 4);
});
