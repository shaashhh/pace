import { closeSheet, fill, h, icon, sheet, toast } from './ui.js';
import { all, api, forget, put, setSettings, settings, sync, unsent, undoable } from './store.js';
import { toHHMM, toMin, today } from './time.js';
import { readIcs, writeIcs } from './ics.js';
import { setAi } from './talk.js';
import { editSubjects } from './colors.js';
import { QUOTES } from './quotes.js';
import { openAlarms } from './ring.js';
import { KINDS } from './tags.js';

/** What to choose from when adding an AI. The known ones fill in their own address and models. */
const AIS = {
  groq: { name: 'Groq', provider: 'openai', url: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b, qwen/qwen3.8-27b', about: 'Free and fast. Get a key at console.groq.com. If the first model is out, I use the second.' },
  gemini: { name: 'Google Gemini', provider: 'gemini', about: 'Free. Get a key at aistudio.google.com, "Get API key". Google may use free-tier messages to improve its products.' },
  openrouter: { name: 'OpenRouter', provider: 'openai', url: 'https://openrouter.ai/api/v1', about: 'One key for many models. Free ones end in ":free". Copy the model name from openrouter.ai.' },
  claude: { name: 'Claude API', provider: 'claude', about: 'Paid by use, separate from a Claude subscription. Get a key at platform.claude.com.' },
  other: { name: 'Any other (OpenAI format)', provider: 'openai', about: 'Most others work. They give you an address, a model name and a key.' },
};
const kindOf = (c) => (c.provider !== 'openai' ? c.provider : Object.keys(AIS).find((k) => AIS[k].url === c.baseUrl) ?? 'other');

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
    section('Quotes and colours', h('div.row', {}, h('button', { onclick: editQuotes }, 'Quotes'), h('button', { onclick: editSubjects }, 'Subjects'))),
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

/** Your own lines, and which of the others may show. */
export function editQuotes() {
  const card = h('div.card.quotecard'), text = h('input', { placeholder: 'A line that gets you moving', 'aria-label': 'Quote', maxLength: 160 }), by = h('input', { placeholder: 'Who said it (optional)', 'aria-label': 'Who said it', maxLength: 60 });
  const paint = () => {
    const s = settings(), own = s.quotes ?? [], off = new Set(s.quotesOff ?? []), line = (q, on, press, label) => h('div.qline', { class: on ? '' : 'off' }, h('div', {}, h('p', {}, q.text), q.by && h('small.dim', {}, q.by)), h('button.link', { onclick: press, 'aria-label': `${label}: ${q.text}` }, label));
    fill(card, h('header', {}, h('h2', {}, 'Quotes'), h('button.round', { 'aria-label': 'Close', onclick: closeSheet }, icon('close'))), h('p.dim', {}, 'They take turns on Today. Tap one there for the next. Late at night only the calm ones show.'),
      h('form.stack', { onsubmit: (e) => { e.preventDefault(); const t = text.value.trim(); if (!t) return text.focus(); setSettings({ quotes: [{ text: t, by: by.value.trim() }, ...own.filter((q) => q.text !== t)].slice(0, 200) }); text.value = by.value = ''; paint(); } }, text, by, h('div.row', {}, h('button.primary', {}, 'Add mine'))),
      own.length > 0 && h('h3', {}, 'Yours'), own.map((q) => line(q, true, () => { const undo = undoable(() => setSettings({ quotes: own.filter((x) => x !== q) })); paint(); toast('Gone.', () => { undo(); paint(); }); }, 'Remove')),
      h('h3', {}, 'The rest'), QUOTES.map((q) => { const on = !off.has(q.text); return line(q, on, () => { on ? off.add(q.text) : off.delete(q.text); setSettings({ quotesOff: [...off] }); paint(); }, on ? 'Hide' : 'Show'); }));
  };
  paint(); sheet(card, { label: 'Quotes' });
}

/** The AIs in the order they are asked: the first answers, the rest step in when it can't. */
function drawAi(box, c) {
  setAi(c.connected);
  if (!c.connected) return editAi(box, c);
  const change = async (body, said) => { try { drawAi(box, await api('ai', body)); toast(said); } catch (e) { toast(e.message); } };
  box.replaceChildren(h('p.dim', {}, c.list.length > 1 ? 'I ask the first one. When it fails or hits its limit, the next steps in.' : 'Add a second one and it steps in when this one hits its limit.'),
    h('ol.ais', {}, c.list.map((x, i) => {
      const out = h('div.score', { hidden: true, 'aria-live': 'polite' });
      return h('li', {}, h('div', {}, h('b', {}, x.name), h('small.dim', {}, `${x.using.join(', ')}. Key ends in ${x.keyEnd}.`)),
        h('div.mini', {}, i > 0 && h('button.link', { onclick: () => change({ action: 'first', id: x.id }, `${x.name} goes first.`) }, 'Ask first'),
          h('button.link', { onclick: (e) => testAi(x, out, e.currentTarget) }, 'Test my AI'), h('button.link', { onclick: () => editAi(box, c, x) }, 'Change'),
          h('button.link.warn', { onclick: () => change({ action: 'remove', id: x.id }, `${x.name} is gone. So is its key.`) }, 'Remove')), out);
    })), h('div.row', {}, h('button', { onclick: () => editAi(box, c) }, icon('plus'), 'Add another AI')));
}

function editAi(box, c, x = null) {
  const have = c.list.map(kindOf), start = x ? kindOf(x) : Object.keys(AIS).find((k) => !have.includes(k)) ?? 'other';
  const kind = h('select', { 'aria-label': 'AI', onchange: () => shape(true) }, Object.entries(AIS).map(([k, a]) => h('option', { value: k, selected: k === start }, a.name)));
  // Not a password box: browsers would fill it with the Pace passphrase.
  const key = h('input.secret', { type: 'text', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', placeholder: x ? 'Leave empty to keep the current key' : 'Paste the key', 'aria-label': 'API key' });
  const model = h('input', { value: x?.model ?? '', autocomplete: 'off', 'aria-label': 'Model' }), url = h('input', { value: x?.baseUrl ?? '', placeholder: 'https://api.example.com/v1', 'aria-label': 'Address' });
  const about = h('p.dim'), err = h('p.error', { hidden: true }), btn = h('button.primary', {}, 'Connect');
  const shape = (fresh) => {
    const a = AIS[kind.value];
    about.textContent = a.about; url.hidden = kind.value !== 'other'; model.placeholder = a.provider === 'openai' ? 'Model name' : 'Model (leave empty, I pick a good one)';
    if (fresh) { url.value = a.url ?? ''; model.value = a.model ?? ''; }
  };
  shape(!x);
  box.replaceChildren(h('form.stack', { onsubmit: async (e) => {
    e.preventDefault();
    btn.disabled = true; btn.textContent = 'Testing the key'; err.hidden = true;
    try { drawAi(box, await api('ai', { id: x?.id, provider: AIS[kind.value].provider, key: key.value, model: model.value, baseUrl: url.value })); toast('Connected. Talk to me.'); }
    catch (z) { err.textContent = z.message; err.hidden = false; btn.disabled = false; btn.textContent = 'Connect'; }
  } }, kind, about, url, key, model, err, h('div.row', {}, btn, c.connected && h('button', { type: 'button', onclick: () => drawAi(box, c) }, 'Back'))));
}

/** Eighteen messy sentences, six at a time, on a pretend calendar. */
async function testAi(x, out, btn) {
  const parts = 3, all = [], say = (t) => out.replaceChildren(h('p.dim', {}, t));
  let ms = 0, model = '', waits = 0;
  btn.disabled = true; out.hidden = false;
  try {
    for (let part = 0; part < parts; part++) {
      say(`Asking ${x.name}, ${part * 6} of 18 sentences done. Nothing goes on your calendar.`);
      try { const r = await api('ai/trial', { id: x.id, part }); all.push(...r.results); ms += r.ms; model = r.model; }
      catch (e) { // free plans allow only so much a minute
        if (!['ai_limit', 'ai_down'].includes(e.code) || waits++ >= 3) throw e;
        say(`${e.message} Free plans have a limit each minute, so I try again in one. Keep this open.`);
        await new Promise((ok) => setTimeout(ok, 61000)); part--;
        if (!out.isConnected) return;
      }
    }
    const right = all.filter((r) => r.ok).length, wrong = all.filter((r) => !r.ok);
    out.replaceChildren(h('p', {}, h('b', {}, `${right} of ${all.length} right`), h('span.dim', {}, `, ${model}, about ${Math.max(1, Math.round(ms / parts / 1000))} s an answer`)),
      wrong.length ? h('ul', {}, wrong.map((r) => h('li', {}, r.say))) : h('p.dim', {}, 'Nothing got past it.'));
  } catch (e) { out.replaceChildren(h('p.error', {}, `${e.message}${all.length ? ` It had ${all.filter((r) => r.ok).length} of ${all.length} right by then.` : ''}`)); }
  finally { btn.disabled = false; }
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
