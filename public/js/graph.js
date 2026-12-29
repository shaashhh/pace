// The priority map. What matters more is bigger and burns brighter.
import { $, closeSheet, embers, fill, h, icon, narrow, reduced, sheet, toast } from './ui.js';
import { all, get, patch, put, remove, undoable } from './store.js';
import { slots } from './plan.js';
import { clock, dayLabel, today } from './time.js';
import { guessTag, TAGS } from './tags.js';
import { colorOf } from './colors.js';
import { random } from './scene.js';
import { startFocus } from './focus.js';
import { register } from './nav.js';

let canvas, ctx, panel, box, raf = 0, sel = null, hover = null, linking = false, heat = 1, dirtyPanel = true, seen = '';
const pts = new Map(), view = { x: 0, y: 0, k: 1, set: false };
let edges = [];
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const color = (n) => colorOf(n);
const radius = (n) => 5 + (n.weight || 3) * 3.4;

/* ---------- data ---------- */
function pull() {
  const nodes = all('node'), ids = new Set(nodes.map((n) => n.id));
  for (const id of pts.keys()) if (!ids.has(id)) { pts.delete(id); if (sel === id) sel = null; heat = 1; }
  edges = all('link').filter((l) => ids.has(l.a) && ids.has(l.b));
  for (const n of nodes) {
    const p = pts.get(n.id);
    if (p) { if (p.n.weight !== n.weight) heat = Math.max(heat, 0.5); p.n = n; if (p !== drag?.p && !tree && n.x != null && (n.x !== p.sx || n.y !== p.sy)) { p.x = p.sx = n.x; p.y = p.sy = n.y; } continue; }
    const r = random(n.id), l = edges.find((e) => (e.a === n.id && pts.has(e.b)) || (e.b === n.id && pts.has(e.a))), near = l && pts.get(l.a === n.id ? l.b : l.a), a = r() * 6.283;
    pts.set(n.id, { n, x: n.x ?? (near ? near.x + Math.cos(a) * 90 : (r() - 0.5) * 380), y: n.y ?? (near ? near.y + Math.sin(a) * 90 : (r() - 0.5) * 280), sx: n.x, sy: n.y, vx: 0, vy: 0, ph: r() * 6.283, born: performance.now() });
    heat = 1;
  }
  const now = edges.map((e) => e.id).join();
  if (now !== seen) { seen = now; heat = Math.max(heat, 0.7); }
  if (tree) { plant(); heat = 1; }
}
const near = (id) => new Set(edges.flatMap((e) => (e.a === id ? [e.b] : e.b === id ? [e.a] : [])));
const linkOf = (a, b) => edges.find((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));

/* ---------- the tree: heaviest at the top, what feeds it below ---------- */
let tree = localStorage.getItem('pace-tree') === '1';
function plant() {
  const left = new Set(pts.keys()), weight = (id) => (pts.get(id).n.weight || 3) * 10 + near(id).size; let x = 0;
  while (left.size) {
    const top = [...left].sort((a, b) => weight(b) - weight(a))[0], kids = new Map([[top, []]]), depth = new Map([[top, 0]]), line = [top]; left.delete(top);
    while (line.length) { const id = line.shift(); for (const k of [...near(id)].filter((k) => left.has(k)).sort((a, b) => weight(b) - weight(a))) { left.delete(k); kids.get(id).push(k); kids.set(k, []); depth.set(k, depth.get(id) + 1); line.push(k); } }
    const set = (id) => { const c = kids.get(id), p = pts.get(id); c.forEach(set); p.tx = c.length ? (pts.get(c[0]).tx + pts.get(c.at(-1)).tx) / 2 : (x += 138); p.ty = depth.get(id) * 138; p.up = null; c.forEach((k) => { pts.get(k).up = id; }); };
    set(top); x += 46;
  }
}
const settle = () => { let busy = 0; for (const p of pts.values()) { const dx = p.tx - p.x, dy = p.ty - p.y; p.x += dx * 0.13; p.y += dy * 0.13; busy = Math.max(busy, Math.abs(dx), Math.abs(dy)); } heat = busy > 0.4 ? 1 : 0; };

/* ---------- movement ---------- */
function push() {
  const list = [...pts.values()];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j]; let dx = b.x - a.x, dy = b.y - a.y; const d2 = Math.max(60, dx * dx + dy * dy), d = Math.sqrt(d2), f = Math.min(7, 7600 / d2) * heat, room = radius(a.n) + radius(b.n) + 58, hard = d < room ? (room - d) * 0.06 : 0;
    dx /= d; dy /= d; a.vx -= dx * (f + hard); a.vy -= dy * (f + hard); b.vx += dx * (f + hard); b.vy += dy * (f + hard);
  }
  for (const e of edges) { const a = pts.get(e.a), b = pts.get(e.b); if (!a || !b) continue; const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - 100 - radius(a.n) - radius(b.n)) * 0.02 * heat; a.vx += (dx / d) * f; a.vy += (dy / d) * f; b.vx -= (dx / d) * f; b.vy -= (dy / d) * f; }
  for (const p of list) { // where you drop something is where it stays
    p.vx -= p.x * 0.0016 * heat; p.vy -= p.y * 0.0022 * heat; p.vx *= 0.84; p.vy *= 0.84;
    if (p !== drag?.p && p.n.x == null) { p.x += p.vx; p.y += p.vy; } else p.vx = p.vy = 0;
  }
  heat = Math.max(0, heat - 0.006);
}
function fitAll() {
  const l = [...pts.values()], w = canvas.clientWidth, hh = canvas.clientHeight;
  if (!l.length || !w) { view.k = 1; view.x = w / 2; view.y = hh / 2; return; }
  const x0 = Math.min(...l.map((p) => p.x)) - 90, x1 = Math.max(...l.map((p) => p.x)) + 90, y0 = Math.min(...l.map((p) => p.y)) - 70, y1 = Math.max(...l.map((p) => p.y)) + 80;
  view.k = Math.min(1.35, Math.max(0.3, Math.min(w / (x1 - x0), hh / (y1 - y0)))); view.x = w / 2 - ((x0 + x1) / 2) * view.k; view.y = hh / 2 - ((y0 + y1) / 2) * view.k;
}

/* ---------- drawing ---------- */
const place = (p, t) => { const s = reduced() || tree || p === drag?.p ? 0 : 1; return [p.x + Math.sin(t / 2600 + p.ph) * 3 * s, p.y + Math.cos(t / 3100 + p.ph * 2) * 3.4 * s]; };
let last = 0;
function frame(t) {
  raf = 0;
  if (!canvas) return;
  if (heat > 0 || drag || t - last > 30) {
    last = t;
    if (heat > 0) { tree ? settle() : push(); if (!view.touched) fitAll(); }
    paint(t);
  }
  if (!document.hidden && !(reduced() && heat <= 0 && !drag)) raf = requestAnimationFrame(frame);
}
const wake = () => { if (!raf && canvas) raf = requestAnimationFrame(frame); };
function paint(t) {
  const dpr = Math.min(2, devicePixelRatio || 1), w = canvas.clientWidth, hh = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr); if (!view.touched) fitAll(); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, hh);
  ctx.translate(view.x, view.y); ctx.scale(view.k, view.k);
  const lit = hover ?? sel, friends = lit ? near(lit) : null, at = new Map([...pts].map(([id, p]) => [id, place(p, t)]));
  const faint = (id) => (friends && id !== lit && !friends.has(id) ? 0.28 : 1);
  ctx.lineCap = 'round';
  for (const e of edges) {
    const a = at.get(e.a), b = at.get(e.b), on = lit && (e.a === lit || e.b === lit); if (!a || !b) continue;
    const A = hex(color(pts.get(e.a).n)), B = hex(color(pts.get(e.b).n)), g = ctx.createLinearGradient(...a, ...b), o = on ? 0.95 : friends ? 0.12 : 0.36;
    g.addColorStop(0, `rgba(${A},${o})`); g.addColorStop(1, `rgba(${B},${o})`);
    ctx.strokeStyle = g; ctx.lineWidth = (on ? 2.2 : 1.4) / Math.sqrt(view.k);
    const mx = (a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.07, my = (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.07, own = tree && (pts.get(e.a).up === e.b || pts.get(e.b).up === e.a);
    ctx.beginPath(); ctx.moveTo(...a);
    if (own) { const m = (a[1] + b[1]) / 2; ctx.bezierCurveTo(a[0], m, b[0], m, ...b); } else ctx.quadraticCurveTo(mx, my, ...b);
    ctx.stroke();
    if (on && !own && !reduced()) { const u = (t / 1500 + e.id.length) % 1, v = e.a === lit ? u : 1 - u, q = (i) => (1 - v) ** 2 * a[i] + 2 * v * (1 - v) * [mx, my][i] + v * v * b[i]; ctx.fillStyle = '#ffe2bd'; ctx.beginPath(); ctx.arc(q(0), q(1), 2, 0, 7); ctx.fill(); }
  }
  if (linking && sel && cursor) { const a = at.get(sel); ctx.setLineDash([5, 6]); ctx.strokeStyle = '#ffb867'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...cursor); ctx.stroke(); ctx.setLineDash([]); }
  for (const [id, p] of pts) {
    const [x, y] = at.get(id), n = p.n, C = hex(color(n)), f = faint(id), pop = Math.min(1, (t - p.born) / 420), R = radius(n) * (reduced() ? 1 : 1 - (1 - pop) ** 3) * (id === lit ? 1.12 : 1), W = n.weight || 3;
    if (!n.done) {
      const glow = R * (1.7 + W * 0.55), g = ctx.createRadialGradient(x, y, R * 0.4, x, y, glow), breathe = reduced() ? 1 : 1 + Math.sin(t / 1700 + p.ph) * 0.1;
      g.addColorStop(0, `rgba(${C},${(0.1 + W * 0.09) * f * breathe})`); g.addColorStop(1, `rgba(${C},0)`); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, glow, 0, 7); ctx.fill();
      const s = ctx.createRadialGradient(x - R * 0.3, y - R * 0.35, 0, x, y, R), hot = 0.12 + W * 0.13;
      s.addColorStop(0, `rgba(${C.map((c) => Math.round(c + (255 - c) * hot))},${f})`); s.addColorStop(1, `rgba(${C.map((c) => Math.round(c * (0.4 + W * 0.11)))},${f})`); ctx.fillStyle = s; ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fill();
    } else { ctx.fillStyle = '#101011'; ctx.strokeStyle = `rgba(${C},${0.5 * f})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fill(); ctx.stroke(); }
    if (id === sel) { ctx.strokeStyle = '#ffe2bd'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, R + 5, 0, 7); ctx.stroke(); }
    const size = Math.max(11.5 + W * 1.1, (10 + W * 0.4) / view.k); ctx.font = `${W > 3 ? 600 : 500} ${size}px "Instrument Sans", sans-serif`; ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(236,231,222,${(n.done ? 0.45 : 0.62 + W * 0.075) * f})`;
    wrap(n.title).forEach((s, i) => { ctx.strokeStyle = `rgba(10,10,11,${0.85 * f})`; ctx.lineWidth = 3.5; ctx.strokeText(s, x, y + R + size + 4 + i * size * 1.15); ctx.fillText(s, x, y + R + size + 4 + i * size * 1.15); });
  }
}
const wraps = new Map();
function wrap(s) { // two short lines at most
  if (wraps.has(s)) return wraps.get(s);
  const out = ['']; for (const w of s.split(/\s+/)) { if ((out.at(-1) + w).length > 18 && out.at(-1)) out.push(''); out[out.length - 1] += (out.at(-1) ? ' ' : '') + w; }
  const r = out.length > 2 ? [out[0], out[1].slice(0, 16) + '…'] : out; wraps.set(s, r); return r;
}

/* ---------- hands ---------- */
let drag = null, cursor = null; const fingers = new Map();
const world = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left - view.x) / view.k, (e.clientY - r.top - view.y) / view.k]; };
const hit = (e) => { const [x, y] = world(e), slack = (e.pointerType === 'mouse' ? 5 : 14) / view.k; let best = null, d0 = 1e9; for (const [id, p] of pts) { const d = Math.hypot(p.x - x, p.y - y); if (d < radius(p.n) + slack && d < d0) { best = id; d0 = d; } } return best; };
function zoom(cx, cy, f) { const k = Math.min(3, Math.max(0.25, view.k * f)); view.x = cx - ((cx - view.x) / view.k) * k; view.y = cy - ((cy - view.y) / view.k) * k; view.k = k; view.touched = true; wake(); }
function hands() {
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); const r = canvas.getBoundingClientRect(); zoom(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0014))); }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size > 1) { drag = null; return; }
    const id = hit(e), [x, y] = world(e), p = id && !tree && pts.get(id);
    drag = { id, p, dx: p ? p.x - x : 0, dy: p ? p.y - y : 0, x: e.clientX, y: e.clientY, moved: false };
  });
  canvas.addEventListener('pointermove', (e) => {
    cursor = world(e);
    if (fingers.size === 2 && fingers.has(e.pointerId)) {
      const [a, b] = [...fingers.values()], d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); fingers.set(e.pointerId, [e.clientX, e.clientY]);
      const [c, d] = [...fingers.values()], r = canvas.getBoundingClientRect(), d1 = Math.hypot(c[0] - d[0], c[1] - d[1]);
      return zoom((c[0] + d[0]) / 2 - r.left, (c[1] + d[1]) / 2 - r.top, d1 / (d0 || 1));
    }
    if (!drag) { const id = e.pointerType === 'mouse' ? hit(e) : null; if (id !== hover) { hover = id; canvas.style.cursor = id ? 'pointer' : 'grab'; wake(); } if (linking) wake(); return; }
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    drag.moved = true; view.touched = true;
    if (drag.p) { const [x, y] = world(e); drag.p.x = x + drag.dx; drag.p.y = y + drag.dy; heat = Math.max(heat, 0.35); } else { view.x += e.clientX - drag.x; view.y += e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; }
    canvas.style.cursor = 'grabbing'; wake();
  });
  const up = (e) => {
    fingers.delete(e.pointerId);
    const d = drag; drag = null; canvas.style.cursor = 'grab';
    if (!d || e.type === 'pointercancel') return;
    if (d.moved) { if (d.p) { d.p.sx = Math.round(d.p.x); d.p.sy = Math.round(d.p.y); patch(d.id, { x: d.p.sx, y: d.p.sy }); } return; }
    if (linking && sel && d.id && d.id !== sel) return join(sel, d.id);
    if (linking) { linking = false; hint(); }
    choose(d.id);
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('pointerleave', () => { if (hover) { hover = null; wake(); } });
  canvas.addEventListener('dblclick', (e) => { if (!hit(e)) { const [x, y] = world(e); add({ x: Math.round(x), y: Math.round(y) }); } });
}
function join(a, b) {
  const l = linkOf(a, b), undo = undoable(() => (l ? remove(l.id) : put('link', { a, b })));
  linking = false; hint(); toast(l ? 'Unlinked.' : 'Linked.', undo);
}
function choose(id) { sel = id; dirtyPanel = true; drawPanel(); wake(); }

/* ---------- adding and editing ---------- */
export function add({ x = null, y = null, parent = null } = {}) {
  const title = h('input.title', { placeholder: parent ? 'What feeds it?' : 'What matters?', 'aria-label': 'Name', maxLength: 80, autocomplete: 'off' });
  let weight = parent ? Math.max(1, (get(parent)?.weight ?? 3) - 1) : 3;
  const level = weigh(() => weight, (w) => { weight = w; });
  sheet(h('form.card.edit', { onsubmit: (e) => {
    e.preventDefault(); const t = title.value.trim(); if (!t) return title.focus();
    let id; const undo = undoable(() => { id = put('node', { title: t, weight, tag: guessTag(t), note: '', done: false, x, y, at: Date.now() }); if (parent) put('link', { a: parent, b: id }); });
    closeSheet(); toast('On the map.', undo); view.touched = x != null; setTimeout(() => { if (pts.has(id)) choose(narrow() ? null : id); }, 0);
  } }, h('header', {}, h('p.eyebrow', {}, parent ? `Under ${get(parent)?.title}` : 'New priority'), h('button.round', { type: 'button', 'aria-label': 'Close', onclick: closeSheet }, icon('close'))), title, h('div.field', {}, h('span', {}, 'How much does it matter?'), level), h('div.row.end', {}, h('button', { type: 'button', onclick: closeSheet }, 'Cancel'), h('button.primary', {}, 'Add'))), { label: 'New priority' });
  title.focus();
}
const WORDS = ['Barely', 'A bit', 'It matters', 'A lot', 'Everything'];
function weigh(read, write) {
  const el = h('div.weigh', { role: 'radiogroup', 'aria-label': 'How much it matters' }), draw_ = () => fill(el, ...[1, 2, 3, 4, 5].map((w) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(read() === w), 'aria-label': WORDS[w - 1], class: w <= read() ? 'on' : '', style: { '--w': w }, onclick: () => { write(w); draw_(); } }, h('i'))), h('span', {}, WORDS[read() - 1]));
  draw_(); return el;
}
function hint() { const el = $('.maphint'); if (el) el.textContent = linking ? 'Tap the one it connects to' : narrow() ? 'Drag, pinch, tap' : tree ? 'What matters most is on top. What feeds it hangs below.' : 'Drag things around. Double-click empty space to add.'; }

function drawPanel() {
  if (!panel) return;
  if (panel.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName) && !dirtyPanel) return;
  dirtyPanel = false;
  const n = sel && get(sel);
  panel.classList.toggle('open', Boolean(n));
  if (!n) {
    const list = [...all('node')].sort((a, b) => Number(Boolean(a.done)) - Number(Boolean(b.done)) || (b.weight || 3) - (a.weight || 3));
    fill(panel, h('h2', {}, 'Brightest first'), list.length ? h('div.ranks', {}, list.map((x) => h('button', { class: x.done ? 'done' : '', style: { '--c': color(x) }, onclick: () => choose(x.id), onpointerenter: () => { hover = x.id; wake(); }, onpointerleave: () => { hover = null; wake(); } }, h('i.dot', { style: { opacity: 0.25 + (x.weight || 3) * 0.15 } }), h('span', {}, x.title), h('small', {}, x.done ? 'Done' : WORDS[(x.weight || 3) - 1])))) : h('p.dim', {}, 'Nothing here yet.'));
    return;
  }
  const save = (set) => patch(n.id, set), kin = [...near(n.id)].map(get).filter(Boolean);
  const title = h('input.title', { value: n.title, 'aria-label': 'Name', maxLength: 80, onchange: () => title.value.trim() && save({ title: title.value.trim() }) }), note = h('textarea', { rows: 3, maxLength: 1000, placeholder: 'Why it matters', 'aria-label': 'Why it matters', onchange: () => save({ note: note.value.trim() }) });
  note.value = n.note ?? '';
  fill(panel, h('header', {}, h('p.eyebrow', {}, 'Priority'), h('button.round', { 'aria-label': 'Close', onclick: () => choose(null) }, icon('close'))), title,
    weigh(() => get(n.id)?.weight || 3, (w) => save({ weight: w })),
    h('div.tags', { role: 'radiogroup', 'aria-label': 'Colour' }, Object.entries(TAGS).map(([k, t]) => h('button', { role: 'radio', 'aria-checked': String(n.tag === k), style: { '--c': t.color }, onclick: () => { save({ tag: k }); dirtyPanel = true; } }, h('i.dot'), t.name))), note,
    kin.length > 0 && h('div.kin', {}, h('span.dim', {}, 'Connected to'), kin.map((k) => h('button.link', { onclick: () => choose(k.id) }, k.title))),
    h('div.row', {}, h('button.primary', { onclick: () => add({ parent: n.id }) }, icon('plus'), 'Branch'), h('button', { onclick: () => { linking = true; hint(); if (narrow()) panel.classList.remove('open'); } }, 'Link'), h('button', { onclick: () => block(n) }, 'Give it time'), h('button', { onclick: () => { if (all('dump').filter((x) => x.today === today() && !x.done).length >= 3) return toast('Today already has three. Finish one first.'); toast('On today’s three.', undoable(() => put('dump', { text: n.title, tag: n.tag, today: today(), at: Date.now() }))); } }, 'Do today')),
    h('footer', {}, h('button.link', { onclick: () => startFocus({ title: n.title, tag: n.tag, step: 'The smallest piece of this. Which one?', guess: 25, date: today() }) }, 'Start now'), h('button.link', { onclick: (e) => { if (!n.done) embers(e.currentTarget, color(n)); toast(n.done ? 'Back on.' : 'Done. That one is behind you.', undoable(() => save({ done: !n.done }))); dirtyPanel = true; } }, n.done ? 'Not done' : 'Done'),
      h('button.link.warn', { onclick: () => { const undo = undoable(() => { edges.filter((e) => e.a === n.id || e.b === n.id).forEach((e) => remove(e.id)); remove(n.id); }); choose(null); toast('Gone.', undo); } }, 'Delete')));
}
function block(n) {
  const [s] = slots(40, 1); if (!s) return toast('Nothing free this week.');
  toast(`${n.title}: ${dayLabel(s.date)} at ${clock(s.start)}.`, undoable(() => put('event', { title: n.title, date: s.date, start: s.start, dur: 40, days: 1, tag: n.tag ?? 'other', self: true, step: '', notes: '', repeat: null })));
}

/* ---------- window ---------- */
function mount(el, bar) {
  bar.append(h('h1', { id: 'title' }, h('strong', {}, 'Priorities')), h('button.pillbtn', { onclick: () => add() }, icon('plus'), 'New'), h('div.seg', { role: 'group', 'aria-label': 'Layout' }, [['Web', false], ['Tree', true]].map(([t, v]) => h('button', { 'data-tree': String(v), 'aria-pressed': String(tree === v), onclick: () => { tree = v; localStorage.setItem('pace-tree', v ? '1' : '0'); document.querySelectorAll('[data-tree]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tree === String(v)))); if (!v) for (const p of pts.values()) if (p.n.x != null) { p.x = p.n.x; p.y = p.n.y; } view.touched = false; heat = 1; pull(); hint(); wake(); } }, t))), h('button.pillbtn.quiet', { onclick: () => { view.touched = false; heat = Math.max(heat, 0.05); fitAll(); wake(); } }, 'Fit'));
  canvas = h('canvas', { role: 'img', 'aria-label': 'Map of priorities. The list beside it has the same items.' }); ctx = canvas.getContext('2d');
  box = h('div.blank.over', { hidden: true }, h('h2', {}, 'What are you actually after?'), h('p.dim', {}, 'Put the big thing in the middle. Then ask what feeds it.'), ['CGPA above 9', 'Get fit', 'Learn CAD properly', 'Sleep like a person'].map((s) => h('button.sample', { onclick: () => put('node', { title: s, weight: 4, tag: guessTag(s), note: '', done: false, at: Date.now() }) }, s)));
  panel = h('aside.mapside'); el.append(h('div.map', {}, canvas, h('p.maphint'), box), panel);
  sel = null; linking = false; view.touched = false; dirtyPanel = true; heat = Math.max(heat, 0.15);
  hands(); hint();
}
function draw() { if (!canvas) return; pull(); box.hidden = pts.size > 0; drawPanel(); wake(); }
document.addEventListener('visibilitychange', wake);
register('graph', { mount, draw, leave: () => { cancelAnimationFrame(raf); raf = 0; canvas = panel = null; pts.clear(); hover = null; drag = null; fingers.clear(); } });
