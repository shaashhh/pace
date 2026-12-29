// What colour a thing has, and everything for choosing one.
// Its own colour wins, then its subject's, then its kind's.
import { closeSheet, fill, h, icon, menu, sheet, toast } from './ui.js';
import { all, get, patch, put, remove, undoable, version } from './store.js';
import { readable, SHADES, subjectIn, subjectName, TAGS } from './tags.js';

let seen = -1, list = [], found = new Map();
function fresh() { if (seen !== version()) { seen = version(); list = all('subject').sort((a, b) => a.name.localeCompare(b.name)); found = new Map(); } }
export function subjects(tag) { fresh(); return tag ? list.filter((s) => s.tag === tag) : list; }
/** x.subject: an id chosen by hand, '' for none, or nothing: then the name decides. */
export function subjectOf(x) {
  fresh(); if (!x || x.subject === '') return null;
  const own = x.subject && list.find((s) => s.id === x.subject); if (own) return own;
  const name = x.title ?? x.name ?? x.text ?? '', key = `${x.tag}|${name}`;
  if (!found.has(key)) found.set(key, subjectIn(list, name, x.tag)); return found.get(key);
}
export const colorOf = (x) => readable(x?.color) ?? readable(subjectOf(x)?.color) ?? (TAGS[x?.tag] ?? TAGS.other).color;
/** "Study" or "Study, Thermo". */
export const kindName = (x) => { const s = subjectOf(x), k = (TAGS[x.tag] ?? TAGS.other).name; return s ? `${k}, ${s.name}` : k; };

/** Makes a subject, or gives the one with this name a new colour. */
export function paintEvery(name, tag, color) {
  const old = subjects().find((s) => s.name.toLowerCase() === name.toLowerCase());
  if (old) { patch(old.id, { color, ...(old.tag === tag || tag === 'exam' ? {} : { tag }) }); return old.id; }
  return put('subject', { name, tag, color, at: Date.now() });
}

/** Swatches: this kind's family, and behind the last button all the others and any colour at all. */
export function swatches({ tag, color, pick, open = false }) {
  const dot = (c, name) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(c === color), 'aria-label': name, title: name, style: { '--c': c }, onclick: () => pick(c) }, h('i')), WHAT = ['', ', a neighbour', ', another neighbour', ', pale', ', deep', ', dusty'];
  const row = (k) => h('div.dots8', {}, SHADES[k].map((c, i) => dot(c, `${TAGS[k].name}${WHAT[i]}`))), mine = SHADES[tag] ?? SHADES.other, odd = color && !mine.includes(color);
  const any = h('input', { type: 'color', value: color ?? mine[0], 'aria-label': 'Any colour', onchange: (e) => pick(readable(e.target.value)) });
  const rest = h('div.allshades', { hidden: !open }, Object.keys(TAGS).filter((k) => k !== tag).map(row), h('label.anycolor', {}, any, 'Any colour'));
  return h('div.swatches', { role: 'radiogroup', 'aria-label': 'Colour' }, h('div.line', {}, row(TAGS[tag] ? tag : 'other'), odd && dot(color, 'The colour it has'), h('button.link', { type: 'button', 'aria-expanded': String(open), onclick: (e) => { rest.hidden = !rest.hidden; e.currentTarget.setAttribute('aria-expanded', String(!rest.hidden)); e.currentTarget.textContent = rest.hidden ? 'More' : 'Fewer'; } }, open ? 'Fewer' : 'More')), rest);
}

/**
 * The colour part of a form. Holds what was chosen until the form is saved.
 * title(): the name as typed. onpaint(color): show it.
 */
export function colorField({ tag, color = null, subject, title, onpaint }) {
  const el = h('div.colorfield'); let every = false, name = null, open = false;
  const x = () => ({ tag, color, subject, title: title() });
  const paint = () => {
    const now = colorOf(x()), s = subjectOf(x()), mine = subjects(tag), guess = name ?? s?.name ?? subjectName(title());
    onpaint(now);
    fill(el, mine.length > 0 && h('div.subjects', { role: 'group', 'aria-label': 'Subject' }, mine.map((q) => h('button', { type: 'button', 'aria-pressed': String(s?.id === q.id), style: { '--c': readable(q.color) ?? TAGS[tag].color }, onclick: () => { subject = s?.id === q.id ? '' : q.id; color = null; every = false; paint(); } }, h('i.dot'), q.name))),
      swatches({ tag, color: now, open, pick: (c) => { color = c; open = !el.querySelector('.allshades').hidden; paint(); } }),
      color && h('div.every', {}, h('label.check', {}, h('input', { type: 'checkbox', checked: every, onchange: (e) => { every = e.target.checked; } }), 'Every block called'), h('input', { value: guess, maxLength: 40, 'aria-label': 'Called', placeholder: 'a word in the name', oninput: (e) => { name = e.target.value; }, onfocus: () => { every = true; el.querySelector('.every input[type=checkbox]').checked = true; } })));
  };
  return { el, paint,
    setTag(k) { if (k !== tag) { tag = k; color = null; subject = undefined; every = false; } paint(); },
    /** The name changed: the subject may have too. Leaves a field alone while somebody types in it. */
    renamed() { if (el.contains(document.activeElement)) return; paint(); },
    /** What to write on the block. Call inside undoable(): it may make a subject as well. */
    save() {
      const word = (name ?? subjectOf(x())?.name ?? subjectName(title())).trim();
      if (every && color && word) { const id = paintEvery(word, tag, color); return { color: null, subject: subjectIn([{ id, name: word, tag }], title(), tag) ? undefined : id }; }
      return { color, subject };
    } };
}

/** Kind and colour in a small menu, straight on a block. Also offers it to the others with the same name. */
export function colorMenu(ev, id, shut) {
  const set = (what, said) => { shut(); const word = subjectOf(ev)?.name ?? subjectName(ev.title); toast(said, undoable(() => patch(id, what)), null, what.color && word ? [[`Every ${word}`, () => toast(`Every ${word} block.`, undoable(() => { paintEvery(word, ev.tag, what.color); patch(id, { color: null }); }))]] : []); };
  return h('div.colormenu', {}, h('div.dots8', { role: 'group', 'aria-label': 'Kind' }, Object.entries(TAGS).map(([k, t]) => h('button', { title: t.name, 'aria-label': t.name, 'aria-pressed': String(ev.tag === k), style: { '--c': t.color }, onclick: () => set({ tag: k, color: null, subject: null }, `${t.name}.`) }, h('i')))), h('p.dim', {}, `Shades of ${(TAGS[ev.tag] ?? TAGS.other).name}`), swatches({ tag: ev.tag, color: colorOf(ev), pick: (c) => set({ color: c }, 'Just this one.') }));
}
export function openColors(ev, id, at) { const m = menu(at, [colorMenu(ev, id, () => m.shut())]); return m; }

/** All subjects in one place. */
export function editSubjects() {
  const card = h('div.card.subjectcard'); let open = null;
  const paint = () => {
    const l = subjects(), row = (s) => h('div.subj', { style: { '--c': readable(s.color) ?? TAGS.other.color } }, h('button.round.small', { 'aria-label': `Colour of ${s.name}`, 'aria-expanded': String(open === s.id), onclick: () => { open = open === s.id ? null : s.id; paint(); } }, h('i.dot')),
      h('input', { value: s.name, maxLength: 40, 'aria-label': 'Name', onchange: (e) => { const v = e.target.value.trim(); if (v) patch(s.id, { name: v }); else e.target.value = s.name; } }),
      h('select', { 'aria-label': `Kind of ${s.name}`, onchange: (e) => { patch(s.id, { tag: e.target.value }); paint(); } }, Object.entries(TAGS).map(([k, t]) => h('option', { value: k, selected: s.tag === k }, t.name))),
      h('button.round.small', { 'aria-label': `Remove ${s.name}`, onclick: () => { const undo = undoable(() => remove(s.id)); paint(); toast(`${s.name} is gone. Its blocks stay.`, () => { undo(); if (card.isConnected) paint(); }); } }, icon('close')), open === s.id && swatches({ tag: s.tag, color: s.color, pick: (c) => { patch(s.id, { color: c }); paint(); } }));
    const add = h('input', { placeholder: 'Statistics, Leg day, Family...', 'aria-label': 'New subject', maxLength: 40, enterkeyhint: 'done' }), kind = h('select', { 'aria-label': 'Its kind' }, Object.entries(TAGS).map(([k, t]) => h('option', { value: k, selected: k === 'study' }, t.name)));
    fill(card, h('header', {}, h('h2', {}, 'Subjects'), h('button.round', { 'aria-label': 'Close', onclick: closeSheet }, icon('close'))), h('p.dim', {}, 'A word and a colour. Every block with the word in its name takes the colour, old ones too.'), l.map(row),
      h('form.line', { onsubmit: (e) => { e.preventDefault(); const v = add.value.trim(); if (!v) return; const used = new Set(subjects().map((s) => s.color)); open = paintEvery(v, kind.value, SHADES[kind.value].find((c, i) => i && !used.has(c)) ?? SHADES[kind.value][0]); paint(); } }, add, kind, h('button', {}, 'Add')));
  };
  paint(); sheet(card, { label: 'Subjects' });
}
/** The subjects as switches, to stand under the kinds. */
export const subjectList = (hide, toggle) => { const l = subjects(); return l.length > 0 && h('div.kinds.subs', {}, l.map((s) => h('button', { 'aria-pressed': String(!hide.has(`s:${s.id}`)), style: { '--c': colorOf({ tag: s.tag, color: s.color }) }, onclick: () => toggle(`s:${s.id}`) }, h('i'), h('span', {}, s.name)))); };
