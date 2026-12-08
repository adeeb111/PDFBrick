/* Your files' sorter: each indexed file put in a category (invoices, contracts, papers, statements…) by its type, its
   name and the words on its first pages, with the facts a person looks for (who it is from, the amount, the date, a
   date it is due or ends). Rules only, on this PC: no AI, nothing sent anywhere. A file moved to another category by
   hand stays there, and its words count toward that category for files like it (learned). */
import { localOrder, type Order } from '../database/model';

export type Cat = 'invoice' | 'receipt' | 'statement' | 'contract' | 'paper' | 'resume' | 'form' | 'letter' | 'manual' | 'report' | 'book' | 'slides' | 'sheet' | 'picture' | 'web' | 'code' | 'notes' | 'other';
/** A category of the person's own ("u_" and its name's letters) or one of PDFBrick's. */
export type CatId = Cat | `u_${string}`;
export const CAT_IDS: Cat[] = ['invoice', 'receipt', 'statement', 'contract', 'paper', 'report', 'manual', 'book', 'letter', 'form', 'resume', 'slides', 'sheet', 'picture', 'web', 'code', 'notes', 'other'];

export interface Facts {
  /** who it is from (a company or person), when it can be read */ party?: string;
  /** the total, in the document's own numbers */ amount?: number; currency?: string;
  /** its date (YYYY-MM-DD) */ date?: string;
  /** a date it is due, ends or expires (YYYY-MM-DD) */ due?: string;
}
export interface Sorted { cat: CatId; facts: Facts; /** sorted by hand (not by the rules) */ manual?: boolean }
export interface Learned { moved: Record<string, CatId>; words: Record<string, Record<string, number>> }
export const emptyLearned = (): Learned => ({ moved: {}, words: {} });

/* phrases that point to a category: [words, weight]; strong ones 3, weak ones 1 (English, French, Spanish, German) */
const RULES: Partial<Record<Cat, [RegExp, number][]>> = {
  invoice: [[/\b(invoice|facture|factura|rechnung)\b/, 3], [/\b(bill to|invoice (no|number|#|date)|amount due|balance due|tax invoice)\b/, 3], [/\b(subtotal|qty|quantity|unit price|hst|gst|vat)\b/, 1], [/\bdue date\b/, 1]],
  receipt: [[/\b(receipt|reçu|recibo|quittung|kassenbon)\b/, 3], [/\b(thank you for (your )?(purchase|shopping|order)|change due|cashier|order (no|number|#))\b/, 2], [/\b(paid|approved|auth(orization)? code|visa|mastercard|debit)\b/, 1]],
  statement: [[/\b(statement|relevé|extracto|kontoauszug)\b/, 2], [/\b(opening|closing|previous|new) balance\b/, 3], [/\b(statement period|account summary|minimum payment|account number)\b/, 2], [/\b(deposits?|withdrawals?|transactions?)\b/, 1]],
  contract: [[/\b(agreement|contract|contrat|contrato|vertrag|lease|bail)\b/, 3], [/\b(the parties|hereinafter|whereas|governing law|terms and conditions|effective date|termination)\b/, 2], [/\b(landlord|tenant|licensee|licensor|signature|witness)\b/, 1]],
  paper: [[/\babstract\b/, 2], [/\b(doi:|doi\.org|arxiv|proceedings|journal of|et al\.)/, 3], [/\b(introduction|references|keywords|methodology|conclusion)\b/, 1]],
  report: [[/\b(report|rapport|informe|bericht)\b/, 2], [/\b(executive summary|recommendations|key findings)\b/, 3], [/\b(appendix|table of contents)\b/, 1]],
  letter: [[/\b(dear|cher|chère|estimado|sehr geehrte)\b/, 2], [/\b(sincerely|yours (truly|faithfully)|kind regards|best regards|cordialement|atentamente)\b/, 3]],
  form: [[/\b(application form|please (complete|fill)|fill in|formulaire|formulario|antrag)\b/, 3], [/\b(applicant|date of birth|signature of|for office use)\b/, 2], [/\bform\b/, 1]],
  resume: [[/\b(curriculum vitae|résumé|resume|lebenslauf)\b/, 3], [/\b(work experience|professional experience|education|skills|employment history)\b/, 2]],
  book: [[/\bisbn\b/, 3], [/\b(chapter (1|one|i)\b|table of contents|preface|foreword|all rights reserved)/, 2], [/\bchapter \d+\b/, 1]],
  manual: [[/\b(user (guide|manual)|owner'?s manual|installation guide|mode d'emploi|manual de usuario|bedienungsanleitung)\b/, 3], [/\b(troubleshooting|specifications|safety instructions|warranty)\b/, 2]],
};
const BY_TYPE: [RegExp, Cat][] = [[/\.(pptx)$/i, 'slides'], [/\.(xlsx|xlsm|csv|tsv)$/i, 'sheet'], [/\.(png|jpe?g|webp)$/i, 'picture'], [/\.epub$/i, 'book'],
  [/\.(html?|xhtml|css|scss)$/i, 'web'], [/\.(js|mjs|cjs|ts|tsx|jsx|py|ipynb|java|kt|c|h|cpp|hpp|cs|go|rs|rb|php|swift|sh|ps1|bat|sql|ya?ml|toml|json|xml|ini|cfg|conf|r|lua|dart|vue)$/i, 'code']];
/* plain text: sorted by its words like a document, else Notes and text */
const TEXT = /\.(txt|md|log)$/i;
const STOP = new Set('the and for with from that this your you are was were have has not but all any can our out per its into than then they them their there here what when which will would should could also more such only other over under about after before page total date amount number'.split(' '));

/** Words a file is known by (its name's words and the first page's), for learning from a file moved by hand. */
export function wordsOf(name: string, text: string): string[] {
  const counts = new Map<string, number>();
  for (const w of `${name.replace(/\.[^.]+$/, '')} ${text.slice(0, 4000)}`.toLowerCase().match(/\p{L}{4,20}/gu) ?? []) if (!STOP.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([w]) => w);
}

/** A file's category and facts. `text`: the words of its first pages (as the index keeps them). */
export function classify(f: { path: string; name: string; text: string; /** how many pages it has, when known */ pages?: number }, learned?: Learned): Sorted {
  const facts = factsOf(f.text);
  const manual = learned?.moved[f.path];
  if (manual) return { cat: manual, facts, manual: true };
  for (const [re, cat] of BY_TYPE) if (re.test(f.name)) {
    /* a picture named as a receipt or invoice (a phone photo of one) is one */
    if (cat === 'picture' && /receipt|invoice|reçu|facture/i.test(f.name)) return { cat: /invoice|facture/i.test(f.name) ? 'invoice' : 'receipt', facts };
    return { cat, facts };
  }
  const hay = `${f.name.replace(/[_-]+/g, ' ')} ${f.text.slice(0, 6000)}`.toLowerCase();
  const score = new Map<CatId, number>();
  for (const [cat, rules] of Object.entries(RULES) as [Cat, [RegExp, number][]][]) for (const [re, w] of rules) if (re.test(hay)) score.set(cat, (score.get(cat) ?? 0) + w);
  /* a long document with chapters is a book */
  if ((f.pages ?? 0) >= 60 && score.has('book')) score.set('book', score.get('book')! + 2);
  /* what the person taught by moving files: each learned word on this file counts */
  if (learned) {
    const mine = new Set(wordsOf(f.name, f.text));
    for (const [cat, words] of Object.entries(learned.words) as [CatId, Record<string, number>][]) {
      let s = 0; for (const [w, n] of Object.entries(words)) if (n >= 2 && mine.has(w)) s += 1;
      if (s) score.set(cat, (score.get(cat) ?? 0) + Math.min(s, 6));
    }
  }
  const best = [...score].sort((a, b) => b[1] - a[1])[0];
  return { cat: best && best[1] >= 3 ? best[0] : TEXT.test(f.name) ? 'notes' : 'other', facts };
}

/** Forgets a category of the person's own: its files go back to being sorted by the rules. */
export function forgetCat(l: Learned, id: CatId): Learned {
  const words = { ...l.words }; delete words[id];
  return { moved: Object.fromEntries(Object.entries(l.moved).filter(([, c]) => c !== id)), words };
}
/** Remembers a file moved by hand, and learns its words for the new category. */
export function learn(l: Learned, f: { path: string; name: string; text: string }, to: CatId): Learned {
  const words: Record<string, Record<string, number>> = { ...l.words, [to]: { ...(l.words[to] ?? {}) } };
  for (const w of wordsOf(f.name, f.text)) words[to][w] = (words[to][w] ?? 0) + 1;
  /* at most 400 words a category, the most seen kept */
  const keep = Object.entries(words[to]).sort((a, b) => b[1] - a[1]).slice(0, 400);
  words[to] = Object.fromEntries(keep);
  return { moved: { ...l.moved, [f.path]: to }, words };
}

/* ---------------------------------------------------------------- facts */
const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12, janv: 1, févr: 2, fevr: 2, mars: 3, avr: 4, mai: 5, juin: 6, juil: 7, août: 8, aout: 8, déc: 12, ene: 1, abr: 4, ago: 8, dic: 12 };
const iso = (y: number, m: number, d: number) => (y > 1900 && y < 2200 && m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate() ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : undefined);
/** The first date in some text, as YYYY-MM-DD (2026-11-30, 30/11/2026, Nov 30, 2026, 30 November 2026). Day and month
 *  written as numbers are read in this PC's order unless only the other one makes a date. */
export function readDate(s: string, order: Order = localOrder()): string | undefined {
  const a = /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(s);
  const b = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/.exec(s);
  const c = /\b([A-Za-zéû]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/.exec(s);
  const d = /\b(\d{1,2})(?:er|st|nd|rd|th)?\s+([A-Za-zéû]{3,9})\.?,?\s+(\d{4})\b/.exec(s);
  const found: { at: number; v?: string }[] = [];
  if (a) found.push({ at: a.index, v: iso(+a[1], +a[2], +a[3]) });
  if (b) { const x = +b[1], y = +b[2]; found.push({ at: b.index, v: x > 12 ? iso(+b[3], y, x) : y > 12 || order === 'mdy' ? iso(+b[3], x, y) : iso(+b[3], y, x) }); }
  if (c) { const m = MONTHS[c[1].toLowerCase().slice(0, 4)] ?? MONTHS[c[1].toLowerCase().slice(0, 3)]; if (m) found.push({ at: c.index, v: iso(+c[3], m, +c[2]) }); }
  if (d) { const m = MONTHS[d[2].toLowerCase().slice(0, 4)] ?? MONTHS[d[2].toLowerCase().slice(0, 3)]; if (m) found.push({ at: d.index, v: iso(+d[3], m, +d[1]) }); }
  return found.filter(x => x.v).sort((x, y) => x.at - y.at)[0]?.v;
}
/** A written amount as a number: 1,234.56, 1.234,56, 1 234,56, 99. */
export function readAmount(s: string): number | undefined {
  const t = s.replace(/[\s  ]/g, '');
  let n: number;
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(t) || /^\d+(\.\d{1,2})?$/.test(t)) n = Number(t.replace(/,/g, ''));
  else if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t) || /^\d+,\d{1,2}$/.test(t)) n = Number(t.replace(/\./g, '').replace(',', '.'));
  else return undefined;
  return Number.isFinite(n) ? n : undefined;
}
const CUR = /(US\$|CA\$|C\$|A\$|\$|€|£|¥|₹|৳|CAD|USD|EUR|GBP|BDT|INR)/;
const NUM = '(\\d{1,3}(?:[,.\\s\\u00a0]\\d{3})*(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)';
/** The facts a person looks for in a document: the total (after a "total" or "amount due" when there is one, else the
 *  largest amount with a currency), its date, a due or end date, and who it is from. */
export function factsOf(text: string): Facts {
  const s = text.slice(0, 20_000), out: Facts = {};
  const totalRe = new RegExp(`\\b(grand total|total due|amount due|balance due|total(?: amount)?|montant total|total à payer|importe total|gesamtbetrag)\\b(?!\\W*(?:(?:no\\.?|number|nombre|número) (?:of|de) )?(?:pages?|items?|hours?|qty|quantity|units?|articles?|heures?|páginas?|artículos?|horas?)\\b)[^\\d$€£¥₹৳]{0,24}${CUR.source}?\\s?${NUM}`, 'gi');
  let last: RegExpExecArray | null = null;
  for (let m = totalRe.exec(s); m; m = totalRe.exec(s)) last = m;
  if (last) { const v = readAmount(last[3]); if (v !== undefined) { out.amount = v; if (last[2]) out.currency = last[2]; } }
  if (out.amount === undefined) {
    const any = new RegExp(`${CUR.source}\\s?${NUM}`, 'g');
    for (let m = any.exec(s); m; m = any.exec(s)) { const v = readAmount(m[2]); if (v !== undefined && v > (out.amount ?? -1) && v < 1e9) { out.amount = v; out.currency = m[1]; } }
  }
  const date = readDate(s); if (date) out.date = date;
  const dueRe = /\b(due date|payment due|due by|expir(?:es|y date|ation date)|valid until|valid through|end date|renewal date|term ends|échéance|date d'expiration|vence|vencimiento|gültig bis)\b[:\s]*(.{0,40})/i;
  const due = dueRe.exec(s); if (due) { const v = readDate(due[2]); if (v) out.due = v; }
  const from = /\b(?:from|sold by|bill(?:ed)? from|issued by|vendor|supplier|de la part de|emisor)[:\s]+([A-Z][\w&.'-]*(?:\s+[A-Z][\w&.'-]*){0,3})/.exec(s);
  const head = /^\s*([A-Z][\w&.'-]{1,30}(?:\s+(?:[A-Z][\w&.'-]{1,30}|&|of|and)){0,3})/.exec(s);
  const DOCWORD = /\s+(invoice|receipt|statement|tax|bill|page|date|total|facture|reçu|factura|recibo|rechnung|order|no|number)\b.*$/i;
  const party = (from?.[1] ?? head?.[1])?.replace(DOCWORD, '').trim();
  /* a title is not a sender ("Residential Lease Agreement", "Annual Report") */
  const TITLE = /\b(agreement|lease|contract|report|statement|abstract|curriculum|vitae|manual|guide|letter|form|application|policy|invoice|receipt|contrat|rapport|contrato|informe)\b/i;
  if (party && !/^(invoice|receipt|statement|page|date|total|tax|bill|facture|reçu)\b/i.test(party) && !TITLE.test(party) && party.length >= 2) out.party = party.slice(0, 60);
  return out;
}
