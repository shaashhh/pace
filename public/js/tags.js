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
/** How a day went. These three stay apart for colour-blind eyes too. */
export const MOODS = {
  good: { name: 'Good', color: '#3fae86' },
  ok: { name: 'So-so', color: '#c98d20' },
  bad: { name: 'Rough', color: '#c4402f' },
};
/** Every kind of record Pace keeps. The server refuses anything else. */
export const KINDS = ['event', 'dump', 'session', 'msg', 'settings', 'habit', 'mark', 'day', 'node', 'link', 'note'];
/** Tags for things that only happen if you begin them. */
export const SELF_START = new Set(['study', 'project']);

const HINTS = [
  ['exam', /\b(exam|test|quiz|midterm|end ?sem|viva|practicals?|cie|see)\b/i],
  ['class', /\b(class|lecture|lab|tutorial|seminar|workshop)\b/i],
  ['study', /\b(study|revise|revision|read|notes|chapter|unit|problems?|assignment|homework|practi[cs]e|self-test|cgpa|gpa|grades?|maths?|statistics|thermo\w*|mechanics|metrology|pages)\b/i],
  ['project', /\b(project|build|code|cad|design|report|draft|internship|career|engineer|portfolio|job)\b/i],
  ['body', /\b(yoga|gym|fit|water|stretch|steps|run|walk|workout|football|cricket|badminton|swim|sleep|doctor|dentist)\b/i],
  ['people', /\b(meet|meeting|call|team|dinner|lunch|party|birthday|friends?|mom|dad|date with)\b/i],
  ['life', /\b(buy|pay|laundry|clean|groceries|bank|pack|travel|train|flight|haircut)\b/i],
];
export const guessTag = (text) => HINTS.find(([, re]) => re.test(text))?.[0] ?? 'other';
