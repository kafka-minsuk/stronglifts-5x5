import { markTimerAlerted } from './domain.js';

/**
 * Generate a base64 PCM WAV data URL for a crisp 3-tone gym timer start beep
 * (880Hz, 880Hz, 1320Hz with 2nd harmonic for clarity on iPhone speakers).
 * Pure JS, zero external audio assets.
 * @returns {string}
 */
export function generateBeepWavDataUrl() {
  const sampleRate = 22050;
  const totalSec = 0.88;
  const numSamples = Math.floor(sampleRate * totalSec);
  const dataBytes = numSamples * 2; // 16-bit mono PCM
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  // RIFF/WAVE header
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);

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
        // Fundamental + gentle 2nd harmonic cuts through gym noise on small phone speakers
        const wave =
          0.78 * Math.sin(2 * Math.PI * tone.freq * localT) +
          0.22 * Math.sin(2 * Math.PI * tone.freq * 2 * localT);
        sample += wave * tone.amp * env;
      }
    }

    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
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
 * Reliable cross-platform + iOS Safari beep engine.
 * Combines:
 * 1. navigator.audioSession.type = 'playback' (iOS 17+ plays even when Silent switch is on)
 * 2. Persistent pre-unlocked HTMLAudioElement with inline PCM WAV (plays reliably after 90s rest & on Media channel)
 * 3. Web Audio API fallback/reinforcement with awaited resume()
 */
export class BeepAudio {
  constructor() {
    /** @type {AudioContext | null} */
    this._ctx = null;
    /** @type {HTMLAudioElement | null} */
    this._audioEl = null;
    this._ctxUnlocked = false;
    this._mediaUnlocked = false;
    this._unlockingMedia = false;
    this._playSeq = 0;
    this._wavUrl = null;
  }

  _configureAudioSession() {
    if (typeof navigator !== 'undefined' && navigator.audioSession) {
      try {
        navigator.audioSession.type = 'playback';
      } catch {
        // Ignore on unsupported platforms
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

  _ensureAudioElement() {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!this._audioEl) {
      if (!this._wavUrl) {
        this._wavUrl = generateBeepWavDataUrl();
      }
      const el = new Audio(this._wavUrl);
      el.preload = 'auto';
      el.setAttribute('playsinline', '');
      this._audioEl = el;
    }
    return this._audioEl;
  }

  /**
   * Call synchronously inside any user tap handler (e.g. tapping a set circle).
   * Unlocks BOTH HTMLAudioElement and AudioContext for deferred timer playback on iOS Safari.
   */
  unlock() {
    this._configureAudioSession();

    const ctx = this._ensureContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      if (!this._ctxUnlocked) {
        try {
          const buffer = ctx.createBuffer(1, 1, 22050);
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.connect(ctx.destination);
          source.start(0);
          this._ctxUnlocked = true;
        } catch {
          // Ignore
        }
      }
    }

    const el = this._ensureAudioElement();
    if (el && !this._mediaUnlocked && !this._unlockingMedia) {
      this._unlockingMedia = true;
      const seq = ++this._playSeq;
      el.muted = true;
      el.volume = 0;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            if (this._playSeq !== seq) return;
            el.pause();
            el.currentTime = 0;
            el.muted = false;
            el.volume = 1;
            this._mediaUnlocked = true;
            this._unlockingMedia = false;
          })
          .catch(() => {
            if (this._playSeq !== seq) return;
            el.muted = false;
            el.volume = 1;
            this._unlockingMedia = false;
          });
      } else {
        el.pause();
        el.currentTime = 0;
        el.muted = false;
        el.volume = 1;
        this._mediaUnlocked = true;
        this._unlockingMedia = false;
      }
    }
  }

  /**
   * Play the crisp 3-tone start beep.
   * Uses HTMLAudioElement WAV (audible on iPhone Media channel) with Web Audio fallback.
   */
  playStartBeep() {
    this._configureAudioSession();
    this._playSeq++;
    this._unlockingMedia = false;
    let mediaStarted = false;

    const el = this._ensureAudioElement();
    if (el) {
      try {
        el.pause();
        el.currentTime = 0;
        el.muted = false;
        el.volume = 1;
        const p = el.play();
        mediaStarted = true;
        if (p && typeof p.then === 'function') {
          p.then(() => {
            this._mediaUnlocked = true;
          }).catch(() => {
            // If HTMLAudio playback was blocked, fall back to Web Audio tones
            this._playWebAudioTones();
          });
        } else {
          this._mediaUnlocked = true;
        }
      } catch {
        mediaStarted = false;
      }
    }

    if (!mediaStarted) {
      this._playWebAudioTones();
    }

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([140, 80, 140, 80, 280]);
      } catch {
        // Vibration not supported on iOS Safari
      }
    }
  }

  _playWebAudioTones() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const schedule = () => {
      const now = ctx.currentTime + 0.02;
      const tones = [
        { freq: 880, start: 0.0, duration: 0.14, gain: 0.45 },
        { freq: 880, start: 0.22, duration: 0.14, gain: 0.45 },
        { freq: 1320, start: 0.44, duration: 0.36, gain: 0.55 },
      ];

      for (const tone of tones) {
        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(tone.freq, now + tone.start);

        gainNode.gain.setValueAtTime(0.0001, now + tone.start);
        gainNode.gain.exponentialRampToValueAtTime(tone.gain, now + tone.start + 0.012);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, now + tone.start + tone.duration);

        osc.connect(gainNode);
        gainNode.connect(ctx.destination);

        osc.start(now + tone.start);
        osc.stop(now + tone.start + tone.duration + 0.02);
      }
    };

    if (ctx.state === 'suspended') {
      ctx.resume().then(schedule).catch(() => {});
    } else {
      schedule();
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
