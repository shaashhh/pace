// What Pace tells you, and when. Pure: the server asks it every minute, Settings uses it to show
// the day ahead, and the tests run whole days through it. Nothing in here sends anything.
import { asleep, ringing } from './alarms.js';
import { addDays, clock, dayLabel, diffDays, dow, expand, length } from './time.js';

export const NOTIFY = { blocks: true, lead: 10, again: true, todos: true, deadlines: true, habits: true, morning: true, checkAt: 1080, alarms: false };

const DUE = /\b(?:deadline|due|submit|submission|assignment|report|viva|quiz|test|exam|interview|presentation|last (?:date|day)|fees?|registration)\b/i;
/** Exams, goals, to-dos with a date and other deadlines in the days ahead, nearest first. */
export function closing({ events = [], sessions = [], todos = [], goals = [], date, min, days = 60 }) {
  const out = [], n = (d) => diffDays(date, d), done = new Set(sessions.filter((s) => s.outcome === 'done').map((s) => `${s.eventId}|${s.date}`));
  for (const o of expand(events, date, addDays(date, days))) {
    const e = o.ev, exam = e.tag === 'exam';
    if ((e.repeat && !exam) || (o.date !== e.date && !e.repeat) || (!exam && !DUE.test(e.title)) || (o.date === date && o.start != null && o.start + o.dur <= min) || done.has(o.key)) continue;
    out.push({ title: e.title, date: o.date, n: n(o.date), start: o.start, event: e });
  }
  for (const x of todos) if (!x.done && x.due && x.due >= date && n(x.due) <= days && !x.repeat) out.push({ title: x.text, date: x.due, n: n(x.due), start: x.time ?? null, todo: x });
  for (const g of goals) if (!g.done && g.by && g.by >= date && n(g.by) <= days) out.push({ title: g.title, date: g.by, n: n(g.by), start: null, goal: g });
  const exam = (x) => Number(x.event?.tag === 'exam');
  return out.sort((a, b) => a.n - b.n || exam(b) - exam(a) || (a.start ?? -1) - (b.start ?? -1));
}

/** How many times lately they had this kind of block and never began it. */
export function dodged(events, sessions, e, date, min) {
  const began = new Set(sessions.map((s) => `${s.eventId}|${s.date}`));
  return expand(events.filter((x) => x.self && x.tag === e.tag && !x.let), addDays(date, -4), date).filter((o) => o.start != null && (o.date < date || o.start + o.dur <= min) && !began.has(o.key)).length;
}
/** Calm first. With 'mix' it gets blunter each time the same thing is dodged. */
export function push(style, n, e) {
  const level = style === 'blunt' ? Math.min(3, n + 1) : style === 'mix' ? Math.min(3, n) : 0, first = e.step || 'Open it. Just open it.';
  return [e.step || 'Five minutes. Then you can quit.', `You slid past the last one. Smaller this time: ${first}`, `That's ${Math.max(2, n)} dodged. You're not tired, you're avoiding it. Five minutes.`, `${Math.max(3, n)} times now. The phone isn't more interesting, it's just closer. ${first} Now.`][level];
}
const some = (l, n = 3) => l.slice(0, n).join(', ') + (l.length > n ? `, ${l.length - n} more` : '');
const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const inDays = (x, date) => (x.n === 0 ? 'today' : x.n === 1 ? 'tomorrow' : `in ${x.n} days, ${dayLabel(x.date, date)}`);

/**
 * What should reach the devices at this minute. `key` makes each one happen once; the same `tag`
 * replaces the one before it on the device, so a block never leaves a pile.
 * A few minutes of slack, because the clock that asks sometimes skips one.
 */
export function due(data) {
  const { events = [], sessions = [], habits = [], marks = [], days = [], alarms = [], logs = [], nights = [], todos = [], settings = {}, date, min, at } = data;
  const cfg = { ...NOTIFY, ...settings.notify }, out = ringing({ alarms, logs, settings, date, min }).filter((n) => !n.loud || cfg.alarms); // loud ones belong to a real alarm clock unless asked for
  if (settings.nudges === false) return out;
  // Asleep: only what cannot wait. After six hours a forgotten "I woke up" must not swallow the day.
  const night = asleep(nights, at), deep = Boolean(night) && at - night.bed < 6 * 3600000;
  const on = (late) => late >= 0 && late <= 3, started = new Set(sessions.map((s) => `${s.eventId}|${s.date}`)), tomorrow = addDays(date, 1), style = settings.push ?? 'calm';

  for (const o of expand(events, date, tomorrow)) {
    const e = o.ev, exam = e.tag === 'exam', base = { event: o.id, date: o.date, title: e.title, tag: `b|${o.key}`, loud: Boolean(e.loud) };
    if (started.has(o.key) || e.alert === -1) continue;
    if (o.date === tomorrow && !deep && on(min - 1200) && (o.start == null ? !(e.date < o.date && !e.repeat) : exam && cfg.deadlines))
      out.push({ ...base, key: `a|${o.key}`, tag: `a|${o.key}`, kind: 'heads-up', title: `Tomorrow: ${e.title}`, body: `${o.start == null ? '' : `${clock(o.start)}. `}${exam ? 'Pack your bag tonight. Then sleep.' : 'All day.'}` });
    if (o.start == null || (!cfg.blocks && !exam && e.alert == null) || (deep && e.self)) continue;
    const late = min - (o.start + diffDays(date, o.date) * 1440), lead = e.alert ?? (exam ? 120 : cfg.lead);
    if (lead > 0 && on(late + lead)) out.push({ ...base, key: `f|${o.key}|${o.start}`, kind: 'heads-up', ttl: lead * 60, body: `${clock(o.start)}, in ${length(lead)}.${exam && lead === 120 ? ' Pack your things, eat something.' : e.self && e.step ? ` First: ${e.step}` : ''}` });
    if (exam && lead > 30 && on(late + 30)) out.push({ ...base, key: `f2|${o.key}|${o.start}`, kind: 'heads-up', ttl: 1800, body: `${clock(o.start)}, in 30 min. You know more than you think.` });
    if (e.self && on(late)) out.push({ ...base, key: `s|${o.key}|${o.start}`, kind: 'start', ttl: 1200, body: push(style, dodged(events, sessions, e, date, min), e) });
    if (!e.self && lead === 0 && on(late)) out.push({ ...base, key: `f|${o.key}|${o.start}`, kind: 'heads-up', ttl: 600, body: 'Now.' });
    if (e.self && cfg.again && o.dur >= 20 && on(late - 10)) out.push({ ...base, key: `g|${o.key}|${o.start}`, kind: 'start', ttl: 900, body: style === 'calm' ? 'Ten minutes in. Starting now still counts.' : 'Ten minutes gone. Put this down and start, badly if you like.' });
  }
  for (const s of sessions) if (!s.ended && !s.kept && on((at - s.started) / 60000 - 5)) out.push({ key: `five|${s.id}`, kind: 'five', event: s.eventId ?? null, date: s.date, ttl: 300, title: "That's five.", body: `${s.title}. You can stop now. Or not.` });
  if (deep) return out;

  if (cfg.habits) for (const h of habits) {
    if (h.gone || h.time == null || h.paused || !on(min - h.time) || (h.days?.length && !h.days.includes(dow(date)))) continue;
    if (marks.some((m) => m.habit === h.id && m.date === date && m.n >= (h.target || 1))) continue;
    out.push({ key: `h|${h.id}|${date}`, kind: 'habit', habit: h.id, date, title: h.name, body: h.step || 'The small version counts.' });
  }

  const owed = todos.filter((x) => !x.done && x.due === date), loose = owed.filter((x) => x.time == null), names = loose.map((x) => x.text);
  if (cfg.todos) for (const x of owed) if (x.time != null) {
    const base = { kind: 'todo', todo: x.id, date, title: x.text, tag: `t|${x.id}` };
    if (x.time >= 60 && on(min - x.time + 60)) out.push({ ...base, key: `t1|${x.id}|${date}|${x.time}`, body: `By ${clock(x.time)}. An hour left.` });
    if (on(min - x.time)) out.push({ ...base, key: `t|${x.id}|${date}|${x.time}`, body: 'Now.' });
  }

  const near = cfg.deadlines ? closing({ ...data, days: 60 }).filter((x) => x.n > 0) : [];
  if (on(min - (cfg.morningAt ?? settings.dayStart ?? 540))) {
    const blocks = expand(events, date, date).filter((o) => o.start != null && o.start + o.dur > min && !started.has(o.key)), close = near.filter((x) => x.n <= (x.event?.tag === 'exam' ? 7 : 2));
    if (cfg.morning && (blocks.length || loose.length || close.length)) out.push({ key: `m|${date}`, kind: 'morning', date, ttl: 14400,
      title: [blocks.length && many(blocks.length, 'block'), loose.length && many(loose.length, 'to-do')].filter(Boolean).join(', ').replace(/^/, 'Today: ').replace(/^Today: $/, 'Nothing planned today'),
      body: [...blocks.slice(0, 4).map((o) => `${clock(o.start)}  ${o.ev.title}`), blocks.length > 4 && `and ${blocks.length - 4} more`, loose.length && `To do: ${some(names)}`, ...close.slice(0, 2).map((x) => `${x.title}: ${inDays(x, date)}`)].filter(Boolean).join('\n') });
    else if (!cfg.morning && cfg.todos && loose.length) out.push({ key: `td|${date}`, kind: 'todo', ...(loose.length === 1 ? { todo: loose[0].id } : {}), date, ttl: 14400, title: loose.length === 1 ? `Due today: ${names[0]}` : `${loose.length} due today`, body: loose.length === 1 ? 'Start small.' : some(names, 4) });
  }
  // Late afternoon, while there is still time to do something about it.
  if (on(min - cfg.checkAt)) {
    const l = near.filter((x) => x.n === 3 || x.n === 7 || (x.n === 1 && x.event?.tag !== 'exam')).map((x) => `${x.title}: ${inDays(x, date)}`), open = cfg.todos ? names : [];
    if (l.length) out.push({ key: `c|${date}`, kind: 'check', date, ttl: 10800, title: l[0], body: [...l.slice(1, 4), open.length && `Still open today: ${some(open)}`].filter(Boolean).join('\n') || 'One small piece of it today.' });
    else if (open.length) out.push({ key: `c|${date}`, kind: 'todo', ...(open.length === 1 ? { todo: loose[0].id } : {}), date, ttl: 10800, title: open.length === 1 ? `Still open: ${open[0]}` : `${open.length} still open today`, body: open.length === 1 ? 'Do it, or move it to tomorrow.' : some(open, 4) });
  }

  const ask = settings.eveningAt ?? 1320, about = ask < 240 ? addDays(date, -1) : date; // asked after midnight, it is about the day that just ended
  if (settings.evening !== false && on(min - ask) && !days.some((d) => d.id === `d-${about}` && d.mood))
    out.push({ key: `d|${about}`, kind: 'day', date: about, ttl: 7200, title: about === date ? 'How was today?' : 'How was yesterday?', body: 'One tap. Honest is fine.' });
  return out;
}

/** Everything still to come today, as [minute, nudge]. at: now in milliseconds. */
export function rest(data) {
  const seen = new Set(), out = [];
  for (let m = data.min; m < 1440; m++) for (const n of due({ ...data, min: m, at: data.at + (m - data.min) * 60000 })) if (!seen.has(n.key)) { seen.add(n.key); if (m > data.min) out.push([m, n]); }
  return out;
}
