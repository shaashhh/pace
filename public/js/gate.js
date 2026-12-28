// First visit: set a passphrase. New device: type it once.
import { h } from './ui.js';
import { api } from './store.js';

const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function stretch(pass, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: new TextEncoder().encode(salt) }, key, 256));
}

export function gate(status) {
  return new Promise((done) => {
    const fresh = status.setup, err = h('p.error', { hidden: true, role: 'alert' });
    const a = h('input', { type: 'password', placeholder: 'Passphrase', 'aria-label': 'Passphrase', autocomplete: fresh ? 'new-password' : 'current-password', autofocus: true });
    const b = h('input', { type: 'password', placeholder: 'Again', 'aria-label': 'Passphrase again', autocomplete: 'new-password' });
    const btn = h('button.primary', {}, fresh ? 'Make it mine' : 'Open');
    const el = h('main.gate', {}, h('div.dots', {}, h('i'), h('i'), h('i.on'), h('i')), h('h1', {}, 'pace'),
      h('p.dim', {}, fresh ? 'Pick a passphrase. Eight characters or more. There is no reset, so write it down.' : 'Your passphrase, once on this device.'),
      h('form.stack', { onsubmit: async (e) => {
        e.preventDefault();
        const fail = (t) => { err.textContent = t; err.hidden = false; btn.disabled = false; };
        if (fresh && a.value.length < 8) return fail('A bit longer. Eight at least.');
        if (fresh && a.value !== b.value) return fail("Those two don't match.");
        btn.disabled = true; err.hidden = true;
        try {
          const salt = fresh ? hex(crypto.getRandomValues(new Uint8Array(16))) : status.salt;
          await api(fresh ? 'setup' : 'login', { salt, proof: await stretch(a.value, salt) });
          el.remove(); done();
        } catch (x) { fail(x.message); }
      } }, a, fresh && b, err, btn));
    document.body.append(el);
    a.focus();
  });
}
