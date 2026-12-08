// The Hen House — app shell: hash router, rendering and click handling.
import { store } from './store.js';
import { toast } from './ui.js';
import { replay, now, evenings } from './live.js';
import { home } from './views/home.js';
import { controls } from './views/controls.js';
import { logbook } from './views/logbook.js';
import { notesView, unreadCount } from './views/notes.js';
import { connect } from './views/connect.js';
import { feed } from './feed.js';

const routes = {
  '#/': home,
  '#/controls': controls,
  '#/logbook': logbook,
  '#/notes': notesView,
  '#/connect': connect,
};

const root = document.getElementById('app');
let view = null;
let ui = null;

const go = (hash) => { location.hash = hash; };

// Update the page in place rather than replacing it, so CSS transitions
// (the sky easing between readings) and running animations carry on.
function patch(from, to) {
  if (from.nodeType !== to.nodeType || from.nodeName !== to.nodeName) {
    from.replaceWith(to.cloneNode(true));
    return;
  }
  if (from.nodeType !== 1) {
    if (from.nodeValue !== to.nodeValue) from.nodeValue = to.nodeValue;
    return;
  }
  for (const { name } of [...from.attributes]) if (!to.hasAttribute(name)) from.removeAttribute(name);
  for (const { name, value } of to.attributes) if (from.getAttribute(name) !== value) from.setAttribute(name, value);
  patchChildren(from, to);
}
function patchChildren(from, to) {
  const a = [...from.childNodes], b = [...to.childNodes];
  b.forEach((node, i) => (i < a.length ? patch(a[i], node) : from.appendChild(node.cloneNode(true))));
  a.slice(b.length).forEach((node) => node.remove());
}

// The live coop's numbers win over the demo/hand-set ones while connected.
function current() {
  const s = store.get();
  if (!feed.live) return s;
  const st = feed.state.status;
  const flock = Number.isFinite(st.flock) ? st.flock : s.flock;
  return { ...s, flock, inside: Math.min(flock, Math.max(0, Number(st.inside) || 0)), doorShut: st.door === 'shut' };
}

function render(fresh = false) {
  const s = current();
  const html = view.render(s, ui, { unread: unreadCount(s), now: now(s) });
  if (fresh) {
    root.innerHTML = html;
    return;
  }
  const next = document.createElement('main');
  next.innerHTML = html;
  patchChildren(root, next);
}

function route() {
  const next = routes[location.hash] || routes['#/'];
  if (next !== view) {
    if (replay.mode) replay.stop();
    view = next;
    ui = view.ui(current());
    document.title = view.title;
    window.scrollTo(0, 0);
    render(true);
    return;
  }
  render();
}

root.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || !root.contains(el)) return;
  const fn = view.actions?.[el.dataset.action];
  if (!fn) return;
  e.preventDefault();
  fn(el, { ui, go, toast, rerender: () => render() });
  if ((routes[location.hash] || home) === view) render();
});

root.addEventListener('submit', (e) => {
  const form = e.target.closest('form[data-form]');
  if (!form || !view.submit) return;
  e.preventDefault();
  view.submit(form, { ui, go, toast });
  render();
});

store.subscribe(() => render());
// Live updates: redraw, but leave Controls and Connect alone while the keeper
// is part-way through a change (their drafts live in `ui`).
let wasLive = feed.live;
feed.subscribe(() => {
  if (feed.live !== wasLive) {
    wasLive = feed.live;
    if (feed.live && view === connect) { go('#/'); toast('Connected to the house'); return; }
    if (view === controls) ui = view.ui(current());
  }
  if (view === connect && document.activeElement?.closest('form')) return;
  render();
});
// Keep "Quiet" / "last heard" honest even when no messages arrive.
setInterval(() => { if (feed.state.mode !== 'demo' && view !== controls) render(); }, 15_000);
replay.onChange(() => { if (view === home) render(); });
window.addEventListener('hashchange', route);
if (!location.hash) history.replaceState(null, '', '#/');
route();

// Debug helpers for the Chrome console (F12 → Console):
//   henHouse.state                         current state
//   henHouse.set({ inside: 1 })            change it
//   henHouse.set({ doorShut: true })
//   henHouse.reset()                       back to the demo's starting point
//   henHouse.replay('cloudy')              play an evening on Home ('sunday' | 'cloudy'); henHouse.stop()
//   henHouse.light('cloudy')               table of the light analysis for an evening
window.henHouse = {
  get state() { return store.get(); },
  set: (patch) => store.set(patch),
  reset: () => store.reset(),
  feed,
  replay: (which = 'sunday') => { go('#/'); setTimeout(() => replay.start(which)); },
  stop: () => replay.stop(),
  light(which = 'sunday') {
    const rows = evenings[which].analysis.map((r) => ({
      time: `${String(Math.floor(r.min / 60)).padStart(2, '0')}:${String(Math.round((r.min % 60) * 10) / 10).padStart(2, '0')}`,
      light: r.light, expected: +r.expected.toPrecision(3), deficit: +r.deficit.toFixed(2),
      weather: r.weather, judged: r.judged, aheadBy: r.aheadBy,
    }));
    console.table(rows);
    return rows.length + ' readings';
  },
};
