// Numbers as people write them in documents and cells: read for comparing and adding up (Sources' before and after,
// Check's totals). Plain code: no page, no DOM.

/* the whole value a number: a sign, a currency sign or code before it ("$", "US$", "CAD ", "Rs. ", "Tk "), a unit
   after it (%, k, M, bn, a currency sign or code, Rs or Tk), nothing else. Each separator must be followed by digits, so the pattern never
   backtracks over long runs of spaces; and a value longer than a cell's worth of text is not read at all. */
const NUMBER = /^([-−+])?(?:(?:([A-Z]{0,2}\p{Sc}|R[sS]\.?|T[kK]\.?)|([A-Z]{3}))\s?)?([-−+])?(\d+(?:[.,\u00a0\u202f '\u2019]\d+)*)\s?(%|k|K|m|M|mn|bn|Bn|BN|b|B|\p{Sc}|[A-Z]{3}|R[sS]\.?|T[kK]\.?)?([-−])?$/u;
/* rupees and taka written in letters ("Rs. 1,50,000", "Tk 500"), read as the units Rs and Tk */
const LETTERS = /^(?:R[sS]|T[kK])\.?$/;
const letters = (u: string) => (u.startsWith('R') ? 'Rs' : 'Tk');

/** A number read: its value, the digits after its decimal separator, the unit it was scaled by (k, M, bn: 1 when
 *  none), whether it writes decimals with a comma (1.234,5), and its currency or % as written ('' when none). */
export interface Read { value: number; decimals: number; scale: number; comma: boolean; unit: string }

const RUPEES = new Set(['Rs', '₹', '₨', 'INR', 'PKR', 'LKR', 'NPR']);
const CODES: Record<string, string> = { USD: '$', CAD: '$', AUD: '$', NZD: '$', SGD: '$', HKD: '$', MXN: '$', EUR: '€', GBP: '£', JPY: '¥', CNY: '¥', RMB: '¥', INR: '₹', BDT: '৳' };
/** Whether two units can be the same: one left out fits any ("100" beside "$100"), a bare sign fits each currency that
 *  uses it ("$" and CAD or "US$"), and two that both say which must say the same (US$ is not CA$, % is not €). */
export function sameUnit(a: string, b: string): boolean {
  if (!a || !b || a === b) return true;
  /* (Rs is any rupee, Indian, Pakistani, Sri Lankan or Nepalese; Tk is the taka, ৳) */
  if (a === 'Rs' || b === 'Rs') return RUPEES.has(a === 'Rs' ? b : a);
  if (a === 'Tk') a = '৳';
  if (b === 'Tk') b = '৳';
  if (a === b) return true;
  const of = (u: string) => { const m = /^([A-Z]*)(\p{Sc})$/u.exec(u); return m ? { sign: m[2], who: m[1].slice(0, 2) } : { sign: CODES[u] ?? u, who: u.slice(0, 2) }; };
  const x = of(a), y = of(b);
  if (x.sign !== y.sign) return false;
  if (!x.who || !y.who) return true;
  /* ("C$" and "A$" are short for CA$ and AU$) */
  return x.who.startsWith(y.who) || y.who.startsWith(x.who);
}

/* digits of every script read as 0-9, and the Arabic decimal and thousands marks as . and , */
export const ZEROS = [0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xbe6, 0xc66, 0xce6, 0xd66, 0xe50, 0xff10];
const ascii = (s: string) => s.replace(/[^\u0000-\u007f]/g, ch => {
  if (ch === '٫') return '.';
  if (ch === '٬') return ',';
  if (ch === '٪') return '%';
  const c = ch.codePointAt(0)!, z = ZEROS.find(z => c >= z && c <= z + 9);
  return z === undefined ? ch : String(c - z);
});

/** The value and how many digits it has after its decimal separator; null when the text is not one number, or when
 *  its separators can be read two ways ("1.234": a thousand and more, or one and a bit). */
export function readNumber(raw: string): Read | null {
  let s = ascii(raw.trim());
  if (!s || s.length > 64) return null;
  /* "(1,234)" is how accounts write a negative */
  let neg = false;
  const paren = /^\((.*)\)$/.exec(s); if (paren) { neg = true; s = paren[1].trim(); if (/^[-−]/.test(s)) s = s.slice(1); }
  const m = NUMBER.exec(s); if (!m) return null;
  /* ("1,234-": accounts write a negative with the minus after it too; one sign only) */
  if ((m[1] && m[4]) || (m[7] && (m[1] || m[4] || paren))) return null;
  if (m[1] === '-' || m[1] === '−' || m[4] === '-' || m[4] === '−' || m[7]) neg = !neg;
  /* a currency before and another after ("$5 €") is not one amount */
  if ((m[2] || m[3]) && m[6] && (/^(\p{Sc}|[A-Z]{3})$/u.test(m[6]) || LETTERS.test(m[6]))) return null;
  const body = m[5].replace(/[\u00a0\u202f '\u2019]/g, '');
  const dots = (body.match(/\./g) ?? []).length, commas = (body.match(/,/g) ?? []).length;
  let int: string, frac = '', comma = false;
  if (dots && commas) {
    /* "1,234.5" or "1.234,5": the later separator is the decimal one, and there is only one of it */
    const dec = body.lastIndexOf('.') > body.lastIndexOf(',') ? '.' : ',', group = dec === '.' ? ',' : '.';
    comma = dec === ',';
    if ((dec === '.' ? dots : commas) > 1) return null;
    [int, frac] = body.split(dec);
    if (!grouped(int, group)) return null;
    int = int.split(group).join('');
  } else if (dots + commas > 1) {
    /* "1,234,567" or "1.234.567": thousands only */
    const sep = dots ? '.' : ',';
    if (!grouped(body, sep)) return null;
    int = body.split(sep).join('');
  } else if (dots + commas === 1) {
    const sep = dots ? '.' : ',';
    [int, frac] = body.split(sep);
    /* (grouped with spaces, "1 234,567": the comma or dot is the decimal one) */
    if (frac.length === 3 && int !== '0' && !/[\u00a0\u202f '\u2019]/.test(m[5])) {
      /* "1,234" is a thousand and more (the usual way); "1.234" could be either, so it is not read */
      if (sep === '.' || int.length > 3) return null;
      int += frac; frac = '';
    }
    comma = sep === ',' && frac !== '';
  } else int = body;
  /* spaces and apostrophes group thousands too ("1 234 567", "CHF 1'234.50") */
  if (/[\u00a0\u202f '\u2019]/.test(m[5]) && !grouped(m[5].split(/[.,]/)[0].replace(/[\u00a0\u202f'\u2019]/g, ' '), ' ')) return null;
  const n = Number(`${int}${frac ? `.${frac}` : ''}`); if (!Number.isFinite(n)) return null;
  const scale = ({ k: 1e3, m: 1e6, mn: 1e6, b: 1e9, bn: 1e9 } as Record<string, number>)[(m[6] ?? '').toLowerCase()] ?? 1;
  const said = m[2] ?? m[3] ?? (m[6] && (/^(?:%|\p{Sc}|[A-Z]{3})$/u.test(m[6]) || LETTERS.test(m[6])) ? m[6] : '');
  const unit = LETTERS.test(said) ? letters(said) : said;
  return { value: (neg ? -n : n) * scale, decimals: frac.length, scale, comma, unit };
}
/* currencies whose amounts are written with a dot between thousands and no price in thousandths of them */
const DOTTED = new Set(['€', 'EUR', 'DKK', 'BRL', 'R$', 'TRY', '₺', 'IDR', 'VND', '₫', 'ARS', 'CLP', 'COP', 'ISK', 'RON', 'RSD', 'HUF']);
/** "1.234 €" is one thousand and more: a dot and three digits beside one of those currencies. "$1.234", "1.234 KWD"
 *  (which has thousandths), "€0.234" and a bare "1.234" are not. */
export const dotGroups = (digits: string, unit: string) => DOTTED.has(unit) && /^-?[1-9]\d{0,2}\.\d{3}$/.test(digits);
/** Amounts written together (a column, an axis): when some show that the dot is their decimal sign ("0.899 €", "12.50 €"),
 *  the others' is too, and "1.659 €" is given as "1.6590 €", which reads one way only. */
export const dotDecimals = (xs: string[]): string[] => (xs.some(x => /(?<![\d.,])(?:0\.\d+|\d+\.(?:\d{1,2}|\d{4,}))(?![\d.,])/.test(x)) ? xs.map(x => x.replace(/(?<![\d.,])[1-9]\d{0,2}\.\d{3}(?![\d.,])/, m => `${m}0`)) : xs);
/** Thousands groups: every group after the first three digits, the first one to three; or grouped the South Asian
 *  way (1,23,45,678: the last group three digits, those before it two). */
const grouped = (s: string, sep: string) => {
  const g = s.split(sep);
  if (g[0].length >= 1 && g[0].length <= 3 && g.slice(1).every(x => /^\d{3}$/.test(x))) return true;
  return g.length > 2 && sep === ',' && g[0].length <= 2 && /^\d{3}$/.test(g[g.length - 1]) && g.slice(1, -1).every(x => /^\d{2}$/.test(x));
};

/** A number as the person reads it ("$1.24 M", "12%", "1,248", "(500)"), for the change between two values; null when
 *  not one. */
export function amount(s: string): number | null { return readNumber(s)?.value ?? null; }

/** How many digits a written number has after its decimal separator ("1,234.50" → 2), for a fair rounding margin. */
export function decimals(s: string): number { return readNumber(s)?.decimals ?? 0; }
