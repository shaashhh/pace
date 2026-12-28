// The walk. A ridge that is different every day, one small person with a lamp whose
// place on it is the time, and a lantern for everything on today's plan.
import { h, reduced, svg } from './ui.js';

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = (c) => `rgb(${c.join(' ')})`;
// hour, top of the sky, near the horizon, the light itself
const SKY = [
  [0, [8, 9, 17], [19, 21, 42], [120, 138, 196]], [4.5, [9, 9, 17], [28, 22, 42], [150, 120, 170]],
  [6.5, [15, 12, 22], [72, 38, 48], [255, 158, 116]], [9, [14, 15, 21], [44, 42, 48], [255, 206, 150]],
  [13, [14, 16, 21], [37, 40, 46], [255, 214, 160]], [16.5, [16, 14, 18], [62, 44, 34], [255, 184, 103]],
  [18.5, [18, 12, 20], [98, 46, 38], [255, 138, 82]], [20, [13, 11, 21], [48, 27, 48], [214, 116, 146]], [24, [8, 9, 17], [19, 21, 42], [120, 138, 196]],
];
export function skyAt(min) {
  const t = min / 60, i = Math.max(1, SKY.findIndex((s) => s[0] >= t)), a = SKY[i - 1], b = SKY[i], f = (t - a[0]) / (b[0] - a[0] || 1);
  return { top: mix(a[1], b[1], f), low: mix(a[2], b[2], f), light: mix(a[3], b[3], f), night: Math.max(0, Math.min(1, t < 7 ? (7 - t) / 2 : (t - 18.5) / 1.8)) };
}
/** Tints the whole app with the hour. */
export function paintHour(min) {
  const s = skyAt(min), r = document.documentElement.style;
  r.setProperty('--sky-top', rgb(s.top)); r.setProperty('--sky-low', rgb(s.low)); r.setProperty('--light', rgb(s.light));
}

export function random(seed) {
  let x = 2166136261;
  for (const c of String(seed)) x = Math.imul(x ^ c.charCodeAt(0), 16777619);
  return () => { x = Math.imul(x ^ (x >>> 15), 2246822507); x = Math.imul(x ^ (x >>> 13), 3266489909); x ^= x >>> 16; return (x >>> 0) / 4294967296; };
}
/** A line of hills. `whole` makes it join up with itself so it can scroll for ever. */
function hills(rnd, rough, whole = false) {
  const waves = [1, 2, 3, 5, 9, 16].map((f, i) => [whole ? f : f * (0.7 + rnd() * 0.6), rnd() * 6.283, (0.55 ** i) * (i > 2 ? rough : 1)]);
  const top = waves.reduce((n, w) => n + w[2], 0);
  return (x) => waves.reduce((n, [f, p, a]) => n + Math.sin(x * f * 6.283 + p) * a, 0) / top;
}
function land(fn, w, h_, base, tall, close = true) {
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

/** items: [{ at: minutes from the start of the walk, color, title, done, onclick }] */
export function drawScene(box, { seed, min, clockMin, items, walking }) {
  const w = Math.max(320, box.clientWidth), H = box.clientHeight || 190, rnd = random(seed), sky = skyAt(clockMin);
  const far = hills(rnd, 0.5), mid = hills(rnd, 0.8), near = hills(rnd, 0.25), base = H - 34, tall = Math.min(24, H * 0.13);
  const pad = 22, X = (m) => pad + (m / 1440) * (w - pad * 2), Y = (x) => base - near(x / w) * tall;
  const px = X(min), sunX = w * 0.62 + (clockMin / 1440 - 0.5) * w * 0.5, up = Math.sin(Math.max(0, Math.min(1, clockMin > 300 && clockMin < 1200 ? (clockMin - 300) / 900 : ((clockMin + 240) % 1440) / 540)) * Math.PI);
  const trail = land(near, w, H, base, tall, false), id = 'cut';
  const el = svg('svg', { class: 'walk-scene', viewBox: `0 0 ${w} ${H}`, width: w, height: H, 'aria-hidden': 'true' },
    svg('defs', {},
      svg('radialGradient', { id: 'sun' }, svg('stop', { offset: 0, 'stop-color': rgb(sky.light), 'stop-opacity': 0.5 }), svg('stop', { offset: 0.35, 'stop-color': rgb(sky.light), 'stop-opacity': 0.14 }), svg('stop', { offset: 1, 'stop-color': rgb(sky.light), 'stop-opacity': 0 })),
      svg('radialGradient', { id: 'lampglow' }, svg('stop', { offset: 0, 'stop-color': '#ffc98a', 'stop-opacity': 0.55 }), svg('stop', { offset: 1, 'stop-color': '#ffb867', 'stop-opacity': 0 })),
      svg('clipPath', { id }, svg('rect', { x: 0, y: 0, width: px, height: H }))),
    svg('g', { opacity: sky.night }, Array.from({ length: 70 }, () => svg('circle', { class: 'star', cx: rnd() * w, cy: rnd() * H * 0.62, r: 0.4 + rnd() * 0.9, opacity: 0.2 + rnd() * 0.7 }))),
    svg('circle', { cx: sunX, cy: H * 0.72 - up * H * 0.44, r: H * 0.95, fill: 'url(#sun)' }),
    svg('circle', { cx: sunX, cy: H * 0.72 - up * H * 0.44, r: sky.night > 0.5 ? 9 : 13, fill: rgb(mix(sky.light, [255, 245, 225], 0.5)), opacity: 0.9 }),
    svg('path', { class: 'far', d: land(far, w, H, base - tall * 2.1, tall * 1.7), fill: rgb(mix(sky.low, [10, 10, 11], 0.35)) }),
    svg('path', { class: 'mid', d: land(mid, w, H, base - tall * 0.8, tall * 1.25), fill: rgb(mix(sky.low, [10, 10, 11], 0.62)) }),
    svg('path', { d: land(near, w, H, base, tall), fill: '#0b0b0c' }),
    svg('path', { class: 'trail', d: trail }), svg('path', { class: 'trail been', d: trail, 'clip-path': `url(#${id})` }));
  const me = walker(walking);
  me.setAttribute('transform', `translate(${px} ${Y(px) - 1})`);
  el.append(me);
  const lamps = items.map((o) => { const x = X(o.at); return h('button.lantern', { class: [o.at <= min ? 'been' : '', o.done ? 'done' : '', o.live ? 'live' : ''].join(' '), 'aria-label': o.title, 'data-tip': o.title, style: { left: x + 'px', top: Y(x) + 'px', '--c': o.color }, onclick: o.onclick }, h('i')); });
  box.style.background = `linear-gradient(${rgb(sky.top)}, ${rgb(sky.low)})`;
  box.replaceChildren(el, ...lamps);
}

/** The same hills, scrolling past, for the Start screen. */
export function trek(seed) {
  const rnd = random(seed), W = 1800, H = 300;
  const layer = (cls, rough, base, tall) => { const d = land(hills(rnd, rough, true), W, H, base, tall); return h('div.layer.' + cls, {}, [0, 1].map(() => svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H }, svg('path', { d })))); };
  return h('div.trek', { 'aria-hidden': 'true', class: reduced() ? 'still' : '' }, layer('l1', 0.5, 130, 70), layer('l2', 0.8, 185, 44), layer('l3', 0.1, 250, 6),
    svg('svg', { class: 'hero', viewBox: '-60 -60 120 70', width: 240, height: 140 }, svg('defs', {}, svg('radialGradient', { id: 'lampglow' }, svg('stop', { offset: 0, 'stop-color': '#ffc98a', 'stop-opacity': 0.6 }), svg('stop', { offset: 1, 'stop-color': '#ffb867', 'stop-opacity': 0 }))), walker(true)));
}
