import {
  createBlankAccountState,
  hydrateState,
} from './domain.js';

export const LEGACY_STORAGE_KEY = 'stronglifts5x5.state.v1';

export function storageKeyForUser(username) {
  const clean = String(username || 'default').trim().toLowerCase();
  return `stronglifts5x5.state.${clean}.v1`;
}

/**
 * Single-owner unidirectional state store backed by per-user localStorage namespaces.
 * Each logged-in account keeps completely isolated exercises, active session, history, and settings.
 */
export class AppStore {
  /**
   * @param {Storage | null} [storage]
   * @param {string} [initialUsername]
   */
  constructor(
    storage = typeof window !== 'undefined' ? window.localStorage : null,
    initialUsername = ''
  ) {
    this._storage = storage;
    this._listeners = new Set();
    this._username = initialUsername ? initialUsername.trim().toLowerCase() : '';
    this._state = this._username ? this._loadForUser(this._username) : createBlankAccountState();
  }

  _loadForUser(username) {
    if (!this._storage) return createBlankAccountState();
    const key = storageKeyForUser(username);
    try {
      let raw = this._storage.getItem(key);
      // Seamless one-time migration of legacy single-user state into minsuk's namespace
      if (!raw && username === 'minsuk') {
        raw = this._storage.getItem(LEGACY_STORAGE_KEY);
      }
      if (!raw) return createBlankAccountState();
      return hydrateState(JSON.parse(raw), createBlankAccountState());
    } catch {
      return createBlankAccountState();
    }
  }

  _save() {
    if (!this._storage || !this._username) return;
    try {
      this._storage.setItem(storageKeyForUser(this._username), JSON.stringify(this._state));
    } catch {
      // Ignore storage quota errors in restricted browsing modes
    }
  }

  getUsername() {
    return this._username;
  }

  /**
   * Switch active storage namespace to another account without leaking prior user state.
   * @param {string} username
   */
  switchUser(username) {
    const clean = String(username || '').trim().toLowerCase();
    this._username = clean;
    this._state = clean ? this._loadForUser(clean) : createBlankAccountState();
    this._save();
    for (const listener of this._listeners) {
      listener(this._state);
    }
  }

  /** @returns {import('./domain.js').AppState} */
  getState() {
    return this._state;
  }

  /**
   * Apply a pure state updater function, persist under the active user, and notify subscribers.
   * @param {(state: import('./domain.js').AppState) => import('./domain.js').AppState} updater
   */
  update(updater) {
    const next = updater(this._state);
    if (next === this._state) return;
    this._state = next;
    this._save();
    for (const listener of this._listeners) {
      listener(this._state);
    }
  }

  /**
   * Subscribe to state transitions.
   * @param {(state: import('./domain.js').AppState) => void} listener
   * @returns {() => void}
   */
  subscribe(listener) {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  exportJson() {
    return JSON.stringify(this._state, null, 2);
  }

  importJson(jsonText) {
    const parsed = JSON.parse(jsonText);
    const hydrated = hydrateState(parsed, createBlankAccountState());
    this.update(() => hydrated);
  }

  resetAll() {
    this.update(() => createBlankAccountState());
  }
}
