// The thinking parts: what is on now, how long things really take, exam run-ups.
import { all, settings } from './store.js';
import { addDays, clock, diffDays, expand, freeSlots, length, nowMin, today } from './time.js';
import { TAGS } from './tags.js';

export const events = () => all('event');
export const running = () => all('session').filter((s) => !s.ended).sort((a, b) => b.started - a.started)[0] ?? null;
export const sessionFor = (o) => all('session').find((s) => s.eventId === o.id && s.date === o.date);

/** Minutes from now until an occurrence starts (negative once it has begun). */
export const until = (o) => diffDays(today(), o.date) * 1440 + o.start - nowMin();
export const isPast = (o) => (o.start == null ? o.date < today() : until(o) + o.dur <= 0);
export const isNow = (o) => o.start != null && until(o) <= 0 && until(o) + o.dur > 0;

export function nowAndNext() {
  const t = today(), list = expand(events(), addDays(t, -1), addDays(t, 14)).filter((o) => o.start != null);
  const over = (o) => { const s = sessionFor(o); return s && s.ended && s.outcome === 'done'; };
  const live = list.filter((o) => isNow(o) && !over(o));
  return { now: live.sort((a, b) => b.start - a.start || a.dur - b.dur).sort((a, b) => (a.date < b.date ? 1 : -1))[0] ?? null, next: list.find((o) => until(o) > 0) ?? null };
}

/** Blocks they had to start, didn't, and that are over. Only the last two days: older ones are let go. */
export function slipped() {
  const t = today();
  return expand(events(), addDays(t, -2), t).filter((o) => o.ev.self && !o.ev.let && isPast(o) && !sessionFor(o) && !(o.ev.repeat));
}

/** How much longer things take than guessed: { study: 1.6 }. Needs three finished goes. */
export function truth() {
  const by = {};
  for (const s of all('session')) if (s.outcome === 'done' && s.guess >= 5 && s.actual >= 1) (by[s.tag] ??= []).push(s.actual / s.guess);
  const out = {};
  for (const [tag, r] of Object.entries(by)) {
    if (r.length < 3) continue;
    const s = r.slice(-20).sort((a, b) => a - b), mid = s.length >> 1;
    out[tag] = Math.min(3, Math.max(0.5, s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2));
  }
  return out;
}
export function honest(tag, dur) {
  const f = truth()[tag];
  if (!f || f < 1.15) return null;
  return { factor: f, dur: Math.ceil((dur * f) / 5) * 5 };
}

export function slots(dur, count = 3, extra = []) {
  const s = settings();
  return freeSlots([...events(), ...extra], { date: today(), from: nowMin() + 5, dur, dayStart: s.dayStart, dayEnd: s.dayEnd, count, perDay: 2 });
}

export const firstStep = (o) => o.step || {
  study: 'Open the file. Just open it.', exam: 'Blank page. Write down everything you remember.',
  project: 'Open the thing you were working on.', life: 'Stand up.', body: 'Put your shoes on.',
}[o.tag] || 'Do the first ten seconds of it.';

/** Turns one exam into short self-tests that get closer together near the day. */
export function runUp(o) {
  const t = today(), left = diffDays(t, o.date), s = settings();
  const subject = o.ev.title.replace(/^[A-Z]{2,}\d+\w*\s*[-–:]\s*/, '').replace(/\b(exam|test)\b/ig, '').trim() || o.ev.title;
  const steps = [
    ['Map', 40, `List every unit of ${subject}. Mark each one: know it, shaky, no idea.`],
    ['Self-test', 40, 'Blank page. One "no idea" unit. Write what you can, then check.'],
    ['Past questions', 45, 'Open one old paper. Do question one, badly.'],
    ['Self-test', 40, 'Blank page. The shakiest unit. No notes for ten minutes.'],
    ['Past questions', 50, 'Pick the question you least want to do.'],
    ['Weak spots', 40, 'Redo only what you got wrong.'],
    ['Last pass', 30, 'Formulas and diagrams from memory. Then pack your bag.'],
  ];
  const before = [12, 9, 7, 5, 3, 2, 1].filter((n) => n <= left);
  const picked = before.length >= steps.length ? steps : [steps[0], ...steps.slice(steps.length - before.length + 1)].slice(0, before.length);
  const made = [], mine = events();
  before.forEach((n, i) => {
    const [name, dur, step] = picked[i];
    // Slide a day either way if this one is already full of study or has an exam on it.
    for (const d of [n, n + 1, n - 1, n + 2, n - 2].filter((x) => x >= 1 && x <= left).map((x) => addDays(o.date, -x))) {
      const day = expand([...mine, ...made], d, d);
      const load = day.filter((x) => x.ev.self).length;
      const exam = day.filter((x) => x.ev.tag === 'exam' && x.start != null);
      if (load >= 4 || made.some((m) => m.date === d)) continue;
      const from = Math.max(d === t ? nowMin() + 10 : 0, exam.length ? Math.max(...exam.map((x) => x.start + x.dur)) + 90 : 0);
      const [slot] = freeSlots([...mine, ...made], { date: d, from, dur, dayStart: s.dayStart, dayEnd: s.dayEnd, count: 1, horizon: 0, gap: 20 });
      if (!slot) continue;
      made.push({ id: `x${i}`, title: `${name}: ${subject}`, date: slot.date, start: slot.start, dur, days: 1, tag: 'study', self: true, step, notes: '', repeat: null });
      break;
    }
  });
  return made.sort((a, b) => (a.date < b.date ? -1 : 1)).map(({ id, ...event }) => ({ type: 'add_event', event }));
}

/** What the assistant is told about the plan. */
export function context() {
  const t = today(), s = settings(), end = addDays(t, 28);
  const line = (o) => {
    const e = o.ev, when = o.start == null ? `${o.date} all day` : `${o.date} ${clock(o.start)}-${clock(o.start + o.dur)}`;
    return `${o.id} | ${when} | ${e.title} | ${e.tag}${e.repeat ? ' | repeats' : ''}${e.self ? (sessionFor(o) ? ' | started' : isPast(o) ? ' | never started' : '') : ''}`;
  };
  const list = expand(events(), addDays(t, -2), end);
  const far = events().filter((e) => !e.repeat && e.date > end && e.date <= addDays(t, 200)).map((ev) => ({ id: ev.id, date: ev.date, start: ev.start, dur: ev.dur, ev }));
  const run = running();
  return {
    today: t, time: `${String(Math.floor(nowMin() / 60)).padStart(2, '0')}:${String(nowMin() % 60).padStart(2, '0')}`,
    hours: `${clock(s.dayStart)} to ${clock(s.dayEnd)}`,
    truth: Object.entries(truth()).map(([k, f]) => `${TAGS[k]?.name ?? k} takes ${f.toFixed(1)}x their guess`).join('; '),
    running: run ? `${run.title}, ${length((Date.now() - run.started) / 60000)} in` : '',
    calendar: [...list, ...far].map(line).join('\n'),
    dumpList: all('dump').filter((x) => !x.done).map((x) => `${x.id} | ${x.text}${x.minutes ? ` (${x.minutes} min)` : ''}`).join('\n'),
  };
}
