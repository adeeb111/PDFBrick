// Sums in the chat: "15% of 4,820", "what is 12*(3+4)", "=SUM(3100,1720)", "convert 5 km to miles". Worked out by the
// Sheets formula engine (office/formula.ts), so the answer is exact and the same as a spreadsheet would give; never
// guessed by a model.
import { Calc, numText } from '../office/formula';

/** A unit: the formula engine's CONVERT code, or a factor and a code for a unit the engine lacks (a week is 7 "day"). */
type Unit = string | [number, string];
/* One line per unit: the words people use, split by |, singular (a plural s or es is stripped), then its code. Add a
   unit by adding a line. Words are matched in lower case; CASED below holds the symbols whose case matters (mW, MW). */
const LIST: [string, Unit][] = [
  ['km|kilometer|kilometre', 'km'], ['m|meter|metre', 'm'], ['cm|centimeter|centimetre', 'cm'], ['mm|millimeter|millimetre', 'mm'],
  ['um|µm|μm|micrometer|micrometre|micron', 'um'], ['nm|nanometer|nanometre', 'nm'], ['dm|decimeter|decimetre', 'dm'],
  ['mi|mile', 'mi'], ['ft|foot|feet', 'ft'], ['in|inch|inches', 'in'], ['yd|yard', 'yd'],
  ['nautical mile|nmi', 'Nmi'], ['angstrom|ångström|å', 'ang'], ['light year|lightyear|ly', 'ly'], ['parsec|pc', 'pc'],
  ['astronomical unit|au', [149597870700, 'm']], ['furlong', [201.168, 'm']], ['fathom', [1.8288, 'm']], ['chain', [20.1168, 'm']],
  ['rod|perch|pole', [5.0292, 'm']], ['league', [4828.032, 'm']], ['link', [0.201168, 'm']], ['ell', 'ell'],
  ['light second', [299792458, 'm']], ['light minute', [17987547480, 'm']], ['light hour', [1079252848800, 'm']],
  ['kg|kilogram|kilo', 'kg'], ['g|gram|gramme', 'g'], ['mg|milligram', 'mg'], ['ug|µg|μg|mcg|microgram', 'ug'],
  ['lb|lbs|pound', 'lbm'], ['oz|ounce', 'ozm'], ['ton', 'ton'], ['t|tonne|metric ton', 't'], ['stone|st', 'stone'],
  ['grain', 'grain'], ['carat|ct', [0.2, 'g']], ['dram', [1.7718451953125, 'g']], ['slug', 'sg'],
  ['hundredweight|cwt', 'cwt'], ['long hundredweight', 'lcwt'], ['dalton|da', 'Da'],
  ['l|liter|litre', 'l'], ['ml|milliliter|millilitre', 'ml'], ['cl|centiliter|centilitre', 'cl'], ['dl|deciliter|decilitre', 'dl'],
  ['hl|hectoliter|hectolitre', 'hl'], ['cc', 'ml'], ['gal|gallon', 'gal'], ['imperial gallon|uk gallon', 'uk_gal'], ['cup', 'cup'],
  ['tbsp|tbs|tablespoon', 'tbs'], ['tsp|teaspoon', 'tsp'], ['fl oz|fluid ounce|floz', 'oz'], ['pt|pint', 'pt'], ['uk pint|imperial pint', 'uk_pt'],
  ['qt|quart', 'qt'], ['uk quart|imperial quart', 'uk_qt'], ['barrel|bbl', 'barrel'], ['bushel', 'bushel'],
  ['gill', [0.11829411825, 'l']], ['peck', [8.80976754172, 'l']], ['hogshead', [238.480942392, 'l']], ['firkin', [40.91481, 'l']],
  ['acre', 'uk_acre'], ['hectare|ha', 'ha'], ['are', 'ar'],
  ['c|celsius|centigrade', 'C'], ['f|fahrenheit', 'F'], ['k|kelvin', 'K'],
  ['km/h|kph|kmh|kilometer per hour|kilometre per hour|km per hour', 'km/h'], ['mph|mile per hour', 'mph'],
  ['m/s|meter per second|metre per second', 'm/s'], ['knot|kn|kt', 'kn'],
  ['s|sec|second', 'sec'], ['ms|millisecond', 'ms'], ['us|µs|μs|microsecond', 'us'], ['ns|nanosecond', 'ns'], ['ps|picosecond', 'ps'],
  ['fs|femtosecond', 'fs'], ['attosecond', 'as'], ['min|minute', 'mn'], ['h|hr|hour', 'hr'], ['day', 'day'], ['week|wk', [7, 'day']],
  ['fortnight', [14, 'day']], ['month', [1 / 12, 'yr']], ['yr|year', 'yr'], ['decade', [10, 'yr']], ['century|centuries', [100, 'yr']],
  ['millennium|millennia', [1000, 'yr']],
  ['kb', 'kbyte'], ['mb', 'Mbyte'], ['gb', 'Gbyte'], ['tb', 'Tbyte'], ['pb', 'Pbyte'], ['eb', 'Ebyte'], ['zb', 'Zbyte'], ['yb', 'Ybyte'],
  ['kib', 'kibyte'], ['mib', 'Mibyte'], ['gib', 'Gibyte'], ['tib', 'Tibyte'], ['pib', 'Pibyte'], ['byte|b', 'byte'], ['bit', 'bit'],
  ['kbps', 'kbit'], ['mbps', 'Mbit'], ['gbps', 'Gbit'],
  ['cal|calorie', 'cal'], ['kcal|kilocalorie', 'kcal'], ['erg', 'erg'], ['btu', 'BTU'], ['therm', [105480400, 'J']], ['electronvolt|electron volt|ev', 'eV'],
  ['foot pound|ft lb|ftlb', 'flb'], ['hp|horsepower', 'HP'], ['psi', [6894.757293168361, 'Pa']], ['atm|atmosphere', [101325, 'Pa']],
  ['torr', [101325 / 760, 'Pa']], ['mmhg|millimeter of mercury|millimetre of mercury', 'mmHg'], ['bar', 'bar'], ['mbar|millibar', 'mbar'],
  ['rad|radian', 'rad'], ['deg|degree|°', '°'], ['rpm|revolution per minute', [1 / 60, 'Hz']], ['ohm|Ω', 'Ω'], ['gauss', 'ga'], ['siemens', 'S'],
  ['dyn|dyne', 'dyn'], ['lbf|pound force', 'lbf'], ['mol|mole', 'mol'], ['kat|katal', 'kat'], ['cd|candela', 'cd'], ['lm|lumen', 'lm'], ['lx|lux', 'lx'], ['sr|steradian', 'sr'],
  ['wh|watt hour', 'Wh'], ['kwh|kilowatt hour', 'kWh'], ['mwh|megawatt hour', 'MWh'], ['gwh|gigawatt hour', 'GWh'],
];
/* Base units that take a metric prefix word (kilowatt, millivolt, gibibyte) or symbol (kW, mV, Mbit). */
const BASES: Record<string, string> = {
  watt: 'W', volt: 'V', amp: 'A', ampere: 'A', farad: 'F', henry: 'H', tesla: 'T', hertz: 'Hz', newton: 'N', joule: 'J', pascal: 'Pa',
  byte: 'byte', bit: 'bit', weber: 'Wb', becquerel: 'Bq', gray: 'Gy', sievert: 'Sv', katal: 'kat', coulomb: 'C', ohm: 'Ω', siemens: 'S',
  gram: 'g', second: 's', meter: 'm', metre: 'm', liter: 'l', litre: 'l', 'watt hour': 'Wh', 'electronvolt': 'eV', mole: 'mol', lumen: 'lm',
};
const PREFIX: Record<string, string> = {
  yotta: 'Y', zetta: 'Z', exa: 'E', peta: 'P', tera: 'T', giga: 'G', mega: 'M', kilo: 'k', hecto: 'h', deci: 'd', centi: 'c', milli: 'm',
  micro: 'u', nano: 'n', pico: 'p', femto: 'f', atto: 'a', kibi: 'ki', mebi: 'Mi', gibi: 'Gi', tebi: 'Ti', pebi: 'Pi', exbi: 'Ei', zebi: 'Zi', yobi: 'Yi',
};
/* Symbols whose case matters, matched as typed: a metric prefix (or none) and one of these. "mW" is a milliwatt, "MW" a megawatt. */
const CASED = new Set(['W', 'V', 'A', 'Ω', 'Hz', 'N', 'J', 'Pa', 'Wh', 'eV', 'Wb', 'S', 'Bq', 'Gy', 'Sv', 'F', 'H', 'T', 'bit', 'byte']);
const BARE = new Set(['W', 'V', 'A', 'Ω', 'Hz', 'N', 'J', 'Pa', 'Wh', 'eV', 'Wb', 'S', 'Bq', 'Gy', 'Sv', 'H']);
const UNITS = new Map<string, Unit>(LIST.flatMap(([words, u]) => words.split('|').map(w => [w, u] as [string, Unit])));
/* Squares and cubes of a length: the engine has ft2, in2, yd2, mi2 and m3, and is off for the metric ones, so those are factors. */
const SQUARE: Record<string, Unit> = { ft: 'ft2', in: 'in2', yd: 'yd2', mi: 'mi2', Nmi: 'Nmi2', m: [0.01, 'ar'], km: [10000, 'ar'], cm: [1e-6, 'ar'], mm: [1e-8, 'ar'] };
const CUBE: Record<string, Unit> = { ft: 'ft3', in: 'in3', yd: 'yd3', mi: 'mi3', m: 'm3', km: [1e12, 'l'], dm: 'l', cm: 'ml', mm: [0.001, 'ml'] };

const lookup = (w: string): Unit | undefined => {
  const p = w.split(' ');
  for (const x of [w, p.map(y => y.replace(/s$/, '')).join(' '), p.map(y => y.replace(/es$/, '')).join(' '), p.map(y => y.replace(/ies$/, 'y')).join(' '), p.slice(0, -1).concat(p[p.length - 1].replace(/s$/, '')).join(' ')]) {
    const u = UNITS.get(x);
    if (u !== undefined) return u;
    if (BASES[x]) return BASES[x];
    const pre = /^(yotta|zetta|exa|peta|tera|giga|mega|kilo|hecto|deci|centi|milli|micro|nano|pico|femto|atto|kibi|mebi|gibi|tebi|pebi|exbi|zebi|yobi)\s?(.+)$/.exec(x);
    if (pre && BASES[pre[2]]) return PREFIX[pre[1]] + BASES[pre[2]];
  }
  return undefined;
};
/** The unit a word names, or undefined. */
const unit = (raw: string): Unit | undefined => {
  const t = raw.trim().replace(/^degrees? (?=[cfk]|celsius|fahrenheit|kelvin)/i, '').replace(/°(?=\s*[cfk]\b)/i, '');
  if (BARE.has(t)) return t;
  const c = /^([KkMGTPEZY]i|da|[YZEPTGMkhdcmuµμnpfa])(.+)$/.exec(t);
  if (c && CASED.has(c[2])) return c[1].replace(/[µμ]/, 'u') + c[2];
  const w = t.toLowerCase().replace(/[-\s]+/g, ' ').replace(/\.$/, '');
  const sq = /^(?:square|sq\.?) (.+)$|^(.+?) ?(?:2|²|squared)$/.exec(w), cu = /^(?:cubic|cu\.?) (.+)$|^(.+?) ?(?:3|³|cubed)$/.exec(w);
  for (const [r, table] of [[sq, SQUARE], [cu, CUBE]] as const) {
    if (!r) continue;
    const l = lookup(r[1] ?? r[2]);
    if (typeof l === 'string' && table[l]) return table[l];
  }
  return lookup(w);
};
/** The engine formula for a value in one unit converted to another. */
const convert = (v: string, a: Unit, b: Unit): string => {
  const [fa, ca] = typeof a === 'string' ? [1, a] : a, [fb, cb] = typeof b === 'string' ? [1, b] : b;
  if (TEMP[`${ca}>${cb}`] && fa === 1 && fb === 1) return `=${TEMP[`${ca}>${cb}`](v)}`;
  return `=CONVERT(${fa === 1 ? v : `${v}*${fa}`},"${ca}","${cb}")${fb === 1 ? '' : `/${fb}`}`;
};
/** Temperatures are not in the formula engine's CONVERT: written out. */
const TEMP: Record<string, (v: string) => string> = { 'C>F': v => `${v}*9/5+32`, 'F>C': v => `(${v}-32)*5/9`, 'C>K': v => `${v}+273.15`, 'K>C': v => `${v}-273.15`, 'F>K': v => `(${v}-32)*5/9+273.15`, 'K>F': v => `(${v}-273.15)*9/5+32` };

/** A number as typed, for the formula: "4,820" and "1,23,456" are grouped, "12,5" has a decimal comma. Null when unclear. */
const num = (s: string): string | null => {
  const t = s.trim(), neg = t.startsWith('-') ? '-' : '', n = t.replace(/^-/, '');
  if (/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(n)) return neg + n;
  if (/^(?!0+,)\d{1,3}(,\d{3})+(\.\d+)?$/.test(n) || /^(?!0+,)\d{1,2}(,\d{2})+,\d{3}(\.\d+)?$/.test(n)) return neg + n.replace(/,/g, '');
  if (/^(\d+,(\d{1,2}|\d{4,})|0+,\d+)$/.test(n)) return neg + n.replace(',', '.');
  return null;
};
const NUM = String.raw`-?(?:\d[\d,]*(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?`;
const UNIT = String.raw`[a-zµμΩ°å][\w/°²³µμΩå'. -]*?`;
const DATE = /\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4}/;

/** "5 km to miles" with the cut between the units wherever both sides are units: "sq in to sq ft" cuts at "to". */
function conversion(v: string, rest: string): string | null {
  const n = num(v);
  if (n === null) return null;
  const cuts = [...rest.matchAll(/\s+(?:to|into|in|as)(?=\s)/gi)];
  for (const c of cuts) {
    const a = unit(rest.slice(0, c.index)), b = unit(rest.slice(c.index! + c[0].length));
    if (a !== undefined && b !== undefined) return convert(n, a, b);
  }
  return null;
}

/** The formula a message asks for, or null when it is not a sum. */
export function formulaOf(text: string): string | null {
  let s = text.trim().replace(/[?!]+$/, '').trim();
  if (/^=/.test(s)) return s;
  s = s.replace(/^(what is|what's|whats|what are|calculate|compute|work out|how much is|evaluate|solve)\s+/i, '').replace(/\s*=\s*\??\s*$/, '').trim();
  /* a date or a phone number is not a subtraction */
  if (/^(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4}|(\+?\d{1,3}[- ])?\(?\d{3}\)?[- ]\d{3}-\d{4})$/.test(s)) return null;
  let r: RegExpExecArray | null;
  if ((r = new RegExp(`^(?:convert\\s+)?(${NUM})\\s*(${UNIT}\\s+(?:to|into|in|as)\\s+.+)$`, 'i').exec(s))) return conversion(r[1], r[2]);
  /* "how many miles is 5 km", "how many ml in a cup" */
  if ((r = new RegExp(`^how many\\s+(${UNIT})\\s+(?:are there in|is there in|are in|is in|is|are|in|makes?|equals?)\\s+(?:(${NUM})|an?|one)\\s*(${UNIT})$`, 'i').exec(s))) {
    const b = unit(r[1]), a = unit(r[3]), n = r[2] === undefined ? '1' : num(r[2]);
    return a !== undefined && b !== undefined && n !== null ? convert(n, a, b) : null;
  }
  const PC = String.raw`\s*(?:%|percent|per cent)\s+`;
  if ((r = new RegExp(`^(${NUM})${PC}of\\s+(${NUM})$`, 'i').exec(s))) {
    const a = num(r[1]), b = num(r[2]);
    return a !== null && b !== null ? `=${a}%*${b}` : null;
  }
  if ((r = new RegExp(`^(${NUM})${PC}off\\s+(${NUM})$`, 'i').exec(s))) {
    const a = num(r[1]), b = num(r[2]);
    return a !== null && b !== null ? `=${b}*(1-${a}%)` : null;
  }
  /* two dates, "2026-03-04 - 2026-03-05", are a span of days, not a subtraction */
  if (DATE.test(s)) return null;
  /* plain arithmetic: numbers (4,820 is four thousand, 12,5 twelve and a half), + - * / ^ %, brackets, x and × for times,
     and the operators said in words: "5 times 3", "10 divided by 2", "5 squared", "the square root of 25" */
  let e = s.toLowerCase()
    .replace(/\b(?:the\s+)?(?:square root of|sqrt)\s*(\d[\d.,]*)/g, 'sqrt($1)')
    .replace(/\s*\b(?:multiplied by|times)\b\s*/g, '*').replace(/\s*\bdivided by\b\s*/g, '/').replace(/\s*\bplus\b\s*/g, '+').replace(/\s*\bminus\b\s*/g, '-')
    .replace(/\s*\b(?:to the power of|to the power|raised to(?: the power of)?)\b\s*/g, '^').replace(/(?<=[\d)])\s*squared\b/g, '^2').replace(/(?<=[\d)])\s*cubed\b/g, '^3')
    .replace(/(?<=[\d)\s])[x×]\s*(?=[\d(])/g, '*').replace(/÷/g, '/').replace(/\*\*/g, '^');
  let bad = false;
  /* "2 1/2" is two and a half; "100 000" is one number; other digits side by side ("12 3") are not a sum */
  e = e.replace(/(?<![\d.,/])(\d+)\s+(\d{1,2})\s*\/\s*(\d{1,3})(?![\d.,])/g, (m, a: string, b: string, c: string) => (Number(b) && Number(b) < Number(c) ? `(${a}+${b}/${c})` : m))
    .replace(/(?<![\d.,])\d{1,3}(?:\s\d{3})+(?!\d)/g, m => m.replace(/\s/g, ''));
  if (/\d\s+[\d.]/.test(e)) return null;
  e = e.replace(/(?:\d[\d,]*(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?/g, m => { const n = num(m); if (n === null) bad = true; return n ?? m; });
  if (bad) return null;
  e = e.replace(/\bsqrt\s*\(/g, 'SQRT(').replace(/\s+/g, '').replace(/(?<=[\d)%])\(/g, '*(').replace(/\)(?=[\d(])/g, ')*');
  const shape = e.replace(/SQRT\(/g, '(').replace(/(\d)e[+-]?\d/g, '$1');
  if (/^[\d+\-*/^().%]*$/.test(shape) && /\d/.test(shape) && (/[+\-*/^%]|SQRT/.test(e.replace(/^-/, '')) || /\de/.test(e))) return `=${e}`;
  return null;
}

/** The answer, as Sheets would show it ("723", "3.106856"), or null when the sum cannot be worked out. */
export function calculate(formula: string): string | null {
  const c = new Calc({ raw: () => '', sheets: () => ['S'] });
  const v = c.evaluate('S', formula, 0, 0);
  /* ten decimal places, but a very small result (a picosecond in seconds) keeps ten significant digits instead of 0 */
  if (typeof v === 'number') return Number.isFinite(v) ? numText(Math.abs(v) >= 1e-4 || v === 0 ? Math.round(v * 1e10) / 1e10 : Number(v.toPrecision(10))) : null;
  if (typeof v === 'string' || typeof v === 'boolean') return String(v);
  return null;
}
