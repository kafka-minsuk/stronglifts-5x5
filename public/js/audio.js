import { markTimerAlerted } from './domain.js';

export const BEEP_SAMPLE_RATE = 22050;
export const BEEP_DURATION_SEC = 0.88;

/**
 * Generate raw mono Float32 PCM samples for the crisp 3-tone gym timer beep
 * (880Hz, 880Hz, 1320Hz with gentle 2nd harmonic so it cuts through ducked music).
 * @returns {Float32Array}
 */
export function generateBeepSamples() {
  const sampleRate = BEEP_SAMPLE_RATE;
  const numSamples = Math.floor(sampleRate * BEEP_DURATION_SEC);
  const samples = new Float32Array(numSamples);

  const tones = [
    { freq: 880, start: 0.02, end: 0.16, amp: 0.72 },
    { freq: 880, start: 0.24, end: 0.38, amp: 0.72 },
    { freq: 1320, start: 0.46, end: 0.84, amp: 0.85 },
  ];

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;
    for (const tone of tones) {
      if (t >= tone.start && t <= tone.end) {
        const localT = t - tone.start;
        const dur = tone.end - tone.start;
        const attack = Math.min(1, localT / 0.008);
        const release = Math.min(1, (dur - localT) / 0.015);
        const env = attack * release;
        const wave =
          0.78 * Math.sin(2 * Math.PI * tone.freq * localT) +
          0.22 * Math.sin(2 * Math.PI * tone.freq * 2 * localT);
        sample += wave * tone.amp * env;
      }
    }
    samples[i] = Math.max(-1, Math.min(1, sample));
  }

  return samples;
}

/**
 * Generate a base64 PCM WAV data URL (kept for compatibility & unit tests).
 * @returns {string}
 */
export function generateBeepWavDataUrl() {
  const samples = generateBeepSamples();
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, BEEP_SAMPLE_RATE, true);
  view.setUint32(28, BEEP_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + i * 2, Math.round(samples[i] * 32767), true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return `data:audio/wav;base64,${base64}`;
}

function writeAscii(view, offset, str) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/**
 * Music-safe iOS Safari beep engine.
 *
 * Root cause fix:
 * - Never uses HTMLAudioElement (`new Audio()`), which claims iOS Now Playing and stops Spotify/Apple Music.
 * - Never sets `navigator.audioSession.type = 'playback'`, which pauses other apps' music.
 * - Uses `navigator.audioSession.type = 'transient'` during the 0.9s beep so iOS ducks
 *   background music briefly, plays the beep cleanly via Web Audio AudioBufferSourceNode,
 *   and restores `audioSession.type = 'ambient'` right after so music returns to full volume.
 */
export class BeepAudio {
  constructor() {
    /** @type {AudioContext | null} */
    this._ctx = null;
    /** @type {AudioBuffer | null} */
    this._beepBuffer = null;
    this._ctxUnlocked = false;
    this._restoreSessionTimer = null;
  }

  _setAudioSession(type) {
    if (typeof navigator !== 'undefined' && navigator.audioSession) {
      try {
        navigator.audioSession.type = type;
      } catch {
        // Ignore on browsers without Web Audio Session API
      }
    }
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

  _ensureBeepBuffer(ctx) {
    if (!this._beepBuffer) {
      const samples = generateBeepSamples();
      const buffer = ctx.createBuffer(1, samples.length, BEEP_SAMPLE_RATE);
      buffer.copyToChannel(samples, 0);
      this._beepBuffer = buffer;
    }
    return this._beepBuffer;
  }

  /**
   * Synchronously unlock Web Audio inside a user gesture without interrupting music.
   */
  unlock() {
    this._setAudioSession('ambient');
    const ctx = this._ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    if (!this._ctxUnlocked) {
      try {
        const silent = ctx.createBuffer(1, 1, BEEP_SAMPLE_RATE);
        const source = ctx.createBufferSource();
        source.buffer = silent;
        source.connect(ctx.destination);
        source.start(0);
        this._ctxUnlocked = true;
      } catch {
        // Ignore
      }
    }
  }

  /**
   * Duck background music briefly (`transient`), play the 3-tone beep via Web Audio,
   * then switch back to `ambient` so music volume smoothly restores without stopping.
   */
  playStartBeep() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    if (this._restoreSessionTimer !== null) {
      window.clearTimeout(this._restoreSessionTimer);
      this._restoreSessionTimer = null;
    }

    // Request transient ducking (lowers music during alert, never kills playback)
    this._setAudioSession('transient');

    const playBuffer = () => {
      try {
        const buffer = this._ensureBeepBuffer(ctx);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.onended = () => {
          this._scheduleSessionRestore();
        };
        source.start(0);
      } catch {
        this._scheduleSessionRestore();
      }
    };

    if (ctx.state === 'suspended') {
      ctx.resume().then(playBuffer).catch(() => {
        this._scheduleSessionRestore();
      });
    } else {
      playBuffer();
    }

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([140, 80, 140, 80, 280]);
      } catch {
        // Vibration not supported on iOS Safari
      }
    }
  }

  _scheduleSessionRestore() {
    if (this._restoreSessionTimer !== null) {
      window.clearTimeout(this._restoreSessionTimer);
    }
    this._restoreSessionTimer = window.setTimeout(() => {
      this._restoreSessionTimer = null;
      this._setAudioSession('ambient');
    }, 150);
  }
}

/**
 * Wall-clock Rest Timer observer with Screen Wake Lock.
 * Polls every 200ms and on document visibilitychange so iOS backgrounding
 * never causes timer drift. Keeps the screen awake during active rest so the
 * Web Audio beep fires on time without touching background music.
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
    /** @type {WakeLockSentinel | null} */
    this._wakeLock = null;
    this._wakeLockPending = false;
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
    this._releaseWakeLock();
  }

  _acquireWakeLock() {
    if (
      typeof navigator === 'undefined' ||
      !navigator.wakeLock ||
      this._wakeLock ||
      this._wakeLockPending ||
      document.visibilityState !== 'visible'
    ) {
      return;
    }
    this._wakeLockPending = true;
    navigator.wakeLock
      .request('screen')
      .then((sentinel) => {
        this._wakeLock = sentinel;
        this._wakeLockPending = false;
        sentinel.addEventListener('release', () => {
          if (this._wakeLock === sentinel) {
            this._wakeLock = null;
          }
        });
      })
      .catch(() => {
        this._wakeLockPending = false;
      });
  }

  _releaseWakeLock() {
    if (!this._wakeLock) return;
    const sentinel = this._wakeLock;
    this._wakeLock = null;
    sentinel.release().catch(() => {});
  }

  tick() {
    const state = this._store.getState();
    const timer = state.restTimer;
    if (!timer) {
      this._releaseWakeLock();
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

    if (!finished) {
      this._acquireWakeLock();
    } else {
      this._releaseWakeLock();
    }

    if (finished && !timer.completedAlertSent) {
      this._store.update((s) => markTimerAlerted(s));
      if (state.settings.soundEnabled) {
        this._audio.playStartBeep();
      }
    }

    this._onTick({ active: true, remainingMs, progress, finished });
  }
}
