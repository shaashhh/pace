// Small helpers for building the page. Text always goes in as text, never as HTML.
export function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'style') for (const [p, x] of Object.entries(v)) p.startsWith('--') ? el.style.setProperty(p, x) : (el.style[p] = x);
    else if (k === 'class') el.className += ' ' + v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((x) => x != null && x !== false));
  return el;
}
/** Replaces what is inside el. Lists are fine and empty values are skipped. */
export const fill = (el, ...kids) => el.replaceChildren(...kids.flat(9).filter((x) => x != null && x !== false && x !== ''));
const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, props = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) if (v != null) k === 'style' ? Object.entries(v).forEach(([a, b]) => el.style.setProperty(a, b)) : k.startsWith('on') ? el.addEventListener(k.slice(2), v) : el.setAttribute(k, v);
  el.append(...kids.flat(9).filter((x) => x != null && x !== false));
  return el;
}
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const PATHS = {
  moon: 'M19.5 14.5A8 8 0 019.5 4.5a8 8 0 1010 10z', sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4', today: 'M4 11.5L12 5l8 6.5M6 10v9.5h12V10M10 19.5v-5h4v5', goals: 'M6 21V4M6 5h11l-2.5 3.5L17 12H6', more: 'M5.5 12h.01M12 12h.01M18.5 12h.01', alarms: 'M12 20.5a7 7 0 100-14 7 7 0 000 14zM12 10v3.5l2.3 1.5M4.5 6.5l3-2.5M19.5 6.5l-3-2.5',
  habits: 'M12 21a9 9 0 100-18 9 9 0 000 18zM8 12.3l2.8 2.8L16 9.6', graph: 'M12 7.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM5 20.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM19 18.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM10.8 7.2L6.2 15.8M13.3 7l4.2 7M7.5 17.6l9-1.2',
  year: 'M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4z', notes: 'M6 3.5h12v17H6zM9 8h6M9 12h6M9 16h3', insights: 'M4 19V5M4 19h16M7.5 15l4-5 3 2.5L20 6', talk: 'M4 5h16v11H10l-4 3.5V16H4z',
  fold: 'M6 14l6-6 6 6', down: 'M6 10l6 6 6-6', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', minus: 'M5 12h14', search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16.2 16.2L20.5 20.5', side: 'M4 5h16v14H4zM15 5v14', pencil: 'M4 20l1-4.5L16.5 4 20 7.5 8.5 19zM14 6.5l3.5 3.5', grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', dice: 'M5 5h14v14H5zM9 9h.01M15 15h.01M12 12h.01', pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7',
  left: 'M14 6l-6 6 6 6', right: 'M10 6l6 6-6 6', close: 'M6 6l12 12M18 6L6 18', up: 'M12 19V5M6 11l6-6 6 6',
  play: 'M8 5.5v13l10.5-6.5z', check: 'M5 12.5l4.5 4.5L19 7.5', plus: 'M12 5v14M5 12h14', repeat: 'M4 11V9a3 3 0 013-3h12m-3-3l3 3-3 3M20 13v2a3 3 0 01-3 3H5m3 3l-3-3 3-3',
  shrink: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5', grow: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  bell: 'M6 17h12l-1.5-2.5V11a4.5 4.5 0 00-9 0v3.500zM10.3 19.500a2 2 0 003.4 0M12 4v2.500',
  todo: 'M3.5 6.5l1.7 1.7L8.5 5M12 6.7h8.5M3.5 12.7l1.7 1.7 3.3-3.2M12 13h8.5M4 19h4M12 19h8.5', star: 'M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5', calendar: 'M5 6h14v13H5zM5 10.5h14M9 4v3M15 4v3', trash: 'M5 7h14M10 7V4.5h4V7M7 7l1 12h8l1-12',
};
export function icon(name) {
  const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', PATHS[name]); s.append(p);
  return s;
}
export const $ = (s, el = document) => el.querySelector(s);
export const narrow = () => matchMedia('(max-width: 820px)').matches;

let toastTimer;
/** more: extra choices, [[label, what it does]]. */
export function toast(text, undo, ask, more = []) {
  $('.toast')?.remove();
  const el = h('div.toast', { role: 'status' }, h('span', {}, text),
    ask && h('form', { onsubmit: (e) => { e.preventDefault(); const v = e.currentTarget.firstChild.value.trim(); el.remove(); if (v) ask.done(v); } }, h('input', { placeholder: ask.placeholder, 'aria-label': text, maxLength: 500, enterkeyhint: 'done', onfocus: () => clearTimeout(toastTimer) })),
    more.map(([t, fn]) => h('button.link', { onclick: () => { el.remove(); fn(); } }, t)),
    undo && h('button.link', { onclick: () => { undo(); el.remove(); } }, 'Undo'));
  if (ask) el.classList.add('asking');
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), ask ? 30000 : more.length ? 14000 : undo ? 9000 : 4500);
}

/** A dialog. Desktop: centred card. Phone: slides up from the bottom. */
export function sheet(content, { label, wide, onclose, at } = {}) {
  closeSheet();
  const d = h('dialog.sheet', { 'aria-label': label, class: wide ? 'wide' : '' }, content);
  d.addEventListener('close', () => { d.remove(); onclose?.(); });
  d.addEventListener('pointerdown', (e) => { if (e.target === d) d.dataset.out = '1'; else delete d.dataset.out; });
  d.addEventListener('click', (e) => { if (e.target === d && d.dataset.out) d.close(); });
  document.body.append(d);
  d.showModal();
  if (at && !narrow()) beside(d, at);
  return d;
}
/** Puts a card next to the thing it is about: right of it, else left, always on screen. */
function beside(d, r) {
  d.classList.add('beside');
  const w = d.offsetWidth, hh = d.offsetHeight, x = r.right + 12 + w < innerWidth - 10 ? r.right + 12 : r.left - 12 - w > 10 ? r.left - 12 - w : Math.max(10, Math.min(innerWidth - w - 10, r.left + r.width / 2 - w / 2));
  d.style.left = x + 'px'; d.style.top = Math.max(10, Math.min(innerHeight - hh - 10, r.top - 24)) + 'px';
}
/** A small menu. items: { label, hint, on, icon, warn, fn }, 'line', or an element. at: a point or a box. */
export function menu(at, items) {
  $('.menu')?.remove();
  const away = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !el.contains(e.target)) shut(); }, shut = () => { el.remove(); removeEventListener('pointerdown', away, true); removeEventListener('keydown', away, true); };
  const el = h('div.menu', { role: 'menu' }, items.filter(Boolean).map((x) => (x === 'line' ? h('hr') : x instanceof Node ? x : h('button', { role: x.on == null ? 'menuitem' : 'menuitemcheckbox', 'aria-checked': x.on == null ? null : String(x.on), class: x.warn ? 'warn' : '', onclick: () => { shut(); x.fn(); } }, h('span.mark', {}, x.on ? icon('check') : x.icon ? icon(x.icon) : null), h('span', {}, x.label), x.hint && h('kbd', {}, x.hint)))));
  el.shut = shut;
  document.body.append(el);
  const w = el.offsetWidth, hh = el.offsetHeight, x = at.right != null ? at.right - w : at.x, y = at.bottom != null ? at.bottom + 6 : at.y;
  el.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px'; el.style.top = Math.max(8, Math.min(innerHeight - hh - 8, y)) + 'px';
  setTimeout(() => { addEventListener('pointerdown', away, true); addEventListener('keydown', away, true); });
  el.addEventListener('keydown', (e) => { const l = [...el.querySelectorAll('button[role]')], d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); l[(l.indexOf(document.activeElement) + d + l.length) % l.length]?.focus(); } });
  el.tabIndex = -1; el.focus({ preventScroll: true });
  return el;
}
export const closeSheet = () => document.querySelectorAll('dialog.sheet').forEach((d) => d.close());
export const sheetOpen = () => Boolean($('dialog.sheet[open]'));

/** A few sparks where something was finished. */
export function embers(from, color = 'var(--lamp)') {
  if (reduced() || !from) return;
  const r = from.getBoundingClientRect();
  for (let i = 0; i < 12; i++) {
    const e = h('i.ember', { style: { left: r.left + r.width / 2 + 'px', top: r.top + r.height / 2 + 'px', background: color } }), a = Math.random() * 6.283, d = 22 + Math.random() * 46;
    document.body.append(e);
    e.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d - 34}px) scale(.2)`, opacity: 0 }], { duration: 600 + Math.random() * 500, easing: 'cubic-bezier(.1,.7,.3,1)' }).onfinish = () => e.remove();
  }
}
