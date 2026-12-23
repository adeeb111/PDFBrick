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
  const got = plainNumbers(rows), points = new Set<number>();
  /* an amount with a currency sign, or a percentage, is read the same way (12,5 € is €12.5; 12,5% is 12.5%): the sign
     goes in front, where a cell's amount is read. With its sign, 1.234 € is 1234: no amount has three decimals, unless
     its column has one with a decimal point (€1.5, €1.234) */
  for (const r of rows) r.forEach((v, c) => { const m = SIGNED.exec(v); if (m && /^\d*\.(\d{1,2}|\d{4,})$/.test(m[4])) points.add(c); });
  /* where the file shows a decimal comma, the comma of 1,659 € is one too (written 1.6590, which reads one way only);
     €1,250 with its sign in front is written the English way, and stays a thousand and more */
  const commas = showsComma(rows);
  return got.map((r, i) => r.map((v, c) => {
    if (v !== rows[i][c]) return v;
    const pc = /^\s*(-?)(\d+|\d+\.\d{1,2}|(?:\d{1,3}(?:\.\d{3})+|\d+),\d+)\s?%\s*$/.exec(v);
    if (pc) return `${pc[1]}${pc[2].includes(',') ? pc[2].replace(/\./g, '').replace(',', '.') : pc[2]}%`;
    const m = SIGNED.exec(v);
    if (!m || !!m[2] === !!m[5] || (m[1] && m[3]) || (m[1] === '(') !== !!m[6]) return v;
    const n = m[4], price = commas && /^\d{1,3},\d{3}$/.test(n) && !FRONT.test(v), whole = !price && /^[1-9]\d{0,2}(?:(?:\.\d{3})+|(?:,\d{3})+)$/.test(n) && !(n.includes('.') && points.has(c));
    const x = price ? `${n.replace(',', '.')}0` : whole ? n.replace(/[.,]/g, '') : /^\d+(\.\d+)?$/.test(n) ? n
      : /^(\d{1,3}(\.\d{3})+|\d{1,3}([ \u00a0\u202f]\d{3})+|\d+),\d+$/.test(n) ? n.replace(/[. \u00a0\u202f]/g, '').replace(',', '.')
      : /^\d{1,3}([ \u00a0\u202f]\d{3})+$/.test(n) ? n.replace(/\D/g, '') : '';
    return x ? `${m[1] || m[3]}${m[2] || m[5]}${x}${m[6]}` : v;
  }));
}
/* ( or -, the sign or - after it, the number, the sign after it, ) */
const SIGNED = /^\s*(\(|-|)\s*([$€£¥]?)\s*(-?)\s*(\d[\d.,]*|\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:,\d+)?)\s*([$€£¥]?)\s*(\)?)\s*$/;
const FRONT = /[$€£¥]\s*-?\d{1,3},\d{3}\D*$/;
const COMMA = /^\s*-?(\d{1,3}(\.\d{3})+|\d{1,3}([ \u00a0\u202f]\d{3})+|\d+),\d+\s*$/;
/* a number written with a decimal comma (12,5 € and 12,5% show it too; 1,234 € does not) */
const showsComma = (rows: string[][]) => rows.some(r => r.some(v => COMMA.test(v) || (/[$€£¥%]/.test(v) && !/,\d{3}\D*$/.test(v) && COMMA.test(v.replace(/[$€£¥%\s]/g, '')))));
function plainNumbers(rows: string[][]): string[][] {
  const comma = COMMA, thousands = /^\s*-?[1-9]\d{0,2}(\.\d{3})+\s*$/;
  /* (192.168.100.200 is an address) */
  const address = (v: string) => /^\s*\d{1,3}(\.\d{1,3}){3}\s*$/.test(v) && v.split('.').every(n => Number(n) < 256), grouped = (v: string) => thousands.test(v) && !address(v);
  const some = showsComma(rows), points = new Set<number>();
  if (some) for (const r of rows) r.forEach((v, c) => { if (address(v) || (/^\s*-?\d*\.\d+\s*$/.test(v) && !grouped(v))) points.add(c); });
  return rows.map(r => r.map((v, c) => (comma.test(v) ? v.trim().replace(/[. \u00a0\u202f]/g, '').replace(',', '.')
    : some && grouped(v) && !points.has(c) ? v.trim().replace(/\./g, '')
    : /^\s*-?\d{1,2}(,\d{2})+,\d{3}(\.\d+)?\s*$/.test(v) ? v.trim().replace(/,/g, '') : v)));
}

/** Whether a tab file's numbers are written with a decimal comma. A tab file may use either mark, so it has to show it:
 *  a number only a decimal comma can make (1,5 or 1.234,56), and none with a decimal point. */
function tabCommas(rows: string[][]): boolean {
  let comma = false;
  for (const r of rows) for (const w of r) {
    /* (12,5 € and 12,5% show it too) */
    const v = w.replace(/^(\s*-?)\s*[$€£¥]\s*(?=\d)|(\d)\s*[$€£¥%]\s*$/g, '$1$2');
    if (/^\s*-?\d{1,3}(,\d{3})*\.\d+\s*$/.test(v) && !/^\s*-?[1-9]\d{0,2}\.\d{3}\s*$/.test(v)) return false;
    if (/^\s*-?(\d+|\d{1,3}(\.\d{3})+|\d{1,3}([ \u00a0\u202f]\d{3})+),(\d{1,2}|\d{4,})\s*$/.test(v) || /^\s*-?0,\d+\s*$/.test(v) || /^\s*-?\d{1,3}(\.\d{3})+,\d+\s*$/.test(v)) comma = true;
  }
  return comma;
}

/** The columns of a comma-separated file whose amounts are written with a decimal comma, in quotes ("1.234,56 €"), with
 *  those numbers in the form the app reads; the other columns stay as they are. Such a file uses the decimal point as a
 *  rule, so a column has to show it with a number that reads no other way (1.234,56 or 12,50 €; a bare 1,2 may be a
 *  list), and none with a decimal point; one of signed amounts alone (1.234 €) goes with a column that does. `unclear`:
 *  an amount that could be a thousand and more or a decimal, where nothing in the file tells. */
function quotedCommas(rows: string[][]): { rows: string[][]; unclear?: string } {
  const shows = new Set<number>(), points = new Set<number>(), open = new Map<number, string>();
  for (const r of rows) r.forEach((v, c) => {
    if (!/\d[.,]\d/.test(v)) return;
    const m = SIGNED.exec(v), n = m?.[4] ?? v.trim().replace(/^-/, ''), sign = !!m && (!!m[2] || !!m[5]);
    if (/^\d{1,3}(\.\d{3})+,\d+$/.test(n) || (sign && /^\d+,\d{1,2}$/.test(n))) shows.add(c);
    else if (/^(\d{1,3}(,\d{3})+|\d+)\.\d+$/.test(n) && !/^[1-9]\d{0,2}\.\d{3}$/.test(n)) points.add(c);
    else if (sign && /^[1-9]\d{0,2}\.\d{3}$/.test(n) && !open.has(c)) open.set(c, v.trim());
  });
  const take = new Set([...shows, ...(shows.size ? open.keys() : [])].filter(c => !points.has(c)));
  const unclear = [...open].find(([c]) => !take.has(c) && !points.has(c))?.[1], tell = unclear === undefined ? {} : { unclear };
  if (!take.size) return { rows, ...tell };
  const got = decimalCommas(rows.map(r => r.map((v, c) => (take.has(c) ? v : ''))));
  return { rows: rows.map((r, i) => r.map((v, c) => (take.has(c) ? got[i][c] : v))), ...tell };
}

/** A value for a CSV file: text that a spreadsheet would run as a formula (=, +, -, @ at the start) gets a leading '
 *  so opening the CSV never runs anything. A plain phone number or amount (+1 555 0100, -5) cannot run anything and
 *  is written as it is. */
export function csvSafe(t: string): string {
  /* a plain number (-5, -1.5) or a phone number (+1 555 0100) stays as it is; a sum such as -5-3 would be worked out.
     Text that begins with ' before one of those ('@north) gets one more, as readTable takes one off */
  return (/^'*([ ]*[=+\-@]|[\t\r])/.test(t) && !/^(-[\d.]*|\+[\d\s().]*)$/.test(t)) ? `'${t}` : t;
}

export interface Table { rows: string[][]; notes: string[]; text: [number, number][]; /** cells whose number was put in the app's own form (1.234 € as €1234), as the file writes them: saved back so while they are not changed */ was?: [number, number, string][] }

/** A CSV or TSV file as the rows of one sheet. Only what fits a sheet is kept, and what did not is said in `notes`;
 *  the ' that csvSafe (PDFBrick's own CSV export) put before text such as =SUM(A1) is taken off again, and those
 *  cells are listed in `text` so they stay text. Runs in the reader worker. */
export function readTable(bytes: Uint8Array, name: string): Table {
  const notes: string[] = [];
  const { text: s, enc } = readText(bytes);
  if (enc === 'windows-1252') notes.push(t('The file is not in UTF-8, so it was read as Windows text (Windows-1252); check that accented letters look right.'));
  const sep = guessSeparator(s, name);
  let rows = parseDelimited(s, sep, notes, MAX_ROWS + 1);
  const was: [number, number, string][] = [];
  const quoted = sep === ',' ? quotedCommas(rows) : undefined;
  if (quoted?.unclear) notes.push(t('{amount} may be a thousand and more or a decimal, and nothing else in the file tells which. Check these amounts.', { amount: quoted.unclear }));
  /* (€1,250 beside 12,50 €: taken for 1250, and said) */
  const either = sep === ';' && showsComma(rows) ? rows.flat().find(v => FRONT.test(v) && SIGNED.test(v)) : undefined;
  if (either) notes.push(t('{amount} may be a thousand and more or a decimal, and nothing else in the file tells which. Check these amounts.', { amount: either.trim() }));
  if (sep === ';' || (quoted && quoted.rows !== rows) || (sep === '\t' && tabCommas(rows))) {
    const own = rows; rows = quoted?.rows ?? decimalCommas(own);
    /* (1.25 goes back as 1,25 by itself: see csvFileBytes; 1.000 goes back as 1000, as it would be taken for 1,000) */
    rows.forEach((r, ri) => { if (ri < MAX_ROWS) r.forEach((v, ci) => { if (ci < MAX_COLS && v !== own[ri][ci] && !/^\s*-?\d+\.\d+\s*$/.test(own[ri][ci]) && (sep !== ';' || v.replace('.', ',') !== own[ri][ci] || !/^-?\d+\.\d+$/.test(v))) was.push([ri, ci, own[ri][ci]]); }); });
  }
  if (rows.length > MAX_ROWS) { rows.length = MAX_ROWS; notes.push(t('The file has more than {rows} rows, the most a sheet holds; the rows after that were left out.', { rows: MAX_ROWS.toLocaleString(currentLang()) })); }
  let wide = 0;
  for (const r of rows) if (r.length > MAX_COLS) { wide = Math.max(wide, r.length); r.length = MAX_COLS; }
  if (wide) notes.push(t('The file has rows of {cols} columns; a sheet holds {max}, so the columns after that were left out.', { cols: wide.toLocaleString(currentLang()), max: MAX_COLS.toLocaleString(currentLang()) }));
  const text: [number, number][] = [];
  rows.forEach((r, ri) => r.forEach((v, ci) => { if (/^''*([ ]*[=+\-@]|[\t\r])/.test(v)) { r[ci] = v.slice(1); text.push([ri, ci]); } }));
  return { rows, notes, text, ...(was.length ? { was } : {}) };
}
