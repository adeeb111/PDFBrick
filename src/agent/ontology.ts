// What a file is, not only its words: its kind (invoice, contract, CV…), the facts in it (dates, the total, who it is
// from or for, its number, when it is due), and the names that link it to other files (the same company in ten
// invoices). Read by rules from the first pages, so it works with no model at all. It answers questions like "all
// invoices from Acme over $500" and "how much did we pay Acme in March", where the sum is worked out by code from each
// file's own total, every amount with its file and page.
import type { Doc } from './find';
import { datesIn, whenSaid, type Span } from './when';
import { Capped } from './memory';
import { oneGroup } from '../library/number-style';

export type Kind = 'invoice' | 'receipt' | 'quote' | 'contract' | 'cv' | 'statement' | 'report' | 'form' | 'letter' | 'slides' | 'spreadsheet' | 'other';
export interface Amount { value: number; currency: string; where: string; page?: number }
/** What is known of a document's payment: never assumed from a total. */
export type Status = 'quote' | 'paid' | 'partly' | 'unpaid' | 'cancelled' | 'refunded' | 'unknown';
export interface Facts { /** paid, partly paid, unpaid, cancelled, refunded, a quote, or unknown when the file does not say */ status?: Status; kind: Kind; dates: number[]; /** what the document bills (its total; the amount due when it gives no total) */ total?: Amount; /** what is still owed on it ("Balance due: CAD 0.00" is a fact: nothing is owed), when it says */ owed?: Amount; parties: string[]; ids: string[]; /** numbers it shares with the documents it is about (a customer or project number), which link files but do not make them copies */ refs?: string[]; due?: number }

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
/* the words a question names a kind by (a workbook is a spreadsheet, a deck slides); add a word to its kind here */
const KIND_WORDS: [Kind, RegExp][] = [
  ['invoice', /\binvoices?\b|\bbills?\b/], ['receipt', /\breceipts?\b/], ['quote', /\bquot(e|es|ation|ations)\b|\bestimates?\b/], ['contract', /\bcontracts?\b|\bagreements?\b/],
  ['cv', /\bcvs?\b|\bresumes?\b|\brésumés?\b/], ['statement', /\bstatements?\b/], ['report', /\breports?\b/], ['form', /\bforms?\b/], ['letter', /\bletters?\b/],
  ['slides', /\bslides?\b|\bslide ?decks?\b|\bpresentations?\b|\bpowerpoints?\b/], ['spreadsheet', /\bspreadsheets?\b|\bworkbooks?\b|\bexcel files?\b/],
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
  /* "1.234" and "1,234" are read as Your files reads them: by this PC's decimal mark (T57-5) */
  const one = oneGroup(x.replace(/^[-−]/, ''));
  if (one !== undefined) return /^[-−]/.test(x) ? -one : one;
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
/* the endings that make a name a company's, as they are written; one in capitals (LTD, INC) is the same ending. Add an
   ending here and names with it are read. (LEGAL: the legal forms "Acme" is the same company with or without) */
const LEGAL = ['Ltd', 'Limited', 'Inc', 'Incorporated', 'Corp', 'Corporation', 'LLC', 'LLP', 'PLLC', 'LP', 'GmbH', 'plc', 'PLC', 'Co', 'Company', 'Group', 'Pvt', 'Pty', 'Pte', 'AG', 'AB', 'AS', 'ASA', 'BV', 'NV', 'Oy', 'Oyj',
  'SA', 'SAS', 'SARL', 'SRL', 'SpA', 'Ltda', 'KK', 'GK', 'PC', 'Sdn Bhd', 'Pty Ltd', 'Pvt Ltd', 'Pte Ltd', 'Co Ltd', 'S.A.', 'S.A.S.', 'S.A.R.L.', 'S.R.L.', 'S.p.A.', 'B.V.', 'N.V.', 'A.G.', 'K.K.', 'G.K.',
  'Pte. Ltd.', 'Pty. Ltd.', 'Pvt. Ltd.', 'Sdn. Bhd.', 'Co. Ltd.'];
const ORG = ['Trust', 'Foundation', 'University', 'Council', 'Charity'];
/* (two-letter endings in capitals, "AS", "SA", "PC", only after a name in mixed case: "PAID AS AGREED" is no company) */
const SHORT_ENDING = /^(AG|AB|AS|BV|NV|SA|LP|PC|KK|GK|Oy)$/;
const ENDINGS = [...new Set([...LEGAL, ...ORG].flatMap(e => (/\p{Ll}{2}/u.test(e) && e.replace(/\W/g, '').length >= 3 ? [e, e.toUpperCase()] : [e])))].sort((a, b) => b.length - a.length);
const NAME_WORD = `(?:(?:St|Mt|Ft)\\.|\\p{Lu}\\.|\\p{Lu}[\\p{L}\\p{N}'’-]*|\\d[\\p{L}\\p{N}-]*\\p{L}[\\p{L}\\p{N}'’-]*)`;
const JOIN = `(?:[^\\S\\n]+(?:&|and|of|de|du|la|del|van|von|der|et|y)[^\\S\\n]+|[^\\S\\n]+)`;
const COMPANY_RE = new RegExp(`(?<![\\p{L}\\p{N}&'’-])(${NAME_WORD}(?:${JOIN}${NAME_WORD}){0,4})(?:[^\\S\\n]+|[^\\S\\n]+&[^\\S\\n]+)(${ENDINGS.map(esc).join('|')})(?![\\p{L}\\p{N}])\\.?`, 'gu');
/* the labels a name follows ("Bill to:", "Issued by:", "Attn:"); add a label here and names after it are read */
const PARTY_LABELS = ['bill to', 'billed to', 'bill from', 'billed from', 'invoice to', 'sold to', 'sold by', 'ship to', 'shipped to', 'deliver to', 'delivered to', 'delivered by', 'send to', 'sent to', 'sent by',
  'mailed to', 'addressed to', 'issued to', 'issued by', 'pay to', 'payable to', 'remit to', 'paid by', 'paid to', 'from', 'to', 'for', 'by', 'vendor', 'supplier', 'seller', 'buyer', 'client', 'customer',
  'payee', 'payer', 'beneficiary', 'remitter', 'shipper', 'consignee', 'recipient', 'addressee', 'sender', 'landlord', 'tenant', 'lessor', 'lessee', 'employer', 'employee', 'attn', 'attention', 'fao',
  'c/o', 'care of', 'contact', 'prepared by', 'prepared for', 'signed by', 'submitted by', 'approved by', 'authorised by', 'authorized by', 'written by', 'presented by', 'author', 'project',
  'account holder', 'policyholder', 'insured', 'claimant', 'applicant', 'borrower', 'lender', 'member', 'patient', 'student', 'guest', 'owner', 'manager', 'director', 'doctor', 'physician',
  'de la part de', 'emisor'];
/* labels a name may follow with no colon ("Invoice from Acme Supplies", "Dear Sam Lee,"), the name then in capitals */
const BARE_LABELS = ['from', 'sold by', 'issued by', 'prepared by', 'prepared for', 'signed by', 'bill to', 'billed to', 'ship to', 'pay to', 'remit to', 'vendor', 'supplier', 'c/o', 'fao', 'attn', 'dear'];
const byLength = (l: string[]) => [...l].sort((a, b) => b.length - a.length).map(esc).join('|');
const LABEL_RE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${byLength(PARTY_LABELS)})\\s*[:\\-]\\s*([^\\n,;:]{1,80})`, 'giu');
const BARE_RE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${byLength(BARE_LABELS)})\\s+(\\p{Lu}[^\\n,;:]{1,80})`, 'giu');
const TITLES = new Set('mr mrs ms miss mx dr prof sir dame messrs st mt ft jr sr'.split(' '));
const ENDING_PART = new Set([...LEGAL, ...ORG].flatMap(e => e.toLowerCase().replace(/\.$/, '').split(/\.\s+|\s+/)));
const NOT_NAMES = /^(this|that|page|date|total|invoice|a|an|sir|madam|sir or madam|whom it may concern|customer|valued customer|january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?=[\s,]|$)/i;
/** A name as a label gives it, without what follows it: a note in brackets ("John Smith (CEO)"), "c/o Jane", the rest
 *  of the sentence ("Acme Ltd. Total…"), a title in front ("Dr. John Smith" is John Smith). */
function cleanName(raw: string): string {
  const words = raw.replace(/\s*\(.*$/, '').replace(/\s+(?:c\/o|care of)\b.*$/i, '').trim().split(/\s+/), out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!w.endsWith('.')) { out.push(w); continue; }
    const base = w.slice(0, -1), low = base.toLowerCase();
    /* an initial or a title goes on; a company ending goes on only into another ending ("Pte. Ltd."); else the sentence ends */
    if (/^\p{Lu}$/u.test(base) || TITLES.has(low)) { out.push(w); continue; }
    if (ENDING_PART.has(low)) { out.push(w); if (ENDING_PART.has((words[i + 1] ?? '').toLowerCase().replace(/\.$/, ''))) continue; break; }
    out.push(base); break;
  }
  while (out.length > 1 && TITLES.has(out[0].toLowerCase().replace(/\.$/, ''))) out.shift();
  while (out.length > 1 && /^(our|your|m\/s)$/i.test(out[0])) out.shift();
  const name = out.join(' ');
  return /\.\S*\.$/.test(out.at(-1) ?? '') ? name : name.replace(/[.\s]+$/, '');
}
/* words a company name found by its ending may start with that are not part of it ("Invoice Acme Ltd", "Our Acme Ltd") */
const LEAD = /^(?:(?:invoice|receipt|statement|quote|quotation|estimate|contract|agreement|our|your|this|page|date|total|from|to|for|dear|messrs|attn|attention|bill|billed|sold|ship|re|tax|by|between|and|with|payee|vendor|supplier|client|customer|signed|prepared|issued|mr|mrs|ms|dr)\.?\s+)+/i;
const BEFORE_LAST = new RegExp(`^.*(?<![\\p{L}\\p{N}])(?:${LEGAL.filter(e => !/^(Co|Company|Group)$/.test(e)).map(esc).join('|')})\\.?\\s+(?:and|&)\\s+`, 'iu');
/** Names of companies and people a document is from, to or between. */
function partiesOf(d: Doc): string[] {
  const out = new Map<string, string>();
  const add = (p: string) => {
    p = p.trim().replace(/\s+/g, ' ').slice(0, 60);
    /* "the" only before a name ("The Coca-Cola Company"), never before words ("the date of signing") */
    if (p.length < 3 || NOT_NAMES.test(p) || /^[Tt]he\s+\p{Ll}/u.test(p)) return;
    const k = sameName(p);
    if (k.length >= 2 && !out.has(k)) out.set(k, p);
  };
  /* (the first pages, and the last, where a long document is signed) */
  const units = d.units.length > 3 ? [...d.units.slice(0, 3), d.units.at(-1)!] : d.units;
  const text = units.map(u => u.text.slice(0, 8000)).join('\n');
  for (const m of text.matchAll(COMPANY_RE)) {
    /* ("Acme Ltd and Beta Corp and Gamma Inc" is three companies: the last is the one this ending closes) */
    const name = m[1].replace(LEAD, '').replace(BEFORE_LAST, '');
    if (!name || (SHORT_ENDING.test(m[2]) && !/\p{Ll}/u.test(name))) continue;
    add(`${name}${/^\s+&/.test(m[0].slice(m[1].length)) ? ' &' : ''} ${m[2]}`);
  }
  for (const re of [LABEL_RE, BARE_RE]) for (let m: RegExpExecArray | null = (re.lastIndex = 0, re.exec(text)); m; m = re.exec(text)) {
    const name = cleanName(m[1]);
    /* (read on from the end of the name: "Employee: Sam Lee. Project: Falcon" has a second label after the first name) */
    re.lastIndex = m.index + m[0].length - m[1].length + Math.max(1, name.length);
    /* (a name, not a figure or a date: "From: 12 March" is not anyone) */
    if (/\p{L}/u.test(name) && (re === LABEL_RE ? /^[\p{L}\d]/u : /^[\p{Lu}\d]/u).test(name) && !/^\d+\s/.test(name)) add(name);
  }
  /* "between Acme Ltd (the Supplier), Beta Corp and Gamma Inc": each party of the clause */
  for (const m of text.matchAll(/\bbetween\s+([A-Z][^;:\n]{1,200})/g)) {
    const pieces = m[1].replace(/\([^)]*\)/g, ' ').split(/\s*,\s*(?:and\s+)?|\s+and\s+/);
    for (let i = 0; i < pieces.length; i++) {
      const raw = pieces[i].trim(), name = cleanName(raw);
      if (!/^[A-Z]/.test(name)) break;
      /* ("Acme, Inc." splits at its comma: the ending goes back on its name) */
      if (ENDING_PART.has(name.toLowerCase().replace(/\.$/, '')) && i) continue;
      const next = cleanName(pieces[i + 1] ?? '');
      add(ENDING_PART.has(next.toLowerCase().replace(/\.$/, '')) ? `${name} ${next}` : name);
      /* (the clause ends with its sentence) */
      if (name !== raw.replace(/[.\s]+$/, '') && !/\.$/.test(name)) break;
    }
  }
  const ps = [...out.values()];
  /* a name that is only the end of another ("Sons Ltd" of "Acme & Sons Ltd") is that one's tail, not a party */
  return ps.filter(p => !ps.some(q => q !== p && q.endsWith(` ${p}`) && /&|\band\b/i.test(q))).slice(0, 12);
}
/* the labels of a document's own number ("Receipt No. R-123"): files that share one are copies of one document or steps
   of one deal. Add a label here and its numbers are read. */
const DOC_ID_LABELS = ['invoice', 'facture', 'order', 'commande', 'purchase order', 'sales order', 'work order', 'po', 'contract', 'policy', 'account', 'reference', 'ref', 'receipt', 'quote',
  'quotation', 'estimate', 'proposal', 'claim', 'credit note', 'debit note', 'delivery note', 'dispatch note', 'goods received note', 'packing list', 'delivery', 'shipment', 'consignment',
  'waybill', 'air waybill', 'bill of lading', 'tracking', 'ticket', 'booking', 'reservation', 'confirmation', 'voucher', 'remittance', 'remittance advice', 'payment', 'transaction',
  'transfer', 'deposit', 'withdrawal', 'cheque', 'check', 'payslip', 'statement', 'memo', 'docket', 'manifest', 'notice', 'circular', 'letter', 'form', 'report', 'certificate', 'warranty',
  'guarantee', 'permit', 'licence', 'license', 'application', 'request', 'requisition', 'authorisation', 'authorization', 'approval', 'declaration', 'coupon', 'agreement', 'lease', 'loan',
  'mortgage', 'deed', 'title', 'patent', 'trademark', 'warrant', 'bond', 'debenture', 'promissory note', 'bill of exchange', 'letter of credit', 'power of attorney', 'will', 'probate',
  'judgment', 'judgement', 'summons', 'subpoena', 'injunction', 'decree', 'appeal', 'petition', 'motion', 'affidavit', 'deposition', 'exhibit', 'schedule', 'amendment', 'revision',
  'diploma', 'serial', 'job', 'service', 'repair', 'folio', 'entry'];
/* the labels of a number a document shares with others it is about ("Customer No. C-77", "Project No. P-9"): these link
   files (linked) but do not make two files copies of one */
const REF_LABELS = ['case', 'file', 'project', 'task', 'grant', 'customer', 'client', 'supplier', 'vendor', 'employee', 'student', 'member', 'membership', 'subscription', 'enrollment',
  'enrolment', 'registration', 'batch', 'lot', 'part', 'product', 'stock', 'asset', 'donor', 'sponsor', 'volunteer', 'candidate', 'applicant', 'tenant', 'landlord', 'vehicle', 'flight',
  'container', 'pallet', 'parcel', 'package', 'boarding pass', 'trust', 'estate', 'company', 'charity', 'pension', 'freight', 'customs', 'credit', 'debit', 'shipping', 'item', 'issue',
  'volume', 'work', 'advice'];
/* (the same abbreviations in capitals: "SO No. 123" is a sales order, "so no 123" is a sentence) */
const ID_CODES = ['AWB', 'RMA', 'GRN', 'SO', 'WO', 'CN', 'DN', 'BL'];
/* labels whose number is read with no "No." or "#" ("PO 12345", "Order 12345") */
const BARE_ID_LABELS = ['invoice', 'order', 'purchase order', 'po', 'contract', 'receipt', 'quote', 'quotation', 'claim', 'ticket', 'booking', 'waybill', 'tracking', 'policy', 'AWB', 'RMA', 'GRN'];
/* numbers never kept, whatever label follows: identity, tax, bank and card numbers and secrets are the person's own,
   not a document's ("Driving licence No.", "Bank account No.", "PIN", "Passport No." are deliberately not read) */
const NOT_ID = `(?<!(?:driving|driver'?s?|tax|vat|passport|visa|national insurance|social security|card|bank|sort|pin|routing|voter|citizen|resident|security)[\\s-])`;
/* ("No.", "NO", "no.", "#", "Number": written either way, also after a label in capitals) */
const ID_MARK = `(?:#|[Nn][Oo][Ss]?\\.?|[Nn](?:umber|UMBER)|[Nn]°|[Nn](?:um|UM)\\.?)`;
const ID_VALUE = `([A-Z0-9][A-Z0-9/-]{2,20})(?![\\p{L}\\p{N}])`;
const idRe = (labels: string[], flags: string, mark: string) => new RegExp(`(?<![\\p{L}\\p{N}])${NOT_ID}(?:${byLength(labels)})\\s*${mark}\\s*[:\\-]?\\s*${ID_VALUE}`, flags);
const DOC_ID_RE = idRe(DOC_ID_LABELS, 'giu', ID_MARK), CODE_ID_RE = idRe(ID_CODES, 'gu', ID_MARK), REF_ID_RE = idRe(REF_LABELS, 'giu', ID_MARK);
/* (with no "No.", only a label written as one, "PO 12345" or "Order 12345": "please order 250 boxes" is no number) */
const BARE_ID_RE = idRe(BARE_ID_LABELS.flatMap(l => [l[0].toUpperCase() + l.slice(1), l.toUpperCase()]), 'gu', `(?:${ID_MARK}|(?=\\d))`);
/* an id has a digit, and a bare number after a label is not a year ("Invoice 2026 summary") */
const isId = (v: string, bare: boolean) => /\d/.test(v) && !(bare && /^(19|20)\d\d$/.test(v));
function numbersOf(text: string, res: RegExp[], bareRes: RegExp[]): string[] {
  const out = new Set<string>();
  for (const re of res) for (const m of text.matchAll(re)) if (isId(m[1], false)) out.add(m[1].toUpperCase().replace(/[/-]+$/, ''));
  for (const re of bareRes) for (const m of text.matchAll(re)) if (isId(m[1], true)) out.add(m[1].toUpperCase().replace(/[/-]+$/, ''));
  return [...out];
}
const idText = (d: Doc) => `${d.name} ${d.units.slice(0, 2).map(u => u.text.slice(0, 6000)).join(' ')}`;
function idsOf(d: Doc): string[] {
  const text = idText(d), out = new Set<string>();
  for (const m of text.matchAll(/\b(INV[-#]?\s?[A-Z0-9-]*\d[A-Z0-9-]*)\b/gi)) out.add(m[1].toUpperCase().replace(/\s/g, ''));
  for (const id of numbersOf(text, [DOC_ID_RE, CODE_ID_RE], [BARE_ID_RE])) out.add(id);
  return [...out].slice(0, 12);
}
/** The numbers a document shares with others it is about: a customer, project or member number. */
function refsOf(d: Doc, ids: string[]): string[] {
  return numbersOf(idText(d), [REF_ID_RE], []).filter(r => !ids.includes(r)).slice(0, 8);
}
/* the labels a due, expiry or renewal date follows; add a label here and dates after it are read */
const DUE_LABELS = ['due date', 'date due', 'payment due', 'due by', 'due on', 'due before', 'expires', 'expire', 'expires on', 'expiry date', 'expiration date', 'valid until', 'terminates on',
  'terminate on', 'end date', 'deadline', 'payment deadline', 'pay by', 'payment date', 'payable by', 'payable before', 'payable on', 'payable date', 'must be paid by', 'maturity date',
  'settlement date', 'renewal date', 'closing date'];
const DUE_RE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${byLength(DUE_LABELS)})\\s*[:\\-]?\\s*(.{4,40})`, 'giu');
const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH = `(${MONTH_NAMES.join('|')}|${MONTH_NAMES.map(m => m.slice(0, 3)).join('|')}|sept)\\.?`;
const monthIn = (w: string) => MONTH_NAMES.findIndex(m => m.startsWith(w.toLowerCase().slice(0, 3)));
/** A date written with no year ("March 4", "15 May"), in the year the document is from: the year of its first full
 *  date (or of when it last changed), moved on a year when that would put it before the document's own date. */
function dayOf(said: string, from: number | undefined): number | undefined {
  const r = new RegExp(`^\\W*(?:${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?|(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH})(?![\\p{L}\\p{N}]|\\s*,?\\s*\\d)`, 'iu').exec(said);
  if (!r || from === undefined) return undefined;
  const month = monthIn(r[1] ?? r[4]), day = Number(r[2] ?? r[3]);
  if (month < 0 || day < 1 || day > 31) return undefined;
  const base = new Date(from), year = base.getFullYear();
  const at = new Date(year, month, day).getTime();
  return at < new Date(base.getFullYear(), base.getMonth(), base.getDate()).getTime() ? new Date(year + 1, month, day).getTime() : at;
}
function dueOf(d: Doc, dates: number[]): number | undefined {
  const text = d.units.slice(0, 3).map(u => u.text.slice(0, 8000)).join(' ');
  for (const m of text.matchAll(DUE_RE)) {
    const at = datesIn(m[1])[0] ?? dayOf(m[1], dates[0] ?? d.modified);
    if (at !== undefined) return at;
  }
  return undefined;
}

const HEAD_KIND: Record<string, Kind> = { invoice: 'invoice', 'tax invoice': 'invoice', receipt: 'receipt', quotation: 'quote', quote: 'quote', estimate: 'quote', contract: 'contract', agreement: 'contract', 'curriculum vitae': 'cv', 'résumé': 'cv', resume: 'cv', statement: 'statement' };
export function kindOf(d: Doc): Kind {
  const ext = d.name.toLowerCase().split('.').pop() ?? '';
  const text = `${d.name.replace(/[_-]+/g, ' ')}\n${d.units.slice(0, 2).map(u => u.text.slice(0, 6000)).join('\n')}`.toLowerCase();
  let best: Kind = 'other', score = 1;
  for (const [k, rs] of SIGNS) {
    const n = rs.reduce((x, r) => x + Math.min(3, (text.match(r) ?? []).length), 0);
    if (n > score) { score = n; best = k; }
  }
  /* one telling word as the document's heading ("INVOICE", "Receipt", "Quotation") is enough when nothing else tells */
  if (best === 'other') { const head = /^\W*(invoice|tax invoice|receipt|quotation|quote|estimate|contract|agreement|curriculum vitae|résumé|resume|statement)\b/.exec(text.slice(text.indexOf('\n') + 1).trimStart()); if (head) best = HEAD_KIND[head[1]] ?? best; }
  if (best === 'other' && /^(pptx?|odp|key)$/.test(ext)) return 'slides';
  if (best === 'other' && /^(xlsx?|xlsm|ods|csv|tsv)$/.test(ext)) return 'spreadsheet';
  return best;
}

const known = new Capped<Facts>(8 * 1024 * 1024, f => 400 + f.parties.join('').length * 2);
/** A file's words as one fingerprint: the same bill twice is the same text. */
function textKey(d: Doc): string {
  let h = 0x811c9dc5; const text = d.units.map(u => u.text).join('\n');
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return `text:${h >>> 0}:${text.length}`;
}
/** A file's facts, worked out once while it is unchanged. */
export function factsOf(d: Doc): Facts {
  /* (a file of the index comes with its facts, worked out when it was read: its words are not here) */
  if (d.facts) return d.facts;
  const key = `${d.path}\u0000${d.modified ?? ''}\u0000${d.units.length}`;
  const had = d.path ? known.get(key) : undefined;
  if (had) return had;
  const f: Facts = { kind: kindOf(d), dates: d.units.slice(0, 3).flatMap(u => datesIn(u.text.slice(0, 6000))).slice(0, 20), ...totalOf(d), parties: partiesOf(d), ids: idsOf(d) };
  f.due = dueOf(d, f.dates);
  f.refs = refsOf(d, f.ids);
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
const LEGAL_END = new RegExp(`(?:\\s+(?:${LEGAL.map(esc).join('|')})\\.?)+\\s*$`, 'i');
export const sameName = (s: string) => s.replace(LEGAL_END, '').replace(new RegExp(SUFFIX.source, 'gi'), '').replace(/^\s*the\s+/i, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The names that appear in more than one file, each with its files: what links documents together. */
export function linked(docs: Doc[]): Map<string, { name: string; files: Doc[] }> {
  const out = new Map<string, { name: string; files: Doc[] }>();
  for (const d of docs) {
    const f = factsOf(d);
    for (const p of [...f.parties, ...f.ids, ...(f.refs ?? [])]) {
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

export interface Ask { kind?: Kind; party?: string; /** the whole name was said ("Acme Logistics"), not only its first word ("Acme") */ partyWhole?: boolean; over?: number; under?: number; span?: Span | null; sum: boolean; /** asks what is still owed, not what was billed */ owed?: boolean; /** "expenses", "payments": the files with a total, of any kind */ money?: boolean; /** "unpaid", "settled", "cancelled": what a file says of its payment */ status?: Status[]; /** "overdue": due before this time */ dueBefore?: number }

/** Every letter either case: the question's words are read case-blind while a currency code stays in capitals. */
const ci = (w: string) => w.replace(/\p{Ll}/gu, c => `[${c}${c.toUpperCase()}]`);
/* a currency said in a question: a symbol, "US$", "Rs", a code in capitals (or a common one in small letters) */
const Q_CUR = `(?:[A-Z]{1,3}\\$|[${SYMBOLS}]|${['rs', 'tk', 'kr', 'fr'].map(ci).join('|')})\\.?|zł|Kč|Ft|kn|${ci('lei')}|[A-Z]{3}|${'usd cad aud nzd eur gbp inr bdt jpy chf'.split(' ').join('|')}`;
/* a currency said after the figure in words */
const Q_WORD = 'dollars? bucks euros? pounds? sterling rupees? taka yen yuan renminbi francs? pesos? reais real rand kronor krona kroner krone zloty złoty lira liras rubles? roubles? won baht ringgit dirhams? riyals? dinars? shekels? naira cedis?'.split(' ').map(ci).join('|');
const Q_MULT = ['k', 'mn', 'm', 'bn', 'thousand', 'million', 'billion'].map(ci).join('|');
const MULT: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, million: 1e6, bn: 1e9, billion: 1e9 };
/* one amount: "-$500", "($500)", "€1.234,56", "1 234", "1'234.56", "$5k", "1.5m", "2 million", "500 rupees", "500 INR" */
const Q_AMOUNT = `(\\(\\s*)?([-−]\\s?)?(?:(${Q_CUR})\\s?)?([-−])?(\\d{1,3}(?:[ \\u00a0'’]\\d{3})+(?:[.,]\\d+)?|\\d[\\d,.'’]*\\d|\\d)(\\s*\\))?(-(?!\\d))?(?:\\s?(${Q_MULT})(?![\\p{L}\\p{N}]))?(?:\\s*(${Q_CUR}|${Q_WORD})(?![\\p{L}\\p{N}]))?`;
const ONE = new RegExp(`^${Q_AMOUNT}`, 'u');
const Q_OVER = `(?<![\\p{L}])(?:${['over', 'above', 'more than', 'greater than', 'bigger than', 'higher than', 'larger than', 'in excess of', 'exceeding', 'at least', 'no less than', 'not less than'].map(ci).join('|')}|>=?)`;
const Q_UNDER = `(?<![\\p{L}])(?:${['under', 'below', 'less than', 'lower than', 'smaller than', 'cheaper than', 'at most', 'no more than', 'not more than', 'up to'].map(ci).join('|')}|<=?)`;
const AMOUNT_NC = Q_AMOUNT.replace(/(?<!\\)\((?!\?)/g, '(?:');
const RANGE_RE = new RegExp(`(?<![\\p{L}])${ci('between')}\\s+(${AMOUNT_NC})\\s+(?:${ci('and')}|&)\\s+(${AMOUNT_NC})`, 'gu');
const OVER_RE = new RegExp(`(${Q_OVER})\\s*(${AMOUNT_NC})`, 'gu'), UNDER_RE = new RegExp(`(${Q_UNDER})\\s*(${AMOUNT_NC})`, 'gu');
/** One amount as said: its value (with its sign, its "k" or "million"), and whether it names its currency. */
function amountOf(said: string): { value: number; named: boolean } | null {
  const m = ONE.exec(said.trim());
  if (!m) return null;
  const [, open, sign1, cur1, sign2, fig, close, sign3, mult, cur2] = m;
  let value = money(fig) * (mult ? MULT[mult.toLowerCase()] : 1);
  if (Number.isNaN(value)) return null;
  if (sign1 || sign2 || sign3 || (open && close)) value = -Math.abs(value);
  return { value, named: !!(cur1 || cur2) };
}
/** The amounts a question bounds the files by ("over $500", "under 2 million", "between $500 and $1,000"), and where
 *  they are said (so the words of an amount are not taken for words about the files). */
export function amountsIn(text: string): { over?: number; under?: number; spans: [number, number][] } {
  const out: { over?: number; under?: number; spans: [number, number][] } = { spans: [] };
  for (const m of text.matchAll(RANGE_RE)) {
    const a = amountOf(m[1]), b = amountOf(m[2]);
    /* ("between 2025 and 2026" is a time, not two amounts) */
    if (!a || !b || (!a.named && !b.named && /^(?:19|20)\d{2}$/.test(m[1].trim()) && /^(?:19|20)\d{2}$/.test(m[2].trim()))) continue;
    out.over = Math.min(a.value, b.value) - 0.005; out.under = Math.max(a.value, b.value) + 0.005;
    out.spans.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
  }
  for (const [re, key] of [[OVER_RE, 'over'], [UNDER_RE, 'under']] as const) {
    if (out[key] !== undefined) continue;
    for (const m of text.matchAll(re)) {
      if (out.spans.some(([a, b]) => (m.index ?? 0) >= a && (m.index ?? 0) < b)) continue;
      const a = amountOf(m[2]);
      if (!a) continue;
      /* "at least" and "at most" take the amount itself in */
      const inclusive = /least|no less|not less|most|no more|not more|up to|=/i.test(m[1]);
      out[key] = a.value + (inclusive ? (key === 'over' ? -0.005 : 0.005) : 0);
      out.spans.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
      break;
    }
  }
  return out;
}

/* "expenses", "payments": what a person paid out, of any kind of file that has a total */
const MONEY_WORDS = /\b(expenses?|payments?|costs|purchases?(?!\s+orders?)|spending|outgoings)\b/i;
/* a sum: "how much", "total", "altogether", "what did Acme charge us", "add up", "calculate", "come to" */
const SUM_WORDS = /\b(how much|total|totals|sum|spent|spend|paid|pay|owe|owed|add(?:ed)? up|add together|altogether|overall|combined|aggregate|come to|comes to|came to|run to|runs to|ran to|tally|tot up|work out|calculate|compute|figure out|reckon|charged|billed|bill (?:us|me))\b|^\s*(?:please\s+)?add\b|\b(?:what|how much)\b.{0,40}\b(?:charge|charges|cost|costs|fees?|prices?|value|worth|due|owing|outstanding|payable|receivable)\b/i;
/* what a file says of its payment, asked as a list ("unpaid invoices from Acme"): the file has to say so */
const STATUS_WORDS: [RegExp, Status[]][] = [[/\b(unpaid|outstanding|overdue|pending)\b/i, ['unpaid', 'partly']], [/\b(settled|closed)\b/i, ['paid']], [/\b(cancell?ed|voided|void)\b/i, ['cancelled']], [/\brefunded\b/i, ['refunded']]];
const STATUS_SAID = new Set('unpaid outstanding overdue pending settled closed cancelled canceled voided void refunded'.split(' '));
/* words that say what is owed, in a question about what is owed */
const OWED_SAID = new Set('owing outstanding balance balances payable receivable debt debts due unpaid'.split(' '));
/* verbs that only say when, with a time said: "contracts signed in March", "invoices dated 4 March 2026" */
const WHEN_VERBS = new Set('dated issued signed sent received created written filed submitted made prepared drafted executed invoiced quoted posted mailed'.split(' '));

/** The name the files hold that a question says: the whole name first ("Acme Supplies" over "Acme Logistics" when both
 *  share "Acme"), then the longest whose first word is said. */
function partyIn(text: string, docs: Doc[]): { party?: string; whole: boolean } {
  const parties = new Map<string, string>();
  for (const d of docs) for (const p of factsOf(d).parties) { const k = sameName(p); if (k.length >= 3) parties.set(k, p); }
  const plainQ = ` ${sameName(text)} `;
  let best: { p: string; whole: boolean; n: number } | undefined;
  for (const [k, p] of parties) {
    const whole = plainQ.includes(` ${k} `), first = k.split(' ')[0];
    if (!whole && !(first.length >= 4 && plainQ.includes(` ${first} `))) continue;
    if (!best || (whole && !best.whole) || (whole === best.whole && k.length > best.n)) best = { p, whole, n: k.length };
  }
  return { party: best?.p, whole: !!best?.whole };
}

/** "all invoices from Acme over $500", "how much did we pay Acme in March", "unpaid invoices from Acme": what to
 *  filter by, or null when the question is not about kinds, names or amounts. (What ends or comes due is planOf's.) */
export function askOf(text: string, docs: Doc[], now = new Date(), /** words that say what to do, not which files */ doing: (w: string) => boolean = () => false): Ask | null {
  const s = text.toLowerCase();
  const kind = KIND_WORDS.find(([, r]) => r.test(s))?.[0];
  const { party, whole } = partyIn(text, docs);
  const span = whenSaid(text, now), amt = amountsIn(text);
  const sum = SUM_WORDS.test(text);
  /* "everything about Sam Lee", "files mentioning Project Falcon": every file that names them */
  const about = /\b(everything|anything|all|files?|documents?|papers?)\b.{0,30}\b(about|on|for|from|with|mentioning|related to|naming)\b|\bwhat do (?:i|we) have (?:on|about|for)\b/i.test(text);
  const owed = /\b(owe|owed|owing|outstanding|unpaid|balance|still due|left to pay|due)\b/i.test(text);
  const money = !kind && MONEY_WORDS.test(text);
  /* (a status narrows a list; in a sum, "unpaid" and "outstanding" ask what is owed) */
  const status = sum ? undefined : STATUS_WORDS.filter(([r]) => r.test(text)).flatMap(([, st]) => st);
  if (!kind && !party && !money) return null;
  /* words that say more than a kind, a name, a time or an amount ("INV-204", "deposit", a name no file has): what is
     asked is in a file's words, and a list or a sum of every file that fits the rest would be a wrong answer */
  const said = (w: string) => doing(w) || (!!status?.length && STATUS_SAID.has(w)) || (sum && owed && OWED_SAID.has(w));
  if (restOf(text, party, span).some(w => !said(w))) return null;
  if (!kind && !money && !sum && amt.over === undefined && amt.under === undefined && !(about && party) && !status?.length) return null;
  /* a kind alone ("the contracts") is a list; with other words of its own ("the server migration report") it is a
     search, done by words, unless a name, an amount or a sum says it is a list */
  if (kind && !party && amt.over === undefined && amt.under === undefined && !sum) {
    let r = s;
    for (const [a, b] of [...amt.spans].reverse()) r = r.slice(0, a) + ' ' + r.slice(b);
    if (span) r = r.replace(span.said, ' ');
    const rest = r.replace(new RegExp(KIND_WORDS.find(([k]) => k === kind)![1].source, 'g'), ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/)
      .filter(w => w.length > 2 && !ASKING.has(w) && !STATUS_SAID.has(w) && !(span && WHEN_VERBS.has(w)) && !/^\d+$/.test(w) && !/^(january|february|march|april|may|june|july|august|september|october|november|december)$/.test(w));
    if (rest.length) return null;
  }
  return { kind, party, partyWhole: party ? whole : undefined, over: amt.over, under: amt.under, span, sum, owed: sum && owed, money: money || undefined, status: status?.length ? status : undefined, dueBefore: !sum && /\boverdue\b/i.test(text) ? now.getTime() : undefined };
}

/** The words that ask, rather than say which files: add a word here when it says nothing about what is in a file. */
const ASKING = new Set(('show find list all the my our me any every everything anything about mentioning naming related papers open get give which what whats is are was were there have has had with from for by to at on and or of in we us i you he they it its this that these those ' +
  'how much many did do does total totals sum add added up spent spend spending paid pay pays payment payments owe owed cost costs amount amounts expense expenses purchase purchases money altogether overall together come comes ' +
  'over above more than greater least exceeding under below less most between since during last past next previous year years month months week weeks day days today yesterday please can could tell know file files document documents pdf pdfs ' +
  'charge charged charges bill billed company companies value worth so far each number count look see say ' +
  'one ones combined aggregate tally tot work out calculate compute figure reckon run runs ran came fee fees price prices billing outgoings').split(' '));
/** The words of a question about kinds, names and amounts that say something else. */
export function restOf(text: string, party: string | undefined, span: Span | null): string[] {
  let s = text;
  /* (the amounts it bounds the files by, with their currency: "over 500 rupees", "between $500 and $1,000") */
  for (const [a, b] of [...amountsIn(text).spans].reverse()) s = s.slice(0, a) + ' ' + s.slice(b);
  s = s.toLowerCase();
  if (span) s = s.replace(span.said, ' ');
  for (const [, r] of KIND_WORDS) s = s.replace(new RegExp(r.source, 'g'), ' ');
  const name = new Set(party ? `${sameName(party)} ${party.toLowerCase()}`.split(/[^\p{L}\p{N}]+/u) : []);
  return s.replace(/[$€£৳₹<>]?=?\s*\b\d[\d,.]*k?\b(?!-)/g, ' ').replace(/['’]s\b/g, '').split(/[^\p{L}\p{N}-]+/u).filter(w => w.length > 1 && !ASKING.has(w) && !name.has(w) && !(span && WHEN_VERBS.has(w)) && !/^(ltd|limited|inc|corp|llc|llp|gmbh|plc|co|group|pvt|usd|cad|eur|gbp|bdt|dollars?|euros?|taka)$/.test(w));
}

/** The files that fit, with their facts. */
export function filterBy(a: Ask, docs: Doc[]): { d: Doc; f: Facts }[] {
  const out: { d: Doc; f: Facts }[] = [];
  for (const d of docs) {
    const f = factsOf(d);
    /* (slides and spreadsheets are also what their file type says: a deck about a report is still slides) */
    if (a.kind && f.kind !== a.kind && !(a.kind === 'slides' && /\.(pptx?|odp|key)$/i.test(d.name)) && !(a.kind === 'spreadsheet' && /\.(xlsx?|xlsm|ods|csv|tsv)$/i.test(d.name))) continue;
    /* a sum with no kind named is of the files that have a total (invoices, receipts), not every file that names them */
    if ((a.sum || a.money) && !a.kind && !f.total && !f.owed) continue;
    if (a.party) {
      /* the whole name said is that company (or one whose name goes on from it); only its first word said is any of them */
      const want = sameName(a.party), first = want.split(' ')[0];
      const fits = (p: string) => { const k = sameName(p); return k === want || k.startsWith(`${want} `) || (!a.partyWhole && (k.startsWith(`${first} `) || k === first)); };
      if (!f.parties.some(fits)) continue;
    }
    if (a.status && !a.status.includes(f.status ?? 'unknown')) continue;
    if (a.dueBefore !== undefined && !(f.due !== undefined && f.due < a.dueBefore)) continue;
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
    /* the same invoice is the same text, or the same number from the same issuer for the same amount on the same day:
       two companies' INV-100 for CAD 500 are two invoices (a file of the index brings its text's fingerprint) */
    const who = f0.parties[0] ? sameName(f0.parties[0]) : '';
    const keys = [d.ask?.tk ?? textKey(d), ...(who ? f.ids.map(id => `id:${who}:${id}:${f.total!.currency}:${f.total!.value}:${f0.dates[0] ?? ''}`) : [])];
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
/* what ends or comes due: "due", "expires", "ends", "ending", "terminated", "renewal", "matures" */
const DUE_SAID = /\b(due|expir\w*|end(?:s|ed|ing)?(?!\s+of\b)|terminat\w*|renew\w*|matur\w*)\b/;
const DUE_WORD = /^(due|expir\w*|end(?:s|ed|ing)?|terminat\w*|renew\w*|matur\w*|up)$/;
export interface Plan { op: Op; /** what is added up: what was paid (receipts, paid and partly paid invoices) or what was billed */ basis: 'paid' | 'billed'; /** most or least, for a ranking */ least?: boolean; kind?: Kind; party?: string; /** the whole name was said, not only its first word */ partyWhole?: boolean; span: Span | null; steps: string[] }
/** A question about the files' facts that takes more than one step, worked out as steps (filter, group, add up, rank),
 *  or null. "Which company did we pay the most this year?", "how many invoices from Acme?", "the average invoice",
 *  "the biggest receipt", "which invoices are unpaid?", "what is due this month?". */
export function planOf(text: string, docs: Doc[], now = new Date()): Plan | null {
  const s = text.toLowerCase();
  const op: Op | null = /\b(which|what|who)\b.{0,30}\b(company|companies|vendor|vendors|supplier|suppliers|client|clients|customer|customers|payee|who)\b.{0,40}\b(most|least|highest|lowest|biggest|smallest|top)\b|\btop \d*\s*(?:vendors|suppliers|companies|clients|customers)\b|\b(?:who|which (?:company|vendor|supplier|client)) (?:did we|do we|have we) (?:pay|paid|spend|spent) (?:the )?most\b/.test(s) ? 'rank'
    : /\bhow many\b|\bcount(?:\s+up)?\b|\bnumber of\b/.test(s) && KIND_WORDS.some(([, r]) => r.test(s)) ? 'count'
    : /\b(average|mean|typical)\b/.test(s) ? 'avg'
    : /\b(biggest|largest|highest|most expensive)\b/.test(s) && KIND_WORDS.some(([, r]) => r.test(s)) ? 'max'
    : /\b(smallest|lowest|cheapest)\b/.test(s) && KIND_WORDS.some(([, r]) => r.test(s)) ? 'min'
    /* (a list of files, so the question names a kind of them: "which invoices are unpaid", not "what premium is due") */
    : /\b(unpaid|outstanding|overdue|not (?:yet )?paid|still (?:owe|due))\b/.test(s) && /\b(which|what|list|show|any)\b/.test(s) && !/\bhow much\b/.test(s) && KIND_WORDS.some(([, r]) => r.test(s)) ? 'unpaid'
    /* "which contracts end this year", "contracts that end this year", "contracts up for renewal next month" */
    : DUE_SAID.test(s) && !/\bhow much\b/.test(s) && KIND_WORDS.some(([, r]) => r.test(s)) && !!whenSaid(text, now) ? 'due'
    : null;
  if (!op) return null;
  const kind = KIND_WORDS.find(([, r]) => r.test(s))?.[0];
  const span = whenSaid(text, now);
  const { party, whole } = op !== 'rank' ? partyIn(text, docs) : { party: undefined, whole: false };
  /* (without "which", "list" or "show", only when nothing else is asked: "the invoice that ends the INV-204 dispute" is not a list) */
  if (op === 'due' && !/\b(which|list|show|any)\b/.test(s) && restOf(text, party, span).some(w => !DUE_WORD.test(w))) return null;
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
  return { op, basis, least, kind, party, partyWhole: party ? whole : undefined, span, steps };
}

export interface Ranked { label: string; value: number; currency: string; files: { d: Doc; a?: Amount }[] }
/** A plan carried out on the files: the rows to show (a group or a file each, with its number), worked out in code. */
export function runPlan(p: Plan, docs: Doc[]): Ranked[] & { unknown?: Doc[] } {
  const rows = filterBy({ kind: p.kind, party: p.party, partyWhole: p.partyWhole, span: p.op === 'due' ? null : p.span, sum: p.op !== 'count' && p.op !== 'due' }, docs);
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
