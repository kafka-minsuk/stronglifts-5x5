import {
  createDefaultState,
  hydrateState,
} from './domain.js';

export const STORAGE_KEY = 'stronglifts5x5.state.v1';

/**
 * Single-owner unidirectional state store backed by localStorage.
 */
export class AppStore {
  /**
   * @param {Storage | null} [storage]
   */
  constructor(storage = typeof window !== 'undefined' ? window.localStorage : null) {
    this._storage = storage;
    this._listeners = new Set();
    this._state = this._load();
  }

  _load() {
    if (!this._storage) return createDefaultState();
    try {
      const raw = this._storage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      return hydrateState(JSON.parse(raw));
    } catch {
      return createDefaultState();
    }
  }

  _save() {
    if (!this._storage) return;
    try {
      this._storage.setItem(STORAGE_KEY, JSON.stringify(this._state));
    } catch {
      // Ignore storage quota errors in restricted browsing modes
    }
  }

  /** @returns {import('./domain.js').AppState} */
  getState() {
    return this._state;
  }

  /**
   * Apply a pure state updater function, persist, and notify subscribers.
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

  /** Export full state as formatted JSON string. */
  exportJson() {
    return JSON.stringify(this._state, null, 2);
  }

  /** Import and validate JSON backup. */
  importJson(jsonText) {
    const parsed = JSON.parse(jsonText);
    const hydrated = hydrateState(parsed);
    this.update(() => hydrated);
  }

  /** Reset all app data back to initial defaults. */
  resetAll() {
    this.update(() => createDefaultState());
  }
}
