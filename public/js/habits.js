import { closeSheet, embers, fill, h, icon, sheet, svg, toast } from './ui.js';
import { patch, put, undoable } from './store.js';
import { count, habits, habitSpan, isDone, isOn, setMark, streak } from './plan.js';
import { addDays, addMonths, clock, dayLabel, DAY_NAMES, daysInMonth, diffDays, dow, today, makeDate, MONTHS, parts, toHHMM, toMin } from './time.js';
import { face, guessTag, TAGS } from './tags.js';
import { colorOf } from './colors.js';
import { donut, figure, hideTip, line, tipped } from './charts.js';
import { register } from './nav.js';

const color = (x) => colorOf(x);

/** One tap adds one. When it is full, a tap clears it. */
export function tick(x, date, from) {
  const n = count(x, date), goal = x.target || 1, next = n >= goal ? 0 : n + 1;
  const undo = undoable(() => setMark(x, date, next));
  if (next < goal) { if (!next) toast('Cleared.', undo); return; }
  embers(from, color(x));
  const s = streak(x, date), left = habits().filter((y) => isOn(y, date) && !isDone(y, date)).length;
  toast(!left && date === today() ? 'That was the last one. Stop there.' : s.n > 2 ? `${x.name}. ${s.n} in a row${s.slips ? ', slips and all' : ''}.` : `${x.name}. Done.`, undo);
}
/** The round button: fills as you go. */
export function ringButton(x, date, size = 46) {
  const n = count(x, date), goal = x.target || 1, R = 20, C = 2 * Math.PI * R;
  return h('button.ringbtn', { class: n >= goal ? 'full' : '', style: { '--c': color(x), width: size + 'px', height: size + 'px' }, 'aria-pressed': String(n >= goal), 'aria-label': `${x.name}, ${dayLabel(date)}: ${n} of ${goal}`, onclick: (e) => tick(x, date, e.currentTarget) },
    svg('svg', { viewBox: '0 0 48 48' }, svg('circle', { cx: 24, cy: 24, r: R, class: 'back' }), n > 0 && svg('circle', { cx: 24, cy: 24, r: R, class: 'fill', 'stroke-dasharray': `${Math.min(1, n / goal) * C} ${C}` })),
    n >= goal ? icon('check') : goal > 1 ? h('span', {}, String(n)) : null);
}

let root, view = localStorage.getItem('pace-plot') || 'week', shift = 0;
function mount(el, bar) {
  shift = 0;
  bar.append(h('h1', { id: 'title' }, h('strong', {}, 'Habits')), h('button.pillbtn', { onclick: () => editHabit() }, icon('plus'), 'New habit'),
    h('div.modes', { role: 'group', 'aria-label': 'Plot' }, ['week', 'month', 'year'].map((v) => h('button', { 'data-plot': v, onclick: () => { view = v; shift = 0; localStorage.setItem('pace-plot', v); draw(); } }, v[0].toUpperCase() + v.slice(1)))));
  el.append(root = h('div.habits'));
}
/** The days on show, and what to call them. */
function span() {
  const t = today();
  if (view === 'week') { const a = addDays(t, shift * 7 - 6); return [Array.from({ length: 7 }, (_, i) => addDays(a, i)), shift ? `${dayLabel(a)} to ${dayLabel(addDays(a, 6))}` : 'Last 7 days']; }
  if (view === 'month') { const a = addMonths(`${t.slice(0, 8)}01`, shift), p = parts(a); return [Array.from({ length: daysInMonth(p.y, p.m) }, (_, i) => addDays(a, i)), `${MONTHS[p.m - 1]} ${p.y}`]; }
  const y = parts(t).y + shift, a = makeDate(y, 1, 1); return [Array.from({ length: diffDays(a, makeDate(y + 1, 1, 1)) }, (_, i) => addDays(a, i)), String(y)];
}
function draw() {
  if (!root) return;
  document.querySelectorAll('[data-plot]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.plot === view)));
  const all = habits(), t = today();
  if (!all.length) return fill(root, h('div.blank.glass', {}, h('h2', {}, 'Nothing to repeat yet.'), h('p.dim', {}, 'Pick one. Make it so small it feels silly. One is plenty.'), ['Read 2 pages', 'Phone out of reach at 11pm', 'Glass of water', 'Walk 5 minutes', 'Explain one thing I learned'].map((s) => h('button.sample', { onclick: () => editHabit({ name: s }) }, s))));
  const [range, name] = span(), cell = (x, d, i) => {
    const on = isOn(x, d), done = isDone(x, d), part = !done && count(x, d) > 0, ahead = d > t;
    return h('button', { class: `${done ? 'done' : part ? 'part' : ''} ${on ? '' : 'off'} ${d === t ? 'now' : ''} ${ahead ? 'ahead' : ''}`, disabled: ahead, 'aria-label': `${x.name}, ${dayLabel(d)}, ${done ? 'done' : 'not done'}`, style: view === 'year' && i === 0 ? { gridRowStart: String(((dow(d) + 6) % 7) + 1) } : {}, onclick: (e) => tick(x, d, e.currentTarget), ...tipped(done ? 'Done' : part ? `${count(x, d)} of ${x.target}` : ahead ? 'Not yet' : on ? 'Not done' : 'Rest day', dayLabel(d)) }, view === 'week' ? done && icon('check') : null);
  };
  const upto = range.filter((d) => d <= t), data = habitSpan(all, upto), due = data.reduce((n, d) => n + d.due, 0), done = data.reduce((n, d) => n + d.done, 0), short = (d) => `${parts(d).d}/${parts(d).m}`;
  const points = view !== 'year' ? data.map((d) => ({ label: view === 'week' ? DAY_NAMES[dow(d.date)].slice(0, 3) : short(d.date), value: d.share, tip: `${dayLabel(d.date)}, ${d.done} of ${d.due}` }))
    : Array.from({ length: Math.ceil(data.length / 7) }, (_, i) => { const w = data.slice(i * 7, i * 7 + 7), a = w.reduce((n, d) => n + d.due, 0), b = w.reduce((n, d) => n + d.done, 0); return { label: short(w[0].date), value: a ? b / a : null, tip: `Week of ${dayLabel(w[0].date)}, ${b} of ${a}` }; });
  fill(root, h('div.spanbar', {}, h('button.round', { 'aria-label': 'Earlier', onclick: () => { shift--; draw(); } }, icon('left')), h('b', {}, name), h('button.round', { 'aria-label': 'Later', disabled: shift >= 0, onclick: () => { shift++; draw(); } }, icon('right'))),
    h('section.plotcard.glass', { class: view }, view !== 'year' && h('div.plothead', {}, h('span'), h('div.cells2', { style: { '--n': range.length } }, range.map((d) => h('span', { class: d === t ? 'now' : '' }, view === 'week' ? [DAY_NAMES[dow(d)].slice(0, 3), h('b', {}, String(parts(d).d))] : (parts(d).d % 5 === 0 || parts(d).d === 1) && String(parts(d).d)))), h('span')),
      all.map((x) => { const s = streak(x); return h('div.plotrow', { style: { '--c': color(x) } }, h('button.about', { onclick: () => editHabit(x) }, h('span.face', {}, face(x)), h('span', {}, h('b', {}, x.name), h('small', {}, x.time != null ? clock(x.time) : x.days?.length ? x.days.map((d) => DAY_NAMES[d].slice(0, 2)).join(' ') : 'Every day'))), h('div.cells2', { style: { '--n': range.length } }, range.map((d, i) => cell(x, d, i))), h('div.streak', {}, h('b', {}, String(s.n)), h('small', {}, s.slips ? `${s.slips} slip${s.slips > 1 ? 's' : ''}` : 'in a row'))); })),
    h('div.chartgrid', {},
      h('div.glass.pad', {}, figure('Done and missed', name, donut([{ label: 'Done', value: done, color: 'var(--lamp)' }, { label: 'Missed', value: due - done, color: '#4a434f' }], due ? `${Math.round((done / due) * 100)}%` : '0%', 'done'))),
      h('div.glass.pad', {}, figure(view === 'year' ? 'Week by week' : 'Day by day', 'Share of what was due.', line(points, { fmt: (v) => `${Math.round(v * 100)}%`, ticks: [0, 0.5, 1], name: 'Share of habits done', w: 520 }), ['When', 'Done', 'Due'], data.filter((d) => d.due).reverse().map((d) => [dayLabel(d.date), d.done, d.due]))),
      h('div.glass.pad', {}, figure('Which ones stick', name, h('div.sticks', {}, all.map((x) => { const one = habitSpan([x], upto), a = one.reduce((n, d) => n + d.due, 0), b = one.reduce((n, d) => n + d.done, 0); return h('div', {}, h('span', {}, x.name), h('div.meter', {}, h('i', { style: { width: `${a ? (b / a) * 100 : 0}%`, background: color(x) } })), h('b', {}, a ? `${Math.round((b / a) * 100)}%` : 'new')); }))))));
}

export function editHabit(x) {
  const old = x?.id ? x : null, picked = new Set(x?.days ?? []);
  const guess = (v) => { const g = guessTag(v); return ['other', 'exam', 'class'].includes(g) ? 'life' : g; };
  let tag = x?.tag ?? guess(x?.name ?? ''), touched = Boolean(old);
  const name = h('input.title', { value: x?.name ?? '', placeholder: 'Small and silly', 'aria-label': 'Name', maxLength: 80, autocomplete: 'off' });
  const target = h('input', { type: 'number', min: 1, max: 999, value: String(x?.target ?? 1), 'aria-label': 'How many', class: 'num2' }), unit = h('input', { value: x?.unit ?? '', placeholder: 'times', maxLength: 20, 'aria-label': 'Of what' });
  const em = h('input.emo', { value: x?.emoji ?? '', placeholder: face({ name: x?.name, tag }), 'aria-label': 'Emoji', maxLength: 8 });
  const time = h('input', { type: 'time', value: x?.time != null ? toHHMM(x.time) : '', 'aria-label': 'Nudge at' }), step = h('input', { value: x?.step ?? '', placeholder: 'The version for a terrible day', maxLength: 200 });
  const paint = () => tags.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.tag === tag)));
  const tags = h('div.tags', { role: 'radiogroup', 'aria-label': 'Colour' }, Object.entries(TAGS).filter(([k]) => !['exam', 'class'].includes(k)).map(([k, t]) => h('button', { type: 'button', role: 'radio', 'data-tag': k, style: { '--c': t.color }, onclick: () => { tag = k; touched = true; paint(); } }, h('i.dot'), t.name)));
  name.addEventListener('input', () => { em.placeholder = face({ name: name.value, tag }); if (!touched) { tag = guess(name.value); paint(); } });
  const wd = h('div.wdays', {}, [1, 2, 3, 4, 5, 6, 0].map((d) => h('button', { type: 'button', 'aria-pressed': String(!picked.size || picked.has(d)), 'aria-label': DAY_NAMES[d], onclick: () => {
    if (!picked.size) [0, 1, 2, 3, 4, 5, 6].forEach((k) => picked.add(k));
    picked.has(d) ? picked.size > 1 && picked.delete(d) : picked.add(d);
    [1, 2, 3, 4, 5, 6, 0].forEach((k, i) => wd.children[i].setAttribute('aria-pressed', String(picked.has(k))));
  } }, DAY_NAMES[d][0])));
  const form = h('form.card.edit', { onsubmit: (e) => {
    e.preventDefault();
    if (!name.value.trim()) return name.focus();
    const set = { name: name.value.trim(), emoji: em.value.trim(), tag, days: picked.size % 7 ? [...picked].sort() : [], target: Math.max(1, Math.min(999, Math.round(+target.value) || 1)), unit: unit.value.trim(), time: toMin(time.value), step: step.value.trim() };
    const undo = undoable(() => (old ? patch(old.id, set) : put('habit', { ...set, at: Date.now() })));
    closeSheet(); toast(old ? 'Saved.' : 'Added. Do it once today, badly.', undo);
  } }, h('header', {}, h('p.eyebrow', {}, old ? 'Habit' : 'New habit'), h('button.round', { type: 'button', 'aria-label': 'Close', onclick: closeSheet }, icon('close'))),
  h('div.titled', {}, em, name), tags, h('div.field', {}, h('span', {}, 'On these days'), wd), h('div.field', {}, h('span', {}, 'How many in a day'), h('div.line', {}, target, unit)),
  h('label.field', {}, h('span', {}, 'Nudge at (leave empty for none)'), time), h('label.field', {}, h('span', {}, 'Smallest version'), step),
  h('div.row.end', {}, old && h('button.link.warn', { type: 'button', onclick: () => { const undo = undoable(() => patch(old.id, { gone: true })); closeSheet(); toast('Let go.', undo); } }, 'Let it go'), h('button', { type: 'button', onclick: closeSheet }, 'Cancel'), h('button.primary', {}, 'Save')));
  paint();
  sheet(form, { label: 'Habit' });
  if (!old) name.focus();
}
register('habits', { mount, draw, leave: () => { root = null; hideTip(); } });
