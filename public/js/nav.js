// The windows of Pace and moving between them.
import { $ } from './ui.js';
export const WINDOWS = [['calendar', 'Calendar'], ['habits', 'Habits'], ['graph', 'Priorities'], ['year', 'Year'], ['notes', 'Notes'], ['insights', 'Insights']];
const views = {};
export const nav = { at: null };
/** view: { mount(root, bar), draw(), leave?() } */
export const register = (name, view) => { views[name] = view; };
export function openWindow(name) {
  if (!views[name] || !$('#stage')) return;
  if (nav.at !== name) {
    views[nav.at]?.leave?.();
    nav.at = name;
    localStorage.setItem('pace-window', name);
    const stage = $('#stage'), bar = $('#bar');
    stage.replaceChildren(); bar.replaceChildren();
    stage.className = `w-${name}`;
    stage.scrollTop = 0;
    document.querySelectorAll('[data-window]').forEach((b) => (b.dataset.window === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    views[name].mount(stage, bar);
  }
  views[name].draw();
}
export const drawWindow = () => views[nav.at]?.draw();
