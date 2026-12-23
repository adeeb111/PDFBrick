// Inspect ▸ Check: what a careful reader would catch in a document's own words and numbers. Rules only, read from the
// text (no AI, nothing leaves the PC): a total row that is not the sum of the rows above it, the same kind of date
// (signed, effective, issued) given twice with different days, and a reference to a page, table, figure, annex or
// section the document does not have. Plain code: given the pages' paragraphs and tables, no page or DOM.
import { readNumber } from './amount';

export interface CheckPage { paras: { text: string; heading: boolean }[]; tables: string[][][] }
export type Finding =
  | { id: 'total'; level: 'bad' | 'look'; page: number; label: string; sum: string; said: string }
  | { id: 'date'; level: 'look'; page: number; page2: number; kind: string; a: string; b: string }
  | { id: 'page'; level: 'bad'; page: number; n: number; pages: number }
  | { id: 'label'; level: 'look'; page: number; label: string };
export interface Consistency { findings: Finding[]; passed: { totals: number; dates: number; refs: number } }

/* a word ends where no letter or digit follows (\b knows only English letters) */
const END = '(?![\\p{L}\\p{N}])';
/** A total row's label, in the languages PDFBrick speaks ("Sum" only as the whole label: "Sum insured" is not one). */
export const TOTAL = new RegExp(`^\\s*(?:(?:grand\\s+total|sub-?\\s?total|totals?|subtotal|sous-total|total\\s+général|(?:total|montant)\\s+(?:ttc|ht)|importe\\s+total|المجموع(?:\\s+الفرعي)?|الإجمالي|মোট|সর্বমোট|উপমোট|合计|总计|小计)${END}|(?:sum|suma|somme)\\s*:?\\s*$)`, 'iu');
/** The same in a sheet, where the word stands at the end too (Excel's own North Total, Nord Ergebnis) and in German. Only
 *  for a row whose numbers are checked to add up: a heading or a line of an invoice may end in "total" as well. */
export const TOTAL_ROW = new RegExp(`^\\s*(?:total\\s+gene?ral|suma\\s+total|somme\\s+totale)${END}|${TOTAL.source}|(?<![\\p{L}\\p{N}])(?:(?:grand|sub|sous)[-\\s]?total|totals?|(?:gesamt|zwischen|teil|end)?(?:summe|ergebnis)|gesamt|insgesamt|gesamtbetrag|sumas?)\\s*:?\\s*$`, 'iu');
const SUB = new RegExp(`^\\s*(?:sub-?\\s?total|subtotal|sous-total|المجموع\\s+الفرعي|উপমোট|小计)${END}`, 'iu');
/* what may follow "Total" and leave it the table's total: a colon, a period (Q1, 2025, FY25), due, incl. or excl. tax,
   a currency. Anything else ("Total tax", "Total pages", "Total North") may be a total or an ordinary row: it is
   counted when it adds up, and never called wrong. */
const PLAIN = new RegExp(`^\\s*(?:grand\\s+total|sub-?\\s?total|totals?|subtotal|sous-total|total\\s+général|(?:total|montant)\\s+(?:ttc|ht)|importe\\s+total|المجموع(?:\\s+الفرعي)?|الإجمالي|মোট|সর্বমোট|উপমোট|合计|总计|小计|sum|suma|somme)(?:\\s*[:.]|\\s+(?:Q[1-4]|H[12]|FY\\s?\\d{2,4}|\\d{4}|due|payable|amount|(?:incl|excl)\\S*(?:\\s+\\S+)?|\\p{Sc}|usd|eur|gbp|cad|aud|chf|bdt|inr|cny|rmb|jpy|sar|aed|egp))*\\s*$`, 'iu');
/** Whether such a label says no more than that (Total 2025, Grand total): not "Total care", which may be a record. */
export const plainTotal = (label: string): boolean => PLAIN.test(label) || !/[\p{L}\p{N}]/u.test(label.replace(TOTAL_ROW, ''));
/* a row that is not one of the amounts being added: an average, a running balance, a figure brought forward */
const ASIDE = /^\s*(?:average|mean|avg|median|balance|opening balance|closing balance|brought forward|carried forward|b\/f|c\/f|moyenne|promedio|solde|saldo|المتوسط|الرصيد|গড়|平均|余额)(?![\p{L}])/iu;
/** A line that takes something off when the table adds up only that way: a discount, a payment, a deposit, a credit. Many
 *  invoices write it without a minus. */
const TAKES_OFF = /(?<![\p{L}])(?:discount|rebate|voucher|coupon|less|paid|payments?|prepaid|prepayment|deposit|down\s?payment|advance|credits?|refund(?:ed)?|withh(?:eld|olding)|deductions?|remise|rabais|escompte|acomptes?|avoir|payé|paiements?|versements?|déductions?|descuentos?|anticipos?|pagado|pagos?|abonos?|crédito|reembolso|deducción|retención|rebaja|خصم|الخصم|مدفوع|المدفوع|دفعة|عربون|ছাড়|পরিশোধ|পরিশোধিত|অগ্রিম|জমা)(?![\p{L}])|折扣|优惠|已付|预付|定金|订金|退款|抵扣/iu;
/** Whether a line's words (its first cell that is not a number) say so. */
export const takesOff = (row: string[]) => TAKES_OFF.test(row.find(c => c.trim() && readNumber(c) === null) ?? '');
const GRAND = new RegExp(`^\\s*(?:grand\\s+total|total\\s+général|الإجمالي|সর্বমোট|总计)${END}`, 'iu');
/** A column that is not added up: a running balance, a rate, a price per unit, an average, a share. */
const NOT_ADDED = /(?<![\p{L}])(?:balance|solde|saldo|rate|taux|tasa|unit price|price per|prix unitaire|precio unitario|avg|average|moyenne|promedio|الرصيد|সুদের হার|余额|单价|比例)(?![\p{L}])|%/iu;
/** Where each row of a table joined over a page break was (Show goes to the page of the total). */
const rowPages = new WeakMap<string[][], number[]>();

/** One table's totals. A subtotal is checked against the rows since the last total; a grand total against every row,
 *  or the totals before it; a plain total against either (it may close a section or the whole table). */
function tableTotals(rows: string[][], page: number, out: Finding[]): number {
  let ok = 0;
  const cols = Math.max(0, ...rows.map(r => r.length));
  const list = () => Array.from({ length: cols }, () => [] as number[]);
  /* since the last total; every row that is not a total; the section totals since the last grand total */
  let since = list(), totals = list();
  const every = list();
  /* the same two with what a discount or a payment line says taken off */
  let sinceLess = list(); const everyLess = list();
  const digits: number[] = Array(cols).fill(0), scale: number[] = Array(cols).fill(1);
  /* (and the same since the last total: a section is judged by its own rows' rounding, not an earlier section's) */
  let secDigits: number[] = Array(cols).fill(0), secScale: number[] = Array(cols).fill(1);
  const skip = new Set<number>();
  let start = 0;
  /* a header row: years (2024, 2025) are column names, not amounts; a column headed Balance or Rate is not added up */
  const head = rows[0] ?? [];
  const nums = head.map(c => readNumber(c));
  if (rows.length >= 3 && !head.some(c => TOTAL.test(c)) && (nums.every(n => !n || (Number.isInteger(n.value) && n.value >= 1900 && n.value <= 2100)))) {
    start = 1;
    head.forEach((c, i) => { if (NOT_ADDED.test(c)) skip.add(i); });
  }
  for (let r = start; r < rows.length; r++) {
    const row = rows[r];
    /* the label: the cell that says Total (never a number) */
    const at = row.findIndex(c => readNumber(c) === null && TOTAL.test(c));
    const label = at >= 0 ? row[at].trim() : '', isSub = at >= 0 && SUB.test(label), isGrand = at >= 0 && GRAND.test(label);
    /* "Total tax": a total only if it adds up */
    const plain = at >= 0 && PLAIN.test(label), off = at < 0 && takesOff(row);
    if (at < 0 && ASIDE.test(row.find(c => c.trim()) ?? '')) continue;
    let isTotal = at >= 0;
    if (isTotal && !plain) {
      /* it adds up in every column it has a number in: a total; otherwise an ordinary row */
      const adds = row.every((cell, c) => {
        const n = c === at || skip.has(c) || !cell.trim() ? null : readNumber(cell);
        if (!n || /%/.test(cell)) return true;
        const sums = [since[c], every[c], totals[c], sinceLess[c], everyLess[c]].filter(x => x.length >= 2).map(x => x.reduce((a, b) => a + b, 0));
        return sums.some(v => Math.abs(v - n.value) < 0.5 * 10 ** -n.decimals * n.scale + 1e-9);
      }) && row.some((cell, c) => c !== at && !skip.has(c) && !!readNumber(cell) && [since[c], every[c], totals[c]].some(x => x.length >= 2));
      if (!adds) isTotal = false;
    }
    for (let c = 0; c < cols; c++) {
      if (c === at || skip.has(c)) continue;
      const cell = (row[c] ?? '').trim();
      const n = cell ? readNumber(cell) : null;
      if (!n || /%/.test(cell)) continue;
      const v = n.value;
      if (!isTotal) { since[c].push(v); every[c].push(v); sinceLess[c].push(off && v > 0 ? -v : v); everyLess[c].push(off && v > 0 ? -v : v); digits[c] = Math.max(digits[c], n.decimals); scale[c] = Math.max(scale[c], n.scale); secDigits[c] = Math.max(secDigits[c], n.decimals); secScale[c] = Math.max(secScale[c], n.scale); continue; }
      const choices = (isSub ? [since[c], sinceLess[c]] : isGrand ? [every[c], totals[c], everyLess[c]] : [since[c], every[c], totals[c], sinceLess[c], everyLess[c]]).filter(x => x.length >= 2);
      /* a total of one row says nothing */
      if (!choices.length) { totals[c].push(v); continue; }
      /* within the total's own rounding (half its last digit, in the unit it is written in: 2.5M is 2.45M to 2.55M):
         the same number. Off by no more than the rows' rounding could add: maybe rounding, maybe a mistake. More: wrong. */
      const offs = choices.map(x => ({ x, off: Math.abs(x.reduce((a, b) => a + b, 0) - v) }));
      const best = offs.reduce((a, b) => (b.off < a.off ? b : a)), sec = best.x === since[c] || best.x === sinceLess[c], dg = sec ? secDigits[c] : digits[c], sc = sec ? secScale[c] : scale[c];
      const d = Math.max(dg, n.decimals), own = 0.5 * 10 ** -n.decimals * n.scale, half = 0.5 * 10 ** -dg * sc;
      if (best.off < own + 1e-9 * own) ok++;
      else {
        const sum = best.x.reduce((a, b) => a + b, 0) / n.scale;
        /* whole numbers have nothing to round: any difference is wrong; otherwise the rows' rounding, for a few rows */
        const whole = dg === 0 && n.decimals === 0 && sc === 1 && n.scale === 1;
        out.push({ id: 'total', level: !whole && best.off <= own + half * Math.min(best.x.length, 6) + 1e-9 ? 'look' : 'bad', page: rowPages.get(rows)?.[r] ?? page, label: label.slice(0, 40), sum: written(sum, d, n.comma) + (n.scale > 1 ? unitName(cell) : ''), said: cell.slice(0, 30) });
      }
      totals[c].push(v);
    }
    if (isTotal) { since = list(); sinceLess = list(); secDigits = Array(cols).fill(0); secScale = Array(cols).fill(1); if (isGrand) totals = list(); }
  }
  return ok;
}
/** A sum written the way the document writes its numbers (1,234.50 or 1.234,50). */
const written = (n: number, d: number, comma: boolean) => n.toLocaleString(comma ? 'de-DE' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const unitName = (cell: string) => { const m = /\s?(k|m|mn|bn|b)\s*$/i.exec(cell); return m ? m[0] : ''; };

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
/* "3 March 2026", "3rd day of March, 2026", "March 3, 2026", "2026-03-03"; never part of a longer number */
const DATE = new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+day)?\\s+(?:of\\s+)?${MON},?\\s+(\\d{4})(?!\\d)|${MON}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})(?!\\d)|(?<!\\d)(\\d{4})-(\\d{2})-(\\d{2})(?!\\d)`, 'gi');
/** The kinds of date a document normally gives once; each with the words that introduce it. */
const KIND: [string, RegExp][] = [
  ['signed', /\b(signed|executed)\b(?:\s+(?:on|at|as\s+of|this))?[\s,:]*$/i],
  ['dated', /\bdated\b(?:\s+(?:on|as\s+of))?[\s,:]*$/i],
  ['effective', /\b(effective(?:\s+date)?|commencement\s+date|comes\s+into\s+force)\b(?:\s+(?:on|is|as\s+of|from))?[\s,:]*$/i],
  ['issued', /\b(issued|date\s+of\s+issue)\b(?:\s+(?:on|is))?[\s,:]*$/i],
];
const day = (m: RegExpExecArray): string | null => {
  const mon = (s: string) => MONTHS.findIndex(x => x.startsWith(s.toLowerCase().replace('.', '').slice(0, 3))) + 1;
  const [d, M, y] = m[1] ? [+m[1], mon(m[2]), +m[3]] : m[4] ? [+m[5], mon(m[4]), +m[6]] : [+m[9], +m[8], +m[7]];
  /* a day the month has (no 31 February) */
  if (!M || M > 12 || d < 1 || y < 1000 || new Date(y, M - 1, d).getDate() !== d) return null;
  return `${y}-${String(M).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

/** References that should point somewhere in the document. */
const PAGE_REF = /\b(?:see|on|at|to)\s+page\s+(\d{1,4})\b/gi;
/* (a sentence's full stop after it is fine: "See Section 4.2.") */
const LABEL_REF = /\b(Table|Figure|Fig\.|Annex|Appendix|Schedule|Exhibit|[Ss]ection|[Cc]lause)\s+((?:[A-Z]|\d{1,3})(?:\.\d{1,3})*)(?!\w|\.\d)/g;
const kindOf = (w: string) => (w === 'Fig.' ? 'Figure' : `${w[0].toUpperCase()}${w.slice(1).toLowerCase()}`);
/** A reference into another document or a law ("Section 230 of the Communications Act", "page 14 of the Master
 *  Agreement"): not this document's. */
const elsewhere = (after: string) => /^[\s,]{0,3}(?:\S+\s+){0,4}?of\s+(?:the\s+)?(?!this\b)\p{Lu}/u.test(after.slice(0, 60));

/* a sentence about a table ("Table 3 shows the totals") is not its caption */
const SAYS = /^\s+(?:(?:also|below|above|clearly)\s+)?(?:shows?|lists?|gives?|is|are|was|has|summari[sz]es?|presents?|contains?|describes?|compares?|illustrates?|provides?|sets\s+out|explains?|includes?|depicts?|indicates?|reports?)\s/;
const saysOf = (p: { text: string; heading: boolean }, at: number) => !p.heading && SAYS.test(p.text.slice(at));
export function consistency(pages: CheckPage[]): Consistency {
  const findings: Finding[] = [];
  let totals = 0, refs = 0;
  /* totals */
  pages.forEach((p, i) => { for (const tb of p.tables) totals += tableTotals(tb, i + 1, findings); });
  /* dates of one kind */
  const seen = new Map<string, { iso: string; text: string; page: number }[]>();
  pages.forEach((p, i) => {
    for (const para of p.paras) {
      DATE.lastIndex = 0;
      for (let m = DATE.exec(para.text); m; m = DATE.exec(para.text)) {
        const iso = day(m); if (!iso) continue;
        const before = para.text.slice(Math.max(0, m.index - 48), m.index);
        const kind = KIND.find(([, re]) => re.test(before))?.[0]; if (!kind) continue;
        /* only a date of the document itself ("This Agreement is dated", "Effective Date:"), not of another one it names
           ("the Master Agreement dated…", "purchase order 55 was issued on…") or of one party signing */
        const sentence = para.text.slice(0, m.index).split(/[.;!?]\s/).pop() ?? '';
        const own = /\b(?:this|the present)\s+(?:agreement|contract|invoice|document|lease|deed|policy|certificate|letter|amendment|order|notice|report)\b/i.test(sentence)
          || /^\s*(?:effective\s+date|date\s+of\s+issue|issue\s+date|dated|date\s+signed)\s*:/i.test(sentence);
        if (!own) continue;
        const list = seen.get(kind) ?? []; list.push({ iso, text: m[0], page: i + 1 }); seen.set(kind, list);
      }
    }
  });
  let dates = 0;
  for (const [kind, list] of seen) {
    const first = list[0], other = list.find(x => x.iso !== first.iso);
    if (other) findings.push({ id: 'date', level: 'look', page: first.page, page2: other.page, kind, a: first.text, b: other.text });
    else dates++;
  }
  /* references: a page past the end; a table, figure, annex or section the document never names, when it names others
     of that kind (a reference to an annex of a document that has none may well be to another document) */
  const defined = new Map<string, Set<string>>();
  for (const p of pages) for (const para of p.paras) {
    /* (a heading in capitals, "ANNEX B — Terms", names one too) */
    const m = /^\s*(Table|Figure|Fig\.|Annex|Appendix|Schedule|Exhibit|Section|Clause)\s+((?:[A-Z]|\d{1,3})(?:\.\d{1,3})*)\b/i.exec(para.text);
    if (m && !saysOf(para, m[0].length)) { const k = kindOf(m[1]); (defined.get(k) ?? defined.set(k, new Set()).get(k)!).add(m[2].toUpperCase()); }
    /* a numbered heading ("4.2 Payment") is that section */
    const h = para.heading && /^\s*(\d{1,3}(?:\.\d{1,3})*)\.?\s+\S/.exec(para.text);
    if (h) for (const k of ['Section', 'Clause']) (defined.get(k) ?? defined.set(k, new Set()).get(k)!).add(h[1]);
  }
  const said = new Set<string>();
  pages.forEach((p, i) => {
    for (const para of p.paras) {
      PAGE_REF.lastIndex = 0;
      for (let m = PAGE_REF.exec(para.text); m; m = PAGE_REF.exec(para.text)) {
        const n = +m[1];
        if (n < 1 || elsewhere(para.text.slice(m.index + m[0].length))) continue;
        if (n > pages.length) findings.push({ id: 'page', level: 'bad', page: i + 1, n, pages: pages.length }); else refs++;
      }
      LABEL_REF.lastIndex = 0;
      for (let m = LABEL_REF.exec(para.text); m; m = LABEL_REF.exec(para.text)) {
        const k = kindOf(m[1]), names = defined.get(k);
        /* a caption or heading is the thing itself, not a reference to it */
        if (m.index === para.text.search(/\S/) && !saysOf(para, m.index + m[0].length)) continue;
        if (!names?.size || elsewhere(para.text.slice(m.index + m[0].length))) continue;
        const label = `${k} ${m[2]}`;
        if (names.has(m[2].toUpperCase()) || (k === 'Section' || k === 'Clause') && [...names].some(n => n.startsWith(`${m[2]}.`))) { refs++; continue; }
        if (said.has(label)) continue;
        said.add(label);
        findings.push({ id: 'label', level: 'look', page: i + 1, label });
      }
    }
  });
  findings.sort((a, b) => (a.level === b.level ? a.page - b.page : a.level === 'bad' ? -1 : 1));
  return { findings, passed: { totals, dates, refs } };
}

/** A table that runs over a page break is one table: the last table of a page and the first of the next, with the
 *  same number of columns, are joined (so its total, on the second page, is added up over both). */
export function joinBroken(pages: { tables: { rows: string[][]; last: boolean; first: boolean }[] }[]): string[][][][] {
  const out: string[][][][] = pages.map(() => []);
  const cols = (r: string[][]) => Math.max(0, ...r.map(x => x.length));
  /* the table that ended the page before, still open to rows from this one */
  let carry: { page: number; rows: string[][] } | null = null;
  pages.forEach((p, i) => {
    p.tables.forEach((tb, j) => {
      if (j === 0 && tb.first && carry && carry.page === i - 1 && cols(carry.rows) === cols(tb.rows)) {
        /* the second page's rows go with the first page's table; a repeated header row is dropped */
        const head = carry.rows[0]?.join('\u0001'), more = (tb.rows[0]?.join('\u0001') === head ? tb.rows.slice(1) : tb.rows).map(r => [...r]);
        const where = rowPages.get(carry.rows) ?? carry.rows.map(() => carry!.page + 1);
        carry.rows.push(...more);
        rowPages.set(carry.rows, [...where, ...more.map(() => i + 1)]);
        carry = tb.last ? { page: i, rows: carry.rows } : null;
        return;
      }
      const rows = tb.rows.map(r => [...r]);
      out[i].push(rows);
      carry = tb.last ? { page: i, rows } : null;
    });
    if (!p.tables.length) carry = null;
  });
  return out;
}
