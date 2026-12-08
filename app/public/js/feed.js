// Live coop feed over MQTT (any broker with WebSockets over TLS; we use EMQX Cloud).
//
// Topics, all under config.baseTopic (see docs/MQTT.md):
//   status  retained JSON, board -> app: counts, door, light, sunset
//   log     retained JSON array, board -> app: tonight's recent events, newest first
//   online  retained "online" / "offline" (the board's last will), board -> app
//   cmd     JSON, app -> board: {"id": "...", "set": {"inside": 3}}
//   ack     JSON, board -> app: {"id": "...", "ok": true} or {"id", "ok": false, "error"}
//
// The keeper's username and password are typed in on the Connect screen. They
// are kept for this browser tab only (sessionStorage), or on this phone
// (localStorage) if the keeper ticks "Remember me". They never go in the code.

import mqtt from './vendor/mqtt.esm.js';
import { config } from './config.js';

const SAVED = 'henhouse.login';
const MAX_LIGHTS = 400;

let client = null;
let pending = new Map(); // command id -> { resolve, timer }
const listeners = new Set();

const state = {
  mode: 'demo',     // 'demo' | 'connecting' | 'live' | 'error'
  error: '',
  status: null,     // last status JSON from the board
  statusAt: 0,      // Date.now() when it arrived
  log: [],          // board events, newest first
  online: null,     // 'online' | 'offline' | null (not heard)
  lights: [],       // [{ min, light }] collected while the page is open
  url: '',
  user: '',
};

const emit = () => listeners.forEach((fn) => fn(state));

export const feed = {
  get state() { return state; },
  get live() { return state.mode === 'live' && !!state.status; },
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  connect,
  disconnect,
  send,
  savedLogin,
  stale,
};

/** The login saved on this phone or in this tab, if any. */
function savedLogin() {
  for (const store of [sessionStorage, localStorage]) {
    try {
      const v = JSON.parse(store.getItem(SAVED) || 'null');
      if (v && v.url && v.user && v.pass) return { ...v, remember: store === localStorage };
    } catch { /* ignore */ }
  }
  return null;
}

function forgetLogin() {
  for (const store of [sessionStorage, localStorage]) try { store.removeItem(SAVED); } catch { /* ignore */ }
}

/** Only encrypted connections, except to a broker on this computer for testing. */
export function checkUrl(url) {
  let u;
  try { u = new URL(url); } catch { return 'That broker address is not a valid URL.'; }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol === 'wss:') return '';
  if (u.protocol === 'ws:' && local) return '';
  return 'The broker address must start with wss:// so the connection is encrypted.';
}

function connect({ url, user, pass, remember }) {
  const bad = checkUrl(url);
  if (bad) return fail(bad);
  disconnect(false);

  forgetLogin();
  try { (remember ? localStorage : sessionStorage).setItem(SAVED, JSON.stringify({ url, user, pass })); } catch { /* private mode */ }

  Object.assign(state, { mode: 'connecting', error: '', url, user, status: null, log: [], online: null, lights: [] });
  emit();

  const base = config.baseTopic;
  client = mqtt.connect(url, {
    username: user,
    password: pass,
    clientId: `henhouse-web-${Math.random().toString(16).slice(2, 10)}`,
    protocolVersion: 4,
    clean: true,
    connectTimeout: 10_000,
    reconnectPeriod: 5_000,
  });

  client.on('connect', () => {
    client.subscribe([`${base}/status`, `${base}/log`, `${base}/online`, `${base}/ack`], { qos: 1 }, (err) => {
      if (err) return fail('Connected, but the broker would not let this login read the coop topics.');
      state.mode = 'live';
      state.error = '';
      emit();
    });
  });

  client.on('message', (topic, payload) => {
    const what = topic.slice(base.length + 1);
    const text = payload.toString();
    try {
      if (what === 'online') state.online = text;
      else if (what === 'status') onStatus(JSON.parse(text));
      else if (what === 'log') { const l = JSON.parse(text); if (Array.isArray(l)) state.log = l; }
      else if (what === 'ack') onAck(JSON.parse(text));
    } catch {
      return; // ignore anything that is not valid JSON
    }
    emit();
  });

  client.on('error', (err) => {
    // Bad username/password: stop retrying, the keeper has to fix it.
    const authFail = /not authori[sz]ed|bad user ?name or password|connection refused/i.test(err?.message || '');
    fail(authFail ? 'The broker turned down that username or password.' : `Could not connect: ${err?.message || err}`);
    if (authFail) { forgetLogin(); disconnect(false); state.mode = 'error'; emit(); }
  });
  client.on('offline', () => { if (state.mode === 'live') { state.mode = 'connecting'; emit(); } });
}

function fail(msg) {
  state.mode = 'error';
  state.error = msg;
  emit();
}

function disconnect(forget = true) {
  if (client) { client.removeAllListeners(); client.end(true); client = null; }
  pending.forEach(({ reject, timer }) => { clearTimeout(timer); reject(new Error('Disconnected')); });
  pending = new Map();
  if (forget) {
    forgetLogin();
    Object.assign(state, { mode: 'demo', error: '', status: null, log: [], online: null, lights: [] });
    emit();
  }
}

function onStatus(s) {
  if (!s || typeof s !== 'object') return;
  state.status = s;
  state.statusAt = Date.now();
  const min = minuteOf(s.time);
  if (min != null && typeof s.light === 'number' && s.light >= 0) {
    const last = state.lights[state.lights.length - 1];
    if (!last || min > last.min) state.lights.push({ min, light: s.light });
    else if (min < last.min - 60) state.lights = [{ min, light: s.light }]; // new day
    if (state.lights.length > MAX_LIGHTS) state.lights.shift();
  }
}

function onAck(a) {
  const p = a && pending.get(a.id);
  if (!p) return;
  clearTimeout(p.timer);
  pending.delete(a.id);
  if (a.ok) p.resolve(a);
  else p.reject(new Error(a.error || 'The house kit refused the change'));
}

/** Ask the board to change something. Resolves when the board says it did. */
function send(set) {
  return new Promise((resolve, reject) => {
    if (!client || state.mode !== 'live') return reject(new Error('Not connected to the house'));
    const id = Math.random().toString(36).slice(2, 10);
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('The house kit did not answer')); }, 10_000);
    pending.set(id, { resolve, reject, timer });
    client.publish(`${config.baseTopic}/cmd`, JSON.stringify({ id, set }), { qos: 1 });
  });
}

/** True when the board has gone quiet or said goodbye. */
function stale() {
  if (state.online === 'offline') return true;
  return !state.statusAt || Date.now() - state.statusAt > config.staleAfterSec * 1000;
}

/** "2026-12-04 16:10:05.123" -> minutes since midnight */
export function minuteOf(time) {
  const m = /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(time || '').split(' ')[1] || '');
  return m ? +m[1] * 60 + +m[2] + (+m[3] || 0) / 60 : null;
}

/** "2026-12-04 ..." -> "Friday 4 December" */
export function dayLabelOf(time) {
  const d = new Date(String(time || '').split(' ')[0] + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}

// Auto-reconnect with a saved login when the page opens.
const saved = savedLogin();
if (saved) connect(saved);
