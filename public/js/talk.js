// The one box: talk to it, or dump a thought in it. Pace files things either way.
import { $, h, icon, toast } from './ui.js';
import { all, api, get, patch, put, remove, sync, undoable } from './store.js';
import { context, firstStep, honest, slots } from './plan.js';
import { clock, dayLabel, length, nowMin, span, today } from './time.js';
import { TAGS } from './tags.js';
import { readText } from './parse.js';
import { checkActions } from './actions.js';
import { go, place } from './calendar.js';
import { repeatText } from './event.js';
import { startFocus } from './focus.js';

let thinking = false, tab = 'talk';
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
  tab = 'talk';
  drawTalk();
  document.body.classList.add('talking');
  return id;
}

function apply(actions) {
  for (const a of actions) {
    if (a.off) continue;
    switch (a.type) {
      case 'add_event': put('event', a.event); break;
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
      case 'add_dump': put('dump', { ...a.item, at: Date.now() }); break;
      case 'change_dump': patch(a.id, a.set); break;
      case 'remove_dump': remove(a.id); break;
    }
  }
}

function accept(m) {
  const n = m.actions.filter((a) => !a.off && a.type !== 'start_now').length;
  const undo = undoable(() => { apply(m.actions); patch(m.id, { status: 'done' }); });
  toast(n === 1 ? 'Done.' : `${n} done.`, undo);
}

/* ---------- sending ---------- */
export async function send(text) {
  text = text.trim();
  if (!text || thinking) return;
  for (const m of messages().filter((x) => x.status === 'pending')) patch(m.id, { status: 'dropped' });
  say('me', text);
  tab = 'talk';
  if (!aiOn()) return offline(text);
  thinking = true;
  drawTalk();
  try {
    await sync(); // the server checks ids against its own copy
    const out = await api('chat', { messages: messages().slice(-14).map((m) => ({ role: m.who, text: m.text + (m.actions?.length ? `\n[proposed ${m.actions.length} change(s); they ${m.status === 'done' ? 'accepted' : 'did not accept'}]` : '') })), context: context() });
    answer(out.reply, out.actions, out.problems);
  } catch (e) {
    if (e.code === 'ai_off') setAi(false);
    offline(text, e.message);
  } finally { thinking = false; drawTalk(); }
}

function answer(reply, actions, problems = []) {
  if (problems.length) reply += `\n(I couldn't use ${problems.length} part${problems.length > 1 ? 's' : ''} of that. Check nothing is missing.)`;
  if (actions.length && actions.every((a) => a.type === 'add_dump')) { // nothing to check: just keep it
    const undo = undoable(() => { apply(actions); });
    say('pace', reply || 'Kept.');
    return toast(actions.length > 1 ? `${actions.length} kept in Dump.` : 'Kept in Dump.', undo);
  }
  say('pace', reply || (actions.length ? 'Like this?' : 'Nothing to change.'), actions.length ? { actions, status: 'pending' } : {});
  const first = actions.map((a) => a.event?.date ?? a.set?.date ?? a.on).filter(Boolean).sort()[0];
  if (first) go(first);
}

/** No AI, or it is down: read plain sentences on the device. */
function offline(text, why) {
  const note = why ? `${why} ` : '';
  if (/\?\s*$|^(what|how|why|when|should|can|could|help|move|cancel|delete|remove)\b/i.test(text))
    return say('pace', `${note}${why ? 'I can still add things if you write them plainly, like "yoga 4-5pm tuesday".' : 'No AI is connected, so I can only add things, like "yoga 4-5pm tuesday". Connect one in Settings and I can answer that.'}`);
  const { actions } = checkActions(readText(text, today(), nowMin()), { events: new Map(), dump: new Map() });
  if (!actions.length) return say('pace', `${note}I couldn't read that. Try "yoga 4-5pm tuesday".`);
  answer(note + (actions.every((a) => a.type === 'add_dump') ? 'Kept. It has no time yet.' : 'I read it as this. Right?'), actions);
}

/* ---------- drawing ---------- */
function describe(a) {
  const when = (e) => `${dayLabel(e.date)}${e.start == null ? '' : `, ${span(e.start, e.dur)}`}`;
  switch (a.type) {
    case 'add_event': return { tag: a.event.tag, title: a.event.title, sub: `${when(a.event)}${a.event.repeat ? `. ${repeatText(a.event.repeat)}` : ''}` };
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
  }
}

function proposal(m) {
  const live = m.status === 'pending', kept = m.actions.filter((a) => !a.off), only = kept.filter((a) => a.type !== 'start_now');
  return h('div.offer', { class: m.status }, m.actions.map((a, i) => {
    const d = describe(a);
    return h('div.item', { class: `${a.off ? 'off' : ''} ${d.gone ? 'gone' : ''}`, style: { '--c': (TAGS[d.tag] ?? TAGS.other).color } }, h('i.dot'),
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

function dumpItem(x) {
  const mins = x.minutes ?? 30;
  return h('div.item', { style: { '--c': (TAGS[x.tag] ?? TAGS.other).color } },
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
  if (!box) return;
  const items = all('dump').filter((x) => !x.done).sort((a, b) => b.at - a.at);
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === tab));
  $('#dumpcount').textContent = items.length || '';
  if (tab === 'dump') {
    box.replaceChildren(...(items.length ? items.map(dumpItem) : [h('p.empty', {}, 'Empty. Whatever is in your head goes here. It keeps, so you can stop holding it.')]));
    box.scrollTop = 0;
    return;
  }
  const list = messages().slice(-60);
  box.replaceChildren(...(list.length || thinking ? [] : [h('div.empty', {}, h('p', {}, 'Say it how you would text it.'),
    ['yoga 4-5pm every tuesday this month', 'team meet at 8 pm tomorrow', 'class test on 18th aug', 'buy graph sheets'].map((s) => h('button.sample', { onclick: () => { $('#say').value = s; $('#say').focus(); } }, s)))]),
  ...list.map((m) => h('div.msg', { class: m.who }, h('p', {}, m.text), m.actions?.length > 0 && proposal(m))),
  thinking ? h('div.msg.pace', {}, h('p.walk', { 'aria-label': 'Thinking' }, h('i'), h('i'), h('i'))) : '');
  box.scrollTop = box.scrollHeight;
}

export function talkPanel() {
  const input = h('textarea', { id: 'say', rows: 1, placeholder: 'Say it or dump it', 'aria-label': 'Message Pace', maxLength: 6000, enterkeyhint: 'send' });
  const fit = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 160) + 'px'; };
  const fire = () => { const v = input.value; input.value = ''; fit(); send(v); };
  input.addEventListener('input', fit);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!thinking) fire(); } });
  const pick = (t) => () => { tab = t; drawTalk(); };
  return [
    h('div.tabs', { role: 'tablist' },
      h('button', { role: 'tab', 'data-tab': 'talk', onclick: pick('talk') }, 'Talk'),
      h('button', { role: 'tab', 'data-tab': 'dump', onclick: pick('dump') }, 'Dump ', h('span', { id: 'dumpcount' })),
      h('button.round.only-narrow', { 'aria-label': 'Close', onclick: () => document.body.classList.remove('talking') }, icon('close'))),
    h('div', { id: 'thread', 'aria-live': 'polite' }),
    h('form.say', { onsubmit: (e) => { e.preventDefault(); if (!thinking) fire(); } }, input, h('button.round.send', { 'aria-label': 'Send' }, icon('up'))),
  ];
}

export function tidy() { // old chat is just noise
  messages().slice(0, -120).forEach((m) => remove(m.id));
}
