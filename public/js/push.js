// Notifications on this device: turning them on, keeping them on, and choosing which.
import { fill, h, icon, toast } from './ui.js';
import { all, api, setSettings, settings } from './store.js';
import { events, goals } from './plan.js';
import { clock, dayLabel, nowMin, today, toHHMM, toMin } from './time.js';
import { NOTIFY, rest } from './reminders.js';

const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const phone = () => /Android|iPhone|iPad/.test(navigator.userAgent), installed = () => matchMedia('(display-mode: standalone)').matches;
function deviceName() {
  const u = navigator.userAgent, what = /Android/.test(u) ? 'Android phone' : /iPhone|iPad/.test(u) ? 'iPhone' : /Windows/.test(u) ? 'Windows laptop' : /Mac/.test(u) ? 'Mac' : 'Computer';
  return `${what}, ${/Edg\//.test(u) ? 'Edge' : /Firefox/.test(u) ? 'Firefox' : /SamsungBrowser/.test(u) ? 'Samsung Internet' : 'Chrome'}`;
}
const current = async () => (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null;
const hand = (s, old) => { const j = s.toJSON(); return api('push/on', { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, name: deviceName(), old }); };

/** Each time Pace opens: hands the address over again, and replaces one made for another key. Never asks for anything. */
export async function keepPush() {
  if (!can() || Notification.permission !== 'granted') return;
  try { const s = await current(); if (s) await hand(s); else if (localStorage.getItem('pace-push') === '1') await turnOn(); } catch { /* next time */ }
}
/** Must come from a tap: browsers only ask then. */
export async function turnOn() {
  if (await Notification.requestPermission() !== 'granted') throw Object.assign(new Error('blocked'), { code: 'blocked' });
  const { key } = await api('push'), r = await navigator.serviceWorker.ready, raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const old = await r.pushManager.getSubscription(); let s = old;
  if (old && !same(old.options?.applicationServerKey, raw)) { await old.unsubscribe(); s = null; }
  s ??= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
  await hand(s, old?.endpoint); localStorage.setItem('pace-push', '1');
}
const same = (a, b) => { const x = a && new Uint8Array(a); return !x || (x.length === b.length && x.every((v, i) => v === b[i])); };
export async function turnOff() { localStorage.removeItem('pace-push'); if (!can()) return; const s = await current(); if (s) { await api('push/off', { endpoint: s.endpoint }).catch(() => {}); await s.unsubscribe(); } }
const trying = async (fn) => { try { await fn(); return true; } catch (e) { toast(e.code === 'blocked' ? 'Notifications are blocked for Pace. Allow them in the site settings, then press again.' : e.code ? e.message : "This browser wouldn't turn them on. Chrome will."); return false; } };

/* ---------- the invitation on Today ---------- */
export function pushCard(redo) {
  if (!can() || localStorage.getItem('pace-push-no') || localStorage.getItem('pace-push') === '1' || Notification.permission === 'denied') return null;
  return h('section.askpush', {}, h('span.face', {}, icon('bell')), h('div', {}, h('b', {}, phone() ? 'Let Pace reach this phone' : 'Let Pace reach this laptop'), h('small', {}, 'Blocks, to-dos and deadlines, even when it is closed.')),
    h('button.primary', { onclick: async () => { if (await trying(turnOn)) { toast('On. Sending you one now.'); api('push/test', { endpoint: (await current())?.endpoint }).catch(() => {}); } redo(); } }, 'Turn on'), h('button.round.small', { 'aria-label': 'Not now', onclick: () => { localStorage.setItem('pace-push-no', '1'); redo(); } }, icon('close')));
}
/** Learns whether this device is already on, for devices that turned it on before this was kept. */
export async function knowPush() { if (can() && Notification.permission === 'granted' && await current().catch(() => null)) localStorage.setItem('pace-push', '1'); }

/* ---------- in Settings ---------- */
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 2 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : dayLabel(today(new Date(t))); };
export async function drawPush(box) {
  const redo = () => drawPush(box), mine = can() && Notification.permission === 'granted' ? await current().catch(() => null) : null, list = await api('push/devices').catch(() => []);
  const test = (later) => async () => { try { const r = await api('push/test', { later, endpoint: mine.endpoint }); toast(later ? 'Lock the screen now. It comes within two minutes.' : r.sent ? 'Sent. Look at your notifications.' : "It didn't go through. Turn it off and on again."); if (!later) setTimeout(redo, 800); } catch (e) { toast(e.message); } };
  const cfg = { ...NOTIFY, ...settings().notify }, set = (x) => { setSettings({ notify: { ...settings().notify, ...x } }); redo(); };
  const row = (k, name, say, extra) => h('div.nrow', {}, h('label.check', {}, h('input', { type: 'checkbox', checked: cfg[k] !== false, onchange: (e) => set({ [k]: e.target.checked }) }), h('span', {}, h('b', {}, name), h('small', {}, say))), cfg[k] !== false && extra);
  const time = (label, v, put) => h('input', { type: 'time', value: toHHMM(v), 'aria-label': label, onchange: (e) => { const m = toMin(e.target.value); if (m != null) put(m); } });
  const s = settings(), coming = h('div.coming');
  fill(box, !can() ? h('p.dim', {}, "This browser can't do notifications. Use Chrome.")
    : mine ? h('div', {}, h('p', {}, h('b', {}, phone() ? 'This phone is on.' : 'This laptop is on.'), ' They arrive even when Pace is closed.'), h('div.row', {}, h('button', { onclick: test(false) }, 'Test now'), h('button', { onclick: test(true) }, 'Test with the screen off'), h('button.link.warn', { onclick: async () => { await turnOff(); redo(); } }, 'Turn off here')))
      : h('div', {}, h('p.dim', {}, `Off on this ${phone() ? 'phone' : 'laptop'}. Each device is turned on by itself.`), h('div.row', {}, h('button.primary', { onclick: async () => { if (await trying(turnOn)) toast('On.'); redo(); } }, 'Turn on here'))),
    phone() && h('details.phonehelp', { open: !mine || undefined }, h('summary', {}, 'Make sure they arrive on this phone'), h('ol', {}, !installed() && h('li', {}, 'In Chrome, open the ', h('b', {}, '⋮'), ' menu and press ', h('b', {}, 'Add to Home screen'), ', then ', h('b', {}, 'Install'), '. Open Pace from its icon from now on.'),
      h('li', {}, 'Press Turn on above, and Allow.'), h('li', {}, 'Phone Settings, Apps, ', h('b', {}, 'Chrome'), ', App battery usage: allow background use and pick ', h('b', {}, 'Unrestricted'), '. Chrome carries the notifications, so it must not be put to sleep.'), h('li', {}, 'Press ', h('b', {}, 'Test with the screen off'), ' and lock the phone.'))),
    list.length > 0 && h('ul.devices', {}, list.map((d) => h('li', {}, h('span', {}, h('b', {}, d.name), h('small', {}, d.endpoint === mine?.endpoint ? 'this one, ' : '', d.last ? `reached ${ago(d.last)}` : 'nothing sent yet', d.code && (d.code < 200 || d.code > 299) ? '. The last one failed' : '')), d.endpoint !== mine?.endpoint && h('button.link', { onclick: async () => { await api('push/off', { endpoint: d.endpoint }); redo(); } }, 'Remove')))),
    h('div.nrows', {}, row('blocks', 'Blocks', 'Before each one, and when yours begin', h('select', { 'aria-label': 'How long before a block', onchange: (e) => set({ lead: +e.target.value }) }, [[0, 'at the start'], [5, '5 min before'], [10, '10 min before'], [15, '15 min before'], [30, '30 min before'], [60, '1 hour before']].map(([v, t]) => h('option', { value: String(v), selected: cfg.lead === v }, t)))),
      cfg.blocks && row('again', 'One more push', 'Ten minutes in, if you have not started'), row('todos', 'To-dos', 'On the day, and an hour before a time'), row('deadlines', 'Exams and deadlines', 'A week, three days and a day before', time('Checked at', cfg.checkAt, (m) => set({ checkAt: m }))),
      row('morning', 'The day ahead', 'One summary in the morning', time('Morning summary at', cfg.morningAt ?? s.dayStart, (m) => set({ morningAt: m }))), row('habits', 'Habits', 'At the time each one has'),
      h('div.nrow', {}, h('label.check', {}, h('input', { type: 'checkbox', checked: s.evening !== false, onchange: (e) => { setSettings({ evening: e.target.checked }); redo(); } }), h('span', {}, h('b', {}, 'How was today?'), h('small', {}, 'Unless you already coloured the day'))), s.evening !== false && time('Evening question at', s.eveningAt ?? 1320, (m) => { setSettings({ eveningAt: m }); redo(); })),
      h('div.nrow', {}, h('label.check', {}, h('input', { type: 'checkbox', checked: cfg.alarms === true, onchange: (e) => set({ alarms: e.target.checked }) }), h('span', {}, h('b', {}, 'Loud alarms'), h('small', {}, "Off: your phone's own alarm wakes you better"))))),
    h('button.link', { onclick: () => { const l = rest({ events: events(), sessions: all('session'), habits: all('habit'), marks: all('mark'), days: all('day'), alarms: all('alarm'), logs: all('log'), nights: all('night'), todos: all('dump'), goals: goals(), settings: settings(), date: today(), min: nowMin(), at: Date.now() }); fill(coming, l.length ? h('ul', {}, l.map(([m, n]) => h('li', {}, h('time', {}, clock(m)), h('span', {}, h('b', {}, n.title), h('small', {}, n.body.split('\n')[0]))))) : h('p.dim', {}, 'Nothing more today.')); } }, 'What will I still get today?'), coming);
}
