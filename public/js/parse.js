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

function findRepeat(s, t) {
  let m, r = null, hit = [];
  if ((m = /\b(every ?day|daily|each day)\b/i.exec(s))) r = { freq: 'daily' };
  else if ((m = /\b(?:every|each|on) weekdays?\b/i.exec(s))) r = { freq: 'weekly', weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'] };
  else if ((m = /\b(?:every|each|on) weekends?\b/i.exec(s))) r = { freq: 'weekly', weekdays: ['sat', 'sun'] };
  else if ((m = new RegExp(`\\b(?:every|each) (other |alternate )?${WD}(?:(?:\\s*,\\s*|\\s*,?\\s*(?:and|&)\\s*|\\s+)${WD})*\\b`, 'i').exec(s))) {
    r = { freq: 'weekly', weekdays: [...m[0].matchAll(new RegExp(`\\b${WD}\\b`, 'gi'))].map((x) => WEEKDAYS[wd(x[1])]) };
    if (m[1]) r.interval = 2;
  } else if ((m = /\b(?:every week|weekly)\b/i.exec(s))) r = { freq: 'weekly' };
  else if ((m = /\b(?:every month|monthly)\b/i.exec(s))) r = { freq: 'monthly' };
  else if ((m = /\b(?:every year|yearly|annually)\b/i.exec(s))) r = { freq: 'yearly' };
  if (!r) return null;
  hit.push(m[0]);
  let from = t;
  const rest = s.replace(m[0], ' ');
  if ((m = /\b(?:for |in )?(?:the )?(?:rest of )?this month\b/i.exec(rest))) { r.until = monthEnd(t); hit.push(m[0]); }
  else if ((m = /\b(?:in )?next month\b/i.exec(rest))) { from = addDays(monthEnd(t), 1); r.until = monthEnd(from); hit.push(m[0]); }
  else if ((m = /\b(?:for )?this week\b/i.exec(rest))) { r.until = addDays(weekStartOf(t, 1), 6); hit.push(m[0]); }
  else if ((m = /\bfor (\d{1,2}) (week|month)s?\b/i.exec(rest))) { r.until = addDays(t, +m[1] * (m[2].toLowerCase() === 'week' ? 7 : 30) - 1); hit.push(m[0]); }
  else if ((m = /\b(?:until|till|til|up to)\b/i.exec(rest))) {
    const d = findDate(rest.slice(m.index), t);
    if (d) { r.until = d[1]; hit.push(m[0], d[0]); }
  }
  return { r, hit, from };
}

function readOne(raw, t) {
  let s = ` ${raw} `;
  const cut = (x) => { s = s.replace(x, ' '); };
  const rep = findRepeat(s, t);
  rep?.hit.forEach(cut);
  const date = findDate(s, t);
  if (date) cut(date[0]);
  const time = findTime(s);
  if (time) cut(time.hit);
  const len = /\bfor (?:about )?(?:(\d+(?:\.\d+)?) ?(?:h|hrs?|hours?)|(\d{1,3}) ?(?:m|mins?|minutes?)|(an|half an) hour)\b/i.exec(s);
  let dur = time?.dur;
  if (len) { cut(len[0]); dur = Math.round(len[1] ? +len[1] * 60 : len[2] ? +len[2] : len[3].toLowerCase() === 'an' ? 60 : 30); }
  if (time && /\btonight\b/i.test(raw) && time.start < 720 && !/a\.?m/i.test(time.hit)) time.start += 720;

  const title = s.replace(/[\s,;]+/g, ' ').trim()
    .replace(/^(?:(?:i|we)(?:'ve| have)? (?:got |need to |have to |gotta )?|have (?:a |an |to )?|got (?:a |an )?|there(?:'s| is) (?:a |an )?|add (?:a |an )?|schedule (?:a |an )?|remind me to |need to |gotta |put )/i, '')
    .replace(/\s+(?:on|at|from|by|in|for|this|the|due|starting)$/i, '').replace(/^(?:on|at|by|and|also|then)(?: |$)/i, '').trim();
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

const anchored = (s, t) => Boolean(findRepeat(s, t) || findDate(s, t) || findTime(s));

const named = (a) => a && a.title?.replace(new RegExp(`\\b(?:${WD}|and|or)\\b`, 'gi'), '').trim();

/** One-line shortcuts for the other windows. */
function quickly(s, t) {
  let m;
  if ((m = /^(?:today|it|the day) (?:was|is|went) (?:a |an |really |pretty |kinda |so )*(good|great|nice|amazing|ok|okay|fine|meh|ehh?|so-?so|average|alright|bad|awful|rough|terrible|shit)\b/i.exec(s)))
    return { type: 'set_day', date: t, mood: /^(good|great|nice|amazing)/i.test(m[1]) ? 'good' : /^(bad|awful|rough|terrible|shit)/i.test(m[1]) ? 'bad' : 'ok' };
  if ((m = /^(?:new |add (?:a )?)?habit[:,\-]? +(.{2,})$/i.exec(s))) return { type: 'add_habit', name: m[1][0].toUpperCase() + m[1].slice(1) };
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
    let bits = line.split(/,\s*(?:and |or )?|\s+(?:and then|and also|or|then)\s+/i).map((x) => x.trim()).filter(Boolean);
    // "gym mon, wed and fri 7am, dinner sat 8pm": a piece with a time but no name belongs to the one before.
    bits = bits.reduce((out, b) => { if (out.length && anchored(b, t) && !named(readOne(b, t))) out[out.length - 1] += `, ${b}`; else out.push(b); return out; }, []);
    // Commas split plans only when at least two pieces have a time of their own.
    if (bits.filter((b) => anchored(b, t)).length < 2) bits = [line.trim()];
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
