import { closeSheet, embers, fill, h, icon, narrow, sheet, svg, toast } from './ui.js';
import { patch, put, undoable } from './store.js';
import { count, habitDays, habits, isDone, isOn, setMark, since, streak } from './plan.js';
import { addDays, clock, dayLabel, DAY_NAMES, feltDay, parts, toHHMM, toMin } from './time.js';
import { guessTag, TAGS } from './tags.js';
import { donut, figure, hideTip, line, tipped } from './charts.js';
import { register } from './nav.js';

const color = (x) => (TAGS[x.tag] ?? TAGS.other).color;

/** One tap adds one. When it is full, a tap clears it. */
export function tick(x, date, from) {
  const n = count(x, date), goal = x.target || 1, next = n >= goal ? 0 : n + 1;
  const undo = undoable(() => setMark(x, date, next));
  if (next < goal) { if (!next) toast('Cleared.', undo); return; }
  embers(from, color(x));
  const s = streak(x, date), left = habits().filter((y) => isOn(y, date) && !isDone(y, date)).length;
  toast(!left && date === feltDay() ? 'That was the last one. Stop there.' : s.n > 2 ? `${x.name}. ${s.n} in a row${s.slips ? ', slips and all' : ''}.` : `${x.name}. Done.`, undo);
}
/** The round button: fills as you go. */
export function ringButton(x, date, size = 46) {
  const n = count(x, date), goal = x.target || 1, R = 20, C = 2 * Math.PI * R;
  return h('button.ringbtn', { class: n >= goal ? 'full' : '', style: { '--c': color(x), width: size + 'px', height: size + 'px' }, 'aria-pressed': String(n >= goal), 'aria-label': `${x.name}, ${dayLabel(date)}: ${n} of ${goal}`, onclick: (e) => tick(x, date, e.currentTarget) },
    svg('svg', { viewBox: '0 0 48 48' }, svg('circle', { cx: 24, cy: 24, r: R, class: 'back' }), n > 0 && svg('circle', { cx: 24, cy: 24, r: R, class: 'fill', 'stroke-dasharray': `${Math.min(1, n / goal) * C} ${C}` })),
    n >= goal ? icon('check') : goal > 1 ? h('span', {}, String(n)) : null);
}

let list, side, days = 30;
function mount(el, bar) {
  bar.append(h('h1', { id: 'title' }, h('strong', {}, 'Habits')), h('button.pillbtn', { onclick: () => editHabit() }, icon('plus'), 'New habit'));
  el.append(h('div.habitgrid', {}, list = h('div.habitlist'), side = h('div.charts')));
}
function draw() {
  if (!list) return;
  const all = habits(), t = feltDay(), week = Array.from({ length: narrow() ? 7 : 14 }, (_, i) => addDays(t, i - (narrow() ? 6 : 13)));
  if (!all.length) {
    fill(list, h('div.blank', {}, h('h2', {}, 'Nothing to repeat yet.'), h('p.dim', {}, 'Pick one. Make it so small it feels silly. One is plenty.'),
      ['Read 2 pages', 'Phone out of reach at 11pm', 'Glass of water', 'Walk 5 minutes', 'One past question'].map((s) => h('button.sample', { onclick: () => editHabit({ name: s }) }, s))));
    side.replaceChildren(); return;
  }
  fill(list, ...all.map((x) => {
    const s = streak(x), due = isOn(x, t), from = since(x);
    return h('article.habit', { class: due ? '' : 'rest', style: { '--c': color(x) } }, ringButton(x, t, 54),
      h('button.about', { onclick: () => editHabit(x) }, h('b', {}, x.name), h('small', {}, [!due ? 'Rest day' : x.target > 1 ? `${count(x, t)} of ${x.target} ${x.unit || ''}`.trim() : '', x.time != null ? clock(x.time) : ''].filter(Boolean).join(', ') || (isDone(x, t) ? 'Done today' : x.step || 'Not yet today'))),
      h('div.streak', {}, h('b', {}, String(s.n)), h('small', {}, s.slips ? `streak, ${s.slips} slip${s.slips > 1 ? 's' : ''}` : s.n === 1 ? 'day' : 'in a row')),
      h('div.dots14', {}, week.map((d) => { const on = isOn(x, d), done = isDone(x, d), part = !done && count(x, d) > 0; return h('button', { class: `${done ? 'done' : part ? 'part' : ''} ${on ? '' : 'off'} ${d === t ? 'now' : ''} ${d < from && !done ? 'before' : ''}`, 'aria-label': `${x.name}, ${dayLabel(d)}, ${done ? 'done' : 'not done'}`, onclick: (e) => tick(x, d, e.currentTarget), ...tipped(done ? 'Done' : part ? `${count(x, d)} of ${x.target}` : on ? 'Not done' : 'Rest day', dayLabel(d)) }, h('i')); })));
  }));
  const data = habitDays(all, days), due = data.reduce((n, d) => n + d.due, 0), done = data.reduce((n, d) => n + d.done, 0), short = (d) => `${parts(d).d}/${parts(d).m}`;
  fill(side, 
    h('div.seg', { role: 'group', 'aria-label': 'Range' }, [7, 30, 90].map((n) => h('button', { 'aria-pressed': String(days === n), onclick: () => { days = n; draw(); } }, `${n} days`))),
    figure('Done and missed', null, donut([{ label: 'Done', value: done, color: 'var(--lamp)' }, { label: 'Missed', value: due - done, color: '#3a3a3e' }], due ? `${Math.round((done / due) * 100)}%` : '0%', 'done')),
    figure('Day by day', 'Share of that day’s habits you did.', line(data.map((d) => ({ label: short(d.date), value: d.share, tip: `${dayLabel(d.date)}, ${d.done} of ${d.due}` })), { fmt: (v) => `${Math.round(v * 100)}%`, ticks: [0, 0.5, 1], name: 'Share of habits done each day', w: 520 }), ['Day', 'Done', 'Due'], data.filter((d) => d.due).reverse().map((d) => [dayLabel(d.date), d.done, d.due])),
    figure('Which ones stick', `Last ${days} days.`, h('div.sticks', {}, all.map((x) => { const one = habitDays([x], days), a = one.reduce((n, d) => n + d.due, 0), b = one.reduce((n, d) => n + d.done, 0); return h('div', {}, h('span', {}, x.name), h('div.meter', {}, h('i', { style: { width: `${a ? (b / a) * 100 : 0}%`, background: color(x) } })), h('b', {}, a ? `${Math.round((b / a) * 100)}%` : 'new')); }))));
}

export function editHabit(x) {
  const old = x?.id ? x : null, picked = new Set(x?.days ?? []);
  const guess = (v) => { const g = guessTag(v); return ['other', 'exam', 'class'].includes(g) ? 'life' : g; };
  let tag = x?.tag ?? guess(x?.name ?? ''), touched = Boolean(old);
  const name = h('input.title', { value: x?.name ?? '', placeholder: 'Small and silly', 'aria-label': 'Name', maxLength: 80, autocomplete: 'off' });
  const target = h('input', { type: 'number', min: 1, max: 999, value: String(x?.target ?? 1), 'aria-label': 'How many', class: 'num2' }), unit = h('input', { value: x?.unit ?? '', placeholder: 'times', maxLength: 20, 'aria-label': 'Of what' });
  const time = h('input', { type: 'time', value: x?.time != null ? toHHMM(x.time) : '', 'aria-label': 'Nudge at' }), step = h('input', { value: x?.step ?? '', placeholder: 'The version for a terrible day', maxLength: 200 });
  const paint = () => tags.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.tag === tag)));
  const tags = h('div.tags', { role: 'radiogroup', 'aria-label': 'Colour' }, Object.entries(TAGS).filter(([k]) => !['exam', 'class'].includes(k)).map(([k, t]) => h('button', { type: 'button', role: 'radio', 'data-tag': k, style: { '--c': t.color }, onclick: () => { tag = k; touched = true; paint(); } }, h('i.dot'), t.name)));
  name.addEventListener('input', () => { if (!touched) { tag = guess(name.value); paint(); } });
  const wd = h('div.wdays', {}, [1, 2, 3, 4, 5, 6, 0].map((d) => h('button', { type: 'button', 'aria-pressed': String(!picked.size || picked.has(d)), 'aria-label': DAY_NAMES[d], onclick: () => {
    if (!picked.size) [0, 1, 2, 3, 4, 5, 6].forEach((k) => picked.add(k));
    picked.has(d) ? picked.size > 1 && picked.delete(d) : picked.add(d);
    [1, 2, 3, 4, 5, 6, 0].forEach((k, i) => wd.children[i].setAttribute('aria-pressed', String(picked.has(k))));
  } }, DAY_NAMES[d][0])));
  const form = h('form.card.edit', { onsubmit: (e) => {
    e.preventDefault();
    if (!name.value.trim()) return name.focus();
    const set = { name: name.value.trim(), tag, days: picked.size % 7 ? [...picked].sort() : [], target: Math.max(1, Math.min(999, Math.round(+target.value) || 1)), unit: unit.value.trim(), time: toMin(time.value), step: step.value.trim() };
    const undo = undoable(() => (old ? patch(old.id, set) : put('habit', { ...set, at: Date.now() })));
    closeSheet(); toast(old ? 'Saved.' : 'Added. Do it once today, badly.', undo);
  } }, h('header', {}, h('p.eyebrow', {}, old ? 'Habit' : 'New habit'), h('button.round', { type: 'button', 'aria-label': 'Close', onclick: closeSheet }, icon('close'))),
  name, tags, h('div.field', {}, h('span', {}, 'On these days'), wd), h('div.field', {}, h('span', {}, 'How many in a day'), h('div.line', {}, target, unit)),
  h('label.field', {}, h('span', {}, 'Nudge at (leave empty for none)'), time), h('label.field', {}, h('span', {}, 'Smallest version'), step),
  h('div.row.end', {}, old && h('button.link.warn', { type: 'button', onclick: () => { const undo = undoable(() => patch(old.id, { gone: true })); closeSheet(); toast('Let go.', undo); } }, 'Let it go'), h('button', { type: 'button', onclick: closeSheet }, 'Cancel'), h('button.primary', {}, 'Save')));
  paint();
  sheet(form, { label: 'Habit' });
  if (!old) name.focus();
}
register('habits', { mount, draw, leave: () => { list = null; hideTip(); } });
