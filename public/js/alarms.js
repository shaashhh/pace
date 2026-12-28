// Which alarms are due. Used by the server every minute and by the app while it is open.
import { dow } from './time.js';

/** A loud alarm comes back until it is answered. There is still no snooze. */
export const AGAIN = [0, 2, 5, 9, 14];
export const alarmOn = (a, date) => a.on !== false && (a.date ? a.date === date : !a.days?.length || a.days.includes(dow(date)));
const answered = (logs, id, date) => logs.some((l) => l.id === `l-${date}` && l.answered?.includes(id));

export function ringing({ alarms = [], logs = [], settings = {}, date, min }) {
  const out = [], on = (t) => min - t >= 0 && min - t <= 1;
  for (const a of alarms) {
    if (a.time == null || !alarmOn(a, date) || answered(logs, a.id, date)) continue;
    const base = { alarm: a.id, kind: 'alarm', date, loud: Boolean(a.loud), title: a.title || 'Alarm' };
    if (a.id === 'bed') {
      if (on((a.time + 1410) % 1440)) out.push({ ...base, key: `r|bed|${date}|soon`, title: 'Half an hour', body: 'Finish the episode. Then the phone sleeps somewhere else.' });
      if (on(a.time)) out.push({ ...base, key: `r|bed|${date}`, title: 'Phone down', body: 'Across the room, not under the pillow. Tomorrow starts here.' });
      continue;
    }
    (a.loud ? AGAIN : [0]).forEach((wait, i) => {
      if (on(a.time + wait)) out.push({ ...base, key: `r|${a.id}|${date}|${a.time}|${i}`, body: a.id === 'wake' ? wake(i, settings.name) : a.loud ? 'Open Pace to stop it.' : '' });
    });
  }
  return out;
}
const wake = (i, name) => [`Morning${name ? `, ${name}` : ''}. Feet on the floor.`, 'Still here. Feet, floor.', 'Sit up. That is the whole task.', 'I can do this all morning.', 'Last one. Up now, or explain it to yourself later.'][i];
