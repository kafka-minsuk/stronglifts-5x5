/**
 * Client-side password gate with pure-JS SHA-256 so it works identically on
 * HTTPS (GitHub Pages), localhost, and non-HTTPS LAN Wi-Fi without storing
 * the plaintext password in public source files.
 */

export const AUTH_STORAGE_KEY = 'stronglifts5x5.auth.v1';

// SHA-256 hex digest of the configured passcode (never stored in plaintext in public source)
export const EXPECTED_PASSCODE_HASH =
  'b52302c051b87a50e339f8831de8f5c788ac8977a201295a7eeace467a6c27ae';

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/**
 * Pure-JS SHA-256 returning lowercase hex digest.
 * @param {string} message
 * @returns {string}
 */
export function sha256Hex(message) {
  const bytes = new TextEncoder().encode(message);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;

  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = (rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)) >>> 0;
      const s1 = (rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)) >>> 0;
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
      const ch = ((e & f) ^ (~e & g)) >>> 0;
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

function rotr(val, bits) {
  return (val >>> bits) | (val << (32 - bits));
}

/**
 * Verify entered passcode against expected SHA-256 hash.
 * @param {string} input
 * @returns {boolean}
 */
export function verifyPasscode(input) {
  if (typeof input !== 'string') return false;
  return sha256Hex(input.trim()) === EXPECTED_PASSCODE_HASH;
}

/**
 * Persists unlock state locally on the user's device.
 */
export class AuthStore {
  /**
   * @param {Storage | null} [storage]
   */
  constructor(storage = typeof window !== 'undefined' ? window.localStorage : null) {
    this._storage = storage;
    this._state = this._load();
  }

  _load() {
    if (!this._storage) return { unlocked: false, passcode: '' };
    try {
      const raw = this._storage.getItem(AUTH_STORAGE_KEY);
      if (!raw) return { unlocked: false, passcode: '' };
      const parsed = JSON.parse(raw);
      if (parsed && parsed.hash === EXPECTED_PASSCODE_HASH && typeof parsed.passcode === 'string') {
        return { unlocked: true, passcode: parsed.passcode };
      }
    } catch {
      // Ignore storage errors
    }
    return { unlocked: false, passcode: '' };
  }

  isUnlocked() {
    return this._state.unlocked;
  }

  getPasscode() {
    return this._state.passcode;
  }

  /**
   * Attempt to unlock the app with the entered password.
   * @param {string} input
   * @returns {boolean}
   */
  unlock(input) {
    const trimmed = String(input || '').trim();
    if (!verifyPasscode(trimmed)) {
      return false;
    }
    this._state = { unlocked: true, passcode: trimmed };
    if (this._storage) {
      try {
        this._storage.setItem(
          AUTH_STORAGE_KEY,
          JSON.stringify({ hash: EXPECTED_PASSCODE_HASH, passcode: trimmed })
        );
      } catch {
        // Ignore storage quota errors
      }
    }
    return true;
  }

  lock() {
    this._state = { unlocked: false, passcode: '' };
    if (this._storage) {
      try {
        this._storage.removeItem(AUTH_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
    }
  }
}
