import { kinds, filters, lightChart as L } from '../data.js';
import { source } from '../source.js';
import { esc, icons, panelBack } from '../ui.js';

const SPANS = ['Tonight', '24 hours', '7 days', 'Custom'];
// `out` events are shown and hidden with the Crossings chip.
const filterOf = (kind) => (kind === 'out' ? 'cross' : kind);

export const logbook = {
  title: 'Logbook · The Hen House',
  ui: () => ({ span: 'Tonight', off: {} }),

  render(s, ui) {
    const shown = source.events().filter((e) => !ui.off[filterOf(e.kind)]);
    const tonight = ui.span === 'Tonight';

    return `
<div class="panel">
  ${panelBack(s)}
  <section class="sheet">
    <span class="grabber" aria-hidden="true"></span>
    <div class="sheet-head">
      <div>
        <h1 class="h1">Logbook</h1>
        <p class="sheet-sub">Everything the house noticed</p>
      </div>
      <button type="button" class="btn-outline" data-action="csv">${icons.download}CSV</button>
    </div>

    <div class="tabs" role="group" aria-label="Time span">
      ${SPANS.map((sp) => `<button type="button" class="seg-btn" data-action="span" data-span="${sp}" data-key="span-${sp}" aria-pressed="${sp === ui.span}">${sp}</button>`).join('')}
    </div>

    <div class="chips" role="group" aria-label="Show">
      ${filters.map((k) => `<button type="button" class="filter-chip" data-action="chip" data-kind="${k}" data-key="chip-${k}" aria-pressed="${!ui.off[k]}"><span class="event-dot" style="background:${kinds[k].color}"></span>${kinds[k].label}</button>`).join('')}
    </div>

    ${tonight ? `
    ${source.live ? '' : `<figure class="card light-chart">
      <figcaption><span>Light at the house</span><span class="muted">log scale · demo evening</span></figcaption>
      ${chart()}
    </figure>`}
    <ol class="card log-list">
      ${shown.length ? shown.map((e) => `
      <li class="event">
        <span class="event-time">${esc(e.time)}</span>
        <span class="event-dot" style="background:${kinds[e.kind].color}"></span>
        <span class="event-text">${esc(e.text)}</span>
        <span class="event-count">${esc(e.count)}</span>
      </li>`).join('') : '<li class="event"><span class="event-text muted">Nothing to show with these filters.</span></li>'}
    </ol>` : `
    <div class="empty">
      <div class="empty-title">Not connected yet</div>
      <p>Older days will appear here once the house kit sends its diary to the web server.</p>
    </div>`}
  </section>
</div>`;
  },

  actions: {
    span: (el, { ui }) => { ui.span = el.dataset.span; },
    chip: (el, { ui }) => { const k = el.dataset.kind; ui.off = { ...ui.off, [k]: !ui.off[k] }; },
    csv: (_, { ui, toast }) => {
      const rows = source.events().filter((e) => !ui.off[filterOf(e.kind)]);
      const logDate = () => source.logDate();
      const cell = (v) => `"${String(v).replace(/"/g, '""')}"`;
      const csv = [['date', 'time', 'kind', 'event', 'count'], ...rows.map((e) => [logDate(), e.time, e.kind, e.text, e.count])]
        .map((r) => r.map(cell).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: `hen-house-log-${logDate()}.csv` });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast(`Downloaded ${rows.length} log entries`);
    },
  },
};

function chart() {
  return `
      <svg viewBox="-6 -4 320 132" role="img" aria-label="Light fell steadily from about 10 at 15:20 to 0.06 at 16:29. Sunset 15:59. Hens went in between 16:22 and 16:28, after light dropped below the bedtime level of 0.2.">
        <rect x="${L.sunsetX}" y="0" width="${310 - L.sunsetX}" height="110" fill="#33415F" opacity="0.12"/>
        <path d="M0 12.2H310M0 53H310M0 93.7H310" stroke="#E6D5B8" stroke-width="1"/>
        <path d="M0 ${L.bedtimeY}H310" stroke="#A9472F" stroke-width="1.5" stroke-dasharray="4 3"/>
        <path d="M${L.sunsetX} 0V110" stroke="#C8742E" stroke-width="1.5"/>
        <path d="${L.path}" fill="none" stroke="#4A3426" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="${L.goneIn.map((x) => `M${x} 104V110`).join('')}" stroke="#5E7A3F" stroke-width="3"/>
        <path d="${L.wentOut.map((x) => `M${x} 104V110`).join('')}" stroke="#E3A93B" stroke-width="3"/>
        <text x="${L.sunsetX + 3}" y="9" font-size="10" font-weight="700" fill="#8A4E1E" font-family="Nunito,sans-serif">sunset</text>
        <text x="4" y="${L.bedtimeY - 3.4}" font-size="10" font-weight="700" fill="#A9472F" font-family="Nunito,sans-serif">bedtime 0.20</text>
        <g font-size="9" fill="#7A5E4A" text-anchor="end" font-family="Nunito,sans-serif"><text x="312" y="15">10</text><text x="312" y="56">1</text><text x="312" y="97">0.1</text></g>
        <g font-size="10" fill="#7A5E4A" text-anchor="middle" font-family="Nunito,sans-serif"><text x="43.1" y="124">15:30</text><text x="107.6" y="124">15:45</text><text x="172.2" y="124">16:00</text><text x="236.8" y="124">16:15</text><text x="301.4" y="124">16:30</text></g>
      </svg>`;
}
