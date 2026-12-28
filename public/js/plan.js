// The thinking parts: what is on now, how long things really take, exam run-ups.
import { all, get, put, settings } from './store.js';
import { addDays, clock, DAY_NAMES, diffDays, dow, expand, feltDay, freeSlots, length, nowMin, today } from './time.js';
import { MOODS, TAGS } from './tags.js';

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

/* ---------- habits ---------- */
export const habits = () => all('habit').filter((h) => !h.gone).sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
export const markId = (habit, date) => `m-${habit}-${date}`;
export const count = (h, date) => get(markId(h.id, date))?.n ?? 0;
export const isDone = (h, date) => count(h, date) >= (h.target || 1);
export const isOn = (h, date) => !h.days?.length || h.days.includes(dow(date));
export function setMark(h, date, n) { put('mark', { habit: h.id, date, n: Math.max(0, n) }, markId(h.id, date)); }

/** Days in a row. One miss is a slip and the streak lives; two in a row end it. */
export function streak(h, from = feltDay()) {
  let n = 0, slips = 0, missed = 0, d = from;
  if (!isDone(h, d)) d = addDays(d, -1); // today isn't over
  for (let i = 0; i < 800; i++, d = addDays(d, -1)) {
    if (!isOn(h, d)) continue;
    if (isDone(h, d)) { n++; slips += missed; missed = 0; } else if (++missed > 1) break;
  }
  return { n, slips };
}
/** First day a habit counts from. */
export function since(h) {
  const made = today(new Date(h.at ?? Date.now()));
  return all('mark').reduce((d, m) => (m.habit === h.id && m.n > 0 && m.date < d ? m.date : d), made);
}
/** Share of what was due that got done, day by day. null when nothing was due. */
export function habitDays(list, days) {
  const from = new Map(list.map((h) => [h.id, since(h)])), end = feltDay();
  return Array.from({ length: days }, (_, i) => addDays(end, i - days + 1)).map((date) => {
    const due = list.filter((h) => isOn(h, date) && date >= from.get(h.id)), done = due.filter((h) => isDone(h, date)).length;
    if (date === end && done < due.length) return { date, due: done, done, share: null }; // today isn't over, so nothing is missed yet
    return { date, due: due.length, done, share: due.length ? done / due.length : null };
  });
}

/* ---------- days ---------- */
export const dayId = (date) => `d-${date}`;
export const dayOf = (date) => get(dayId(date));
export function setDay(date, set) {
  const { id, ...old } = dayOf(date) ?? {};
  put('day', { mood: null, note: '', ...old, date, ...set }, dayId(date));
}

/* ---------- something to say ---------- */
export function voice() {
  const t = today(), m = nowMin(), list = habits().filter((h) => isOn(h, feltDay()));
  const exam = events().filter((e) => e.tag === 'exam' && (e.date > t || (e.date === t && (e.start ?? 0) > m))).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  const left = exam ? diffDays(t, exam.date) : null, name = exam?.title.split(/,| and /)[0];
  const pick = (a) => a[(dow(t) + Math.floor(m / 180)) % a.length];
  if (running()) return pick(["Walking.", 'One foot. Then the other.', "You're doing it. Don't look up."]);
  if (m < 300) return pick(["It's late. Nothing good is on there.", 'Tomorrow starts when you put the phone down.', 'Sleep is also progress.']);
  if (left === 0) return `${name}. Today. You know more than you think.`;
  if (left === 1) return `${name} tomorrow. Short pass, then sleep.`;
  if (list.length && list.every((h) => isDone(h, feltDay()))) return pick(['Everything ticked. Stop there.', 'All done. Suspicious, but good.']);
  if (left != null && left <= 14) return pick([`${left} days to ${name}.`, `${name} in ${left} days. Forty minutes today is plenty.`, `${left} days. Panic is not due yet.`]);
  if (m < 720) return pick(['Start small. Smaller than that.', 'The day is empty enough to shape.', 'One block before the phone.']);
  if (m < 1080) return pick(['There is still a lot of day.', 'Five minutes. Then you can quit.', 'Whatever happened this morning is over.']);
  return pick(['One more small thing, or none.', 'Good enough is a real place.', 'Put tomorrow down so you can stop holding it.']);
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
  const run = running(), felt = feltDay(), nodes = all('node'), links = all('link');
  const week = Array.from({ length: 7 }, (_, i) => addDays(felt, i - 6));
  return {
    felt,
    habits: habits().map((h) => `${h.id} | ${h.name} | ${h.days?.length ? h.days.map((d) => DAY_NAMES[d].slice(0, 3)).join(' ') : 'every day'}${h.target > 1 ? `, ${h.target} ${h.unit || 'times'}` : ''} | streak ${streak(h).n}, last 7 days ${week.filter((d) => isDone(h, d)).length} done, today ${count(h, felt)}/${h.target || 1}`).join('\n'),
    moods: Array.from({ length: 21 }, (_, i) => dayOf(addDays(felt, -i))).filter((d) => d?.mood).map((d) => `${d.date} ${MOODS[d.mood].name}${d.note ? ` (${d.note})` : ''}`).join('; '),
    priorities: nodes.map((n) => `${n.id} | ${n.title}${n.done ? ' (done)' : ''} | ${n.weight} | ${links.filter((l) => l.a === n.id || l.b === n.id).map((l) => (l.a === n.id ? l.b : l.a)).join(' ')}`).join('\n'),
    notes: all('note').map((n) => `${n.id} | ${n.title} | ${[n.body, ...(n.items ?? []).map((i) => `${i.done ? '[x]' : '[ ]'} ${i.t}`)].join(' ').slice(0, 160).replace(/\n/g, ' ')}`).join('\n'),
    today: t, time: `${String(Math.floor(nowMin() / 60)).padStart(2, '0')}:${String(nowMin() % 60).padStart(2, '0')}`,
    hours: `${clock(s.dayStart)} to ${clock(s.dayEnd)}`,
    truth: Object.entries(truth()).map(([k, f]) => `${TAGS[k]?.name ?? k} takes ${f.toFixed(1)}x their guess`).join('; '),
    running: run ? `${run.title}, ${length((Date.now() - run.started) / 60000)} in` : '',
    calendar: [...list, ...far].map(line).join('\n'),
    dumpList: all('dump').filter((x) => !x.done).map((x) => `${x.id} | ${x.text}${x.minutes ? ` (${x.minutes} min)` : ''}`).join('\n'),
  };
}
