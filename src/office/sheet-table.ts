// Excel's tables (ListObjects) in Sheets (1.1 Part 4f): a block of cells with a name, a heading row (each heading
// names its column), banded rows and an optional total row. Formulas can name its parts: SalesTable[Amount],
// SalesTable[#All], SalesTable[[#Headers],[Month]], [@Amount] (this row's) — worked out as the cells they stand for.
import { x as xmlText } from '../rebuild/ooxml';
import { colIndex, colName } from './formula';

export interface Table {
  /** the name formulas use (Excel's displayName) */
  name: string;
  /** its cells, heading row and total row included */
  ref: string;
  /** without a heading row (Excel's headerRowCount="0"): its columns are named in cols */
  noHeader?: boolean;
  /** a total row at the bottom */
  totals?: boolean;
  /** Excel's table style (TableStyleMedium2…), kept as it was */
  style?: string;
  /** rows shown in bands */
  stripes?: boolean;
  /** the columns' names when there is no heading row (or as the file had them) */
  cols?: string[];
  /** the table's part in the Excel file it was read from */
  part?: string;
}
export type Box = { r1: number; c1: number; r2: number; c2: number };
/* (a range past Excel's last cell, XFD1048576, or written backwards is no table's) */
export const boxOf = (ref: string): Box | null => {
  const m = /^([A-Z]{1,3})(\d{1,7}):([A-Z]{1,3})(\d{1,7})$/.exec(ref); if (!m) return null;
  const b = { r1: Number(m[2]) - 1, c1: colIndex(m[1]), r2: Number(m[4]) - 1, c2: colIndex(m[3]) };
  return b.r1 >= 0 && b.r1 <= b.r2 && b.c1 <= b.c2 && b.r2 < 1_048_576 && b.c2 < 16_384 ? b : null;
};
/* Excel's names: letters of any language, digits, _ . and \ (Chinese Excel names a table 表1) */
const NAME = /^[\p{L}_\\][\p{L}\p{N}_.\\]{0,254}$/u;
export const validName = (n: string) => NAME.test(n) && !/^[A-Za-z]{1,3}\d+$/.test(n) && !/^[rc]$/i.test(n);

/** The columns' names: the heading cells' text (each one its own, as Excel makes them), or the names it was given. */
export function columns(t: Table, cell: (r: number, c: number) => string): string[] {
  const b = boxOf(t.ref); if (!b) return [];
  const used = new Set<string>(), out: string[] = [];
  for (let c = b.c1; c <= b.c2; c++) {
    // (a heading that is a formula names nothing: the name the file gave the column, or Column1…)
    const head = t.noHeader ? undefined : cell(b.r1, c);
    const base = (head && !head.startsWith('=') ? head.replace(/^'/, '') : t.cols?.[c - b.c1])?.trim() || t.cols?.[c - b.c1]?.trim() || `Column${c - b.c1 + 1}`;
    let n = base;
    for (let k = 2; used.has(n.toLowerCase()); k++) n = `${base}${k}`;
    used.add(n.toLowerCase()); out.push(n);
  }
  return out;
}

type Where = { sheet: string; t: Table };
const SPECIAL = /^#(All|Data|Headers|Totals|This Row)$/i;
/** A column name as written inside brackets: ' marks the next character as part of the name. */
const unesc = (s: string) => s.replace(/'(.)/g, '$1').trim();
const quoteSheet = (n: string) => (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(n) && !/^[A-Za-z]{1,3}\d+$/.test(n) ? n : `'${n.replace(/'/g, "''")}'`);

/** One structured reference (its table and the part inside its brackets) as the cells it stands for: an absolute A1
 *  reference, or #REF! when it names nothing. */
function resolveRef(w: Where, spec: string, here: { sheet: string; r: number; c: number }, cell: (sheet: string, r: number, c: number) => string): string {
  const b = boxOf(w.t.ref); if (!b) return '#REF!';
  const cols = columns(w.t, (r, c) => cell(w.sheet, r, c));
  const head = w.t.noHeader ? -1 : b.r1, tot = w.t.totals ? b.r2 : -1;
  const d1 = b.r1 + (w.t.noHeader ? 0 : 1), d2 = b.r2 - (w.t.totals ? 1 : 0);
  // the parts: special items (#Headers…) and a column or a span of columns
  let items: string[] = [], colA: string | undefined, colB: string | undefined, thisRow = false;
  const s = spec.trim();
  if (s.startsWith('[')) {
    // [[#Headers],[Month]:[South]] or [[#This Row],[Amount]]
    const parts = [...s.matchAll(/\[((?:'.|[^\]])*)\]|(:)|(,)/g)];
    const named: string[] = [];
    for (const p of parts) if (p[1] !== undefined) { const v = unesc(p[1]); if (SPECIAL.test(v)) items.push(v.toLowerCase()); else named.push(v); }
    [colA, colB] = named;
  } else if (s.startsWith('@')) { thisRow = true; const rest = s.slice(1).trim(); colA = rest.startsWith('[') ? unesc(rest.slice(1, -1)) : rest ? unesc(rest) : undefined; }
  else if (SPECIAL.test(s)) items = [s.toLowerCase()];
  else if (s) colA = unesc(s);
  if (items.includes('#this row')) thisRow = true;
  // rows
  let r1: number, r2: number;
  if (thisRow) { if (here.sheet !== w.sheet || here.r < d1 || here.r > d2) return '#VALUE!'; r1 = r2 = here.r; }
  else if (!items.length || (items.length === 1 && items[0] === '#data')) { r1 = d1; r2 = d2; }
  else if (items.includes('#all')) { r1 = b.r1; r2 = b.r2; }
  else {
    const rows: number[] = [];
    if (items.includes('#headers')) { if (head < 0) return '#REF!'; rows.push(head); }
    if (items.includes('#data')) rows.push(d1, d2);
    if (items.includes('#totals')) { if (tot < 0) return '#REF!'; rows.push(tot); }
    r1 = Math.min(...rows); r2 = Math.max(...rows);
  }
  // columns
  const find = (n?: string) => (n === undefined ? -1 : cols.findIndex(x => x.toLowerCase() === n.toLowerCase()));
  let c1 = b.c1, c2 = b.c2;
  if (colA !== undefined) { const a = find(colA), z = colB !== undefined ? find(colB) : a; if (a < 0 || z < 0) return '#REF!'; c1 = b.c1 + Math.min(a, z); c2 = b.c1 + Math.max(a, z); }
  /* a table with no rows yet: the empty row under its headings, where its first one goes (as Excel has it) */
  if (r2 < r1) { if (tot >= 0 || head < 0) return '#REF!'; r2 = r1; }
  const one = (r: number, c: number) => `$${colName(c)}$${r + 1}`;
  const ref = r1 === r2 && c1 === c2 ? one(r1, c1) : `${one(r1, c1)}:${one(r2, c2)}`;
  return w.sheet === here.sheet ? ref : `${quoteSheet(w.sheet)}!${ref}`;
}

/** Walks a formula's structured references (outside strings and quoted sheet names): each one's table, the text it
 *  takes, and the part in its brackets. */
function walk(f: string, tables: Where[], here: { sheet: string; r: number; c: number }, fn: (w: Where, spec: string, named: boolean) => string): string {
  let out = '', i = 0;
  const inTable = () => tables.find(w => { const b = boxOf(w.t.ref); return w.sheet === here.sheet && !!b && here.r >= b.r1 && here.r <= b.r2 && here.c >= b.c1 && here.c <= b.c2; });
  while (i < f.length) {
    const ch = f[i];
    if (ch === '"' || ch === "'") { let j = i + 1; while (j < f.length) { if (f[j] === ch) { if (f[j + 1] === ch) { j += 2; continue; } break; } j++; } out += f.slice(i, j + 1); i = j + 1; continue; }
    if (ch === '[') {
      // the identifier just before: a table's name, or none (this cell's own table)
      const m = /([\p{L}_\\][\p{L}\p{N}_.\\]*)$/u.exec(out), name = m && !/[!$]$/.test(out.slice(0, out.length - m[1].length)) ? m[1] : '';
      let depth = 0, j = i;
      for (; j < f.length; j++) { if (f[j] === "'" && f[j - 1] !== undefined && depth > 0) { j++; continue; } if (f[j] === '[') depth++; else if (f[j] === ']') { depth--; if (!depth) break; } }
      const spec = f.slice(i + 1, j);
      const w = name ? tables.find(x => x.t.name.toLowerCase() === name.toLowerCase()) : inTable();
      /* [1]Sheet!A1 (another workbook) is not a table's */
      if (w && j < f.length && !(!name && /^\d+$/.test(spec))) { out = name ? out.slice(0, out.length - name.length) : out; out += fn(w, spec, !!name); i = j + 1; continue; }
    }
    out += ch; i++;
  }
  return out;
}

/** A formula with its structured references turned into the cells they stand for. A table's name alone
 *  (=SUM(Orders)) is its data rows. */
export function structured(f: string, tables: Where[], here: { sheet: string; r: number; c: number }, cell: (sheet: string, r: number, c: number) => string): string {
  if (!tables.length) return f;
  const g = f.includes('[') ? walk(f, tables, here, (w, spec) => resolveRef(w, spec, here, cell)) : f;
  return bare(g, tables, w => resolveRef(w, '', here, cell));
}
/** Each table name standing alone in a formula (not a function, a sheet or a part of a longer name). */
function bare(f: string, tables: Where[], to: (w: Where) => string): string {
  let out = '', i = 0;
  while (i < f.length) {
    const ch = f[i];
    if (ch === '"' || ch === "'") { let j = i + 1; while (j < f.length) { if (f[j] === ch) { if (f[j + 1] === ch) { j += 2; continue; } break; } j++; } out += f.slice(i, j + 1); i = j + 1; continue; }
    const m = /^[\p{L}_\\][\p{L}\p{N}_.\\]*/u.exec(f.slice(i));
    if (m && !/[\p{L}\p{N}_.\\!$]$/u.test(out)) {
      const next = f[i + m[0].length] ?? '', w = tables.find(x => x.t.name.toLowerCase() === m[0].toLowerCase());
      out += w && !/[([!]/.test(next) ? to(w) : m[0]; i += m[0].length; continue;
    }
    out += ch; i++;
  }
  return out;
}
/** A formula with a table named anew: Sales[Amount] and Sales alone, not the same letters in words or longer names. */
export function renameTable(f: string, from: string, to: string): string {
  if (!f.toLowerCase().includes(from.toLowerCase())) return f;
  const name = new RegExp(`(?<![\\p{L}\\p{N}_.\\\\!$\\]])${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_.\\\\(!])`, 'giu');
  /* (words in quotes, quoted sheet names, and what is inside brackets, a column's name, stay) */
  return f.split(/("(?:[^"]|"")*"|'(?:[^']|'')*'|\[(?:[^[\]]|\[[^[\]]*\])*\])/).map((p, i) => (i % 2 ? p : p.replace(name, () => to))).join('');
}
/** A formula with a table's column renamed in the references to it (the heading was typed over, as in Excel). */
export function renameColumn(f: string, table: Where, from: string, to: string, tables: Where[], here: { sheet: string; r: number; c: number }): string {
  if (!f.includes('[')) return f;
  const esc = (n: string) => n.replace(/(['[\]#@])/g, "'$1");
  return walk(f, tables, here, (w, spec, named) => {
    let s = spec;
    if (w === table || w.t === table.t) s = spec.replace(/(@?\[?)((?:'.|[^\]\[,:@])+)(\]?)/g, (m, a, n, z) => (unesc(n) === from || unesc(n).toLowerCase() === from.toLowerCase() ? `${a}${esc(to)}${z}` : m));
    return `${named ? w.t.name : ''}[${s}]`;
  });
}

/** A formula as Excel's file keeps it: every structured reference names its table, and "this row" is written
 *  [#This Row] (Excel shows it as @). */
export function toFileStructured(f: string, tables: Where[], here: { sheet: string; r: number; c: number }): string {
  if (!f.includes('[') || !tables.length) return f;
  return walk(f, tables, here, (w, spec) => {
    const s = spec.trim();
    if (s.startsWith('@')) { const rest = s.slice(1).trim(); return `${w.t.name}[${rest ? `[#This Row],${rest.startsWith('[') ? rest : `[${rest}]`}` : '#This Row'}]`; }
    return `${w.t.name}[${spec}]`;
  });
}

/** A table's part as Excel writes it. */
export function tableXml(t: Table, id: number, cols: string[]): string {
  /* (characters XML does not allow are left out too, as in the cells) */
  const b = boxOf(t.ref)!, x = xmlText;
  const filterRef = `${colName(b.c1)}${b.r1 + 1}:${colName(b.c2)}${b.r2 + 1 - (t.totals ? 1 : 0)}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="${id}" name="${x(t.name)}" displayName="${x(t.name)}" ref="${t.ref}"${t.noHeader ? ' headerRowCount="0"' : ''}${t.totals ? ' totalsRowCount="1"' : ' totalsRowShown="0"'}>${t.noHeader ? '' : `<autoFilter ref="${filterRef}"/>`}<tableColumns count="${cols.length}">${cols.map((n, i) => `<tableColumn id="${i + 1}" name="${x(n)}"/>`).join('')}</tableColumns><tableStyleInfo name="${x(t.style ?? 'TableStyleMedium2')}" showFirstColumn="0" showLastColumn="0" showRowStripes="${t.stripes === false ? 0 : 1}" showColumnStripes="0"/></table>`;
}
