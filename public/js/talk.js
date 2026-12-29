// The one box: talk to it, or dump a thought in it. Pace files things either way.
import { $, fill, h, icon, toast } from './ui.js';
import { all, api, get, patch, put, remove, sync, undoable } from './store.js';
import { addLearned, context, count, firstStep, getUp, goToBed, honest, logOf, setDay, setLog, setMark, slots } from './plan.js';
import { clock, dayLabel, DAY_NAMES, today, length, nowMin, span } from './time.js';
import { MOODS } from './tags.js';
import { colorOf, paintEvery, subjects } from './colors.js';
import { nav, openWindow, register } from './nav.js';
import { plain, readText, sure } from './parse.js';
import { checkActions } from './actions.js';
import { onlyOn } from './alarms.js';
import { go, place } from './calendar.js';
import { repeatText } from './event.js';
import { startFocus } from './focus.js';

let thinking = false, slow = false, turn = 0;
export const aiOn = () => localStorage.getItem('pace-ai') === '1';
export const setAi = (on) => localStorage.setItem('pace-ai', on ? '1' : '0');
const messages = () => all('msg').sort((a, b) => a.at - b.at);
const pending = () => messages().filter((m) => m.status === 'pending').at(-1);
const say = (who, text, extra = {}) => put('msg', { who, text, at: Math.max(Date.now(), (messages().at(-1)?.at ?? 0) + 1), ...extra });

/* ---------- previews on the calendar ---------- */
export function ghosts() {
  const m = pending(), list = [], ids = new Set(), days = new Set();
  (m?.actions ?? []).forEach((a, i) => {
    if (a.off) return;
    if (a.type === 'add_event') list.push({ ...a.event, id: `g${i}` });
    if (a.type !== 'change_event' && a.type !== 'remove_event') return;
    const ev = get(a.id);
    if (!ev) return;
    if (a.on) days.add(`${a.id}|${a.on}`); else ids.add(a.id);
    if (a.type === 'change_event') list.push({ ...ev, ...(a.on ? { date: a.on, repeat: null } : {}), ...a.set, id: `g${i}` });
  });
  return { list, hidden: (e) => ids.has(e.id), gone: (o) => !o.ghost && days.has(`${o.id}|${o.date}`) };
}

export function propose(text, actions) {
  const id = say('pace', text, { actions, status: 'pending' });
  if (nav.at !== 'talk') document.body.classList.add('talking');
  drawTalk();
  return id;
}

function apply(actions) {
  const refs = {}, real = (x) => refs[x] ?? x, link = (a, b) => all('link').find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
  for (const a of actions) {
    if (a.off) continue;
    switch (a.type) {
      case 'add_event': put('event', a.event); break;
      case 'set_subject': paintEvery(a.name, subjects().find((s) => s.name.toLowerCase() === a.name.toLowerCase())?.tag ?? a.tag, a.color); break;
      case 'change_event': {
        const ev = get(a.id);
        if (ev) a.on ? place({ id: a.id, date: a.on, ev }, a.set) : patch(a.id, a.set);
        break;
      }
      case 'remove_event': {
        const ev = get(a.id);
        if (ev) a.on ? patch(a.id, { except: [...(ev.except ?? []), a.on] }) : remove(a.id);
        break;
      }
      case 'add_dump': put('dump', { ...a.item, ...(a.item.today ? { today: today() } : {}), at: Date.now() }); break;
      case 'change_dump': patch(a.id, a.set); break;
      case 'remove_dump': case 'remove_note': case 'remove_goal': case 'remove_alarm': remove(a.id); break;
      case 'add_habit': put('habit', { ...a.habit, at: Date.now() }); break;
      case 'change_alarm': case 'change_habit': case 'change_node': patch(a.id, a.set); break;
      case 'remove_habit': patch(a.id, { gone: true }); break;
      case 'tick_habit': { const x = get(a.id); if (x) setMark(x, a.date, a.n ?? Math.max(x.target || 1, count(x, a.date))); break; }
      case 'set_day': setDay(a.date, { ...(a.mood ? { mood: a.mood } : {}), ...(a.note ? { note: a.note } : {}) }); break;
      case 'add_node': { const id = put('node', { ...a.node, done: false, at: Date.now() }); if (a.ref) refs[a.ref] = id; break; }
      case 'remove_node': all('link').filter((l) => l.a === a.id || l.b === a.id).forEach((l) => remove(l.id)); remove(a.id); break;
      case 'link': { const x = real(a.a), y = real(a.b); if (get(x) && get(y) && x !== y && !link(x, y)) put('link', { a: x, b: y }); break; }
      case 'unlink': { const l = link(a.a, a.b); if (l) remove(l.id); break; }
      case 'add_goal': put('goal', { ...a.goal, done: false, at: Date.now(), moved: Date.now() }); break;
      case 'change_goal': { const g = get(a.id); if (g) patch(a.id, { ...a.set, ...(a.add.length ? { steps: [...(g.steps ?? []), ...a.add] } : {}), ...(a.now != null && g.measure ? { measure: { ...g.measure, now: a.now } } : {}), moved: Date.now() }); break; }
      case 'tick_step': { const g = get(a.id), k = (v) => v.toLowerCase().trim(); if (g) patch(a.id, { steps: g.steps.map((s) => (k(s.t) === k(a.step) ? { ...s, done: true } : s)), moved: Date.now() }); break; }
      case 'log': setLog(a.date, { ...a.set, ...(a.move ? { moves: [...(logOf(a.date).moves ?? []), a.move] } : {}) }); break;
      case 'add_alarm': put('alarm', { ...a.alarm, at: Date.now() }); break;
      case 'shift_alarm': { const x = get(a.id); if (x) patch(a.id, { only: onlyOn(x, a.date, a.time, today()) }); break; }
      case 'sleep': a.state === 'bed' ? goToBed() : getUp(); break;
      case 'add_joy': put('joy', { text: a.text, date: today(), at: Date.now() }); break;
      case 'add_learned': addLearned(a.text, a.title); break;
      case 'add_note': put('note', { ...a.note, pinned: false, at: Date.now() }); break;
      case 'change_note': { const x = get(a.id); if (x) patch(a.id, { ...a.set, ...(a.add.length ? { items: [...(x.items ?? []), ...a.add] } : {}), at: Date.now() }); break; }
    }
  }
}

/** Harmless and easy to undo, so these happen without a question. */
const QUIET = new Set(['add_dump', 'tick_habit', 'set_day', 'add_note', 'log', 'tick_step', 'add_joy', 'add_learned', 'sleep']);
const PLACE = { add_habit: 'habits', change_habit: 'habits', remove_habit: 'habits', add_node: 'graph', change_node: 'graph', remove_node: 'graph', link: 'graph', unlink: 'graph', change_note: 'notes', remove_note: 'notes', add_goal: 'goals', change_goal: 'goals', remove_goal: 'goals' };

function accept(m) {
  const n = m.actions.filter((a) => !a.off && a.type !== 'start_now').length;
  const undo = undoable(() => { apply(m.actions); patch(m.id, { status: 'done' }); });
  toast(n === 1 ? 'Done.' : `${n} done.`, undo);
  const kept = m.actions.filter((a) => !a.off), to = PLACE[kept[0]?.type];
  if (to && nav.at !== 'talk' && !kept.some((a) => /_event$/.test(a.type))) openWindow(to);
}

/* ---------- sending ---------- */
export async function send(text) {
  text = text.trim();
  if (!text || thinking) return;
  for (const m of messages().filter((x) => x.status === 'pending')) patch(m.id, { status: 'dropped' });
  say('me', text);
  if (!aiOn()) return offline(text);
  const mine = ++turn;
  thinking = true; slow = false;
  drawTalk();
  const timer = setTimeout(() => { slow = true; drawTalk(); }, 6000);
  try {
    await sync(); // the server checks ids against its own copy
    const out = await api('chat', { messages: messages().slice(-14).map((m) => ({ role: m.who, text: m.text + (m.actions?.length ? `\n[proposed ${m.actions.length} change(s); they ${m.status === 'done' ? 'accepted' : 'did not accept'}]` : '') })), context: context() });
    if (mine === turn) answer(out.reply, out.actions, out.problems, out.by);
  } catch (e) {
    if (mine !== turn) return;
    if (e.code === 'ai_off') setAi(false);
    offline(text, e.message);
  } finally { clearTimeout(timer); if (mine === turn) { thinking = false; drawTalk(); } }
}
/** The AI is dawdling: read it here instead. */
function skip() {
  turn++; thinking = false;
  offline(messages().filter((m) => m.who === 'me').at(-1)?.text ?? '');
  drawTalk();
}

function answer(reply, actions, problems = [], by = '') {
  if (problems.length) reply += `\n(I couldn't use ${problems.length} part${problems.length > 1 ? 's' : ''} of that. Check nothing is missing.)`;
  if (actions.length && actions.every((a) => QUIET.has(a.type))) {
    const undo = undoable(() => { apply(actions); });
    say('pace', reply || 'Kept.', { by });
    return toast(actions.length > 1 ? `${actions.length} kept.` : { add_dump: 'Kept in Dump.', add_note: 'Kept in Notes.', tick_habit: 'Ticked.', set_day: 'Coloured.', log: 'Logged.', sleep: 'Noted.', tick_step: 'Step done.', add_joy: 'In the jar.', add_learned: 'Kept. I will ask you again.' }[actions[0].type], undo);
  }
  say('pace', reply || (actions.length ? 'Like this?' : 'Nothing to change.'), { by, ...(actions.length ? { actions, status: 'pending' } : {}) });
  const first = actions.map((a) => a.event?.date ?? a.set?.date ?? a.on).filter(Boolean).sort()[0];
  if (first && nav.at !== 'talk') go(first);
}

const BACKUP = 'Backup reader, not an AI';
/** No AI, or it is down: read plain sentences on the device. */
function offline(text, why) {
  const note = why ? `${why} ` : '', by = BACKUP;
  if (/\?\s*$/.test(text) && !/^(?:can|could|will) you\b/i.test(text) || /^(?:what|how|why|when|should|can|could|help|move|cancel|delete|remove|skip|shift|change|reschedule|push|swap)\b/i.test(plain(text)))
    return say('pace', `${note}${why ? 'I can still add things if you write them plainly, like "yoga 4-5pm tuesday".' : 'No AI is connected, so I can only add things, like "yoga 4-5pm tuesday". Connect one in Settings and I can answer that.'}`, { by });
  const { actions, problems } = checkActions(readText(text, today(), nowMin()), { events: new Map(), dump: new Map() });
  actions.filter((a) => a.type === 'set_day').forEach((a) => { a.date = today(); });
  if (!actions.length) return say('pace', `${note}I couldn't read that. Try "yoga 4-5pm tuesday".`, { by });
  if (problems.length || !sure(text, actions)) return say('pace', `${note}I'm not sure I'd get that right, so I haven't guessed. One plan at a time works, like "yoga every mon, wed and fri 6-7pm".`, { by });
  answer(note + (actions.every((a) => a.type === 'add_dump') ? 'Kept. It has no time yet.' : actions.every((a) => QUIET.has(a.type)) ? 'Kept.' : 'I read it as this. Right?'), actions, [], by);
}

/* ---------- drawing ---------- */
const nodeName = (x, m) => get(x)?.title ?? m.actions.find((a) => a.ref === x)?.node.title ?? 'something';
function describe(a, m) {
  const when = (e) => `${dayLabel(e.date)}${e.start == null ? '' : `, ${span(e.start, e.dur)}`}`;
  switch (a.type) {
    case 'set_subject': return { tag: a.tag, color: a.color, title: a.name, sub: `This colour for every ${a.name} block` };
    case 'add_event': return { tag: a.event.tag, color: a.event.color, title: a.event.title, sub: `${when(a.event)}${a.event.repeat ? `. ${repeatText(a.event.repeat)}` : ''}` };
    case 'change_event': {
      const ev = get(a.id); if (!ev) return { title: 'Already gone', sub: '' };
      const next = { ...ev, ...(a.on ? { date: a.on } : {}), ...a.set };
      const moved = ['date', 'start', 'dur'].some((k) => k in a.set);
      return { tag: next.tag, title: next.title, sub: `${moved ? `Move to ${when(next)}` : 'Update'}${ev.repeat ? (a.on ? ', just that day' : ', every time') : ''}` };
    }
    case 'remove_event': { const ev = get(a.id); return { tag: ev?.tag, title: ev?.title ?? 'Already gone', sub: `Remove${a.on ? ` on ${dayLabel(a.on)}` : ev?.repeat ? ' every time' : ''}`, gone: true }; }
    case 'add_dump': return { tag: a.item.tag, title: a.item.text, sub: 'Keep in Dump' };
    case 'change_dump': return { title: a.set.text ?? get(a.id)?.text ?? '', sub: a.set.done ? 'Tick off' : 'Update in Dump' };
    case 'remove_dump': return { title: get(a.id)?.text ?? '', sub: 'Remove from Dump', gone: true };
    case 'start_now': return { title: a.title, sub: a.step || 'Now' };
    case 'add_habit': return { tag: a.habit.tag, title: a.habit.name, sub: `New habit, ${a.habit.days.length ? a.habit.days.map((d) => DAY_NAMES[d].slice(0, 3)).join(', ') : 'every day'}${a.habit.target > 1 ? `, ${a.habit.target} ${a.habit.unit || 'times'}` : ''}${a.habit.time != null ? `, nudge at ${clock(a.habit.time)}` : ''}` };
    case 'change_habit': return { tag: get(a.id)?.tag, title: a.set.name ?? get(a.id)?.name ?? '', sub: 'Change habit' };
    case 'remove_habit': return { tag: get(a.id)?.tag, title: get(a.id)?.name ?? '', sub: 'Let this habit go', gone: true };
    case 'tick_habit': return { tag: get(a.id)?.tag, title: get(a.id)?.name ?? '', sub: `${a.n === 0 ? 'Clear' : 'Tick'} ${dayLabel(a.date)}` };
    case 'set_day': return { title: dayLabel(a.date), sub: a.mood ? MOODS[a.mood].name : a.note };
    case 'add_node': return { tag: a.node.tag, title: a.node.title, sub: `New priority, ${['barely matters', 'matters a bit', 'matters', 'matters a lot', 'matters most'][a.node.weight - 1]}` };
    case 'change_node': return { tag: a.set.tag ?? get(a.id)?.tag, title: a.set.title ?? get(a.id)?.title ?? '', sub: a.set.done ? 'Mark done' : 'Change priority' };
    case 'remove_node': return { tag: get(a.id)?.tag, title: get(a.id)?.title ?? '', sub: 'Remove from the map', gone: true };
    case 'link': case 'unlink': return { title: `${nodeName(a.a, m)} and ${nodeName(a.b, m)}`, sub: a.type === 'link' ? 'Link' : 'Unlink' };
    case 'add_goal': return { tag: a.goal.tag, title: `${a.goal.emoji} ${a.goal.title}`.trim(), sub: `New goal, ${a.goal.steps.length} steps${a.goal.by ? `, by ${dayLabel(a.goal.by)}` : ''}${a.goal.steps[0] ? `. First: ${a.goal.steps[0].t}` : ''}` };
    case 'change_goal': return { tag: get(a.id)?.tag, title: a.set.title ?? get(a.id)?.title ?? '', sub: a.set.done ? 'Mark reached' : a.add.length ? `Add ${a.add.length} step${a.add.length > 1 ? 's' : ''}: ${a.add.map((s) => s.t).join('; ')}` : a.now != null ? `Now at ${a.now}` : 'Change goal' };
    case 'tick_step': return { tag: get(a.id)?.tag, title: a.step, sub: 'Step done' };
    case 'remove_goal': return { title: get(a.id)?.title ?? '', sub: 'Remove goal', gone: true };
    case 'log': return { title: 'Log', sub: dayLabel(a.date) };
    case 'add_alarm': return { title: a.alarm.title, sub: `${a.alarm.loud ? 'Loud alarm' : 'Quiet reminder'} at ${clock(a.alarm.time)}, ${a.alarm.date ? dayLabel(a.alarm.date) : a.alarm.days.length ? a.alarm.days.map((d) => DAY_NAMES[d].slice(0, 3)).join(', ') : 'every day'}` };
    case 'change_alarm': return { title: a.set.title ?? get(a.id)?.title ?? '', sub: a.set.on === false ? 'Alarm off' : a.set.time != null ? `Alarm to ${clock(a.set.time)}` : 'Change alarm' };
    case 'shift_alarm': return { title: get(a.id)?.title ?? '', sub: `${dayLabel(a.date)}: ${a.time == null ? 'no alarm' : clock(a.time)}, just that day` };
    case 'sleep': return { title: a.state === 'bed' ? 'Going to sleep' : 'Woke up', sub: '' };
    case 'remove_alarm': return { title: get(a.id)?.title ?? '', sub: 'Remove alarm', gone: true };
    case 'add_joy': case 'add_learned': return { title: a.text, sub: 'Keep' };
    case 'add_note': return { title: a.note.title || a.note.body.slice(0, 60) || a.note.items[0]?.t, sub: a.note.items.length ? `List of ${a.note.items.length}` : 'Note' };
    case 'change_note': return { title: get(a.id)?.title || 'Note', sub: a.add.length ? `Add ${a.add.map((x) => x.t).join(', ')}` : 'Change note' };
    case 'remove_note': return { title: get(a.id)?.title || 'Note', sub: 'Delete note', gone: true };
  }
}

function proposal(m) {
  const live = m.status === 'pending', kept = m.actions.filter((a) => !a.off), only = kept.filter((a) => a.type !== 'start_now');
  return h('div.offer', { class: m.status }, m.actions.map((a, i) => {
    const d = describe(a, m);
    return h('div.item', { class: `${a.off ? 'off' : ''} ${d.gone ? 'gone' : ''}`, style: { '--c': colorOf(d) } }, h('i.dot'),
      h('div', {}, h('b', {}, d.title), h('small', {}, d.sub)),
      live && a.type === 'start_now' && h('button.primary.small', { onclick: () => { patch(m.id, { status: 'done' }); startFrom(a); } }, icon('play'), 'Start'),
      live && a.type !== 'start_now' && m.actions.length > 1 && h('button.round.small', { 'aria-label': a.off ? `Put back ${d.title}` : `Leave out ${d.title}`,
        onclick: () => patch(m.id, { actions: m.actions.map((x, j) => (j === i ? { ...x, off: !x.off } : x)) }) }, icon(a.off ? 'plus' : 'close')));
  }),
  live ? only.length > 0 && h('div.row', {}, h('button.primary', { onclick: () => accept(m) }, only.length === 1 ? 'Yes' : `Yes, all ${only.length}`), h('button', { onclick: () => patch(m.id, { status: 'dropped' }) }, 'No'))
    : h('p.dim.verdict', {}, m.status === 'done' ? 'Done' : 'Left out'));
}

function startFrom(a) {
  const o = a.eventId && get(a.eventId), x = a.dumpId && get(a.dumpId);
  startFocus({ title: a.title, tag: o?.tag ?? x?.tag ?? 'other', step: a.step, guess: a.minutes, eventId: o && !o.repeat && o.date === today() ? a.eventId : null, dumpId: a.dumpId, date: today() });
}

export function dumpItem(x) {
  const mins = x.minutes ?? 30;
  return h('div.item', { style: { '--c': colorOf(x) } },
    h('button.tick', { 'aria-label': `Tick off ${x.text}`, onclick: () => toast('One less.', undoable(() => patch(x.id, { done: true }))) }, icon('check')),
    h('div', {}, h('b', {}, x.text), h('div.mini', {},
      h('button.link', { onclick: () => startFocus({ title: x.text, tag: x.tag, step: firstStep(x), guess: mins, dumpId: x.id, date: today() }) }, 'Start'),
      h('button.link', { onclick: () => schedule(x, mins) }, 'Give it a time'),
      h('button.link', { onclick: () => toast('Gone.', undoable(() => remove(x.id))) }, 'Drop'))));
}
function schedule(x, mins) {
  const dur = honest(x.tag, mins)?.dur ?? mins, [s] = slots(dur, 1);
  if (!s) return toast('Nothing free this week.');
  toast(`${dayLabel(s.date)} at ${clock(s.start)}, ${length(dur)}. Drag it if that's wrong.`, undoable(() => {
    put('event', { title: x.text, date: s.date, start: s.start, dur, days: 1, tag: x.tag ?? 'other', self: true, step: x.step ?? '', notes: '', repeat: null });
    remove(x.id);
  }));
  go(s.date);
}

export function drawTalk() {
  const box = $('#thread');
  if (!box || !(nav.at === 'talk' || document.body.classList.contains('talking'))) return;
  const list = messages().slice(-60);
  fill(box, ...(list.length || thinking ? [] : [h('div.empty', {}, h('p', {}, 'Say it how you would text it.'),
    ['yoga 4-5pm every tuesday this month', 'team meet at 8 pm tomorrow', 'habit: read 2 pages', 'what should i do right now?'].map((s) => h('button.sample', { onclick: () => { $('#say').value = s; $('#say').focus(); } }, s)))]),
  ...list.map((m) => h('div.msg', { class: m.who }, h('p', {}, m.text), m.actions?.length > 0 && proposal(m), m.by && h('small.by', {}, m.by))),
  thinking ? h('div.msg.pace', {}, h('p.walk', { 'aria-label': 'Thinking' }, h('i'), h('i'), h('i')), slow && h('p.dim', {}, 'The AI is slow today. ', h('button.link', { onclick: skip }, "Don't wait, read it yourself"))) : '');
  box.scrollTop = box.scrollHeight;
}

const ASK = [['What now?', 'what should i do right now?'], ["I can't start", "i can't start. make it smaller"], ['Plan my day', 'look at my day and plan the rest of it with me, not too much'], ['How am I doing?', 'how am i doing this week? be honest'], ['Plan a goal', 'pick the goal i have been ignoring and plan the next few steps with me'], ['Teach me one thing', 'tell me one genuinely interesting thing about something i am studying, then ask me a question about it']];
let panel;
/** One conversation, two places to have it: the dot, and its own window. */
export function talkPanel() {
  if (panel) return panel;
  const input = h('textarea', { id: 'say', rows: 1, placeholder: 'Say it how you would text it', 'aria-label': 'Message Pace', maxLength: 6000, enterkeyhint: 'send' });
  const fit = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 160) + 'px'; };
  const fire = () => { const v = input.value; input.value = ''; fit(); send(v); };
  input.addEventListener('input', fit);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!thinking) fire(); } });
  return panel = h('div.chat', {}, h('div', { id: 'thread', 'aria-live': 'polite' }),
    h('div.asks', {}, ASK.map(([a, b]) => h('button.sample', { onclick: () => !thinking && send(b) }, a))),
    h('form.say', { onsubmit: (e) => { e.preventDefault(); if (!thinking) fire(); } }, input, h('button.round.send', { 'aria-label': 'Send' }, icon('up'))));
}
export const openTalk = () => (nav.at === 'talk' ? $('#say').focus() : (document.body.classList.add('talking'), drawTalk(), $('#say').focus()));
register('talk', {
  mount(el, bar) { document.body.classList.remove('talking'); bar.append(h('h1', { id: 'title' }, h('strong', {}, 'Talk'))); el.append(h('div.talkroom', {}, talkPanel())); },
  draw: drawTalk, leave: () => $('.talk')?.append(talkPanel()),
});

export function tidy() { // old chat is just noise
  messages().slice(0, -120).forEach((m) => remove(m.id));
}
