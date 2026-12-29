// The windows of Pace and moving between them.
import { $ } from './ui.js';
export const WINDOWS = [['today', 'Today'], ['calendar', 'Calendar'], ['todo', 'To do'], ['goals', 'Goals'], ['habits', 'Habits'], ['alarms', 'Alarms'], ['graph', 'Priorities'], ['year', 'Year'], ['notes', 'Notes'], ['insights', 'Insights'], ['talk', 'Talk']];
const views = {};
export const nav = { at: null, changed: () => {} };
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
    document.documentElement.style.setProperty('--scroll', 0);
    document.querySelector('.morebtn')?.toggleAttribute('data-on', !['today', 'calendar', 'goals', 'talk'].includes(name));
    document.querySelectorAll('[data-window]').forEach((b) => (b.dataset.window === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    document.body.dataset.at = name;
    views[name].mount(stage, bar);
  }
  views[name].draw();
  nav.changed();
}
export const drawWindow = () => views[nav.at]?.draw();
