// The painted mountain behind everything: dawn, day, dusk and night versions of one place,
// with a cabin that has its lights on. Drawn in code, so it can follow the clock.
import { h, reduced, svg } from './ui.js';
import { hills, land, random, walker } from './scene.js';

const P = { // every colour of the place, at four times of day
  night: { s1: '#0c0d1b', s2: '#1b1b38', s3: '#332c50', fl: '#2c2d52', fd: '#212242', ml: '#454774', md: '#292a50', nl: '#a3a8d4', nd: '#5f6398', tb: '#1c2140', tl: '#1a2436', td: '#101726', g1: '#182033', g2: '#0f1119', haze: '#4a4478', orb: '#e6ebff', cloud: '#3b3a66' },
  dawn: { s1: '#211d3b', s2: '#6a4870', s3: '#dd9080', fl: '#836489', fd: '#574a78', ml: '#bb8390', md: '#5d4e7e', nl: '#ffe0cc', nd: '#ad8fb4', tb: '#4a4365', tl: '#2f3b4c', td: '#1e2738', g1: '#4b4659', g2: '#17151f', haze: '#ee9f8c', orb: '#ffe3b6', cloud: '#c98f9c' },
  day: { s1: '#1d2a43', s2: '#41597a', s3: '#8796a4', fl: '#566d8a', fd: '#40557a', ml: '#8390a6', md: '#475a80', nl: '#e9edf2', nd: '#98a9c4', tb: '#33505a', tl: '#23443f', td: '#16302f', g1: '#33504a', g2: '#121a1b', haze: '#a7b1b6', orb: '#fff0cb', cloud: '#8f9fb0' },
  dusk: { s1: '#1b132d', s2: '#5f2c4b', s3: '#cf6f4c', fl: '#7c435a', fd: '#51304f', ml: '#b0665f', md: '#50305a', nl: '#ffcb9f', nd: '#a06a84', tb: '#41274a', tl: '#2b2436', td: '#1a1626', g1: '#40303a', g2: '#130f15', haze: '#dd7d58', orb: '#ffcf8d', cloud: '#a45660' },
};
const STOPS = [[0, 'night'], [4.6, 'night'], [6.3, 'dawn'], [8.5, 'day'], [15.5, 'day'], [18.2, 'dusk'], [20.2, 'night'], [24, 'night']];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
export function palette(min) {
  const t = min / 60, i = Math.max(1, STOPS.findIndex((s) => s[0] >= t)), a = STOPS[i - 1], b = STOPS[i], f = (t - a[0]) / (b[0] - a[0] || 1), out = {};
  for (const k in P.night) out[k] = mix(P[a[1]][k], P[b[1]][k], f);
  out.dark = Math.max(0, Math.min(1, t < 7 ? (7 - t) / 1.6 : (t - 17.6) / 1.8));
  return out;
}
/** Lets the rest of the app borrow the hour. */
export function paintHour(min) {
  const c = palette(min), r = document.documentElement.style;
  r.setProperty('--sky-top', c.s1); r.setProperty('--sky-low', c.s2); r.setProperty('--light', c.s3); r.setProperty('--ground', c.g2);
}

const poly = (pts, fill, o) => svg('polygon', { points: pts.map((p) => p.map((v) => v.toFixed(1)).join()).join(' '), fill, opacity: o });

function mountain(rnd, cx, base, half, tall, c, near) {
  const N = 6, L = near ? [c.ml, c.md] : [c.fl, c.fd], jag = Array.from({ length: N + 1 }, () => [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]);
  const at = (t) => { const i = Math.min(N - 1, Math.floor(t * N)), f = t * N - i, j = [0, 1, 2].map((k) => jag[i][k] + (jag[i + 1][k] - jag[i][k]) * f), s = Math.min(1, t * 5); return { y: base - tall * (1 - t), l: cx - half * t + j[0] * half * 0.13 * s, r: cx + half * t + j[1] * half * 0.13 * s, m: cx + half * 0.1 * t + j[2] * half * 0.24 * s }; };
  const row = Array.from({ length: N + 1 }, (_, i) => at(i / N)), left = row.map((p) => [p.l, p.y]), right = row.map((p) => [p.r, p.y]), spine = row.map((p) => [p.m, p.y]);
  const g = [poly([...left, ...[...spine].reverse()], L[0]), poly([...right, ...[...spine].reverse()], L[1])];
  if (near) for (let i = 1; i < N; i++) { // facets
    const a = row[i], b = row[i + 1], u = 0.25 + rnd() * 0.5, v = 0.25 + rnd() * 0.5;
    g.push(poly([[a.l + (a.m - a.l) * u, a.y], [b.l, b.y], [b.l + (b.m - b.l) * v, b.y]], mix(L[0], rnd() < 0.5 ? c.nl : L[1], 0.26 + rnd() * 0.18), 0.6), poly([[a.m + (a.r - a.m) * u, a.y], [b.m + (b.r - b.m) * v, b.y], [b.r, b.y]], mix(L[1], rnd() < 0.5 ? L[0] : c.s1, 0.22 + rnd() * 0.2), 0.65));
  }
  const S = near ? 0.36 : 0.27, e = at(S), teeth = (from, to, down) => Array.from({ length: 5 }, (_, i) => { const f = (i + 0.5) / 5; return [from + (to - from) * f, e.y + (i % 2 ? -0.05 : 0.05 + rnd() * 0.05) * tall * down]; });
  const cap = row.filter((_, i) => i / N < S), side = (k) => cap.map((p) => [p[k], p.y]);
  g.push(poly([...side('l'), [e.l, e.y], ...teeth(e.l, e.m, 1), [e.m, e.y], ...side('m').reverse()], c.nl, near ? 1 : 0.55), poly([...side('r'), [e.r, e.y], ...teeth(e.r, e.m, 1), [e.m, e.y], ...side('m').reverse()], c.nd, near ? 1 : 0.55));
  return g;
}
function pine(x, y, s, a, b) {
  const g = [svg('rect', { x: x - s * 0.045, y: y - s * 0.12, width: s * 0.09, height: s * 0.14, fill: b })];
  for (const [w, top, low] of [[0.36, 0.62, 0.1], [0.29, 0.84, 0.36], [0.2, 1.04, 0.62]]) g.push(poly([[x, y - s * top], [x - s * w, y - s * low], [x, y - s * (low - 0.05)]], a), poly([[x, y - s * top], [x + s * w, y - s * low], [x, y - s * (low - 0.05)]], b));
  return g;
}
function cabin(x, y, s, c) {
  const wall = mix(c.md, '#7a4a35', 0.55), side = mix(c.td, '#4a2c25', 0.6), glow = mix('#8a6a4a', '#ffd38a', Math.max(0.35, c.dark));
  return svg('g', { class: 'cabin' }, svg('ellipse', { cx: x + s * 0.5, cy: y - s * 0.1, rx: s * 1.5, ry: s * 0.75, fill: 'url(#hearth)', opacity: c.dark }),
    svg('g', { class: 'smoke', fill: c.nd }, [0, 1, 2].map((i) => svg('circle', { cx: x + s * 0.86, cy: y - s * 0.98, r: s * 0.07, style: { 'animation-delay': `${-i * 2.4}s` } }))),
    poly([[x + s * 0.8, y - s * 0.9], [x + s * 0.92, y - s * 0.9], [x + s * 0.92, y - s * 0.5], [x + s * 0.8, y - s * 0.5]], side),
    poly([[x, y], [x, y - s * 0.4], [x + s * 0.27, y - s * 0.72], [x + s * 0.54, y - s * 0.4], [x + s * 0.54, y]], wall), poly([[x + s * 0.54, y], [x + s * 0.54, y - s * 0.4], [x + s * 1.1, y - s * 0.4], [x + s * 1.1, y]], side),
    poly([[x + s * 0.27, y - s * 0.79], [x + s * 0.93, y - s * 0.79], [x + s * 1.18, y - s * 0.37], [x + s * 0.58, y - s * 0.37]], c.nl), poly([[x + s * 0.27, y - s * 0.79], [x - s * 0.07, y - s * 0.36], [x + s * 0.02, y - s * 0.36], [x + s * 0.3, y - s * 0.7]], c.nd),
    [[0.68, 0.29], [0.88, 0.29]].map(([a, b]) => svg('rect', { class: 'pane', x: x + s * a, y: y - s * b, width: s * 0.13, height: s * 0.14, fill: glow })), svg('rect', { x: x + s * 0.19, y: y - s * 0.31, width: s * 0.16, height: s * 0.31, fill: mix(wall, '#000000', 0.45) }));
}

/** climb: 0 to 1 puts the climber on the path. null leaves the mountain empty. */
export function paintPeak(box, { min, climb = null, tall = 1, floor = 0.76 }) {
  const w = Math.max(320, box.clientWidth), h = box.clientHeight || 300, c = palette(min), rnd = random('home'), small = w < 700, ground = h * floor, cx = w * (small ? 0.72 : 0.57), half = Math.min(w * (small ? 0.44 : 0.21), h * 0.78), high = (ground - h * 0.13) * tall;
  const orbUp = Math.sin(Math.max(0, Math.min(1, min > 300 && min < 1170 ? (min - 300) / 870 : ((min + 270) % 1440) / 570)) * Math.PI), ox = w * (small ? 0.86 : 0.78), oy = ground - h * 0.12 - orbUp * h * 0.42;
  const el = svg('svg', { class: 'peak', viewBox: `0 0 ${w} ${h}`, width: w, height: h, 'aria-hidden': 'true' },
    svg('defs', {}, svg('linearGradient', { id: 'psky', x2: 0, y2: 1 }, svg('stop', { offset: 0, 'stop-color': c.s1 }), svg('stop', { offset: 0.42, 'stop-color': c.s2 }), svg('stop', { offset: 0.78, 'stop-color': c.s3 })),
      svg('linearGradient', { id: 'pground', x2: 0, y2: 1 }, svg('stop', { offset: 0, 'stop-color': c.g1 }), svg('stop', { offset: 1, 'stop-color': c.g2 })), svg('linearGradient', { id: 'phaze', x2: 0, y2: 1 }, svg('stop', { offset: 0, 'stop-color': c.haze, 'stop-opacity': 0 }), svg('stop', { offset: 1, 'stop-color': c.haze, 'stop-opacity': 0.5 })),
      svg('radialGradient', { id: 'porb' }, svg('stop', { offset: 0, 'stop-color': c.orb, 'stop-opacity': 0.55 }), svg('stop', { offset: 0.4, 'stop-color': c.orb, 'stop-opacity': 0.13 }), svg('stop', { offset: 1, 'stop-color': c.orb, 'stop-opacity': 0 })),
      svg('radialGradient', { id: 'hearth' }, svg('stop', { offset: 0, 'stop-color': '#ffc070', 'stop-opacity': 0.5 }), svg('stop', { offset: 1, 'stop-color': '#ffb867', 'stop-opacity': 0 })), svg('radialGradient', { id: 'lampglow' }, svg('stop', { offset: 0, 'stop-color': '#ffc98a', 'stop-opacity': 0.75 }), svg('stop', { offset: 1, 'stop-color': '#ffb867', 'stop-opacity': 0 }))),
    svg('rect', { width: w, height: h, fill: 'url(#psky)' }),
    svg('g', { opacity: c.dark }, Array.from({ length: Math.round(w / 13) }, () => svg('circle', { class: rnd() < 0.16 ? 'star twinkle' : 'star', cx: rnd() * w, cy: rnd() ** 1.4 * h * 0.6, r: 0.4 + rnd(), opacity: 0.25 + rnd() * 0.7, style: { 'animation-delay': `${-rnd() * 6}s` } }))),
    svg('circle', { cx: ox, cy: oy, r: h * 0.62, fill: 'url(#porb)' }), svg('circle', { cx: ox, cy: oy, r: h * (c.dark > 0.6 ? 0.045 : 0.062), fill: c.orb }),
    [[0.1, 0.2, 1], [0.44, 0.13, 0.7], [0.9, 0.3, 0.9]].map(([x, y, s], i) => svg('g', { class: 'cloud', fill: c.cloud, opacity: 0.5, style: { 'animation-duration': `${90 + i * 35}s` } }, [[0, 0, 1], [-0.7, 0.3, 0.7], [0.75, 0.26, 0.76], [0.1, 0.42, 1.2]].map(([a, b, r]) => svg('ellipse', { cx: w * x + a * h * 0.12 * s, cy: h * y + b * h * 0.07 * s, rx: r * h * 0.115 * s, ry: h * 0.034 * s })))));
  for (let i = 0, n = small ? 4 : 8; i < n; i++) el.append(...mountain(rnd, ((i + 0.3 + rnd() * 0.4) / n) * w, ground, w / n * (0.75 + rnd() * 0.4), high * (0.36 + rnd() * 0.22), c, false));
  el.append(svg('rect', { y: ground - high * 0.5, width: w, height: high * 0.5, fill: 'url(#phaze)', opacity: 0.7 }));
  for (const [x, a, b] of small ? [[-0.62, 0.8, 0.5]] : [[-1.95, 0.72, 0.55], [1.7, 0.85, 0.66], [2.65, 0.6, 0.44], [-1.02, 0.7, 0.68], [0.9, 0.62, 0.6]]) el.append(...mountain(rnd, cx + half * x, ground, half * a, high * b, c, true));
  el.append(...mountain(rnd, cx, ground, half, high, c, true), svg('rect', { y: ground - high * 0.34, width: w, height: high * 0.36, fill: 'url(#phaze)', opacity: 0.75 }));
  el.append(svg('rect', { y: ground - 2, width: w, height: h * 0.1, fill: c.g1 }));
  const back = []; for (let x = -10; x < w + 20; x += h * 0.045 + rnd() * h * 0.06) back.push(pine(x, ground + h * 0.012, h * (0.075 + rnd() * 0.06), c.tb, mix(c.tb, c.td, 0.5)));
  el.append(...back.flat(), svg('path', { d: `M0 ${ground}Q${w * 0.28} ${ground - h * 0.022} ${w * 0.55} ${ground + h * 0.008}T${w} ${ground - h * 0.01}V${h}H0Z`, fill: 'url(#pground)' }));

  // the way up
  const way = [[cx + half * 0.62, ground + h * 0.03], [cx + half * 0.2, ground - high * 0.08], [cx + half * 0.46, ground - high * 0.24], [cx - half * 0.12, ground - high * 0.38], [cx + half * 0.24, ground - high * 0.54], [cx - half * 0.06, ground - high * 0.7], [cx + half * 0.1, ground - high * 0.84], [cx, ground - high]];
  if (climb != null) {
    const legs = way.slice(1).map((p, i) => Math.hypot(p[0] - way[i][0], p[1] - way[i][1])), all = legs.reduce((a, b) => a + b), line = 'M' + way.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L');
    let go = Math.min(1, climb) * all, i = 0; while (i < legs.length - 1 && go > legs[i]) go -= legs[i++];
    const f = Math.min(1, go / legs[i]), me = [way[i][0] + (way[i + 1][0] - way[i][0]) * f, way[i][1] + (way[i + 1][1] - way[i][1]) * f], [tx, ty] = way.at(-1);
    el.append(svg('path', { class: 'way', d: line }), svg('path', { class: 'way been', d: `M${way.slice(0, i + 1).map((p) => p.join(' ')).join('L')}L${me.join(' ')}` }),
      svg('g', { class: climb >= 1 ? 'flag up' : 'flag' }, svg('path', { d: `M${tx} ${ty}V${ty - 24}`, stroke: '#f3e7d3', 'stroke-width': 1.8 }), svg('path', { class: 'cloth', d: `M${tx} ${ty - 24}l15 5l-15 6Z`, fill: '#f4735e', style: { 'transform-origin': `${tx}px ${ty - 18}px` } })));
    const hero = walker(false); hero.setAttribute('transform', `translate(${me[0].toFixed(1)} ${me[1].toFixed(1)}) scale(${small ? 1.15 : 1.35})`); hero.classList.add('climber'); el.append(hero);
  }
  if (h > 190) el.append(cabin(w * (small ? 0.12 : 0.79), ground + h * 0.09, h * (small ? 0.12 : 0.15), c));
  const front = small ? [[0.02, 0.16], [0.43, 0.11], [0.92, 0.2]] : [[0.225, 0.2], [0.27, 0.13], [0.345, 0.17], [0.44, 0.12], [0.5, 0.2], [0.612, 0.15], [0.765, 0.17], [0.945, 0.19], [1.0, 0.3], [0.17, 0.27]];
  front.sort((a, b) => a[1] - b[1]).forEach(([x, s]) => el.append(...pine(x * w, ground + h * (0.03 + s * 0.42), h * s * 1.25, c.tl, c.td)));
  el.append(svg('g', { opacity: c.dark }, Array.from({ length: 14 }, () => svg('circle', { class: 'firefly', cx: rnd() * w, cy: ground + rnd() * h * 0.17, r: 1.5, style: { 'animation-delay': `${-rnd() * 9}s`, 'animation-duration': `${6 + rnd() * 6}s` } }))));
  if (c.dark < 0.5) el.append(svg('g', { class: 'birds', stroke: c.s1, fill: 'none', 'stroke-width': 1.5 }, [[0, 0], [22, -9], [38, 5]].map(([a, b]) => svg('path', { d: `M${w * 0.68 + a} ${h * 0.24 + b}q5 -6 9 0q4 -6 9 0` }))));
  box.replaceChildren(el);
}

/** The way home, scrolling past for ever, behind the timer. */
export function trek(seed, min) {
  const rnd = random(seed), W = 1800, H = 340, c = palette(min);
  const layer = (cls, rough, base, tall, trees) => { const f = hills(rnd, rough, true), kids = [svg('path', { d: land(f, W, H, base, tall) })], put = []; for (let x = 20; trees && x < W - 30; x += trees[0] * (0.35 + rnd())) put.push(pine(x, base - f(x / W) * tall + 3, trees[1] * (0.7 + rnd() * 0.7), trees[2], trees[3])); const home = trees?.[4] && cabin(W * 0.62, base - f(0.62) * tall + 4, 58, { ...c, dark: 1 }); return h('div.layer.' + cls, {}, [0, 1].map(() => svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H }, [...put.flat(), ...kids, home].filter(Boolean).map((k) => k.cloneNode(true))))); };
  return h('div.trek', { 'aria-hidden': 'true', class: reduced() ? 'still' : '' }, layer('l1', 0.5, 150, 80), layer('l2', 0.8, 212, 40, [52, 44, mix(c.tb, c.td, 0.35), mix(c.tb, c.td, 0.7)]), layer('l3', 0.1, 288, 6, [190, 88, c.tl, c.td, true]),
    svg('svg', { class: 'hero', viewBox: '-60 -60 120 70', width: 240, height: 140 }, svg('defs', {}, svg('radialGradient', { id: 'lampglow' }, svg('stop', { offset: 0, 'stop-color': '#ffc98a', 'stop-opacity': 0.6 }), svg('stop', { offset: 1, 'stop-color': '#ffb867', 'stop-opacity': 0 })), svg('radialGradient', { id: 'hearth' }, svg('stop', { offset: 0, 'stop-color': '#ffc070', 'stop-opacity': 0.5 }), svg('stop', { offset: 1, 'stop-color': '#ffb867', 'stop-opacity': 0 }))), walker(true)));
}
