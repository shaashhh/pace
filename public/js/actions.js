// Whatever writes to the calendar from text (an AI model or the built-in reader)
// produces "actions". Everything is checked here before the owner ever sees it.
import { isDate, toMin, WEEKDAYS, dow, addDays } from './time.js';
import { asColor, TAGS, SELF_START, MOODS, guessTag } from './tags.js';

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const minutes = (v) => { const n = Math.round(Number(v)); return n >= 1 && n <= 1440 ? n : null; };

const whole = (v, lo, hi, or) => { const n = Math.round(Number(v)); return v != null && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : or; };
const need = (v, why) => { if (!v) throw why; return v; };
const has = (set, id, what) => { if (!set?.has(id)) throw `tried to change a ${what} that does not exist`; };
const filled = (set) => { if (!Object.keys(set).length) throw 'a change had nothing in it'; return set; };
const lines = (v) => (Array.isArray(v) ? v : []).map((x) => ({ t: str(typeof x === 'string' ? x : x?.t ?? x?.text, 300), done: Boolean(x?.done) })).filter((x) => x.t).slice(0, 100);
const steps = (v) => (Array.isArray(v) ? v : []).map((x) => ({ t: str(typeof x === 'string' ? x : x?.t ?? x?.text, 200), by: isDate(x?.by) ? x.by : null, done: false })).filter((x) => x.t).slice(0, 30);
const emoji = (v) => (typeof v === 'string' && /\p{Extended_Pictographic}/u.test(v) ? [...v.trim()].slice(0, 3).join('') : '');
/** Something with a number: from 7 hours to 3. `from` names a daily log it follows by itself. */
export function measure(m) {
  if (!m || ![m.start, m.target].every((x) => x != null && Number.isFinite(+x)) || +m.start === +m.target) return null;
  return { start: +m.start, target: +m.target, now: m.now != null && Number.isFinite(+m.now) ? +m.now : +m.start, unit: str(m.unit, 20), ...(['screen', 'sleep', 'water', 'study'].includes(m.from) ? { from: m.from } : {}) };
}
/** Minutes of warning. null: the usual. -1: none. */
const alert = (v) => (v == null ? null : whole(v, -1, 1440, null));
const weekdays = (v) => [...new Set((Array.isArray(v) ? v : []).map((d) => (typeof d === 'number' ? d : WEEKDAYS.indexOf(String(d).slice(0, 3).toLowerCase()))).filter((d) => d >= 0 && d <= 6))].sort();
const habit = (a) => { const d = weekdays(a.days); return { days: d.length === 7 ? [] : d, time: a.time ? toMin(a.time) : null, target: whole(a.target, 1, 999, 1), unit: str(a.unit, 20), step: str(a.first_step, 200) }; };

export function cleanRepeat(r) {
  if (!r || typeof r !== 'object') return null;
  const freq = String(r.freq ?? '').toLowerCase().replace(/^every ?/, '').replace(/^day$/, 'daily').replace(/^(week|month|year)$/, '$1ly');
  if (!['daily', 'weekly', 'monthly', 'yearly'].includes(freq)) return null;
  const out = { freq, interval: Math.min(99, Math.max(1, Math.round(Number(r.interval)) || 1)) };
  if (freq === 'weekly') {
    const raw = r.weekdays ?? r.days ?? r.byday ?? r.by_day ?? [];
    const days = (Array.isArray(raw) ? raw : String(raw).split(/[\s,]+/))
      .map((d) => (typeof d === 'number' ? d : WEEKDAYS.findIndex((w) => (String(d).length === 2 ? w.slice(0, 2) : w) === String(d).slice(0, 3).toLowerCase())))
      .filter((d) => d >= 0 && d <= 6);
    out.days = [...new Set(days)].sort();
  }
  if (isDate(r.until)) out.until = r.until;
  return out;
}

/** "18:00", and also the "6pm" and "18:00:00" that some models send. */
function clockTime(v) {
  const s = String(v ?? '').trim().toLowerCase(), m = /^(\d{1,2})(?::(\d{2}))?(?::00)?\s*([ap])\.?m\.?$/.exec(s);
  return m ? (+m[1] >= 1 && +m[1] <= 12 && +(m[2] ?? 0) < 60 ? (+m[1] % 12) * 60 + +(m[2] ?? 0) + (m[3] === 'p' ? 720 : 0) : null) : toMin(s.replace(/^(\d{1,2}:\d{2}):\d{2}$/, '$1'));
}
function times(a, base = {}) {
  const start = a.start == null || a.start === '' ? null : clockTime(a.start);
  if (a.start && start == null) return { error: `"${a.start}" is not a time` };
  if (start == null || start === 1440) return { start: null, dur: 0 };
  const end = a.end == null || a.end === '' ? null : clockTime(a.end);
  if (a.end && end == null) return { error: `"${a.end}" is not a time` };
  let dur = end == null ? base.dur || 60 : end - start;
  if (dur <= 0) dur += 1440; // it crosses midnight
  return { start, dur };
}

function one(a, ctx) {
  if (!a || typeof a !== 'object') throw 'not an action';
  switch (a.type) {
    case 'add_event': {
      const title = str(a.title, 200);
      if (!title) throw 'an event has no title';
      if (!isDate(a.date)) throw `"${title}" has no valid date`;
      const t = times(a);
      if (t.error) throw t.error;
      const tag = TAGS[a.tag] ? a.tag : guessTag(title);
      const repeat = cleanRepeat(a.repeat);
      let date = a.date;
      if (repeat?.freq === 'weekly') {
        if (!repeat.days.length) repeat.days = [dow(date)];
        while (!repeat.days.includes(dow(date))) date = addDays(date, 1);
      }
      if (repeat?.until && repeat.until < date) throw `"${title}" would end before it starts`;
      return {
        type: 'add_event',
        event: {
          title, date, ...t, tag, repeat,
          days: t.start == null ? Math.min(60, Math.max(1, Math.round(Number(a.days)) || 1)) : 1,
          self: typeof a.self_start === 'boolean' ? a.self_start : SELF_START.has(tag),
          step: str(a.first_step, 200), notes: str(a.notes, 2000), alert: alert(a.alert), ...(a.loud === true ? { loud: true } : {}), ...(asColor(a.color) ? { color: asColor(a.color) } : {}),
        },
      };
    }
    case 'change_event': {
      const ev = ctx.events.get(a.id);
      if (!ev) throw 'tried to change an event that does not exist';
      const s = a.set && typeof a.set === 'object' ? a.set : {};
      const set = {};
      if (str(s.title, 200)) set.title = str(s.title, 200);
      if (s.date != null) { if (!isDate(s.date)) throw 'a new date is not valid'; set.date = s.date; }
      if ('start' in s || 'end' in s) {
        const hhmm = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
        const start = 'start' in s ? s.start : ev.start == null ? null : hhmm(ev.start);
        const t = times({ start, end: s.end }, ev);
        if (t.error) throw t.error;
        Object.assign(set, t);
      }
      if (TAGS[s.tag]) set.tag = s.tag;
      if ('color' in s) set.color = asColor(s.color);
      if (typeof s.notes === 'string') set.notes = str(s.notes, 2000);
      if (typeof s.first_step === 'string') set.step = str(s.first_step, 200);
      if (typeof s.self_start === 'boolean') set.self = s.self_start;
      if (typeof s.loud === 'boolean') set.loud = s.loud;
      if ('alert' in s) set.alert = alert(s.alert);
      if ('repeat' in s) set.repeat = cleanRepeat(s.repeat);
      if (!Object.keys(set).length) throw 'a change had nothing in it';
      return { type: 'change_event', id: a.id, on: ev.repeat && isDate(a.on) ? a.on : null, set };
    }
    case 'set_subject': {
      const name = need(str(a.name, 40), 'a subject has no name');
      return { type: 'set_subject', name, tag: TAGS[a.tag] ? a.tag : guessTag(name) === 'other' ? 'study' : guessTag(name), color: need(asColor(a.color), `"${a.color}" is not a colour`) };
    }
    case 'remove_event': {
      const ev = ctx.events.get(a.id);
      if (!ev) throw 'tried to remove an event that does not exist';
      return { type: 'remove_event', id: a.id, on: ev.repeat && isDate(a.on) ? a.on : null };
    }
    case 'add_dump': {
      const text = str(a.text ?? a.title, 500);
      if (!text) throw 'a dump item was empty';
      return { type: 'add_dump', item: { text, minutes: minutes(a.minutes), step: str(a.first_step, 200), tag: TAGS[a.tag] ? a.tag : guessTag(text), ...(a.today === true ? { today: true } : {}), ...(isDate(a.due) ? { due: a.due, ...(a.time ? { time: clockTime(a.time) } : {}), ...(cleanRepeat(a.repeat) ? { repeat: cleanRepeat(a.repeat) } : {}) } : {}), ...(a.star === true ? { star: true } : {}), ...(steps(a.steps).length ? { steps: steps(a.steps).map(({ t, done }) => ({ t, done })) } : {}) } };
    }
    case 'change_dump': {
      if (!ctx.dump.has(a.id)) throw 'tried to change a dump item that does not exist';
      const s = a.set ?? {}, set = {};
      if (str(s.text, 500)) set.text = str(s.text, 500);
      if (minutes(s.minutes)) set.minutes = minutes(s.minutes);
      if (typeof s.first_step === 'string') set.step = str(s.first_step, 200);
      if (typeof s.done === 'boolean') set.done = s.done;
      if ('due' in s) { if (s.due != null && !isDate(s.due)) throw 'a due date is not valid'; set.due = s.due ?? null; }
      if ('time' in s) set.time = s.time ? clockTime(s.time) : null;
      for (const k of ['star', 'today']) if (typeof s[k] === 'boolean') set[k] = s[k];
      if (TAGS[s.tag]) set.tag = s.tag;
      if (!Object.keys(set).length) throw 'a change had nothing in it';
      return { type: 'change_dump', id: a.id, set };
    }
    case 'remove_dump':
      if (!ctx.dump.has(a.id)) throw 'tried to remove a dump item that does not exist';
      return { type: 'remove_dump', id: a.id };
    case 'start_now': {
      const title = str(a.title, 200);
      if (!title) throw 'nothing to start';
      return {
        type: 'start_now', title, minutes: minutes(a.minutes) ?? 25, step: str(a.first_step, 200),
        eventId: ctx.events.has(a.event_id) ? a.event_id : null, dumpId: ctx.dump.has(a.dump_id) ? a.dump_id : null,
      };
    }
  }
  switch (a.type) {
    case 'add_habit': return { type: 'add_habit', habit: { name: need(str(a.name ?? a.title, 80), 'a habit has no name'), ...habit(a), tag: TAGS[a.tag] ? a.tag : guessTag(a.name ?? '') } };
    case 'change_habit': {
      has(ctx.habits, a.id, 'habit');
      const s = a.set ?? {}, set = {}, h = habit(s);
      if (str(s.name, 80)) set.name = str(s.name, 80);
      for (const k of ['days', 'time', 'target', 'unit', 'step']) if ((k === 'step' ? 'first_step' : k) in s) set[k] = h[k];
      if (TAGS[s.tag]) set.tag = s.tag;
      return { type: 'change_habit', id: a.id, set: filled(set) };
    }
    case 'remove_habit': has(ctx.habits, a.id, 'habit'); return { type: 'remove_habit', id: a.id };
    case 'tick_habit': {
      has(ctx.habits, a.id, 'habit');
      if (!isDate(a.date)) throw 'a tick has no valid date';
      return { type: 'tick_habit', id: a.id, date: a.date, n: a.n === 0 || a.done === false ? 0 : whole(a.n, 1, 999, null) };
    }
    case 'set_day':
      if (!isDate(a.date)) throw 'a day has no valid date';
      if (a.mood != null && !MOODS[a.mood]) throw `"${str(String(a.mood), 20)}" is not a day colour`;
      if (a.mood == null && !str(a.note, 300)) throw 'a day had nothing in it';
      return { type: 'set_day', date: a.date, mood: a.mood ?? null, note: str(a.note, 300) };
    case 'add_node': {
      const ref = str(a.ref, 40);
      if (ref) ctx.refs.add(ref);
      return { type: 'add_node', ref, node: { title: need(str(a.title, 80), 'a priority has no name'), weight: whole(a.weight, 1, 5, 3), tag: TAGS[a.tag] ? a.tag : guessTag(a.title), note: str(a.note, 1000) } };
    }
    case 'change_node': {
      has(ctx.nodes, a.id, 'priority');
      const s = a.set ?? {}, set = {};
      if (str(s.title, 80)) set.title = str(s.title, 80);
      if (s.weight != null) set.weight = whole(s.weight, 1, 5, 3);
      if (TAGS[s.tag]) set.tag = s.tag;
      if (typeof s.note === 'string') set.note = str(s.note, 1000);
      if (typeof s.done === 'boolean') set.done = s.done;
      return { type: 'change_node', id: a.id, set: filled(set) };
    }
    case 'remove_node': has(ctx.nodes, a.id, 'priority'); return { type: 'remove_node', id: a.id };
    case 'link': case 'unlink':
      for (const x of [a.a, a.b]) if (!ctx.nodes?.has(x) && !ctx.refs.has(x)) throw 'tried to link a priority that does not exist';
      if (a.a === a.b) throw 'tried to link something to itself';
      return { type: a.type, a: a.a, b: a.b };
    case 'add_note': {
      const note = { title: str(a.title, 120), body: str(a.body, 8000), items: lines(a.items) };
      if (!note.title && !note.body && !note.items.length) throw 'a note was empty';
      return { type: 'add_note', note };
    }
    case 'change_note': {
      has(ctx.notes, a.id, 'note');
      const s = a.set ?? {}, set = {}, add = lines(s.add_items);
      if (str(s.title, 120)) set.title = str(s.title, 120);
      if (typeof s.body === 'string') set.body = str(s.body, 8000);
      if (!add.length) filled(set);
      return { type: 'change_note', id: a.id, set, add };
    }
    case 'add_goal': {
      const m = measure(a.measure);
      return { type: 'add_goal', goal: { title: need(str(a.title, 100), 'a goal has no name'), why: str(a.why, 300), by: isDate(a.by) ? a.by : null, emoji: emoji(a.emoji), tag: TAGS[a.tag] ? a.tag : guessTag(a.title), steps: steps(a.steps), habits: (Array.isArray(a.habits) ? a.habits : []).filter((x) => ctx.habits?.has(x)), ...(m ? { measure: m } : {}) } };
    }
    case 'change_goal': {
      has(ctx.goals, a.id, 'goal');
      const s = a.set ?? {}, set = {}, add = steps(s.add_steps);
      if (str(s.title, 100)) set.title = str(s.title, 100);
      if (typeof s.why === 'string') set.why = str(s.why, 300);
      if ('by' in s) set.by = isDate(s.by) ? s.by : null;
      if (typeof s.done === 'boolean') set.done = s.done;
      const now = s.now != null && Number.isFinite(+s.now) ? +s.now : null;
      if (!add.length && now == null) filled(set);
      return { type: 'change_goal', id: a.id, set, add, now };
    }
    case 'tick_step': has(ctx.goals, a.id, 'goal'); return { type: 'tick_step', id: a.id, step: need(str(a.step, 200), 'no step was named') };
    case 'remove_goal': has(ctx.goals, a.id, 'goal'); return { type: 'remove_goal', id: a.id };
    case 'log': {
      if (!isDate(a.date)) throw 'a log has no valid date';
      const set = {};
      for (const [k, hi] of [['sleep', 16], ['screen', 24], ['water', 30], ['study', 1000]]) if (a[k] != null && Number.isFinite(+a[k])) set[k] = Math.min(hi, Math.max(0, Math.round(+a[k] * 4) / 4));
      const move = a.move && minutes(a.move.minutes) ? { type: str(a.move.type, 30) || 'Moved', mins: minutes(a.move.minutes) } : null;
      if (!move) filled(set);
      return { type: 'log', date: a.date, set, move };
    }
    case 'add_alarm': {
      const time = toMin(a.time);
      if (time == null || time === 1440) throw 'an alarm has no valid time';
      return { type: 'add_alarm', alarm: { title: str(a.title, 80) || 'Alarm', time, days: weekdays(a.days).length === 7 ? [] : weekdays(a.days), date: isDate(a.date) ? a.date : null, loud: a.loud !== false, on: true } };
    }
    case 'change_alarm': {
      has(ctx.alarms, a.id, 'alarm');
      const s = a.set ?? {}, set = {};
      if (str(s.title, 80)) set.title = str(s.title, 80);
      if (s.time != null) { set.time = toMin(s.time); if (set.time == null) throw 'an alarm has no valid time'; }
      if (Array.isArray(s.days)) set.days = weekdays(s.days).length === 7 ? [] : weekdays(s.days);
      for (const k of ['loud', 'on']) if (typeof s[k] === 'boolean') set[k] = s[k];
      return { type: 'change_alarm', id: a.id, set: filled(set) };
    }
    case 'shift_alarm': {
      has(ctx.alarms, a.id, 'alarm');
      if (!isDate(a.date)) throw 'an alarm change has no valid date';
      const time = a.time == null ? null : toMin(a.time);
      if (a.time != null && time == null) throw 'an alarm has no valid time';
      return { type: 'shift_alarm', id: a.id, date: a.date, time };
    }
    case 'sleep': if (!['bed', 'up'].includes(a.state)) throw 'sleep needs bed or up'; return { type: 'sleep', state: a.state };
    case 'remove_alarm': has(ctx.alarms, a.id, 'alarm'); return { type: 'remove_alarm', id: a.id };
    case 'add_joy': return { type: 'add_joy', text: need(str(a.text, 300), 'a good thing was empty') };
    case 'add_learned': return { type: 'add_learned', text: need(str(a.text, 500), 'nothing was learned'), title: str(a.title, 100) };
    case 'remove_note': has(ctx.notes, a.id, 'note'); return { type: 'remove_note', id: a.id };
  }
  throw `unknown action "${str(String(a.type), 40)}"`;
}

/** ctx: { events: Map(id -> event), and dump, habits, nodes, notes: anything with has(id) } */
export function checkActions(list, ctx) {
  ctx = { ...ctx, refs: new Set() };
  const actions = [], problems = [];
  for (const a of (Array.isArray(list) ? list : []).slice(0, 60)) {
    try { actions.push(one(a, ctx)); } catch (e) { if (typeof e !== 'string') throw e; problems.push(e); }
  }
  return { actions, problems };
}
