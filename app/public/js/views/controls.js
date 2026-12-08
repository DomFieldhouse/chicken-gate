import { source } from '../source.js';
import { feed } from '../feed.js';
import { hen, panelBack } from '../ui.js';
import { store } from '../store.js';

// Changes here are a draft until "Save changes".
export const controls = {
  title: 'Controls · The Hen House',
  ui: (s) => ({ flock: s.flock, inside: s.inside, doorShut: s.doorShut }),

  render(s, d) {
    const stepper = (key, label, value, downOk, upOk, what) => `
      <div class="stepper">
        <button type="button" class="step-btn" data-action="${key}Down" data-key="${key}Down" aria-label="One fewer ${what}" ${downOk ? '' : 'disabled'}>−</button>
        <span class="step-val" aria-live="polite" aria-label="${label}: ${value}">${value}</span>
        <button type="button" class="step-btn" data-action="${key}Up" data-key="${key}Up" aria-label="One more ${what}" ${upOk ? '' : 'disabled'}>+</button>
      </div>`;

    return `
<div class="panel">
  ${panelBack(s)}
  <section class="sheet roomy">
    <span class="grabber" aria-hidden="true"></span>
    <div>
      <h1 class="h1">Controls</h1>
      <p class="sheet-sub">Put things right by hand if a sensor got muddled.${source.live ? ' Changes go to the house kit, which checks them before using them.' : ''}</p>
    </div>

    <div class="card control">
      <div class="control-row">
        <div>
          <h2 class="control-title">Flock size</h2>
          <div class="control-hint">The "all home" note waits for this many</div>
        </div>
        ${stepper('flock', 'Flock size', d.flock, d.flock > 1, d.flock < 12, 'hen in the flock')}
      </div>
    </div>

    <div class="card control">
      <div class="control-row">
        <div>
          <h2 class="control-title">Hens inside now</h2>
          <div class="control-hint">Fix the count after a miscount or restart</div>
        </div>
        ${stepper('inside', 'Hens inside', d.inside, d.inside > 0, d.inside < d.flock, 'hen inside')}
      </div>
      <div class="hen-row" aria-hidden="true">
        ${Array.from({ length: d.flock }, (_, i) => hen(i < d.inside ? '' : 'off')).join('')}
      </div>
    </div>

    <div class="card control">
      <h2 class="control-title">The door</h2>
      ${source.live ? `
      <div class="control-hint">The door sensor says: <b style="color:var(--ink)">${source.sensorDoor() === 'shut' ? 'Shut' : 'Open'}</b>. The door is shut by hand at the house, so it can't be changed from here.</div>` : `
      <div class="segmented two" role="group" aria-label="Door state">
        <button type="button" class="seg-btn" data-action="setOpen" data-key="setOpen" aria-pressed="${!d.doorShut}">Open</button>
        <button type="button" class="seg-btn" data-action="setShut" data-key="setShut" aria-pressed="${d.doorShut}">Shut</button>
      </div>
      <div class="control-hint">The door sensor says: <b style="color:var(--ink)">${source.sensorDoor() === 'shut' ? 'Shut' : 'Open'}</b>. A setting made here lasts until the sensor next sees the door move.</div>`}
    </div>

    <div class="actions">
      <a class="cancel" href="#/">Cancel</a>
      <button type="button" class="save" data-action="save" ${d.sending ? 'disabled' : ''}>${d.sending ? 'Sending…' : source.live ? 'Send to the house' : 'Save changes'}</button>
    </div>
  </section>
</div>`;
  },

  actions: {
    flockUp: (_, { ui }) => { ui.flock = Math.min(12, ui.flock + 1); },
    flockDown: (_, { ui }) => { ui.flock = Math.max(1, ui.flock - 1); ui.inside = Math.min(ui.inside, ui.flock); },
    insideUp: (_, { ui }) => { ui.inside = Math.min(ui.flock, ui.inside + 1); },
    insideDown: (_, { ui }) => { ui.inside = Math.max(0, ui.inside - 1); },
    setOpen: (_, { ui }) => { ui.doorShut = false; },
    setShut: (_, { ui }) => { ui.doorShut = true; },
    save: (_, { ui, go, toast, rerender }) => {
      if (!source.live) {
        store.set({ flock: ui.flock, inside: ui.inside, doorShut: ui.doorShut });
        go('#/');
        toast('Saved');
        return;
      }
      // Live: ask the board. Only send what changed; the board checks it.
      const now = feed.state.status;
      const set = {};
      if (ui.flock !== now.flock) set.flock = ui.flock;
      if (ui.inside !== now.inside) set.inside = ui.inside;
      if (!Object.keys(set).length) { go('#/'); return; }
      ui.sending = true;
      feed.send(set)
        .then(() => { go('#/'); toast('The house kit made the change'); })
        .catch((err) => toast(err.message))
        .finally(() => { ui.sending = false; rerender(); });
    },
  },
};
