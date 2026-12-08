// App state: what the coop says right now plus anything set by hand on Controls.
// Saved in localStorage so a reload keeps your changes.
import { sensor } from './data.js';

const KEY = 'henhouse.v1';

const defaults = () => ({
  flock: sensor.flock,
  inside: sensor.inside,
  doorShut: sensor.door === 'shut',
  notesRead: false,
});

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...defaults(), ...saved };
  } catch {
    return defaults();
  }
}

let state = load();
const listeners = new Set();

export const store = {
  get: () => state,
  set(patch) {
    state = { ...state, ...patch };
    state.flock = clamp(state.flock, 1, 12);
    state.inside = clamp(state.inside, 0, state.flock);
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode: keep in memory */ }
    listeners.forEach((fn) => fn(state));
  },
  reset() {
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    state = defaults();
    listeners.forEach((fn) => fn(state));
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

export function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, Number(n) || 0));
}
