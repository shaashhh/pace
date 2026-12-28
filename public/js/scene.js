// The walk. A ridge that is different every day, one small person with a lamp whose
// place on it is the time, and a lantern for everything on today's plan.
import { h, svg } from './ui.js';

export function random(seed) {
  let x = 2166136261;
  for (const c of String(seed)) x = Math.imul(x ^ c.charCodeAt(0), 16777619);
  return () => { x = Math.imul(x ^ (x >>> 15), 2246822507); x = Math.imul(x ^ (x >>> 13), 3266489909); x ^= x >>> 16; return (x >>> 0) / 4294967296; };
}
/** A line of hills. `whole` makes it join up with itself so it can scroll for ever. */
export function hills(rnd, rough, whole = false) {
  const waves = [1, 2, 3, 5, 9, 16].map((f, i) => [whole ? f : f * (0.7 + rnd() * 0.6), rnd() * 6.283, (0.55 ** i) * (i > 2 ? rough : 1)]);
  const top = waves.reduce((n, w) => n + w[2], 0);
  return (x) => waves.reduce((n, [f, p, a]) => n + Math.sin(x * f * 6.283 + p) * a, 0) / top;
}
export function land(fn, w, h_, base, tall, close = true) {
  let d = '';
  for (let x = 0; x <= w; x += 6) d += `${x ? 'L' : 'M'}${x} ${(base - fn(x / w) * tall).toFixed(1)}`;
  return close ? `${d}L${w} ${base - fn(1) * tall}L${w} ${h_}L0 ${h_}Z` : d;
}

export function walker(walking) {
  return svg('g', { class: `walker ${walking ? 'walking' : ''}` },
    svg('circle', { class: 'lampglow', cx: 9, cy: -13, r: 30 }),
    svg('g', { class: 'bob' },
      svg('path', { class: 'leg a', d: 'M0 -9L0 0' }), svg('path', { class: 'leg b', d: 'M0 -9L0 0' }),
      svg('path', { class: 'body', d: 'M0 -9L.6 -18M.4 -16L8 -13.5' }), svg('circle', { class: 'head', cx: 1, cy: -21.4, r: 2.7 }),
      svg('circle', { class: 'light', cx: 9, cy: -12, r: 2.4 })));
}

/** The ridge in front of the mountains. items: [{ at: minutes from the start of the walk, color, title, done, onclick }] */
export function drawScene(box, { seed, min, items, walking }) {
  const w = Math.max(320, box.clientWidth), H = box.clientHeight || 190, rnd = random(seed), near = hills(rnd, 0.25), base = H - 40, tall = Math.min(22, H * 0.12), pad = 22;
  const X = (m) => pad + (m / 1440) * (w - pad * 2), Y = (x) => base - near(x / w) * tall, px = X(min), trail = land(near, w, H, base, tall, false);
  const el = svg('svg', { class: 'walk-scene', viewBox: `0 0 ${w} ${H}`, width: w, height: H, 'aria-hidden': 'true' }, svg('defs', {}, svg('clipPath', { id: 'cut' }, svg('rect', { x: 0, y: 0, width: px, height: H }))),
    svg('path', { d: land(near, w, H, base, tall), class: 'ridge' }), svg('path', { class: 'trail', d: trail }), svg('path', { class: 'trail been', d: trail, 'clip-path': 'url(#cut)' }));
  const me = walker(walking);
  me.setAttribute('transform', `translate(${px} ${Y(px) - 1})`);
  el.append(me);
  box.replaceChildren(el, ...items.map((o) => { const x = X(o.at); return h('button.lantern', { class: [o.at <= min ? 'been' : '', o.done ? 'done' : '', o.live ? 'live' : ''].join(' '), 'aria-label': o.title, 'data-tip': o.title, style: { left: x + 'px', top: Y(x) + 'px', '--c': o.color }, onclick: o.onclick }, h('i')); }));
}

