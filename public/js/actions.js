// Whatever writes to the calendar from text (an AI model or the built-in reader)
// produces "actions". Everything is checked here before the owner ever sees it.
import { isDate, toMin, WEEKDAYS, dow, addDays } from './time.js';
import { TAGS, SELF_START, MOODS, guessTag } from './tags.js';

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const minutes = (v) => { const n = Math.round(Number(v)); return n >= 1 && n <= 1440 ? n : null; };

const whole = (v, lo, hi, or) => { const n = Math.round(Number(v)); return v != null && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : or; };
const need = (v, why) => { if (!v) throw why; return v; };
const has = (set, id, what) => { if (!set?.has(id)) throw `tried to change a ${what} that does not exist`; };
const filled = (set) => { if (!Object.keys(set).length) throw 'a change had nothing in it'; return set; };
const lines = (v) => (Array.isArray(v) ? v : []).map((x) => ({ t: str(typeof x === 'string' ? x : x?.t ?? x?.text, 300), done: Boolean(x?.done) })).filter((x) => x.t).slice(0, 100);
/** Minutes of warning. null: the usual. -1: none. */
const alert = (v) => (v == null ? null : whole(v, -1, 1440, null));
const weekdays = (v) => [...new Set((Array.isArray(v) ? v : []).map((d) => (typeof d === 'number' ? d : WEEKDAYS.indexOf(String(d).slice(0, 3).toLowerCase()))).filter((d) => d >= 0 && d <= 6))].sort();
const habit = (a) => { const d = weekdays(a.days); return { days: d.length === 7 ? [] : d, time: a.time ? toMin(a.time) : null, target: whole(a.target, 1, 999, 1), unit: str(a.unit, 20), step: str(a.first_step, 200) }; };

export function cleanRepeat(r) {
  if (!r || typeof r !== 'object') return null;
  if (!['daily', 'weekly', 'monthly', 'yearly'].includes(r.freq)) return null;
  const out = { freq: r.freq, interval: Math.min(99, Math.max(1, Math.round(Number(r.interval)) || 1)) };
  if (r.freq === 'weekly') {
    const raw = r.weekdays ?? r.days ?? [];
    const days = (Array.isArray(raw) ? raw : [])
      .map((d) => (typeof d === 'number' ? d : WEEKDAYS.indexOf(String(d).slice(0, 3).toLowerCase())))
      .filter((d) => d >= 0 && d <= 6);
    out.days = [...new Set(days)].sort();
  }
  if (isDate(r.until)) out.until = r.until;
  return out;
}

function times(a, base = {}) {
  const start = a.start == null || a.start === '' ? null : toMin(a.start);
  if (a.start && start == null) return { error: `"${a.start}" is not a time` };
  if (start == null || start === 1440) return { start: null, dur: 0 };
  const end = a.end == null || a.end === '' ? null : toMin(a.end);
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
          step: str(a.first_step, 200), notes: str(a.notes, 2000), alert: alert(a.alert),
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
      if (typeof s.notes === 'string') set.notes = str(s.notes, 2000);
      if (typeof s.first_step === 'string') set.step = str(s.first_step, 200);
      if (typeof s.self_start === 'boolean') set.self = s.self_start;
      if ('alert' in s) set.alert = alert(s.alert);
      if ('repeat' in s) set.repeat = cleanRepeat(s.repeat);
      if (!Object.keys(set).length) throw 'a change had nothing in it';
      return { type: 'change_event', id: a.id, on: ev.repeat && isDate(a.on) ? a.on : null, set };
    }
    case 'remove_event': {
      const ev = ctx.events.get(a.id);
      if (!ev) throw 'tried to remove an event that does not exist';
      return { type: 'remove_event', id: a.id, on: ev.repeat && isDate(a.on) ? a.on : null };
    }
    case 'add_dump': {
      const text = str(a.text ?? a.title, 500);
      if (!text) throw 'a dump item was empty';
      return { type: 'add_dump', item: { text, minutes: minutes(a.minutes), step: str(a.first_step, 200), tag: TAGS[a.tag] ? a.tag : guessTag(text) } };
    }
    case 'change_dump': {
      if (!ctx.dump.has(a.id)) throw 'tried to change a dump item that does not exist';
      const s = a.set ?? {}, set = {};
      if (str(s.text, 500)) set.text = str(s.text, 500);
      if (minutes(s.minutes)) set.minutes = minutes(s.minutes);
      if (typeof s.first_step === 'string') set.step = str(s.first_step, 200);
      if (typeof s.done === 'boolean') set.done = s.done;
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
