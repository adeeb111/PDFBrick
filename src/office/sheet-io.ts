// Spreadsheet files: .xlsx (values, formulas, basic formatting, column widths) and CSV/TSV.
import { unzipSync, strFromU8 } from 'fflate';
import { x, XML, zip, coreProps } from '../rebuild/ooxml';
import { colName, parseRef, type NumFmt } from './formula';

import type { Chart } from './chart';

export interface Style { b?: boolean; i?: boolean; color?: string; fill?: string; align?: 'left' | 'center' | 'right'; fmt?: NumFmt }
export interface Sheet { /** stays the same when the sheet is renamed: live items find their sheet by it */ id?: string; name: string; cells: Map<string, string>; styles: Map<string, Style>; colW: Map<number, number>; freeze: boolean; charts?: Chart[] }
export const key = (r: number, c: number) => `${r},${c}`;
export const unkey = (k: string) => k.split(',').map(Number) as [number, number];
export const sheetId = () => `S${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const newSheet = (name: string): Sheet => ({ id: sheetId(), name, cells: new Map(), styles: new Map(), colW: new Map(), freeze: false });

export function used(s: Sheet) {
  let rows = 0, cols = 0;
  for (const k of new Set([...s.cells.keys(), ...s.styles.keys()])) { const [r, c] = unkey(k); if (s.cells.get(k) || s.styles.has(k)) { rows = Math.max(rows, r + 1); cols = Math.max(cols, c + 1); } }
  return { rows, cols };
}

// ---------------------------------------------------------------- CSV / TSV
export function parseDelimited(text: string, sep: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false;
  const t = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"' && cell === '') q = true; else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
export function toDelimited(rows: string[][], sep = ','): string {
  const q = (v: string) => (v.includes(sep) || /["\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map(r => r.map(q).join(sep)).join('\r\n');
}

// ---------------------------------------------------------------- .xlsx in
export function readXlsx(bytes: Uint8Array): Sheet[] {
  const z = unzipSync(bytes);
  const xml = (p: string) => new DOMParser().parseFromString(z[p] ? strFromU8(z[p]) : '<x/>', 'application/xml');
  const all = (d: Document | Element, n: string) => [...d.getElementsByTagName('*')].filter(e => e.localName === n);
  const wb = xml('xl/workbook.xml'), rels = xml('xl/_rels/workbook.xml.rels');
  const rel = new Map(all(rels, 'Relationship').map(r => [r.getAttribute('Id')!, r.getAttribute('Target')!]));
  const shared = all(xml('xl/sharedStrings.xml'), 'si').map(si => all(si, 't').map(t => t.textContent ?? '').join(''));
  // styles: cellXfs → bold/italic/colour/fill/alignment/number format
  const st = xml('xl/styles.xml');
  const fonts = all(st, 'font').map(f => ({ b: all(f, 'b').length > 0, i: all(f, 'i').length > 0, color: all(f, 'color')[0]?.getAttribute('rgb')?.slice(-6) }));
  const fills = all(st, 'fill').map(f => all(f, 'fgColor')[0]?.getAttribute('rgb')?.slice(-6));
  const xfsEl = all(st, 'cellXfs')[0];
  const xfs: Style[] = (xfsEl ? [...xfsEl.children].filter(e => e.localName === 'xf') : []).map(xf => {
    const f = fonts[Number(xf.getAttribute('fontId') ?? 0)], fill = fills[Number(xf.getAttribute('fillId') ?? 0)], n = Number(xf.getAttribute('numFmtId') ?? 0);
    const al = all(xf, 'alignment')[0]?.getAttribute('horizontal');
    const fmt: NumFmt | undefined = [9, 10].includes(n) ? 'percent' : [14, 15, 16, 17, 22].includes(n) || n >= 164 && /[dmy]/i.test(all(st, 'numFmt').find(e => e.getAttribute('numFmtId') === String(n))?.getAttribute('formatCode') ?? '') ? 'date' : [7, 8, 5, 6, 44].includes(n) ? 'currency' : [2, 4, 39, 40].includes(n) ? 'number' : n === 49 ? 'text' : undefined;
    const s: Style = {};
    if (f?.b) s.b = true; if (f?.i) s.i = true;
    if (f?.color && f.color !== '000000') s.color = `#${f.color}`;
    if (fill && fill !== 'FFFFFF') s.fill = `#${fill}`;
    if (al === 'center' || al === 'right' || al === 'left') s.align = al;
    if (fmt) s.fmt = fmt;
    return s;
  });
  return all(wb, 'sheet').map(sh => {
    const target = rel.get((sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || sh.getAttribute('r:id')) ?? '') ?? '';
    const d = xml(`xl/${target.replace(/^\/?xl\//, '').replace(/^\.\//, '')}`);
    const s = newSheet(sh.getAttribute('name') ?? 'Sheet');
    for (const c of all(d, 'c')) {
      const ref = parseRef(c.getAttribute('r') ?? ''); if (!ref) continue;
      const k = key(ref.r, ref.c), t = c.getAttribute('t'), f = all(c, 'f')[0]?.textContent, v = all(c, 'v')[0]?.textContent ?? '';
      const val = f ? `=${f}` : t === 's' ? shared[Number(v)] ?? '' : t === 'inlineStr' ? all(c, 't').map(e => e.textContent).join('') : t === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : v;
      if (val !== '') s.cells.set(k, val);
      const xs = xfs[Number(c.getAttribute('s') ?? 0)]; if (xs && Object.keys(xs).length) s.styles.set(k, { ...xs });
    }
    for (const col of all(d, 'col')) { const w = Number(col.getAttribute('width')); for (let i = Number(col.getAttribute('min')); i <= Math.min(Number(col.getAttribute('max')), 200); i++) s.colW.set(i - 1, Math.round(w * 7 + 5)); }
    s.freeze = all(d, 'pane').some(p => p.getAttribute('state') === 'frozen');
    return s;
  });
}

// ---------------------------------------------------------------- .xlsx out
export function writeXlsx(sheets: Sheet[], title: string, values?: (s: Sheet, r: number, c: number) => unknown): Uint8Array {
  const styleKeys: string[] = [''];
  const styleId = (s?: Style) => { if (!s) return 0; const k = JSON.stringify(s); let i = styleKeys.indexOf(k); if (i < 0) { styleKeys.push(k); i = styleKeys.length - 1; } return i; };
  const files: Record<string, string> = {};
  sheets.forEach((s, i) => {
    const { rows, cols } = used(s);
    const byRow = new Map<number, string[]>();
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const k = key(r, c), raw = s.cells.get(k) ?? '', st = s.styles.get(k), sid = styleId(st);
      if (!raw && !sid) continue;
      const ref = `${colName(c)}${r + 1}`, sa = sid ? ` s="${sid}"` : '';
      let cell: string;
      if (raw.startsWith('=')) { const v = values?.(s, r, c); cell = `<c r="${ref}"${sa}${typeof v === 'string' ? ' t="str"' : typeof v === 'boolean' ? ' t="b"' : ''}><f>${x(raw.slice(1))}</f>${v !== undefined && v !== null && typeof v !== 'object' ? `<v>${x(typeof v === 'boolean' ? (v ? '1' : '0') : String(v))}</v>` : ''}</c>`; }
      else if (raw && st?.fmt !== 'text' && /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(raw.trim())) cell = `<c r="${ref}"${sa}><v>${raw.trim()}</v></c>`;
      else if (/^(TRUE|FALSE)$/i.test(raw.trim())) cell = `<c r="${ref}"${sa} t="b"><v>${/^TRUE$/i.test(raw.trim()) ? 1 : 0}</v></c>`;
      else cell = raw ? `<c r="${ref}"${sa} t="inlineStr"><is><t xml:space="preserve">${x(raw)}</t></is></c>` : `<c r="${ref}"${sa}/>`;
      (byRow.get(r) ?? byRow.set(r, []).get(r)!).push(cell);
    }
    const colsXml = [...s.colW].sort((a, b) => a[0] - b[0]).map(([c, w]) => `<col min="${c + 1}" max="${c + 1}" width="${Math.max(2, (w - 5) / 7).toFixed(2)}" customWidth="1"/>`).join('');
    files[`xl/worksheets/sheet${i + 1}.xml`] = `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${i === 0 ? ' tabSelected="1"' : ''}>${s.freeze ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}</sheetView></sheetViews>${colsXml ? `<cols>${colsXml}</cols>` : ''}<sheetData>${[...byRow].sort((a, b) => a[0] - b[0]).map(([r, cs]) => `<row r="${r + 1}">${cs.join('')}</row>`).join('')}</sheetData></worksheet>`;
  });
  // styles: one font, fill and format entry per used style
  const st = styleKeys.map(k => (k ? JSON.parse(k) as Style : {}));
  const fmtId = (f?: NumFmt) => (f === 'number' ? 4 : f === 'currency' ? 7 : f === 'percent' ? 10 : f === 'date' ? 14 : f === 'text' ? 49 : 0);
  const fontsXml = st.map(s => `<font>${s.b ? '<b/>' : ''}${s.i ? '<i/>' : ''}<sz val="11"/>${s.color ? `<color rgb="FF${s.color.slice(1).toUpperCase()}"/>` : ''}<name val="Calibri"/></font>`).join('');
  const fillsXml = '<fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' + st.map(s => s.fill ? `<fill><patternFill patternType="solid"><fgColor rgb="FF${s.fill.slice(1).toUpperCase()}"/><bgColor indexed="64"/></patternFill></fill>` : '<fill><patternFill patternType="none"/></fill>').join('');
  const xfsXml = st.map((s, i) => `<xf numFmtId="${fmtId(s.fmt)}" fontId="${i}" fillId="${i + 2}" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"${s.align ? ` applyAlignment="1"><alignment horizontal="${s.align}"/></xf>` : '/>'}`).join('');
  files['xl/styles.xml'] = `${XML}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="${st.length}">${fontsXml}</fonts><fills count="${st.length + 2}">${fillsXml}</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${st.length}">${xfsXml}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  files['xl/workbook.xml'] = `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${x(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rIdS${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`;
  files['xl/_rels/workbook.xml.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rIdS${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rIdSt" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  files['docProps/core.xml'] = coreProps(title);
  files['_rels/.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
  files['[Content_Types].xml'] = `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;
  return zip(files);
}

/** A workbook as plain data (for projects), and back. Reading checks every field. */
export function bookToJson(book: Sheet[]) {
  return book.map(s => ({ id: s.id, name: s.name, cells: [...s.cells], styles: [...s.styles], colW: [...s.colW], freeze: s.freeze, charts: s.charts ?? [] }));
}
export function bookFromJson(raw: unknown): Sheet[] {
  if (!Array.isArray(raw)) return [];
  const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
  const int = (v: unknown, max: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max ? (v as number) : 0);
  return raw.slice(0, 50).map((x: Record<string, unknown>) => {
    const s = newSheet(str(x?.name, 31) || 'Sheet1');
    if (typeof x?.id === 'string' && /^[\w-]{1,40}$/.test(x.id)) s.id = x.id;
    if (Array.isArray(x?.cells)) for (const c of x.cells.slice(0, 200_000)) if (Array.isArray(c) && /^\d+,\d+$/.test(c[0]) && typeof c[1] === 'string') s.cells.set(c[0], c[1].slice(0, 32_767));
    if (Array.isArray(x?.styles)) for (const c of x.styles.slice(0, 200_000)) if (Array.isArray(c) && /^\d+,\d+$/.test(c[0]) && c[1] && typeof c[1] === 'object') {
      const st = c[1] as Style, ok: Style = {};
      if (st.b) ok.b = true; if (st.i) ok.i = true;
      if (/^#[0-9a-f]{6}$/i.test(String(st.color))) ok.color = st.color; if (/^#[0-9a-f]{6}$/i.test(String(st.fill))) ok.fill = st.fill;
      if (st.align === 'left' || st.align === 'center' || st.align === 'right') ok.align = st.align;
      if (typeof st.fmt === 'string' && /^[a-z]{1,12}$/.test(st.fmt)) ok.fmt = st.fmt;
      s.styles.set(c[0], ok);
    }
    if (Array.isArray(x?.colW)) for (const c of x.colW.slice(0, 200)) if (Array.isArray(c)) s.colW.set(int(c[0], 51), Math.min(800, Math.max(20, Number(c[1]) || 96)));
    s.freeze = !!x?.freeze;
    if (Array.isArray(x?.charts)) s.charts = x.charts.slice(0, 50).map((c: Record<string, unknown>) => ({
      id: str(c?.id, 40) || `C${Math.random().toString(36).slice(2, 8)}`, type: c?.type === 'line' || c?.type === 'pie' ? c.type : 'bar', title: str(c?.title, 120),
      range: { r: int((c?.range as Record<string, unknown>)?.r, 999), c: int((c?.range as Record<string, unknown>)?.c, 51), r2: int((c?.range as Record<string, unknown>)?.r2, 999), c2: int((c?.range as Record<string, unknown>)?.c2, 51) },
      x: Math.min(20_000, Math.max(0, Number(c?.x) || 0)), y: Math.min(40_000, Math.max(0, Number(c?.y) || 0)), w: Math.min(1600, Math.max(160, Number(c?.w) || 440)), h: Math.min(1200, Math.max(120, Number(c?.h) || 260)),
    }));
    return s;
  });
}
