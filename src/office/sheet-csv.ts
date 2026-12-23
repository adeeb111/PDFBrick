// Saving a workbook back into the CSV or TSV file it was opened from (Save, Ctrl+S). Such a file holds the values of
// one sheet and nothing else, so what else the workbook has is named before it is left out, and the file keeps its own
// separator, decimal mark and byte order mark, so the program that reads it next sees the same kind of file.

import { CUR_SYMBOL, key, type Sheet } from './sheet-io';
import { show, type NumFmt, type Val } from './formula';
import { readText } from '../formats/registry';
import { guessSeparator, parseDelimited, sepLine, tabCommas, toDelimited } from './delimited';
import { t, currentLang } from '../i18n/i18n';

/** What saving sheet `at` of `book` as a CSV leaves out, in the chosen language: none is an empty list. */
export function csvLosses(book: Sheet[], at: number): string[] {
  const s = book[at], out: string[] = [];
  if (book.length > 1) out.push(t('the other sheets'));
  /* text that starts with = (kept as text, as a CSV's is) is not a formula */
  if ([...s.cells].some(([k, v]) => v.startsWith('=') && s.styles.get(k)?.fmt !== 'text')) out.push(t('formulas (their results are kept)'));
  /* a number format is not a loss: the value is written as it shows (a date as a date) */
  const looks = [...s.styles.values()].some(st => st.b || st.i || st.u || st.s || st.color || st.fill || st.bd || st.font || st.size || st.align || st.wrap);
  if (looks || s.cf?.length || s.tables?.length || s.valid?.length) out.push(t('formatting'));
  if (s.merges?.length) out.push(t('merged cells'));
  if (s.charts?.length || s.sparks?.length || s.art?.length || s.pivots?.length) out.push(t('charts and pictures'));
  return out;
}

/** A list in the chosen language's own way ("a, b and c" in English, without the comma before "and"). */
export function joinList(l: string[]): string {
  if (currentLang() !== 'en') return new Intl.ListFormat(currentLang(), { type: 'conjunction' }).format(l);
  return l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`;
}

/** How the file it came from is written: its separator, its decimal mark, its encoding, and whether it starts with a
 *  byte order mark. Windows text is written back so, unless a letter was put in that it does not have: then it is UTF-8
 *  with the mark, so Excel reads its accented letters right. */
export function csvShape(bytes: Uint8Array, name: string): { sep: string; bom: boolean; point?: boolean; first?: string; enc?: string; commas?: true } {
  const { text, enc } = readText(bytes);
  const bom = (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) || enc !== 'utf-8';
  const sep = guessSeparator(text, name);
  /* (a ; file can use the decimal point: one with 1.25 and no 1,25 keeps it) */
  const cells = sep === ';' ? parseDelimited(text, sep).flat() : [], point = cells.some(v => /^\s*-?\d*\.\d+\s*$/.test(v) && !/^\s*-?[1-9]\d{0,2}\.\d{3}\s*$/.test(v)) && !cells.some(v => /^\s*-?[\d. \u00a0\u202f]*\d,\d+\s*$/.test(v));
  /* (a first line sep=; goes back too) */
  const first = sepLine(text);
  const commas = (sep === '\t' || sep === '|') && tabCommas(parseDelimited(text, sep));
  return { sep, bom, ...(enc !== 'utf-8' ? { enc } : {}), ...(commas ? { commas } : {}), ...(point ? { point } : {}), ...(first ? { first } : {}) };
}

/* text in the encoding the file came in; Windows text with a letter it has no byte for is UTF-8 with the mark (code files
   do the same in code/editor.ts, which needs the app's window and is not loaded here) */
function encoded(text: string, enc: string, mark: boolean): Uint8Array {
  if (enc.startsWith('utf-16')) { const s = `\uFEFF${text}`, d = new DataView(new ArrayBuffer(s.length * 2)); for (let i = 0; i < s.length; i++) d.setUint16(i * 2, s.charCodeAt(i), enc === 'utf-16le'); return new Uint8Array(d.buffer); }
  if (enc === 'windows-1252') {
    const d = new TextDecoder('windows-1252'), at = new Map(Array.from({ length: 256 }, (_, b) => [d.decode(Uint8Array.of(b)), b])), out = Uint8Array.from(text, c => at.get(c) ?? 0);
    if (out.length === text.length && [...text].every(c => at.has(c))) return out;
  }
  return new TextEncoder().encode((mark ? '\uFEFF' : '') + text);
}

/** The rows as the file's bytes, in its own shape. A file with ; between fields uses the decimal comma (Excel in much
 *  of Europe): the numbers read from it as 1.25 go back as 1,25. */
export function csvFileBytes(rows: string[][], shape: { sep: string; bom: boolean; point?: boolean; first?: string; enc?: string; commas?: true }): Uint8Array {
  const out = shape.commas || (shape.sep === ';' && !shape.point) ? rows.map(r => r.map(v => (/^-?\d+\.\d+$/.test(v) ? v.replace('.', ',') : v))) : rows;
  return encoded((shape.first ?? '') + toDelimited(out, shape.sep), shape.enc ?? 'utf-8', shape.bom);
}

/** A value as text for another program: a date or a time of day as one, any other number with all its digits (an id of
 *  16, or 0.123456789012), never the shortened form a cell shows. */
export function plainText(v: Val, f?: NumFmt): string {
  if (typeof v !== 'number') return show(v);
  if (f === 'date' || (f === 'time' && v >= 0 && v < 1)) return show(v, f);
  return Number.isSafeInteger(v) ? String(v) : String(Number(v.toPrecision(15)));
}

/** A number, date or amount typed in a cell with no format of its own, as it is written there: saved back into its CSV,
 *  12.50 stays 12.50 and 01/02/2024 is not turned into another date's spelling. Undefined for all else. */
export function asWritten(s: Sheet, r: number, c: number, v: Val): string | undefined {
  const raw = s.cells.get(key(r, c)), fmt = s.styles.get(key(r, c))?.fmt;
  /* (CHF 5.00, a number in that currency here, goes back with its letters, also after its row moved) */
  if (typeof v === 'number' && raw && fmt === 'currency' && s.was && !/[^\d.-]/.test(raw)) { const cur = s.styles.get(key(r, c))?.cur, here = s.was[key(r, c)], own = here?.[0] === raw ? here : cur ? Object.values(s.was).find(x => x[0] === raw && x[1].includes(cur)) : undefined; if (cur && own?.[1].includes(cur)) return own[1]; }
  /* (€ 1.250,00 shows as euros because it is written so: it goes back with its sign) */
  const sign = fmt === 'currency' ? /[€£¥]/.exec(raw ?? '')?.[0] : undefined;
  return typeof v === 'number' && raw && !/^[=']/.test(raw) && (!fmt || fmt === 'general' || (sign && s.styles.get(key(r, c))?.cur === CUR_SYMBOL[sign])) ? s.was ? inFile(s.was, key(r, c), raw) : raw : undefined;
}
const files = new WeakMap<object, Map<string, string>>();
/** A number as the CSV it came from writes it (€1234 was 1.234 €), also after its row was sorted or moved; one typed
 *  since stays as typed. */
function inFile(was: NonNullable<Sheet['was']>, at: string, raw: string): string {
  if (was[at]?.[0] === raw) return was[at][1];
  let all = files.get(was);
  if (!all) { files.set(was, all = new Map()); for (const [now, file] of Object.values(was)) if (!all.has(now)) all.set(now, file); }
  return all.get(raw) ?? raw;
}
