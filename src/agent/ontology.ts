// What a file is, not only its words: its kind (invoice, contract, CV…), the facts in it (dates, the total, who it is
// from or for, its number, when it is due), and the names that link it to other files (the same company in ten
// invoices). Read by rules from the first pages, so it works with no model at all. It answers questions like "all
// invoices from Acme over $500" and "how much did we pay Acme in March", where the sum is worked out by code from each
// file's own total, every amount with its file and page.
import type { Doc } from './find';
import { datesIn, whenSaid, type Span } from './when';
import { Capped } from './memory';

export type Kind = 'invoice' | 'receipt' | 'quote' | 'contract' | 'cv' | 'statement' | 'report' | 'form' | 'letter' | 'slides' | 'spreadsheet' | 'other';
export interface Amount { value: number; currency: string; where: string; page?: number }
export interface Facts { kind: Kind; dates: number[]; total?: Amount; parties: string[]; ids: string[]; due?: number }

const SIGNS: [Kind, RegExp[]][] = [
  ['invoice', [/\binvoice\b/g, /\bbill to\b/g, /\bamount due\b/g, /\bbalance due\b/g, /\binv[-#]?\s?\d/g, /\bpayment terms\b/g]],
  ['receipt', [/\breceipt\b/g, /\bthank you for (your )?(purchase|shopping)\b/g, /\bcash\b/g, /\bchange due\b/g, /\bpaid\b/g, /\bvisa|mastercard|debit\b/g]],
  ['quote', [/\bquot(e|ation)\b/g, /\bestimate\b/g, /\bvalid (until|for)\b/g, /\bproposal\b/g]],
  ['contract', [/\bagreement\b/g, /\bcontract\b/g, /\bhereby\b/g, /\bparties\b/g, /\bgoverning law\b/g, /\bin witness whereof\b/g, /\bterminat(e|ion)\b/g, /\bclause\b/g]],
  ['cv', [/\bcurriculum vitae\b/g, /\bresume\b|\brésumé\b/g, /\bwork experience\b/g, /\beducation\b/g, /\bskills\b/g, /\breferences\b/g]],
  ['statement', [/\bstatement\b/g, /\bopening balance\b/g, /\bclosing balance\b/g, /\baccount (number|no)\b/g, /\btransactions?\b/g]],
  ['report', [/\breport\b/g, /\bexecutive summary\b/g, /\bintroduction\b/g, /\bconclusions?\b/g, /\bfindings\b/g, /\brecommendations\b/g]],
  ['form', [/\bplease (fill|complete|print)\b/g, /\bapplication form\b/g, /\bsignature\s*[:_]/g, /\bdate of birth\b/g, /☐|□|\[ \]/g]],
  ['letter', [/^dear\b/gm, /\bdear (sir|madam|mr|ms|mrs|dr)\b/g, /\bsincerely\b/g, /\b(kind |best )?regards\b/g, /\byours (truly|faithfully)\b/g]],
];
const KIND_WORDS: [Kind, RegExp][] = [
  ['invoice', /\binvoices?\b|\bbills?\b/], ['receipt', /\breceipts?\b/], ['quote', /\bquot(e|es|ation|ations)\b|\bestimates?\b/], ['contract', /\bcontracts?\b|\bagreements?\b/],
  ['cv', /\bcvs?\b|\bresumes?\b|\brésumés?\b/], ['statement', /\bstatements?\b/], ['report', /\breports?\b/], ['form', /\bforms?\b/], ['letter', /\bletters?\b/],
];

/* (a currency named by its code stays that currency: CAD 1,000 and USD 500 are never one total; a bare "$" is kept as "$") */
const CUR: [RegExp, string][] = [[/\bcad\b|c\$|ca\$/i, 'CA$'], [/\busd\b|us\$/i, 'US$'], [/\baud\b|a\$/i, 'AU$'], [/\$/, '$'], [/€|eur/i, '€'], [/£|gbp/i, '£'], [/৳|bdt|tk\.?/i, '৳'], [/₹|inr|rs\.?/i, '₹']];
/** What an amount is worth, however it is grouped: 1,234.50, 1,23,456.00, 1 234,50, 1.234,56. */
export function money(s: string): number {
  const x = s.replace(/[\s']/g, '');
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$|^\d{1,3}(\.\d{3}){2,}$/.test(x)) return Number(x.replace(/\./g, '').replace(',', '.'));
  if (/^\d+,\d{1,2}$/.test(x)) return Number(x.replace(',', '.'));
  return Number(x.replace(/,/g, ''));
}
/** The amount a document comes to: the most telling label wins ("amount due" over "subtotal"). */
const TOTAL_LABELS = ['amount due', 'balance due', 'total due', 'grand total', 'total amount', 'invoice total', 'amount payable', 'total'];
function totalOf(d: Doc): Amount | undefined {
  let best: { rank: number; a: Amount } | undefined;
  for (const u of d.units.slice(0, 4)) {
    const text = u.text.slice(0, 12_000);
    for (const m of text.matchAll(/(?<!\bsub[\s-]?)\b(amount due|balance due|total due|grand total|total amount|invoice total|amount payable|total)\b\s*(?:\([^)]{0,12}\))?\s*[:\-–]?\s*((?:[A-Z]{3}|US\$|C\$|[$€£৳₹]|Tk\.?|Rs\.?)?\s*)(\d[\d.,]*(?: \d{3})*(?:[.,]\d{1,2})?)\s*((?:[A-Z]{3}\b)?)/gi)) {
      const rank = TOTAL_LABELS.indexOf(m[1].toLowerCase()), figure = m[3].replace(/[.,]+$/, ''), value = money(figure);
      if (!value || Number.isNaN(value)) continue;
      const curText = `${m[2]}${m[4]}`;
      /* a bare "Total 2" is a column's heading and the row after it, not an amount */
      if (!curText.trim() && !/[.,]\d{2}$/.test(figure) && !/[:\-–]\s*\d/.test(m[0])) continue;
      const currency = CUR.find(([r]) => r.test(curText))?.[1] ?? (/\$/.test(text) ? '$' : '');
      /* of two with the same label the last is the whole (page totals come before it) */
      if (!best || rank <= best.rank) best = { rank, a: { value, currency, where: u.where, page: u.page } };
    }
  }
  return best?.a;
}

const SUFFIX = /\b(Ltd|Limited|Inc|Incorporated|Corp|Corporation|LLC|LLP|GmbH|plc|PLC|Co|Company|Group|Pvt)\b\.?/;
/** Names of companies and people a document is from, to or between. */
function partiesOf(d: Doc): string[] {
  const out = new Set<string>();
  const text = d.units.slice(0, 3).map(u => u.text.slice(0, 8000)).join('\n');
  for (const m of text.matchAll(/\b((?:[A-Z][A-Za-z0-9&'’.-]*\s+){0,4}[A-Z][A-Za-z0-9&'’.-]*)\s+(Ltd|Limited|Inc|Incorporated|Corp|Corporation|LLC|LLP|GmbH|plc|PLC|Co|Company|Group|Pvt)\b\.?/g)) out.add(`${m[1]} ${m[2]}`.trim());
  for (const m of text.matchAll(/\b(?:bill(?:ed)? to|sold to|ship to|from|vendor|supplier|client|customer|payee|landlord|tenant|employer|employee)\s*[:\-]\s*([A-Z][^\n,.;:]{1,60})/gi)) out.add(m[1].trim());
  for (const m of text.matchAll(/\bbetween\s+([A-Z][^,;()\n]{1,60}?)\s+(?:\([^)]*\)\s*)?and\s+([A-Z][^,;()\n.]{1,60})/g)) { out.add(m[1].trim()); out.add(m[2].trim()); }
  return [...out].filter(p => p.length >= 3 && !/^(the|this|our|your|page|date|total|invoice)\b/i.test(p)).slice(0, 12);
}
function idsOf(d: Doc): string[] {
  const text = `${d.name} ${d.units.slice(0, 2).map(u => u.text.slice(0, 6000)).join(' ')}`, out = new Set<string>();
  for (const m of text.matchAll(/\b(INV[-#]?\s?[A-Z0-9-]*\d[A-Z0-9-]*)\b/gi)) out.add(m[1].toUpperCase().replace(/\s/g, ''));
  for (const m of text.matchAll(/\b(?:invoice|order|po|contract|policy|account|reference|ref)\s*(?:#|no\.?|number)\s*[:\-]?\s*([A-Z0-9][A-Z0-9-]{2,20})\b/gi)) out.add(m[1].toUpperCase());
  return [...out].slice(0, 8);
}
function dueOf(d: Doc): number | undefined {
  const text = d.units.slice(0, 3).map(u => u.text.slice(0, 8000)).join(' ');
  const m = /\b(due date|payment due|due by|due on|expires?(?: on)?|expiry date|valid until|terminates? on|end date)\s*[:\-]?\s*(.{6,30})/i.exec(text);
  return m ? datesIn(m[2])[0] : undefined;
}

export function kindOf(d: Doc): Kind {
  const ext = d.name.toLowerCase().split('.').pop() ?? '';
  const text = `${d.name.replace(/[_-]+/g, ' ')}\n${d.units.slice(0, 2).map(u => u.text.slice(0, 6000)).join('\n')}`.toLowerCase();
  let best: Kind = 'other', score = 1;
  for (const [k, rs] of SIGNS) {
    const n = rs.reduce((x, r) => x + Math.min(3, (text.match(r) ?? []).length), 0);
    if (n > score) { score = n; best = k; }
  }
  if (best === 'other' && /^(pptx?|odp|key)$/.test(ext)) return 'slides';
  if (best === 'other' && /^(xlsx?|xlsm|ods|csv|tsv)$/.test(ext)) return 'spreadsheet';
  return best;
}

const known = new Capped<Facts>(8 * 1024 * 1024, f => 400 + f.parties.join('').length * 2);
/** A file's facts, worked out once while it is unchanged. */
export function factsOf(d: Doc): Facts {
  const key = `${d.path}\u0000${d.modified ?? ''}\u0000${d.units.length}`;
  const had = d.path ? known.get(key) : undefined;
  if (had) return had;
  const f: Facts = { kind: kindOf(d), dates: d.units.slice(0, 3).flatMap(u => datesIn(u.text.slice(0, 6000))).slice(0, 20), total: totalOf(d), parties: partiesOf(d), ids: idsOf(d), due: dueOf(d) };
  if (d.path) known.set(key, f);
  return f;
}

/** A name as it is compared: "Acme Supplies Ltd." and "ACME SUPPLIES" are one company. */
export const sameName = (s: string) => s.toLowerCase().replace(SUFFIX, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The names that appear in more than one file, each with its files: what links documents together. */
export function linked(docs: Doc[]): Map<string, { name: string; files: Doc[] }> {
  const out = new Map<string, { name: string; files: Doc[] }>();
  for (const d of docs) {
    const f = factsOf(d);
    for (const p of [...f.parties, ...f.ids]) {
      const k = sameName(p); if (k.length < 3) continue;
      const e = out.get(k) ?? { name: p, files: [] };
      if (!e.files.includes(d)) e.files.push(d);
      out.set(k, e);
    }
  }
  for (const [k, e] of out) if (e.files.length < 2) out.delete(k);
  return out;
}

// ---- questions about kinds and facts

export interface Ask { kind?: Kind; party?: string; over?: number; under?: number; span?: Span | null; sum: boolean }
/** "all invoices from Acme over $500", "how much did we pay Acme in March", "contracts that end this year": what to
 *  filter by, or null when the question is not about kinds, names or amounts. */
export function askOf(text: string, docs: Doc[], now = new Date(), /** words that say what to do, not which files */ doing: (w: string) => boolean = () => false): Ask | null {
  const s = text.toLowerCase();
  const kind = KIND_WORDS.find(([, r]) => r.test(s))?.[0];
  /* a name the files hold, said in the question (the longest that fits) */
  let party: string | undefined;
  const parties = new Map<string, string>();
  for (const d of docs) for (const p of factsOf(d).parties) { const k = sameName(p); if (k.length >= 3) parties.set(k, p); }
  const plainQ = ` ${sameName(text)} `;
  for (const [k, p] of parties) {
    const first = k.split(' ')[0];
    if ((plainQ.includes(` ${k} `) || (first.length >= 4 && plainQ.includes(` ${first} `))) && (!party || k.length > sameName(party).length)) party = p;
  }
  const span = whenSaid(text, now), num = (x: string) => money(x.replace(/[^\d.,]/g, ''));
  const over = /\b(?:over|above|more than|greater than|at least|exceeding|>\s?=?)\s*[$€£৳₹]?\s*([\d,]+(?:\.\d+)?)\s*(k)?\b/i.exec(text);
  const under = /\b(?:under|below|less than|at most|<\s?=?)\s*[$€£৳₹]?\s*([\d,]+(?:\.\d+)?)\s*(k)?\b/i.exec(text);
  const sum = /\b(how much|total|sum|spent|spend|paid|pay|owe|owed|add up)\b/i.test(text);
  if (!kind && !party) return null;
  /* words that say more than a kind, a name, a time or an amount ("INV-204", "deposit", a name no file has): what is
     asked is in a file's words, and a list or a sum of every file that fits the rest would be a wrong answer */
  if (restOf(text, party, span).some(w => !doing(w))) return null;
  if (!kind && !sum && !over && !under) return null;
  /* a kind alone ("the contracts") is a list; with other words of its own ("the server migration report") it is a
     search, done by words, unless a name, an amount or a sum says it is a list */
  if (kind && !party && !over && !under && !sum) {
    const rest = s.replace(KIND_WORDS.find(([k]) => k === kind)![1], ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 2 && !/^(show|find|list|all|the|my|our|me|any|every|open|get|give|which|what|are|there|have|with|from|for|this|that|these|those|year|month|week|last|next|since|in|of|we|i|you)$/.test(w) && !/^(january|february|march|april|may|june|july|august|september|october|november|december|\d{4})$/.test(w));
    if (rest.length) return null;
  }
  return { kind, party, over: over ? num(over[1]) * (over[2] ? 1000 : 1) - (/^at least|=/i.test(over[0]) ? 0.005 : 0) : undefined, under: under ? num(under[1]) * (under[2] ? 1000 : 1) + (/^at most|=/i.test(under[0]) ? 0.005 : 0) : undefined, span, sum };
}

const ASKING = new Set(('show find list all the my our me any every open get give which what whats is are was were there have has had with from for by to at on and or of in we us i you he they it its this that these those ' +
  'how much many did do does total totals sum add added up spent spend spending paid pay pays payment payments owe owed cost costs amount amounts expense expenses purchase purchases money altogether overall together come comes ' +
  'over above more than greater least exceeding under below less most between since during last past next previous year years month months week weeks day days today yesterday please can could tell know file files document documents pdf pdfs ' +
  'charge charged charges bill billed company companies value worth so far each number count look see say').split(' '));
/** The words of a question about kinds, names and amounts that say something else. */
export function restOf(text: string, party: string | undefined, span: Span | null): string[] {
  let s = text.toLowerCase();
  if (span) s = s.replace(span.said, ' ');
  for (const [, r] of KIND_WORDS) s = s.replace(new RegExp(r.source, 'g'), ' ');
  const name = new Set(party ? `${sameName(party)} ${party.toLowerCase()}`.split(/[^\p{L}\p{N}]+/u) : []);
  return s.replace(/[$€£৳₹<>]?=?\s*\b\d[\d,.]*k?\b(?!-)/g, ' ').replace(/['’]s\b/g, '').split(/[^\p{L}\p{N}-]+/u).filter(w => w.length > 1 && !ASKING.has(w) && !name.has(w) && !/^(ltd|limited|inc|corp|llc|llp|gmbh|plc|co|group|pvt|usd|cad|eur|gbp|bdt|dollars?|euros?|taka)$/.test(w));
}

/** The files that fit, with their facts. */
export function filterBy(a: Ask, docs: Doc[]): { d: Doc; f: Facts }[] {
  const out: { d: Doc; f: Facts }[] = [];
  for (const d of docs) {
    const f = factsOf(d);
    if (a.kind && f.kind !== a.kind) continue;
    /* a sum with no kind named is of the files that have a total (invoices, receipts), not every file that names them */
    if (a.sum && !a.kind && !f.total) continue;
    if (a.party && !f.parties.some(p => sameName(p) === sameName(a.party!) || sameName(p).startsWith(sameName(a.party!).split(' ')[0] + ' ') || sameName(p) === sameName(a.party!).split(' ')[0])) continue;
    if (a.over !== undefined && !(f.total && f.total.value > a.over)) continue;
    if (a.under !== undefined && !(f.total && f.total.value < a.under)) continue;
    if (a.span) {
      const ds = f.dates.length ? f.dates : d.modified !== undefined ? [d.modified] : [];
      if (!ds.some(n => n >= a.span!.from && n <= a.span!.to)) continue;
    }
    out.push({ d, f });
  }
  return out;
}

/** The sum of the files' totals, by currency, worked out by code; files without a total are named, not guessed. */
export function totals(rows: { d: Doc; f: Facts }[]): { byCurrency: [string, number][]; counted: { d: Doc; a: Amount }[]; without: Doc[]; twice: Doc[] } {
  /* (in cents, so the sum of 0.10 + 0.20 is 0.30; one total per currency, never added across currencies) */
  const cents = new Map<string, number>(), counted: { d: Doc; a: Amount }[] = [], without: Doc[] = [], twice: Doc[] = [];
  /* the same invoice kept in two folders (or sent twice) is counted once: the same number and amount, or the same text */
  const seen = new Set<string>();
  for (const { d, f } of rows) {
    if (!f.total) { without.push(d); continue; }
    let h = 0x811c9dc5; const text = d.units.map(u => u.text).join('\n');
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    const keys = [`text:${h >>> 0}:${text.length}`, ...f.ids.map(id => `id:${id}:${f.total!.currency}:${f.total!.value}`)];
    if (keys.some(k => seen.has(k))) { twice.push(d); continue; }
    keys.forEach(k => seen.add(k));
    cents.set(f.total.currency, (cents.get(f.total.currency) ?? 0) + Math.round(f.total.value * 100));
    counted.push({ d, a: f.total });
  }
  return { byCurrency: [...cents].map(([c, n]) => [c, n / 100]), counted, without, twice };
}

export const KIND_LABEL: Record<Kind, string> = { invoice: 'Invoice', receipt: 'Receipt', quote: 'Quote', contract: 'Contract', cv: 'CV', statement: 'Statement', report: 'Report', form: 'Form', letter: 'Letter', slides: 'Slides', spreadsheet: 'Spreadsheet', other: 'Document' };
export const showMoney = (a: { value: number; currency: string }) => `${a.currency}${a.value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
