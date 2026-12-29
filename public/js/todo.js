// The To do window, its rows, and the sheet behind each one. Paired with Notes both ways:
// a to-do can carry a note, a note can carry to-dos, and checklists in Notes can be ticked from here.
import { $, closeSheet, embers, fill, h, icon, sheet, toast } from './ui.js';
import { all, get, patch, put, remove, undoable } from './store.js';
import { firstStep, honest, slots, three } from './plan.js';
import { addDays, clock, dayLabel, dow, isDate, length, toHHMM, today, toMin } from './time.js';
import { TAGS } from './tags.js';
import { colorOf } from './colors.js';
import { group, lately, nextDue, readTodo } from './tasks.js';
import { register } from './nav.js';
import { startFocus } from './focus.js';
import { repeatText } from './event.js';
import { editNote, flip } from './notes.js';
import { go } from './calendar.js';

export const todos = () => all('dump');
const often = (r) => repeatText(r).replace(/^E/, 'e');
const cap = (s) => s.replace(/^./, (c) => c.toUpperCase());
/** Ticks or unticks. A repeating one comes back on its next day. */
export function finish(x) {
  const next = !x.done && nextDue(x, today());
  patch(x.id, { done: !x.done, doneAt: x.done ? null : Date.now() });
  if (next) { const { id, done, doneAt, today: _, ...rest } = x; put('dump', { ...rest, due: next, at: Date.now(), ...(x.steps ? { steps: x.steps.map((s) => ({ ...s, done: false })) } : {}) }); }
  return next;
}
export function tickTodo(x, from) {
  if (!x.done) embers(from, colorOf(x));
  let next; const undo = undoable(() => { next = finish(x); });
  toast(x.done ? 'Back on the list.' : next ? `Done. Back ${dayLabel(next)}.` : 'One less.', undo);
}
export function toToday(x) {
  const on = x.today === today();
  if (!on && three().filter((y) => !y.done).length >= 3) return toast('Three for today is plenty. Finish one or drop one first.');
  toast(on ? 'Not today, then.' : 'One of your three for today.', undoable(() => patch(x.id, { today: on ? null : today() })));
}
export function schedule(x) {
  const mins = x.minutes ?? 30, dur = honest(x.tag, mins)?.dur ?? mins, [s] = slots(dur, 1);
  if (!s) return toast('Nothing free this week.');
  toast(`${cap(dayLabel(s.date))} at ${clock(s.start)}, ${length(dur)}. Drag it if that's wrong.`, undoable(() => {
    put('event', { title: x.text, date: s.date, start: s.start, dur, days: 1, tag: x.tag ?? 'other', self: true, step: x.step ?? '', notes: x.notes ?? '', repeat: null });
    remove(x.id);
  }));
  go(s.date);
}
export const start = (x) => startFocus({ title: x.text, tag: x.tag, step: x.steps?.find((s) => !s.done)?.t ?? firstStep(x), guess: x.minutes ?? 25, dumpId: x.id, date: today() });

const due = (x) => (x.due ? `${x.due < today() ? 'was ' : ''}${dayLabel(x.due)}${x.time != null ? `, ${clock(x.time)}` : ''}` : '');
/** One line of the list. small: for the widget and for Notes. */
export function row(x, small = false) {
  const left = x.steps?.filter((s) => s.done).length ?? 0, bits = [due(x), x.repeat && often(x.repeat), x.steps?.length ? `${left} of ${x.steps.length}` : '', x.minutes ? length(x.minutes) : ''].filter(Boolean);
  return h('div.todo', { class: `${x.done ? 'done' : ''} ${small ? 'small' : ''} ${x.star ? 'star' : ''}`, 'data-id': x.id, style: { '--c': colorOf(x) } },
    h('button.tick', { 'aria-pressed': String(Boolean(x.done)), 'aria-label': `${x.done ? 'Put back' : 'Tick off'} ${x.text}`, onclick: (e) => tickTodo(x, e.currentTarget) }, icon('check')),
    h('button.what', { 'aria-label': `Open ${x.text}`, onclick: () => editTodo(x) }, h('b', {}, x.text), (bits.length > 0 || x.note || x.notes) && h('small', { class: x.due && x.due < today() && !x.done ? 'late' : '' }, bits.join(' · '), (x.note || x.notes) && icon('notes'))),
    !small && !x.done && h('span.acts', {}, h('button.round.small', { 'aria-label': `Start ${x.text}`, title: 'Start', onclick: () => start(x) }, icon('play')), h('button.round.small', { 'aria-label': `Give ${x.text} a time`, title: 'Find it a time', onclick: () => schedule(x) }, icon('calendar')),
      h('button.round.small', { 'aria-label': `Today: ${x.text}`, title: 'One of today\'s three', 'aria-pressed': String(x.today === today()), onclick: () => toToday(x) }, icon('sun'))),
    (!small || x.star) && !x.done && h('button.round.small.starbtn', { 'aria-label': `Matters: ${x.text}`, title: 'Matters', 'aria-pressed': String(Boolean(x.star)), onclick: () => patch(x.id, { star: !x.star }) }, icon('star')));
}
/** The box everything goes in. It says what it understood while you type. */
export function addBox({ extra = {}, label = 'Add a to-do', hint = 'What needs doing? "lab report friday 5pm"' } = {}) {
  const input = h('input', { placeholder: hint, 'aria-label': label, maxLength: 500, enterkeyhint: 'done', autocomplete: 'off' }), said = h('p.said', { hidden: true });
  const keep = (list) => { if (!list.length) return; const undo = undoable(() => list.forEach((x, i) => put('dump', { ...x, ...extra, at: Date.now() - i }))); input.value = ''; tell(); if (list.length > 1) toast(`${list.length} added.`, undo); };
  const tell = () => { const l = input.value.trim() ? readTodo(input.value, today()) : [], x = l[0], s = l.length > 1 ? `${l.length} to-dos` : x ? [x.due && `Due ${due(x)}`, x.repeat && often(x.repeat), x.star && 'matters'].filter(Boolean).join(', ') : ''; said.textContent = cap(s); said.hidden = !s; };
  input.addEventListener('input', tell);
  input.addEventListener('paste', (e) => { const lines = (e.clipboardData?.getData('text') ?? '').split(/\r?\n/).map((l) => l.replace(/^\s*(?:(?:[-*•]|\[[ x]?\]|☐|\d+[.)])\s+)+/i, '').trim()).filter(Boolean); if (lines.length > 1) { e.preventDefault(); keep(lines.slice(0, 100).flatMap((l) => readTodo(l, today()))); } });
  return h('form.addtodo', { onsubmit: (e) => { e.preventDefault(); keep(readTodo(input.value, today())); } }, input, said);
}

/* ---------- the window ---------- */
let list = null, side = null, find = null, showDone = false; const folded = new Set();
function mount(el, bar) {
  find = h('input', { type: 'search', placeholder: 'Find', 'aria-label': 'Find a to-do', oninput: () => draw() });
  bar.append(h('h1', { id: 'title' }, h('strong', {}, 'To do')), find);
  el.append(h('div.todoroom', {}, h('section.todomain.glass', {}, addBox(), list = h('div.groups')), side = h('aside.todoside.glass', { 'aria-label': 'From your notes' })));
}
function draw() {
  if (!list) return;
  const t = today(), q = find.value.trim().toLowerCase(), l = todos().filter((x) => !q || JSON.stringify([x.text, x.notes, x.steps, TAGS[x.tag]?.name]).toLowerCase().includes(q)), g = group(l, t), done = lately(l, t);
  fill(list, g.map(([k, name, items]) => h('section', { class: `g-${k}` }, h('button.ghead', { 'aria-expanded': String(!folded.has(k)), onclick: () => { folded.has(k) ? folded.delete(k) : folded.add(k); draw(); } }, h('h2', {}, name), h('small', {}, String(items.length)), icon('down')),
    !folded.has(k) && items.map((x) => row(x)), k === 'late' && !folded.has(k) && h('button.link', { onclick: () => toast('All yours today.', undoable(() => items.forEach((x) => patch(x.id, { due: t })))) }, 'Move all to today'))),
    !g.length && h('div.blank', {}, h('h2', {}, q ? 'Nothing by that name.' : 'Nothing to do.'), h('p.dim', {}, q ? 'Try fewer letters.' : 'Rare. Enjoy it, or write down the thing at the back of your head.')),
    done.length > 0 && h('section.g-done', {}, h('button.ghead', { 'aria-expanded': String(showDone), onclick: () => { showDone = !showDone; draw(); } }, h('h2', {}, 'Done'), h('small', {}, String(done.length)), icon('down')),
      showDone && [done.slice(0, 60).map((x) => row(x)), h('button.link', { onclick: () => toast('Swept.', undoable(() => done.forEach((x) => remove(x.id)))) }, 'Clear these')]));
  const lists = all('note').filter((n) => n.items?.some((i) => !i.done)).sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || (b.at ?? 0) - (a.at ?? 0));
  fill(side, h('header', {}, h('h2', {}, 'From your notes'), h('button.link', { onclick: () => editNote({ items: [] }) }, 'New list')), lists.length ? lists.slice(0, 8).map((n) => h('article', {}, h('button.open', { onclick: () => editNote(n) }, h('h3', {}, n.title || 'A list'), h('small.dim', {}, `${n.items.filter((i) => !i.done).length} left`)),
    h('ul.steps', { style: { '--c': 'var(--lamp)' } }, n.items.map((x, i) => [x, i]).filter(([x]) => !x.done).slice(0, 8).map(([x, i]) => h('li', {}, h('button.tick', { 'aria-pressed': 'false', 'aria-label': x.t, onclick: (e) => flip(n, i, e.currentTarget) }, icon('check')), h('span', {}, x.t)))))) : h('p.dim', {}, 'Checklists you keep in Notes gather here, to be ticked without opening them.'));
}
register('todo', { mount, draw, leave: () => { list = side = null; } });

/* ---------- one to-do, opened ---------- */
/** Keeps itself when closed, like a note. */
export function editTodo(x) {
  const t = today(), notes = all('note').filter((n) => n.id !== 'sticky' || n.id === x.note);
  let tag = x.tag ?? 'other', gone = false, star = Boolean(x.star);
  const text = h('input.title', { value: x.text, 'aria-label': 'What', maxLength: 500, autocomplete: 'off' }), date = h('input', { type: 'date', value: x.due ?? '', 'aria-label': 'Due' }), time = h('input', { type: 'time', value: x.time != null ? toHHMM(x.time) : '', 'aria-label': 'At' });
  const minutes = h('input', { type: 'number', min: 1, max: 1440, value: x.minutes ?? '', placeholder: '30', 'aria-label': 'Minutes', class: 'num2' }), body = h('textarea', { rows: 3, maxLength: 4000, placeholder: 'Links, page numbers, anything', 'aria-label': 'Details' }); body.value = x.notes ?? '';
  const REPEAT = { '': null, daily: { freq: 'daily', interval: 1 }, weekly: { freq: 'weekly', interval: 1 }, two: { freq: 'weekly', interval: 2 }, monthly: { freq: 'monthly', interval: 1 } }, was = !x.repeat ? '' : 'as is';
  const repeat = h('select', { 'aria-label': 'Repeat' }, [['', "Doesn't repeat"], x.repeat && ['as is', repeatText(x.repeat)], ['daily', 'Every day'], ['weekly', 'Every week'], ['two', 'Every 2 weeks'], ['monthly', 'Every month']].filter(Boolean).map(([v, n]) => h('option', { value: v, selected: v === was }, n)));
  const link = h('select', { 'aria-label': 'Its note' }, h('option', { value: '' }, 'No note'), notes.map((n) => h('option', { value: n.id, selected: n.id === x.note }, (n.title || n.body || 'A list').slice(0, 50))), h('option', { value: 'new' }, 'A new note'));
  const sat = addDays(t, (6 - dow(t) + 7) % 7 || 7), mon = addDays(t, (8 - dow(t)) % 7 || 7), chips = h('div.chips', {}, [['Today', t], ['Tomorrow', addDays(t, 1)], ['Saturday', sat], ['Next Monday', mon], ['No date', '']].map(([n, d]) => h('button', { type: 'button', 'data-d': d, onclick: () => { date.value = d; mark(); } }, n)));
  const mark = () => { chips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.d === date.value))); time.hidden = repeat.hidden = !date.value; };
  const tags = h('div.tags', { role: 'radiogroup', 'aria-label': 'Kind' }, Object.entries(TAGS).map(([k, v]) => h('button', { type: 'button', role: 'radio', 'data-tag': k, 'aria-checked': String(k === tag), style: { '--c': v.color }, onclick: () => { tag = k; tags.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.tag === k))); } }, h('i.dot'), v.name)));
  const steps = h('div.checks'), step = (s = { t: '', done: false }) => {
    const box = h('button.tick', { type: 'button', 'aria-label': 'Tick', 'aria-pressed': String(Boolean(s.done)), onclick: () => box.setAttribute('aria-pressed', String(box.getAttribute('aria-pressed') !== 'true')) }, icon('check'));
    const input = h('input', { value: s.t, maxLength: 200, 'aria-label': 'Step', placeholder: 'A smaller piece', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); const r = step(); el.after(r); r.querySelector('input').focus(); } if (e.key === 'Backspace' && !input.value) { e.preventDefault(); const p = el.previousElementSibling; el.remove(); p?.querySelector('input').focus(); } } }), el = h('div.check1', {}, box, input);
    return el;
  };
  steps.append(...(x.steps ?? []).map(step)); date.addEventListener('change', mark);
  const read = () => {
    const d = isDate(date.value) ? date.value : null, r = !d ? null : repeat.value === 'as is' ? x.repeat : REPEAT[repeat.value] && { ...REPEAT[repeat.value], ...(REPEAT[repeat.value].freq === 'weekly' ? { days: [dow(d)] } : {}) };
    return { text: text.value.trim() || x.text, tag, star, due: d, time: d ? toMin(time.value) : null, repeat: r ?? null, minutes: +minutes.value >= 1 ? Math.min(1440, Math.round(+minutes.value)) : null, notes: body.value.trim(), steps: [...steps.children].map((s) => ({ t: s.querySelector('input').value.trim(), done: s.querySelector('.tick').getAttribute('aria-pressed') === 'true' })).filter((s) => s.t), note: ['', 'new'].includes(link.value) ? null : link.value };
  };
  const first = JSON.stringify(read()), save = () => {
    if (gone || !get(x.id)) return; const v = read(), fresh = link.value === 'new';
    if (fresh) v.note = put('note', { title: v.text, body: '', items: [], pinned: false, at: Date.now() });
    if (JSON.stringify(v) !== first) patch(x.id, v);
    if (fresh) setTimeout(() => editNote(get(v.note)));
  };
  const now = () => ({ ...get(x.id), ...read() }), then = (fn) => () => { const v = now(); closeSheet(); fn({ ...v, id: x.id }); };
  mark();
  const starred = h('button.round.small.starbtn', { type: 'button', 'aria-label': 'Matters', title: 'Matters', 'aria-pressed': String(star), onclick: () => { star = !star; starred.setAttribute('aria-pressed', String(star)); } }, icon('star'));
  sheet(h('form.card.edit.todocard', { style: { '--c': colorOf(x) }, onsubmit: (e) => { e.preventDefault(); closeSheet(); } },
    h('header', {}, h('p.eyebrow', {}, 'Keeps itself'), starred, h('button.round', { type: 'button', 'aria-label': 'Close', onclick: closeSheet }, icon('close'))), text, chips, h('div.line', {}, date, time, repeat),
    steps, h('button.link.addstep', { type: 'button', onclick: () => { const r = step(); steps.append(r); r.querySelector('input').focus(); } }, 'Break it into pieces'),
    h('label.field', {}, h('span', {}, 'Details'), body), h('div.line', {}, h('label.check', {}, 'Takes', minutes, 'min'), link, x.note && get(x.note) && h('button.link', { type: 'button', onclick: () => { closeSheet(); editNote(get(x.note)); } }, 'Open note')), tags,
    h('div.row', {}, h('button.primary', { type: 'button', onclick: then(start) }, icon('play'), 'Start'), h('button', { type: 'button', onclick: then(schedule) }, 'Find it a time'), h('button.link.warn', { type: 'button', onclick: () => { gone = true; const undo = undoable(() => remove(x.id)); closeSheet(); toast('Gone.', undo); } }, 'Delete'))),
  { label: 'To do', onclose: save });
}
