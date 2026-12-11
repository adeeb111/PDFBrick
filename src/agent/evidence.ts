// How far an answer can be trusted, worked out by checks, never by what a model says of itself:
//  verified: the lines are the files' own words, or a model's words whose every sentence is in its sources;
//  inferred: a model's own wording, whose numbers and quotes were all found in its sources;
//  closest: the files' own words, but a word of the question is in none of them, so the line may not answer it;
//  contradictory: two files give different values (dates, amounts, numbers) for what was asked;
//  (and, as a reply of its own, "not in your files").
// The checks themselves are listed under the answer, each passed or not.
import { datesIn } from './when';
import { conflict, curFits, factsIn, fieldFit, moneyIn, readNumber } from './facts';

export type State = 'verified' | 'inferred' | 'closest' | 'contradictory';
export interface Check { label: string; ok: boolean }

const flat = (s: string) => s.toLowerCase().replace(/[“”"'‘’]/g, '').replace(/\s+/g, ' ').trim();

// ---- the values the contradiction check compares, when the lines do not label them (facts.ts reads those)

/* "$1.5k", "$2bn", "₹5 lakh", "2 dozen": what a figure is multiplied by */
const MAGS: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9, t: 1e12, tn: 1e12, trillion: 1e12, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7, dozen: 12 };
const MAG_INNER = String.raw`(?:k|mn|bn|tn|m|b|t)(?![\p{L}\d])|\s(?:thousand|million|billion|trillion|lakhs?|lacs?|crores?)\b`;
const MAG_MONEY = new RegExp(`^(?:${MAG_INNER})`, 'iu');
const times = (g: string | undefined) => MAGS[(g ?? '').trim().toLowerCase()] ?? 1;
/* the currencies facts.ts does not read yet, so the check still sees them (add one: a code, a sign or a word) */
const MORE_CODES = ('KRW CZK HUF PLN ILS THB MYR IDR PHP TRY RUB UAH RON QAR KWD EGP NGN KES VND NPR KZT GEL AZN ISK HRK BAM RSD MKD ' +
  'ALL MDL BYN AMD UZS KGS TJS TMT MNT LAK BND TWD MOP LKR MMK BTN MVR KHR AFN IQD SYP LBP JOD OMR YER MAD TND DZD LYD SDG ETB UGX ' +
  'TZS ZMW BWP MZN AOA CDF RWF SOS ERN DJF BIF GHS XOF XAF FJD PGK SBD TOP WST VUV XPF XCD BBD BMD BZD GYD JMD TTD AWG ANG SRD ARS ' +
  'BGN BHD BOB BSD CLP COP CRC CUP CVE DOP GIP GMD GNF GTQ HNL HTG IRR KMF KPW LRD LSL MGA MRU MUR MWK NAD NIO PAB PEN PYG SCR SHP ' +
  'SLE SLL SSP STN SZL UYU VED VES ZWL ZWG ZIG CHE CHW FKP JEP GGP IMP KYD SVC BOV COU MXV UYI USN USS CLF XDR').split(' ');
const MORE_SIGNS: Record<string, string> = { '₩': 'KRW', '₽': 'RUB', '₺': 'TRY', '₴': 'UAH', '₱': 'PHP', '₫': 'VND', '₪': 'ILS', '₸': 'KZT', '₾': 'GEL', '₼': 'AZN', '₡': 'CRC', '₲': 'PYG', '₵': 'GHS', '₦': 'NGN', '₨': '₨', '៛': 'KHR', '₮': 'MNT', '₭': 'LAK', '฿': 'THB', '₿': 'BTC', '₤': '₤', '₣': '₣', '₧': 'ESP', 'ƒ': 'ƒ', kr: 'kr', 'zł': 'PLN', 'kč': 'CZK', lei: 'RON', Ft: 'HUF', 'Fr.': 'CHF' };
/* written after the figure ("500 dollars", "1 crore rupees") */
const CUR_WORDS: Record<string, string> = { dollar: '$', buck: '$', euro: 'EUR', sterling: 'GBP', 'pounds sterling': 'GBP', rupee: 'INR', taka: 'BDT', yen: 'JPY', yuan: 'CNY', renminbi: 'CNY', peso: 'peso', franc: 'franc', rand: 'ZAR', reais: 'BRL', ruble: 'RUB', rouble: 'RUB', lira: 'lira', lire: 'lira', dirham: 'dirham', riyal: 'riyal', rial: 'rial', dinar: 'dinar', shilling: 'shilling', naira: 'NGN', cedi: 'GHS', kwacha: 'kwacha', baht: 'THB', ringgit: 'MYR', rupiah: 'IDR', dong: 'VND', zloty: 'PLN', 'złoty': 'PLN', forint: 'HUF', krona: 'SEK', kronor: 'SEK', krone: 'krone', kroner: 'krone', hryvnia: 'UAH', tenge: 'KZT', lev: 'BGN', leva: 'BGN', kuna: 'HRK' };
const NUM = String.raw`(?:\d{1,3}(?:[   ']\d{3})+(?:[.,]\d+)?|\d[\d,.]*\d|\d)`;
/* (a sign that is a word, "kr" or "lei", only as a word of its own) */
const SIGNS = Object.keys(MORE_SIGNS).map(k => `${/^[a-z]/i.test(k) ? '\\b' : ''}${k.replace(/[.$]/g, '\\$&')}${/[a-z]$/i.test(k) ? '\\b' : ''}`).join('|');
const WORDS = Object.keys(CUR_WORDS).map(w => (w.endsWith('s') || /^(taka|yen|yuan|renminbi|rand|reais|naira|baht|ringgit|rupiah|dong|tenge|kwacha|leva|lire|kronor|kroner)$/.test(w) ? w : `${w}s?`)).join('|');
const CODE_RE = `\\b(?:${MORE_CODES.join('|')})\\b`;
const MORE_MONEY = new RegExp(String.raw`(?<lead>\(?[-−]?\s?)(?:(?<code1>${CODE_RE})|(?<sign1>${SIGNS}))\s?(?<num1>${NUM})(?<mag1>${MAG_INNER})?(?<close>\)?)|(?<num2>${NUM})(?<mag2>${MAG_INNER})?\s?(?:(?<code2>${CODE_RE})|(?<sign2>${SIGNS})|\b(?<word>${WORDS})\b)`, 'giu');
const curWord = (w: string) => { const k = w.toLowerCase(); return CUR_WORDS[k] ?? CUR_WORDS[k.replace(/s$/, '')] ?? k; };
/** Amounts of money in a line, each with its currency and sign ("-$500" is not "$500", "€500" is not "$500"). */
export function money(s: string): { n: number; cur: string }[] {
  const out: { n: number; cur: string; at: number; end: number }[] = [];
  for (const m of moneyIn(s)) {
    /* "$1.5k", "$2 bn" */
    const g = MAG_MONEY.exec(s.slice(m.end))?.[0];
    out.push({ n: m.n * times(g), cur: m.cur, at: m.at, end: m.end + (g?.length ?? 0) });
  }
  for (const m of s.matchAll(MORE_MONEY)) {
    const at = m.index!, end = at + m[0].length, x = m.groups!;
    if (out.some(o => at < o.end && end > o.at)) continue;
    const code = x.code1 ?? x.code2, sign = x.sign1 ?? x.sign2;
    /* codes that are words too ("ALL", "TOP") only in capitals; "Ft" (forint) and "Fr." (franc) only as written, "ft" is feet */
    if (code && code !== code.toUpperCase()) continue;
    if (sign && /^(ft|fr\.)$/i.test(sign) && sign !== 'Ft' && sign !== 'Fr.') continue;
    const fig = x.num1 ?? x.num2, v = readNumber(/^\d{1,3}\.\d{3}$/.test(fig) ? fig.replace('.', '') : fig);
    if (v === null) continue;
    const neg = /[-−]/.test(x.lead ?? '') || (/\(/.test(x.lead ?? '') && x.close === ')');
    const cur = code ? code.toUpperCase() : sign ? MORE_SIGNS[sign] ?? MORE_SIGNS[sign.toLowerCase()] ?? sign : curWord(x.word!);
    out.push({ n: (neg ? -1 : 1) * v * times(x.mag1 ?? x.mag2), cur, at, end });
  }
  return out.map(({ n, cur }) => ({ n: Math.round(n * 100) / 100, cur }));
}

/* the things a count counts (add one to the list: one per space, as written in the singular) */
const COUNT_NOUNS = new Set(('day week month year hour minute second time people person employee page item percent % ' +
  'invoice copy unit file document order ticket box contract receipt letter word line row entry record customer student child member photo email ' +
  'book chapter section paragraph sentence table figure question answer room seat car house bag bottle appointment call visit meeting event task job project ' +
  'user client patient guest voter follower subscriber flight train error issue problem shop store school bank office team group family dog cat tree flower ' +
  'folder link image video song teacher worker delivery lesson class course exam chart message note comment review rating star point goal report form application ' +
  'shipment vehicle device track album playlist mile kilometre kilometer km metre meter kilogram kg gram litre liter mile man woman boy girl adult baby signature ' +
  'stamp label tag cell field warning fault defect bug incident case claim policy account card key code password directory edition volume dollar euro pound ' +
  'share vote night step kilo tonne ton lb').split(' '));
/* the words that stand for one of them: plurals and short forms */
const NOUN_OF: Record<string, string> = { people: 'person', persons: 'person', men: 'man', women: 'woman', children: 'child', percent: '%', 'per cent': '%', pct: '%',
  mins: 'minute', min: 'minute', secs: 'second', sec: 'second', hrs: 'hour', hr: 'hour', yrs: 'year', yr: 'year', kilograms: 'kg', kilogram: 'kg', kilos: 'kg', kilo: 'kg', kgs: 'kg',
  kilometres: 'km', kilometre: 'km', kilometers: 'km', kilometer: 'km', kms: 'km', metres: 'metre', meters: 'metre', meter: 'metre', litres: 'litre', liters: 'litre', liter: 'litre',
  lbs: 'lb', tons: 'tonne', ton: 'tonne', tonnes: 'tonne', times: 'time', grams: 'gram' };
const one = (w: string) => { const x = w.toLowerCase(); if (NOUN_OF[x]) return NOUN_OF[x]; for (const c of [x, x.replace(/ies$/, 'y'), x.replace(/(?<=(?:x|ch|sh|ss|s))es$/, ''), x.replace(/s$/, '')]) if (COUNT_NOUNS.has(c)) return c; return null; };
/* numbers written as words ("three pages", "twenty-five people", "a dozen copies") */
const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function wordNumber(w: string): number | null {
  const x = w.toLowerCase();
  if (x === 'a dozen' || x === 'dozen') return 12;
  if (SMALL.includes(x)) return SMALL.indexOf(x);
  const [t, u] = x.split(/[-\s]/);
  if (!TENS.includes(t) || !t) return null;
  return TENS.indexOf(t) * 10 + (u ? (SMALL.indexOf(u) > 0 && SMALL.indexOf(u) < 10 ? SMALL.indexOf(u) : NaN) : 0);
}
/* (longest first, so "fourteen" is not read as "four") */
const SPELLED = `(?:(?:${TENS.filter(Boolean).join('|')})(?:[-\\s](?:${SMALL.slice(1, 10).join('|')}))?|${[...SMALL].sort((a, b) => b.length - a.length).join('|')}|a dozen)`;
const COUNT = new RegExp(String.raw`(?<![\p{L}\d.,])(${NUM}(?:\.\d+)?|${SPELLED})(?:(k|bn|mn)(?![\p{L}\d])|\s(thousand|million|billion|trillion|dozen|lakhs?|crores?)\b)?\s*(%|per cent|[\p{L}]+)`, 'giu');
/** Counts in a line ("12 invoices", "50%", "30 minutes", "10kg", "three pages", "1.5k pages"), each a number and what it counts. */
export function counts(s: string): { n: number; of: string }[] {
  const out: { n: number; of: string }[] = [];
  /* (money is not a count: its figures are taken out first) */
  let t = s;
  for (const m of [...moneyIn(s)].reverse()) t = `${t.slice(0, m.at)}${' '.repeat(m.end - m.at)}${t.slice(m.end)}`;
  for (const m of t.matchAll(COUNT)) {
    const of = one(m[4]);
    if (!of) continue;
    /* a space between the figure and the unit is needed for a word, not for "50%" or "10kg" */
    const n0 = /^\d/.test(m[1]) ? readNumber(m[1].replace(/[   ']/g, '')) : wordNumber(m[1]);
    if (n0 === null || Number.isNaN(n0)) continue;
    const times = MAGS[(m[2] ?? m[3] ?? '').toLowerCase()] ?? 1;
    out.push({ n: Math.round(n0 * times * 1000) / 1000, of });
  }
  return out;
}

/* what a question asks for, by its words (add a word to a list; plurals are read too). A question asking for an amount or
   a date gets "not found" when the lines give none (chat.ts), so a word that also names a thing to do or read about
   ("how do I claim an expense", "the refund policy") counts only when the question asks for its amount: "what is the
   balance?", "what did Acme bill us?", "how much is the deposit for March?". A word with another everyday sense is not
   here at all ("interest", "benefit", "margin", "what time") */
const DATE_WORDS = ['when', 'what date', 'which date', 'deadline', 'until when', 'expire', 'expires', 'expired', 'expiry', 'anniversary', 'birthday', 'what year', 'which year', 'date of birth'];
const MONEY_WORDS = ['how much', 'cost', 'price', 'amount', 'total', 'rent', 'fee', 'pay', 'paid', 'salary', 'charge'];
/* (what was billed, spent or owed is an amount whatever follows: "what do we owe Acme") */
const MONEY_DONE = ['bill', 'billed', 'spend', 'spent', 'owe', 'owed', 'owing', 'charged'];
const MONEY_ASKED = ['balance', 'revenue', 'income', 'earnings', 'profit', 'expense', 'deposit', 'refund', 'tax', 'debt',
  'loan', 'payment', 'repayment', 'wage', 'commission', 'bonus', 'pension', 'dividend', 'discount', 'surcharge', 'gratuity', 'fare', 'tuition', 'dues', 'penalty', 'fines', 'payout',
  'reimbursement', 'stipend', 'allowance', 'deductible', 'copay', 'toll', 'levy', 'donation', 'savings', 'payable', 'receivable', 'arrears', 'tariff', 'royalty', 'installment', 'instalment',
  'budget', 'valuation', 'chargeback', 'rebate', 'remittance', 'disbursement', 'expenditure', 'proceeds', 'turnover', 'honorarium', 'retainer', 'cashback', 'overpayment', 'underpayment',
  'shortfall', 'deficit', 'surplus', 'payroll', 'subsidy', 'bursary', 'scholarship', 'annuity', 'severance', 'alimony', 'postage', 'excise', 'tithe', 'child support', 'down payment',
  'compensation', 'winnings', 'takings', 'overcharge', 'undercharge', 'ransom', 'settlement'];
const COUNT_WORDS = ['how many', 'number of', 'how long'];
/* a word and its plural: "fee", "fees"; "penalty", "penalties"; "salary", "salaries" */
const alts = (ws: string[]) => ws.map(w => (/[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}(?:y|ies)` : `${w}(?:s|es)?`)).join('|');
const wordsRe = (ws: string[]) => new RegExp(`\\b(?:${alts(ws)})\\b`, 'i');
const ASKS_DATE = wordsRe(DATE_WORDS), ASKS_MONEY = wordsRe(MONEY_WORDS), ASKS_COUNT = wordsRe(COUNT_WORDS);
/* "what is the balance (on the account)?", "what did Acme bill us", "which deposit…", with the amount word at the end or
   before what it is of */
const ASKS_AMOUNT = new RegExp(`^\\W*(?:what|what's|whats|which|how much)\\b.*\\b(?:${alts(MONEY_ASKED)})\\b(?=\\s*(?:[?.!]|$|\\b(?:us|me|them|him|her|you|for|of|on|in|to|from|at|by|with|due|owed|paid|this|last|next|per|each|so far|now|today|then)\\b))`, 'i');
const ASKS_DONE = new RegExp(`^\\W*(?:what|what's|whats|how much)\\b.*\\b(?:${MONEY_DONE.join('|')})\\b`, 'i');
/* "the due date", "the delivery date", "the date of the hearing" (not "up to date" or "year to date") */
const A_DATE = /(?<!\b(?:to|of)\s)\bdates?\b/i;

/** What a question asks for: a date, an amount, a count, or something else. */
export function asksFor(q: string): 'date' | 'money' | 'count' | null {
  if (ASKS_DATE.test(q) || A_DATE.test(q)) return 'date';
  if (ASKS_MONEY.test(q) || ASKS_AMOUNT.test(q) || ASKS_DONE.test(q)) return 'money';
  if (ASKS_COUNT.test(q)) return 'count';
  return null;
}

/** Lines from different files that give different values for what was asked: the files disagree. */
export function disagree(q: string, lines: { text: string; path: string }[]): boolean {
  /* by field first: two values for what was asked disagree, in one file or in two, and CAD 500 is not USD 500 */
  if (conflict(q, lines)) return true;
  /* the lines label a value for what was asked, and they all agree on it */
  if (lines.some(l => factsIn(l.text).some(f => fieldFit(q, f) >= 0.5))) return false;
  const kind = asksFor(q);
  if (!kind || new Set(lines.map(l => l.path)).size < 2) return false;
  /* each value as a key and a test of sameness: amounts by currency too ($ is any dollar), counts by what they count */
  type V = { key: string; same: (o: V) => boolean };
  /* a count of what the question names ("how many invoices") is compared, not the line's other counts */
  const named = new Set([...q.matchAll(/\b(?:how many|number of|count of)\s+(?:the\s+|of\s+)?([\p{L}%]+)/giu)].map(m => one(m[1])).filter(Boolean));
  const valuesOf = (t: string): V[] => {
    if (kind === 'date') return datesIn(t).map(d => ({ key: String(d), same: o => o.key === String(d) }));
    if (kind === 'money') return money(t).map(m => ({ key: `${m.cur} ${m.n}`, n: m.n, cur: m.cur, same(o: V & { n?: number; cur?: string }) { return o.n === m.n && curFits(o.cur ?? '', m.cur); } }));
    const cs = counts(t), mine = cs.filter(c => named.has(c.of));
    return (mine.length ? mine : named.size ? [] : cs).map(c => ({ key: `${c.n} ${c.of}`, same: o => o.key === `${c.n} ${c.of}` }));
  };
  const byFile = new Map<string, V[]>();
  for (const l of lines) { const vs = valuesOf(l.text); if (vs.length) byFile.set(l.path, [...(byFile.get(l.path) ?? []), ...vs]); }
  if (byFile.size < 2) return false;
  /* they disagree when the files do not give the same values (one shared value among others is not agreement) */
  const sets = [...byFile.values()], alike = (a: V[], b: V[]) => a.every(x => b.some(y => x.same(y))) && b.every(y => a.some(x => y.same(x)));
  return sets.some(a => sets.some(b => !alike(a, b)));
}

/** The state of an answer, and the checks behind it. */
export function judge(o: { from: 'model' | 'files'; text: string; sources: string[]; numbersChecked: boolean; quotesChecked: boolean; contradictory: boolean; hidden: number; /** words asked about that no file has */ absent?: string[]; /** the field the lines give, when it is not the one asked about */ otherField?: string; /** only the user's own pinned notes answer */ note?: boolean; /** values differ by file date (newest first) */ changed?: boolean }): { state: State; checks: Check[] } {
  const said = o.text.split(/(?<=[.!?])\s+|\n/).map(flat).filter(Boolean), hay = flat(o.sources.join(' '));
  const allTheirs = said.every(s => hay.includes(s.replace(/[.!?]$/, '')));
  const checks: Check[] = [{ label: 'Sources found in your files', ok: o.sources.length > 0 }];
  if (o.from === 'model') {
    if (o.numbersChecked) checks.push({ label: 'Numbers match the sources', ok: true });
    if (o.quotesChecked) checks.push({ label: 'Quotes match the sources', ok: true });
    checks.push({ label: allTheirs ? 'Every sentence is in the sources' : 'Worded by the model', ok: allTheirs });
  } else checks.push({ label: 'The files\' own words', ok: true });
  if (o.hidden) checks.push({ label: `${o.hidden} hidden passage${o.hidden === 1 ? '' : 's'} kept from the model`, ok: true });
  if (o.contradictory) checks.push({ label: 'The values differ, or are about different things: compare the sources', ok: false });
  if (o.absent?.length) checks.push({ label: `In none of your files: ${o.absent.join(', ')}`, ok: false });
  if (o.otherField) checks.push({ label: `These lines give the ${o.otherField}, not what was asked`, ok: false });
  if (o.note) checks.push({ label: 'From your own note, not a file', ok: false });
  if (o.changed) checks.push({ label: 'The value changed between files of different dates: newest first', ok: true });
  return { state: o.contradictory ? 'contradictory' : o.from === 'files' && (o.absent?.length || o.otherField || o.note) ? 'closest' : o.from === 'files' || allTheirs ? 'verified' : 'inferred', checks };
}

/* a part that asks: a question word, or "when"/"where" with its verb ("when the rent is late, …" is not one) */
const ASKS = /^(?:what|which|who|whom|whose|why|how|is|are|was|were|does|do|did|can|could|will|would|should|has|have|had|tell me|show me|give me|list|find)\b|^(?:when|where)\s+(?:is|are|was|were|does|do|did|will|would|can|could|should|has|have|had)\b/i;
/** The most parts a question is split into; past that it is answered as one (each part is a search, and with a model a
 *  call of its own). */
export const MOST_PARTS = 8;
/* "what is the rent and the due date": the second thing asked takes the first one's lead ("what is the due date?"),
   unless the question puts the two together ("the difference between the rent and the deposit": T64-10) */
const LEAD = /^((?:what|when|where|who|which|how much|how many)\s+(?:is|are|was|were|will be)\s+)(.+?)\s+and\s+((?:the|my|our|its|your)\s+[^,;]+?)([?.!]?)$/i;
const TOGETHER = /\b(between|both|difference|differ|compare[ds]?|comparison|versus|vs|together|combined|altogether|total|sum|ratio|same|more|less|than|each)\b/i;
function leadCarried(part: string): string[] {
  const m = LEAD.exec(part.trim());
  if (!m || TOGETHER.test(part) || /\band\b/i.test(m[2]) || /\band\b/i.test(m[3])) return [part];
  return [m[1] + m[2], m[1] + m[3] + m[4]];
}
/** Parts of a question that asks more than one thing ("what is the rent and when does the lease end?", "…; when…",
 *  "…, when…", "…! When…", "… and tell me…"). */
export function parts(q: string): string[] {
  const s = q.trim();
  /* "?" ends a part; "!", ";" and "," end one when another question starts after it, and the part before asks too */
  const bits: string[] = [];
  let from = 0;
  for (const m of s.matchAll(/\?\s+(?=\S)|[!;,]\s+(?=\S)|\s+(?:and|also|plus)\s+(?=(?:what|when|where|who|whom|whose|which|why|how|is|are|was|were|does|do|did|can|could|will|would|should|has|have|had|tell me|show me|give me|list)\b)/gi)) {
    const before = s.slice(from, m.index!).trim(), after = s.slice(m.index! + m[0].length);
    if (!m[0].startsWith('?') && !/^\s+(?:and|also|plus)\s+$/i.test(m[0]) && !(ASKS.test(before) && ASKS.test(after))) continue;
    bits.push(before + (m[0].startsWith('?') ? '?' : m[0].trim() === '!' ? '!' : ''));
    from = m.index! + m[0].length;
  }
  bits.push(s.slice(from).trim());
  const kept = bits.map(x => x.trim().replace(/^(and|also|plus)\s+/i, '')).flatMap(leadCarried).filter(x => x.length > 3);
  return kept.length >= 2 && kept.length <= MOST_PARTS ? kept.map(b => (/[?.!]$/.test(b) ? b : `${b}?`)) : [s];
}
