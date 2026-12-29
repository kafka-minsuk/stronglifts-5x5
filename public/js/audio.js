import { markTimerAlerted } from './domain.js';

/**
 * iOS Safari-safe Web Audio synthesizer for rest timer start beeps.
 * Must call unlock() synchronously inside a user tap handler so iOS allows
 * subsequent timer completion playback.
 */
export class BeepAudio {
  constructor() {
    /** @type {AudioContext | null} */
    this._ctx = null;
    this._unlocked = false;
  }

  _ensureContext() {
    if (typeof window === 'undefined') return null;
    if (!this._ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this._ctx = new AudioCtx();
    }
    return this._ctx;
  }

  /**
   * Synchronously resume AudioContext and play a 1-sample silent buffer on user gesture.
   * This unlocks Web Audio on iOS Safari for future timer callbacks.
   */
  unlock() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    if (!this._unlocked) {
      try {
        const buffer = ctx.createBuffer(1, 1, 22050);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
        this._unlocked = true;
      } catch {
        // Ignore if browser blocks silent buffer
      }
    }
  }

  /**
   * Play a crisp 3-tone gym timer "GO!" beep (880Hz, 880Hz, 1320Hz).
   */
  playStartBeep() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const tones = [
      { freq: 880, start: 0.0, duration: 0.13, gain: 0.28 },
      { freq: 880, start: 0.2, duration: 0.13, gain: 0.28 },
      { freq: 1320, start: 0.4, duration: 0.34, gain: 0.35 },
    ];

    for (const tone of tones) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(tone.freq, now + tone.start);

      gainNode.gain.setValueAtTime(0.0001, now + tone.start);
      gainNode.gain.exponentialRampToValueAtTime(tone.gain, now + tone.start + 0.015);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + tone.start + tone.duration);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(now + tone.start);
      osc.stop(now + tone.start + tone.duration + 0.02);
    }

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([120, 80, 120, 80, 260]);
      } catch {
        // Vibration not supported on iOS Safari
      }
    }
  }
}

/**
 * Wall-clock Rest Timer observer.
 * Polls every 200ms and on document visibilitychange so iOS backgrounding
 * never causes timer drift. Updates ONLY the timer dock callback (no full-page re-render).
 */
export class RestTimerDriver {
  /**
   * @param {import('./store.js').AppStore} store
   * @param {BeepAudio} audio
   * @param {(timerInfo: { active: boolean, remainingMs: number, progress: number, finished: boolean }) => void} onTick
   */
  constructor(store, audio, onTick) {
    this._store = store;
    this._audio = audio;
    this._onTick = onTick;
    this._intervalId = null;
    this._boundTick = () => this.tick();
  }

  start() {
    if (this._intervalId !== null) return;
    this._intervalId = window.setInterval(this._boundTick, 200);
    document.addEventListener('visibilitychange', this._boundTick);
    this.tick();
  }

  stop() {
    if (this._intervalId !== null) {
      window.clearInterval(this._intervalId);
      this._intervalId = null;
    }
    document.removeEventListener('visibilitychange', this._boundTick);
  }

  tick() {
    const state = this._store.getState();
    const timer = state.restTimer;
    if (!timer) {
      this._onTick({ active: false, remainingMs: 0, progress: 0, finished: false });
      return;
    }

    const now = Date.now();
    const remainingMs = Math.max(0, timer.endsAt - now);
    const progress =
      timer.durationMs > 0
        ? Math.min(1, Math.max(0, 1 - remainingMs / timer.durationMs))
        : 1;
    const finished = remainingMs <= 0;

    if (finished && !timer.completedAlertSent) {
      this._store.update((s) => markTimerAlerted(s));
      if (state.settings.soundEnabled) {
        this._audio.playStartBeep();
      }
    }

    this._onTick({ active: true, remainingMs, progress, finished });
  }
}
