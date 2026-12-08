// What the Home screen shows "right now": the latest reading, or a step of a replay.
import { readings, crossings, sensor } from './data.js';
import { analyse, analysePoints, simulateCloudy, bedtimeMinute, expectedLight } from './light.js';
import { feed, minuteOf } from './feed.js';
import { source } from './source.js';

export const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;

// Sunday's real evening, and a simulated cloudy one. On the cloudy evening the
// hens go to bed as much earlier as the light drops below bedtime earlier.
const cloudyValues = simulateCloudy(readings);
const cloudyReadings = { ...readings, values: cloudyValues };
const shift = bedtimeMinute(cloudyReadings) - bedtimeMinute(readings);

export const evenings = {
  sunday: { readings, crossings, analysis: analyse(readings) },
  cloudy: {
    readings: cloudyReadings,
    crossings: crossings.map(([m, d]) => [m + shift, d]),
    analysis: analyse(cloudyReadings),
  },
};

const STEP_MS = 260;
let mode = null; // null = live, else 'sunday' | 'cloudy'
let idx = 0;
let done = false;
let timer = null;
let onChange = () => {};

export const replay = {
  get mode() { return mode; },
  get done() { return done; },
  get running() { return mode !== null && !done; },
  onChange(fn) { onChange = fn; },
  start(which) {
    clearInterval(timer);
    mode = which;
    idx = 0;
    done = false;
    timer = setInterval(() => {
      if (idx >= evenings[mode].analysis.length - 1) {
        clearInterval(timer);
        done = true;
      } else idx += 1;
      onChange();
    }, STEP_MS);
    onChange();
  },
  stop() {
    clearInterval(timer);
    mode = null;
    done = false;
    onChange();
  },
};

/** Everything the sky and scene need for the current moment. */
export function now(storeState) {
  if (!mode && feed.live) return liveNow(storeState);
  const ev = evenings[mode || 'sunday'];
  const a = mode ? ev.analysis[idx] : ev.analysis[ev.analysis.length - 1];

  let inside = storeState.inside;
  let lastCrossing = 'a hen went in at 16:27';
  if (mode) {
    const past = ev.crossings.filter(([m]) => m <= a.min);
    inside = Math.min(storeState.flock, Math.max(0, past.reduce((n, [, d]) => n + d, 0)));
    const last = past[past.length - 1];
    lastCrossing = last ? `a hen went ${last[1] > 0 ? 'in' : 'out'} at ${hhmm(last[0])}` : null;
  }

  return {
    ...a,
    
    clock: hhmm(a.min),
    dayLabel: sensor.dayLabel,
    inside,
    lastCrossing,
    replaying: mode,
    replayDone: done,
    live: false,
  };
}


// The live coop: the light readings heard since the page opened, judged
// against a clear evening for today's sunset (from the board).
function liveNow(storeState) {
  const st = feed.state.status;
  const sunset = minuteOf(` ${st.sunset}`) ?? 16 * 60;
  const points = feed.state.lights;
  let a;
  if (points.length) a = analysePoints(points, sunset).at(-1);
  else {
    // no light reading yet (sensor missing): draw the sky from the clock alone
    const min = minuteOf(st.time) ?? 12 * 60;
    const expected = expectedLight(min - sunset);
    a = { min, light: NaN, expected, deficit: 0, weather: 'clear', cloud: 0, judged: false, aheadBy: 0, sunset };
  }
  const pass = /^(IN|OUT)\s*@\s*(\d{1,2}:\d{2})/.exec(st.last_pass || '');
  return {
    ...a,
    sunset,
    clock: hhmm(minuteOf(st.time) ?? a.min),
    dayLabel: source.dayLabel(),
    inside: storeState.inside,
    lastCrossing: pass ? `a hen went ${pass[1] === 'IN' ? 'in' : 'out'} at ${pass[2]}` : null,
    replaying: null,
    replayDone: false,
    live: true,
    stale: feed.stale(),
  };
}
