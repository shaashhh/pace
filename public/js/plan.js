// The thinking parts: what is on now, how long things really take, exam run-ups.
import { all, get, put, settings } from './store.js';
import { addDays, clock, DAY_NAMES, diffDays, dow, eventLine, expand, today, freeSlots, length, nowMin } from './time.js';
import { asleep, nextRing, slept, timeOn, wakeUp } from './alarms.js';
import { MOODS, TAGS } from './tags.js';

export const events = () => all('event');
export const running = () => all('session').filter((s) => !s.ended).sort((a, b) => b.started - a.started)[0] ?? null;
export const sessionFor = (o) => all('session').find((s) => s.eventId === o.id && s.date === o.date);

/** Minutes from now until an occurrence starts (negative once it has begun). */
export const until = (o) => diffDays(today(), o.date) * 1440 + o.start - nowMin();
export const isPast = (o) => (o.start == null ? o.date < today() : until(o) + o.dur <= 0);
/** What is left of today, late blocks from yesterday that are still going included; all-day ones first. */
export const ahead = (date = today()) => expand(events(), addDays(date, -1), date).filter((o) => (o.date === date || (o.start == null ? false : isNow(o))) && !isPast(o) && sessionFor(o)?.outcome !== 'done');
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
export function streak(h, from = today()) {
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
export function habitSpan(list, dates) {
  const from = new Map(list.map((h) => [h.id, since(h)])), end = today();
  return dates.map((date) => {
    const due = list.filter((h) => isOn(h, date) && date >= from.get(h.id)), done = due.filter((h) => isDone(h, date)).length;
    if (date === end && done < due.length) return { date, due: done, done, share: null }; // today isn't over, so nothing is missed yet
    return { date, due: due.length, done, share: due.length ? done / due.length : null };
  });
}
export const habitDays = (list, days) => habitSpan(list, Array.from({ length: days }, (_, i) => addDays(today(), i - days + 1)));

/* ---------- days ---------- */
export const dayId = (date) => `d-${date}`;
export const dayOf = (date) => get(dayId(date));
export function setDay(date, set) {
  const { id, ...old } = dayOf(date) ?? {};
  put('day', { mood: null, note: '', ...old, date, ...set }, dayId(date));
}

/* ---------- the daily log ---------- */
export const logOf = (date) => get(`l-${date}`) ?? {};
export function setLog(date, set) { const { id, ...old } = logOf(date); put('log', { ...old, date, ...set }, `l-${date}`); }
const STUDY = new Set(['study', 'exam', 'class']);
/** Minutes studied: what the timer saw plus what was typed in. */
export function studied(date) {
  return (logOf(date).study ?? 0) + all('session').reduce((n, s) => n + (s.ended && s.outcome !== 'lost' && STUDY.has(s.tag) && today(new Date(s.started)) === date ? s.actual || 0 : 0), 0);
}
export const moved = (date) => (logOf(date).moves ?? []).reduce((n, m) => n + m.mins, 0);

/* ---------- sleep: two buttons ---------- */
export const nights = () => all('night');
export const sleeping = () => asleep(nights(), Date.now());
export function goToBed() {
  const old = sleeping(); if (old) return old.id;
  const bed = get('bed'); if (bed) setLog(today(), { answered: [...new Set([...(logOf(today()).answered ?? []), 'bed'])] });
  return put('night', { bed: Date.now(), up: null, date: null });
}
export function getUp(alarm = null) {
  const wake = get('wake'), t = wake && timeOn(wake, today()); // up for good: the alarm need not ring. A midnight wake-up doesn't count.
  const { id: _, ...log } = logOf(today()), w = wakeUp({ nights: nights(), log, at: Date.now(), date: today(), min: nowMin(), alarm: alarm ?? (t != null && nowMin() >= t - 180 ? 'wake' : null) });
  if (w.night) { const { id, ...data } = w.night; put('night', data, id); }
  setLog(today(), w.log);
  return w.night ? slept(w.night) : null;
}
/** The night that ended on this date. */
export const nightOf = (date) => nights().filter((n) => n.up && n.date === date).sort((a, b) => (b.up - b.bed) - (a.up - a.bed))[0] ?? null;

/* ---------- goals ---------- */
export const goals = () => all('goal').sort((a, b) => Number(Boolean(a.done)) - Number(Boolean(b.done)) || (a.at ?? 0) - (b.at ?? 0));
/** A measured goal can follow the daily log: the average of the last seven days that have a number. */
export function measureNow(m) {
  if (!m.from) return m.now;
  const t = today(), v = Array.from({ length: 14 }, (_, i) => addDays(t, -i)).map((d) => (m.from === 'study' ? studied(d) / 60 || null : logOf(d)[m.from])).filter((x) => x != null).slice(0, 7);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : m.now;
}
export function progress(g) {
  if (g.done) return 1;
  if (g.measure) return Math.max(0, Math.min(1, (measureNow(g.measure) - g.measure.start) / (g.measure.target - g.measure.start)));
  return g.steps?.length ? g.steps.filter((s) => s.done).length / g.steps.length : 0;
}
export const nextStep = (g) => g.steps?.find((s) => !s.done) ?? null;
/** Days since anything on this goal moved. */
export function still(g) {
  const h = (g.habits ?? []), marks = h.length ? all('mark').filter((m) => h.includes(m.habit) && m.n > 0).map((m) => m.date) : [];
  const last = [today(new Date(g.moved ?? g.at ?? Date.now())), ...marks].sort().at(-1);
  return Math.max(0, diffDays(last, today()));
}

/* ---------- the climb: only ever goes up ---------- */
export const PEAKS = [[1478, 'Nandi Hills'], [1925, 'Mullayanagiri'], [2695, 'Anamudi'], [3810, 'Kedarkantha'], [5895, 'Kilimanjaro'], [8849, 'Everest']];
export function climbed() {
  const m = all('mark').filter((x) => x.n > 0).length * 10 + all('session').reduce((n, s) => n + (s.ended && s.outcome !== 'lost' ? 10 + (s.actual || 0) : 0), 0) + all('goal').reduce((n, g) => n + (g.steps ?? []).filter((s) => s.done).length * 25, 0) + (all('joy').length + all('learn').length) * 10;
  const next = PEAKS.find(([h]) => h > m) ?? PEAKS.at(-1), past = PEAKS.filter(([h]) => h <= m).at(-1);
  return { m, next, past };
}
export const three = () => all('dump').filter((x) => x.today === today()).sort((a, b) => a.at - b.at);
/** Meant for a day this week that has passed, and still open. */
export const leftOver = () => all('dump').filter((x) => !x.done && x.today && x.today < today() && diffDays(x.today, today()) <= 7).sort((a, b) => b.at - a.at);
/** What today asks for: habits due, the three, and blocks they must start themselves. */
export function dayCount() {
  const t = today(), h = habits().filter((x) => isOn(x, t)), b = expand(events(), t, t).filter((o) => o.ev.self && o.start != null), l = all('dump').filter((x) => x.today === t || x.due === t || (x.due && x.due < t && !x.done));
  const done = h.filter((x) => isDone(x, t)).length + b.filter((o) => sessionFor(o)?.ended).length + l.filter((x) => x.done).length;
  return { done, all: h.length + b.length + l.length };
}

/* ---------- what you learned, coming back just before you forget it ---------- */
const GAPS = [1, 3, 7, 16, 35];
export const recall = () => all('learn').filter((x) => x.next && x.next <= today()).sort((a, b) => (a.next < b.next ? -1 : 1))[0] ?? null;
export const learnedNext = (level) => addDays(today(), GAPS[Math.min(level, GAPS.length - 1)]);
export const addLearned = (text, title = '') => put('learn', { text, title, date: today(), level: 0, next: learnedNext(0), at: Date.now() });

/* ---------- what is close enough to matter ---------- */
const DUE = /\b(?:deadline|due|submit|submission|assignment|report|viva|quiz|test|exam|interview|presentation|last (?:date|day)|fees?|registration)\b/i;
/** Exams, goals and other deadlines in the days ahead, nearest first. */
export function soon(days = 60) {
  const t = today(), m = nowMin(), out = [];
  for (const o of expand(events(), t, addDays(t, days))) {
    const e = o.ev, n = diffDays(t, o.date), exam = e.tag === 'exam';
    if ((e.repeat && !exam) || (o.date !== e.date && !e.repeat) || (!exam && !DUE.test(e.title)) || (n === 0 && o.start != null && o.start + o.dur <= m)) continue;
    if (sessionFor(o)?.outcome !== 'done') out.push({ title: e.title, date: o.date, n, start: o.start, event: e });
  }
  for (const x of all('dump')) if (!x.done && x.due && x.due >= t && diffDays(t, x.due) <= days && !x.repeat) out.push({ title: x.text, date: x.due, n: diffDays(t, x.due), start: x.time ?? null, todo: x });
  for (const g of goals()) if (!g.done && g.by && g.by >= t && diffDays(t, g.by) <= days) out.push({ title: g.title, date: g.by, n: diffDays(t, g.by), start: null, goal: g });
  return out.sort((a, b) => a.n - b.n || (a.start ?? -1) - (b.start ?? -1));
}

/* ---------- something to say ---------- */
export function voice() {
  const t = today(), m = nowMin(), list = habits().filter((h) => isOn(h, today()));
  const exam = events().filter((e) => e.tag === 'exam' && (e.date > t || (e.date === t && (e.start ?? 0) > m))).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  const left = exam ? diffDays(t, exam.date) : null, name = exam?.title.split(/,| and /)[0];
  const dodged = slipped().filter((o) => o.ev.tag === 'study').length, style = settings().push;
  const pick = (a) => a[(dow(t) + Math.floor(m / 180)) % a.length];
  if (running()) return pick(["Walking.", 'One foot. Then the other.', "You're doing it. Don't look up."]);
  if (style !== 'calm' && style && dodged >= 2) return pick([`${dodged} study blocks dodged. You know which one. Five minutes.`, "You're not lazy. You're avoiding it. There is a difference, and it starts with opening the file."]);
  if (m < 240) return pick(["It's late. Nothing good is on there.", 'Tomorrow starts when you put the phone down.', 'Sleep is also progress.']);
  if (left === 0) return `${name}. Today. You know more than you think.`;
  if (left === 1) return `${name} tomorrow. Short pass, then sleep.`;
  if (list.length && list.every((h) => isDone(h, today()))) return pick(['Everything ticked. Stop there.', 'All done. Suspicious, but good.']);
  if (left != null && left <= 14) return pick([`${left} days to ${name}.`, `${name} in ${left} days. Forty minutes today is plenty.`, `${left} days. Panic is not due yet.`]);
  if (m < 720) return pick(['Start small. Smaller than that.', 'The day is empty enough to shape.', 'One block before the phone.']);
  if (m < 1080) return pick(['There is still a lot of day.', 'Five minutes. Then you can quit.', 'Whatever happened this morning is over.']);
  return pick(['One more small thing, or none.', 'Good enough is a real place.', 'Put tomorrow down so you can stop holding it.']);
}

/** What the assistant is told about the plan. */
export function context() {
  const t = today(), s = settings(), end = addDays(t, 200), old = addDays(t, -2);
  const note = (e) => { if (!e.self || e.repeat || e.start == null) return ''; const o = { id: e.id, date: e.date, start: e.start, dur: e.dur, ev: e }; return sessionFor(o) ? ' | started' : isPast(o) ? ' | never started' : ''; };
  const list = events().filter((e) => (e.repeat ? !e.repeat.until || e.repeat.until >= t : addDays(e.date, (e.days || 1) - 1) >= old && e.date <= end)).sort((a, b) => Number(Boolean(b.repeat)) - Number(Boolean(a.repeat)) || (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.start ?? -1) - (b.start ?? -1)));
  const run = running(), nodes = all('node'), links = all('link');
  const week = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6));
  const t0 = goals().filter((g) => !g.done), seven = Array.from({ length: 7 }, (_, i) => addDays(t, -i));
  return {
    about: s.about, push: s.push,
    goals: t0.map((g) => `${g.id} | ${g.title}${g.why ? ` (${g.why})` : ''} | ${g.by ?? 'no date'} | ${g.measure ? `${measureNow(g.measure)} of ${g.measure.target} ${g.measure.unit}, from ${g.measure.start}` : `${(g.steps ?? []).filter((x) => x.done).length}/${g.steps?.length ?? 0} steps`}, still for ${still(g)} days | ${nextStep(g)?.t ?? 'none'}`).join('\n'),
    logs: seven.map((d) => { const l = logOf(d), b = [l.sleep != null && `sleep ${l.sleep}h`, l.screen != null && `screen ${l.screen}h`, l.water != null && `water ${l.water}`, studied(d) && `studied ${studied(d)} min`, moved(d) && `moved ${moved(d)} min`].filter(Boolean); return b.length ? `${d}: ${b.join(', ')}` : ''; }).filter(Boolean).join('; '),
    alarms: all('alarm').map((a) => `${a.id} | ${a.title} | ${clock(a.time)} | ${a.date ?? (a.days?.length ? a.days.map((d) => DAY_NAMES[d].slice(0, 3)).join(' ') : 'every day')}${a.loud ? ', loud' : ''}${a.on === false ? ', off' : ((r) => (r?.skipped ? `, skipped on ${r.date}` : r ? `, next ${r.date} ${clock(r.time)}` : ''))(nextRing(a, t, nowMin()))}`).join('\n'),
    habits: habits().map((h) => `${h.id} | ${h.name} | ${h.days?.length ? h.days.map((d) => DAY_NAMES[d].slice(0, 3)).join(' ') : 'every day'}${h.target > 1 ? `, ${h.target} ${h.unit || 'times'}` : ''} | streak ${streak(h).n}, last 7 days ${week.filter((d) => isDone(h, d)).length} done, today ${count(h, t)}/${h.target || 1}`).join('\n'),
    moods: Array.from({ length: 21 }, (_, i) => dayOf(addDays(t, -i))).filter((d) => d?.mood).map((d) => `${d.date} ${MOODS[d.mood].name}${d.note ? ` (${d.note})` : ''}`).join('; '),
    priorities: nodes.map((n) => `${n.id} | ${n.title}${n.done ? ' (done)' : ''} | ${n.weight} | ${links.filter((l) => l.a === n.id || l.b === n.id).map((l) => (l.a === n.id ? l.b : l.a)).join(' ')}`).join('\n'),
    notes: all('note').map((n) => `${n.id} | ${n.title} | ${[n.body, ...(n.items ?? []).map((i) => `${i.done ? '[x]' : '[ ]'} ${i.t}`)].join(' ').slice(0, 160).replace(/\n/g, ' ')}`).join('\n'),
    subjects: all('subject').map((s) => `${s.name} (${s.tag})`).join(', '),
    today: t, time: `${String(Math.floor(nowMin() / 60)).padStart(2, '0')}:${String(nowMin() % 60).padStart(2, '0')}`,
    hours: `${clock(s.dayStart)} to ${clock(s.dayEnd)}`,
    truth: Object.entries(truth()).map(([k, f]) => `${TAGS[k]?.name ?? k} takes ${f.toFixed(1)}x their guess`).join('; '),
    running: run ? `${run.title}, ${length((Date.now() - run.started) / 60000)} in` : '',
    calendar: list.slice(0, 160).map((e) => eventLine(e) + note(e)).join('\n'),
    dumpList: all('dump').filter((x) => !x.done).map((x) => `${x.id} | ${x.text}${x.minutes ? ` (${x.minutes} min)` : ''}${x.due ? ` | due ${x.due}` : ''}${x.star ? ' | matters' : ''}${x.today === t ? ' | today' : ''}`).join('\n'),
  };
}
