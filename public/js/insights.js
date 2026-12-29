// What the numbers say, in plain words first.
import { fill, h, narrow } from './ui.js';
import { all } from './store.js';
import { dayOf, events, habitDays, habits, isPast, logOf, sessionFor, truth } from './plan.js';
import { addDays, clock, dayLabel, expand, today, length, parts } from './time.js';
import { MOODS, TAGS } from './tags.js';
import { colorOf, subjectOf, subjects } from './colors.js';
import { columns, figure, hideTip, line, rowsChart } from './charts.js';
import { register } from './nav.js';

let root, days = 30;
const mid = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function mount(el, bar) {
  bar.append(h('h1', { id: 'title' }, h('strong', {}, 'Insights')), h('div.seg', { role: 'group', 'aria-label': 'Range' }, [7, 30, 90].map((n) => h('button', { 'data-range': String(n), onclick: () => { days = n; draw(); } }, `${n} days`))));
  el.append(root = h('div.insights'));
}
function draw() {
  if (!root) return;
  document.querySelectorAll('[data-range]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.range === days)));
  const end = today(), start = addDays(end, 1 - days), range = Array.from({ length: days }, (_, i) => addDays(start, i));
  const done = all('session').filter((s) => s.ended && s.outcome !== 'lost' && s.actual > 0 && s.date >= start && s.date <= addDays(end, 1)), sum = (a) => a.reduce((n, s) => n + s.actual, 0);
  const per = new Map(range.map((d) => [d, 0])); done.forEach((s) => { const d = today(new Date(s.started)); if (per.has(d)) per.set(d, per.get(d) + s.actual); });
  const mine = expand(events(), start, today()).filter((o) => o.ev.self && o.start != null && (isPast(o) || sessionFor(o))), began = mine.filter(sessionFor).length;
  const hab = habitDays(habits(), days), hd = hab.reduce((n, d) => n + d.due, 0), hx = hab.reduce((n, d) => n + d.done, 0), moods = range.map(dayOf).filter((d) => d?.mood);
  const hours = Array(24).fill(0); done.forEach((s) => { hours[new Date(s.started).getHours()] += s.actual; });
  const kinds = Object.keys(TAGS).map((k) => [k, sum(done.filter((s) => s.tag === k))]).filter(([, v]) => v).sort((a, b) => b[1] - a[1]);
  const bySubject = subjects().map((q) => [q, sum(done.filter((s) => subjectOf(s)?.id === q.id))]).filter(([, v]) => v).sort((a, b) => b[1] - a[1]);
  const pairs = Object.keys(TAGS).map((k) => [k, all('session').filter((s) => s.tag === k && s.outcome === 'done' && s.guess >= 5)]).filter(([, l]) => l.length >= 3);

  /* sentences, only when there is enough to back them up */
  const say = [], t = truth(), worst = Object.entries(t).sort((a, b) => b[1] - a[1])[0], best = hours.indexOf(Math.max(...hours));
  if (worst?.[1] >= 1.15) say.push([`${worst[1].toFixed(1)}×`, `${TAGS[worst[0]].name} takes that much longer than you guess. New ${TAGS[worst[0]].name.toLowerCase()} blocks will offer the honest length.`]);
  if (done.length >= 5) say.push([clock(best * 60), 'is when you get the most done. Put the thing you are avoiding there.']);
  if (mine.length >= 4) say.push([`${began} of ${mine.length}`, `blocks started. ${began / mine.length >= 0.6 ? 'That is most of them.' : 'Try fewer, shorter ones. Starting is the skill.'}`]);
  const f = (k) => { const l = moods.filter((d) => d.mood === k).map((d) => per.get(d.date) ?? 0); return l.length >= 3 ? mid(l) : null; }, g = f('good'), b = f('bad');
  if (g != null && b != null && g > b + 10) say.push([length(g), `of focus on a typical good day. On rough ones, ${length(b)}. It may run either way round.`]);

  const short = (d) => `${parts(d).d}/${parts(d).m}`, logged = [['sleep', 'Sleep', 12, '#a99bea'], ['screen', 'Screen time', 14, '#f08a6c']].map(([k, name, max, color]) => { const v = range.map((d) => logOf(d)[k]); return v.filter((x) => x != null).length >= 3 && figure(name, 'Hours a day, where you logged it.', line(range.map((d, i) => ({ label: short(d), value: v[i] ?? null, tip: dayLabel(d) })), { max, ticks: [0, max / 2, max], fmt: (x) => `${x}h`, color, name, none: 'Not logged' }), ['Day', 'Hours'], range.map((d, i) => [dayLabel(d), v[i]]).filter((r) => r[1] != null).reverse()); }).filter(Boolean);
  const tile = (big, small) => h('div.stat', {}, h('b', {}, big), h('span', {}, small));
  fill(root, 
    h('div.stats', {}, tile(length(sum(done)), 'of real focus'), tile(mine.length ? `${Math.round((began / mine.length) * 100)}%` : 'None yet', 'of your blocks started'), tile(hd ? `${Math.round((hx / hd) * 100)}%` : 'None yet', 'of habits done'), tile(moods.length ? `${moods.filter((d) => d.mood === 'good').length} of ${moods.length}` : 'None yet', 'marked days were good')),
    say.length ? h('div.says', {}, say.map(([n, s]) => h('p', {}, h('b', {}, n), ' ', s))) : h('div.blank', {}, h('h2', {}, 'Not enough to go on yet.'), h('p.dim', {}, 'Press Start on a few blocks and Done when they are done. After three of a kind I can tell you how long things really take you.')),
    done.length ? h('div.chartgrid', {},
      figure('Focus, day by day', null, columns(range.map((d, i) => ({ label: `${parts(d).d}/${parts(d).m}`, value: Math.round(per.get(d)), tip: dayLabel(d), show: i % Math.ceil(days / (narrow() ? 4 : 6)) === 0 })), { fmt: length, time: true, name: 'Minutes of focus each day' }), ['Day', 'Focus'], range.filter((d) => per.get(d)).reverse().map((d) => [dayLabel(d), length(per.get(d))])),
      figure('When you get things done', null, columns(hours.map((v, i) => ({ label: clock(i * 60), value: Math.round(v), tip: `Started between ${clock(i * 60)} and ${clock(i * 60 + 60)}`, show: i % 4 === 0 })), { fmt: length, time: true, name: 'Focus by hour of the day' }), ['Hour', 'Focus'], hours.map((v, i) => [clock(i * 60), length(v)]).filter((r) => r[1] !== '0 min')),
      figure('Where the time went', null, rowsChart(kinds.map(([k, v]) => ({ label: TAGS[k].name, color: TAGS[k].color, bars: [{ value: v, text: length(v), tip: TAGS[k].name, color: 'var(--lamp)' }] })))),
      bySubject.length > 0 && figure('By subject', null, rowsChart(bySubject.map(([q, v]) => ({ label: q.name, color: colorOf(q), bars: [{ value: v, text: length(v), tip: q.name, color: colorOf(q) }] })))),
      pairs.length > 0 && figure('Guess and real', 'Typical block, every time you pressed Done.', h('div', {}, h('ul.legend.flat', {}, h('li', {}, h('i', { style: { background: '#6b6760' } }), 'You guessed'), h('li', {}, h('i', { style: { background: 'var(--lamp)' } }), 'It took')),
        rowsChart(pairs.map(([k, l]) => ({ label: TAGS[k].name, bars: [{ value: mid(l.map((s) => s.guess)), text: length(mid(l.map((s) => s.guess))), tip: 'You guessed', color: '#6b6760' }, { value: mid(l.map((s) => s.actual)), text: length(mid(l.map((s) => s.actual))), tip: 'It took', color: 'var(--lamp)' }] })))))) : '',
    logged.length ? h('div.chartgrid', {}, logged) : '',
    moods.length > 0 ? h('div.strip7', { 'aria-label': 'Days' }, range.map((d) => { const m = dayOf(d)?.mood; return h('i', { title: `${dayLabel(d)}${m ? `, ${MOODS[m].name}` : ''}`, style: m ? { background: MOODS[m].color } : {} }); })) : '');
}
register('insights', { mount, draw, leave: () => { root = null; hideTip(); } });
