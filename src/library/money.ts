/* Amounts as documents write them, shared by Your files' facts (sort.ts) and the Vault (vault.ts): the number itself
   (1,234.56, 1.234,56, 1 234,56, 1'234.56, 1,23,456.78, 1234.56), its sign (-12, 12-, (12)), and the currency
   written before or after it ($, US$, €, ₹, Rs., USD, EUR 500, 500 EUR, 500€, 500 dollars). The lists are plain words
   so a missing currency is one more word. */
import { oneGroup } from './number-style';

/* ISO 4217 codes, and a few that are used like them (GGP, IMP, JEP, RMB). Read in capitals only: "ALL", "TOP" or "CUP"
   in lower case are words. */
const CODES = ('AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BOV BRL BSD BTN BWP BYN BZD CAD CDF CHE CHF CHW CLF CLP CNY COP COU CRC CUC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GGP GHS GIP GMD GNF GTQ GYD HKD HNL HRK HTG HUF IDR ILS IMP INR IQD IRR ISK JEP JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MXV MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RMB RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SLL SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD USN USS UYI UYU UYW UZS VED VES VND VUV WST XAF XCD XOF XPF YER ZAR ZIG ZMW ZWG ZWL').split(' ');
/* the codes people also type in lower case */
const COMMON_CODES = 'USD EUR GBP CAD AUD NZD INR BDT JPY CHF CNY'.split(' ');
/* signs written right before (or after) the number */
const SYMBOLS = ['US$', 'CA$', 'AU$', 'NZ$', 'HK$', 'MX$', 'NT$', 'C$', 'A$', 'S$', 'R$', '$', '€', '£', '¥', '₹', '৳', '₩', '₽', '₺', '₴', '₱', '₫', '₪', '₸', '₾', '₼', '₡', '₲', '₵', '₦', '₨', '៛', '₮', '₭', '฿', '₿', '₤', '₣', '₧', 'ƒ', '元', '円'];
/* short forms written as words (Rs. 500, 500 kr, 500 zł) */
const SHORT = ['Rs.', 'Rs', 'rs.', 'Tk.', 'Tk', 'kr.', 'kr', 'zł', 'Kč', 'Ft', 'lei', 'kn', 'Fr.', 'Dhs', 'Dh'];
/** Currency words written after a number, with what one of them is worth in the main unit (cents are a hundredth). */
const WORDS: Record<string, number> = {};
const words = (scale: number, list: string) => { for (const w of list.split(' ')) WORDS[w] = scale; };
words(1, 'dollar dollars bucks greenbacks euro euros pound pounds quid rupee rupees yen taka francs franc kronor krona kroner krone kronur crowns koruna korun dinar dinars dirham dirhams riyal riyals rial rials peso pesos rand lira lire liras zloty zlotys złoty złotych forint forints shekel shekels baht ringgit rupiah dong won yuan renminbi ruble rubles rouble roubles hryvnia hryvnias shilling shillings naira cedi cedis kwacha metical meticais kwanza leone leones dalasi ouguiya toman tomans afghani afghanis som soms tenge somoni lari dram drams manat manats lev leva leu kuna kunas reais reals bolivar bolivares guarani guaranies soles sucres colones lempira lempiras cordoba cordobas quetzal quetzales quetzals balboa balboas libras florins birr kyat kip riel tugrik ariary');
words(0.01, 'cent cents pence penny pennies centime centimes centavo centavos kobo satang fils halala halalas qirsh piastres pul tyiyn tetri qepik kopek kopeks kopecks bani stotinki lipa lipas haler halers grosz groszy pfennig pfennigs centesimos centisimos pesewas tambalas bututs sen paras kurus agorot dirams');
words(0.001, 'milliemes');
words(0.05, 'nickels');
words(0.1, 'dimes');
words(0.25, 'quarters');

const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* a word in either case at its first letter, or in capitals ("Dollars", "dollars", "DOLLARS") */
const anyCase = (w: string) => `${reEsc(w)}|${reEsc(w[0].toUpperCase() + w.slice(1))}|${reEsc(w.toUpperCase())}`;
const longFirst = (l: string[]) => [...l].sort((a, b) => b.length - a.length);

const SYM = longFirst(SYMBOLS).map(reEsc).join('|');
const CODE = `${longFirst(CODES).join('|')}|${COMMON_CODES.map(c => c.toLowerCase()).join('|')}`;
const SHORT_RE = longFirst(SHORT).map(reEsc).join('|');
const WORD_RE = longFirst(Object.keys(WORDS)).map(anyCase).join('|');
/** A currency written before a number. */
export const CUR_BEFORE = `(?:${SYM}|(?<![\\p{L}\\p{N}])(?:${CODE}|${SHORT_RE})(?![\\p{L}]))`;
/** A currency written after a number (a sign, a code, a short form or a word). */
export const CUR_AFTER = `(?:${SYM}|(?:${CODE}|${SHORT_RE}|${WORD_RE})(?![\\p{L}\\p{N}]))`;
/** A written number: grouped by commas, dots, apostrophes or spaces (and the Indian 1,23,456), or not grouped.
 *  Never the beginning of a longer one (1 of 1.2345). */
export const NUM = "(?:\\d{1,3}(?:(?:,\\d{2})+,\\d{3}|(?:[,.'’\\u00a0\\u202f ]\\d{3})+)(?:[.,]\\d{1,3})?(?![.,]?\\d)|\\d+(?:[.,]\\d{1,3})?(?![.,]?\\d))";
/** An amount: an optional sign, a currency before or after, the number, and k or M for thousands and millions. */
export const AMOUNT = `(?<![\\p{L}\\p{N}.,])(?:(?<neg>[-−](?=(?:${CUR_BEFORE}\\s?)?\\d))|(?<open>\\())?(?:(?<c1>${CUR_BEFORE})\\s?)?(?<neg2>[-−])?(?<num>${NUM})(?<suf>[kKmM](?![\\p{L}\\p{N}]))?(?<close>\\))?(?<neg3>-(?![\\p{L}\\p{N}])(?!\\s*\\d))?(?:\\s?(?<c2>${CUR_AFTER}))?`;

/** A written amount as a number: 1,234.56, 1.234,56, 1 234,56, 1'234.56, 1,23,456.78, 99, -12, 12-, (12). */
export function readAmount(s: string): number | undefined {
  let t = s.replace(/[\s  ]/g, ''), sign = 1;
  if (/^\(.*\)$/.test(t)) { sign = -1; t = t.slice(1, -1); }
  else if (/^[-−]/.test(t)) { sign = -1; t = t.slice(1); }
  else if (/-$/.test(t)) { sign = -1; t = t.slice(0, -1); }
  let n: number;
  const one = oneGroup(t);
  if (one !== undefined) n = one;
  /* (an apostrophe groups thousands, as in Switzerland) */
  else if (/^\d{1,3}(['’]\d{3})+([.,]\d{1,2})?$/.test(t)) n = Number(t.replace(/['’]/g, '').replace(',', '.'));
  else if (/^\d{1,3}(,\d{3})+(\.\d{1,3})?$/.test(t) || /^\d{1,2}(,\d{2})+,\d{3}(\.\d{1,2})?$/.test(t) || /^\d+(\.\d{1,2})?$/.test(t) || /^(\d{4,}|0)\.\d{3}$/.test(t)) n = Number(t.replace(/,/g, ''));
  else if (/^\d{1,3}(\.\d{3})+(,\d{1,3})?$/.test(t) || /^\d+,\d{1,2}$/.test(t) || /^(\d{4,}|0),\d{3}$/.test(t)) n = Number(t.replace(/\./g, '').replace(',', '.'));
  else return undefined;
  return Number.isFinite(n) ? sign * n || 0 : undefined;
}

/** What a match of AMOUNT comes to, and the currency it names (as written; none for "50 cents", 0.50: which currency
 *  they are cents of is not said). */
export function amountOf(g: Record<string, string | undefined>): { value: number; currency?: string } | undefined {
  const v = readAmount(g.num ?? '');
  if (v === undefined) return undefined;
  const after = g.c2, word = after !== undefined ? WORDS[after.toLowerCase()] : undefined;
  let value = v * (g.suf ? (/k/i.test(g.suf) ? 1000 : 1_000_000) : 1) * (word ?? 1);
  if (g.neg || g.neg2 || g.neg3 || (g.open && g.close)) value = -Math.abs(value);
  return { value: Math.round(value * 1e6) / 1e6, currency: g.c1 ?? (word === undefined || word === 1 ? after : undefined) };
}

/** Whether a word is a currency (a code, a short form or a currency word), as it may follow an amount in a search. */
export const isCurrencyWord = (w: string) => new RegExp(`^(?:${CUR_AFTER})$`, 'u').test(w);
