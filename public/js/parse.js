// The built-in reader. It understands plain sentences without any AI, so Pace still
// works with no key, no internet, or an AI that has hit its limit.
import { WEEKDAYS, MONTHS, addDays, daysInMonth, dow, isDate, makeDate, monthEnd, parts, toHHMM, weekStartOf } from './time.js';
import { guessTag, SELF_START } from './tags.js';

const WD = '(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)s?';
const MO = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const wd = (s) => WEEKDAYS.indexOf(s.slice(0, 3).toLowerCase());
const mo = (s) => MONTHS.findIndex((m) => m.slice(0, 3).toLowerCase() === s.slice(0, 3).toLowerCase()) + 1;

function hour(h, m, ap, hint) {
  h = +h; m = +(m || 0);
  if (h > 24 || m > 59) return null;
  ap = ap?.toLowerCase().replace(/\./g, '');
  if (ap && (h > 12 || h < 1)) return null;
  if (ap) h = (h % 12) + (ap[0] === 'p' ? 12 : 0);
  else if (hint) h = (h % 12) + (hint[0] === 'p' ? 12 : 0);
  else if (h >= 1 && h <= 7) h += 12; // "at 5" nearly always means the afternoon
  return h * 60 + m;
}

export function findDate(s, t) {
  const p = parts(t);
  const end = new RegExp(`\\b(?:the )?end of (?:the |this )?(?:(month|week|year)|${MO})\\b`, 'i').exec(s);
  if (end) {
    if (end[1]) return [end[0], { month: monthEnd(t), week: addDays(weekStartOf(t, 1), 6), year: `${p.y}-12-31` }[end[1].toLowerCase()]];
    const k = mo(end[2]);
    return [end[0], monthEnd(makeDate(k < p.m ? p.y + 1 : p.y, k, 1))];
  }
  const future = (y, m, d) => {
    if (d > daysInMonth(y, m)) return null;
    const x = makeDate(y, m, d);
    return x < t && d <= daysInMonth(y + 1, m) ? makeDate(y + 1, m, d) : x;
  };
  let m;
  if ((m = /\b(\d{4}-\d{2}-\d{2})\b/.exec(s)) && isDate(m[1])) return [m[0], m[1]];
  if ((m = /\b(?:the )?day after (?:tomorrow|tmrw|tmr)\b/i.exec(s))) return [m[0], addDays(t, 2)];
  if ((m = /\b(?:tomorrow|tmrw|tmr|tomo)\b/i.exec(s))) return [m[0], addDays(t, 1)];
  if ((m = /\b(?:today|tonight)\b/i.exec(s))) return [m[0], t];
  if ((m = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MO}\\b\\.?(?:,? (\\d{4}))?`, 'i').exec(s))) {
    const d = m[3] ? makeDate(+m[3], mo(m[2]), +m[1]) : future(p.y, mo(m[2]), +m[1]);
    if (d && isDate(d)) return [m[0], d];
  }
  if ((m = new RegExp(`\\b${MO}\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b(?:,? (\\d{4}))?`, 'i').exec(s))) {
    const d = m[3] ? makeDate(+m[3], mo(m[1]), +m[2]) : future(p.y, mo(m[1]), +m[2]);
    if (d && isDate(d)) return [m[0], d];
  }
  if ((m = /\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/.exec(s))) { const d = makeDate(+m[3], +m[2], +m[1]); if (isDate(d)) return [m[0], d]; }
  if ((m = /\b(\d{1,2})\/(\d{1,2})\b/.exec(s)) && +m[2] >= 1 && +m[2] <= 12) { const d = future(p.y, +m[2], +m[1]); if (d && isDate(d)) return [m[0], d]; }
  if ((m = /\b(?:the )?(\d{1,2})(?:st|nd|rd|th)\b/i.exec(s)) && +m[1] >= 1 && +m[1] <= 31) {
    for (let i = 0, y = p.y, k = p.m; i < 3; i++, k === 12 ? (k = 1, y++) : k++) {
      const d = makeDate(y, k, +m[1]);
      if (isDate(d) && d >= t) return [m[0], d];
    }
  }
  if ((m = new RegExp(`\\b(next |this )?${WD}\\b`, 'i').exec(s))) {
    let n = (wd(m[2]) - dow(t) + 7) % 7;
    if (/next/i.test(m[1] || '')) n = (wd(m[2]) - 1 + 7) % 7 + 7 - ((dow(t) + 6) % 7);
    return [m[0], addDays(t, n)];
  }
  if ((m = /\bin (\d{1,3}) (day|week)s?\b/i.exec(s))) return [m[0], addDays(t, +m[1] * (m[2].toLowerCase() === 'week' ? 7 : 1))];
  if ((m = /\bnext week\b/i.exec(s))) return [m[0], addDays(weekStartOf(t, 1), 7)];
  return null;
}

function findTime(s) {
  const AP = '(a\\.?m\\.?|p\\.?m\\.?)';
  let m = new RegExp(`\\b(from |at |between )?(\\d{1,2})(?:[:.](\\d{2}))?\\s*${AP}?\\s*(?:-|–|—|to|till|until|and)\\s*(\\d{1,2})(?:[:.](\\d{2}))?\\s*${AP}?(?![\\w/])`, 'i').exec(s);
  if (m && (m[1] || m[4] || m[7] || m[3] || m[6])) {
    let end = hour(m[5], m[6], m[7], m[4] && !m[7] ? null : undefined);
    let start = hour(m[2], m[3], m[4], m[4] ? null : m[7]);
    if (start != null && end != null) {
      if (!m[4] && m[7] && start > end) start = (start + 720) % 1440;       // 11-1pm
      if (m[4] && !m[7] && end <= start) end = (end + 720) % 1440;          // 11am-1
      if (m[4] && !m[7] && end - start > 720) end -= 720;                   // 9am-5 stays, 1pm-2 fine
      return { hit: m[0], start, dur: ((end - start + 1440) % 1440) || 60 };
    }
  }
  const single = [
    new RegExp(`\\b(?:at |by |from |@ ?)?(\\d{1,2})(?:[:.](\\d{2}))?\\s*${AP}(?![\\w])`, 'i'),
    /\b(?:at |by |from |@ ?)?(\d{1,2}):(\d{2})\b/i,
    /(?:\bat |\bfrom |@ ?)(\d{1,2})\b(?!\s*(?:st|nd|rd|th|\/|%))/i,
  ];
  for (const re of single) {
    if ((m = re.exec(s))) { const start = hour(m[1], m[2], m[3]); if (start != null) return { hit: m[0], start: start % 1440 }; }
  }
  if ((m = /\b(?:at )?noon\b/i.exec(s))) return { hit: m[0], start: 720 };
  if ((m = /\b(?:at )?midnight\b/i.exec(s))) return { hit: m[0], start: 0 };
  return null;
}

const DAYS = `${WD.replace('(sun', '(?:sun')}(?:(?:\\s*(?:,|&|\\/|\\band\\b)\\s*)+(?:on )?${WD.replace('(sun', '(?:sun')}|\\s+${WD.replace('(sun', '(?:sun')})*`;
const PLURAL = /\b(?:sun|mon|tues?|wednes|thurs?|fri|satur)days\b/i;
const LOOPS = /\b(?:every|each|every ?day|daily|weekly|monthly|yearly|annually|forever|for ever|permanently|indefinitely|weekdays|weekends)\b/i;
const daysIn = (s) => [...new Set([...s.matchAll(new RegExp(`\\b${WD}\\b`, 'gi'))].map((x) => WEEKDAYS[wd(x[1])]))];

/** How often. Returns { r, s, from }: the repeat, what is left of the sentence, and the first day it can fall on. */
function findRepeat(s, t) {
  if (!LOOPS.test(s) && !PLURAL.test(s)) return null;
  let rest = s, r = null, from = t, until = null;
  const eat = (re) => { const m = re.exec(rest); if (m) rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`; return m; };
  // when it stops, first, so that "until friday" is not taken for a repeating friday
  let m;
  if (eat(/\b(?:for |in )?(?:the )?(?:rest of )?this month\b/i)) until = monthEnd(t);
  else if (eat(/\b(?:in )?next month\b/i)) { from = addDays(monthEnd(t), 1); until = monthEnd(from); }
  else if (eat(/\b(?:for )?this week\b/i)) until = addDays(weekStartOf(t, 1), 6);
  else if ((m = eat(/\bfor (?:the next )?(\d{1,2}) (week|month)s?\b/i))) until = addDays(t, +m[1] * (m[2].toLowerCase() === 'week' ? 7 : 30) - 1);
  else if ((m = /\b(?:until|till|til|up to)\b/i.exec(rest))) {
    const d = findDate(rest.slice(m.index), t);
    if (d) { until = d[1]; const a = rest.indexOf(d[0], m.index); rest = `${rest.slice(0, m.index)} ${rest.slice(a + d[0].length)}`; }
  }
  const ever = eat(/\b(?:forever|for ever|for good|permanently|indefinitely)\b/i);
  const other = eat(/\b(?:every|each) (?:other|alternate|second)\b(?= )/i);
  if (eat(/\b(?:every ?day|daily|each day)\b/i)) r = { freq: 'daily' };
  else if (eat(/\b(?:(?:every|each|on|all) )?weekdays?\b/i)) r = { freq: 'weekly', weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'] };
  else if (eat(/\b(?:(?:every|each|on|all) )?weekends?\b/i)) r = { freq: 'weekly', weekdays: ['sat', 'sun'] };
  else if (eat(/\b(?:every month|monthly)\b/i)) r = { freq: 'monthly' };
  else if (eat(/\b(?:every year|yearly|annually)\b/i)) r = { freq: 'yearly' };
  else {
    const week = eat(/\b(?:every|each)(?: single)? week\b|\bweekly\b/i) || (other && eat(/\bweek\b/i)), days = daysIn(rest);
    if (days.length && (week || other || ever || PLURAL.test(rest) || new RegExp(`\\b(?:every|each)\\s+${DAYS}`, 'i').test(rest))) { r = { freq: 'weekly', weekdays: days }; while (eat(new RegExp(`(?:\\b(?:every|each|on)\\s+)?\\b${DAYS}\\b(?:\\s*(?:,|&|and)(?=\\s*(?:${DAYS})))?`, 'i'))); }
    else if (week) r = { freq: 'weekly' };
  }
  if (!r) return null;
  if (other) r.interval = 2;
  if (until) r.until = until;
  return { r, s: rest, from };
}

/** "monday 6pm, tuesday 7pm and friday 5pm" is three plans with one name. Returns them written out, or null. */
function spread(line) {
  const T = '(?:(?:at|from|@)\\s*)?\\d{1,2}(?:[:.]\\d{2})?\\s*(?:a\\.?m\\.?|p\\.?m\\.?)?(?:\\s*(?:-|–|to|till)\\s*\\d{1,2}(?:[:.]\\d{2})?\\s*(?:a\\.?m\\.?|p\\.?m\\.?)?)?', clear = /[ap]\.?m|\d[:.]\d\d|\d\s*(?:-|–|to|till)\s*\d|\b(?:at|from)\b|@/i;
  for (const re of [new RegExp(`(?:\\b(?:every|each|on)\\s+)?\\b(${DAYS})\\b\\s*,?\\s*(${T})(?![\\w:])`, 'gi'), new RegExp(`(${T})\\s*(?:on |every |each )?\\b(${DAYS})\\b`, 'gi')]) {
    const hits = [...line.matchAll(re)].filter((m) => clear.test(m[0].replace(new RegExp(DAYS, 'gi'), ' ')));
    if (hits.length < 2 || !hits.every((m, i) => !i || /^\s*(?:(?:,|&|and|also|then)\s*)*$/i.test(line.slice(hits[i - 1].index + hits[i - 1][0].length, m.index)))) continue;
    const a = hits[0].index, z = hits.at(-1), rest = `${line.slice(0, a)} ${line.slice(z.index + z[0].length)}`, loop = LOOPS.test(line) || PLURAL.test(line);
    return hits.map((m) => `${rest} ${loop ? 'every ' : 'on '}${m[0].replace(/^\s*(?:every|each|on)\s+/i, '').replace(/\b(?:every|each)\b/gi, '')}`);
  }
  return null;
}

const POLITE = /^(?:(?:please|pls|plz|hey|hi|ok|okay|so|pace|can you|could you|will you|i want(?: you)? to|i wanna|lets|let's)[\s,]+)+/i;
/** The sentence without the politeness in front. */
export const plain = (s) => s.trim().replace(POLITE, '');
const VERB = /^(?:(?:add|create|schedule|set ?up|insert)(?: me)?(?: (?:a|an|my|some|the)(?= ))?|(?:make|put|book|plan|block(?: out| off)?)(?: me)? (?:a|an|my|some|in)(?= )|(?:make|put|do)(?= [\w-]+(?: [\w-]+)? sessions?\b)|(?:i|we)(?:'ve| have)? (?:got |need to |have to |gotta )?|have (?:a |an |to )?|got (?:a |an )?|there(?:'s| is) (?:a |an )?|remind me to |need to |gotta )\s*/i;

function readOne(raw, t) {
  let s = ` ${raw.trim().replace(POLITE, '')} `;
  const cut = (x) => { s = s.replace(x, ' '); };
  const rep = findRepeat(s, t);
  if (rep) s = rep.s;
  const len = /\bfor (?:about )?(?:(\d+(?:\.\d+)?) ?(?:h|hrs?|hours?)|(\d{1,3}) ?(?:m|mins?|minutes?)|(an|half an) hour)\b/i.exec(s);
  if (len) cut(len[0]);
  const date = findDate(s, t);
  if (date) cut(date[0]);
  const time = findTime(s);
  if (time) cut(time.hit);
  let dur = time?.dur;
  if (len) dur = Math.round(len[1] ? +len[1] * 60 : len[2] ? +len[2] : len[3].toLowerCase() === 'an' ? 60 : 30);
  if (time && /\btonight\b/i.test(raw) && time.start < 720 && !/a\.?m/i.test(time.hit)) time.start += 720;

  const title = s.replace(/[\s,;]+/g, ' ').trim().replace(VERB, '').trim()
    .replace(/\s+(?:(?:to|in|on|into) (?:my |the )?(?:calendar|schedule|planner)|for me|please|pls|thanks|only)$/i, '')
    .replace(/(?:\s+(?:on|at|from|by|in|for|this|the|due|starting|every|each|and))+$/i, '').replace(/^(?:on|at|by|and|also|then|every|each)(?: |$)/i, '').replace(/^(.{3,}?) sessions?$/i, '$1').trim();
  const nice = title ? title[0].toUpperCase() + title.slice(1) : '';
  if (!nice) return null;
  if (!rep && !date && !time) return { type: 'add_dump', text: nice, minutes: len ? dur : null };
  const tag = guessTag(nice);
  return {
    type: 'add_event', title: nice, date: date?.[1] ?? rep?.from ?? t,
    start: time ? toHHMM(time.start) : null, end: time ? toHHMM(time.start + (dur || 60)) : null,
    tag, self_start: SELF_START.has(tag), repeat: rep?.r ?? null,
  };
}

/** False when words that carry meaning were left over: better to say so than to guess. */
const ODD = new RegExp(`\\b(?:every|each|forever|until|till|til|except|unless|without|not|but|instead|twice|thrice|weekly|daily|monthly|alternate|times|between|either|or|if|skip|cancel|delete|remove|move|shift|change|weeks?|months?|${WD}|\\d{1,2}(?:[:.]\\d{2})?\\s*(?:am|pm))\\b`, 'i');
export function sure(text, actions) {
  if (/\b(?:\d+|once|twice|thrice|two|three|four|five) (?:times |days )?(?:a|per|each|every) (?:day|week|month)\b|\b(?:except|unless|instead of|but not|apart from)\b/i.test(text)) return false;
  return actions.every((a) => { const title = (a.event ?? a).title ?? ''; return a.type !== 'add_event' || (!ODD.test(title) && title.split(/\s+/).length <= 9); });
}

const anchored = (s, t) => Boolean(findRepeat(s, t) || findDate(s, t) || findTime(s));

const named = (a) => a && a.title?.replace(new RegExp(`\\b(?:${WD}|and|or)\\b`, 'gi'), '').trim();

/** One-line shortcuts for the other windows. */
function quickly(s, t) {
  let m;
  if ((m = /^(?:today|it|the day) (?:was|is|went) (?:a |an |really |pretty |kinda |so )*(good|great|nice|amazing|ok|okay|fine|meh|ehh?|so-?so|average|alright|bad|awful|rough|terrible|shit)\b/i.exec(s)))
    return { type: 'set_day', date: t, mood: /^(good|great|nice|amazing)/i.test(m[1]) ? 'good' : /^(bad|awful|rough|terrible|shit)/i.test(m[1]) ? 'bad' : 'ok' };
  if ((m = /^(?:new |add (?:a )?)?habit[:,\-]? +(.{2,})$/i.exec(s))) return { type: 'add_habit', name: m[1][0].toUpperCase() + m[1].slice(1) };
  if ((m = /^(?:to-?do|task)[:,\-] *(.{2,})$/i.exec(s))) { const [a] = readText(m[1], t); return a?.type === 'add_event' ? { type: 'add_dump', text: a.title, due: a.date, time: a.start, repeat: a.repeat } : { type: 'add_dump', text: m[1][0].toUpperCase() + m[1].slice(1) }; }
  if ((m = /^note[:,\-] *(.{2,})$/is.exec(s))) return { type: 'add_note', title: '', body: m[1] };
  if ((m = /^priority[:,\-]? +(.{2,})$/i.exec(s))) return { type: 'add_node', title: m[1][0].toUpperCase() + m[1].slice(1), weight: 3 };
  return null;
}

/** Text in, raw actions out. Several plans in one message are split up. */
export function readText(text, t, now = null) {
  const out = [];
  const quick = quickly(text.trim(), t);
  if (quick) return [quick];
  for (const line of text.split(/[\n;]+|\.\s+/)) {
    const many = spread(line);
    let bits = line.split(/,\s*(?:and |or )?|\s+(?:and then|and also|or|then)\s+/i).map((x) => x.trim()).filter(Boolean);
    // "gym mon, wed and fri 7am, dinner sat 8pm": a piece with a time but no name belongs to the one before.
    bits = bits.reduce((out, b) => { if (out.length && anchored(b, t) && !named(readOne(b, t))) out[out.length - 1] += `, ${b}`; else out.push(b); return out; }, []);
    // Commas split plans only when at least two pieces have a time of their own.
    if (bits.filter((b) => anchored(b, t)).length < 2) bits = [line.trim()];
    if (many) bits = many;
    for (const b of bits) if (b) {
      const a = readOne(b, t);
      if (!a) continue;
      // "at 9am" said at noon with no date means tomorrow.
      if (a.type === 'add_event' && now != null && a.start && !a.repeat && a.date === t && !/\b(today|tonight)\b/i.test(b) && !findDate(b, t)) {
        const [h, m] = a.start.split(':').map(Number);
        if (h * 60 + m < now) a.date = addDays(t, 1);
      }
      out.push(a);
    }
  }
  return out;
}
