// The colour codes. A colour always means the same kind of thing.
export const TAGS = {
  exam: { name: 'Exam', color: '#f4735e' },
  study: { name: 'Study', color: '#e8b04a' },
  class: { name: 'Class', color: '#5db0e8' },
  project: { name: 'Project', color: '#b087ee' },
  life: { name: 'Life', color: '#93bb74' },
  people: { name: 'People', color: '#e38db6' },
  body: { name: 'Body', color: '#4dbba7' },
  other: { name: 'Other', color: '#c4b08a' },
};

/* ---------- shades: every kind has a family of its own ---------- */
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), gam = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
/** #rrggbb to lightness, strength and hue, the way eyes see them (OKLCH), and back. */
export function toLch(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180) / Math.PI];
}
export function fromLch(L, C, H) {
  for (let c = C; ; c -= 0.005) { // weaker until a screen can show it
    const a = Math.cos((H * Math.PI) / 180) * c, b = Math.sin((H * Math.PI) / 180) * c, l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (c <= 0.005 || rgb.every((v) => v > -0.002 && v < 1.002)) return '#' + rgb.map((v) => Math.round(Math.min(1, Math.max(0, gam(Math.max(0, v)))) * 255).toString(16).padStart(2, '0')).join('');
  }
}
/** Any colour, kept bright enough to read in a dark room. null when it is not a colour. */
export function readable(hex) {
  if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return null;
  const [L, C, H] = toLch(hex); return L >= 0.55 && L <= 0.93 ? hex.toLowerCase() : fromLch(Math.min(0.93, Math.max(0.55, L)), C, H);
}
/** Six per kind: its own colour, a neighbour on each side, then paler, deeper and dustier. */
export const SHADES = Object.fromEntries(Object.entries(TAGS).map(([k, { color }]) => { const [L, C, H] = toLch(color); return [k, [color, fromLch(L, C, H + 32), fromLch(L, C, H - 32), fromLch(Math.min(0.9, L + 0.12), C * 0.62, H), fromLch(L - 0.13, C * 1.05, H), fromLch(L - 0.03, C * 0.36, H)]]; }));
SHADES.other = [TAGS.other.color, '#f0923f', '#54cbe0', '#ead558', '#9c8861', '#a5a2ab'];
/** The words people and AIs use for colours. */
export const COLORS = { red: '#ef5b5b', coral: '#f4735e', orange: '#f0923f', amber: '#e8b04a', yellow: '#ead558', lime: '#b5d450', green: '#6fc36b', mint: '#7fdcb0', teal: '#4dbba7', cyan: '#54cbe0', blue: '#5b9df0', indigo: '#8a8cf5', purple: '#b087ee', magenta: '#d678dd', pink: '#f08ab8', rose: '#e8708f', brown: '#b98a63', grey: '#a5a2ab', gray: '#a5a2ab', white: '#e6e0d8' };
export const asColor = (v) => COLORS[String(v ?? '').trim().toLowerCase()] ?? readable(v);

/** The subject a name belongs to: "Thermo lab" is Thermo. The longest name wins. */
export function subjectIn(list, title, tag) {
  const near = (s) => s.tag === tag || (['study', 'class', 'project'].includes(s.tag) && ['study', 'class', 'project'].includes(tag)); // exams stay exam-coloured unless told otherwise
  return list.filter((s) => s.name && near(s) && new RegExp(`(?<![\\p{L}\\p{N}])${s.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${s.name.length > 3 ? '' : '(?![\\p{L}\\p{N}])'}`, 'iu').test(title ?? '')).sort((a, b) => b.name.length - a.name.length)[0] ?? null;
}
/** "Study thermo unit 3" is probably about "Thermo". */
export function subjectName(title) {
  const words = String(title ?? '').split(/[:,(]/)[0].split(/\s+/).filter((w) => w && !/^(?:study|studying|revise|revision|read|reading|do|finish|start|practi[cs]e|extra|the|a|my|for|of|on|with|to|and|lab|class|lecture|tutorial|session|test|exam|quiz|notes|chapter|unit|assignment|homework|problems?|\d+\S*)$/i.test(w));
  const name = (words.length ? words.slice(0, 2).join(' ') : String(title ?? '').trim()).slice(0, 40); return name ? name[0].toUpperCase() + name.slice(1) : '';
}

/** How a day went. These three stay apart for colour-blind eyes too. */
export const MOODS = {
  good: { name: 'Good', color: '#3fae86' },
  ok: { name: 'So-so', color: '#c98d20' },
  bad: { name: 'Rough', color: '#c4402f' },
};
/** Every kind of record Pace keeps. The server refuses anything else. */
export const KINDS = ['event', 'dump', 'session', 'msg', 'settings', 'habit', 'mark', 'day', 'node', 'link', 'note', 'goal', 'log', 'alarm', 'joy', 'learn', 'night', 'subject'];
/** Tags for things that only happen if you begin them. */
export const SELF_START = new Set(['study', 'project']);

const HINTS = [
  ['exam', /\b(exam|test|quiz|midterm|end ?sem|viva|practicals?|cie|see)\b/i],
  ['class', /\b(class|lecture|lab|tutorial|seminar|workshop)\b/i],
  ['study', /\b(study|revise|revision|read|notes|chapter|unit|problems?|assignment|homework|practi[cs]e|self-test|cgpa|gpa|grades?|maths?|statistics|thermo\w*|mechanics|metrology|pages)\b/i],
  ['project', /\b(project|build|code|cad|design|report|draft|internship|career|engineer|portfolio|job)\b/i],
  ['body', /\b(yoga|gym|fit|water|stretch|steps|run|walk|workout|football|cricket|badminton|swim|sleep|doctor|dentist)\b/i],
  ['people', /\b(meet|meeting|call|team|dinner|lunch|party|birthday|friends?|mom|dad|date with)\b/i],
  ['life', /\b(scroll\w*|phone|screen|enjoy|life|happy|buy|pay|laundry|clean|groceries|bank|pack|travel|train|flight|haircut)\b/i],
];
export const guessTag = (text) => HINTS.find(([, re]) => re.test(text))?.[0] ?? 'other';

const FACES = [[/\b(?:water|drink|hydrat)/i, '💧'], [/\b(?:read|book|pages)/i, '📖'], [/\b(?:gym|lift|workout|push.?up)/i, '🏋️'], [/\b(?:run|jog)/i, '🏃'], [/\b(?:walk|steps)/i, '🥾'], [/\b(?:yoga|stretch)/i, '🧘'], [/\b(?:phone|scroll|screen|insta)/i, '📵'], [/\b(?:sleep|bed)/i, '🌙'], [/\b(?:wake|early|morning)/i, '🌅'], [/\b(?:journal|write|diary)/i, '✏️'], [/\b(?:music|song|guitar|sing)/i, '🎧'], [/\b(?:good thing|grateful|happy|joy|enjoy|life)/i, '🌻'], [/\b(?:explain|learn|understand|teach)/i, '💡'], [/\b(?:cgpa|gpa|exam|marks)/i, '🎓'], [/\b(?:study|revise|question|statistics|thermo|mechanics)/i, '📐'], [/\b(?:draw|sketch|paint|art)/i, '🎨'], [/\b(?:cook|eat|food|breakfast|protein)/i, '🍳'], [/\b(?:friend|call|mom|family|people)/i, '☎️'], [/\b(?:clean|room|laundry)/i, '🧺'], [/\b(?:code|cad|project|build)/i, '🛠️'], [/\b(?:save|money|spend)/i, '🪙'], [/\b(?:cycle|bike)/i, '🚲'], [/\b(?:fit|move|sport|football|cricket|badminton)/i, '⚡']];
export const face = (x) => x.emoji || FACES.find(([re]) => re.test(x.name ?? x.title ?? ''))?.[1] || { study: '📐', body: '⚡', life: '🌿', people: '☎️', project: '🛠️', exam: '🎓' }[x.tag] || '🌱';
