// Messy sentences with known right answers. The backup reader must get its fifteen right
// before a version ships; "Test my AI" in Settings runs all eighteen on a real one.
import { toMin } from './time.js';

export const NOW = { today: '2026-12-29', time: '11:40', min: 700 }; // a Tuesday
/** What is already on the pretend calendar. */
export const PRETEND = [
  { id: 'gym1', title: 'Gym', date: '2026-12-28', start: 1080, dur: 60, days: 1, tag: 'body', self: false, repeat: { freq: 'weekly', interval: 1, days: [1, 3, 5] } },
  { id: 'lab1', title: 'Physics lab', date: '2026-12-31', start: 900, dur: 120, days: 1, tag: 'class', self: false, repeat: null },
];
const at = (title, date, start, end) => ({ title, date, start, end }), every = (title, days, start, end, more = {}) => ({ title, days, start, end, ...more });
export const TRIAL = [
  { say: 'swimming 6-7pm every monday, wednesday and friday, forever', want: [every(/swim/i, [1, 3, 5], '18:00', '19:00')] },
  { say: 'team meet at 8 pm tomorrow', want: [at(/meet/i, '2026-12-30', '20:00')] },
  { say: 'class test on 18th aug', want: [at(/test/i, '2027-08-18', null)] },
  { say: 'yoga from 4-5pm every tuesday this month', want: [every(/yoga/i, [2], '16:00', '17:00', { until: '2026-12-31' })] },
  { say: 'football every sunday 7am till end of feb', want: [every(/football/i, [0], '07:00', null, { until: '2027-02-28' })] },
  { say: 'extra class thursday 3pm', want: [at(/class/i, '2026-12-31', '15:00')] },

  { say: 'make badminton sessions monday 6pm tuesday 7pm and friday 5pm every week forever', want: [every(/badminton/i, [1], '18:00'), every(/badminton/i, [2], '19:00'), every(/badminton/i, [5], '17:00')] },
  { say: 'add running on mon, wed and sat at 6am every week forever', want: [every(/run/i, [1, 3, 6], '06:00')] },
  { say: 'dinner with friends saturday 8pm', want: [at(/dinner/i, '2027-01-02', '20:00')] },
  { say: 'study thermo 11am-1pm tomorrow', want: [at(/thermo/i, '2026-12-30', '11:00', '13:00')] },
  { say: 'laundry every other sunday at 10am', want: [every(/laundry/i, [0], '10:00', null, { interval: 2 })] },
  { say: 'guitar practice every weekday 9 to 9:30pm', want: [every(/guitar/i, [1, 2, 3, 4, 5], '21:00', '21:30')] },

  { say: 'tuition on tuesdays and thursdays 7 to 8 pm every week', want: [every(/tuition/i, [2, 4], '19:00', '20:00')] },
  { say: 'dentist on 5 jan at 4:30pm', want: [at(/dentist/i, '2027-01-05', '16:30')] },
  { say: 'read for 20 minutes every day at 10pm', want: [{ title: /read/i, daily: true, start: '22:00', end: '22:20' }] },
  { say: 'skip gym this friday', ai: true, want: [{ type: 'remove_event', id: 'gym1', on: '2027-01-01' }] },
  { say: "move thursday's physics lab to 4pm", ai: true, want: [{ type: 'change_event', id: 'lab1', start: '16:00' }] },
  { say: 'my gym should be at 7pm from now on, every time', ai: true, want: [{ type: 'change_event', id: 'gym1', start: '19:00', on: null }] },
];
export const PART = 6;

const list = (x) => JSON.stringify([...(x ?? [])].sort());
function fits(a, w) {
  if (w.type) return a.type === w.type && a.id === w.id && (w.on === undefined || (a.on ?? null) === w.on) && (!w.start || a.set?.start === toMin(w.start));
  if (w.daily && a.type === 'add_habit') return w.title.test(a.habit.name) && !a.habit.days.length && a.habit.time === toMin(w.start);
  if (a.type !== 'add_event') return false;
  const e = a.event, r = e.repeat;
  if (!w.title.test(e.title) || e.title.split(' ').length > 7 || e.start !== (w.start == null ? null : toMin(w.start)) || (w.end && e.dur !== toMin(w.end) - toMin(w.start))) return false;
  if (w.date) return !r && e.date === w.date;
  if (w.daily) return r?.freq === 'daily' && !r.until;
  return r?.freq === 'weekly' && list(r.days) === list(w.days) && (r.interval || 1) === (w.interval ?? 1) && (r.until ?? null) === (w.until ?? null);
}
/** Which sentences were understood? `actions` are checked ones, from all of `cases` together. */
export function grade(cases, actions) {
  const left = [...actions];
  return cases.map((c) => ({ say: c.say, ok: c.want.map((w) => { const i = left.findIndex((a) => fits(a, w)); return i >= 0 && Boolean(left.splice(i, 1)); }).every(Boolean) }));
}
