// Tables → Excel. One sheet per table; numbers become numbers; the first row is bold.
import { x, XML, zip, coreProps } from './ooxml';
import { dayColumn } from '../database/model';

export interface Sheet { name: string; rows: string[][] }

const col = (n: number) => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
/* currency symbols a number may carry and the number format that shows each: a symbol added here gets its own cell
   style in styles.xml below (the first is style 3, the next 4, and so on) */
const CURRENCIES: [string, string][] = [['$', '#,##0.00'], ['€', '#,##0.00'], ['£', '#,##0.00'], ['¥', '#,##0'], ['₹', '#,##0.00']];
const CUR: Record<string, number> = Object.fromEntries(CURRENCIES.map(([c], i) => [c, 3 + i]));
const CUR_AT = new RegExp(`^[${CURRENCIES.map(([c]) => c).join('')}]|[${CURRENCIES.map(([c]) => c).join('')}]$`);

/**
 * What a table cell reads as: a number and the style that shows it, or null for text. Reads 1,234.56, 12% and 12 %,
 * $1,234.50 and ₹1,23,456.78 (Indian grouping), (250.00) and 250.00- for negatives, 1'234.56 (grouped with '), and
 * 1 234,56 or 1.234,56 with a decimal comma. A code with leading zeros (00123)
 * and a digit string longer than a spreadsheet keeps exactly (over 15 digits: account and card numbers) stay text.
 */
export function numberOf(text: string, comma = false): { n: number; s?: number } | null {
  let t = text.trim(), neg = false;
  /* ("$ -" is how Excel's accounting format shows 0) */
  const nil = /^(\S+)\s*[-−–]$/.exec(t); if (nil && Object.hasOwn(CUR, nil[1])) return { n: 0, s: CUR[nil[1]] };
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1).trim(); }
  if (/^[-−]/.test(t)) { neg = !neg; t = t.slice(1).trim(); } else if (/-$/.test(t)) { neg = !neg; t = t.slice(0, -1).trim(); }
  const cur = CUR_AT.exec(t)?.[0];
  if (cur) t = (t.startsWith(cur) ? t.slice(cur.length) : t.slice(0, -cur.length)).trim();
  /* (Excel's accounting format: "$ (1,250.50)" is a minus) */
  if (cur && !neg && /^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1).trim(); }
  if (cur && /^[-−]/.test(t)) { neg = !neg; t = t.slice(1).trim(); }
  const pct = !cur && t.endsWith('%'); if (pct) t = t.slice(0, -1).trim();
  let v: string;
  if (comma && !pct && /^\d{1,3}(\.\d{3})+$/.test(t)) v = t.replace(/\./g, '');
  else if (comma && /^\d+,\d+$/.test(t)) v = t.replace(',', '.');
  else if (/^(?!0+,)\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) || /^(?!0+,)\d{1,2}(,\d{2})+,\d{3}(\.\d+)?$/.test(t) || /^\d+(\.\d+)?$/.test(t)) v = t.replace(/,/g, '');
  else if (/^\d{1,3}([ \u00a0\u202f.'’]\d{3})+(,\d+)?$/.test(t) || /^(\d+,\d{1,2}|0,\d+)$/.test(t)) v = t.replace(/[ \u00a0\u202f.'’]/g, '').replace(',', '.');
  else if (/^\d{1,3}([ \u00a0\u202f'’]\d{3})+(\.\d+)?$/.test(t)) v = t.replace(/[ \u00a0\u202f'’]/g, '');
  else return null;
  if (/^0\d/.test(v) || v.replace(/\D/g, '').replace(/^0+/, '').length > 15) return null;
  const n = (Number(v) / (pct ? 100 : 1)) * (neg ? -1 : 1);
  return Number.isFinite(n) ? { n, s: pct ? 2 : cur ? CUR[cur] : undefined } : null;
}

/** Whether a document writes its numbers with a decimal comma (1.234,50 · 12,5 · 1.234.567) and nowhere with a decimal
 *  point: "1.234" there is a thousand and more, not one and a bit. */
export function commaDecimals(cells: Iterable<string>): boolean {
  let comma = false;
  for (const c of cells) {
    const t = c.replace(/[^\d.,]+/g, ' ').trim(); if (!/^\d[\d., ]*$/.test(t) || !numberOf(c, true) && !numberOf(c)) continue;
    if (/,\d{3}[,.]|^[\d ]+\.(\d{1,2}|\d{4,})$/.test(t) || /^0\.\d/.test(t)) return false;
    if (/\.\d{3}[,.]|^[\d .]+,(\d{1,2}|\d{4,})$/.test(t)) comma = true;
  }
  return comma;
}

/* what a column's own amounts show: a decimal comma, a decimal point, or only thousands grouped with commas */
function marks(cells: string[]): { comma: boolean; point: boolean; grouped: boolean } {
  const out = { comma: false, point: false, grouped: false };
  for (const c of cells) {
    const t = c.replace(/[^\d.,]+/g, ' ').trim(); if (!/^\d[\d., ]*$/.test(t) || !numberOf(c, true) && !numberOf(c)) continue;
    if (/,\d{3}[,.]|^[\d ]+\.(\d{1,2}|\d{4,})$/.test(t) || /^0\.\d/.test(t)) out.point = true;
    else if (/\.\d{3}[,.]|^[\d .]+,(\d{1,2}|\d{4,})$/.test(t)) out.comma = true;
    else if (/^[1-9]\d{0,2},\d{3}$/.test(t)) out.grouped = true;
  }
  return out;
}
const SIGN = /[$€£¥₹]/, NO_CENTS = /[¥₩]|(?<![A-Z])(?:JPY|KRW|VND|CLP|ISK)(?![A-Z])/;
/* one point or comma and three digits after it, which may be a thousand and more or a decimal */
/* the euro after its amount, whatever follows: 1.250 €, (1.250 €), 1.250 €-, 1.250 €* */
const EURO_AFTER = /\d\D*€/;
/* a sign in front and a comma (€1,250) is the English way, unless others there write € 4,98 */
const FRONT = /^\D*[$€£¥₹]\s*-?\d{1,3},\d{3}\D*$/, FRONT_COMMA = /^\D*[$€£¥₹]\s*-?[\d.]*\d,\d{1,2}\D*$/;
const EITHER = /^\D*[1-9]\d{0,2}[.,]\d{3}\D*$/;
interface Reading { comma: boolean; /** nothing told: the likelier of the two */ guess?: boolean; /** a day and a month (02.10), kept as written */ day?: boolean }
/** How each column of the tables writes its numbers, as a reader of one cell: whether its comma is the decimal mark. What
 *  is nearest says it first: the column's own amounts; a decimal comma in the same table; a price times a quantity that
 *  makes the total beside it; a decimal point among the table's other amounts with a sign (a version 2.15 beside the
 *  prices says nothing of them); then the whole document. Where nothing does, 1.250 € is a thousand and more, €1.250 and
 *  $1.250 are decimals, as each is mostly written, and `guess` says so; also where only another currency's amounts tell. */
function readerOf(sheets: { rows: string[][] }[]): (sheet: number, col: number, cell: string, row: number) => Reading {
  const doc = commaDecimals(sheets.flatMap(s => s.rows.flat())), said = marks(sheets.flatMap(s => s.rows.flat())), signed = marks(sheets.flatMap(s => s.rows.flat()).filter(v => SIGN.test(v))), front = sheets.some(s => s.rows.some(r => r.some(v => FRONT_COMMA.test(v))));
  /* (several tables on one sheet stand apart by a row of no cells: each is read by itself) */
  const parts = sheets.map(s => {
    let k = 0; const at = s.rows.map(r => (r.length ? k : k++)), tables = Array.from({ length: k + 1 }, (): string[][] => []); s.rows.forEach((r, i) => tables[at[i]].push(r));
    return { at, tables: tables.map(rows => {
      const cells = rows.flat(), cols = Array.from({ length: rows.reduce((m, r) => Math.max(m, r.length), 0) }, (_, c) => rows.map(r => r[c] ?? '')), own = cols.map(marks), all = marks(cells);
      const day = cols.map((xs, c) => { const from = xs.findIndex(x => /\d/.test(x) && !!numberOf(x, true) || /^0\d\.\d/.test(x.trim())); return from >= 0 && /^\s*\d{1,2}\.\d{1,2}\.?\s*$/.test(xs[from]) && dayColumn(xs.slice(0, from), xs.slice(from), own.some((m, i) => i !== c && m.comma && !m.point)); });
      return { cols: own, all, signed: marks(cells.filter(v => SIGN.test(v))), english: cells.some(v => FRONT.test(v)), day, product: cols.map((xs, c) => (own[c].point || own[c].comma || !xs.some(x => EITHER.test(x.trim())) ? undefined : byProduct(cols, c))) };
    }) };
  });
  const signs = (v: string) => SIGN.exec(v)?.[0] ?? '', shown = new Set(sheets.flatMap(s => s.rows.flat()).filter(v => { const m = marks([v]); return SIGN.test(v) && (m.point || m.comma); }).map(signs));
  const foreign = (cell: string) => (cell.includes('.') && SIGN.test(cell) && EITHER.test(cell) && shown.size > 0 && !shown.has(signs(cell)) ? { guess: true } : {});
  return (i, c, cell, row) => {
    const p = parts[i], table = p.tables[p.at[row] ?? 0], own = table.cols[c];
    if (table.day[c]) return { comma: false, day: true };
    if (own.point !== own.comma) return { comma: own.comma };
    if (own.point) return { comma: false };
    /* (no cents in yen and won: 12,000 ¥ and 12.000 ¥ are both twelve thousand) */
    if (EITHER.test(cell) && NO_CENTS.test(cell)) return { comma: cell.includes('.') };
    const english = table.english && !front && cell.includes('.');
    if (!FRONT.test(cell) && !table.signed.point && (table.signed.comma || (table.all.comma && !table.all.point && !english))) return { comma: true, ...foreign(cell) };
    if (table.product[c] !== undefined && EITHER.test(cell)) return { comma: table.product[c] === cell.includes(',') };
    if (FRONT.test(cell)) return { comma: front, ...(!front && signed.comma ? { guess: true } : {}) };
    if (table.signed.comma !== table.signed.point && (table.signed.comma || SIGN.test(cell))) return { comma: table.signed.comma, ...foreign(cell) };
    /* (€1.125 beside €1,125: the comma groups there, so the point is a decimal) */
    if (table.english && !front && !table.signed.comma && cell.includes('.')) return { comma: false };
    if (table.all.comma && !table.all.point) return { comma: true };
    if (doc) return { comma: true, ...foreign(cell) };
    if (SIGN.test(cell) && signed.point && !signed.comma) return { comma: false, ...foreign(cell) };
    if (!EITHER.test(cell)) return { comma: false };
    /* (1,250 alone is a thousand far more often; with the euro after it, it may be a price) */
    if (cell.includes(',')) return { comma: false, ...(EURO_AFTER.test(cell) && !said.point ? { guess: true } : {}) };
    if (own.grouped || (!SIGN.test(cell) && said.point)) return { comma: false };
    return { comma: EURO_AFTER.test(cell) || /€\s+\S/.test(cell), ...(!/€/.test(cell) && said.point ? {} : { guess: true }) };
  };
}
/** Whether a column's 1.659 (or 1,659) is a decimal, by what it makes with two other columns: 40 × 1.659 = 66.36. Only
 *  where one of the two readings fits every line and the other does not, and only by cells that read one way: a sum of
 *  2.500 € is as unclear as the price, and proves nothing. */
function byProduct(cols: string[][], c: number): boolean | undefined {
  const lines = cols[c].map((_, r) => r).filter(r => EITHER.test(cols[c][r].trim()) && !!numberOf(cols[c][r], true)).slice(0, 200), value = (k: number, r: number) => { const x = (cols[k][r] ?? '').trim(); return EITHER.test(x) ? undefined : numberOf(x, /,\d{1,2}\D*$/.test(x))?.n; };
  if (!lines.length || cols.length > 30) return undefined;
  for (let a = 0; a < cols.length; a++) for (let b = 0; b < cols.length; b++) {
    if (a === b || a === c || b === c) continue;
    let small = true, big = true, n = 0;
    for (const r of lines) {
      const x = value(a, r), y = value(b, r); if (!x || !y) continue;
      const digits = Number(cols[c][r].replace(/\D/g, '')), near = (v: number) => Math.abs(Math.abs(x * v) - Math.abs(y)) <= 0.0051;
      n++; small &&= near(digits / 1000); big &&= near(digits);
    }
    if (n && small !== big) return small;
  }
  return undefined;
}
/** The first amount that may be a thousand and more or a decimal (1.250 €) where nothing in the document told which. */
export function unclearAmount(sheets: { rows: string[][] }[]): string | undefined {
  const how = readerOf(sheets);
  for (const [i, s] of sheets.entries()) for (const [r, row] of s.rows.entries()) for (const [c, v] of row.entries()) if (EITHER.test(v.trim()) && numberOf(v) && how(i, c, v.trim(), r).guess) return v.trim();
  return undefined;
}

export function buildXlsx(sheets: Sheet[], title: string): Uint8Array {
  const files: Record<string, string> = {};
  const names = new Set<string>();
  const safe = (n: string) => { let s = n.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || 'Sheet'; let k = 1, t = s; while (names.has(t.toLowerCase())) { const end = ` ${++k}`; t = s.slice(0, 31 - end.length) + end; } names.add(t.toLowerCase()); return t; };
  const titled = sheets.map(s => ({ ...s, name: safe(s.name) }));
  const how = readerOf(sheets);
  titled.forEach((s, i) => {
    /* (counted row by row: a sheet of a hundred thousand rows or more is too many to spread into Math.max at once) */
    const widths = (s.rows[0] ?? []).map((_, c) => Math.min(60, s.rows.reduce((m, r) => Math.max(m, (r[c] ?? '').length + 2), 8)));
    /* the first row is headings (2024 there is a year, kept as text), unless it holds amounts: a table going on from the
       page before starts with one, which a sum would leave out as text */
    const headed = !(s.rows[0] ?? []).some(v => { const t = v.trim(); return /\d[.,]\d|\p{Sc}/u.test(t) && !!numberOf(t); });
    const rows = s.rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
      const ref = `${col(ci)}${ri + 1}`, st = ri === 0 && headed ? ' s="1"' : '';
      const t = v.trim();
      /* (02.10 in a column of amounts is 2.10; in one of dates all stay as written) */
      const as = ri > 0 || !headed ? how(i, ci, t, ri) : null, num = as && !as.day ? numberOf(/^0\d\.\d{2}$/.test(t) ? t.slice(1) : t, as.comma) : null;
      if (num) return `<c r="${ref}"${num.s ? ` s="${num.s}"` : ''}><v>${num.n}</v></c>`;
      return t ? `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${x(v)}</t></is></c>` : '';
    }).join('')}</row>`).join('');
    files[`xl/worksheets/sheet${i + 1}.xml`] = `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0">${headed ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}</sheetView></sheetViews><cols>${widths.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData></worksheet>`;
  });
  files['xl/workbook.xml'] = `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${titled.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}" r:id="rIdS${i + 1}"/>`).join('')}</sheets></workbook>`;
  files['xl/_rels/workbook.xml.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${titled.map((_, i) => `<Relationship Id="rIdS${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rIdSt" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  files['xl/styles.xml'] = `${XML}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="${CURRENCIES.length}">${CURRENCIES.map(([c, f], i) => `<numFmt numFmtId="${164 + i}" formatCode="&quot;${c}&quot;${f}"/>`).join('')}</numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${3 + CURRENCIES.length}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>${CURRENCIES.map((_, i) => 164 + i).map(f => `<xf numFmtId="${f}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join('')}</cellXfs></styleSheet>`;
  files['docProps/core.xml'] = coreProps(title);
  files['_rels/.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
  files['[Content_Types].xml'] = `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${titled.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;
  return zip(files);
}

/** One CSV cell. Text starting = + - @ (or a tab or return) is written after a ' so a spreadsheet opening the file
 *  never runs it as a formula (a PDF's text can be anything), as Sheets' own CSV does; numbers stay as they are. */
export function csvCell(text: string): string {
  const c = /^[=+\-@\t\r]/.test(text) && !numberOf(text) ? `'${text}` : text;
  return /[",\r\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c;
}

/** A document's tables made ready to be read cell by cell for Excel: words deleted with tracking on are left out (as
 *  in the document once its changes are accepted), and a cell's paragraphs, lines and list items stay on lines of
 *  their own rather than run together ("Line oneLine two"). */
export function cellTexts(root: HTMLElement): void {
  root.querySelectorAll('del[data-rev]').forEach(e => e.remove());
  root.querySelectorAll('td br, th br').forEach(b => b.replaceWith('\n'));
  for (const cell of root.querySelectorAll('td, th')) {
    const blocks = [...cell.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, div, pre, blockquote')].filter(b => b.closest('td, th') === cell && !b.querySelector('p, li, div'));
    blocks.slice(1).forEach(b => b.before('\n'));
  }
}

/** An HTML table as rows of cell text on its grid: a cell spanning columns or rows keeps the columns it covers (left
 *  empty after it and under it), so the cells after it stay under their own headings. */
export function tableRows(t: HTMLTableElement): string[][] {
  const out: string[][] = [];
  [...t.rows].forEach((r, ri) => {
    const row = (out[ri] ??= []);
    let col = 0;
    for (const c of r.cells) {
      while (row[col] !== undefined) col++;
      const cs = Math.max(1, c.colSpan), rs = Math.max(1, c.rowSpan);
      for (let dr = 0; dr < rs; dr++) for (let dc = 0; dc < cs; dc++) (out[ri + dr] ??= [])[col + dc] = dr || dc ? '' : c.textContent?.trim() ?? '';
      col += cs;
    }
  });
  return out.map(r => Array.from(r, v => v ?? ''));
}
