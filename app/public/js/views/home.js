import { kinds } from '../data.js';
import { source } from '../source.js';
import { linkPill } from '../ui.js';
import { esc, hens, plural, icons } from '../ui.js';
import { skyDarkness, skyStage, skyColour } from '../light.js';
import { replay } from '../live.js';

export const home = {
  title: 'The Hen House',
  ui: () => ({ detailsOpen: false }),

  render(s, ui, { unread, now: n }) {
    const inside = n.inside;
    const outside = s.flock - inside;
    const allIn = outside === 0;
    const shut = s.doorShut;
    const moving = !allIn && !shut;
    const t = skyDarkness(n.expected);

    let alert;
    if (n.live && n.stale) alert = { cls: 'warm', text: 'The house kit has gone quiet, so these numbers may be out of date.' };
    else if (allIn && !shut) alert = { cls: 'warm', text: 'Everyone is home, but the door is still open.', action: !n.live };
    else if (allIn && shut) alert = { cls: 'calm', text: 'All tucked in and the door is shut. Nothing needs you tonight.' };
    else if (shut) alert = { cls: 'warm', text: `${plural(outside, 'hen is', 'hens are')} still outside, and the door is shut!` };
    else if (t < 0.45) alert = { cls: '', text: `The hens are out enjoying the ${t < 0.15 ? 'daylight' : 'last of the sun'}.` };
    else alert = { cls: '', text: `${plural(outside, 'hen is', 'hens are')} still pottering outside.` };

    const recent = source.events().filter((e) => e.kind === 'cross' || e.kind === 'out').slice(0, 5);

    return `
<div class="screen">
  <header class="topbar">
    <div class="brand">
      <svg width="36" height="32" viewBox="0 0 40 36" aria-hidden="true"><use href="#hen"></use></svg>
      <div>
        <h1 class="brand-name">The Hen House</h1>
        <div class="brand-date">${esc(n.dayLabel)} · ${n.clock}</div>
      </div>
    </div>
    <div class="topbar-actions">
      ${linkPill(n)}
      <a class="icon-btn" href="#/controls" aria-label="Controls">${icons.sliders}</a>
      <a class="icon-btn" href="#/notes" aria-label="House notes${unread ? `, ${unread} new` : ''}">${icons.bell}${unread ? '<span class="badge"></span>' : ''}</a>
    </div>
  </header>

  <section class="headline">
    <div class="headline-count">${inside}<small> of ${s.flock}</small></div>
    <div class="headline-sub">hens are home for the night</div>
  </section>

  <section class="scene" aria-label="Where the hens are" style="background:${skyColour(t, n.cloud)}">
    ${sky(n, t)}
    <div class="ground">
      <div class="spot spot-yard">
        <div class="yard${outside > 6 ? ' many' : ''}">
          ${outside ? hens(outside) : '<span class="yard-empty">Nobody left outside</span>'}
        </div>
        <div class="spot-label">Outside</div>
        <div class="spot-value">${outside} outside</div>
      </div>

      <div class="flow-wrap" aria-hidden="true"><div class="flow${moving ? '' : ' idle'}"></div></div>

      <div class="spot spot-door">
        <div class="door">
          <svg width="62" height="80" viewBox="0 0 62 80" aria-hidden="true">
            <path d="M4 78 V30 a27 27 0 0 1 54 0 V78" fill="#8A5A3B" stroke="#4A3426" stroke-width="2.5"/>
            ${shut
              ? '<path d="M11 78 V32 a20 20 0 0 1 40 0 V78 Z" fill="#C98A55" stroke="#4A3426" stroke-width="2"/><path d="M21 22 V78 M31 13 V78 M41 22 V78" stroke="#4A3426" stroke-width="1.5"/><circle cx="45" cy="52" r="2.5" fill="#4A3426"/>'
              : '<path d="M11 78 V32 a20 20 0 0 1 40 0 V78 Z" fill="#20150E"/><path d="M12 54 H50 M12 64 H50" stroke="#E25B3F" stroke-width="2" stroke-dasharray="3 3"/>'}
          </svg>
        </div>
        <div class="spot-label">Door</div>
        <div class="chip ${shut ? 'chip-shut' : 'chip-open'}">${shut ? 'Shut' : 'Open'}</div>
      </div>

      <div class="flow-wrap" aria-hidden="true"><div class="flow${moving ? '' : ' idle'}"></div></div>

      <div class="spot spot-coop">
        <div class="coop-box"><div class="coop">
          <svg viewBox="0 0 118 86" aria-hidden="true">
            <path d="M4 38 L59 4 L114 38 Z" fill="#A9472F" stroke="#4A3426" stroke-width="2.5" stroke-linejoin="round"/>
            <rect x="12" y="38" width="94" height="46" rx="3" fill="#E9C98F" stroke="#4A3426" stroke-width="2.5"/>
            <path d="M18 70 H100" stroke="#8A5A3B" stroke-width="4" stroke-linecap="round"/>
          </svg>
          <div class="coop-hens">${hens(inside)}</div>
        </div></div>
        <div class="spot-label">House</div>
        <div class="spot-value">${inside} on the perch</div>
      </div>
    </div>
    ${footer(n)}
  </section>

  <section aria-label="Needs you now">
    <div class="alert ${alert.cls}">
      <div class="alert-text">${esc(alert.text)}</div>
      ${alert.action ? '<a class="btn-clay" href="#/controls">I\'ve shut it</a>' : ''}
    </div>
  </section>

  <section class="card drawer">
    <button type="button" class="drawer-toggle" data-action="toggleDetails" data-key="details" aria-expanded="${ui.detailsOpen}" aria-controls="details">
      <span>Tonight's details</span>${icons.chevron}
    </button>
    ${ui.detailsOpen ? details(recent, n.live) : ''}
  </section>
</div>`;
  },

  actions: {
    toggleDetails: (_el, { ui }) => { ui.detailsOpen = !ui.detailsOpen; },
    replay: (el) => replay.start(el.dataset.evening),
    replayStop: () => replay.stop(),
  },
};

const fmtLight = (v) => (!Number.isFinite(v) ? 'n/a' : v >= 1 ? v.toFixed(1) : v.toFixed(2));
const WEATHER = { cloudy: 'Cloudy', overcast: 'Overcast' };

// Sky strip: the sun and moon turn on a dial with the time of day (from the
// clock-based expected light), clouds drift in when the light is lower than
// a clear sky would give, and the label leads with the weather.
function sky(n, t) {
  const cloudy = n.weather !== 'clear';
  const since = Math.floor(n.min - n.sunset);
  const sunText = since < 0 ? `Sunset in ${-since} min` : since === 0 ? 'Sunset now' : `Sun set ${since} min ago`;
  const day = t < 0.4;
  const textColour = day ? '#4A3426' : '#F6E7B8';
  const labelBg = cloudy ? (day ? 'rgba(255,249,238,0.9)' : 'rgba(28,34,53,0.75)') : (day ? 'rgba(255,249,238,0.55)' : 'rgba(28,34,53,0.45)');
  const stars = (Math.min(1, Math.max(0, (t - 0.55) / 0.3)) * (1 - n.cloud * 0.8)).toFixed(2);
  const heavy = n.weather === 'overcast';
  const fill = t < 0.45 ? (heavy ? '#C3C8CF' : '#EEF0F2') : (heavy ? '#3E465C' : '#59617A');
  const shade = t < 0.45 ? (heavy ? '#A7AEB8' : '#D5D9DE') : (heavy ? '#323950' : '#4A5168');
  // more clouds show the heavier the cloud is
  const show = (k) => (cloudy && n.cloud > k ? 1 : 0);
  const turn = (-20 + 200 * t).toFixed(1);

  const line1 = cloudy
    ? `<span class="weather">${cloudIcon(textColour)}${WEATHER[n.weather]}</span> · light ${fmtLight(n.light)}`
    : `${skyStage(t)} · light ${fmtLight(n.light)}`;
  const line2 = !cloudy ? sunText
    : n.judged ? `Usually ${fmtLight(n.expected)} now · ${sunText.toLowerCase()}`
    : `${skyStage(t)} · ${sunText.toLowerCase()}`;

  return `
    <div class="sky">
      <div class="dial" aria-hidden="true" style="transform:rotate(${turn}deg);border-color:${day ? 'rgba(74,52,38,0.18)' : 'rgba(246,231,184,0.22)'}">
        <div class="dial-sun" style="transform:rotate(${-turn}deg);opacity:${(1 - 0.75 * n.cloud).toFixed(2)}"><svg width="30" height="30" viewBox="0 0 30 30"><circle cx="15" cy="15" r="8" fill="#F7C548"/><path d="M15 1v4M15 25v4M1 15h4M25 15h4M5 5l3 3M22 22l3 3M5 25l3-3M22 8l3-3" stroke="#F7C548" stroke-width="2" stroke-linecap="round"/></svg></div>
        <div class="dial-moon" style="transform:rotate(${-turn}deg);opacity:${(1 - 0.6 * n.cloud).toFixed(2)}"><svg width="26" height="26" viewBox="0 0 30 30"><path d="M20 3a12 12 0 1 0 7 20A10 10 0 0 1 20 3z" fill="#F6E7B8"/></svg></div>
      </div>
      <span class="star" style="left:120px;top:16px;width:3px;height:3px;opacity:${stars}"></span>
      <span class="star" style="left:170px;top:36px;width:2px;height:2px;opacity:${stars}"></span>
      <span class="star" style="left:226px;top:12px;width:3px;height:3px;opacity:${stars}"></span>
      <span class="star" style="left:96px;top:44px;width:2px;height:2px;opacity:${stars}"></span>
      <div class="clouds" aria-hidden="true">
        ${cloud('a', 3, 6, 1, show(0), fill, shade)}
        ${cloud('b', 24, 30, 0.8, show(0.45), fill, shade)}
        ${cloud('c', 28, 0, 0.9, show(0.3), fill, shade)}
        ${cloud('d', -5, 30, 1.2, show(0.75), fill, shade)}
        ${cloud('e', 14, -8, 1.1, show(0.85), fill, shade)}
      </div>
      <div class="sky-label${cloudy ? ' is-cloudy' : ''}" style="color:${textColour};background:${labelBg}">
        <div class="sky-label-1">${line1}</div>
        <div class="sky-label-2">${line2}</div>
      </div>
    </div>`;
}

function cloud(id, leftPct, top, scale, on, fill, shade) {
  return `<span class="cloud cloud-${id}" style="left:${leftPct}%;top:${top}px;opacity:${on}"><svg width="${Math.round(64 * scale)}" height="${Math.round(30 * scale)}" viewBox="0 0 64 30"><ellipse cx="32" cy="24" rx="27" ry="6" fill="${shade}"/><circle cx="18" cy="18" r="10" fill="${fill}"/><circle cx="31" cy="12" r="12" fill="${fill}"/><circle cx="45" cy="17" r="10" fill="${fill}"/><rect x="8" y="17" width="48" height="11" rx="5.5" fill="${fill}"/></svg></span>`;
}

function cloudIcon(colour) {
  return `<svg width="16" height="12" viewBox="0 0 20 14" aria-hidden="true"><path d="M5.5 13h9a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 4.6 6.1 3.5 3.5 0 0 0 5.5 13z" fill="none" stroke="${colour}" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
}

function footer(n) {
  const crossing = n.lastCrossing ? `Last crossing: ${esc(n.lastCrossing)}` : 'No crossings yet this evening';
  const play = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 1l9 5-9 5z" fill="#FFF9EE"/></svg>';
  const stop = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2h8v8H2z" fill="#FFF9EE"/></svg>';
  let buttons;
  if (!n.replaying) {
    buttons = `
      <button type="button" class="replay-btn" data-action="replay" data-evening="sunday" data-key="replay-sunday" aria-label="Replay Sunday evening from the real light readings">${play}Sunday</button>
      <button type="button" class="replay-btn" data-action="replay" data-evening="cloudy" data-key="replay-cloudy" aria-label="Replay a simulated cloudy evening">${play}Cloudy</button>`;
  } else if (!n.replayDone) {
    buttons = `<button type="button" class="replay-btn" data-action="replayStop" data-key="replay-stop" aria-label="Stop the replay">${stop}Stop</button>`;
  } else {
    buttons = `
      <button type="button" class="replay-btn" data-action="replay" data-evening="${n.replaying}" data-key="replay-again">${play}Again</button>
      <button type="button" class="replay-btn" data-action="replayStop" data-key="replay-back">Back to now</button>`;
  }
  const what = n.replaying === 'cloudy' ? 'Replay: simulated cloudy evening' : n.replaying ? 'Replay: Sunday, real readings' : '';
  return `
    <div class="scene-foot">
      <div class="scene-foot-text">
        <span>${crossing}</span>
        ${what ? `<span class="replay-note">${what}</span>` : ''}
      </div>
      <div class="replay-btns">${buttons}</div>
    </div>`;
}

function details(recent, live) {
  return `
    <div id="details" class="drawer-body">
      ${live ? '' : `<div class="block">
        <div class="block-head">
          <h2 class="h2">Expected bedtime</h2>
          <span class="note-small">from 500 simulated evenings</span>
        </div>
        <div class="bedtime" role="img" aria-label="Predicted bedtimes with 90% ranges. First hen in around 16:24, range 16:17 to 16:31; tonight 16:22. All in around 16:29, range 16:22 to 16:35; tonight 16:28. Sunset 15:59, dark 16:37.">
          <div class="vline" style="left:16.4%;background:var(--sunset)"></div>
          <span class="lbl" style="left:16.4%;top:0;transform:translateX(-50%);color:var(--sunset-ink)">Sunset 15:59</span>
          <div class="vline" style="left:85.5%;background:var(--night)"></div>
          <span class="lbl" style="left:85.5%;top:0;transform:translateX(-70%);color:var(--night)">Dark 16:37</span>

          <span class="lbl" style="left:0;top:30px;color:var(--grass-ink-2)">First hen</span>
          <div class="bar" style="left:49.1%;width:25.4%;top:52px;background:var(--grass-dark)"></div>
          <div class="tick" style="left:49.1%;top:45px;background:var(--grass-dark)"></div>
          <div class="tick" style="left:74.5%;top:45px;background:var(--grass-dark)"></div>
          <span class="dot" style="left:61.8%;top:46px;background:var(--grass-dark)"></span>
          <span class="diamond" style="left:58.2%;top:46px"></span>

          <span class="lbl" style="left:0;top:64px">All in</span>
          <div class="bar" style="left:58.2%;width:23.6%;top:86px;background:var(--ink)"></div>
          <div class="tick" style="left:58.2%;top:79px;background:var(--ink)"></div>
          <div class="tick" style="left:81.8%;top:79px;background:var(--ink)"></div>
          <span class="dot" style="left:70.9%;top:80px;background:var(--ink)"></span>
          <span class="diamond" style="left:69.1%;top:80px"></span>

          <span class="axis" style="left:0">15:50</span>
          <span class="axis" style="left:45.5%;transform:translateX(-50%)">16:15</span>
          <span class="axis" style="right:0">16:45</span>
        </div>
        <div class="legend"><span><span class="line"></span>9 evenings in 10</span><span><span class="diamond"></span>tonight</span></div>
        <div class="stat-grid">
          <div class="stat"><div class="stat-label">First hen in</div><div class="stat-value">~16:24</div><div class="stat-range">16:17 – 16:31</div></div>
          <div class="stat"><div class="stat-label">All in by</div><div class="stat-value">~16:29</div><div class="stat-range">16:22 – 16:35</div></div>
        </div>
        <p class="para">Tonight's hens were inside the range. Watching the light instead of the clock narrows it to about 2 min early to 4 min late. These ranges come from simulated evenings until enough real ones are logged.</p>
      </div>`}

      <div class="block" style="gap:6px">
        <h2 class="h2">Latest from the logbook</h2>
        <ol class="event-list">
          ${recent.map((e) => `
          <li class="event">
            <span class="event-time">${esc(e.time)}</span>
            <span class="event-dot" style="background:${kinds[e.kind].color}"></span>
            <span class="event-text">${esc(e.text)}</span>
            <span class="event-count">${esc(e.count)}</span>
          </li>`).join('')}
        </ol>
        <a class="text-link" href="#/logbook">Open the full logbook</a>
      </div>
    </div>`;
}
