// How far an answer can be trusted, worked out by checks, never by what a model says of itself:
//  verified: the lines are the files' own words, or a model's words whose every sentence is in its sources;
//  inferred: a model's own wording, whose numbers and quotes were all found in its sources;
//  closest: the files' own words, but a word of the question is in none of them, so the line may not answer it;
//  contradictory: two files give different values (dates, amounts, numbers) for what was asked;
//  (and, as a reply of its own, "not in your files").
// The checks themselves are listed under the answer, each passed or not.
import { datesIn } from './when';
import { conflict, factsIn, fieldFit } from './facts';

export type State = 'verified' | 'inferred' | 'closest' | 'contradictory';
export interface Check { label: string; ok: boolean }

const flat = (s: string) => s.toLowerCase().replace(/[“”"'‘’]/g, '').replace(/\s+/g, ' ').trim();
const money = (s: string) => [...s.matchAll(/(?:[$€£৳₹]|\b(?:USD|CAD|EUR|GBP|BDT)\s?)\s?(\d{1,3}(?:,\d{3})*(?:\.\d{2})?|\d+(?:\.\d{2})?)/g)].map(m => Number(m[1].replace(/,/g, '')));
const counts = (s: string) => [...s.replace(/(?:[$€£৳₹]\s?)\d[\d,.]*/g, ' ').matchAll(/\b(\d+(?:\.\d+)?)\s+(days?|weeks?|months?|years?|hours?|people|employees|pages|items|percent|%)/gi)].map(m => `${Number(m[1])} ${m[2].toLowerCase().replace(/s$/, '')}`);

/** What a question asks for: a date, an amount, a count, or something else. */
export function asksFor(q: string): 'date' | 'money' | 'count' | null {
  if (/\b(when|what date|which date|deadline|until when|expire|expiry|end date|start date)\b/i.test(q)) return 'date';
  if (/\b(how much|cost|price|amount|total|rent|fee|pay|paid|salary|charge)\b/i.test(q)) return 'money';
  if (/\b(how many|number of|how long)\b/i.test(q)) return 'count';
  return null;
}

/** Lines from different files that give different values for what was asked: the files disagree. */
export function disagree(q: string, lines: { text: string; path: string }[]): boolean {
  /* by field first: two values for what was asked disagree, in one file or in two, and CAD 500 is not USD 500 */
  if (conflict(q, lines)) return true;
  /* the lines label a value for what was asked, and they all agree on it */
  if (lines.some(l => factsIn(l.text).some(f => fieldFit(q, f) >= 0.5))) return false;
  const kind = asksFor(q);
  if (!kind || new Set(lines.map(l => l.path)).size < 2) return false;
  const vals = lines.map(l => kind === 'date' ? datesIn(l.text).map(String) : kind === 'money' ? money(l.text).map(String) : counts(l.text));
  const byFile = new Map<string, Set<string>>();
  lines.forEach((l, i) => { if (vals[i].length) byFile.set(l.path, new Set([...(byFile.get(l.path) ?? []), ...vals[i]])); });
  if (byFile.size < 2) return false;
  const sets = [...byFile.values()];
  /* they disagree when the files do not give the same values (one shared value among others is not agreement) */
  const key = (s: Set<string>) => [...s].sort().join('|');
  return new Set(sets.map(key)).size > 1;
}

/** The state of an answer, and the checks behind it. */
export function judge(o: { from: 'model' | 'files'; text: string; sources: string[]; numbersChecked: boolean; quotesChecked: boolean; contradictory: boolean; hidden: number; /** words asked about that no file has */ absent?: string[]; /** the field the lines give, when it is not the one asked about */ otherField?: string; /** only the user's own pinned notes answer */ note?: boolean; /** values differ by file date (newest first) */ changed?: boolean }): { state: State; checks: Check[] } {
  const said = o.text.split(/(?<=[.!?])\s+|\n/).map(flat).filter(Boolean), hay = flat(o.sources.join(' '));
  const allTheirs = said.every(s => hay.includes(s.replace(/[.!?]$/, '')));
  const checks: Check[] = [{ label: 'Sources found in your files', ok: o.sources.length > 0 }];
  if (o.from === 'model') {
    if (o.numbersChecked) checks.push({ label: 'Numbers match the sources', ok: true });
    if (o.quotesChecked) checks.push({ label: 'Quotes match the sources', ok: true });
    checks.push({ label: allTheirs ? 'Every sentence is in the sources' : 'Worded by the model', ok: allTheirs });
  } else checks.push({ label: 'The files\' own words', ok: true });
  if (o.hidden) checks.push({ label: `${o.hidden} hidden passage${o.hidden === 1 ? '' : 's'} kept from the model`, ok: true });
  if (o.contradictory) checks.push({ label: 'The values differ, or are about different things: compare the sources', ok: false });
  if (o.absent?.length) checks.push({ label: `In none of your files: ${o.absent.join(', ')}`, ok: false });
  if (o.otherField) checks.push({ label: `These lines give the ${o.otherField}, not what was asked`, ok: false });
  if (o.note) checks.push({ label: 'From your own note, not a file', ok: false });
  if (o.changed) checks.push({ label: 'The value changed between files of different dates: newest first', ok: true });
  return { state: o.contradictory ? 'contradictory' : o.from === 'files' && (o.absent?.length || o.otherField || o.note) ? 'closest' : o.from === 'files' || allTheirs ? 'verified' : 'inferred', checks };
}

/** Parts of a question that asks more than one thing ("what is the rent and when does the lease end?"). */
export function parts(q: string): string[] {
  const s = q.trim();
  const bits = s.split(/\?\s+(?=\S)|\s+(?:and|also|plus)\s+(?=(?:what|when|where|who|which|how|is|are|does|do|did|can)\b)/i).map(x => x.trim().replace(/^(and|also|plus)\s+/i, '')).filter(x => x.length > 3);
  return bits.length >= 2 && bits.length <= 4 ? bits.map(b => (/[?.!]$/.test(b) ? b : `${b}?`)) : [s];
}
