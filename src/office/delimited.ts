// CSV and TSV: reading and writing the text. Kept apart from the rest of Sheets so the reader worker can read a big
// table away from the page without loading the formula engine.
import { readText } from '../formats/registry';
import { t, currentLang } from '../i18n/i18n';

/** Excel's own limits for one sheet. */
export const MAX_ROWS = 1_048_576, MAX_COLS = 16_384;

/** The separator of a CSV or TSV: tab, comma or semicolon (Excel's export in much of Europe), by which one splits the
 *  first lines most evenly, counting only outside quotes. */
export function guessSeparator(text: string, name = ''): string {
  if (/\.tsv$/i.test(name)) return '\t';
  const lines = text.slice(0, 1 << 20).split(/\r?\n/).filter(l => l.trim()).slice(0, 20);
  let best = ',', bestScore = -1;
  for (const sep of ['\t', ',', ';']) {
    const counts = lines.map(l => { let n = 0, q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) n++; } return n; });
    if (!counts.length || counts[0] === 0) continue;
    // the same count on most lines is what a real separator gives
    const same = counts.filter(c => c === counts[0]).length / counts.length, score = same * 1000 + counts[0];
    if (score > bestScore) { best = sep; bestScore = score; }
  }
  return best;
}

/** Line breaks inside quotes are kept exactly as written (CRLF stays CRLF). Damage (a quote never closed, or text
 *  after a closing quote) is still read as best it can be, and described in `problems` when that list is given.
 *  Each field is cut from the text in one piece rather than built a character at a time: a 60 MB file is read in
 *  seconds, not a minute. At most `maxRows` rows are read. Blank lines at the end of the file are no rows (as in
 *  Excel, whose sheet ends at its last line with something in it); blank lines between rows stay where they are.
 *  `keepEnd`: blank lines at the end are rows too (a block pasted from the clipboard clears the cells it covers). */
export function parseDelimited(text: string, sep: string, problems?: string[], maxRows = Infinity, keepEnd = false): string[][] {
  const rows: string[][] = [];
  const t = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const n = t.length, S = sep.charCodeAt(0);
  if (!n) return rows;
  let row: string[] = [], line = 1, i = 0, blank = 0;
  for (;;) {
    let cell = '', quoted = false;
    if (t.charCodeAt(i) === 34) {
      quoted = true; const opened = line; i++;
      for (;;) {
        const j = t.indexOf('"', i), part = t.slice(i, j < 0 ? n : j);
        for (let k = part.indexOf('\n'); k >= 0; k = part.indexOf('\n', k + 1)) line++;
        cell += part;
        if (j < 0) { problems?.push(`Line ${opened}: a quoted field is never closed, so the rest of the file was read into it.`); i = n; break; }
        if (t.charCodeAt(j + 1) === 34) { cell += '"'; i = j + 2; continue; }
        i = j + 1; break;
      }
    }
    let k = i;
    while (k < n) { const c = t.charCodeAt(k); if (c === S || c === 10 || c === 13) break; k++; }
    if (k > i) { if (quoted) problems?.push(`Line ${line}: text after a closing quote was joined to the field.`); cell += t.slice(i, k); }
    row.push(cell);
    /* (how many lines at the end so far are blank: nothing on them, not even "") */
    if (row.length === 1) blank = cell === '' && !quoted ? blank + 1 : 0; else if (row.length === 2) blank = 0;
    if (k >= n) { rows.push(row); return keepEnd ? rows : rows.slice(0, rows.length - blank); }
    const c = t.charCodeAt(k);
    i = k + 1;
    if (c !== S) {
      if (c === 13 && t.charCodeAt(i) === 10) i++;
      line++; rows.push(row); row = [];
      if (i >= n) return keepEnd ? rows : rows.slice(0, rows.length - blank);
      if (rows.length >= maxRows) return rows;
    }
  }
}

/** Text as a CSV (sep ','), or TSV, file. A field with a separator a reader might take instead (; and tab, in a CSV) is
 *  quoted too, so the file is read back with the right one; a last row of one empty field is written "", so it is not
 *  read back as the blank end of the file (GPT check 2026-12-14). */
export function toDelimited(rows: string[][], sep = ','): string {
  const must = sep === ',' ? /[",;\t\n\r]/ : /["\n\r]/;
  const q = (v: string) => (v.includes(sep) || must.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r, i) => (i === rows.length - 1 && r.length === 1 && r[0] === '' && rows.length > 1 ? '""' : r.map(q).join(sep))).join('\r\n');
}

/** Numbers written with a decimal comma (1,25, 1.234,56 and 1 234,56), as Excel writes CSV files where the comma is
 *  the decimal mark (those files use ; between fields), made into the form the app reads: 1.25 and 1234.56; and an
 *  amount grouped the South Asian way (1,23,456.78), which no decimal comma can be, as 123456.78. In a file with a number
 *  written so, 1.000 is a thousand and not 1, unless its column has a number with a decimal point (1.5, 0.125)
 *  or an address. */
export function decimalCommas(rows: string[][]): string[][] {
  const comma = /^\s*-?(\d{1,3}(\.\d{3})+|\d{1,3}([ \u00a0\u202f]\d{3})+|\d+),\d+\s*$/, thousands = /^\s*-?[1-9]\d{0,2}(\.\d{3})+\s*$/;
  /* (192.168.100.200 is an address) */
  const address = (v: string) => /^\s*\d{1,3}(\.\d{1,3}){3}\s*$/.test(v) && v.split('.').every(n => Number(n) < 256), grouped = (v: string) => thousands.test(v) && !address(v);
  const some = rows.some(r => r.some(v => comma.test(v))), points = new Set<number>();
  if (some) for (const r of rows) r.forEach((v, c) => { if (address(v) || (/^\s*-?\d*\.\d+\s*$/.test(v) && !grouped(v))) points.add(c); });
  return rows.map(r => r.map((v, c) => (comma.test(v) ? v.trim().replace(/[. \u00a0\u202f]/g, '').replace(',', '.')
    : some && grouped(v) && !points.has(c) ? v.trim().replace(/\./g, '')
    : /^\s*-?\d{1,2}(,\d{2})+,\d{3}(\.\d+)?\s*$/.test(v) ? v.trim().replace(/,/g, '') : v)));
}

/** Whether a tab file's numbers are written with a decimal comma. A tab file may use either mark, so it has to show it:
 *  a number only a decimal comma can make (1,5 or 1.234,56), and none with a decimal point. */
function tabCommas(rows: string[][]): boolean {
  let comma = false;
  for (const r of rows) for (const v of r) {
    if (/^\s*-?\d{1,3}(,\d{3})*\.\d+\s*$/.test(v) && !/^\s*-?[1-9]\d{0,2}\.\d{3}\s*$/.test(v)) return false;
    if (/^\s*-?(\d+|\d{1,3}(\.\d{3})+|\d{1,3}([ \u00a0\u202f]\d{3})+),(\d{1,2}|\d{4,})\s*$/.test(v) || /^\s*-?0,\d+\s*$/.test(v) || /^\s*-?\d{1,3}(\.\d{3})+,\d+\s*$/.test(v)) comma = true;
  }
  return comma;
}

/** A value for a CSV file: text that a spreadsheet would run as a formula (=, +, -, @ at the start) gets a leading '
 *  so opening the CSV never runs anything. A plain phone number or amount (+1 555 0100, -5) cannot run anything and
 *  is written as it is. */
export function csvSafe(t: string): string {
  /* a plain number (-5, -1.5) or a phone number (+1 555 0100) stays as it is; a sum such as -5-3 would be worked out.
     Text that begins with ' before one of those ('@north) gets one more, as readTable takes one off */
  return (/^'*([ ]*[=+\-@]|[\t\r])/.test(t) && !/^(-[\d.]*|\+[\d\s().]*)$/.test(t)) ? `'${t}` : t;
}

export interface Table { rows: string[][]; notes: string[]; text: [number, number][] }

/** A CSV or TSV file as the rows of one sheet. Only what fits a sheet is kept, and what did not is said in `notes`;
 *  the ' that csvSafe (PDFBrick's own CSV export) put before text such as =SUM(A1) is taken off again, and those
 *  cells are listed in `text` so they stay text. Runs in the reader worker. */
export function readTable(bytes: Uint8Array, name: string): Table {
  const notes: string[] = [];
  const { text: s, enc } = readText(bytes);
  if (enc === 'windows-1252') notes.push(t('The file is not in UTF-8, so it was read as Windows text (Windows-1252); check that accented letters look right.'));
  const sep = guessSeparator(s, name);
  let rows = parseDelimited(s, sep, notes, MAX_ROWS + 1);
  if (sep === ';' || (sep === '\t' && tabCommas(rows))) rows = decimalCommas(rows);
  if (rows.length > MAX_ROWS) { rows.length = MAX_ROWS; notes.push(t('The file has more than {rows} rows, the most a sheet holds; the rows after that were left out.', { rows: MAX_ROWS.toLocaleString(currentLang()) })); }
  let wide = 0;
  for (const r of rows) if (r.length > MAX_COLS) { wide = Math.max(wide, r.length); r.length = MAX_COLS; }
  if (wide) notes.push(t('The file has rows of {cols} columns; a sheet holds {max}, so the columns after that were left out.', { cols: wide.toLocaleString(currentLang()), max: MAX_COLS.toLocaleString(currentLang()) }));
  const text: [number, number][] = [];
  rows.forEach((r, ri) => r.forEach((v, ci) => { if (/^''*([ ]*[=+\-@]|[\t\r])/.test(v)) { r[ci] = v.slice(1); text.push([ri, ci]); } }));
  return { rows, notes, text };
}
