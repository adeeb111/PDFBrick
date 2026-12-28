/* Your files' sorter: each indexed file put in a category (invoices, contracts, papers, statements…) by its type, its
   name and the words on its first pages, with the facts a person looks for (who it is from, the amount, the date, a
   date it is due or ends). Rules only, on this PC: no AI, nothing sent anywhere. A file moved to another category by
   hand stays there, and its words count toward that category for files like it (learned). */
import { localOrder, type Order } from '../database/model';
import { AMOUNT, amountOf, readAmount } from './money';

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
export interface Sorted { cat: CatId; facts: Facts; /** sorted by hand (not by the rules) */ manual?: boolean; /** its sender set by hand */ fromFixed?: boolean }
export interface Learned {
  moved: Record<string, CatId>; words: Record<string, Record<string, number>>;
  /** senders set by hand: a file's path and who it is from ('' for no one) */ from?: Record<string, string>;
  /** names the person gave as senders, the latest first: a file that names one is from it */ senders?: string[];
  /** what the rules read (in lowercase, without numbers) and the sender it really was */ misread?: Record<string, string>;
}
export const emptyLearned = (): Learned => ({ moved: {}, words: {} });

/* phrases that point to a category: [words, weight]; strong ones 3, weak ones 1 (English, French, Spanish, German,
   and the main words in Italian, Portuguese and Dutch) */
const RULES: Partial<Record<Cat, [RegExp, number][]>> = {
  invoice: [[/\b(invoice|facture|factura|rechnung|fattura|fatture|fatura|faturas|factuur|facturen)\b/, 3], [/\b(bill to|invoice (no|number|#|date)|amount due|balance due|tax invoice)\b/, 3], [/\b(subtotal|qty|quantity|unit price|hst|gst|vat)\b/, 1], [/\bdue date\b/, 1]],
  receipt: [[/\b(receipt|reçu|recibo|quittung|kassenbon|ricevuta|ricevute|scontrino|kwitantie|bonnetje)\b/, 3], [/\b(thank you for (your )?(purchase|shopping|order)|change due|cashier|order (no|number|#))\b/, 2], [/\b(paid|approved|auth(orization)? code|visa|mastercard|debit)\b/, 1]],
  statement: [[/\b(statement|relevé|extracto|kontoauszug)\b/, 2], [/\b(opening|closing|previous|new) balance\b/, 3], [/\b(statement period|account summary|minimum payment|account number)\b/, 2], [/\b(deposits?|withdrawals?|transactions?)\b/, 1]],
  contract: [[/\b(agreement|contract|contrat|contrato|vertrag|lease|bail|contratto|contratti|contratos|overeenkomst)\b/, 3], [/\b(the parties|hereinafter|whereas|governing law|terms and conditions|effective date|termination)\b/, 2], [/\b(landlord|tenant|licensee|licensor|signature|witness)\b/, 1]],
  paper: [[/\babstract\b/, 2], [/\b(doi:|doi\.org|arxiv|proceedings|journal of|et al\.)/, 3], [/\b(introduction|references|keywords|methodology|conclusion)\b/, 1]],
  report: [[/\b(report|rapport|informe|bericht)\b/, 2], [/\b(executive summary|recommendations|key findings)\b/, 3], [/\b(appendix|table of contents)\b/, 1]],
  letter: [[/\b(dear|cher|chère|estimado|sehr geehrte)\b/, 2], [/\b(sincerely|yours (truly|faithfully)|kind regards|best regards|cordialement|atentamente)\b/, 3]],
  form: [[/\b(application form|please (complete|fill)|fill in|formulaire|formulario|antrag)\b/, 3], [/\b(applicant|date of birth|signature of|for office use)\b/, 2], [/\bform\b/, 1]],
  resume: [[/\b(curriculum vitae|résumé|resume|lebenslauf)\b/, 3], [/\b(work experience|professional experience|education|skills|employment history)\b/, 2]],
  book: [[/\bisbn\b/, 3], [/\b(chapter (1|one|i)\b|table of contents|preface|foreword|all rights reserved)/, 2], [/\bchapter \d+\b/, 1]],
  manual: [[/\b(user (guide|manual)|owner'?s manual|installation guide|mode d'emploi|manual de usuario|bedienungsanleitung)\b/, 3], [/\b(troubleshooting|specifications|safety instructions|warranty)\b/, 2]],
};
const BY_TYPE: [RegExp, Cat][] = [[/\.(pptx|ppt|pps|ppsx|odp|key)$/i, 'slides'], [/\.(xlsx|xlsm|xls|ods|numbers|csv|tsv)$/i, 'sheet'], [/\.(png|jpe?g|webp|hei[cf]|hif)$/i, 'picture'], [/\.epub$/i, 'book'],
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
  const fixed = learned ? senderFix(facts, f, learned) : false;
  const sorted = sortCat(f, facts, learned);
  return fixed ? { ...sorted, fromFixed: true } : sorted;
}
function sortCat(f: { path: string; name: string; text: string; pages?: number }, facts: Facts, learned?: Learned): Sorted {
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

/* ---------------------------------------------------------------- senders set by hand */
const MOST_SENDERS = 300;
const lower = (x: string) => x.trim().toLowerCase();
/* a wrong read without its numbers and dates, so "Dated 2026-01-02" and "Dated 2026-02-02" are one misreading */
const readKey = (x: string) => lower(x).replace(/[\p{N}./:#-]+/gu, ' ').replace(/\s+/g, ' ').trim();
const escRe = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Where a sender the person gave is named in some text, as a whole name: -1 when it is not. A short name (under 5
 *  letters: "Acme", "ABC") must be written as the person wrote it, so "acme" in a sentence is not Acme. */
export function namedAt(text: string, who: string): number {
  const w = who.trim(); if (w.length < 2) return -1;
  const m = new RegExp(`(?<![\\p{L}\\p{N}])${escRe(w).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, w.length < 5 ? 'u' : 'iu').exec(text);
  return m ? m.index : -1;
}
/** Puts what the person taught about senders into a file's facts; true when it changed who the file is from. The order:
 *  this file's own fix, then a misreading fixed before, then the first sender they gave that the file names near its top,
 *  then what the rules read. */
function senderFix(facts: Facts, f: { path: string; text: string }, l: Learned): boolean {
  const own = l.from?.[f.path];
  if (own !== undefined) { if (own) facts.party = own; else delete facts.party; return true; }
  /* (own names only: a party read as "Constructor" must not find what every object has) */
  const read = facts.party, was = read && readKey(read) && l.misread && Object.hasOwn(l.misread, readKey(read)) ? l.misread[readKey(read)] : undefined;
  if (was !== undefined) { if (was) facts.party = was; else delete facts.party; return true; }
  if (l.senders?.length) {
    if (read && l.senders.some(x => lower(x) === lower(read))) return false;
    const top = f.text.slice(0, 3000);
    let best: { at: number; who: string } | undefined;
    for (const who of l.senders) { const at = namedAt(top, who); if (at >= 0 && (!best || at < best.at || (at === best.at && who.length > best.who.length))) best = { at, who }; }
    if (best && best.who !== read) { facts.party = best.who; return true; }
  }
  return false;
}
/** Remembers who a file is really from (`to`; '' for no one), what the rules read for it (`read`), and the name as a
 *  sender, so other files that name it, or that the rules read the same wrong way, are from it too. */
export function fixSender(l: Learned, f: { path: string; read?: string }, to: string): Learned {
  const who = to.trim().replace(/\s+/g, ' ').slice(0, 60);
  const from = { ...(l.from ?? {}), [f.path]: who };
  const misread = { ...(l.misread ?? {}) };
  if (f.read && readKey(f.read) && lower(f.read) !== lower(who)) misread[readKey(f.read)] = who;
  const senders = who ? [who, ...(l.senders ?? []).filter(x => lower(x) !== lower(who))].slice(0, MOST_SENDERS) : l.senders ?? [];
  const keep = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).slice(-MOST_SENDERS * 4));
  return { ...l, from: keep(from), senders, misread: keep(misread) };
}
/** Forgets a file's sender set by hand: the rules (and the rest it taught) read it again. `back`: to what the rules
 *  read (`read`), from `who` it is now: what taught that name goes too, or the file would be given it again; while other
 *  files still have the name by hand, this one keeps what was read. */
export function forgetSender(l: Learned, path: string, back?: { read?: string; who?: string }): Learned {
  const from = { ...(l.from ?? {}) }; delete from[path];
  if (!back) return { ...l, from };
  const misread = { ...(l.misread ?? {}) }; if (back.read) delete misread[readKey(back.read)];
  const who = lower(back.who ?? ''), others = !!who && Object.values(from).some(x => lower(x) === who);
  if (others) from[path] = back.read ?? '';
  return { ...l, from, misread, senders: others ? l.senders : (l.senders ?? []).filter(x => lower(x) !== who) };
}
/** Moves what was taught about a file to its new path (after a rename). */
export function renameLearned(l: Learned, was: string, now: string): Learned {
  const moved = { ...l.moved }, from = { ...(l.from ?? {}) };
  if (was in moved) { moved[now] = moved[was]; delete moved[was]; }
  if (was in from) { from[now] = from[was]; delete from[was]; }
  return { ...l, moved, from };
}

/** Forgets a category of the person's own: its files go back to being sorted by the rules. */
export function forgetCat(l: Learned, id: CatId): Learned {
  const words = { ...l.words }; delete words[id];
  return { ...l, moved: Object.fromEntries(Object.entries(l.moved).filter(([, c]) => c !== id)), words };
}
/** Remembers a file moved by hand, and learns its words for the new category. */
export function learn(l: Learned, f: { path: string; name: string; text: string }, to: CatId): Learned {
  const words: Record<string, Record<string, number>> = { ...l.words, [to]: { ...(l.words[to] ?? {}) } };
  for (const w of wordsOf(f.name, f.text)) words[to][w] = (words[to][w] ?? 0) + 1;
  /* at most 400 words a category, the most seen kept */
  const keep = Object.entries(words[to]).sort((a, b) => b[1] - a[1]).slice(0, 400);
  words[to] = Object.fromEntries(keep);
  return { ...l, moved: { ...l.moved, [f.path]: to }, words };
}

/* ---------------------------------------------------------------- facts */
/* month names as documents write them (English, French, Spanish, German, Italian, Portuguese, Dutch, Polish, Swedish,
   Danish): the full words and their usual short forms */
const MONTH_WORDS: [number, string][] = [
  [1, 'january jan janv janvier enero ene januar jänner gennaio gen janeiro januari styczeń stycznia sty'],
  [2, 'february feb févr fevr février fevrier febrero februar febbraio fevereiro fev februari luty lutego lut'],
  [3, 'march mar mars marzo märz mär maerz março marco maart maa marzec marca'],
  [4, 'april apr avr avril abril abr aprile kwiecień kwietnia kwi'],
  [5, 'may mai mayo maggio mag maio mei maj maja'],
  [6, 'june jun juin junio juni giugno giu junho czerwiec czerwca cze'],
  [7, 'july jul juil juillet julio juli luglio lug julho lipiec lipca lip'],
  [8, 'august aug août aout agosto ago augustus augusti sierpień sierpnia sie'],
  [9, 'september sep sept septembre septiembre setiembre settembre set sett setembro wrzesień września wrz'],
  [10, 'october oct octobre octubre oktober okt ottobre ott outubro out październik października paź paz'],
  [11, 'november nov novembre noviembre novembro listopad listopada lis'],
  [12, 'december dec déc décembre decembre diciembre dic dezember dez dicembre dezembro grudzień grudnia gru'],
];
const MONTHS = new Map<string, number>(MONTH_WORDS.flatMap(([m, l]) => l.split(' ').map(w => [w, m] as [string, number])));
/* the short forms that are also words in English ("set", "out", "lip"): a month only next to a day */
const SHORT_ONLY = new Set(['sty', 'lut', 'maa', 'kwi', 'mag', 'giu', 'cze', 'lug', 'lip', 'sie', 'set', 'sett', 'wrz', 'ott', 'out', 'paz', 'lis', 'gru', 'gen', 'ene', 'abr', 'ago', 'dic', 'dez', 'fev', 'mär']);
/** A month's number (1-12) from its name or short form in one of the languages above; `alone`: a word that is a month
 *  only next to a day ("set", "out") is not one. */
export const monthOf = (w: string, alone = false) => { const k = w.toLowerCase().replace(/\.$/, ''); return alone && SHORT_ONLY.has(k) ? undefined : MONTHS.get(k); };
const iso = (y: number, m: number, d: number) => (y > 1900 && y < 2200 && m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate() ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : undefined);
/* a two-digit year: this century up to 20 years ahead, else the last */
const fullYear = (y: string) => { const n = Number(y.replace(/^['’]/, '')); if (y.replace(/^['’]/, '').length === 4) return n; const now = new Date().getFullYear() % 100; return n <= now + 20 ? 2000 + n : 1900 + n; };
const MW = '(\\p{L}{3,12})\\.?';
const YEAR = "(\\d{4}|['’]\\d{2}|(?<=,\\s?)\\d{2})(?!\\d)";
const DATE_RES: [RegExp, (m: RegExpExecArray, order: Order) => string | undefined][] = [
  /* 2026-11-30, 2026/11/30, and with a time after it (2026-11-30T10:00) */
  [/(?<!\p{N})(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?!\d)/gu, m => iso(+m[1], +m[3], +m[4])],
  /* 30/11/2026, 11/30/2026, 30.11.26: in this PC's order unless only the other one makes a date */
  [/(?<![\p{N}./-])(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?!\p{N})(?![./-]\d)/gu, (m, order) => { const x = +m[1], y = +m[3], yr = fullYear(m[4]); return x > 12 ? iso(yr, y, x) : y > 12 || order === 'mdy' ? iso(yr, x, y) : iso(yr, y, x); }],
  /* Nov 30, 2026 · March 4. 2026 · March the 4th, 2026 · March 4th of 2026 · Mar-4-2026 · Mar 4, '26 */
  [new RegExp(`(?<!\\p{L})${MW}(?:\\s+the)?[\\s-]+(\\d{1,2})(?:st|nd|rd|th)?\\.?,?(?:\\s+of)?[\\s-]+${YEAR}`, 'gu'), m => { const mo = monthOf(m[1]); return mo ? iso(fullYear(m[3]), mo, +m[2]) : undefined; }],
  /* 30 November 2026 · 15. Januar 2026 · 4th of March 2026 · 4-Mar-2026 · 15 de marzo de 2026 */
  [new RegExp(`(?<!\\p{N})(\\d{1,2})(?:er|st|nd|rd|th|º)?\\.?(?:\\s+(?:of|de)(?:\\s+the)?)?[\\s-]+${MW},?(?:\\s+de)?[\\s-]+${YEAR}`, 'gu'), m => { const mo = monthOf(m[2]); return mo ? iso(fullYear(m[3]), mo, +m[1]) : undefined; }],
  /* 2026 March 4 · 2026-Mar-04 */
  [new RegExp(`(?<!\\p{N})(\\d{4})[\\s-]+${MW}[\\s-]+(\\d{1,2})(?!\\d)`, 'gu'), m => { const mo = monthOf(m[2]); return mo ? iso(+m[1], mo, +m[3]) : undefined; }],
];
/* March 2026: a month with no day is its first day, read only where no whole date is */
const MONTH_YEAR = new RegExp(`(?<!\\p{L})${MW},?\\s+(\\d{4})(?!\\d)`, 'gu');
/** The first date in some text: where it starts, how long it is, and the date (YYYY-MM-DD). */
function firstDate(s: string, order: Order = localOrder()): { at: number; len: number; v: string } | undefined {
  let best: { at: number; len: number; v: string } | undefined;
  for (const [re, read] of DATE_RES) {
    re.lastIndex = 0;
    for (let m = re.exec(s); m; m = re.exec(s)) { const v = read(m, order); if (v) { if (!best || m.index < best.at) best = { at: m.index, len: m[0].length, v }; break; } }
  }
  if (best) return best;
  MONTH_YEAR.lastIndex = 0;
  for (let m = MONTH_YEAR.exec(s); m; m = MONTH_YEAR.exec(s)) { const mo = monthOf(m[1], true), v = mo ? iso(+m[2], mo, 1) : undefined; if (v) return { at: m.index, len: m[0].length, v }; }
  return undefined;
}
/** The first date in some text, as YYYY-MM-DD (2026-11-30, 30/11/2026, Nov 30, 2026, 30 November 2026, March 2026).
 *  Day and month written as numbers are read in this PC's order unless only the other one makes a date. */
export function readDate(s: string, order: Order = localOrder()): string | undefined { return firstDate(s, order)?.v; }
/** The first date in some text, and where it stands. */
export const dateAt = (s: string) => firstDate(s);
export { readAmount };

/* what a total is called: what the document bills (preferred, the most telling first), and what is still owed */
const BILLED: [string, number][] = [['grand total', 3], ['montant total', 3], ['importe total', 3], ['gesamtbetrag', 3], ['total amount', 4], ['invoice total', 5], ['total', 7]];
const OWED: [string, number][] = [['amount due', 0], ['balance due', 1], ['total due', 2], ['total à payer', 2], ['amount payable', 6]];
const TOTAL_RE = new RegExp(`(?<!\\p{L})(${[...BILLED, ...OWED].map(([l]) => l).sort((a, b) => b.length - a.length).join('|')})(?!\\p{L})`, 'giu');
/* "Total pages: 5" counts something: it is not an amount */
const COUNTED = 'pages? items? hours? qty quantity units? articles? heures? páginas? artículos? horas? words? lines? characters? chars files? entries entry records? rows? columns? days? weeks? months? years? minutes? seconds? people persons? participants? questions? points? votes? copies copy pieces? pcs boxes? visits? calls? messages? emails? users? members? employees? students? hits? views? downloads? orders? invoices? documents? slides? sheets? tasks? tickets? sessions? attendees? guests? kms? miles?';
const COUNT_RE = new RegExp(`^\\W*(?:(?:no\\.?|number|nombre|número)\\s+(?:of|de)\\s+)?(?:${COUNTED.split(' ').join('|')})(?!\\p{L})`, 'iu');
const AMOUNT_RE = new RegExp(AMOUNT, 'u');
/** The amount right after a total's label, or undefined (a count, a date, or nothing within reach). */
function amountAfter(rest: string): { value: number; currency?: string } | undefined {
  if (COUNT_RE.test(rest)) return undefined;
  const m = AMOUNT_RE.exec(rest);
  if (!m || m.index > 24 || /\d/.test(rest.slice(0, m.index))) return undefined;
  const g = m.groups ?? {}, a = amountOf(g);
  if (!a) return undefined;
  /* "Total: March 4, 2026" is a date, not an amount of 4 */
  const numAt = m.index + m[0].indexOf(g.num!), d = !g.c1 && !g.c2 ? firstDate(rest.slice(0, numAt + 20)) : undefined;
  if (d && d.at <= numAt && d.at + d.len > numAt) return undefined;
  return a;
}

/* labels after which a due, end or expiry date comes; the bare ones ("Due:", "Valid:") only when the date is right there */
const DUE_LABELS = ['due date', 'date due', 'payment due', 'due by', 'due on', 'pay by', 'payable by', 'payable on', 'payment deadline', 'expires on', 'expires', 'expiry date', 'expiration date', 'date of expiry', 'valid until', 'valid through', 'valid thru', 'valid till', 'end date', 'renewal date', 'renews on', 'term ends', 'term end', 'terminates on', 'termination date', 'maturity date', 'matures on', 'settlement date', 'closing date', 'completion date', 'redemption date', "date d'échéance", 'date d’échéance', 'échéance', "date d'expiration", 'date d’expiration', 'expire le', 'fecha de vencimiento', 'vencimiento', 'vencimento', 'vence', 'gültig bis', 'fällig am', 'zahlbar bis', 'data di scadenza', 'scadenza', 'vervaldatum'];
const DUE_BARE = ['due', 'deadline', 'expiry', 'expiration', 'valid', 'renewal', 'maturity', 'settlement', 'termination', 'amount due', 'balance due', 'total due', 'fällig'];
const DUE_RE = new RegExp(`(?<!\\p{L})(${[...DUE_LABELS, ...DUE_BARE].sort((a, b) => b.length - a.length).join('|')})(?!\\p{L})[:\\s]*`, 'giu');

/* labels before who a document is from */
const FROM_LABELS = ['from', 'sold by', 'billed from', 'bill from', 'issued by', 'vendor', 'supplier', 'seller', 'merchant', 'de la part de', 'emisor', 'proveedor', 'lieferant', 'fornitore', 'fornecedor', 'leverancier'];
const FROM_RE = new RegExp(`(?<!\\p{L})(?:${FROM_LABELS.sort((a, b) => b.length - a.length).join('|')})(?:[ \\t]*:[ \\t]*|[ \\t]+)`, 'giu');
/* a name: a capital first, then up to four more words on the same line */
const NAME_RE = /\p{Lu}[\p{L}\p{N}&.'’-]*(?:[ \t]+[\p{L}\p{N}&.'’-]+){0,4}/uy;
const DOCWORD = /\s+(invoice|receipt|statement|tax|bill|page|date|total|facture|reçu|factura|recibo|rechnung|order|no|number|quote|estimate|ref|reference|account|due|amount)\b.*$/i;
/* a document's own word, or a label, is not who it is from ("Order No. 12", "Client:", "Due date:") */
const NOT_A_NAME = new Set('invoice receipt statement page date total subtotal grand tax bill billed facture reçu factura recibo rechnung order quote quotation estimate claim delivery shipment ticket case booking memo purchase po ref reference no number account policy due payment pay payable valid expiry expiration expires renewal client customer payee landlord tenant employer employee sold ship deadline maturity settlement termination term closing completion redemption balance amount from to vendor supplier seller merchant thank dear'.split(' '));
/* a title is not a sender ("Residential Lease Agreement", "Annual Report"), unless it is a company's name */
const TITLE = /\b(agreement|lease|contract|report|statement|abstract|curriculum|vitae|manual|guide|letter|form|application|policy|invoice|receipt|contrat|rapport|contrato|informe)\b/i;
const COMPANY = /\b(Ltd|Limited|Inc|Incorporated|Corp|Corporation|LLC|LLP|GmbH|AG|plc|PLC|Co|Company|Group|Pvt|Services|Associates|Partners|S\.?A|S\.?L|B\.?V|N\.?V|SARL|SAS|Srl|S\.?p\.?A)\b\.?/;
const LEGAL = /^(Ltd|Limited|Inc|Incorporated|Corp|Corporation|LLC|LLP|GmbH|plc|PLC|Pvt|SARL|SAS|Srl|S\.p\.A|B\.V|N\.V)\.?,?$/;
/* the words of a street, a few words after its number ("45 Queen Street") or right behind it ("12, rue de la Paix") */
const STREET = /^(?:streets?|st|roads?|rd|avenue|ave|av|avda|boulevard|blvd|bd|lane|ln|drive|dr|way|court|crt|ct|crescent|cres|place|pl|square|sq|terrace|parkway|pkwy|highway|hwy|broadway|circle|close|row|quay|quai|rue|chemin|allée|route|calle|avenida|carrera|via|viale|piazza|rua|\p{L}*(?:straße|strasse|straat|weg|platz|laan)|str)[.,]*$/iu;
/** Whether an address starts at this word: a number with a street in the next few words, or one that is seldom a name's own
 *  (three digits, or "7B"). A short one alone is the name's: "Century 21 Realty", "Pier 1 Imports", "Motel 6 Ottawa". */
const houseAt = (words: string[], i: number) => /^\d[\d-]*[A-Za-z]?,?$/.test(words[i]) && /^\p{L}/u.test(words[i + 1] ?? '')
  && (/^(?:\d{1,4}[A-Z]|\d{3}[\d-]*[A-Za-z]?),?$/.test(words[i]) || words.slice(i + 1, i + 5).some((w, k, l) => STREET.test(w) && !l.slice(0, k).some(x => /\d/.test(x))));
/** A name read at a place in the text: its words up to the line's end, without lowercase words at the end ("Acme for the
 *  period" is Acme) or a document word after it ("ACME Supplies Inc. Invoice 0412" is ACME Supplies Inc.). */
function nameAt(s: string, at: number): string | undefined {
  NAME_RE.lastIndex = at;
  const m = NAME_RE.exec(s); if (!m) return undefined;
  const words = m[0].replace(DOCWORD, '').split(/[ \t]+/);
  /* (a PDF's text comes without its line ends, so the address under the name follows it on the same line: the name ends
     after Ltd, Inc and their like, or where a house number starts: "Blue Heron Dental 45 Queen Street", but not
     "Century 21 Realty") */
  const legal = words.findIndex((w, i) => i > 0 && LEGAL.test(w) && !LEGAL.test(words[i + 1] ?? '') && !/^(&|and|et|und|y)$/i.test(words[i + 1] ?? ''));
  if (legal > 0) words.length = legal + 1;
  /* (a name that goes on to its Ltd or Inc has only numbers of its own: "Phase 2 Electrical Ltd") */
  const all = s.slice(at, at + 200).split(/[\r\n]/)[0].split(/[ \t]+/), house = legal > 0 ? -1 : words.findIndex((_w, i) => i > 0 && houseAt(all, i));
  if (house > 0) words.length = house;
  while (words.length > 1 && (/^\p{Ll}/u.test(words.at(-1)!) || /^(&|and|of|und|et|y)$/i.test(words.at(-1)!))) words.pop();
  const name = words.join(' ').replace(/[,;:]+$/, '').trim();
  return name.length >= 2 && !NOT_A_NAME.has(words[0].toLowerCase().replace(/[.:]+$/, '')) && !monthOf(words[0]) ? name : undefined;
}

/** The facts a person looks for in a document: the total (after a "total" or "amount due" when there is one, else the
 *  largest amount with a currency), its date, a due or end date, and who it is from. */
export function factsOf(text: string): Facts {
  const s = text.slice(0, 20_000), out: Facts = {};
  /* the most telling total wins; of two with the same label the last (page totals come before the whole) */
  let billed: { rank: number; a: { value: number; currency?: string } } | undefined, owed: typeof billed;
  const ranks = new Map([...BILLED, ...OWED]), owing = new Set(OWED.map(([l]) => l));
  TOTAL_RE.lastIndex = 0;
  for (let m = TOTAL_RE.exec(s); m; m = TOTAL_RE.exec(s)) {
    const label = m[1].toLowerCase(), rank = ranks.get(label) ?? 7, a = amountAfter(s.slice(m.index + m[0].length, m.index + m[0].length + 60));
    if (!a) continue;
    if (owing.has(label)) { if (!owed || rank <= owed.rank) owed = { rank, a }; }
    else if (a.value && (!billed || rank <= billed.rank)) billed = { rank, a };
  }
  const total = billed?.a ?? owed?.a;
  if (total) { out.amount = total.value; if (total.currency) out.currency = total.currency; }
  else {
    for (const m of s.matchAll(new RegExp(AMOUNT, 'gu'))) {
      const g = m.groups ?? {}; if (!g.c1 && !g.c2) continue;
      const a = amountOf(g); if (a && a.value > (out.amount ?? -1) && a.value < 1e9) { out.amount = a.value; out.currency = a.currency; }
    }
    if (out.currency === undefined) delete out.currency;
  }
  const date = readDate(s); if (date) out.date = date;
  DUE_RE.lastIndex = 0;
  for (let m = DUE_RE.exec(s); m; m = DUE_RE.exec(s)) {
    const bare = DUE_BARE.includes(m[1].toLowerCase()), d = firstDate(s.slice(m.index + m[0].length, m.index + m[0].length + 40));
    if (d && (!bare || d.at === 0)) { out.due = d.v; break; }
  }
  /* who it is from: after a label ("From:", "Vendor:"), else the first line when it is a name */
  let party: string | undefined;
  FROM_RE.lastIndex = 0;
  for (let m = FROM_RE.exec(s); m && !party; m = FROM_RE.exec(s)) party = nameAt(s, m.index + m[0].length);
  if (!party) {
    const lead = /^\s*/.exec(s)![0].length, line = s.slice(lead).split(/\r?\n/)[0];
    /* (a first line that is a label, "Client: John Smith", names no sender) */
    const head = /^\p{L}+(?: \p{L}+){0,2}\s*:/u.test(line) ? undefined : nameAt(s, lead);
    if (head && (!TITLE.test(head) || COMPANY.test(head))) party = head;
  }
  if (party) out.party = party.slice(0, 60);
  return out;
}
