import { closeSheet, h, icon, sheet, toast } from './ui.js';
import { all, api, forget, put, setSettings, settings, sync, unsent, undoable } from './store.js';
import { toHHMM, toMin, today } from './time.js';
import { readIcs, writeIcs } from './ics.js';
import { setAi } from './talk.js';
import { openAlarms } from './ring.js';
import { KINDS } from './tags.js';

const PROVIDERS = {
  gemini: ['Google Gemini', 'Free. Get a key at aistudio.google.com, "Get API key". Google may use free-tier messages to improve its products.'],
  openai: ['Any other (OpenAI format)', 'OpenAI, Groq, OpenRouter, Mistral and most others. They give you an address, a model name and a key.'],
  claude: ['Claude API', 'Paid by use, separate from a Claude subscription. Get a key at platform.claude.com.'],
};

const section = (title, ...kids) => h('section', {}, h('h3', {}, title), ...kids);

export async function openSettings() {
  const s = settings();
  const about = h('textarea', { rows: 3, maxLength: 2000, onchange: () => setSettings({ about: about.value.trim() }) });
  about.value = s.about ?? '';
  const ai = h('div', {}, h('p.dim', {}, 'Checking.')), push = h('div');
  const time = (k) => h('input', { type: 'time', value: toHHMM(s[k]), 'aria-label': k === 'dayStart' ? 'From' : 'To', onchange: (e) => { const v = toMin(e.target.value); if (v != null) setSettings({ [k]: v }); } });
  sheet(h('div.card.settings', {},
    h('header', {}, h('h2', {}, 'Settings'), h('button.round', { 'aria-label': 'Close', onclick: closeSheet }, icon('close'))),
    section('You', h('div.line', {}, h('input', { value: s.name ?? '', placeholder: 'What should I call you?', 'aria-label': 'Your name', maxLength: 40, onchange: (e) => setSettings({ name: e.target.value.trim() }) })),
      h('label.field', {}, h('span', {}, 'What the assistant should know about you'), about),
      h('label.field', {}, h('span', {}, 'When I dodge things'), h('select', { onchange: (e) => setSettings({ push: e.target.value }) }, [['calm', 'Stay calm'], ['mix', 'Calm first, blunter each time'], ['blunt', 'Just be blunt']].map(([v, t]) => h('option', { value: v, selected: (s.push ?? 'calm') === v }, t)))),
      h('label.field', {}, h('span', {}, 'Open Pace on'), h('select', { onchange: (e) => setSettings({ open: e.target.value }) }, [['today', 'Today'], ['calendar', 'Calendar']].map(([v, t]) => h('option', { value: v, selected: (s.open ?? 'today') === v }, t))))),
    section('Alarms', h('div.row', {}, h('button', { onclick: openAlarms }, 'Open alarms'))),
    section('Assistant', ai),
    section('Nudges on this device', push),
    section('Your usable hours', h('p.dim', {}, 'When I pick a time for you, I stay inside these.'), h('div.line', {}, time('dayStart'), h('span.dim', {}, 'to'), time('dayEnd'))),
    section('Evening question', h('p.dim', {}, 'A nudge to colour the day, unless you already have.'), h('div.line', {}, h('label.check', {}, h('input', { type: 'checkbox', checked: s.evening !== false, onchange: (e) => setSettings({ evening: e.target.checked }) }), 'Ask me at'),
      h('input', { type: 'time', value: toHHMM(s.eveningAt ?? 1320), 'aria-label': 'Evening question at', onchange: (e) => { const v = toMin(e.target.value); if (v != null) setSettings({ eveningAt: v }); } }))),
    section('Year wall', h('label.check', {}, h('input', { type: 'checkbox', checked: Boolean(s.redDays), onchange: (e) => setSettings({ redDays: e.target.checked, from: s.from ?? today() }) }), 'Turn days I forget to mark red'), h('p.dim', {}, 'From the day you switch it on. Off, they stay dark.')),
    section('Week starts on', h('select', { 'aria-label': 'Week starts on', onchange: (e) => setSettings({ weekStart: +e.target.value }) }, [[1, 'Monday'], [0, 'Sunday']].map(([v, t]) => h('option', { value: String(v), selected: s.weekStart === v }, t)))),
    section('Backup', h('p.dim', {}, 'Save everything to a file. Load a Pace file, or an .ics from Google Calendar or college; it adds to what you have.'),
      h('div.row', {}, h('button', { onclick: save }, 'Save a file'), h('button', { onclick: load }, 'Load a file'), h('button.link', { onclick: saveIcs }, 'Save as .ics'))),
    section('This device', h('button.link.warn', { onclick: leave }, 'Sign out'))), { label: 'Settings', wide: true });
  drawPush(push);
  try { drawAi(ai, await api('ai')); } catch (e) { ai.replaceChildren(h('p.error', {}, e.message)); }
}

function drawAi(box, c, editing = !c.connected) {
  setAi(c.connected);
  if (!editing) {
    return box.replaceChildren(h('p', {}, `Connected to ${PROVIDERS[c.provider][0]}${c.model ? `, ${c.model}` : ''}. Key ends in ${c.keyEnd}.`),
      h('div.row', {}, h('button', { onclick: () => drawAi(box, c, true) }, 'Change'), h('button.link.warn', { onclick: async () => { try { drawAi(box, await api('ai', { provider: 'off' })); } catch (e) { toast(e.message); } } }, 'Disconnect')));
  }
  const provider = h('select', { 'aria-label': 'AI', onchange: () => shape() }, Object.entries(PROVIDERS).map(([k, [n]]) => h('option', { value: k, selected: c.provider === k }, n)));
  // Not a password box: browsers would fill it with the Pace passphrase.
  const key = h('input.secret', { type: 'text', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', placeholder: c.connected ? 'Leave empty to keep the current key' : 'Paste the key', 'aria-label': 'API key' });
  const model = h('input', { value: c.model ?? '', autocomplete: 'off', 'aria-label': 'Model', placeholder: 'Model' }), url = h('input', { value: c.baseUrl ?? '', placeholder: 'https://api.example.com/v1', 'aria-label': 'Address' });
  const about = h('p.dim'), err = h('p.error', { hidden: true }), btn = h('button.primary', {}, 'Connect');
  const shape = () => { about.textContent = PROVIDERS[provider.value][1]; url.hidden = provider.value !== 'openai'; model.placeholder = provider.value === 'openai' ? 'Model name' : 'Model (leave empty, I pick a good one)'; };
  shape();
  box.replaceChildren(h('form.stack', { onsubmit: async (e) => {
    e.preventDefault();
    btn.disabled = true; btn.textContent = 'Testing the key'; err.hidden = true;
    try { drawAi(box, await api('ai', { provider: provider.value, key: key.value, model: model.value, baseUrl: url.value })); toast('Connected. Talk to me.'); }
    catch (x) { err.textContent = x.message; err.hidden = false; btn.disabled = false; btn.textContent = 'Connect'; }
  } }, provider, about, url, key, model, err, h('div.row', {}, btn)));
}

async function drawPush(box) {
  const can = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!can) return box.replaceChildren(h('p.dim', {}, "This browser can't do notifications. Use Chrome or Edge."));
  const reg = await navigator.serviceWorker.getRegistration(), sub = await reg?.pushManager.getSubscription();
  const redo = () => drawPush(box);
  if (sub && Notification.permission === 'granted') {
    return box.replaceChildren(h('p', {}, 'On. I nudge you when a block starts, even when Pace is closed. There is no snooze.'), h('div.row', {},
      h('button', { onclick: async () => { try { const r = await api('push/test', {}); toast(r.sent ? 'Sent. Look at your notifications.' : "It didn't go through. Turn nudges off and on again."); } catch (e) { toast(e.message); } } }, 'Send a test'),
      h('button.link.warn', { onclick: async () => { try { await api('push/off', { endpoint: sub.endpoint }); await sub.unsubscribe(); } catch (e) { toast(e.message); } redo(); } }, 'Turn off')));
  }
  box.replaceChildren(h('p.dim', {}, 'A buzz when a block starts, with Start and Move it. Turn it on on your phone too.'), h('div.row', {}, h('button.primary', { onclick: async () => {
    try {
      if (await Notification.requestPermission() !== 'granted') return toast('Notifications are blocked for Pace. Allow them in the browser settings.');
      const { key } = await api('push'), r = await navigator.serviceWorker.ready;
      const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
      const made = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
      await api('push/on', { endpoint: made.endpoint });
    } catch (e) { toast(e.code ? e.message : "This browser wouldn't turn on notifications."); }
    redo();
  } }, 'Turn on')));
}

function save() {
  const items = KINDS.flatMap((kind) => all(kind).map(({ id, ...data }) => ({ kind, id, data })));
  const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ pace: 1, items }, null, 1)], { type: 'application/json' })), download: `pace-${today()}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function load() {
  const pick = h('input', { type: 'file', accept: '.json,application/json,.ics,text/calendar' });
  pick.addEventListener('change', async () => {
    const raw = await pick.files[0].text();
    if (/^\s*BEGIN:VCALENDAR/.test(raw)) {
      const list = readIcs(raw).slice(0, 3000); if (!list.length) return toast('No events in that file.');
      const undo = undoable(() => list.forEach((x) => put('event', x.data, x.id))); closeSheet(); return toast(`${list.length} event${list.length === 1 ? '' : 's'} added.`, undo);
    }
    try {
      const f = JSON.parse(raw);
      if (f.pace !== 1 || !Array.isArray(f.items)) throw 0;
      const good = f.items.filter((x) => KINDS.includes(x.kind) && /^[\w-]{1,64}$/.test(x.id) && x.data && typeof x.data === 'object');
      good.forEach((x) => (x.kind === 'settings' ? setSettings(x.data) : put(x.kind, x.data, x.id)));
      closeSheet();
      toast(`Loaded.`);
    } catch { toast("That isn't a Pace file."); }
  });
  pick.click();
}
function saveIcs() {
  const a = h('a', { href: URL.createObjectURL(new Blob([writeIcs(all('event'))], { type: 'text/calendar' })), download: `pace-${today()}.ics` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function leave() {
  await sync();
  if (unsent() && !confirm(`${unsent()} changes haven't reached the server and will be lost. Sign out anyway?`)) return;
  try { await api('logout', {}); } catch { /* offline: still clear this device */ }
  forget();
  location.replace('/');
}
