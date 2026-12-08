// One place that decides where each screen's data comes from: the live coop
// feed when connected, otherwise the demo evening in data.js.

import * as demo from './data.js';
import { feed, minuteOf, dayLabelOf } from './feed.js';

const hhmm = (time) => {
  const m = minuteOf(time);
  return m == null ? '' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
};

/** Board log entry ({ time, type, detail, inside }) -> logbook row, or null to hide it. */
function toEvent(e, flock) {
  const type = String(e.type || '').toUpperCase();
  const detail = String(e.detail ?? '');
  const time = hhmm(e.time);
  const count = Number.isFinite(e.inside) ? `${e.inside} of ${flock}` : '';
  const dir = detail.split(' ')[0];
  switch (type) {
    case 'PASS':
      if (dir === 'IN') return { time, kind: 'cross', text: 'A hen went in', count };
      if (dir === 'OUT') return { time, kind: 'out', text: 'A hen went out', count };
      return { time, kind: 'turn', text: 'Turned back at the door', count: '' };
    case 'DOOR': return { time, kind: 'door', text: dir === 'SHUT' ? 'Door shut' : 'Door opened', count: '' };
    case 'DUSK': return { time, kind: 'light', text: 'Light fell below bedtime level', count: detail };
    case 'SUN': return { time, kind: 'light', text: `Sunset today ${detail.split(' ')[1] || ''}`.trim(), count: '' };
    case 'NOTIFY': return { time, kind: 'sys', text: 'Sent a note to your phone', count: '' };
    case 'NOTIFY_FAIL': return { time, kind: 'sys', text: 'Could not send a note', count: '' };
    case 'BOOT': return { time, kind: 'sys', text: 'House kit restarted', count: '' };
    case 'SET': return { time, kind: 'sys', text: `Changed by hand: ${detail}`, count: '' };
    case 'CMD_REJECTED': return { time, kind: 'sys', text: `Refused a command: ${detail}`, count: '' };
    case 'BLOCKED': return { time, kind: 'sys', text: 'A beam stayed blocked for a minute', count: '' };
    case 'MARK': return { time, kind: 'sys', text: `Marked: ${detail}`, count: '' };
    default: return null; // raw beam edges and anything unknown stay off the phone
  }
}

/** Notes: the alerts the board actually pushed, from its NOTIFY log entries. */
function toNote(e) {
  const text = String(e.detail ?? '').replace(/\s*\(http \d+\)$/, '');
  const icon = /door/i.test(text) ? 'home' : /out|still/i.test(text) ? 'out' : 'home';
  return { time: hhmm(e.time), icon, text, unread: true };
}

export const source = {
  get live() { return feed.live; },

  /** Door as the sensor last saw it. */
  sensorDoor() { return feed.live ? feed.state.status.door : demo.sensor.door; },

  dayLabel() { return feed.live ? dayLabelOf(feed.state.status.time) : demo.sensor.dayLabel; },

  events() {
    if (!feed.live) return demo.events;
    const flock = feed.state.status.flock;
    return feed.state.log.map((e) => toEvent(e, flock)).filter(Boolean);
  },

  notes() {
    if (!feed.live) return demo.notes;
    return feed.state.log.filter((e) => String(e.type).toUpperCase() === 'NOTIFY').map(toNote);
  },

  logDate() {
    return feed.live ? String(feed.state.status.time || '').split(' ')[0] || 'today' : demo.logDate;
  },
};
