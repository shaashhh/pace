import { closeSheet, embers, fill, h, icon, sheet, toast } from './ui.js';
import { all, get, patch, put, remove, undoable } from './store.js';
import { openWindow, register } from './nav.js';
import { addBox, row as todoRow, todos } from './todo.js';
import { topOf } from './tasks.js';
import { today } from './time.js';

let grid, dump, find;
const notes = () => all('note').sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || (b.at ?? 0) - (a.at ?? 0));
export const flip = (n, i, from) => { const items = n.items.map((x, j) => (j === i ? { ...x, done: !x.done } : x)); if (items[i].done) embers(from); patch(n.id, { items }); };

function mount(el, bar) {
  find = h('input', { type: 'search', placeholder: 'Find', 'aria-label': 'Find a note', oninput: () => draw() });
  bar.append(h('h1', { id: 'title' }, h('strong', {}, 'Notes')), h('button.pillbtn', { onclick: () => editNote() }, icon('plus'), 'Note'), h('button.pillbtn', { onclick: () => editNote({ items: [] }) }, icon('plus'), 'List'), find);
  el.append(h('div.notesgrid', {}, h('section.dumpcol', {}, h('header', {}, h('h2', {}, 'To do'), h('button.link', { onclick: () => openWindow('todo') }, 'Open')), addBox({ hint: 'Whatever is in your head' }), dump = h('div.stacked')), grid = h('div.cards')));
}
function draw() {
  if (!grid) return;
  const open_ = todos().filter((x) => !x.done), q = find.value.trim().toLowerCase();
  fill(dump, open_.length ? topOf(open_, today(), 9).map((x) => todoRow(x, true)) : h('p.empty', {}, 'Empty head. Rare. Enjoy it.'), open_.length > 9 && h('button.link', { onclick: () => openWindow('todo') }, `${open_.length - 9} more`));
  const list = notes().filter((n) => !q || JSON.stringify([n.title, n.body, n.items]).toLowerCase().includes(q));
  fill(grid, ...(list.length ? list.map((n) => {
    const left = (n.items ?? []).filter((x) => !x.done).length, mine = open_.filter((x) => x.note === n.id).length;
    return h('article.note', { class: n.pinned ? 'pinned' : '' },
      h('button.open', { 'aria-label': `Open ${n.title || 'note'}`, onclick: () => editNote(n) }, n.title && h('h3', {}, n.title), n.body && h('p', {}, n.body.slice(0, 420))),
      n.items?.length > 0 && h('ul', {}, n.items.slice(0, 12).map((x, i) => h('li', { class: x.done ? 'done' : '' }, h('button.tick', { 'aria-pressed': String(x.done), 'aria-label': x.t, onclick: (e) => flip(n, i, e.currentTarget) }, icon('check')), h('span', {}, x.t)))),
      n.items?.length > 0 && h('small.dim', {}, left ? `${left} left` : 'All done'), mine > 0 && h('small.dim.mine', {}, icon('todo'), `${mine} to do`),
      h('button.round.small.pinbtn', { 'aria-label': n.pinned ? 'Unpin' : 'Pin', 'aria-pressed': String(Boolean(n.pinned)), onclick: () => patch(n.id, { pinned: !n.pinned }) }, icon('pin')));
  }) : [h('div.blank', {}, h('h2', {}, q ? 'Nothing by that name.' : 'No notes yet.'), h('p.dim', {}, q ? 'Try fewer letters.' : 'Formulas, packing lists, the thing someone said. Or tell me: "make a list for exam day: pens, calculator, ID card".'))]));
}

export function editNote(n = {}) {
  const old = n.id ? n : null;
  const title = h('input.title', { value: n.title ?? '', placeholder: 'Title', 'aria-label': 'Title', maxLength: 120, autocomplete: 'off' });
  const body = h('textarea.body', { rows: n.items ? 2 : 9, maxLength: 8000, placeholder: 'Write', 'aria-label': 'Note' });
  body.value = n.body ?? '';
  const rows = h('div.checks'), row = (x = { t: '', done: false }) => {
    const box = h('button.tick', { type: 'button', 'aria-label': 'Tick', 'aria-pressed': String(x.done), onclick: () => box.setAttribute('aria-pressed', String(box.getAttribute('aria-pressed') !== 'true')) }, icon('check'));
    const input = h('input', { value: x.t, maxLength: 300, 'aria-label': 'Item', placeholder: 'Item', onkeydown: (e) => {
      if (e.key === 'Enter') { e.preventDefault(); const r = row(); el.after(r); r.querySelector('input').focus(); }
      if (e.key === 'Backspace' && !input.value && rows.children.length > 1) { e.preventDefault(); const p = el.previousElementSibling ?? el.nextElementSibling; el.remove(); p.querySelector('input').focus(); }
    } });
    const el = h('div.check1', {}, box, input);
    return el;
  };
  if (n.items) rows.append(...(n.items.length ? n.items.map(row) : [row()]));
  let gone = false;
  const read = () => ({ title: title.value.trim(), body: body.value.trim(), items: [...rows.children].map((r) => ({ t: r.querySelector('input').value.trim(), done: r.querySelector('.tick').getAttribute('aria-pressed') === 'true' })).filter((x) => x.t) });
  const save = () => { // closing keeps it; there is nothing to forget to press
    if (gone) return;
    const v = read();
    if (!v.title && !v.body && !v.items.length) return;
    if (!old) put('note', { ...v, pinned: false, at: Date.now() });
    else if (JSON.stringify(v) !== JSON.stringify({ title: old.title ?? '', body: old.body ?? '', items: old.items ?? [] }) && get(old.id)) patch(old.id, { ...v, at: Date.now() });
  };
  sheet(h('form.card.edit', { onsubmit: (e) => { e.preventDefault(); closeSheet(); } },
    h('header', {}, h('p.eyebrow', {}, 'Keeps itself'), h('button.round', { type: 'button', 'aria-label': 'Close', onclick: closeSheet }, icon('close'))), title, body, rows, old && h('section.notetodo', {}, h('h3', {}, 'To do about this'), todos().filter((x) => x.note === old.id && !x.done).map((x) => todoRow(x, true)), addBox({ extra: { note: old.id }, label: 'A to-do about this', hint: 'Something this needs. "revise by friday"' })),
    h('div.row', {}, h('button', { type: 'button', onclick: () => { const r = row(); rows.append(r); r.querySelector('input').focus(); } }, icon('plus'), 'Checklist item'), old && h('button.link.warn', { type: 'button', onclick: () => { gone = true; const undo = undoable(() => remove(old.id)); closeSheet(); toast('Gone.', undo); } }, 'Delete'))),
  { label: 'Note', wide: true, onclose: save });
  if (!old) (n.items ? title : body).focus();
}
register('notes', { mount, draw, leave: () => { grid = null; } });
