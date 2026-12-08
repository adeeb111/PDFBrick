/* The Vault: searching everything in Your files by meaning as well as words, without AI. A search is read into
   filters ("invoices from ACME over $500 in 2026" → category, sender, amount, year) and the words left are found in
   the files' text. Tags work too: cat:invoice from:"ACME" amount>500 any>500 after:2026-01-01 before:2026-06-30
   due:soon year:2026. "Charge", "line" or "item" above an amount looks at every amount in the file, not only its total.
   Also: saved searches, dates coming up (due, ending, expiring), and files related to a file (the same sender, or
   one mentioning the other's number). */
import { CAT_IDS, readAmount, readDate, type Cat, type CatId } from './sort';

export interface Query {
  words: string[]; phrases: string[]; cats: Cat[]; from?: string;
  /** the total at least / at most */ min?: number; max?: number;
  /** any amount in the file at least (a charge or line above) */ anyMin?: number;
  after?: string; before?: string; due?: 'soon' | 'past' | 'any';
}
export interface Doc { path: string; name: string; text: string; cat: CatId; party?: string; amount?: number; date?: string; due?: string }

/* words for each category, as people say them (English, French, Spanish) */
const CAT_WORDS: [RegExp, Cat][] = [
  [/^(invoices?|bills?|factures?|facturas?)$/, 'invoice'], [/^(receipts?|reçus?|recibos?)$/, 'receipt'], [/^(statements?|relevés?|extractos?)$/, 'statement'],
  [/^(contracts?|agreements?|leases?|contrats?|contratos?)$/, 'contract'], [/^(papers?|articles?|studies)$/, 'paper'], [/^(reports?|rapports?|informes?)$/, 'report'],
  [/^(letters?|lettres?|cartas?)$/, 'letter'], [/^(forms?|formulaires?|formularios?)$/, 'form'], [/^(resumes?|résumés?|cvs?)$/, 'resume'], [/^(manuals?|guides?|manuels?|manuales?)$/, 'manual'],
  [/^(slides?|presentations?|decks?)$/, 'slides'], [/^(spreadsheets?|sheets?|workbooks?)$/, 'sheet'], [/^(pictures?|photos?|images?)$/, 'picture'], [/^(ebooks?|books?|livres?|libros?)$/, 'book'],
];
const FILLER = new Set(['every', 'all', 'my', 'the', 'a', 'an', 'find', 'show', 'me', 'with', 'that', 'which', 'containing', 'contains', 'has', 'have', 'of', 'and', 'files', 'documents', 'docs', 'tous', 'les', 'des', 'todos', 'los', 'las']);
const MONEY = /^(?:us\$|ca\$|c\$|\$|€|£|¥|₹)?(\d[\d,.\s]*\d|\d)(?:k)?$/i;
const money = (s: string) => { const m = MONEY.exec(s.trim()); if (!m) return undefined; const v = readAmount(m[1].replace(/\s/g, '')); return v === undefined ? undefined : /k$/i.test(s) ? v * 1000 : v; };

/** Reads a search into filters and the words left over. */
export function parseQuery(input: string): Query {
  const q: Query = { words: [], phrases: [], cats: [] };
  let s = input.trim();
  /* "quoted phrases" are found as written */
  s = s.replace(/"([^"]{1,80})"/g, (_, p: string) => { q.phrases.push(p.toLowerCase()); return ' '; });
  /* tags */
  s = s.replace(/\b(cat|category|from|amount|total|any|after|before|due|year)(?::\s*(<=|>=|<|>|=)?|\s*(<=|>=|<|>|=))\s*([^\s]+)/gi, (_, k: string, op1: string | undefined, op2: string | undefined, v: string) => {
    const key = k.toLowerCase(), op = op1 ?? op2;
    if (key === 'cat' || key === 'category') { const c = CAT_IDS.find(x => x === v.toLowerCase()) ?? CAT_WORDS.find(([re]) => re.test(v.toLowerCase()))?.[1]; if (c) q.cats.push(c); }
    else if (key === 'from') q.from = v.replace(/_/g, ' ');
    else if (key === 'amount' || key === 'total' || key === 'any') { const n = money(v); if (n !== undefined) { if (key === 'any') q.anyMin = n; else if (op === '<' || op === '<=') q.max = n; else q.min = n; } }
    else if (key === 'after') q.after = readDate(v) ?? (/^\d{4}(-\d{2})?$/.test(v) ? `${v}${v.length === 4 ? '-01-01' : '-01'}` : undefined);
    else if (key === 'before') q.before = readDate(v) ?? dayBefore(v);
    else if (key === 'year' && /^\d{4}$/.test(v)) { q.after = `${v}-01-01`; q.before = `${v}-12-31`; }
    else if (key === 'due') q.due = /past|over|ended/.test(v) ? 'past' : /soon|next/.test(v) ? 'soon' : 'any';
    return ' ';
  });
  /* plain words: categories, "from X", "over/under $N", "in 2026", "due soon"… */
  const t = s.split(/\s+/).filter(Boolean);
  for (let i = 0; i < t.length; i++) {
    const w = t[i].toLowerCase().replace(/[,;]+$/, ''), next = t[i + 1];
    const cat = CAT_WORDS.find(([re]) => re.test(w))?.[1];
    if (cat) { q.cats.push(cat); continue; }
    if ((w === 'from' || w === 'by' || w === 'de' || w === 'of' || w === 'del') && next && !/^(over|above|under|below|in|before|after|plus|moins|más|menos|\d)/i.test(next)) {
      const parts: string[] = [];
      while (i + 1 < t.length && !/^(over|above|under|below|more|less|in|before|after|due|with|containing|and|that|plus|moins|más|mas|menos|en|depuis|desde|avant|antes|après|después)$/i.test(t[i + 1]) && money(t[i + 1]) === undefined) parts.push(t[++i]);
      if (parts.length) { q.from = parts.join(' '); continue; }
    }
    const line = /^(charges?|lines?|items?|amounts?)$/.test(w);
    if (line) { const k = t.slice(i + 1, i + 4).findIndex(x => money(x) !== undefined); if (k >= 0 && /over|above|more|greater|>/i.test(t.slice(i + 1, i + 1 + k).join(' '))) { q.anyMin = money(t[i + 1 + k]); i += 1 + k; continue; } }
    if (/^(over|above|>|more|greater|plus|más|mas)$/.test(w)) { let j = i + 1; if (/^(than|de|que)$/i.test(t[j] ?? '')) j++; const n = money(t[j] ?? ''); if (n !== undefined) { q.min = n; i = j; continue; } }
    if (/^(under|below|<|less|moins|menos)$/.test(w)) { let j = i + 1; if (/^(than|de|que)$/i.test(t[j] ?? '')) j++; const n = money(t[j] ?? ''); if (n !== undefined) { q.max = n; i = j; continue; } }
    if ((w === 'in' || w === 'en' || w === 'during') && /^\d{4}$/.test(next ?? '')) { q.after = `${next}-01-01`; q.before = `${next}-12-31`; i++; continue; }
    if (w === 'after' || w === 'since' || w === 'before') {
      /* the date is the fewest words that make one, so the word after it is still searched for */
      const n = [1, 2, 3].find(k => readDate(t.slice(i + 1, i + 1 + k).join(' '))), d = n ? readDate(t.slice(i + 1, i + 1 + n).join(' ')) : /^\d{4}$/.test(next ?? '') ? (w === 'before' ? dayBefore(next) : `${next}-01-01`) : undefined;
      if (d) { q[w === 'before' ? 'before' : 'after'] = d; i += n ?? 1; continue; }
    }
    if ((w === 'due' || w === 'expiring' || w === 'ending') && (!next || /^(soon|next)$/i.test(next))) { q.due = 'soon'; if (next) i++; continue; }
    if (w === 'expired' || w === 'overdue') { q.due = 'past'; continue; }
    if (FILLER.has(w) || w.length < 2) continue;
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

/** Every amount written with a currency in some text. */
export function amountsIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/(?:US\$|CA\$|C\$|\$|€|£|¥|₹|৳|\b(?:CAD|USD|EUR|GBP))\s?(\d{1,3}(?:[,.\s ]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)/g)) { const v = readAmount(m[1]); if (v !== undefined) out.push(v); }
  return out;
}

const day = () => new Date().toISOString().slice(0, 10);
/** The days ahead that "soon" and Coming up look at. */
export const SOON = 30;
const plusDays = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
/** Whether a file answers a search; where its words were found (for showing the place). */
export function matches(d: Doc, q: Query): boolean {
  if (q.cats.length && !q.cats.includes(d.cat as Cat)) return false;
  if (q.from && !`${d.party ?? ''} ${d.name}`.toLowerCase().includes(q.from.toLowerCase())) return false;
  if (q.min !== undefined && !(d.amount !== undefined && d.amount >= q.min)) return false;
  if (q.max !== undefined && !(d.amount !== undefined && d.amount <= q.max)) return false;
  if (q.anyMin !== undefined && !amountsIn(d.text).some(v => v > q.anyMin!)) return false;
  const when = d.date;
  if (q.after && !(when && when >= q.after)) return false;
  if (q.before && !(when && when <= q.before)) return false;
  if (q.due === 'any' && !d.due) return false;
  if (q.due === 'soon' && !(d.due && d.due >= day() && d.due <= plusDays(SOON))) return false;
  if (q.due === 'past' && !(d.due && d.due < day())) return false;
  if (q.words.length || q.phrases.length) {
    const hay = `${d.name} ${d.party ?? ''} ${d.text}`.toLowerCase();
    if (!q.words.every(w => hay.includes(w)) || !q.phrases.every(p => hay.includes(p))) return false;
  }
  return true;
}
export const isEmpty = (q: Query) => !q.words.length && !q.phrases.length && !q.cats.length && q.from === undefined && q.min === undefined && q.max === undefined && q.anyMin === undefined && !q.after && !q.before && !q.due;

/** Dates coming up: due, ending or expiring within `days` (and those passed in the last week), soonest first. */
export function comingUp<T extends { due?: string }>(docs: T[], days = SOON): T[] {
  const from = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10), to = plusDays(days);
  return docs.filter(d => d.due && d.due >= from && d.due <= to).sort((a, b) => a.due!.localeCompare(b.due!));
}

/** A file's own numbers (an invoice, order, account or policy number), by which other files mention it. */
export function idsOf(d: { name: string; text: string }): string[] {
  const out = new Set<string>();
  for (const m of d.text.slice(0, 6000).matchAll(/\b(?:invoice|order|po|purchase order|account|policy|contract|reference|ref|facture|commande)\s*(?:no\.?|number|#|n°|num)?\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{3,19})\b/gi)) if (/\d/.test(m[1])) out.add(m[1].toUpperCase());
  for (const m of d.name.matchAll(/\b([A-Z]{0,6}-?\d{4,12})\b/gi)) if (!/^-?(19|20)\d\d(\d{2}|\d{4})?$/.test(m[1])) out.add(m[1].toUpperCase()); /* (a year or a date is not its number) */
  return [...out].slice(0, 6);
}
/** Files related to one: the same sender in the same category, and files that mention one of its numbers. */
export function related<T extends Doc>(me: T, all: T[], cap = 8): { sameFrom: T[]; mentions: T[] } {
  const sameFrom = me.party ? all.filter(d => d.path !== me.path && d.party === me.party && d.cat === me.cat).slice(0, cap) : [];
  const ids = idsOf(me), mentions = ids.length ? all.filter(d => d.path !== me.path && !sameFrom.includes(d) && ids.some(id => d.text.toUpperCase().includes(id))).slice(0, cap) : [];
  return { sameFrom, mentions };
}
