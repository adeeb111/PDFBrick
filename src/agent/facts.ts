// What a document says, as facts tied to their labels: "Monthly rent: $1,500" is the field "monthly rent" with the
// value 1,500 dollars, on that page, at that place in the line. Numbers keep their sign and currency and are read in
// any grouping (1,234.56, 1.234,56, 1 234,56, (200.00)). Read by rules, with no model, and kept per file version, so a
// question is a lookup. Ask uses the facts to check answers: a number in an answer must be the value of the field asked
// about, not any number that happens to be in the file (the rent is not the deposit).

/** A value as a document states it. `cur` is the currency as written: a code (CAD, USD, EUR…) or a sign ($, €, £, ৳,
 *  ₹); a bare "$" says only "some dollar", so it matches CAD or USD but CAD never matches USD. */
export type Value =
  | { kind: 'money'; n: number; cur: string }
  | { kind: 'number'; n: number; unit?: string }
  | { kind: 'date'; t: number };

export interface Fact {
  /** the label, as words ("monthly rent") */
  field: string;
  value: Value;
  /** the text of the value as the file has it ("-$200.00") */
  raw: string;
  /** the line or sentence the fact is in, for showing and quoting */
  line: string;
  /** a cell of a table: its row's label and its column's heading ("Income tax", "YTD") */
  table?: { row: string; col: string };
  /** what the sentence makes it depend on ("subject to the landlord's written approval") */
  conditions?: string[];
}

// ---- numbers

const DIGITS = /[0-9]/;
/** A number as a document writes it, with its sign: "1,234.56", "1.234,56", "1 234,56", "1'234.56", "-200", "−200",
 *  "(200.00)" (an accountant's minus). Null when it is not one number. */
export function readNumber(raw: string): number | null {
  let s = raw.trim().replace(/[−‒–]/g, '-');
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1).trim(); }
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1).trim(); }
  if (s.endsWith('-')) { neg = !neg; s = s.slice(0, -1).trim(); }
  s = s.replace(/[\s  ']/g, '');
  if (!s || !DIGITS.test(s) || /[^0-9.,]/.test(s)) return null;
  let n: number;
  const lastDot = s.lastIndexOf('.'), lastComma = s.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    /* both: the last one is the decimal mark */
    n = lastComma > lastDot ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s.replace(/,/g, ''));
  } else if (lastComma >= 0) {
    /* only commas: "1,234" and "1,234,567" group thousands (and "1,23,456" lakhs); "12,5" and "1234,56" are decimals */
    n = /^\d{1,3}(,\d{2,3})+$/.test(s) && !/^\d{1,3},\d{2}$/.test(s) ? Number(s.replace(/,/g, '')) : (s.match(/,/g)!.length === 1 ? Number(s.replace(',', '.')) : NaN);
  } else if (lastDot >= 0) {
    /* only dots: "1.234.567" groups thousands; "1.234" is a decimal unless a currency says otherwise (see moneyIn) */
    n = /^\d{1,3}(\.\d{3}){2,}$/.test(s) ? Number(s.replace(/\./g, '')) : Number(s);
  } else n = Number(s);
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

const CODES = 'USD|CAD|EUR|GBP|BDT|INR|AUD|NZD|JPY|CNY|CHF|SEK|NOK|DKK|PKR|AED|SAR|SGD|HKD|MXN|BRL|ZAR';
const SIGN_CUR = String.raw`US\$|C\$|CA\$|A\$|NZ\$|HK\$|S\$|R\$|[$€£৳₹¥]|Tk\.?|Rs\.?`;
/* (a space groups thousands only between groups of three: "1 234,56", never "20, 1") */
const NUM = String.raw`\(?[-−]?\s?(?:\d{1,3}(?:[ \u00a0\u202f']\d{3})+(?:[.,]\d+)?|\d[\d,.]*\d|\d)(?:\)|-)?`;
/* a figure, a currency before or after it, and a minus or brackets around either */
const MONEY = new RegExp(String.raw`(\(?[-−]?\s?)(${SIGN_CUR}|\b(?:${CODES})\b)\s?(${NUM})|(${NUM})\s?(${SIGN_CUR}|\b(?:${CODES})\b)`, 'gi');
const CUR_NAME: Record<string, string> = { 'us$': 'USD', 'c$': 'CAD', 'ca$': 'CAD', 'a$': 'AUD', 'nz$': 'NZD', 'hk$': 'HKD', 's$': 'SGD', 'r$': 'BRL', tk: 'BDT', 'tk.': 'BDT', '৳': 'BDT', rs: 'INR', 'rs.': 'INR', '₹': 'INR', '€': 'EUR', '£': 'GBP', '¥': '¥' };
const curOf = (c: string) => { const k = c.toLowerCase(); return CUR_NAME[k] ?? (/^[a-z]{3}$/i.test(c) ? c.toUpperCase() : c); };

/** The amounts of money in a text, with sign and currency, and where each is. */
export function moneyIn(text: string): { n: number; cur: string; raw: string; at: number; end: number }[] {
  const out: { n: number; cur: string; raw: string; at: number; end: number }[] = [];
  for (const m of text.matchAll(MONEY)) {
    const lead = m[1] ?? '', cur = curOf(m[2] ?? m[5]), fig = (m[3] ?? m[4]).trim();
    /* "-$200", "($200.00)", "$-200", "200.00-": the sign may be on either side of the currency */
    const neg = /[-−]/.test(lead) || (/\(/.test(lead) && /\)\s*$/.test(fig));
    let figure = fig.replace(/^\(|\)$/g, '');
    /* "1.234 €" or "EUR 1.234": a currency says a dot of three digits groups thousands */
    if (/^\d{1,3}\.\d{3}$/.test(figure)) figure = figure.replace('.', '');
    const v = readNumber(figure);
    if (v === null) continue;
    const at = m.index! + (m[0].length - m[0].trimStart().length);
    out.push({ n: neg && v > 0 ? -v : v, cur, raw: m[0].trim(), at, end: m.index! + m[0].length });
  }
  return out;
}

/** The plain numbers in a text that are not money, dates or parts of names ("INV-10", "Q3"), with their sign. */
export function numbersIn(text: string): { n: number; raw: string; at: number }[] {
  const money = moneyIn(text), out: { n: number; raw: string; at: number }[] = [];
  for (const m of text.matchAll(/(?<![\p{L}\d/.-])\(?[-−]?\d[\d,.  ']*\d?\)?(?![\p{L}\d/-])/gu)) {
    const at = m.index!, end = at + m[0].length;
    if (money.some(x => at < x.end && end > x.at)) continue;
    const raw = m[0].replace(/[.,]+$/, ''), v = readNumber(raw);
    if (v !== null) out.push({ n: v, raw, at });
  }
  return out;
}

// ---- labels

const LABEL_STOP = new Set(('a an the of for to and or in on at by with from is are was were be been this that these those your my our their its his her it ' +
  'per each').split(' '));
/** The words of a label or a question as they are compared: lower case, plurals and stop words dropped. */
export function fieldWords(s: string): string[] {
  return s.toLowerCase().normalize('NFKC').split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1 && !/^\d+$/.test(w) && !LABEL_STOP.has(w)).map(w => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}
/** Words that say how a value relates ("rent is $1,500", "terminates on June 30"), between a label and its value. */
const LINK = String.raw`\s*(?:[:=\t|]|\s-\s|\s{2,}|\s+(?:is|are|was|were|of|shall be|will be|amounts? to|comes? to|totals?|equals?|on|by|until|due)\b)\s*`;
const VERB = String.raw`(?:ends?|ended|expires?|expired|starts?|started|begins?|began|terminates?|terminated|dated|signed|effective|costs?|owes?|owed|paid|pays)`;
const LABEL = String.raw`((?:[\p{L}][\p{L}\p{N}'’&/.-]*\s+){0,4}[\p{L}][\p{L}\p{N}'’&/.-]*)`;

/** Splits text into lines and sentences: a label and its value are in one of them. */
function piecesOf(text: string): { s: string; at: number }[] {
  const out: { s: string; at: number }[] = [];
  /* (a sentence ends at ". " before a capital or the end, not inside "1.5" or "No. 4") */
  const re = /[^\n.;!?]*(?:\.(?=\d)|\.(?=\s*[a-z(])|[^\n.;!?])*(?:[.;!?](?=\s|$)|\n|$)/g;
  for (const m of text.matchAll(re)) { if (m[0].trim()) out.push({ s: m[0], at: m.index! }); if (m[0] === '') re.lastIndex++; }
  return out;
}

/** The facts in a text: each value with the label in front of it. Values with no label are left out (they are still
 *  numbers in the file, and the number check still sees them). */
export function factsIn(text: string, now = Date.now()): Fact[] {
  const out: Fact[] = [];
  for (const { s } of piecesOf(text.slice(0, 200_000))) {
    const vals: { v: Value; raw: string; at: number }[] = [
      ...moneyIn(s).map(m => ({ v: { kind: 'money' as const, n: m.n, cur: m.cur }, raw: m.raw, at: m.at })),
      ...datesWithPlace(s, now).map(d => ({ v: { kind: 'date' as const, t: d.t }, raw: d.raw, at: d.at })),
    ];
    const taken = (at: number) => vals.some(x => at >= x.at && at < x.at + x.raw.length);
    for (const n of numbersIn(s)) if (!taken(n.at) && !/^(19|20)\d{2}$/.test(n.raw)) vals.push({ v: { kind: 'number', n: n.n, unit: unitAfter(s, n.at + n.raw.length) }, raw: n.raw, at: n.at });
    vals.sort((a, b) => a.at - b.at);
    let from = 0;
    for (const x of vals) {
      /* the label is the words just before the value, after the previous value: "Monthly rent: $1,500. Deposit: $500" */
      const before = s.slice(from, x.at);
      /* "The lease ends June 30, 2028": a label that ends in a verb needs no word between it and its value */
      const m = new RegExp(`${LABEL}${LINK}$`, 'u').exec(before) ?? new RegExp(`${LABEL}(?<=\\b${VERB})\\s+$`, 'iu').exec(before);
      from = x.at + x.raw.length;
      if (!m) continue;
      const words = fieldWords(m[1]);
      if (!words.length) continue;
      const conditions = conditionsIn(s);
      out.push({ field: words.join(' '), value: x.v, raw: x.raw, line: s.trim().slice(0, 400), ...(conditions.length ? { conditions } : {}) });
    }
  }
  /* a table's cells, which have no label right before them: row label + column heading */
  const cells = tableFacts(text.slice(0, 200_000));
  return cells.length ? [...out.filter(f => !cells.some(c => c.raw === f.raw && c.line === f.line)), ...cells] : out;
}

// ---- tables

/* a value token: an amount with or without its currency, a plain number, a percentage */
const VALUE_TOKEN = /^[(−-]?(?:US\$|C\$|CA\$|[$€£৳₹¥])?[(−-]?\d[\d,.']*\)?%?-?$/;
const CODE_TOKEN = new RegExp(`^(?:${CODES})$`, 'i');
/** The cells of tables in text whose line breaks are gone, as PDF pages are indexed: a heading row, then rows of a label
 *  and the same number of values ("Description Current YTD Gross pay $3,200 $64,000 Income tax $650 $13,000…"). Each
 *  cell becomes a fact: field = row label + column heading ("income tax ytd"). Rows need the same count of values (2 or
 *  more), at least two rows, and labels of 1 to 5 words. */
export function tableFacts(text: string): Fact[] {
  const toks: { s: string; val: boolean }[] = [];
  /* a date is one word and never a cell ("March 15, 2026." is not two values) */
  const raw = text.replace(DATE, d => d.replace(/\s+/g, '\u2060')).split(/\s+/).filter(Boolean);
  for (let i = 0; i < raw.length; i++) {
    const w = raw[i];
    /* "CAD 750.00" is one value */
    if (CODE_TOKEN.test(w) && i + 1 < raw.length && VALUE_TOKEN.test(raw[i + 1])) { toks.push({ s: `${w} ${raw[i + 1]}`, val: true }); i++; continue; }
    /* (a number that ends a sentence or a clause, "15," or "2026.", is prose) */
    toks.push({ s: w.replace(/\u2060/g, ' '), val: VALUE_TOKEN.test(w) && /\d/.test(w) && !/[,.]$/.test(w) && !/^(19|20)\d{2}$/.test(w) });
  }
  /* groups of words then values */
  const groups: { words: string[]; vals: string[]; at: number }[] = [];
  for (let i = 0; i < toks.length;) {
    const words: string[] = [], vals: string[] = [], at = i;
    while (i < toks.length && !toks[i].val) words.push(toks[i++].s);
    while (i < toks.length && toks[i].val) vals.push(toks[i++].s);
    groups.push({ words, vals, at });
  }
  const out: Fact[] = [];
  for (let g = 0; g < groups.length; g++) {
    const k = groups[g].vals.length;
    if (k < 2) continue;
    /* a run of rows with k values each and short labels */
    let end = g;
    while (end + 1 < groups.length && groups[end + 1].vals.length === k && groups[end + 1].words.length >= 1 && groups[end + 1].words.length <= 5) end++;
    if (end === g) continue;
    const labelLen = Math.max(1, Math.min(5, Math.round(groups.slice(g + 1, end + 1).reduce((n, x) => n + x.words.length, 0) / (end - g))));
    const first = groups[g].words, label0 = first.slice(-labelLen), head = first.slice(0, -labelLen);
    /* the column headings are the k words before the first row's label (a heading row) */
    if (head.length < k) { g = end; continue; }
    const cols = head.slice(-k).map(c => c.replace(/[:|]+$/, ''));
    const rows = [{ label: label0, vals: groups[g].vals }, ...groups.slice(g + 1, end + 1).map(x => ({ label: x.words, vals: x.vals }))];
    const line = [...head.slice(-k - 1), ...rows.flatMap(r => [...r.label, ...r.vals])].join(' ').slice(0, 400);
    for (const r of rows) {
      const row = r.label.join(' ').replace(/[:|]+$/, '');
      r.vals.forEach((v, j) => {
        const m = moneyIn(v)[0], n = m ? null : readNumber(v.replace(/%$/, ''));
        const value: Value | null = m ? { kind: 'money', n: m.n, cur: m.cur } : n !== null ? { kind: 'number', n, unit: v.endsWith('%') ? '%' : undefined } : null;
        if (value) out.push({ field: [...fieldWords(row), ...fieldWords(cols[j])].join(' '), value, raw: v, line, table: { row, col: cols[j] } });
      });
    }
    g = end;
  }
  return out;
}
const unitAfter = (s: string, end: number) => /^\s?(%|percent|pages?|days?|months?|years?|hours?|minutes?|kg|g|lb|km|m|cm|mm|ft|gb|mb|kb|tb|units?|pcs|items?)\b/i.exec(s.slice(end))?.[1]?.toLowerCase();

/* dates and where they are, in the same forms when.ts reads */
const MONTHS = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const DATE = new RegExp(String.raw`\b(?:(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})[./](\d{1,2})[./](\d{4})|(${MONTHS})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})|(\d{1,2})(?:st|nd|rd|th)?\s+(${MONTHS})\.?,?\s+(\d{4}))\b`, 'gi');
const MONTH_NO = (m: string) => ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m.slice(0, 3).toLowerCase());
function datesWithPlace(s: string, _now: number): { t: number; raw: string; at: number }[] {
  const out: { t: number; raw: string; at: number }[] = [];
  for (const m of s.matchAll(DATE)) {
    let y: number, mo: number, d: number;
    if (m[1]) { y = +m[1]; mo = +m[2] - 1; d = +m[3]; }
    else if (m[6]) {
      /* day first, as most of the world writes it, unless the first number cannot be a day of the month (13 and over) */
      const a = +m[4], b = +m[5];
      [d, mo] = a > 12 || b <= 12 ? [a, b - 1] : [b, a - 1]; y = +m[6];
    } else if (m[7]) { mo = MONTH_NO(m[7]); d = +m[8]; y = +m[9]; }
    else { d = +m[10]; mo = MONTH_NO(m[11]); y = +m[12]; }
    if (mo < 0 || mo > 11 || d < 1 || d > 31) continue;
    out.push({ t: Date.UTC(y, mo, d), raw: m[0], at: m.index! });
  }
  return out;
}

/** The numbers and amounts in a text that another version of it must keep (dates count as their numbers, so "June 30,
 *  2028" and "30 juin 2028" agree). What changed between two versions: in one and not the other, each as written. */
export function numbersChanged(before: string, after: string): { gone: string[]; added: string[] } {
  const all = (s: string) => [...moneyIn(s).map(m => ({ n: m.n, raw: m.raw })), ...numbersIn(s)].map(x => ({ k: (Math.round(x.n * 100) / 100).toString(), raw: x.raw }));
  const a = all(before), b = all(after), left = [...b];
  const gone: string[] = [];
  for (const x of a) { const i = left.findIndex(y => y.k === x.k); if (i >= 0) left.splice(i, 1); else gone.push(x.raw); }
  return { gone, added: left.map(x => x.raw) };
}

// ---- per file, per version

const cache = new Map<string, Fact[]>();
/** The facts of one passage of a file, read once per version of it (path, date changed, size of the text). */
export function factsOfText(key: string, text: string): Fact[] {
  /* (by the text itself, not its length: an edit that keeps the length still reads anew) */
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  const k = `${key}\u0000${text.length}\u0000${(h >>> 0).toString(36)}`;
  const had = cache.get(k);
  if (had) return had;
  const f = factsIn(text);
  if (cache.size > 20_000) cache.clear();
  cache.set(k, f);
  return f;
}

// ---- questions and answers

/** How well a fact's label fits what a question asks for (0: not at all, 1: every word of the label is asked). */
export function fieldFit(question: string, f: Fact): number {
  const q = new Set(fieldWords(question)), w = f.field.split(' ');
  /* the words people say for common column headings */
  if (/\b(this year|so far this year|year to date|to date|so far)\b/i.test(question)) q.add('ytd');
  if (/\b(this (month|period|pay|paycheque|paycheck|payslip)|current|last pay)\b/i.test(question)) q.add('current');
  const hit = w.filter(x => q.has(x) || [...q].some(y => y.length >= 5 && x.length >= 5 && (y.startsWith(x.slice(0, 5)) || x.startsWith(y.slice(0, 5))))).length;
  return hit / w.length;
}

/** Two values are the same: equal amounts in currencies that can be the same (a bare "$" can be CAD or USD; CAD is not
 *  USD), equal numbers with the same unit, the same day. */
export function sameValue(a: Value, b: Value): boolean {
  if (a.kind === 'date' || b.kind === 'date') return a.kind === 'date' && b.kind === 'date' && a.t === b.t;
  const an = a.n, bn = b.n;
  if (Math.abs(an - bn) > 0.005) return false;
  if (a.kind === 'money' && b.kind === 'money') return curFits(a.cur, b.cur);
  return true;
}
const DOLLARS = new Set(['$', 'USD', 'CAD', 'AUD', 'NZD', 'HKD', 'SGD']);
export const curFits = (a: string, b: string) => a === b || (a === '$' && DOLLARS.has(b)) || (b === '$' && DOLLARS.has(a)) || ((a === '¥') !== (b === '¥') && /^(JPY|CNY|¥)$/.test(a) && /^(JPY|CNY|¥)$/.test(b));

/** The values said in a text (an answer), each as money, a number or a date. */
export function valuesIn(text: string): { v: Value; raw: string }[] {
  const money = moneyIn(text).map(m => ({ v: { kind: 'money' as const, n: m.n, cur: m.cur }, raw: m.raw, at: m.at, end: m.end }));
  const dates = datesWithPlace(text, Date.now()).map(d => ({ v: { kind: 'date' as const, t: d.t }, raw: d.raw, at: d.at, end: d.at + d.raw.length }));
  const taken = (at: number) => [...money, ...dates].some(x => at >= x.at && at < x.end);
  const nums = numbersIn(text).filter(n => !taken(n.at)).map(n => ({ v: { kind: 'number' as const, n: n.n }, raw: n.raw }));
  return [...money, ...dates, ...nums];
}

// ---- conditions

/* the words that make a statement hold only sometimes: what follows them is its condition */
const CONDITION = /\b(subject to|unless|if|except(?: for| that| when| where)?|only if|only when|provided that|providing that|on condition that|as long as|so long as|if and only if|without|but not|not including|excluding|other than|until|before|after approval|with the (?:prior )?(?:written )?(?:consent|approval)|requires?|required)\b([^.;!?\n]{0,80})/gi;
/** The conditions a sentence puts on itself ("subject to the landlord's written approval"), each as its words. */
export function conditionsIn(sentence: string): string[] {
  return [...sentence.matchAll(CONDITION)].map(m => `${m[1]}${m[2]}`.trim().replace(/[,\s]+$/, ''));
}
const CONTENT_STOP = new Set('the a an of to and or in on at by for with is are was were be been may can shall will must you your i my we our it its this that these those has have had do does yes no not'.split(' '));
const contentWords = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2 && !CONTENT_STOP.has(w));
/** A condition of the cited sentence that an answer leaves out: the answer restates the sentence (most of its words) but
 *  none of the condition's words. "You can terminate with 60 days' notice" drops "subject to the landlord's approval". */
export function droppedCondition(answer: string, cited: string[]): string | null {
  const said = new Set(contentWords(answer));
  if (!said.size) return null;
  for (const t of cited) for (const s of t.split(/(?<=[.;!?])\s+|\n/)) {
    const conds = conditionsIn(s);
    if (!conds.length) continue;
    const words = contentWords(s), shared = words.filter(w => said.has(w)).length;
    /* (the answer is about this sentence: three of its words, or most of the answer's) */
    if (shared < 3 && shared < said.size * 0.6) continue;
    for (const c of conds) {
      const cw = contentWords(c);
      if (cw.length && !cw.some(w => said.has(w))) return c;
    }
  }
  return null;
}

/** Whether an answer's values are the ones the files give for what was asked. Each value must be in a cited passage
 *  with its sign and currency; and when a cited passage labels a value for what was asked ("monthly rent"), a value of
 *  that kind in the answer must be that one, not another field's ("security deposit"). `why` says what failed. */
export function factCheck(question: string, answer: string, cited: string[], /** "2 invoices": counts of sources */ sources = cited.length): { ok: boolean; why?: string } {
  /* a condition the files put on what the answer says, and the answer leaves out, makes it say something else */
  const dropped = droppedCondition(answer, cited);
  if (dropped) return { ok: false, why: `the file says "${dropped}", and the answer leaves it out` };
  const said = valuesIn(answer);
  if (!said.length) return { ok: true };
  const theirs = cited.flatMap(t => valuesIn(t).map(x => x.v));
  /* a plain number may be part of a date or a name in the file ("2028" of "June 30, 2028", "3" of "Clause 3") */
  const digits = new Set(cited.flatMap(t => (t.match(/\d+(?:[.,]\d+)*/g) ?? []).flatMap(x => [x, ...x.split(/[.,]/)]).map(x => String(Number(x.replace(/,/g, ''))))));
  const facts = cited.flatMap(t => factsIn(t));
  const asked = facts.map(f => ({ f, fit: fieldFit(question, f) })).filter(x => x.fit > 0);
  const best = asked.length ? Math.max(...asked.map(x => x.fit)) : 0;
  const forIt = asked.filter(x => x.fit === best && best >= 0.5).map(x => x.f);
  for (const { v, raw } of said) {
    /* "2 invoices": the model's own count of its sources */
    if (v.kind === 'number' && Number.isInteger(v.n) && v.n >= 0 && v.n <= sources && new RegExp(`\\b${v.n}\\s+(files?|documents?|invoices?|contracts?|receipts?|sources?|passages?|of them)\\b`, 'i').test(answer)) continue;
    /* (a plain number in an answer may be written as money in the file: "1,500" for "$1,500") */
    const inFiles = theirs.some(t => sameValue(v, t) || (v.kind === 'number' && t.kind === 'money' && Math.abs(t.n - v.n) < 0.005));
    if (!inFiles && !(v.kind === 'number' && v.n >= 0 && digits.has(String(v.n)))) return { ok: false, why: `${raw} is not in the cited lines` };
    const ofKind = forIt.filter(f => f.value.kind === v.kind || (v.kind === 'number' && f.value.kind === 'money'));
    if (ofKind.length && !ofKind.some(f => sameValue(v, f.value) || (v.kind === 'number' && f.value.kind === 'money' && Math.abs(f.value.n - v.n) < 0.005))) {
      const owner = facts.find(f => sameValue(v, f.value) || (v.kind === 'number' && f.value.kind === 'money' && Math.abs(f.value.n - v.n) < 0.005));
      return { ok: false, why: owner ? `${raw} is the ${owner.field}, not the ${ofKind[0].field}` : `${raw} is not the ${ofKind[0].field}` };
    }
  }
  return { ok: true };
}

/** The values the passages give for what a question asks, by field, with the passage each is in. Two different values
 *  for one field disagree, in one file or in two; equal values agree. */
export function conflict(question: string, lines: { text: string; path: string }[]): { field: string; values: { raw: string; path: string }[] } | null {
  const found: { f: Fact; path: string; fit: number }[] = [];
  for (const l of lines) for (const f of factsIn(l.text)) { const fit = fieldFit(question, f); if (fit >= 0.5) found.push({ f, path: l.path, fit }); }
  if (found.length < 2) return null;
  /* the best-fitting field, and only values of one kind (a lease's end date and its rent are not two answers) */
  const best = Math.max(...found.map(x => x.fit));
  const top = found.filter(x => x.fit === best);
  const kind = top[0].f.value.kind, same = top.filter(x => x.f.value.kind === kind);
  const groups: { v: Value; raw: string; path: string }[] = [];
  for (const x of same) if (!groups.some(g => sameValue(g.v, x.f.value))) groups.push({ v: x.f.value, raw: x.f.raw, path: x.path });
  return groups.length >= 2 ? { field: same[0].f.field, values: groups.map(g => ({ raw: g.raw, path: g.path })) } : null;
}
