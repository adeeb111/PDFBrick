// The functions Sheets offers while a formula is typed: each name with its arguments as Excel writes them (an
// argument in [brackets] may be left out; … means more may follow).
import { fnHere } from './fn-names';
import { t } from '../i18n/i18n';

export const FN_ARGS: Record<string, string> = {
  'CEILING.MATH': 'number, [significance], [mode]', 'FLOOR.MATH': 'number, [significance], [mode]', 'RANK.EQ': 'number, ref, [order]', 'RANK.AVG': 'number, ref, [order]', 'MODE.SNGL': 'number1, [number2], …',
  'PERCENTILE.INC': 'array, k', 'PERCENTILE.EXC': 'array, k', 'QUARTILE.INC': 'array, quart', 'QUARTILE.EXC': 'array, quart', 'VAR.S': 'number1, [number2], …',
  'VAR.P': 'number1, [number2], …', 'ISOMITTED': 'argument',
  ABS: 'number', ACOS: 'number', AND: 'logical1, [logical2], …', ASIN: 'number', ATAN: 'number', ATAN2: 'x, y',
  AVERAGE: 'number1, [number2], …', AVERAGEIF: 'range, criteria, [average_range]', AVERAGEIFS: 'average_range, criteria_range1, criteria1, …',
  BYCOL: 'array, lambda', BYROW: 'array, lambda', CEILING: 'number, significance', CHAR: 'number', CHOOSE: 'index_num, value1, [value2], …',
  CHOOSECOLS: 'array, col_num1, [col_num2], …', CHOOSEROWS: 'array, row_num1, [row_num2], …', CLEAN: 'text', CODE: 'text', COLUMN: '[reference]',
  COLUMNS: 'array', CONCAT: 'text1, [text2], …', CONCATENATE: 'text1, [text2], …', CORREL: 'array1, array2', COS: 'number', COUNT: 'value1, [value2], …',
  COUNTA: 'value1, [value2], …', COUNTBLANK: 'range', COUNTIF: 'range, criteria', COUNTIFS: 'criteria_range1, criteria1, …',
  DATE: 'year, month, day', DATEDIF: 'start_date, end_date, unit', DATEVALUE: 'date_text', DAY: 'serial_number', DAYS: 'end_date, start_date',
  DROP: 'array, rows, [columns]', EDATE: 'start_date, months', EOMONTH: 'start_date, months', EXACT: 'text1, text2', EXP: 'number',
  EXPAND: 'array, rows, [columns], [pad_with]', FILTER: 'array, include, [if_empty]', FIND: 'find_text, within_text, [start_num]',
  FLOOR: 'number, significance', FORECAST: 'x, known_ys, known_xs', FV: 'rate, nper, pmt, [pv], [type]', HLOOKUP: 'lookup_value, table_array, row_index_num, [range_lookup]',
  HOUR: 'serial_number', HSTACK: 'array1, [array2], …', IF: 'logical_test, [value_if_true], [value_if_false]', IFERROR: 'value, value_if_error',
  IFNA: 'value, value_if_na', IFS: 'logical_test1, value_if_true1, …', INDEX: 'array, row_num, [column_num]', INT: 'number',
  IPMT: 'rate, per, nper, pv, [fv], [type]', IRR: 'values, [guess]', ISBLANK: 'value', ISERROR: 'value', ISNUMBER: 'value', ISTEXT: 'value',
  LAMBDA: '[parameter1, …], calculation', LARGE: 'array, k', LEFT: 'text, [num_chars]', LEN: 'text', LET: 'name1, value1, …, calculation',
  LN: 'number', LOG: 'number, [base]', LOG10: 'number', LOOKUP: 'lookup_value, lookup_vector, [result_vector]', LOWER: 'text',
  MAKEARRAY: 'rows, columns, lambda', MAP: 'array1, …, lambda', MATCH: 'lookup_value, lookup_array, [match_type]', MAX: 'number1, [number2], …',
  MAXIFS: 'max_range, criteria_range1, criteria1, …', MEDIAN: 'number1, [number2], …', MID: 'text, start_num, num_chars', MIN: 'number1, [number2], …',
  MINIFS: 'min_range, criteria_range1, criteria1, …', MINUTE: 'serial_number', MOD: 'number, divisor', MODE: 'number1, [number2], …',
  MONTH: 'serial_number', MROUND: 'number, multiple', NETWORKDAYS: 'start_date, end_date, [holidays]', NOT: 'logical', NOW: '', NPER: 'rate, pmt, pv, [fv], [type]',
  NPV: 'rate, value1, [value2], …', OFFSET: 'reference, rows, cols, [height], [width]', OR: 'logical1, [logical2], …', PERCENTILE: 'array, k',
  PI: '', PMT: 'rate, nper, pv, [fv], [type]', POWER: 'number, power', PPMT: 'rate, per, nper, pv, [fv], [type]', PRODUCT: 'number1, [number2], …',
  PROPER: 'text', PV: 'rate, nper, pmt, [fv], [type]', QUARTILE: 'array, quart', RAND: '', RANDARRAY: '[rows], [columns], [min], [max], [whole_number]',
  RANDBETWEEN: 'bottom, top', RANK: 'number, ref, [order]', RATE: 'nper, pmt, pv, [fv], [type], [guess]', REDUCE: '[initial_value], array, lambda',
  REPLACE: 'old_text, start_num, num_chars, new_text', REPT: 'text, number_times', RIGHT: 'text, [num_chars]', ROUND: 'number, num_digits',
  ROUNDDOWN: 'number, num_digits', ROUNDUP: 'number, num_digits', ROW: '[reference]', ROWS: 'array', SCAN: '[initial_value], array, lambda',
  SEARCH: 'find_text, within_text, [start_num]', SECOND: 'serial_number', SEQUENCE: 'rows, [columns], [start], [step]', SIGN: 'number', SIN: 'number',
  SLOPE: 'known_ys, known_xs', SMALL: 'array, k', SORT: 'array, [sort_index], [sort_order], [by_col]', SORTBY: 'array, by_array1, [sort_order1], …',
  SQRT: 'number', STDEV: 'number1, [number2], …', 'STDEV.P': 'number1, [number2], …', 'STDEV.S': 'number1, [number2], …', SUBSTITUTE: 'text, old_text, new_text, [instance_num]',
  SUBTOTAL: 'function_num, ref1, [ref2], …', SUM: 'number1, [number2], …', SUMIF: 'range, criteria, [sum_range]', SUMIFS: 'sum_range, criteria_range1, criteria1, …',
  SUMPRODUCT: 'array1, [array2], …', SWITCH: 'expression, value1, result1, …, [default]', TAKE: 'array, rows, [columns]', TAN: 'number',
  TEXT: 'value, format_text', TEXTAFTER: 'text, delimiter, [instance_num], [match_mode], [match_end], [if_not_found]',
  TEXTBEFORE: 'text, delimiter, [instance_num], [match_mode], [match_end], [if_not_found]', TEXTJOIN: 'delimiter, ignore_empty, text1, [text2], …',
  TEXTSPLIT: 'text, col_delimiter, [row_delimiter], [ignore_empty], [match_mode], [pad_with]', TIME: 'hour, minute, second', TODAY: '',
  TOCOL: 'array, [ignore], [scan_by_column]', TOROW: 'array, [ignore], [scan_by_column]', TRANSPOSE: 'array', TRIM: 'text', TRUNC: 'number, [num_digits]',
  UNIQUE: 'array, [by_col], [exactly_once]', UPPER: 'text', VALUE: 'text', VAR: 'number1, [number2], …', VLOOKUP: 'lookup_value, table_array, col_index_num, [range_lookup]',
  VSTACK: 'array1, [array2], …', WEEKDAY: 'serial_number, [return_type]', WEEKNUM: 'serial_number, [return_type]', WORKDAY: 'start_date, days, [holidays]',
  WRAPCOLS: 'vector, wrap_count, [pad_with]', WRAPROWS: 'vector, wrap_count, [pad_with]', XLOOKUP: 'lookup_value, lookup_array, return_array, [if_not_found], [match_mode], [search_mode]',
  XMATCH: 'lookup_value, lookup_array, [match_mode], [search_mode]', YEAR: 'serial_number', YEARFRAC: 'start_date, end_date, [basis]',
  ACCRINT: 'issue, first_interest, settlement, rate, par, frequency, [basis], [calc_method]', ACCRINTM: 'issue, settlement, rate, par, [basis]', ACOSH: 'number',
  ACOT: 'number', ACOTH: 'number', ADDRESS: 'row_num, column_num, [abs_num], [a1], [sheet_text]', AGGREGATE: 'function_num, options, ref1, [ref2], …',
  AMORDEGRC: 'cost, date_purchased, first_period, salvage, period, rate, [basis]', AMORLINC: 'cost, date_purchased, first_period, salvage, period, rate, [basis]',
  ARABIC: 'text', AREAS: 'reference', ARRAYTOTEXT: 'array, [format]', ASINH: 'number', ATANH: 'number', AVEDEV: 'number1, [number2], …', AVERAGEA: 'value1, [value2], …',
  BASE: 'number, radix, [min_length]', BESSELI: 'x, n', BESSELJ: 'x, n', BESSELK: 'x, n', BESSELY: 'x, n',
  'BETA.DIST': 'x, alpha, beta, cumulative, [A], [B]', 'BETA.INV': 'probability, alpha, beta, [A], [B]', BIN2DEC: 'number', BIN2HEX: 'number, [places]',
  BIN2OCT: 'number, [places]', 'BINOM.DIST': 'number_s, trials, probability_s, cumulative', 'BINOM.DIST.RANGE': 'trials, probability_s, number_s, [number_s2]',
  'BINOM.INV': 'trials, probability_s, alpha', BITAND: 'number1, number2', BITLSHIFT: 'number, shift_amount', BITOR: 'number1, number2', BITRSHIFT: 'number, shift_amount',
  BITXOR: 'number1, number2', CELL: 'info_type, [reference]', 'CHISQ.DIST': 'x, deg_freedom, cumulative', 'CHISQ.DIST.RT': 'x, deg_freedom',
  'CHISQ.INV': 'probability, deg_freedom', 'CHISQ.INV.RT': 'probability, deg_freedom', 'CHISQ.TEST': 'actual_range, expected_range', COMBIN: 'number, number_chosen',
  COMBINA: 'number, number_chosen', COMPLEX: 'real_num, i_num, [suffix]', 'CONFIDENCE.NORM': 'alpha, standard_dev, size', 'CONFIDENCE.T': 'alpha, standard_dev, size',
  CONVERT: 'number, from_unit, to_unit', COSH: 'number', COT: 'number', COTH: 'number', COUPDAYBS: 'settlement, maturity, frequency, [basis]',
  COUPDAYS: 'settlement, maturity, frequency, [basis]', COUPDAYSNC: 'settlement, maturity, frequency, [basis]', COUPNCD: 'settlement, maturity, frequency, [basis]',
  COUPNUM: 'settlement, maturity, frequency, [basis]', COUPPCD: 'settlement, maturity, frequency, [basis]', 'COVARIANCE.P': 'array1, array2', 'COVARIANCE.S': 'array1, array2',
  CSC: 'number', CSCH: 'number', CUMIPMT: 'rate, nper, pv, start_period, end_period, type', CUMPRINC: 'rate, nper, pv, start_period, end_period, type',
  DAVERAGE: 'database, field, criteria', DAYS360: 'start_date, end_date, [method]', DB: 'cost, salvage, life, period, [month]', DCOUNT: 'database, field, criteria',
  DCOUNTA: 'database, field, criteria', DDB: 'cost, salvage, life, period, [factor]', DEC2BIN: 'number, [places]', DEC2HEX: 'number, [places]', DEC2OCT: 'number, [places]',
  DECIMAL: 'text, radix', DEGREES: 'angle', DELTA: 'number1, [number2]', DEVSQ: 'number1, [number2], …', DGET: 'database, field, criteria',
  DISC: 'settlement, maturity, pr, redemption, [basis]', DMAX: 'database, field, criteria', DMIN: 'database, field, criteria', DOLLAR: 'number, [decimals]',
  DOLLARDE: 'fractional_dollar, fraction', DOLLARFR: 'decimal_dollar, fraction', DPRODUCT: 'database, field, criteria', DSTDEV: 'database, field, criteria',
  DSTDEVP: 'database, field, criteria', DSUM: 'database, field, criteria', DURATION: 'settlement, maturity, coupon, yld, frequency, [basis]', DVAR: 'database, field, criteria',
  DVARP: 'database, field, criteria', EFFECT: 'nominal_rate, npery', ENCODEURL: 'text', ERF: 'lower_limit, [upper_limit]', 'ERF.PRECISE': 'x', ERFC: 'x', 'ERFC.PRECISE': 'x',
  'ERROR.TYPE': 'error_val', EVEN: 'number', 'EXPON.DIST': 'x, lambda, cumulative', 'F.DIST': 'x, deg_freedom1, deg_freedom2, cumulative',
  'F.DIST.RT': 'x, deg_freedom1, deg_freedom2', 'F.INV': 'probability, deg_freedom1, deg_freedom2', 'F.INV.RT': 'probability, deg_freedom1, deg_freedom2',
  'F.TEST': 'array1, array2', FACT: 'number', FACTDOUBLE: 'number', FINDB: 'find_text, within_text, [start_num]', FISHER: 'x', FISHERINV: 'y',
  FIXED: 'number, [decimals], [no_commas]', 'FORECAST.LINEAR': 'x, known_ys, known_xs', FORMULATEXT: 'reference', FREQUENCY: 'data_array, bins_array',
  FVSCHEDULE: 'principal, schedule', GAMMA: 'number', 'GAMMA.DIST': 'x, alpha, beta, cumulative', 'GAMMA.INV': 'probability, alpha, beta', GAMMALN: 'x', 'GAMMALN.PRECISE': 'x',
  GAUSS: 'z', GCD: 'number1, [number2], …', GEOMEAN: 'number1, [number2], …', GESTEP: 'number, [step]', GROWTH: 'known_ys, [known_xs], [new_xs], [const]',
  HARMEAN: 'number1, [number2], …', HEX2BIN: 'number, [places]', HEX2DEC: 'number', HEX2OCT: 'number, [places]', HYPERLINK: 'link_location, [friendly_name]',
  'HYPGEOM.DIST': 'sample_s, number_sample, population_s, number_pop, cumulative', IMABS: 'inumber', IMAGINARY: 'inumber', IMARGUMENT: 'inumber', IMCONJUGATE: 'inumber',
  IMCOS: 'inumber', IMCOSH: 'inumber', IMCOT: 'inumber', IMCSC: 'inumber', IMCSCH: 'inumber', IMDIV: 'inumber1, inumber2', IMEXP: 'inumber', IMLN: 'inumber',
  IMLOG10: 'inumber', IMLOG2: 'inumber', IMPOWER: 'inumber, number', IMPRODUCT: 'inumber1, [inumber2], …', IMREAL: 'inumber', IMSEC: 'inumber', IMSECH: 'inumber',
  IMSIN: 'inumber', IMSINH: 'inumber', IMSQRT: 'inumber', IMSUB: 'inumber1, inumber2', IMSUM: 'inumber1, [inumber2], …', IMTAN: 'inumber', INDIRECT: 'ref_text, [a1]',
  INTERCEPT: 'known_ys, known_xs', INTRATE: 'settlement, maturity, investment, redemption, [basis]', ISERR: 'value', ISEVEN: 'number', ISFORMULA: 'reference',
  ISLOGICAL: 'value', ISNA: 'value', ISNONTEXT: 'value', 'ISO.CEILING': 'number, [significance]', ISODD: 'number', ISOWEEKNUM: 'date', ISPMT: 'rate, per, nper, pv',
  ISREF: 'value', KURT: 'number1, [number2], …', LCM: 'number1, [number2], …', LEFTB: 'text, [num_bytes]', LENB: 'text', LINEST: 'known_ys, [known_xs], [const], [stats]',
  LOGEST: 'known_ys, [known_xs], [const], [stats]', 'LOGNORM.DIST': 'x, mean, standard_dev, cumulative', 'LOGNORM.INV': 'probability, mean, standard_dev',
  MAXA: 'value1, [value2], …', MDETERM: 'array', MDURATION: 'settlement, maturity, coupon, yld, frequency, [basis]', MIDB: 'text, start_num, num_bytes',
  MINA: 'value1, [value2], …', MINVERSE: 'array', MIRR: 'values, finance_rate, reinvest_rate', MMULT: 'array1, array2', 'MODE.MULT': 'number1, [number2], …',
  MULTINOMIAL: 'number1, [number2], …', MUNIT: 'dimension', 'NEGBINOM.DIST': 'number_f, number_s, probability_s, cumulative',
  'NETWORKDAYS.INTL': 'start_date, end_date, [weekend], [holidays]', NOMINAL: 'effect_rate, npery', 'NORM.DIST': 'x, mean, standard_dev, cumulative',
  'NORM.INV': 'probability, mean, standard_dev', 'NORM.S.DIST': 'z, cumulative', 'NORM.S.INV': 'probability', NUMBERVALUE: 'text, [decimal_separator], [group_separator]',
  OCT2BIN: 'number, [places]', OCT2DEC: 'number', OCT2HEX: 'number, [places]', ODD: 'number',
  ODDFPRICE: 'settlement, maturity, issue, first_coupon, rate, yld, redemption, frequency, [basis]',
  ODDFYIELD: 'settlement, maturity, issue, first_coupon, rate, pr, redemption, frequency, [basis]',
  ODDLPRICE: 'settlement, maturity, last_interest, rate, yld, redemption, frequency, [basis]',
  ODDLYIELD: 'settlement, maturity, last_interest, rate, pr, redemption, frequency, [basis]', PDURATION: 'rate, pv, fv', PEARSON: 'array1, array2',
  PERCENTOF: 'data_subset, data_all', 'PERCENTRANK.EXC': 'array, x, [significance]', 'PERCENTRANK.INC': 'array, x, [significance]', PERMUT: 'number, number_chosen',
  PERMUTATIONA: 'number, number_chosen', PHI: 'x', 'POISSON.DIST': 'x, mean, cumulative', PRICE: 'settlement, maturity, rate, yld, redemption, frequency, [basis]',
  PRICEDISC: 'settlement, maturity, discount, redemption, [basis]', PRICEMAT: 'settlement, maturity, issue, rate, yld, [basis]',
  PROB: 'x_range, prob_range, lower_limit, [upper_limit]', QUOTIENT: 'numerator, denominator', RADIANS: 'angle',
  RECEIVED: 'settlement, maturity, investment, discount, [basis]', REPLACEB: 'old_text, start_num, num_bytes, new_text', RIGHTB: 'text, [num_bytes]', ROMAN: 'number, [form]',
  RRI: 'nper, pv, fv', RSQ: 'known_ys, known_xs', SEARCHB: 'find_text, within_text, [start_num]', SEC: 'number', SECH: 'number', SERIESSUM: 'x, n, m, coefficients',
  SHEET: '[value]', SHEETS: '[reference]', SINH: 'number', SKEW: 'number1, [number2], …', 'SKEW.P': 'number1, [number2], …', SLN: 'cost, salvage, life', SQRTPI: 'number',
  STANDARDIZE: 'x, mean, standard_dev', STDEVA: 'value1, [value2], …', STDEVPA: 'value1, [value2], …', STEYX: 'known_ys, known_xs', SUMSQ: 'number1, [number2], …',
  SUMX2MY2: 'array_x, array_y', SUMX2PY2: 'array_x, array_y', SUMXMY2: 'array_x, array_y', SYD: 'cost, salvage, life, per', 'T.DIST': 'x, deg_freedom, cumulative',
  'T.DIST.2T': 'x, deg_freedom', 'T.DIST.RT': 'x, deg_freedom', 'T.INV': 'probability, deg_freedom', 'T.INV.2T': 'probability, deg_freedom',
  'T.TEST': 'array1, array2, tails, type', TANH: 'number', TBILLEQ: 'settlement, maturity, discount', TBILLPRICE: 'settlement, maturity, discount',
  TBILLYIELD: 'settlement, maturity, pr', TIMEVALUE: 'time_text', TREND: 'known_ys, [known_xs], [new_xs], [const]', TRIMMEAN: 'array, percent',
  TRIMRANGE: 'range, [trim_rows], [trim_cols]', TYPE: 'value', UNICHAR: 'number', UNICODE: 'text', VALUETOTEXT: 'value, [format]', VARA: 'value1, [value2], …',
  VARPA: 'value1, [value2], …', VDB: 'cost, salvage, life, start_period, end_period, [factor], [no_switch]', 'WEIBULL.DIST': 'x, alpha, beta, cumulative',
  'WORKDAY.INTL': 'start_date, days, [weekend], [holidays]', XIRR: 'values, dates, [guess]', XNPV: 'rate, values, dates', XOR: 'logical1, [logical2], …',
  YIELD: 'settlement, maturity, rate, pr, redemption, frequency, [basis]', YIELDDISC: 'settlement, maturity, pr, redemption, [basis]',
  YIELDMAT: 'settlement, maturity, issue, rate, pr, [basis]', 'Z.TEST': 'array, x, [sigma]',
};

/** Excel's functions that Sheets does not work out, and why: they need the internet, another program or data source, or
 *  are not here yet. A cell with one shows #NAME?, and the answer Excel saved stays in the file. */
const NOT_HERE: Record<string, 'net' | 'other' | 'yet'> = Object.fromEntries(([
  ['net', 'WEBSERVICE STOCKHISTORY TRANSLATE DETECTLANGUAGE IMAGE ENTITY FIELDVALUE COPILOT'],
  ['other', 'RTD CALL REGISTER.ID EUROCONVERT CUBEKPIMEMBER CUBEMEMBER CUBEMEMBERPROPERTY CUBERANKEDMEMBER CUBESET CUBESETCOUNT CUBEVALUE'],
  ['yet', 'ASC BAHTTEXT DBCS JIS PHONETIC INFO FILTERXML GETPIVOTDATA GROUPBY PIVOTBY REGEXEXTRACT REGEXREPLACE REGEXTEST FORECAST.ETS FORECAST.ETS.CONFINT FORECAST.ETS.SEASONALITY FORECAST.ETS.STAT'],
] as ['net' | 'other' | 'yet', string][]).flatMap(([why, names]) => names.split(' ').map(n => [n, why])));
/** Why Sheets has no answer for a function of Excel's, in the chosen language; undefined for one it works out or does
 *  not know. */
export function whyNot(name: string): string | undefined {
  const n = name.toUpperCase();
  switch (Object.hasOwn(NOT_HERE, n) ? NOT_HERE[n] : undefined) {
    case 'net': return t('{name} needs the internet, and Sheets works offline. The answer Excel saved stays in the file.', { name: n });
    case 'other': return t('{name} asks another program, so Sheets cannot work it out. The answer Excel saved stays in the file.', { name: n });
    case 'yet': return t('Sheets does not work out {name} yet. The answer Excel saved stays in the file.', { name: n });
    default: return undefined;
  }
}

/** The functions (by their English names) whose name, in the chosen language or in English, starts with what was typed:
 *  the commonest first, then A to Z. */
const COMMON = ['SUM', 'IF', 'VLOOKUP', 'XLOOKUP', 'COUNTIF', 'AVERAGE', 'SUMIF', 'INDEX', 'MATCH', 'IFERROR', 'COUNT', 'MAX', 'MIN', 'ROUND', 'TODAY', 'FILTER', 'SORT', 'UNIQUE', 'TEXT', 'LEN'];
export function fnMatches(prefix: string, max = 8): string[] {
  const bare = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase(), p = bare(prefix);
  if (!p) return [];
  const all = Object.keys(FN_ARGS).filter(n => n.startsWith(p) || bare(fnHere(n)).startsWith(p));
  return all.sort((a, b) => { const x = COMMON.indexOf(a), y = COMMON.indexOf(b); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || fnHere(a).localeCompare(fnHere(b)); }).slice(0, max);
}

/** Where the caret is in a formula being typed: the name being typed (for the list of functions), and the function
 *  whose brackets it is in with the number of its argument (for the hint). Text in quotes is skipped. */
export function formulaContext(f: string, caret: number): { word: string; fn?: string; arg: number } {
  const s = f.slice(0, caret);
  if (!s.startsWith('=')) return { word: '', arg: 0 };
  const stack: { fn: string; arg: number }[] = [];
  let inStr = false, inName = false, braces = 0, square = 0;
  for (let i = 1; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"' && !inName) { inStr = !inStr; continue; }
    if (inStr) continue;
    /* a quoted sheet name ('a(b'!A1) and a table's columns (T[[#This Row],[A]]) hold no functions or arguments */
    if (ch === "'" && !square) { inName = !inName; continue; }
    if (inName) continue;
    if (ch === '[') { square++; continue; }
    if (ch === ']') { square = Math.max(0, square - 1); continue; }
    if (square) continue;
    if (ch === '{') braces++; else if (ch === '}') braces = Math.max(0, braces - 1);
    else if (ch === '(') { const m = /([\p{L}_][\p{L}\p{M}\p{N}_.]*)$/u.exec(s.slice(0, i)); stack.push({ fn: m ? m[1].toUpperCase() : '', arg: 0 }); }
    else if (ch === ')') stack.pop();
    else if ((ch === ',' || ch === ';') && !braces && stack.length) stack[stack.length - 1].arg++;
  }
  const word = inStr || inName || square ? '' : /(?:^|[^\p{L}\p{M}\p{N}_.$!'])([\p{L}_][\p{L}\p{M}\p{N}_.]*)$/u.exec(s)?.[1] ?? '';
  const top = [...stack].reverse().find(x => x.fn);
  return { word: /^[A-Za-z]{1,3}\d+$/.test(word) ? '' : word, fn: top?.fn, arg: top?.arg ?? 0 };
}
