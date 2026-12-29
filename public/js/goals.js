// What you are actually after, cut into steps small enough to do.
import { closeSheet, embers, fill, h, icon, narrow, sheet, svg, toast } from './ui.js';
import { all, get, patch, put, remove, undoable } from './store.js';
import { goals, habits, isDone, measureNow, nextStep, progress, slots, still } from './plan.js';
import { addDays, clock, dayLabel, diffDays, today, isDate } from './time.js';
import { face, guessTag, TAGS } from './tags.js';
import { colorOf } from './colors.js';
import { openTalk, send } from './talk.js';
import { startFocus } from './focus.js';
import { openWindow, register } from './nav.js';

const color = (g) => colorOf(g);
export function ring(v, size = 74, inside = null) {
  const R = 42, C = 2 * Math.PI * R;
  return h('div.gring', { style: { width: size + 'px', height: size + 'px' } }, svg('svg', { viewBox: '0 0 100 100' }, svg('circle', { cx: 50, cy: 50, r: R, class: 'back' }), v > 0 && svg('circle', { cx: 50, cy: 50, r: R, class: 'fill', 'stroke-dasharray': `${v * C} ${C}` })), h('span', {}, inside ?? `${Math.round(v * 100)}%`));
}
export function tickStep(g, i, from) {
  const steps = g.steps.map((s, j) => (j === i ? { ...s, done: !s.done } : s)), on = steps[i].done;
  const undo = undoable(() => patch(g.id, { steps, moved: Date.now() }));
  if (!on) return;
  embers(from, color(g));
  const next = steps.find((s) => !s.done);
  toast(next ? `Done. Next: ${next.t}` : `That was the last step of ${g.title}. Look at that.`, undo);
}
export const startStep = (g) => { const s = nextStep(g); startFocus({ title: s ? s.t : g.title, tag: g.tag, step: s ? `${s.t}. Just the first bit.` : 'The smallest piece of this.', guess: 25, date: today() }); };
const stuck = (g) => { const n = still(g); return n < 3 ? '' : n < 6 ? `Quiet for ${n} days. One small step?` : `Quiet for ${n} days. Still want this one? It's fine if not.`; };

let root; const opened = new Set();
function mount(el, bar) {
  bar.append(h('h1', { id: 'title' }, h('strong', {}, 'Goals')), h('button.pillbtn', { onclick: () => editGoal() }, icon('plus'), 'New goal'));
  el.append(root = h('div.goals'));
}
function draw() {
  if (!root) return;
  const list = goals();
  if (!list.length) return fill(root, h('div.blank.glass', {}, h('h2', {}, 'What do you want?'), h('p.dim', {}, 'Not what you should want. Say it badly, we can fix it later.'), ['Actually learn my course', 'Scroll less', 'Get fit', 'Enjoy my own life'].map((s) => h('button.sample', { onclick: () => editGoal({ title: s }) }, s))));
  fill(root, list.map((g) => {
    const m = g.measure, now = m && measureNow(m), next = nextStep(g), left = g.by ? diffDays(today(), g.by) : null, linked = (g.habits ?? []).map(get).filter((x) => x && !x.gone), week = Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6)), warn = !g.done && stuck(g);
    return h('article.goal.glass', { class: g.done ? 'reached' : '', style: { '--c': color(g) } },
      h('header', {}, h('span.face', {}, face(g)), h('button.about', { onclick: () => editGoal(g) }, h('h2', {}, g.title), g.why && h('p', {}, g.why)), ring(progress(g))),
      m && h('div.measure', {}, h('span', {}, `${m.start}${m.unit}`), h('div.meter', {}, h('i', { style: { width: `${progress(g) * 100}%` } })), h('span', {}, `${m.target}${m.unit}`), h('b', {}, `${now}${m.unit} ${m.from ? 'lately' : 'now'}`), !m.from && h('button.link', { onclick: () => askNow(g) }, 'Update')),
      g.steps?.length > 0 && h('ul.steps', {}, g.steps.map((s, i) => ({ s, i })).filter(({ s }) => (narrow() && !opened.has(g.id) ? s === next : !s.done || g.steps.length <= 7)).map(({ s, i }) => h('li', { class: `${s.done ? 'done' : ''} ${s === next ? 'next' : ''}` }, h('button.tick', { 'aria-pressed': String(s.done), 'aria-label': s.t, onclick: (e) => tickStep(g, i, e.currentTarget) }, icon('check')), h('span', {}, s.t), s.by && !s.done && h('small', {}, dayLabel(s.by))))),
      narrow() && g.steps?.length > 1 && h('button.link.allsteps', { onclick: () => { opened.has(g.id) ? opened.delete(g.id) : opened.add(g.id); draw(); } }, opened.has(g.id) ? 'Fewer' : `All ${g.steps.length} steps`),
      linked.length > 0 && h('div.linked', {}, linked.map((x) => h('div', {}, h('span', {}, `${face(x)} ${x.name}`), h('div', {}, week.map((d) => h('i', { class: isDone(x, d) ? 'on' : '' })))))),
      warn && h('p.stuck', {}, warn),
      h('footer', {}, !g.done && h('button.primary', { onclick: () => startStep(g) }, icon('play'), next ? 'Start next step' : 'Start'), !g.done && h('button', { onclick: () => { openTalk(); send(`Help me plan my goal "${g.title}". Look at what is done, then give me the next few small steps and a time for the first one.`); } }, 'Plan it with me'), left != null && !g.done && h('small', {}, left < 0 ? `Was due ${dayLabel(g.by)}` : left === 0 ? 'Today' : `${left} days left`)));
  }));
}
function askNow(g) {
  const v = h('input', { type: 'number', step: 'any', value: String(g.measure.now), 'aria-label': 'Where it is now', class: 'num2' });
  sheet(h('form.card', { onsubmit: (e) => { e.preventDefault(); if (v.value === '') return; const undo = undoable(() => patch(g.id, { measure: { ...g.measure, now: +v.value }, moved: Date.now() })); closeSheet(); toast('Updated.', undo); } }, h('h2', {}, 'Where is it now?'), h('div.line', {}, v, h('span.dim', {}, g.measure.unit)), h('div.row', {}, h('button.primary', {}, 'Save'))), { label: 'Update goal' });
  v.focus();
}

export function editGoal(g = {}) {
  const old = g.id ? g : null, picked = new Set(g.habits ?? []);
  let tag = g.tag ?? guessTag(g.title ?? ''), touched = Boolean(old);
  const title = h('input.title', { value: g.title ?? '', placeholder: 'I want to', 'aria-label': 'Goal', maxLength: 100, autocomplete: 'off' }), em = h('input.emo', { value: g.emoji ?? '', placeholder: face({ title: g.title, tag }), 'aria-label': 'Emoji', maxLength: 8 });
  const why = h('input', { value: g.why ?? '', placeholder: 'Because', maxLength: 300 }), by = h('input', { type: 'date', value: g.by ?? '', 'aria-label': 'By' });
  const rows = h('div.checks'), row = (s = { t: '', done: false, by: null }) => { const i = h('input', { value: s.t, maxLength: 200, placeholder: 'A step you could do in one sitting', 'aria-label': 'Step', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); const r = row(); el.after(r); r.querySelector('input').focus(); } } }), el = h('div.check1', {}, h('i.dot'), i, h('button.round.small', { type: 'button', 'aria-label': 'Remove step', onclick: () => el.remove() }, icon('close'))); el.was = s; return el; };
  rows.append(...(g.steps?.length ? g.steps : [undefined]).map((s) => row(s)));
  const m = g.measure, from = h('select', { 'aria-label': 'Measured by' }, [['', 'Steps only'], ['screen', 'My screen time'], ['sleep', 'My sleep'], ['study', 'Hours studied a day'], ['own', 'A number I update']].map(([v, t]) => h('option', { value: v }, t)));
  from.value = !m ? '' : m.from ?? 'own';
  const a = h('input.num2', { type: 'number', step: 'any', value: m ? String(m.start) : '', 'aria-label': 'From' }), z = h('input.num2', { type: 'number', step: 'any', value: m ? String(m.target) : '', 'aria-label': 'To' }), unit = h('input.num2', { value: m?.unit ?? '', placeholder: 'kg', maxLength: 20, 'aria-label': 'Unit' }), nums = h('div.line', {}, 'from', a, 'to', z, unit);
  const shape = () => { nums.hidden = !from.value; unit.hidden = from.value !== 'own'; }; from.addEventListener('change', shape); shape();
  const tags = h('div.tags', { role: 'radiogroup', 'aria-label': 'Colour' }), paint = () => fill(tags, Object.entries(TAGS).map(([k, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(tag === k), style: { '--c': t.color }, onclick: () => { tag = k; touched = true; paint(); } }, h('i.dot'), t.name))); paint();
  title.addEventListener('input', () => { em.placeholder = face({ title: title.value, tag }); if (!touched) { tag = guessTag(title.value); paint(); } });
  const link = h('div.chips', {}, habits().map((x) => h('button', { type: 'button', 'aria-pressed': String(picked.has(x.id)), onclick: (e) => { picked.has(x.id) ? picked.delete(x.id) : picked.add(x.id); e.currentTarget.setAttribute('aria-pressed', String(picked.has(x.id))); } }, `${face(x)} ${x.name}`)));
  sheet(h('form.card.edit', { onsubmit: (e) => {
    e.preventDefault(); if (!title.value.trim()) return title.focus();
    const steps = [...rows.children].map((r) => ({ ...r.was, t: r.querySelector('input').value.trim() })).filter((s) => s.t), okm = from.value && a.value !== '' && z.value !== '' && +a.value !== +z.value;
    const set = { title: title.value.trim(), emoji: em.value.trim(), why: why.value.trim(), by: isDate(by.value) ? by.value : null, tag, steps, habits: [...picked], measure: okm ? { start: +a.value, target: +z.value, now: m?.now ?? +a.value, unit: from.value === 'own' ? unit.value.trim() : 'h', ...(from.value !== 'own' ? { from: from.value } : {}) } : null };
    const undo = undoable(() => (old ? patch(old.id, set) : put('goal', { ...set, done: false, at: Date.now(), moved: Date.now() })));
    closeSheet(); toast(old ? 'Saved.' : 'It exists now. That is step zero.', undo);
  } }, h('header', {}, h('p.eyebrow', {}, old ? 'Goal' : 'New goal'), h('button.round', { type: 'button', 'aria-label': 'Close', onclick: closeSheet }, icon('close'))),
  h('div.titled', {}, em, title), h('label.field', {}, h('span', {}, 'Why'), why), tags, h('div.field', {}, h('span', {}, 'Steps, smallest first'), rows, h('button.link', { type: 'button', onclick: () => { const r = row(); rows.append(r); r.querySelector('input').focus(); } }, 'Another step')),
  h('div.field', {}, h('span', {}, 'How will you know?'), from, nums), link.children.length > 0 && h('div.field', {}, h('span', {}, 'Habits that feed it'), link), h('label.field', {}, h('span', {}, 'By (leave empty for no rush)'), by),
  h('div.row.end', {}, old && h('button.link.warn', { type: 'button', onclick: () => { const undo = undoable(() => remove(old.id)); closeSheet(); toast('Let go.', undo); } }, 'Delete'),
    old && h('button.link', { type: 'button', onclick: () => { const undo = undoable(() => patch(old.id, { done: !old.done, moved: Date.now() })); closeSheet(); if (!old.done) embers(document.querySelector('.goal') ?? document.body); toast(old.done ? 'Back on.' : `${old.title}. Reached. Sit with that for a second.`, undo); } }, old.done ? 'Not reached yet' : 'Reached it'),
    old && h('button.link', { type: 'button', onclick: () => { closeSheet(); toMap(old); } }, 'Put on the map'), h('button.primary', {}, 'Save'))), { label: 'Goal', wide: true });
  if (!old) title.focus();
}
function toMap(g) {
  if (all('node').some((n) => n.title === g.title)) { openWindow('graph'); return toast('Already on the map.'); }
  const undo = undoable(() => { const id = put('node', { title: g.title, weight: 5, tag: g.tag, note: g.why ?? '', done: false, at: Date.now() }); (g.steps ?? []).filter((s) => !s.done).slice(0, 6).forEach((s) => put('link', { a: id, b: put('node', { title: s.t, weight: 2, tag: g.tag, note: '', done: false, at: Date.now() }) })); });
  openWindow('graph'); toast('On the map, steps and all.', undo);
}
export function giveTime(g) {
  const s = nextStep(g), [x] = slots(30, 1); if (!x) return toast('Nothing free this week.');
  toast(`${dayLabel(x.date)} at ${clock(x.start)}.`, undoable(() => put('event', { title: s?.t ?? g.title, date: x.date, start: x.start, dur: 30, days: 1, tag: g.tag, self: true, step: '', notes: '', repeat: null })));
}
register('goals', { mount, draw, leave: () => { root = null; } });
