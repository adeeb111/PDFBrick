// How your files connect: each company with its documents, which receipt pays which bill, a bill's story from quote to
// payment, and which file is a newer version of which. Worked out from the files' own facts (no guessing: a receipt pays
// a bill only when the company and the amount match and it is dated after it, or when they share a reference number),
// kept between sessions, and rebuilt when the files change. Nothing leaves this computer.
import type { Doc } from './find';
import { factsOf, sameName, versionKey, type Facts } from './ontology';
import type { Pin } from './memory';
import { kvGet, kvSet, kvDel } from './askdb';

export type Stage = 'quoted' | 'billed' | 'reminded' | 'partly' | 'paid' | 'cancelled' | 'refunded';
export interface Step { stage: Stage; path: string; name: string; at?: number }
/** A bill's story, oldest step first; its stage now is the last step's. */
export interface Life { stage: Stage; steps: Step[] }
export interface Graph {
  at: number;
  /** each company (as compared: "Acme Ltd" = "ACME") with its name as written and its documents */
  companies: Record<string, { name: string; docs: string[] }>;
  /** receipt → the bill it pays */
  pays: [string, string][];
  /** newer file → the older version it replaces */
  versions: [string, string][];
  /** each bill's story, by its path */
  life: Record<string, Life>;
}

const DAY = 86_400_000;
const MONEY = new Set(['invoice', 'receipt', 'quote', 'contract', 'statement', 'letter', 'other']);
export const REMIND = /\b(payment reminder|reminder|overdue|past due|final notice|second notice)\b/i;

/** The connections in these files, worked out now. */
export function buildGraph(docs: Doc[], now = Date.now()): Graph {
  const own = docs.filter(d => d.path && !/^(pack|pin|open):/.test(d.path));
  const rows = own.map(d => ({ d, f: factsOf(d) })).filter(r => MONEY.has(r.f.kind) && r.f.parties.length).slice(0, 20_000);
  const key = (f: Facts) => sameName(f.parties[0]);
  const when = (f: Facts) => f.dates[0] ?? 0;

  const companies: Graph['companies'] = {};
  for (const { d, f } of rows) { const k = key(f); if (!k) continue; (companies[k] ??= { name: f.parties[0], docs: [] }).docs.push(d.path); }

  /* (a payment reminder is a step in a bill's story, not a second bill) */
  const isReminder = (d: Doc) => (d.ask ? d.ask.r6 : REMIND.test(d.units.slice(0, 1).map(u => u.text.slice(0, 600)).join(' ')));
  const bills = rows.filter(r => r.f.kind === 'invoice' && r.f.total && !isReminder(r.d)).sort((a, b) => when(a.f) - when(b.f));
  const paidDocs = rows.filter(r => r.f.total && (r.f.kind === 'receipt' || ((r.f.status === 'paid' || r.f.status === 'partly') && r.f.kind !== 'invoice')));
  const used = new Set<string>(), pays: [string, string][] = [], life: Graph['life'] = {};
  /* each company's documents, once, so a bill is compared only with its own company's (not every file) */
  const byCo = new Map<string, typeof rows>(), paidByCo = new Map<string, typeof rows>();
  for (const r of rows) { const k = key(r.f); (byCo.get(k) ?? byCo.set(k, []).get(k)!).push(r); }
  for (const r of paidDocs) { const k = key(r.f); (paidByCo.get(k) ?? paidByCo.set(k, []).get(k)!).push(r); }
  const step = (stage: Stage, r: { d: Doc; f: Facts }): Step => ({ stage, path: r.d.path, name: r.d.name, at: r.f.dates[0] });
  const shareId = (a: Facts, b: Facts) => a.ids.some(i => b.ids.includes(i));

  for (const b of bills) {
    const k = key(b.f), t = b.f.total!, owe = b.f.owed && b.f.owed.value > 0 ? b.f.owed : t, from = when(b.f) - DAY;
    const steps: Step[] = [];
    /* the quote it came from: same company and amount, dated before */
    const mine = byCo.get(k) ?? [], minePaid = paidByCo.get(k) ?? [];
    const q = mine.find(r => r.f.kind === 'quote' && r.f.total?.currency === t.currency && r.f.total.value === t.value && when(r.f) <= when(b.f));
    if (q) steps.push(step('quoted', q));
    steps.push(step('billed', b));
    /* reminders: same company, after it, naming its reference number or its amount */
    for (const r of mine) {
      if (r === b || when(r.f) < from || r.f.kind === 'receipt') continue;
      if ((r.d.ask ? r.d.ask.r40 : REMIND.test(r.d.units.slice(0, 2).map(u => u.text.slice(0, 4000)).join(' '))) && (shareId(r.f, b.f) || (r.f.total?.value === owe.value || r.f.total?.value === t.value))) steps.push(step('reminded', r));
    }
    /* its payment: the receipt that shares its reference number, or else the first unused one of the same company and
       amount dated after it */
    const p = minePaid.find(r => !used.has(r.d.path) && shareId(r.f, b.f))
      ?? minePaid.find(r => !used.has(r.d.path) && r.f.total!.currency === t.currency && (r.f.total!.value === owe.value || r.f.total!.value === t.value) && when(r.f) >= from);
    if (p) { used.add(p.d.path); pays.push([p.d.path, b.d.path]); steps.push(step('paid', p)); }
    else if (b.f.status === 'paid' || b.f.status === 'partly' || b.f.status === 'cancelled' || b.f.status === 'refunded') steps.push({ ...step(b.f.status, b) });
    steps.sort((x, y) => (x.at ?? 0) - (y.at ?? 0) || order(x.stage) - order(y.stage));
    life[b.d.path] = { stage: steps[steps.length - 1].stage, steps };
  }

  const byKey = new Map<string, Doc[]>();
  for (const d of own) { const k = versionKey(d.name); if (k.length >= 3 && d.modified) byKey.set(k, [...byKey.get(k) ?? [], d]); }
  const versions: [string, string][] = [];
  for (const list of byKey.values()) {
    const s = list.sort((a, b) => b.modified! - a.modified!);
    for (let i = 0; i + 1 < s.length; i++) if (s[i].modified! > s[i + 1].modified!) versions.push([s[i].path, s[i + 1].path]);
  }
  return { at: now, companies, pays, versions, life };
}
const ORDER: Stage[] = ['quoted', 'billed', 'reminded', 'partly', 'paid', 'cancelled', 'refunded'];
const order = (s: Stage) => ORDER.indexOf(s);

// ---- kept between sessions

const KEY = 'pdfbrick.ask.graph';
let kept: Graph | null | undefined;
/* (kept in IndexedDB, askdb.ts; in memory once read) */
export function saveGraph(g: Graph) { kept = g; void kvSet(KEY, g, 500_000); }
/** Reads the kept connections into memory (once a session; Ask calls it before answering). */
export async function loadGraph(): Promise<Graph | null> { if (kept === undefined) kept = await kvGet<Graph>(KEY); return kept; }
export function graph(): Graph | null { return kept ?? null; }
export function forgetGraph() { kept = null; void kvDel(KEY); }

/** A bill's stage and story, when the graph knows it. */
export const lifeOf = (path: string) => graph()?.life[path];
/** "Paid · receipt-12.pdf", "Reminded · reminder.pdf": a bill's stage now and the file that shows it. */
export function lifeLine(path: string): string {
  const l = lifeOf(path), last = l?.steps[l.steps.length - 1];
  if (!l || !last || l.steps.length < 2) return '';
  const word: Record<Stage, string> = { quoted: 'Quoted', billed: 'Billed', reminded: 'Reminded', partly: 'Partly paid', paid: 'Paid', cancelled: 'Cancelled', refunded: 'Refunded' };
  return last.path === path ? word[l.stage] : `${word[l.stage]} · ${last.name}`;
}

/** Why a pinned answer may be out of date: a file it came from changed, was replaced by a newer version, or is gone
 *  since it was pinned. Null when it still stands (an answer you typed yourself has no files, and always stands). */
export function staleWhy(p: Pin, docs: Doc[], g: Graph | null = graph()): { why: 'changed' | 'replaced' | 'gone'; name: string } | null {
  if (!p.cites.length) return null;
  const by = new Map(docs.map(d => [d.path, d]));
  for (const c of p.cites) {
    if (c.path.startsWith('pack:') || c.path.startsWith('open:')) continue;
    const d = by.get(c.path);
    if (!d) return { why: 'gone', name: c.name };
    if ((d.modified ?? 0) > p.at) return { why: 'changed', name: c.name };
    const newer = g?.versions.find(([, old]) => old === c.path)?.[0], nd = newer ? by.get(newer) : undefined;
    if (nd && (nd.modified ?? 0) > p.at) return { why: 'replaced', name: c.name };
  }
  return null;
}
