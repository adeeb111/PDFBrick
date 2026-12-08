// The functions Sheets offers while a formula is typed: each name with its arguments as Excel writes them (an
// argument in [brackets] may be left out; … means more may follow).
import { fnHere } from './fn-names';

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
};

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
