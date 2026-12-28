// Writes a fingerprint of the app into sw.js so every device picks up the new version.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const at = new URL('./public/', import.meta.url);
export function fingerprint() {
  const h = createHash('sha256');
  const walk = (dir) => readdirSync(new URL(dir, at), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).forEach((f) => (f.isDirectory() ? walk(`${dir}${f.name}/`) : h.update(dir + f.name).update(f.name === 'sw.js' ? readFileSync(new URL(dir + f.name, at), 'utf8').replace(/const VERSION = '.*?'/, '') : readFileSync(new URL(dir + f.name, at)))));
  walk('');
  return h.digest('hex').slice(0, 10);
}
export const stamped = () => /const VERSION = '(.*?)'/.exec(readFileSync(new URL('sw.js', at), 'utf8'))[1];
if (process.argv[1] === new URL(import.meta.url).pathname) { const f = new URL('sw.js', at); writeFileSync(f, readFileSync(f, 'utf8').replace(/const VERSION = '.*?'/, `const VERSION = '${fingerprint()}'`)); console.log(stamped()); }
