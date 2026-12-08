// Times said in plain words: "last month", "in March", "yesterday", "since Monday", "in 2025", "the last 30 days".
// A request or question that names one is narrowed to files that are from then: a date written in the file in that
// time, or else the file last changed then. After dateparser's idea (BSD), much smaller: English, the common phrases.

export interface Span { from: number; to: number; said: string }

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const SHORT = MONTHS.map(m => m.slice(0, 3));
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const monthOf = (w: string) => { const i = MONTHS.indexOf(w); return i >= 0 ? i : SHORT.indexOf(w.slice(0, 3)) >= 0 && w.length <= 4 ? SHORT.indexOf(w.slice(0, 3)) : -1; };
const day0 = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const endOf = (d: Date) => d.getTime() - 1;

/** The time a text names, if any, and the words that named it (to leave out when looking for what it is about). */
export function whenSaid(text: string, now = new Date()): Span | null {
  const s = text.toLowerCase();
  const today = day0(now), y = now.getFullYear(), mo = now.getMonth();
  const month = (yy: number, m: number) => ({ from: new Date(yy, m, 1).getTime(), to: endOf(new Date(yy, m + 1, 1)) });
  let r: RegExpExecArray | null;
  if ((r = /\btoday\b/.exec(s))) return { from: today.getTime(), to: endOf(new Date(y, mo, now.getDate() + 1)), said: r[0] };
  if ((r = /\byesterday\b/.exec(s))) return { from: new Date(y, mo, now.getDate() - 1).getTime(), to: endOf(today), said: r[0] };
  if ((r = /\b(this|last|past|previous) (week|month|year)\b/.exec(s))) {
    const last = r[1] !== 'this';
    if (r[2] === 'week') { const start = new Date(y, mo, now.getDate() - now.getDay() - (last ? 7 : 0)); return { from: start.getTime(), to: endOf(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7)), said: r[0] }; }
    if (r[2] === 'month') return { ...month(y, mo - (last ? 1 : 0)), said: r[0] };
    return { from: new Date(y - (last ? 1 : 0), 0, 1).getTime(), to: endOf(new Date(y - (last ? 1 : 0) + 1, 0, 1)), said: r[0] };
  }
  if ((r = /\b(?:the )?(?:last|past) (\d{1,3}) (day|week|month)s?\b/.exec(s))) {
    const n = Number(r[1]), from = r[2] === 'day' ? new Date(y, mo, now.getDate() - n) : r[2] === 'week' ? new Date(y, mo, now.getDate() - 7 * n) : new Date(y, mo - n, now.getDate());
    return { from: from.getTime(), to: now.getTime(), said: r[0] };
  }
  if ((r = new RegExp(`\\bsince (${DAYS.join('|')})\\b`).exec(s))) {
    const back = (now.getDay() - DAYS.indexOf(r[1]) + 7) % 7 || 7;
    return { from: new Date(y, mo, now.getDate() - back).getTime(), to: now.getTime(), said: r[0] };
  }
  /* a month, with or without a year: "in March", "march 2025", "since march". Without a year, the last March that has
     begun (in January, "December" is last December). "may" alone is too often the verb: only with in/of/from/since. */
  const mre = new RegExp(`\\b(in|of|from|during|since|for)?\\s*(${MONTHS.join('|')}|${SHORT.filter(m => m !== 'may' && m !== 'mar').join('|')})\\b(?:,?\\s*(\\d{4}))?`);
  if ((r = mre.exec(s)) && !(r[2] === 'may' && !r[1] && !r[3])) {
    const m = monthOf(r[2]); if (m < 0) return null;
    const yy = r[3] ? Number(r[3]) : m <= mo ? y : y - 1;
    if (r[1] === 'since') return { from: new Date(yy, m, 1).getTime(), to: now.getTime(), said: r[0].trim() };
    return { ...month(yy, m), said: r[0].trim() };
  }
  if ((r = /\b(?:in|of|from|during|for)\s+((?:19|20)\d{2})\b/.exec(s))) { const yy = Number(r[1]); return { from: new Date(yy, 0, 1).getTime(), to: endOf(new Date(yy + 1, 0, 1)), said: r[0] }; }
  return null;
}

/** Dates written in a text ("March 4, 2026", "4 March 2026", "2026-03-04", "03/04/2026"). */
export function datesIn(text: string): number[] {
  const out: number[] = [], s = text.toLowerCase();
  const name = `(${MONTHS.join('|')}|${SHORT.join('|')})\\.?`;
  for (const r of s.matchAll(new RegExp(`\\b${name}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'g'))) out.push(new Date(Number(r[3]), monthOf(r[1]), Number(r[2])).getTime());
  for (const r of s.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${name},?\\s+(\\d{4})\\b`, 'g'))) out.push(new Date(Number(r[3]), monthOf(r[2]), Number(r[1])).getTime());
  for (const r of s.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) out.push(new Date(Number(r[1]), Number(r[2]) - 1, Number(r[3])).getTime());
  for (const r of s.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)) {
    /* 03/04/2026 is read month first unless the first number cannot be a month */
    const a = Number(r[1]), b = Number(r[2]), [m, d] = a > 12 ? [b, a] : [a, b];
    if (m >= 1 && m <= 12) out.push(new Date(Number(r[3]), m - 1, d).getTime());
  }
  return out.filter(n => !Number.isNaN(n));
}

/** True when a file is from that time: a date written in its first pages falls in it, or (with no date written) it
 *  last changed then. */
export function fromThen(span: Span, d: { modified?: number; units: { text: string }[] }): boolean {
  const ds = d.units.slice(0, 3).flatMap(u => datesIn(u.text.slice(0, 6000)));
  if (ds.length) return ds.some(n => n >= span.from && n <= span.to);
  return d.modified !== undefined && d.modified >= span.from && d.modified <= span.to;
}
