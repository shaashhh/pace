// Small charts. One idea each, values on hover or focus, and the numbers behind them.
import { h, narrow, svg } from './ui.js';
/** On a phone the drawing is made phone-sized, so its text is not shrunk. */
const wide = (w) => (narrow() ? 350 : w);

const tip = () => document.querySelector('.tip') ?? document.body.appendChild(h('div.tip', { hidden: true, role: 'presentation' }));
export function showTip(x, y, value, label) {
  const t = tip();
  t.replaceChildren(h('b', {}, value), h('span', {}, label));
  t.hidden = false;
  const r = t.getBoundingClientRect();
  t.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x - r.width / 2)) + 'px';
  t.style.top = (y - r.height - 14 < 8 ? y + 18 : y - r.height - 14) + 'px';
}
export const hideTip = () => { const t = document.querySelector('.tip'); if (t) t.hidden = true; };
export const tipped = (value, label) => ({
  onpointermove: (e) => showTip(e.clientX, e.clientY, value, label), onpointerleave: hideTip, onblur: hideTip,
  onfocus: (e) => { const r = e.currentTarget.getBoundingClientRect(); showTip(r.left + r.width / 2, r.top, value, label); },
});

export function figure(title, note, chart, head, rows) {
  return h('figure', {}, h('figcaption', {}, h('h3', {}, title), note && h('p.dim', {}, note)), chart,
    rows?.length > 0 && h('details', {}, h('summary', {}, 'Numbers'), h('div.numbers', {}, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x) => h('td', {}, String(x)))))))))); 
}

/** parts: [{ label, value, color }] */
export function donut(parts, big, small) {
  const total = parts.reduce((n, p) => n + p.value, 0), R = 62, C = 2 * Math.PI * R, live = parts.filter((p) => p.value > 0);
  let at = 0;
  return h('div.donut', {}, svg('svg', { viewBox: '0 0 160 160', role: 'img', 'aria-label': parts.map((p) => `${p.label} ${p.value}`).join(', ') },
    svg('circle', { cx: 80, cy: 80, r: R, class: 'ring' }),
    live.map((p) => {
      const len = (p.value / total) * C, gap = live.length > 1 ? 3 : 0;
      const el = svg('circle', { cx: 80, cy: 80, r: R, class: 'slice', tabindex: 0, 'stroke-dasharray': `${Math.max(1, len - gap)} ${C}`, 'stroke-dashoffset': -at, style: { stroke: p.color }, ...tipped(`${Math.round((p.value / total) * 100)}%`, `${p.label}, ${p.value}`) });
      at += len;
      return el;
    })), h('div.hole', {}, h('b', {}, big), h('small', {}, small)),
  h('ul.legend', {}, parts.map((p) => h('li', {}, h('i', { style: { background: p.color } }), h('span', {}, p.label), h('b', {}, String(p.value))))));
}

const box = (w, H, kids, label) => svg('svg', { class: 'plot', viewBox: `0 0 ${w} ${H}`, role: 'img', 'aria-label': label }, kids);
const grid = (ticks, y, x0, x1, fmt) => ticks.map((t) => svg('g', {}, svg('line', { class: t ? 'grid' : 'axis', x1: x0, x2: x1, y1: y(t), y2: y(t) }), svg('text', { x: x0 - 8, y: y(t) + 4, 'text-anchor': 'end' }, fmt(t))));
function steps(max, time) {
  if (time) { const s = [5, 10, 15, 30, 60, 120, 180, 240, 300, 600, 1200, 3000].find((k) => max / k <= 4) ?? 6000; return Array.from({ length: Math.ceil(max / s) + 1 }, (_, i) => i * s); }
  const raw = max / 3, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 3, 5, 10].map((k) => k * p).find((k) => k >= raw); return Array.from({ length: Math.ceil(max / s) + 1 }, (_, i) => i * s); }

/** points: [{ label, value|null, tip }]. Gaps stay gaps. */
export function line(points, { max = 1, fmt = (v) => v, ticks = [0, max / 2, max], w: given = 640, H = 210, color = 'var(--lamp)', name = '', none = 'Nothing due' }) {
  const w = wide(given), L = 44, R = 14, T = 12, B = 26, x = (i) => L + (i / Math.max(1, points.length - 1)) * (w - L - R), y = (v) => H - B - (v / max) * (H - B - T);
  const runs = []; let run = null;
  points.forEach((p, i) => { if (p.value == null) run = null; else { if (!run) runs.push(run = []); run.push([x(i), y(p.value)]); } });
  const path = (r) => r.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}`).join('');
  const every = Math.max(1, Math.ceil(points.length / (narrow() ? 4 : 6))), last = points.findLastIndex((p) => p.value != null);
  const hair = svg('line', { class: 'hair', y1: T, y2: H - B, visibility: 'hidden' }), dot = svg('circle', { class: 'dotmark', r: 5, visibility: 'hidden', style: { fill: color } });
  const el = box(w, H, [grid(ticks, y, L, w - R, fmt),
    runs.map((r) => svg('path', { class: 'wash', d: `${path(r)}L${r.at(-1)[0]} ${y(0)}L${r[0][0]} ${y(0)}Z`, style: { fill: color } })), runs.map((r) => svg('path', { class: 'stroke', d: r.length > 1 ? path(r) : `${path(r)}h.01`, style: { stroke: color } })),
    points.map((p, i) => i % every === 0 && svg('text', { x: x(i), y: H - 6, 'text-anchor': i ? 'middle' : 'start' }, p.label)),
    last >= 0 && svg('circle', { class: 'dotmark', cx: x(last), cy: y(points[last].value), r: 4.5, style: { fill: color } }), hair, dot], name);
  el.addEventListener('pointermove', (e) => {
    const r = el.getBoundingClientRect(), i = Math.max(0, Math.min(points.length - 1, Math.round((((e.clientX - r.left) / r.width) * w - L) / ((w - L - R) / Math.max(1, points.length - 1))))), p = points[i], off = p.value == null;
    hair.setAttribute('x1', x(i)); hair.setAttribute('x2', x(i)); hair.setAttribute('visibility', 'visible');
    dot.setAttribute('visibility', off ? 'hidden' : 'visible'); if (!off) { dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(p.value)); }
    showTip(e.clientX, r.top + ((off ? T : y(p.value)) / H) * r.height, off ? none : fmt(p.value), p.tip ?? p.label);
  });
  el.addEventListener('pointerleave', () => { hair.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); hideTip(); });
  return el;
}

/** bars: [{ label, value, tip, show }] standing on one line */
export function columns(bars, { fmt = (v) => v, w: given = 640, H = 210, name = '', color = 'var(--lamp)', time = false }) {
  const w = wide(given), top = Math.max(1, ...bars.map((b) => b.value)), t = steps(top, time), max = t.at(-1), L = 44, R = 8, T = 12, B = 26, slot = (w - L - R) / bars.length, bw = Math.min(24, Math.max(2, slot - 2)), y = (v) => H - B - (v / max) * (H - B - T);
  return box(w, H, [grid(t, y, L, w - R, fmt), bars.map((b, i) => {
    const x = L + slot * i + (slot - bw) / 2, hh = y(0) - y(b.value), r = Math.min(4, bw / 2, hh);
    return svg('g', { class: 'bar', tabindex: b.value ? 0 : null, ...tipped(fmt(b.value), b.tip ?? b.label) }, svg('rect', { x: L + slot * i, y: T, width: slot, height: H - B - T, fill: 'transparent' }),
      b.value > 0 && svg('path', { d: `M${x} ${y(0)}V${y(b.value) + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y(0)}Z`, style: { fill: b.color ?? color } }),
      b.show && svg('text', { x: x + bw / 2, y: H - 6, 'text-anchor': 'middle' }, b.label));
  })], name);
}

/** rows: [{ label, color, bars: [{ value, text, tip, color }] }] lying down, named at the side */
export function rowsChart(rows) {
  const max = Math.max(1, ...rows.flatMap((r) => r.bars.map((b) => b.value)));
  return h('div.rows', {}, rows.map((r) => h('div.rrow', {}, h('span.name', {}, r.color && h('i.dot', { style: { '--c': r.color } }), r.label),
    h('div', {}, r.bars.map((b) => h('div.track', { tabIndex: 0, ...tipped(b.text, b.tip) }, h('i', { style: { width: `${(b.value / max) * 78}%`, background: b.color } }), h('b', {}, b.text)))))));
}
