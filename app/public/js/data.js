// Demo data for the evening of Sunday 22 November, 16:28.
// Everything the coop kit would report lives here, so this is the one file to
// swap for a real feed (fetch from the coop kit / web server) later on.

export const sensor = {
  dayLabel: 'Sunday 22 November',
  flock: 3,
  inside: 3,
  door: 'open', // what the door sensor last saw: 'open' | 'shut'
};

// Times are minutes since midnight. Sunset for the coop's location on 22 Nov.
// (For other days work this out from the date and location.)
export const sunsetMin = 15 * 60 + 59;

// Light readings from the coop's sensor (vis_norm), one every 90 s from 15:00.
// The last one is "now" (16:28:30).
export const readings = {
  start: 15 * 60,
  step: 1.5,
  values: [19.94, 20.4, 20.39, 20.34, 20.6, 20.06, 19.46, 18.74, 17.83, 17.01, 16.29, 15.52, 14.39, 13.48, 12.74, 12.03, 11.82, 11.67, 11.18, 10.34, 9.81, 9.61, 9.59, 9.0, 8.51, 8.2, 7.78, 7.4, 6.82, 6.11, 5.53, 5.11, 4.16, 3.71, 3.37, 3.06, 2.78, 2.59, 2.34, 2.1, 1.91, 1.77, 1.54, 1.34, 1.12, 0.96, 0.86, 0.76, 0.67, 0.57, 0.48, 0.4, 0.32, 0.26, 0.21, 0.17, 0.13, 0.1, 0.078, 0.062],
};

// Door crossings: [minute, +1 in / -1 out]
export const crossings = [[982.52, 1], [983.75, 1], [986.07, 1], [986.62, -1], [987.95, 1]];

// Event kinds, with their logbook filter label and dot colour.
export const kinds = {
  cross: { label: 'Crossings', color: '#5E7A3F' },
  out: { label: 'Crossings', color: '#E3A93B' }, // a hen going back out (filtered with crossings)
  turn: { label: 'Turn-backs', color: '#CDB894' },
  door: { label: 'Door', color: '#A9472F' },
  light: { label: 'Light', color: '#33415F' },
  sys: { label: 'System', color: '#7A5E4A' },
};

// Logbook filter chips, in display order. `out` events are shown under Crossings.
export const filters = ['cross', 'turn', 'door', 'light', 'sys'];

// Tonight's logbook, newest first.
export const events = [
  { time: '16:27', kind: 'cross', text: 'A hen went in', count: '3 of 3' },
  { time: '16:26', kind: 'out', text: 'A hen popped back out', count: '2 of 3' },
  { time: '16:26', kind: 'sys', text: 'Sent "everyone is home" note', count: '' },
  { time: '16:26', kind: 'cross', text: 'A hen went in', count: '3 of 3' },
  { time: '16:23', kind: 'turn', text: 'Peeked out, went back in', count: '' },
  { time: '16:23', kind: 'cross', text: 'A hen went in', count: '2 of 3' },
  { time: '16:22', kind: 'turn', text: 'Hesitated at the door', count: '' },
  { time: '16:22', kind: 'turn', text: 'Hesitated at the door', count: '' },
  { time: '16:22', kind: 'cross', text: 'A hen went in', count: '1 of 3' },
  { time: '16:22', kind: 'light', text: 'Light fell below bedtime level', count: '0.20' },
  { time: '15:59', kind: 'light', text: 'Sunset', count: '' },
  { time: '15:06', kind: 'sys', text: 'Clock set from phone', count: '' },
  { time: '14:59', kind: 'sys', text: 'House kit restarted', count: '' },
];

export const logDate = '2026-11-22';

// Light at the coop, already projected into the chart's 310×110 box (log scale).
export const lightChart = {
  path: 'M0.8,7.0 L9.4,8.3 L20.2,9.3 L30.9,10.1 L41.7,12.3 L52.5,13.2 L63.2,14.0 L74.0,15.3 L84.8,16.7 L95.5,18.4 L106.3,21.5 L117.1,24.5 L127.8,29.0 L138.6,32.1 L149.3,34.6 L160.1,37.4 L170.9,40.6 L181.6,42.8 L192.4,46.9 L203.2,52.1 L213.9,55.7 L224.7,59.3 L235.5,63.9 L246.2,69.4 L257.0,75.6 L265.6,80.9 L274.6,86.8 L284.5,93.6 L293.4,99.6 L299.9,103.2',
  sunsetX: 167.9,
  bedtimeY: 81.4,
  goneIn: [269.2, 274.5, 284.5, 292.6],
  wentOut: [286.8],
};

// Coop notes (notifications), newest first. `unread` is the demo's starting state.
export const notes = [
  { time: '16:28', icon: 'home', text: 'She is back. All three hens are tucked up on the perch once more.', unread: true },
  { time: '16:26', icon: 'out', text: 'One hen has slipped back out for a last look outside.', unread: true },
  { time: '16:26', icon: 'home', text: 'All three hens are snug inside. When you are ready, the door can be closed.', unread: false },
  { time: '16:22', icon: 'home', text: 'The first hen has gone in to bed, twenty-three minutes after sunset.', unread: false },
  { time: '16:22', icon: 'moon', text: 'The light has faded to bedtime. The hens will be heading home soon.', unread: false },
  { time: '15:59', icon: 'sun', text: 'The sun has set over the house.', unread: false },
  { time: '15:06', icon: 'clock', text: 'The house kit woke up and set its clock.', unread: false },
];
