// The colour codes. A colour always means the same kind of thing.
export const TAGS = {
  exam: { name: 'Exam', color: '#f4735e' },
  study: { name: 'Study', color: '#e8b04a' },
  class: { name: 'Class', color: '#6ea6e0' },
  project: { name: 'Project', color: '#a58ce6' },
  life: { name: 'Life', color: '#93bb74' },
  people: { name: 'People', color: '#e38db6' },
  body: { name: 'Body', color: '#4dbba7' },
  other: { name: 'Other', color: '#a19b90' },
};
/** Tags for things that only happen if you begin them. */
export const SELF_START = new Set(['study', 'project']);

const HINTS = [
  ['exam', /\b(exam|test|quiz|midterm|end ?sem|viva|practicals?|cie|see)\b/i],
  ['class', /\b(class|lecture|lab|tutorial|seminar|workshop)\b/i],
  ['study', /\b(study|revise|revision|read|notes|chapter|unit|problems?|assignment|homework|practi[cs]e|self-test)\b/i],
  ['project', /\b(project|build|code|cad|design|report|draft)\b/i],
  ['body', /\b(yoga|gym|run|walk|workout|football|cricket|badminton|swim|sleep|doctor|dentist)\b/i],
  ['people', /\b(meet|meeting|call|team|dinner|lunch|party|birthday|friends?|mom|dad|date with)\b/i],
  ['life', /\b(buy|pay|laundry|clean|groceries|bank|pack|travel|train|flight|haircut)\b/i],
];
export const guessTag = (text) => HINTS.find(([, re]) => re.test(text))?.[0] ?? 'other';
