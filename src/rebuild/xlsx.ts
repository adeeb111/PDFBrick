// Tables → Excel. One sheet per table; numbers become numbers; the first row is bold.
import { x, XML, zip, coreProps } from './ooxml';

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
  if (comma && /^\d{1,3}(\.\d{3})+$/.test(t)) v = t.replace(/\./g, '');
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
/** How each column of the tables writes its numbers, as a reader of one cell: whether its comma is the decimal mark. The
 *  column's own amounts say it first (a version 2.15 beside the prices says nothing of them), then the whole document.
 *  Where neither does, an amount with its sign and three digits after its only point (1.250 €) is a whole amount: no
 *  price has thousandths. In dollars or pounds a decimal point anywhere in the document keeps it a price ($1.250). */
export function commaReader(sheets: { rows: string[][] }[]): (sheet: number, col: number, cell: string) => boolean {
  const all = sheets.flatMap(s => s.rows.flat()), doc = commaDecimals(all), said = marks(all);
  const cols = sheets.map(s => Array.from({ length: s.rows.reduce((m, r) => Math.max(m, r.length), 0) }, (_, c) => marks(s.rows.map(r => r[c] ?? ''))));
  return (i, c, cell) => {
    const own = cols[i][c]; if (own.point !== own.comma) return own.comma;
    if (own.point) return false;
    if (doc) return true;
    if (own.grouped || !/^\D*[1-9]\d{0,2}\.\d{3}\D*$/.test(cell)) return false;
    return /€/.test(cell) || (/[$£¥₹]/.test(cell) && !said.point && !said.grouped);
  };
}

export function buildXlsx(sheets: Sheet[], title: string): Uint8Array {
  const files: Record<string, string> = {};
  const names = new Set<string>();
  const safe = (n: string) => { let s = n.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || 'Sheet'; let k = 1, t = s; while (names.has(t.toLowerCase())) { const end = ` ${++k}`; t = s.slice(0, 31 - end.length) + end; } names.add(t.toLowerCase()); return t; };
  const titled = sheets.map(s => ({ ...s, name: safe(s.name) }));
  const comma = commaReader(sheets);
  titled.forEach((s, i) => {
    /* (counted row by row: a sheet of a hundred thousand rows or more is too many to spread into Math.max at once) */
    const widths = (s.rows[0] ?? []).map((_, c) => Math.min(60, s.rows.reduce((m, r) => Math.max(m, (r[c] ?? '').length + 2), 8)));
    /* the first row is headings (2024 there is a year, kept as text), unless it holds amounts: a table going on from the
       page before starts with one, which a sum would leave out as text */
    const headed = !(s.rows[0] ?? []).some(v => { const t = v.trim(); return /\d[.,]\d|\p{Sc}/u.test(t) && !!numberOf(t); });
    const rows = s.rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
      const ref = `${col(ci)}${ri + 1}`, st = ri === 0 && headed ? ' s="1"' : '';
      const t = v.trim();
      const num = ri > 0 || !headed ? numberOf(t, comma(i, ci, t)) : null;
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
