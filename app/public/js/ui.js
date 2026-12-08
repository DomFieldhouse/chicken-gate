// Small shared helpers for building screens as HTML strings.

export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const hen = (cls = '') => `<svg class="${cls}" viewBox="0 0 40 36" aria-hidden="true"><use href="#hen"></use></svg>`;

export const hens = (n, cls = '') => Array.from({ length: n }, () => hen(cls)).join('');

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// "3 of 3 hens are home" strip at the top of each panel.
export const panelBack = (s) => `
  <a class="panel-back" href="#/">
    <span class="serif">${s.inside} of ${s.flock} hens are home</span>
    <span class="back">Back to house</span>
  </a>`;

export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('show'), 2600);
}

const stroke = (d, w = 1.8) =>
  `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#4A3426" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export const icons = {
  sliders: stroke('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'),
  bell: stroke('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
  chevron: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#4A3426" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`,
  download: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#4A3426" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>`,
};

// Paths for the Coop notes icons.
export const noteIcons = {
  home: 'M4 11l8-7 8 7v9H4z M10 20v-5h4v5',
  out: 'M5 12h11M12 7l5 5-5 5',
  moon: 'M20 15A8 8 0 1 1 9 4a6.5 6.5 0 0 0 11 11z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M2 20h20',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 7v5l3 2',
};

// Small pill in the top bar: is this the live coop or the demo evening?
export function linkPill(n) {
  if (n.replaying) return '<a class="link-pill" href="#/connect">Replay</a>';
  if (n.live) return `<a class="link-pill ${n.stale ? 'is-stale' : 'is-live'}" href="#/connect"><span class="pill-dot"></span>${n.stale ? 'Quiet' : 'Live'}</a>`;
  return '<a class="link-pill" href="#/connect">Demo</a>';
}
