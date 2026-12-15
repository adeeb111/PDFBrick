// Times said in plain words: "last month", "in March", "yesterday", "since Monday", "in 2025", "the last 30 days",
// "Q1 2026", "two weeks ago", "before March 4, 2026". A request or question that names one is narrowed to files that
// are from then: a date written in the file in that time, or else the file last changed then. After dateparser's
// idea (BSD), much smaller: English, the common phrases.
import { localOrder, type Order } from '../database/model';

export interface Span { from: number; to: number; said: string }

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const SHORT = MONTHS.map(m => m.slice(0, 3));
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
/** Month words in English, French and Spanish, as written in files (the ones Your Files reads too), from 0. To read
 *  another language's months, add its words here. */
const MONTH_WORDS: Record<string, number> = (() => {
  const o: Record<string, number> = {};
  MONTHS.forEach((m, i) => { o[m] = i; o[m.slice(0, 3)] = i; });
  o.sept = 8;
  const more: [number, string[]][] = [
    [0, ['janvier', 'janv', 'enero', 'ene']], [1, ['février', 'fevrier', 'févr', 'fevr', 'febrero']], [2, ['mars', 'marzo']],
    [3, ['avril', 'avr', 'abril', 'abr']], [4, ['mai', 'mayo']], [5, ['juin', 'junio']], [6, ['juillet', 'juil', 'julio']],
    [7, ['août', 'aout', 'agosto', 'ago']], [8, ['septembre', 'septiembre', 'setiembre']], [9, ['octobre', 'octubre']],
    [10, ['novembre', 'noviembre']], [11, ['décembre', 'decembre', 'déc', 'diciembre', 'dic']],
  ];
  for (const [i, ws] of more) for (const w of ws) o[w] = i;
  return o;
})();
/* longest first, so "sept" is tried before "sep" and "mars" before "mar" */
const MONTH_RE = Object.keys(MONTH_WORDS).sort((a, b) => b.length - a.length).join('|');
/** The English month words a question can use: full names, 3-letter forms and "sept". */
const SAID_MONTH_RE = [...MONTHS, 'sept', ...SHORT].sort((a, b) => b.length - a.length).join('|');
const monthOf = (w: string) => MONTH_WORDS[w.toLowerCase()] ?? -1;
const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth'];
const ORD_DAY: Record<string, number> = (() => {
  const o: Record<string, number> = {};
  ORD.forEach((w, i) => { o[w] = i + 1; });
  for (let i = 0; i < 9; i++) { o[`twenty-${ORD[i]}`] = 21 + i; o[`twenty ${ORD[i]}`] = 21 + i; }
  o.thirtieth = 30; o['thirty-first'] = 31; o['thirty first'] = 31;
  return o;
})();
const ORD_RE = Object.keys(ORD_DAY).sort((a, b) => b.length - a.length).join('|');
/** A day of the month as written: "4", "04", "4th", "1er", "fourth", "twenty-first". */
const DAY_RE = `(\\d{1,2}(?:st|nd|rd|th|er)?|${ORD_RE})`;
const dayOf = (w: string) => ORD_DAY[w] ?? Number(w.replace(/\D+$/, ''));
/** Numbers said in words, for "the last two months", "three weeks ago". */
const COUNT: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, sixty: 60, ninety: 90 };
const COUNT_RE = `(\\d{1,3}|${Object.keys(COUNT).join('|')})`;
const countOf = (w: string) => COUNT[w] ?? Number(w);
const UNIT_RE = '(day|week|fortnight|month|quarter|year)s?';

const day0 = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const endOf = (d: Date) => d.getTime() - 1;
const valid = (y: number, m: number, d: number) => y > 1900 && y < 2200 && m >= 0 && m <= 11 && d >= 1 && d <= new Date(y, m + 1, 0).getDate();
/** A year written with two digits ('26) is this century's. */
const fullYear = (w: string) => { const t = w.replace(/^'/, ''); return t.length === 2 ? 2000 + Number(t) : Number(t); };
/** n months from a day, the day kept but never past the month's last day (31 March less a month is 28 February). */
const addMonths = (d: Date, n: number) => { const t = new Date(d.getFullYear(), d.getMonth() + n, 1); return new Date(t.getFullYear(), t.getMonth(), Math.min(d.getDate(), new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()), d.getHours(), d.getMinutes()); };
const EARLY = new Date(1900, 0, 1).getTime();
const LATE = new Date(2200, 0, 1).getTime() - 1;
/** Words after a month that make it a company's name ("March & Co", "August Systems"), not a time. */
const FIRM = '\\s*(?:&|\\+|and\\s+co\\b|co\\b|company\\b|inc\\b|ltd\\b|llc\\b|llp\\b|corp\\b|corporation\\b|gmbh\\b|plc\\b|group\\b|systems?\\b|partners\\b|holdings\\b|associates\\b|labs?\\b|studios?\\b|media\\b|consulting\\b|solutions\\b|technologies\\b|tech\\b|enterprises\\b|industries\\b)';
/** The month each season starts in, from 0 (December for winter). */
const SEASONS: Record<string, number> = { spring: 2, summer: 5, autumn: 8, fall: 8, winter: 11 };
const OPENS = ['since', 'after', 'before', 'until', 'till', 'by', 'up to', 'through'];

interface Base { from: number; to: number; at: number; text: string; /** a named time ("March", "2025"): "in", "from" and the like go with it */ named: boolean }

/** The time a text names, if any, and the words that named it (to leave out when looking for what it is about). */
export function whenSaid(text: string, now = new Date()): Span | null {
  const s = text.toLowerCase();
  const b = baseOf(s, now);
  if (!b) return null;
  /* the word before it: "since", "before", "after", "until" open the span; "in", "from" only say it */
  const pre = /\b(since|after|before|until|till|by|up to|through|in|of|from|during|for|on)\s+$/.exec(s.slice(0, b.at));
  const word = pre?.[1], nowT = now.getTime();
  let from = b.from, to = b.to;
  if (word === 'since') to = from <= nowT ? nowT : b.to;
  else if (word === 'after') { from = b.to + 1; to = from <= nowT ? nowT : LATE; }
  else if (word === 'before') { from = EARLY; to = b.from - 1; }
  else if (word && OPENS.includes(word)) from = EARLY;
  const said = pre && (OPENS.includes(word!) || b.named) ? s.slice(pre.index, b.at + b.text.length) : b.text;
  return { from, to, said: said.trim() };
}

function baseOf(s: string, now: Date): Base | null {
  const today = day0(now), y = now.getFullYear(), mo = now.getMonth(), dd = now.getDate(), nowT = now.getTime();
  const dayAt = (d: Date) => ({ from: day0(d).getTime(), to: endOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) });
  const monthAt = (yy: number, m: number) => ({ from: new Date(yy, m, 1).getTime(), to: endOf(new Date(yy, m + 1, 1)) });
  const yearAt = (yy: number) => ({ from: new Date(yy, 0, 1).getTime(), to: endOf(new Date(yy + 1, 0, 1)) });
  const quarterAt = (yy: number, q: number) => ({ from: new Date(yy, 3 * q, 1).getTime(), to: endOf(new Date(yy, 3 * q + 3, 1)) });
  const weekAt = (start: Date) => ({ from: start.getTime(), to: endOf(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7)) });
  const hit = (r: RegExpExecArray, span: { from: number; to: number }, named = false): Base => ({ ...span, at: r.index, text: r[0], named });
  /* "may" and "mar" alone are too often other words: only with a year or a word like "in" before them */
  const shy = (w: string, at: number, more: boolean) => (w === 'may' || w === 'mar') && !more && !/\b(in|of|from|during|since|for|on|before|after|until|till|by)\s+$/.test(s.slice(0, at));
  let r: RegExpExecArray | null;

  // a span of years: "from 2025 to 2026", "between 2025 and 2026"
  if ((r = /\b(?:from|between)\s+((?:19|20)\d{2})\s+(?:to|and|until|till|through|-|–)\s+((?:19|20)\d{2})\b/.exec(s))) {
    const a = Number(r[1]), c = Number(r[2]);
    return hit(r, { from: yearAt(Math.min(a, c)).from, to: yearAt(Math.max(a, c)).to });
  }
  // a day written out: "2026-03-04", "03/04/2026", "March 4, 2026", "4 March", "March the 4th"
  const d = dateSaid(s, now, shy);
  if (d) return { ...dayAt(d.date), at: d.at, text: d.text, named: true };
  // a month written as numbers: "2026-03"
  if ((r = /(?<![\d/.-])((?:19|20)\d{2})-(0?[1-9]|1[0-2])(?![\d/.-])/.exec(s))) return hit(r, monthAt(Number(r[1]), Number(r[2]) - 1), true);
  // days around today
  if ((r = /\b(?:the )?day before yesterday\b/.exec(s))) return hit(r, dayAt(new Date(y, mo, dd - 2)));
  if ((r = /\b(?:the )?day after tomorrow\b/.exec(s))) return hit(r, dayAt(new Date(y, mo, dd + 2)));
  if ((r = /\ba week (?:from )?(today|tomorrow)\b/.exec(s))) return hit(r, dayAt(new Date(y, mo, dd + 7 + (r[1] === 'tomorrow' ? 1 : 0))));
  // "two weeks ago", "a month ago": the day, week, month or year it was then
  if ((r = new RegExp(`\\b${COUNT_RE} ${UNIT_RE} ago\\b`).exec(s))) {
    const n = countOf(r[1]), u = r[2];
    if (u === 'day') return hit(r, dayAt(new Date(y, mo, dd - n)));
    if (u === 'week' || u === 'fortnight') return hit(r, weekAt(new Date(y, mo, dd - now.getDay() - 7 * n * (u === 'week' ? 1 : 2))));
    if (u === 'month') { const t = new Date(y, mo - n, 1); return hit(r, monthAt(t.getFullYear(), t.getMonth())); }
    if (u === 'quarter') { const q0 = Math.floor(mo / 3) - n; return hit(r, quarterAt(y + Math.floor(q0 / 4), ((q0 % 4) + 4) % 4)); }
    return hit(r, yearAt(y - n));
  }
  if ((r = /\blast night\b/.exec(s))) return hit(r, { from: new Date(y, mo, dd - 1).getTime(), to: endOf(new Date(y, mo, dd, 6)) });
  if ((r = /\b(?:this (?:morning|afternoon|evening)|tonight)\b/.exec(s))) return hit(r, dayAt(today));
  if ((r = /\btoday\b/.exec(s))) return hit(r, dayAt(today));
  if ((r = /\byesterday\b/.exec(s))) return hit(r, dayAt(new Date(y, mo, dd - 1)));
  if ((r = /\btomorrow\b/.exec(s))) return hit(r, dayAt(new Date(y, mo, dd + 1)));
  // a month, with or without a year: "in March", "march 2025", "Feb. 2025", "March of 2025", "2025 March", "March last
  // year", "next March". Without a year, the last March that has begun (in January, "December" is last December).
  const mre = new RegExp(`\\b(?:(last|this|next)\\s+)?(?:((?:19|20)\\d{2})\\s+)?(${SAID_MONTH_RE})\\b\\.?(?:,?\\s*(?:of\\s+)?((?:19|20)\\d{2})\\b|\\s+(last|this|next)\\s+year\\b)?(?!${FIRM})`, 'g');
  for (const m of s.matchAll(mre)) {
    const k = monthOf(m[3]), at = m.index!;
    if (k < 0 || shy(m[3], at, !!(m[1] || m[2] || m[4] || m[5]))) continue;
    const rel = m[1];
    const yy = m[2] ? Number(m[2]) : m[4] ? Number(m[4]) : m[5] ? y + (m[5] === 'last' ? -1 : m[5] === 'next' ? 1 : 0)
      : rel === 'next' ? (k > mo ? y : y + 1) : rel === 'last' ? (k < mo ? y : y - 1) : rel === 'this' ? y : k <= mo ? y : y - 1;
    return { ...monthAt(yy, k), at, text: m[0], named: true };
  }
  // a quarter or a half: "Q1 2026", "the first quarter of 2025", "H2", "the second half of 2025"; without a year, the
  // last one that has begun
  const QN: Record<string, number> = { first: 0, '1st': 0, second: 1, '2nd': 1, third: 2, '3rd': 2, fourth: 3, '4th': 3 };
  const yearOfPart = (k: number, said: string | undefined, months: number) => (said ? Number(said) : months * k <= mo ? y : y - 1);
  if ((r = /\b(?:((?:19|20)\d{2})\s*)?q([1-4])\b(?:\s*(?:of\s+)?((?:19|20)\d{2})\b)?/.exec(s))) { const q = Number(r[2]) - 1; return hit(r, quarterAt(yearOfPart(q, r[1] ?? r[3], 3), q), true); }
  if ((r = /\b(?:the\s+)?(first|second|third|fourth|1st|2nd|3rd|4th)\s+quarter\b(?:\s+(?:of\s+)?((?:19|20)\d{2})\b)?/.exec(s))) { const q = QN[r[1]]; return hit(r, quarterAt(yearOfPart(q, r[2], 3), q), true); }
  if ((r = /\b(?:((?:19|20)\d{2})\s*)?h([12])\b(?:\s*(?:of\s+)?((?:19|20)\d{2})\b)?|\b(?:the\s+)?(first|second|1st|2nd)\s+half\b(?:\s+(?:of\s+)?((?:19|20)\d{2})\b)?/.exec(s))) {
    const h = r[2] ? Number(r[2]) - 1 : QN[r[4]], yy = yearOfPart(h, r[1] ?? r[3] ?? r[5], 6);
    return hit(r, { from: new Date(yy, 6 * h, 1).getTime(), to: endOf(new Date(yy, 6 * h + 6, 1)) }, true);
  }
  // a season, by the weather's months in the north (spring is March to May): "spring 2025", "in the summer", "last
  // winter". Winter 2025 is December 2024 to February 2025. Without a year, the last one that has begun; "last" is the
  // last one that has ended. Alone, a season needs "in", "during" or the like before it ("prices fall" is not autumn): T78-5
  if ((r = /\b(?:(last|this)\s+)?(spring|summer|autumn|fall|winter)\b(?:\s+(?:of\s+)?((?:19|20)\d{2})\b)?/.exec(s)) && (r[1] || r[3] || /\b(in|during|from|since|over|through)\s+(?:the\s+)?$/.test(s.slice(0, r.index)))) {
    const m0 = SEASONS[r[2]];
    let yy = r[3] ? Number(r[3]) - (m0 === 11 ? 1 : 0) : m0 <= mo ? y : y - 1;
    if (!r[3] && r[1] === 'last' && nowT < new Date(yy, m0 + 3, 1).getTime()) yy--;
    return hit(r, { from: new Date(yy, m0, 1).getTime(), to: endOf(new Date(yy, m0 + 3, 1)) }, true);
  }
  // "this week", "last month", "next year", "this quarter", "last weekend", "the past fortnight"
  if ((r = /\b(this|last|past|previous|next|coming) (week|weekend|fortnight|month|quarter|year)\b/.exec(s))) {
    const k = r[1] === 'this' ? 0 : r[1] === 'next' || r[1] === 'coming' ? 1 : -1;
    if (r[2] === 'week') return hit(r, weekAt(new Date(y, mo, dd - now.getDay() + 7 * k)));
    if (r[2] === 'weekend') {
      /* this weekend: the one we are in, or else the coming one; last weekend: the one before that */
      const wd = now.getDay(), sat = wd === 6 ? dd : wd === 0 ? dd - 1 : dd + 6 - wd;
      const start = new Date(y, mo, sat + 7 * k);
      return hit(r, { from: start.getTime(), to: endOf(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 2)) });
    }
    if (r[2] === 'fortnight') return hit(r, k < 0 ? { from: new Date(y, mo, dd - 14).getTime(), to: nowT } : k > 0 ? { from: nowT, to: endOf(new Date(y, mo, dd + 15)) } : weekAt(new Date(y, mo, dd - now.getDay())));
    if (r[2] === 'month') { const t = new Date(y, mo + k, 1); return hit(r, monthAt(t.getFullYear(), t.getMonth())); }
    if (r[2] === 'quarter') { const q0 = Math.floor(mo / 3) + k; return hit(r, quarterAt(y + Math.floor(q0 / 4), ((q0 % 4) + 4) % 4)); }
    return hit(r, yearAt(y + k));
  }
  // "the last 30 days", "the past two years", "the next 3 months", "in 3 days", "within two weeks"
  const months = (u: string) => (u === 'month' ? 1 : u === 'quarter' ? 3 : 12);
  const move = (n: number, u: string) => (u === 'day' ? new Date(y, mo, dd + n) : u === 'week' ? new Date(y, mo, dd + 7 * n) : u === 'fortnight' ? new Date(y, mo, dd + 14 * n) : addMonths(now, n * months(u)));
  const upTo = (n: number, u: string) => { const t = move(n, u); return endOf(new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1)); };
  if ((r = new RegExp(`\\b(?:the )?(?:last|past|previous) ${COUNT_RE} ${UNIT_RE}\\b`).exec(s))) return hit(r, { from: move(-countOf(r[1]), r[2]).getTime(), to: nowT });
  if ((r = new RegExp(`\\b(?:the )?(?:next|coming) ${COUNT_RE} ${UNIT_RE}\\b`).exec(s))) return hit(r, { from: nowT, to: upTo(countOf(r[1]), r[2]) });
  if ((r = new RegExp(`\\b(?:in|within)(?: the next)? ${COUNT_RE} ${UNIT_RE}\\b`).exec(s))) return hit(r, { from: nowT, to: upTo(countOf(r[1]), r[2]) });
  // a day of the week: "Monday" or "last Monday" is the last one before today, "this Monday" this week's, "next Monday"
  // the next one after today
  if ((r = new RegExp(`\\b(?:(last|this|next)\\s+)?(${DAYS.join('|')})\\b`).exec(s))) {
    const k = DAYS.indexOf(r[2]), wd = now.getDay();
    const at = r[1] === 'this' ? dd - wd + k : r[1] === 'next' ? dd + (((k - wd + 7) % 7) || 7) : dd - (((wd - k + 7) % 7) || 7);
    return hit(r, dayAt(new Date(y, mo, at)), !r[1]);
  }
  // a year: "in 2025", "the year 2025", or a year alone at the start or end of a question ("invoices 2026")
  if ((r = /\b(?:the\s+)?(?:year\s+)?((?:19|20)\d{2})\b(?![\d/.,-]\d|\s*(?:pages?|rows?|items?|words?|files?|times?)\b)/.exec(s))) {
    const before = s.slice(0, r.index), after = s.slice(r.index + r[0].length);
    const ok = /\byear\s/.test(r[0]) || /\b(in|of|from|during|for|since|after|before|until|till|by|up to|through)\s+$/.test(before) || /^\W*$/.test(before) || /^\W*$/.test(after);
    if (ok && !/[$€£₹৳#]\s*$/.test(before)) return hit(r, yearAt(Number(r[1])), true);
  }
  return null;
}

/** A day said in a question, with where it is: the first written date, else a month and day without a year (the last
 *  such day that has come). */
function dateSaid(s: string, now: Date, shy: (w: string, at: number, more: boolean) => boolean): { date: Date; at: number; text: string } | null {
  const first = scan(s, localOrder()).sort((a, b) => a.at - b.at)[0];
  if (first) return { date: new Date(first.v), at: first.at, text: first.text };
  /* "March 4", "4 March", "the 4th of March", "March the fourth": this year's, or last year's when it is still to come */
  const name = `(${SAID_MONTH_RE})\\.?`;
  const a = new RegExp(`\\b${name}(?:\\s+the)?\\s+${DAY_RE}\\b(?!\\s*[,:]?\\s*\\d)`).exec(s);
  const b = new RegExp(`\\b(?:the\\s+)?${DAY_RE}(?:\\s+of)?\\s+${name}\\b(?!\\s*,?\\s*\\d)`).exec(s);
  const hits = [a ? { r: a, m: a[1], d: a[2] } : null, b ? { r: b, m: b[2], d: b[1] } : null].filter((x): x is { r: RegExpExecArray; m: string; d: string } => !!x);
  const hit = hits.sort((x, z) => x.r.index - z.r.index)[0];
  if (!hit) return null;
  const m = monthOf(hit.m), day = dayOf(hit.d);
  if (m < 0 || shy(hit.m, hit.r.index, /^\d/.test(hit.d))) return null;
  const y0 = now.getFullYear(), yy = new Date(y0, m, day).getTime() <= now.getTime() ? y0 : y0 - 1;
  return valid(yy, m, day) ? { date: new Date(yy, m, day), at: hit.r.index, text: hit.r[0] } : null;
}

/** Every written date in a text, with where it is and its words. */
function scan(text: string, order: Order): { v: number; at: number; text: string }[] {
  const s = text.toLowerCase(), out: { v: number; at: number; text: string; branch: number }[] = [];
  const name = `(${MONTH_RE})\\.?`;
  const add = (branch: number, r: RegExpMatchArray, y: number, m: number, d: number) => {
    const at = r.index!;
    if (out.some(o => at < o.at + o.text.length && o.at < at + r[0].length)) return;
    if (valid(y, m, d)) out.push({ v: new Date(y, m, d).getTime(), at, text: r[0], branch });
  };
  const YEAR = '((?:19|20)\\d{2})(?!\\d)';
  /* a year of two digits is read only where it cannot be a count: after an apostrophe ("Mar 4 '26"), or joined by
     dashes or nothing ("4-Mar-26", "4Mar26") */
  const YEAR2 = "((?:19|20)\\d{2}|'\\d{2})(?!\\d)";
  const YEARJ = '((?:19|20)\\d{2}|\\d{2})(?!\\d)';
  // "March 4, 2026", "Sept. 4 2026", "March the 4th, 2026", "March fourth, 2026", "Mar 4 '26"
  for (const r of s.matchAll(new RegExp(`\\b${name}(?:\\s+the)?\\s+${DAY_RE}(?:,\\s*|\\s+)(?:de\\s+)?${YEAR2}`, 'g'))) add(0, r, fullYear(r[3]), monthOf(r[1]), dayOf(r[2]));
  // "4 March 2026", "4th of March, 2026", "the fourth of March 2026", "1er mars 2026", "15 de marzo de 2026"
  for (const r of s.matchAll(new RegExp(`\\b(?:the\\s+)?${DAY_RE}(?:\\s+of|\\s+de)?\\s+${name}(?:,\\s*|\\s+)(?:de\\s+)?${YEAR2}`, 'g'))) add(1, r, fullYear(r[3]), monthOf(r[2]), dayOf(r[1]));
  // "2026-03-04", "2026-3-4", "2026/03/04", "2026.03.04", "2026-03-04T10:30:00"
  for (const r of s.matchAll(/(?<![\d.])((?:19|20)\d{2})([-/.])(\d{1,2})\2(\d{1,2})(?!\d)/g)) add(2, r, Number(r[1]), Number(r[3]) - 1, Number(r[4]));
  // "03/04/2026", "03.04.2026", "03-04-2026": in this PC's order, unless only the other order makes a date
  for (const r of s.matchAll(/(?<![\d./-])(\d{1,2})([/.-])(\d{1,2})\2((?:19|20)\d{2})(?!\d)/g)) {
    const a = Number(r[1]), c = Number(r[3]), [m, d] = a > 12 ? [c, a] : c > 12 || order === 'mdy' ? [a, c] : [c, a];
    add(3, r, Number(r[4]), m - 1, d);
  }
  // "2026 March 4", "2026, March 4", "2026-Mar-4", "2026, 4 March"
  for (const r of s.matchAll(new RegExp(`(?<!\\d)((?:19|20)\\d{2})(?:,?\\s+|-)${name}(?:\\s+|-)(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'g'))) add(4, r, Number(r[1]), monthOf(r[2]), Number(r[3]));
  for (const r of s.matchAll(new RegExp(`(?<!\\d)((?:19|20)\\d{2}),?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s+${name}(?![\\p{L}])`, 'gu'))) add(4, r, Number(r[1]), monthOf(r[3]), Number(r[2]));
  // "4-Mar-2026", "4-Mar-26", "March-4-2026"
  for (const r of s.matchAll(new RegExp(`\\b(\\d{1,2})-${name}-${YEARJ}`, 'g'))) add(5, r, fullYear(r[3]), monthOf(r[2]), Number(r[1]));
  for (const r of s.matchAll(new RegExp(`\\b${name}-(\\d{1,2})-${YEAR}`, 'g'))) add(5, r, Number(r[3]), monthOf(r[1]), Number(r[2]));
  // "04Mar2026", "4Mar26", "2026Mar04"
  for (const r of s.matchAll(new RegExp(`\\b(\\d{1,2})(${MONTH_RE})${YEARJ}`, 'g'))) add(6, r, fullYear(r[3]), monthOf(r[2]), Number(r[1]));
  for (const r of s.matchAll(new RegExp(`\\b((?:19|20)\\d{2})(${MONTH_RE})(\\d{1,2})(?!\\d)`, 'g'))) add(6, r, Number(r[1]), monthOf(r[2]), Number(r[3]));
  return out.sort((a, b) => a.branch - b.branch || a.at - b.at).map(({ v, at, text: t }) => ({ v, at, text: t }));
}

/** Dates written in a text ("March 4, 2026", "4 March 2026", "2026-03-04", "03/04/2026", "03.04.2026", "4 mars 2026").
 *  A date written all in numbers is read in this PC's order, as Your Files reads it; a day that does not exist
 *  ("February 30") is no date. */
export function datesIn(text: string, order: Order = localOrder()): number[] {
  return scan(text, order).map(x => x.v);
}

/** True when a file is from that time: a date written in its first pages falls in it, or (with no date written) it
 *  last changed then. */
export function fromThen(span: Span, d: { modified?: number; units: { text: string }[]; lazy?: boolean; facts?: { dates: number[] } }): boolean {
  /* (a file of the index comes with the dates of its first pages, worked out when it was read) */
  const ds = d.lazy && d.facts ? d.facts.dates : d.units.slice(0, 3).flatMap(u => datesIn(u.text.slice(0, 6000)));
  if (ds.length) return ds.some(n => n >= span.from && n <= span.to);
  return d.modified !== undefined && d.modified >= span.from && d.modified <= span.to;
}
