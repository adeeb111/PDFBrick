/* The Vault: searching everything in Your files by meaning as well as words, without AI. A search is read into
   filters ("invoices from ACME over $500 in 2026" → category, sender, amount, year) and the words left are found in
   the files' text. Tags work too: cat:invoice from:"ACME" amount>500 any>500 after:2026-01-01 before:2026-06-30
   due:soon year:2026. "Charge", "line" or "item" above an amount looks at every amount in the file, not only its total.
   "Over" and "under" (and > and <) leave the amount itself out; >= and <= keep it.
   Also: saved searches, dates coming up (due, ending, expiring), and files related to a file (the same sender, or
   one mentioning the other's number). */
import { CAT_IDS, monthOf, readDate, type Cat, type CatId } from './sort';
import { AMOUNT, amountOf, isCurrencyWord } from './money';
import { fold } from '../search/fold';

export interface Query {
  words: string[]; phrases: string[]; cats: Cat[]; from?: string;
  /** the total at least / at most */ min?: number; max?: number;
  /** the bound itself is left out ("over $500", amount>500) */ minStrict?: boolean; maxStrict?: boolean;
  /** any amount in the file above (a charge or line above) */ anyMin?: number;
  after?: string; before?: string; due?: 'soon' | 'past' | 'any';
  /** due on or between these days (due today, this week, in 10 days) */ dueAfter?: string; dueBefore?: string;
}
export interface Doc { path: string; name: string; text: string; cat: CatId; party?: string; amount?: number; date?: string; due?: string }

/* words for each category, as people say them (English, French, Spanish, Italian, Portuguese, Dutch) */
const CAT_WORDS: [RegExp, Cat][] = [
  [/^(invoices?|bills?|factures?|facturas?|fatture|fattura|faturas?|factuur|facturen)$/, 'invoice'], [/^(receipts?|reçus?|recibos?|ricevut[ae]|scontrini|scontrino|kwitanties?|bonnetjes?)$/, 'receipt'], [/^(statements?|relevés?|extractos?)$/, 'statement'],
  [/^(contracts?|agreements?|leases?|contrats?|contratos?|contratt[oi]|overeenkomsten|overeenkomst)$/, 'contract'], [/^(papers?|articles?|studies)$/, 'paper'], [/^(reports?|rapports?|informes?)$/, 'report'],
  [/^(letters?|lettres?|cartas?)$/, 'letter'], [/^(forms?|formulaires?|formularios?)$/, 'form'], [/^(resumes?|résumés?|cvs?)$/, 'resume'], [/^(manuals?|guides?|manuels?|manuales?)$/, 'manual'],
  [/^(slides?|presentations?|decks?)$/, 'slides'], [/^(spreadsheets?|sheets?|workbooks?)$/, 'sheet'], [/^(pictures?|photos?|images?)$/, 'picture'], [/^(ebooks?|books?|livres?|libros?)$/, 'book'],
  [/^(notes?)$/, 'notes'], [/^(code|scripts?|source)$/, 'code'], [/^(web|webpages?)$/, 'web'],
];
/* words that ask rather than say what to find: commands and determiners (a word list: one more word is one more entry) */
const FILLER = new Set(('every all my the a an find show me with that which containing contains has have of and files documents docs tous les des todos los las '
  + 'please list get give search for open look display any some each both only just several many few most other another various certain this these those such same whole entire specific particular separate individual').split(' '));
/* words that end a sender's name in "from ACME …" */
const ENDS_NAME = /^(over|above|under|below|more|less|in|before|after|since|during|until|till|between|for|on|due|with|containing|and|that|plus|moins|más|mas|menos|en|depuis|desde|avant|antes|après|después|charges?|lines?|items?|amounts?)$/i;
const AMOUNT_ONLY = new RegExp(`^${AMOUNT}$`, 'u');
/** A written amount in a search ("$500", "500€", "USD500", "5k", "-1'234.56"), or undefined. */
const money = (s: string) => { const m = AMOUNT_ONLY.exec(s.trim()); return m ? amountOf(m.groups ?? {})?.value : undefined; };
/** An amount at t[j] (or a currency then the amount, "USD 500"), and how many words it takes with a currency after it. */
function amountAt(t: string[], j: number): { v: number; n: number } | undefined {
  let n = 0, v = money(t[j] ?? '');
  if (v === undefined && isCurrencyWord(t[j] ?? '') && (v = money(t[j + 1] ?? '')) !== undefined) n = 1;
  if (v === undefined) return undefined;
  n++;
  if (isCurrencyWord(t[j + n] ?? '')) n++;
  return { v, n };
}

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Today here, as YYYY-MM-DD (not in London: in the evening in Toronto that is already tomorrow). */
export const today = () => ymd(new Date());
const plusDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
const dayOf = (y: number, m: number, d: number) => readDate(`${y}-${pad(m)}-${pad(d)}`);
/* a month and day with no year: the last one that has begun */
const recentYear = (m: number, d: number) => { const y = new Date().getFullYear(); return `${y}-${pad(m)}-${pad(d)}` <= today() ? y : y - 1; };
type Period = { from: string; to: string; n: number; day: boolean };
const monthPeriod = (y: number, m: number, n: number): Period => ({ from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(new Date(y, m, 0).getDate())}`, n, day: false });
/** A time said at t[i], and how many words it takes: a year (2026), a month (March 2026, 2026-03, March: the last one
 *  that has begun), or a day (March 4, 2026, 4 March, 2026-03-04). */
function periodAt(t: string[], i: number): Period | undefined {
  const tok = (k: number) => (t[i + k] ?? '').replace(/[,;.]+$/, '');
  const a = tok(0), b = tok(1), c = tok(2);
  const dayN = (s: string) => /^(\d{1,2})(?:st|nd|rd|th)?$/.exec(s)?.[1];
  const one = (v: string | undefined, n: number): Period | undefined => (v ? { from: v, to: v, n, day: true } : undefined);
  if (/^\d{4}$/.test(a)) return { from: `${a}-01-01`, to: `${a}-12-31`, n: 1, day: false };
  const ym = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(a); if (ym) return monthPeriod(+ym[1], +ym[2], 1);
  const mo = monthOf(a, true);
  if (mo) {
    if (/^\d{4}$/.test(b)) return monthPeriod(+b, mo, 2);
    const d = dayN(b);
    if (d) return /^\d{4}$/.test(c) ? one(dayOf(+c, mo, +d), 3) : one(dayOf(recentYear(mo, +d), mo, +d), 2);
    const now = new Date();
    return monthPeriod(mo <= now.getMonth() + 1 ? now.getFullYear() : now.getFullYear() - 1, mo, 1);
  }
  const d = dayN(a), mo2 = monthOf(b);
  if (d && mo2) return /^\d{4}$/.test(c) ? one(dayOf(+c, mo2, +d), 3) : one(dayOf(recentYear(mo2, +d), mo2, +d), 2);
  return /\d/.test(a) ? one(readDate(a), 1) : undefined;
}
/** "today", "tomorrow", "this week", "next month", "in 10 days", "within 2 weeks": the days a due date may fall on. */
function dueRange(t: string[], i: number): { from: string; to: string; n: number } | undefined {
  const word = (k: number) => (t[i + k] ?? '').toLowerCase().replace(/[,;.]+$/, '');
  const a = word(0), b = word(1), c = word(2);
  if (a === 'today') return { from: today(), to: today(), n: 1 };
  if (a === 'tomorrow') return { from: plusDays(1), to: plusDays(1), n: 1 };
  if (a === 'yesterday') return { from: plusDays(-1), to: plusDays(-1), n: 1 };
  const now = new Date(), toSunday = (7 - now.getDay()) % 7;
  if ((a === 'this' || a === 'next') && /^(week|month|year)$/.test(b)) {
    const next = a === 'next';
    if (b === 'week') return next ? { from: plusDays(toSunday + 1), to: plusDays(toSunday + 7), n: 2 } : { from: today(), to: plusDays(toSunday), n: 2 };
    if (b === 'month') { const p = next ? monthPeriod(now.getFullYear() + (now.getMonth() === 11 ? 1 : 0), (now.getMonth() + 1) % 12 + 1, 2) : monthPeriod(now.getFullYear(), now.getMonth() + 1, 2); return next ? p : { ...p, from: today() }; }
    const y = now.getFullYear() + (next ? 1 : 0); return { from: next ? `${y}-01-01` : today(), to: `${y}-12-31`, n: 2 };
  }
  if ((a === 'in' || a === 'within') && /^\d{1,3}$/.test(b) && /^(days?|weeks?|months?)$/.test(c)) return { from: today(), to: plusDays(Number(b) * (c.startsWith('week') ? 7 : c.startsWith('month') ? 30 : 1)), n: 3 };
  return undefined;
}

const KEYS = 'cat|category|from|amount|total|any|after|before|since|due|year';
const OPS = '<=|>=|<|>|=';
/** Reads a search into filters and the words left over. */
export function parseQuery(input: string): Query {
  const q: Query = { words: [], phrases: [], cats: [] };
  /* (in the form the files' words are compared in: an accent written apart, a full-width digit; see fold) */
  let s = fold(input).trim();
  /* one tag: what its key and value set (false when the value says nothing, so it is searched for as words) */
  const tag = (k: string, op: string | undefined, raw: string): boolean => {
    const key = k.toLowerCase(), v = key === 'from' ? raw.replace(/[,;!?]+$/, '') : raw.replace(/[,;!?.]+$/, '');
    if (key === 'cat' || key === 'category') { const c = CAT_IDS.find(x => x === v.toLowerCase()) ?? CAT_WORDS.find(([re]) => re.test(v.toLowerCase()))?.[1]; if (c) q.cats.push(c); return !!c; }
    if (key === 'from') { q.from = v.replace(/_/g, ' ').trim(); return !!q.from; }
    if (key === 'amount' || key === 'total' || key === 'any') {
      const a = amountAt(v.split(/\s+/), 0); if (!a) return false;
      if (key === 'any') q.anyMin = a.v;
      else if (op === '<' || op === '<=') { q.max = a.v; q.maxStrict = op === '<'; }
      else { q.min = a.v; q.minStrict = op === '>'; }
      return true;
    }
    if (key === 'after' || key === 'since') { const d = readDate(v) ?? (/^\d{4}(-\d{2})?$/.test(v) ? `${v}${v.length === 4 ? '-01-01' : '-01'}` : undefined); if (d) q.after = d; return !!d; }
    if (key === 'before') { const d = readDate(v) ?? dayBefore(v); if (d) q.before = d; return !!d; }
    if (key === 'year') { if (!/^\d{4}$/.test(v)) return false; q.after = `${v}-01-01`; q.before = `${v}-12-31`; return true; }
    q.due = /past|over|ended/.test(v) ? 'past' : /soon|next/.test(v) ? 'soon' : 'any';
    return true;
  };
  /* tags with a quoted value (from:"ACME Corp") come first, so the quotes are not taken for a phrase */
  s = s.replace(new RegExp(`\\b(${KEYS})(?::\\s*(${OPS})?|\\s*(${OPS}))\\s*"([^"]*)"`, 'gi'), (_, k: string, op1: string | undefined, op2: string | undefined, v: string) => (tag(k, op1 ?? op2, v) ? ' ' : ` ${v} `));
  /* "quoted phrases" are found as written */
  s = s.replace(/"([^"]{1,1000})"/g, (_, p: string) => { q.phrases.push(p.toLowerCase()); return ' '; });
  /* tags; a date may take a few words (after:March 4, 2026), and an amount its currency (amount>500 USD) */
  s = s.replace(new RegExp(`\\b(${KEYS})(?::\\s*(${OPS})?|\\s*(${OPS}))\\s*([^\\s]+)((?:\\s+[^\\s:<>="]+(?=\\s|$)){0,2})`, 'gi'), (_, k: string, op1: string | undefined, op2: string | undefined, v: string, more: string) => {
    const key = k.toLowerCase(), op = op1 ?? op2, rest = more.trim() ? more.trim().split(/\s+/) : [], all = [v, ...rest];
    if (key === 'after' || key === 'since' || key === 'before') {
      for (let n = rest.length; n >= 0; n--) {
        const p = periodAt(all, 0);
        if (p && p.n === n + 1) { if (key === 'before') q.before = p.day ? p.from : dayBefore(p.from.slice(0, 7)); else q.after = p.from; return ` ${rest.slice(n).join(' ')} `; }
        all.pop();
      }
    }
    if (key === 'amount' || key === 'total' || key === 'any') { const ws = [v, ...rest].map(x => x.replace(/[,;!?.]+$/, '')), a = amountAt(ws, 0); return a && tag(k, op, ws.slice(0, a.n).join(' ')) ? ` ${rest.slice(a.n - 1).join(' ')} ` : ` ${v} ${rest.join(' ')} `; }
    return tag(k, op, v) ? ` ${rest.join(' ')} ` : ` ${v} ${rest.join(' ')} `;
  });
  /* plain words: categories, "from X", "over/under $N", "in 2026", "due soon"… */
  const t = s.split(/\s+/).filter(Boolean);
  for (let i = 0; i < t.length; i++) {
    const w = t[i].toLowerCase().replace(/^["']+|["',;!?]+$/g, ''), next = t[i + 1];
    const cat = CAT_WORDS.find(([re]) => re.test(w))?.[1];
    if (cat) { q.cats.push(cat); continue; }
    if (w === 'from' || w === 'in' || w === 'en' || w === 'during') {
      /* "from 2026", "in March 2026", "during March": a time, not a sender */
      const p = next ? periodAt(t, i + 1) : undefined;
      if (p && (!p.day || w === 'from')) { q.after = p.from; q.before = p.to; i += p.n; continue; }
    }
    if ((w === 'from' || w === 'by' || w === 'de' || w === 'of' || w === 'del') && next && !/^(over|above|under|below|in|before|after|plus|moins|más|menos|\d)/i.test(next)) {
      const parts: string[] = [];
      while (i + 1 < t.length && !ENDS_NAME.test(t[i + 1]) && money(t[i + 1]) === undefined) parts.push(t[++i]);
      if (parts.length) { q.from = parts.join(' ').replace(/[,;]+$/, ''); continue; }
    }
    if (/^(charges?|lines?|items?|amounts?)$/.test(w)) {
      const k = [1, 2, 3].find(n => amountAt(t, i + n));
      if (k && /over|above|more|greater|>/i.test(t.slice(i + 1, i + k).join(' '))) { const a = amountAt(t, i + k)!; q.anyMin = a.v; i += k + a.n - 1; continue; }
    }
    if (/^(over|above|>|more|greater|plus|más|mas)$/.test(w)) { let j = i + 1; if (/^(than|de|que)$/i.test(t[j] ?? '')) j++; const a = amountAt(t, j); if (a) { q.min = a.v; q.minStrict = true; i = j + a.n - 1; continue; } }
    if (/^(under|below|<|less|moins|menos)$/.test(w)) { let j = i + 1; if (/^(than|de|que)$/i.test(t[j] ?? '')) j++; const a = amountAt(t, j); if (a) { q.max = a.v; q.maxStrict = true; i = j + a.n - 1; continue; } }
    if (w === 'after' || w === 'since' || w === 'before') {
      /* (before a day is that day; before a month or a year, the day before it starts) */
      const p = next ? periodAt(t, i + 1) : undefined;
      if (p) { if (w === 'before') q.before = p.day ? p.from : dayBefore(p.from.slice(0, 7)); else q.after = p.from; i += p.n; continue; }
    }
    if (w === 'due' || w === 'expiring' || w === 'ending') {
      const r = dueRange(t, i + 1);
      if (r) { q.dueAfter = r.from; q.dueBefore = r.to; i += r.n; continue; }
      if (!next || /^(soon|next)$/i.test(next)) { q.due = 'soon'; if (next) i++; continue; }
    }
    if (w === 'expired' || w === 'overdue') { q.due = 'past'; continue; }
    /* (one letter is too little to find, but one Chinese or Japanese character, or a Korean syllable, is a word) */
    if (FILLER.has(w) || (w.length < 2 && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(w))) continue;
    q.words.push(w);
  }
  q.cats = [...new Set(q.cats)];
  return q;
}

/** The last day before a year (2026) or a month (2026-03). */
function dayBefore(v: string): string | undefined {
  const m = /^(\d{4})(?:-(0[1-9]|1[0-2]))?$/.exec(v);
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2] ?? 1) - 1, 0)).toISOString().slice(0, 10) : undefined;
}

/** Every amount written with a currency in some text (before or after it, as a sign, a code or a word). */
export function amountsIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(new RegExp(AMOUNT, 'gu'))) { const g = m.groups ?? {}; if (!g.c1 && !g.c2) continue; const a = amountOf(g); if (a) out.push(a.value); }
  return out;
}

/** The days ahead that "soon" and Coming up look at. */
export const SOON = 30;
/** Whether a file answers a search; where its words were found (for showing the place). */
export function matches(d: Doc, q: Query): boolean {
  if (q.cats.length && !q.cats.includes(d.cat as Cat)) return false;
  if (q.from && !`${d.party ?? ''} ${d.name}`.toLowerCase().includes(q.from.toLowerCase())) return false;
  if (q.min !== undefined && !(d.amount !== undefined && (q.minStrict ? d.amount > q.min : d.amount >= q.min))) return false;
  if (q.max !== undefined && !(d.amount !== undefined && (q.maxStrict ? d.amount < q.max : d.amount <= q.max))) return false;
  if (q.anyMin !== undefined && !amountsIn(d.text).some(v => v > q.anyMin!)) return false;
  const when = d.date;
  if (q.after && !(when && when >= q.after)) return false;
  if (q.before && !(when && when <= q.before)) return false;
  if (q.due === 'any' && !d.due) return false;
  if (q.due === 'soon' && !(d.due && d.due >= today() && d.due <= plusDays(SOON))) return false;
  if (q.due === 'past' && !(d.due && d.due < today())) return false;
  if (q.dueAfter && !(d.due && d.due >= q.dueAfter && d.due <= (q.dueBefore ?? q.dueAfter))) return false;
  if (q.words.length || q.phrases.length) {
    /* (a Doc's text comes folded from Your files; its name and sender are folded here) */
    const hay = `${fold(d.name)} ${fold(d.party ?? '')} ${d.text}`.toLowerCase();
    if (!q.words.every(w => hay.includes(w)) || !q.phrases.every(p => hay.includes(p))) return false;
  }
  return true;
}
export const isEmpty = (q: Query) => !q.words.length && !q.phrases.length && !q.cats.length && q.from === undefined && q.min === undefined && q.max === undefined && q.anyMin === undefined && !q.after && !q.before && !q.due && !q.dueAfter;

/** Dates coming up: due, ending or expiring within `days` (and those passed in the last week), soonest first. */
export function comingUp<T extends { due?: string }>(docs: T[], days = SOON): T[] {
  const from = plusDays(-7), to = plusDays(days);
  return docs.filter(d => d.due && d.due >= from && d.due <= to).sort((a, b) => a.due!.localeCompare(b.due!));
}

/* the numbers a file is known by: after these words a number may stand on its own ("Invoice 0412") */
const OWN_NUMBER = 'invoice|order|po|purchase order|account|policy|contract|reference|ref|facture|commande';
/* after these it needs "No.", "Number" or "#" ("Receipt No. R-1234"), so a plain word and a year are not taken for one
   (a word list: one more label is one more entry) */
const NUMBERED = ('receipt quote quotation estimate proposal claim delivery shipment shipping ticket case booking memo voucher license licence permit application job serial certificate warranty waybill awb consignment tracking agreement lease loan mortgage transaction payment check cheque confirmation reservation enrollment enrolment registration statement passport visa vat tax customer client supplier vendor employee student member membership subscription notice file project task grant credit debit docket authorisation authorization approval request requisition declaration advice remittance payslip coupon card freight customs manifest batch lot rma so wo grn cn dn bl warrant bond debenture pension donor deed title patent trademark part product stock asset sponsor volunteer candidate applicant voter citizen resident tenant landlord driver vehicle flight container pallet parcel package estate probate judgment judgement summons guarantee letter circular iban company charity will trust').split(' ')
  .concat(['bill of lading', 'credit note', 'debit note', 'goods received note', 'dispatch note', 'delivery note', 'packing list', 'promissory note', 'bill of exchange', 'letter of credit', 'boarding pass', 'power of attorney', 'sort code', 'driving licence', 'driver license', 'national insurance', 'tax code', 'airway bill'])
  .sort((a, b) => b.length - a.length).join('|');
const ID = '([A-Z0-9][A-Z0-9-]{3,19})\\b';
const OWN_RE = new RegExp(`(?<!\\p{L})(?:${OWN_NUMBER})\\s*(?:no\\.?|number|nr\\.?|#|n°|nº|num)?\\s*[:#]?\\s*${ID}`, 'giu');
const NUMBERED_RE = new RegExp(`(?<!\\p{L})(?:${NUMBERED})\\s*(?:no\\.?|number|nr\\.?|#|n°|nº|num\\.?|id)\\s*[:#]?\\s*${ID}`, 'giu');
const YEARLIKE = /^-?(19|20)\d\d(\d{2}|\d{4})?$/;
/** A file's own numbers (an invoice, order, account or policy number), by which other files mention it. */
export function idsOf(d: { name: string; text: string }): string[] {
  const out = new Set<string>(), head = d.text.slice(0, 6000);
  for (const re of [OWN_RE, NUMBERED_RE]) for (const m of head.matchAll(re)) if (/\d/.test(m[1]) && !YEARLIKE.test(m[1])) out.add(m[1].toUpperCase());
  /* (a year or a date is not its number) */
  for (const m of d.name.matchAll(/\b([A-Z]{0,6}-?\d{4,12})\b/gi)) if (!YEARLIKE.test(m[1])) out.add(m[1].toUpperCase());
  return [...out].slice(0, 6);
}
/* a sender however it is written: "Acme Ltd.", "ACME LTD" and "Acme Ltd" are one */
const SUFFIX = /\b(Ltd|Limited|Inc|Incorporated|Corp|Corporation|LLC|LLP|GmbH|plc|Co|Company|Pvt)\b\.?/gi;
export const sameParty = (p: string) => p.replace(SUFFIX, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Files related to one: the same sender in the same category, and files that mention one of its numbers. */
export function related<T extends Doc>(me: T, all: T[], cap = 8): { sameFrom: T[]; mentions: T[] } {
  const who = me.party ? sameParty(me.party) : '';
  const sameFrom = who ? all.filter(d => d.path !== me.path && !!d.party && sameParty(d.party) === who && d.cat === me.cat).slice(0, cap) : [];
  const ids = idsOf(me), mentions = ids.length ? all.filter(d => d.path !== me.path && !sameFrom.includes(d) && ids.some(id => d.text.toUpperCase().includes(id))).slice(0, cap) : [];
  return { sameFrom, mentions };
}
