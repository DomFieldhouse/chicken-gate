// Light analysis: is it getting dark because the sun is going down, or because
// clouds came over?
//
// Each reading is compared with what a CLEAR evening reads at the same time
// relative to sunset. If the light sits well below that for several readings
// in a row, the sky is marked cloudy (or overcast) instead of dusk/dark.
// The time of day shown in the app (sky colour, sun position) comes from the
// clock-based expected light, so a cloudy afternoon never looks like night.

import { readings, sunsetMin } from './data.js';

export const BEDTIME = 0.2; // the light level the hens go to bed at

const log = (v) => Math.log10(Math.max(v, 0.001));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---- Clear-sky baseline -------------------------------------------------
// Built from Sunday 22 Nov, a clear evening, stored as minutes from sunset so
// it can be reused on other days. Swap in an average of more clear evenings
// once the coop kit has logged them.
const REF = readings.values.map((v, i) => ({
  rel: readings.start + readings.step * i - sunsetMin,
  log: log(v),
}));
const tail = REF.slice(-5);
const TAIL_SLOPE = (tail[4].log - tail[0].log) / (tail[4].rel - tail[0].rel); // log units per minute

/** What a clear sky would read `rel` minutes after sunset (negative = before). */
export function expectedLight(rel) {
  if (rel <= REF[0].rel) return 10 ** REF[0].log;
  const last = REF[REF.length - 1];
  if (rel >= last.rel) return Math.max(0.005, 10 ** (last.log + TAIL_SLOPE * (rel - last.rel)));
  const i = REF.findIndex((p) => p.rel >= rel);
  const a = REF[i - 1], b = REF[i];
  return 10 ** (a.log + ((b.log - a.log) * (rel - a.rel)) / (b.rel - a.rel));
}

/** On a clear evening, how many minutes after sunset does the light reach `v`? */
function clearTimeFor(v) {
  const target = log(v);
  for (let i = 1; i < REF.length; i++) {
    if (REF[i].log <= target) {
      const a = REF[i - 1], b = REF[i];
      return a.rel + ((target - a.log) * (b.rel - a.rel)) / (b.log - a.log || -1e-9);
    }
  }
  const last = REF[REF.length - 1];
  return last.rel + (target - last.log) / TAIL_SLOPE;
}

// ---- Thresholds ----------------------------------------------------------
// deficit = how far below clear-sky the light is, in log10 units
//   0.3 ≈ half the usual light, 0.8 ≈ a sixth of it.
const CLOUDY_IN = 0.3, CLOUDY_OUT = 0.2;
const OVERCAST_IN = 0.8, OVERCAST_OUT = 0.65;
const JUDGE_MIN = 0.15; // below this even a clear sky is nearly dark: can't tell cloud apart
const WINDOW = 5;       // readings to take the median over (7.5 min) so one shadow can't trip it

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Analyse a series of readings ({ start, step, values }, minutes since midnight).
 * Returns one entry per reading:
 *   min, light, expected, deficit, weather ('clear'|'cloudy'|'overcast'),
 *   cloud (0–1, how heavy to draw it), judged (false once it is too dark to tell),
 *   aheadBy (minutes: the light already matches what a clear sky reads this much later)
 */
export function analyse({ start, step, values }) {
  return analysePoints(values.map((light, i) => ({ min: start + step * i, light })));
}

/** Same as analyse, for readings at any times: [{ min, light }], and any day's sunset. */
export function analysePoints(points, sunset = sunsetMin) {
  const recent = [];
  let weather = 'clear';
  let cloud = 0;
  return points.map(({ min, light }) => {
    const rel = min - sunset;
    const expected = expectedLight(rel);
    const judged = expected >= JUDGE_MIN;
    let deficit = recent.length ? median(recent) : 0;

    if (judged) {
      recent.push(log(expected) - log(light));
      if (recent.length > WINDOW) recent.shift();
      deficit = median(recent);
      if (weather === 'clear' && deficit >= CLOUDY_IN) weather = 'cloudy';
      if (weather === 'cloudy' && deficit >= OVERCAST_IN) weather = 'overcast';
      if (weather === 'overcast' && deficit < OVERCAST_OUT) weather = 'cloudy';
      if (weather === 'cloudy' && deficit < CLOUDY_OUT) weather = 'clear';
      cloud = weather === 'clear' ? 0 : clamp((deficit - 0.15) / 0.75, 0.3, 1);
    }
    // once it is too dark to judge, keep the last call (clouds don't vanish at dusk)

    const aheadBy = weather !== 'clear' && judged ? Math.max(0, Math.round(clearTimeFor(light) - rel)) : 0;
    return { min, light, expected, deficit, weather, cloud, judged, aheadBy, sunset };
  });
}

/** First minute the light drops below the hens' bedtime level. */
export function bedtimeMinute({ start, step, values }) {
  const i = values.findIndex((v) => v < BEDTIME);
  return i < 0 ? null : start + step * i;
}

// ---- Sky drawing helpers --------------------------------------------------
/** 0 = full day … 1 = night, from the clock-based expected light (sun position). */
export function skyDarkness(expected) {
  return clamp((log(20) - log(expected)) / (log(20) - log(0.03)), 0, 1);
}

export function skyStage(t) {
  return t < 0.15 ? 'Daylight' : t < 0.3 ? 'Golden hour' : t < 0.45 ? 'Sunset' : t < 0.9 ? 'Dusk' : 'Night';
}

const SKY = [[0, [156, 199, 230]], [0.2, [235, 194, 122]], [0.35, [217, 138, 106]], [0.55, [91, 94, 134]], [0.72, [51, 65, 95]], [1, [28, 34, 53]]];

/** Sky colour for darkness t, greyed by cloud (0–1). */
export function skyColour(t, cloud = 0) {
  let rgb = SKY[SKY.length - 1][1];
  for (let i = 1; i < SKY.length; i++) {
    if (t <= SKY[i][0]) {
      const [t0, a] = SKY[i - 1], [t1, b] = SKY[i], f = (t - t0) / (t1 - t0);
      rgb = a.map((v, k) => v + (b[k] - v) * f);
      break;
    }
  }
  // grey it out: mix towards its own brightness, a little darker
  const lum = 0.3 * rgb[0] + 0.59 * rgb[1] + 0.11 * rgb[2];
  const grey = lum * 0.82;
  const mix = cloud * 0.7;
  return `rgb(${rgb.map((v) => Math.round(v + (grey - v) * mix)).join(',')})`;
}

// ---- Demo: a simulated cloudy evening ---------------------------------------
// Sunday's real readings with cloud rolling in from 15:15, a heavy patch
// around 15:50, then steady cloud. Clearly a simulation, for the replay only.
export function simulateCloudy({ start, step, values }) {
  const smooth = (x) => x * x * (3 - 2 * x);
  return values.map((v, i) => {
    const m = start + step * i;
    const roll = smooth(clamp((m - 915) / 20, 0, 1));
    const heavy = Math.exp(-(((m - 950) / 7) ** 2));
    const wobble = 0.04 * Math.sin(m / 2.7) * roll;
    const factor = clamp(1 - 0.78 * roll - 0.12 * heavy + wobble, 0.05, 1);
    return +(v * factor).toPrecision(3);
  });
}
