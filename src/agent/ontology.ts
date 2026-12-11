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
/** What is known of a document's payment: never assumed from a total. */
export type Status = 'quote' | 'paid' | 'partly' | 'unpaid' | 'cancelled' | 'refunded' | 'unknown';
export interface Facts { /** paid, partly paid, unpaid, cancelled, refunded, a quote, or unknown when the file does not say */ status?: Status; kind: Kind; dates: number[]; /** what the document bills (its total; the amount due when it gives no total) */ total?: Amount; /** what is still owed on it ("Balance due: CAD 0.00" is a fact: nothing is owed), when it says */ owed?: Amount; parties: string[]; ids: string[]; due?: number }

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

/* (a currency named by its code stays that currency: CAD 1,000 and USD 500 are never one total; a bare "$" is kept as "$".
   A code not listed here is kept as its code: CHF 500 is CHF, never "$") */
const CUR: [RegExp, string][] = [
  [/^(?:cad|c\$|ca\$)$/i, 'CA$'], [/^(?:usd|us\$)$/i, 'US$'], [/^(?:aud|a\$|au\$)$/i, 'AU$'], [/^(?:nzd|nz\$)$/i, 'NZ$'], [/^(?:hkd|hk\$)$/i, 'HK$'], [/^(?:sgd|s\$)$/i, 'S$'], [/^(?:brl|r\$)$/i, 'R$'],
  [/^\$$/, '$'], [/^(?:€|eur|euros?)$/i, '€'], [/^(?:£|gbp)$/i, '£'], [/^(?:৳|bdt|tk\.?|taka)$/i, '৳'], [/^(?:₹|inr|rs\.?)$/i, '₹'], [/^(?:¥|jpy|円|yen)$/i, '¥'],
  [/^(?:chf|fr\.?|sfr\.?)$/i, 'CHF'], [/^(?:zł|pln)$/i, 'zł'], [/^(?:kč|czk)$/i, 'Kč'], [/^(?:ft|huf)$/i, 'Ft'], [/^(?:kn|hrk)$/i, 'kn'], [/^(?:lei|ron)$/i, 'lei'], [/^kr\.?$/i, 'kr'],
];
/** The currency symbols that stand for themselves (₩500 is in won, whatever else the file says). */
const SYMBOLS = '$€£৳₹¥₩₽₺₴₱₫₪₸₾₼₡₲₵₦₨៛₮₭฿₿₤₣₧ƒ';
/** ISO 4217 codes, as the runtime lists them (with the common ones in case it does not). */
const ISO = new Set<string>([...((Intl as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('currency') ?? []), ...'USD EUR GBP CAD AUD NZD JPY CNY INR BDT CHF HKD SGD SEK NOK DKK PLN CZK HUF RON ZAR BRL MXN KRW AED SAR TRY RUB'.split(' ')]);
/** The currency a written currency stands for ("CAD", "C$", "€", "Tk", "CHF"), or null when it is not one. */
export function currencyOf(said: string): string | null {
  const t = said.trim();
  if (!t) return null;
  const hit = CUR.find(([r]) => r.test(t));
  if (hit) return hit[1];
  if (t.length === 1 && SYMBOLS.includes(t)) return t;
  /* (a code in capitals: "for" or "Rev" is a word, not a currency) */
  if (/^[A-Z]{3}$/.test(t) && ISO.has(t)) return t;
  return null;
}
/** What an amount is worth, however it is grouped: 1,234.50, 1,23,456.00, 1 234,50, 1.234,56, 1'234.56. */
export function money(s: string): number {
  const x = s.replace(/[\s'’\u00a0]/g, '');
  if (/^[-−]?\d{1,3}(\.\d{3})+,\d{1,2}$|^[-−]?\d{1,3}(\.\d{3}){2,}$/.test(x)) return Number(x.replace(/−/, '-').replace(/\./g, '').replace(',', '.'));
  if (/^[-−]?\d+,\d{1,2}$/.test(x)) return Number(x.replace(/−/, '-').replace(',', '.'));
  return Number(x.replace(/−/, '-').replace(/,/g, ''));
}
/** The labels an amount goes by, the most telling first, each marked when it is what is still owed (a balance) rather
 *  than what the document bills. Add a label here and every file is read with it. */
const LABELS: [string, boolean][] = [
  ['amount due', true], ['balance due', true], ['total due', true], ['payment due', true], ['amount payable', true], ['total payable amount', true], ['total payable', true], ['balance payable', true],
  ['payable amount', true], ['due amount', true], ['sum due', true], ['sum payable', true], ['amount owing', true], ['balance owing', true], ['total owing', true], ['amount owed', true],
  ['total owed', true], ['balance owed', true], ['sum owed', true], ['amount outstanding', true], ['outstanding amount', true], ['outstanding balance', true], ['balance outstanding', true],
  ['total outstanding', true], ['sum outstanding', true], ['amount remaining', true], ['remaining balance', true], ['balance remaining', true], ['total remaining', true], ['total balance', true],
  ['net balance', true], ['amount to be paid', true], ['total to be paid', true], ['sum to be paid', true], ['amount to pay', true], ['total to pay', true], ['balance to pay', true], ['sum to pay', true],
  ['total à payer', true], ['to pay', true], ['outstanding', true], ['owed', true], ['balance', true],
  ['grand total', false], ['final amount', false], ['total amount', false], ['invoice total', false], ['invoice amount', false], ['total invoiced', false], ['amount invoiced', false],
  ['total billed', false], ['amount billed', false], ['total charged', false], ['amount charged', false], ['total charges', false], ['total charge', false], ['total cost', false], ['total price', false],
  ['total fees', false], ['total value', false], ['total sum', false], ['total bill', false], ['gesamtbetrag', false], ['gross amount', false], ['total', false], ['net amount', false],
];
const TOTAL_LABELS = LABELS.map(([l]) => l);
/* what is still owed, and what the document bills: two facts, never one */
const OWED = new Set(LABELS.filter(([, o]) => o).map(([l]) => l));
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* a currency as written before or after a figure: a symbol, a code, "C$", "Tk", "Rs.", "kr", "zł" */
const CUR_TEXT = `(?:[A-Za-z]{1,3}\\$|[${SYMBOLS}]|[A-Za-z]{2,3}\\.?|zł|Kč|円)`;
const TOTAL_RE = new RegExp(`(?<!\\bsub[\\s-]?)\\b(${[...TOTAL_LABELS].sort((a, b) => b.length - a.length).map(esc).join('|')})(?![\\p{L}\\p{N}])`
  /* "incl. VAT", "after discount", "now" (the total), or "excl. VAT", "before tax", "net" (less than the total) */
  + `((?:\\s+(?:(?:incl(?:uding|\\.)?|inc\\.?|with|after|plus)\\s+(?:vat|tax(?:es)?|gst|hst|discount|shipping|delivery|fees?)\\.?|now|gross)|\\s+(?:(?:excl(?:uding|\\.)?|ex\\.?|without|before|less)\\s+(?:vat|tax(?:es)?|gst|hst|discount|shipping|delivery)\\.?|net))?)`
  /* a note in brackets, "(incl. VAT)", "(EUR)", but never the amount itself in brackets */
  + `\\s*(\\((?!\\s*[-−]?[^)\\p{L}]{0,4}\\d[\\d.,'’\\s]*\\))[^)\\n]{0,40}\\))?`
  + `\\s*(?:[:–]|-(?!\\d))?\\s*(\\(\\s*)?([-−]\\s?)?(${CUR_TEXT}\\s*)?([-−])?(\\d{1,3}(?:[ \\u00a0'’]\\d{3})+(?:[.,]\\d{1,2})?|\\d[\\d.,'’]*)(\\s*\\))?(-(?!\\d))?[ \\t]*(${CUR_TEXT}(?![\\p{L}\\p{N}]))?`, 'giu');
/** A document's total (what it bills) and what is still owed on it, each with its own label. */
function totalOf(d: Doc): { total?: Amount; owed?: Amount } {
  let billed: { rank: number; a: Amount } | undefined, owed: { rank: number; a: Amount } | undefined;
  /* (the first pages and the last ones: a long invoice gives its total at the end) */
  const units = d.units.length > 7 ? [...d.units.slice(0, 4), ...d.units.slice(-3)] : d.units;
  for (const u of units) {
    const text = u.text.slice(0, 12_000);
    for (const m of text.matchAll(TOTAL_RE)) {
      const [whole, label0, qual, note, open, sign1, cur1 = '', sign2, figure0, close, sign3, cur2 = ''] = m, label = label0.toLowerCase();
      /* a balance that is not what is owed on the document: an account's opening, previous or available balance */
      if (/^balance/.test(label) && /\b(?:opening|previous|prior|available|starting|beginning|account|credit)[\s-]+$/i.test(text.slice(Math.max(0, (m.index ?? 0) - 14), m.index))) continue;
      const figure = figure0.replace(/[.,'’]+$/, '');
      let value = money(figure);
      if (Number.isNaN(value) || !/\d/.test(figure)) continue;
      /* a word where a currency would be ("Total amount for 2026") is not an amount */
      const before = cur1.trim() ? currencyOf(cur1) : '', after = cur2.trim() ? currencyOf(cur2) : '';
      if (before === null) continue;
      const inNote = note ? currencyOf(note.slice(1, -1)) : null;
      const curText = `${cur1}${after ? cur2 : ''}`;
      /* a bare "Total 2" is a column's heading and the row after it, not an amount; "Total 1,234" on one line is */
      if (!curText.trim() && !inNote && !/[.,]\d{2}$/.test(figure) && !/[:\-–]\s*[-−(]?\s*\d/.test(whole)) {
        const gap = whole.slice(label0.length, whole.indexOf(figure0)), rest = text.slice((m.index ?? 0) + whole.length);
        if (/\n/.test(gap) || !(/\d[,.'’ \u00a0]\d{3}/.test(figure) || figure.replace(/\D/g, '').length >= 3) || /^\s*\p{Ll}/u.test(rest)) continue;
      }
      /* a minus before or after the figure, or the figure in brackets: a credit (a credit note's total is negative) */
      if (sign1 || sign2 || sign3 || (open && close)) value = -Math.abs(value);
      const line = text.slice(text.lastIndexOf('\n', m.index ?? 0) + 1, (text.indexOf('\n', m.index ?? 0) + 1 || text.length + 1) - 1);
      const currency = before || after || inNote || (/\$/.test(line) ? '$' : '');
      /* of two with the same label the last is the whole (page totals come before it); a total before tax or a net
         one counts only when nothing better is given */
      const rank = TOTAL_LABELS.indexOf(label) + (/\b(excl|ex|without|before|less|net)\b/i.test(qual) ? TOTAL_LABELS.length : 0);
      const a = { value, currency, where: u.where, page: u.page };
      if (OWED.has(label)) { if (!owed || rank <= owed.rank) owed = { rank, a }; }
      /* (a zero total counts when it is written as money, "Total: $0.00"; a bare "Total 0" does not) */
      else if ((value || curText.trim() || /[.,]\d{2}$/.test(figure)) && (!billed || rank <= billed.rank)) billed = { rank, a };
    }
  }
  /* an invoice that only says what is due bills that much; a zero due with no total bills nothing we know of */
  return { total: billed?.a ?? (owed && owed.a.value ? owed.a : undefined), owed: owed?.a };
}

const SUFFIX = /\b(Ltd|Limited|Inc|Incorporated|Corp|Corporation|LLC|LLP|GmbH|plc|PLC|Co|Company|Group|Pvt)\b\.?/;
/** Names of companies and people a document is from, to or between. */
function partiesOf(d: Doc): string[] {
  const out = new Set<string>();
  const text = d.units.slice(0, 3).map(u => u.text.slice(0, 8000)).join('\n');
  for (const m of text.matchAll(/\b((?:[A-Z][A-Za-z0-9&'’.-]*\s+){0,4}[A-Z][A-Za-z0-9&'’.-]*)\s+(Ltd|Limited|Inc|Incorporated|Corp|Corporation|LLC|LLP|GmbH|plc|PLC|Co|Company|Group|Pvt)\b\.?/g)) out.add(`${m[1]} ${m[2]}`.trim());
  for (const m of text.matchAll(/\b(?:bill(?:ed)? to|sold to|ship to|from|vendor|supplier|client|customer|payee|landlord|tenant|employer|employee|attn|attention|contact|prepared (?:by|for)|signed by|submitted by|approved by|project|account holder|patient|doctor|physician)\s*[:\-]\s*([A-Z][^\n,.;:]{1,60})/gi)) out.add(m[1].trim());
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
  const f: Facts = { kind: kindOf(d), dates: d.units.slice(0, 3).flatMap(u => datesIn(u.text.slice(0, 6000))).slice(0, 20), ...totalOf(d), parties: partiesOf(d), ids: idsOf(d), due: dueOf(d) };
  f.status = statusOf(d, f);
  if (d.path) known.set(key, f);
  return f;
}

/** What the file says of its payment. A receipt, "paid in full", a zero balance: paid. A balance under the total: partly.
 *  A balance due: unpaid. Void or cancelled, refunded, a quote: so. Nothing said: unknown, never taken as paid. */
function statusOf(d: Doc, f: Facts): Status {
  const text = d.units.slice(0, 3).map(u => u.text.slice(0, 8000)).join(' ');
  if (f.kind === 'quote') return 'quote';
  if (/\b(void(?:ed)?|cancell?ed)\b/i.test(text)) return 'cancelled';
  if (/\brefund(?:ed)?\b/i.test(text)) return 'refunded';
  if (f.kind === 'receipt' || /\b(paid in full|payment received|thank you for your payment|amount paid|status\s*[:\-]?\s*paid|marked paid)\b|^\s*receipt\b/i.test(text)) return 'paid';
  if (f.owed) return f.owed.value === 0 ? 'paid' : f.total && f.owed.value < f.total.value ? 'partly' : 'unpaid';
  return 'unknown';
}

/** A name as it is compared: "Acme Supplies Ltd." and "ACME SUPPLIES" are one company. */
export const sameName = (s: string) => s.replace(new RegExp(SUFFIX.source, 'gi'), '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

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

export interface Ask { kind?: Kind; party?: string; over?: number; under?: number; span?: Span | null; sum: boolean; /** asks what is still owed, not what was billed */ owed?: boolean }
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
  /* "everything about Sam Lee", "files mentioning Project Falcon": every file that names them */
  const about = /\b(everything|anything|all|files?|documents?|papers?)\b.{0,30}\b(about|on|for|from|with|mentioning|related to|naming)\b|\bwhat do (?:i|we) have (?:on|about|for)\b/i.test(text);
  const owed = /\b(owe|owed|owing|outstanding|unpaid|balance|still due|left to pay|due)\b/i.test(text);
  if (!kind && !party) return null;
  /* words that say more than a kind, a name, a time or an amount ("INV-204", "deposit", a name no file has): what is
     asked is in a file's words, and a list or a sum of every file that fits the rest would be a wrong answer */
  if (restOf(text, party, span).some(w => !doing(w))) return null;
  if (!kind && !sum && !over && !under && !(about && party)) return null;
  /* a kind alone ("the contracts") is a list; with other words of its own ("the server migration report") it is a
     search, done by words, unless a name, an amount or a sum says it is a list */
  if (kind && !party && !over && !under && !sum) {
    const rest = s.replace(KIND_WORDS.find(([k]) => k === kind)![1], ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 2 && !/^(show|find|list|all|the|my|our|me|any|every|open|get|give|which|what|are|there|have|with|from|for|this|that|these|those|year|month|week|last|next|since|in|of|we|i|you)$/.test(w) && !/^(january|february|march|april|may|june|july|august|september|october|november|december|\d{4})$/.test(w));
    if (rest.length) return null;
  }
  return { kind, party, over: over ? num(over[1]) * (over[2] ? 1000 : 1) - (/^at least|=/i.test(over[0]) ? 0.005 : 0) : undefined, under: under ? num(under[1]) * (under[2] ? 1000 : 1) + (/^at most|=/i.test(under[0]) ? 0.005 : 0) : undefined, span, sum, owed: sum && owed };
}

const ASKING = new Set(('show find list all the my our me any every everything anything about mentioning naming related papers open get give which what whats is are was were there have has had with from for by to at on and or of in we us i you he they it its this that these those ' +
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
    if (a.sum && !a.kind && !f.total && !f.owed) continue;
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
export function totals(rows: { d: Doc; f: Facts }[], owed = false): { byCurrency: [string, number][]; counted: { d: Doc; a: Amount }[]; without: Doc[]; twice: Doc[]; /** asked what is owed: files with no balance line, so their total is counted */ noBalance: Doc[] } {
  /* (in cents, so the sum of 0.10 + 0.20 is 0.30; one total per currency, never added across currencies) */
  const cents = new Map<string, number>(), counted: { d: Doc; a: Amount }[] = [], without: Doc[] = [], twice: Doc[] = [], noBalance: Doc[] = [];
  /* the same invoice kept in two folders (or sent twice) is counted once: the same number and amount, or the same text */
  const seen = new Set<string>();
  for (const { d, f: f0 } of rows) {
    /* what is owed is the balance line when there is one (a paid invoice owes 0), else its total, said so */
    const amt = owed ? f0.owed ?? f0.total : f0.total ?? f0.owed;
    if (!amt) { without.push(d); continue; }
    if (owed && !f0.owed) noBalance.push(d);
    const f = { ...f0, total: amt };
    let h = 0x811c9dc5; const text = d.units.map(u => u.text).join('\n');
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    /* the same invoice is the same text, or the same number from the same issuer for the same amount on the same day:
       two companies' INV-100 for CAD 500 are two invoices */
    const who = f0.parties[0] ? sameName(f0.parties[0]) : '';
    const keys = [`text:${h >>> 0}:${text.length}`, ...(who ? f.ids.map(id => `id:${who}:${id}:${f.total!.currency}:${f.total!.value}:${f0.dates[0] ?? ''}`) : [])];
    if (keys.some(k => seen.has(k))) { twice.push(d); continue; }
    keys.forEach(k => seen.add(k));
    cents.set(f.total.currency, (cents.get(f.total.currency) ?? 0) + Math.round(f.total.value * 100));
    counted.push({ d, a: f.total });
  }
  return { byCurrency: [...cents].map(([c, n]) => [c, n / 100]), counted, without, twice, noBalance };
}

export const KIND_LABEL: Record<Kind, string> = { invoice: 'Invoice', receipt: 'Receipt', quote: 'Quote', contract: 'Contract', cv: 'CV', statement: 'Statement', report: 'Report', form: 'Form', letter: 'Letter', slides: 'Slides', spreadsheet: 'Spreadsheet', other: 'Document' };
export const showMoney = (a: { value: number; currency: string }) => `${a.currency}${a.value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** What a file is, apart from which version of it: "Lease v2 FINAL (1).pdf" and "lease-2026-03-01.pdf" are both "lease". */
export function versionKey(name: string): string {
  return name.toLowerCase().replace(/\.[a-z0-9]{2,5}$/, '')
    .replace(/\b(?:19|20)\d{2}[-_.]?\d{2}[-_.]?\d{2}\b|\b\d{1,2}[-_.]\d{1,2}[-_.](?:19|20)?\d{2}\b/g, ' ')
    .replace(/\(\d+\)|\b(?:v|ver|version|rev|revision)[\s._-]?\d+(?:\.\d+)*\b|\b(?:final|draft|copy|old|new|latest|updated|signed|clean|redline|edited)\b/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// ---- questions in more than one step: which, how many, the average, the biggest, unpaid, due

export type Op = 'rank' | 'count' | 'avg' | 'max' | 'min' | 'unpaid' | 'due';
export interface Plan { op: Op; /** what is added up: what was paid (receipts, paid and partly paid invoices) or what was billed */ basis: 'paid' | 'billed'; /** most or least, for a ranking */ least?: boolean; kind?: Kind; party?: string; span: Span | null; steps: string[] }
/** A question about the files' facts that takes more than one step, worked out as steps (filter, group, add up, rank),
 *  or null. "Which company did we pay the most this year?", "how many invoices from Acme?", "the average invoice",
 *  "the biggest receipt", "which invoices are unpaid?", "what is due this month?". */
export function planOf(text: string, docs: Doc[], now = new Date()): Plan | null {
  const s = text.toLowerCase();
  const op: Op | null = /\b(which|what|who)\b.{0,30}\b(company|companies|vendor|vendors|supplier|suppliers|client|clients|customer|customers|payee|who)\b.{0,40}\b(most|least|highest|lowest|biggest|smallest|top)\b|\btop \d*\s*(?:vendors|suppliers|companies|clients|customers)\b|\b(?:who|which (?:company|vendor|supplier|client)) (?:did we|do we|have we) (?:pay|paid|spend|spent) (?:the )?most\b/.test(s) ? 'rank'
    : /\bhow many\b/.test(s) && KIND_WORDS.some(([, r]) => r.test(s)) ? 'count'
    : /\b(average|mean|typical)\b/.test(s) ? 'avg'
    : /\b(biggest|largest|highest|most expensive)\b/.test(s) && KIND_WORDS.some(([, r]) => r.test(s)) ? 'max'
    : /\b(smallest|lowest|cheapest)\b/.test(s) && KIND_WORDS.some(([, r]) => r.test(s)) ? 'min'
    /* (a list of files, so the question names a kind of them: "which invoices are unpaid", not "what premium is due") */
    : /\b(unpaid|outstanding|not (?:yet )?paid|still (?:owe|due))\b/.test(s) && /\b(which|what|list|show|any)\b/.test(s) && !/\bhow much\b/.test(s) && KIND_WORDS.some(([, r]) => r.test(s)) ? 'unpaid'
    : /\b(due|expir\w*|ends?|renew\w*)\b/.test(s) && /\b(which|list|show|any)\b/.test(s) && KIND_WORDS.some(([, r]) => r.test(s)) && !!whenSaid(text, now) ? 'due'
    : null;
  if (!op) return null;
  const kind = KIND_WORDS.find(([, r]) => r.test(s))?.[0];
  const span = whenSaid(text, now);
  let party: string | undefined;
  if (op !== 'rank') {
    const plainQ = ` ${sameName(text)} `;
    for (const d of docs) for (const p of factsOf(d).parties) { const k = sameName(p), first = k.split(' ')[0]; if (k.length >= 3 && (plainQ.includes(` ${k} `) || (first.length >= 4 && plainQ.includes(` ${first} `))) && (!party || k.length > sameName(party).length)) party = p; }
  }
  const least = /\b(least|lowest|smallest)\b/.test(s);
  /* "paid" is what the files show as paid, never a total that was only billed */
  const basis: Plan['basis'] = /\b(pay|paid|pays|spent|spend|spending)\b/.test(s) ? 'paid' : 'billed';
  const what = kind ? KIND_LABEL[kind].toLowerCase() + 's' : 'files with a total';
  const steps = [
    `Take the ${what}${party ? ` naming ${party}` : ''}${span && op !== 'due' ? ` dated ${span.said}` : ''}`,
    ...(basis === 'paid' && (op === 'rank' || op === 'avg' || op === 'max' || op === 'min') ? ['Keep what each file shows as paid (a receipt, a zero or smaller balance); a file that does not say is left out and named'] : []),
    ...({ rank: ['Group them by the company they are from', 'Add up each group in code, one total per currency', `Order the groups within each currency, ${least ? 'smallest' : 'largest'} first`],
      count: ['Count them'], avg: ['Add up their totals in code, one per currency', 'Divide by how many there are'],
      max: ['Order them by total within each currency', 'Take the largest of each'], min: ['Order them by total within each currency', 'Take the smallest of each'],
      unpaid: ['Keep those whose balance due is more than 0'], due: [`Keep those whose due or end date falls ${span?.said ?? 'then'}`] } as Record<Op, string[]>)[op],
  ];
  return { op, basis, least, kind, party, span, steps };
}

export interface Ranked { label: string; value: number; currency: string; files: { d: Doc; a?: Amount }[] }
/** A plan carried out on the files: the rows to show (a group or a file each, with its number), worked out in code. */
export function runPlan(p: Plan, docs: Doc[]): Ranked[] & { unknown?: Doc[] } {
  const rows = filterBy({ kind: p.kind, party: p.party, span: p.op === 'due' ? null : p.span, sum: p.op !== 'count' && p.op !== 'due' }, docs);
  const amt = (f: Facts) => f.total ?? f.owed;
  if (p.op === 'count') return [{ label: p.kind ? `${KIND_LABEL[p.kind]}s` : 'Files', value: rows.length, currency: '', files: rows.map(r => ({ d: r.d })) }];
  if (p.op === 'unpaid') return rows.filter(r => r.f.owed && r.f.owed.value > 0).sort((a, b) => b.f.owed!.value - a.f.owed!.value).map(r => ({ label: r.d.name, value: r.f.owed!.value, currency: r.f.owed!.currency, files: [{ d: r.d, a: r.f.owed }] }));
  if (p.op === 'due') return rows.filter(r => r.f.due !== undefined && p.span && r.f.due >= p.span.from && r.f.due <= p.span.to).sort((a, b) => a.f.due! - b.f.due!).map(r => ({ label: r.d.name, value: r.f.due!, currency: 'date', files: [{ d: r.d, a: amt(r.f) }] }));
  /* a copy of the same invoice is counted once; what was paid is what the file shows as paid, the rest named */
  const t = totals(rows), unknown: Doc[] = [];
  const paid = (c: { d: Doc; a: Amount }): Amount | null => {
    const f = factsOf(c.d);
    if (f.status === 'paid') return c.a;
    if (f.status === 'partly' && f.total && f.owed) return { ...f.total, value: Math.round((f.total.value - f.owed.value) * 100) / 100 };
    if (f.status === 'unknown') unknown.push(c.d);
    return null;
  };
  const counted = p.basis === 'paid' ? t.counted.flatMap(c => { const a = paid(c); return a ? [{ d: c.d, a }] : []; }) : t.counted;
  /* (several currencies are never one order: each currency is ranked on its own, the one with most files first) */
  const curs = [...new Set(counted.map(c => c.a.currency))].sort((a, b) => counted.filter(c => c.a.currency === b).length - counted.filter(c => c.a.currency === a).length);
  const done = (r: Ranked[]) => Object.assign(r, { unknown });
  if (p.op === 'max' || p.op === 'min') {
    return done(curs.map(cur => counted.filter(c => c.a.currency === cur).sort((a, b) => (p.op === 'max' ? b.a.value - a.a.value : a.a.value - b.a.value))[0]).map(c => ({ label: c.d.name, value: c.a.value, currency: c.a.currency, files: [c] })));
  }
  if (p.op === 'avg') {
    const by = new Map<string, { d: Doc; a: Amount }[]>();
    for (const c of counted) by.set(c.a.currency, [...by.get(c.a.currency) ?? [], c]);
    return done([...by].map(([cur, list]) => ({ label: `Average of ${list.length}`, value: Math.round(list.reduce((n, c) => n + Math.round(c.a.value * 100), 0) / list.length) / 100, currency: cur, files: list })));
  }
  /* rank: one group a company and currency, added up in cents */
  const groups = new Map<string, Ranked>();
  for (const c of counted) {
    const who = factsOf(c.d).parties[0] ?? 'No name found', k = `${sameName(who)}\u0000${c.a.currency}`;
    const g = groups.get(k) ?? { label: who, value: 0, currency: c.a.currency, files: [] };
    g.value = Math.round(g.value * 100 + c.a.value * 100) / 100; g.files.push(c); groups.set(k, g);
  }
  return done(curs.flatMap(cur => [...groups.values()].filter(g => g.currency === cur).sort((a, b) => (p.least ? a.value - b.value : b.value - a.value)).slice(0, 10)));
}
