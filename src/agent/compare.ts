// "Compare my December invoices with November", "Acme vs Globex this year": both sides added up by code from each
// file's own total, the difference, and the names behind most of it, each amount with its file and page.
import type { Doc } from './find';
import { askOf, filterBy, restOf, showMoney, type Ask, type Facts } from './ontology';
import { whenSaid } from './when';

export interface Side { label: string; total: number; currency: string; files: { path: string; name: string; where: string; page?: number; amount: string }[]; without: number }
export interface Comparison { left: Side; right: Side; changes: { name: string; delta: number }[]; currency: string }

const KIND = /\b(invoices?|bills?|receipts?|quotes?|quotations?|statements?|expenses?|spending|costs?|purchases?|payments?)\b/i;
/** The two sides of a comparison, each completed with what they share ("December invoices" and "November" → the
 *  November invoices). null: the text compares nothing. */
export function sidesOf(text: string): [string, string] | null {
  const s = text.trim().split(/(?<=[.?!])\s+/)[0].replace(/[.?!]+$/, '');
  const m = /^(?:please\s+)?(?:compare|what(?:'s| is) the difference between|difference between)\s+(.+?)\s+(?:with|to|and|vs\.?|versus|against)\s+(.+)$/i.exec(s) ?? /^(.+?)\s+(?:vs\.?|versus)\s+(.+)$/i.exec(s);
  if (!m) return null;
  let [l, r] = [m[1].trim(), m[2].trim()];
  const kind = KIND.exec(l)?.[0] ?? KIND.exec(r)?.[0];
  if (kind && !KIND.test(r)) r = `${r} ${kind}`;
  if (kind && !KIND.test(l)) l = `${l} ${kind}`;
  return [l.replace(/^(my|our|the)\s+/i, ''), r.replace(/^(my|our|the)\s+/i, '')];
}

/** The files of one side; null when it names no kind, company or time the files can be told apart by. */
function rowsOf(label: string, docs: Doc[], now: Date): { d: Doc; f: Facts }[] | null {
  const span = whenSaid(label, now), a: Ask | null = askOf(`how much ${label}`, docs, now) ?? (span && !restOf(label, undefined, span).length ? { sum: true, span } : null);
  return a && filterBy({ ...a, sum: true }, docs);
}
function side(label: string, rows: { d: Doc; f: Facts }[], currency: string): { s: Side; rows: { d: Doc; f: Facts }[] } {
  const counted = rows.filter(r => r.f.total);
  const mine = counted.filter(r => r.f.total!.currency === currency);
  const total = Math.round(mine.reduce((n, r) => n + r.f.total!.value, 0) * 100) / 100;
  return { s: { label, total, currency, files: mine.map(r => ({ path: r.d.path, name: r.d.name, where: r.f.total!.where, page: r.f.total!.page, amount: showMoney(r.f.total!) })), without: rows.length - mine.length }, rows: mine };
}
const mainCurrency = (l: string[]) => { const n = new Map<string, number>(); for (const c of l) n.set(c, (n.get(c) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '$'; };

export function compare(text: string, docs: Doc[], now = new Date()): Comparison | null {
  const sides = sidesOf(text);
  if (!sides) return null;
  const l = rowsOf(sides[0], docs, now), r = rowsOf(sides[1], docs, now);
  if (!l || !r) return null;
  /* both sides in the currency most files use: dollars are never taken from euros (the others are counted as left out) */
  const currency = mainCurrency([...l, ...r].flatMap(x => (x.f.total ? [x.f.total.currency] : [])));
  const L = side(sides[0], l, currency), R = side(sides[1], r, currency);
  if (!L.s.files.length && !R.s.files.length) return null;
  /* what changed most: each name's total on one side against the other (the first name a file gives: who it is from) */
  const by = (rows: { f: Facts }[]) => { const m = new Map<string, number>(); for (const r of rows) { const k = r.f.parties[0] ?? 'Unnamed'; m.set(k, (m.get(k) ?? 0) + r.f.total!.value); } return m; };
  const a = by(L.rows), b = by(R.rows);
  const changes = [...new Set([...a.keys(), ...b.keys()])].map(name => ({ name, delta: Math.round(((a.get(name) ?? 0) - (b.get(name) ?? 0)) * 100) / 100 })).filter(x => x.delta !== 0).sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta)).slice(0, 4);
  return { left: L.s, right: R.s, changes, currency };
}
