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
const NS = 'http://www.w3.org/2000/svg';
const PATHS = {
  left: 'M14 6l-6 6 6 6', right: 'M10 6l6 6-6 6', close: 'M6 6l12 12M18 6L6 18', up: 'M12 19V5M6 11l6-6 6 6',
  play: 'M8 5.5v13l10.5-6.5z', check: 'M5 12.5l4.5 4.5L19 7.5', plus: 'M12 5v14M5 12h14', repeat: 'M4 11V9a3 3 0 013-3h12m-3-3l3 3-3 3M20 13v2a3 3 0 01-3 3H5m3 3l-3-3 3-3',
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
export function toast(text, undo) {
  $('.toast')?.remove();
  const el = h('div.toast', { role: 'status' }, h('span', {}, text),
    undo && h('button.link', { onclick: () => { undo(); el.remove(); } }, 'Undo'));
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), undo ? 9000 : 4500);
}

/** A dialog. Desktop: centred card. Phone: slides up from the bottom. */
export function sheet(content, { label, wide, onclose } = {}) {
  closeSheet();
  const d = h('dialog.sheet', { 'aria-label': label, class: wide ? 'wide' : '' }, content);
  d.addEventListener('close', () => { d.remove(); onclose?.(); });
  d.addEventListener('pointerdown', (e) => { if (e.target === d) d.dataset.out = '1'; else delete d.dataset.out; });
  d.addEventListener('click', (e) => { if (e.target === d && d.dataset.out) d.close(); });
  document.body.append(d);
  d.showModal();
  return d;
}
export const closeSheet = () => document.querySelectorAll('dialog.sheet').forEach((d) => d.close());
export const sheetOpen = () => Boolean($('dialog.sheet[open]'));
