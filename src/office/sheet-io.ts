// Spreadsheet files: .xlsx (values, formulas, basic formatting, column widths) and CSV/TSV.
import { strFromU8, type Unzipped } from 'fflate';
import { safeUnzip } from '../formats/zip';
import { x, XML, zip, coreProps, toBase64 } from '../rebuild/ooxml';
import { colName, parseRef, literal, literalAs, mapRefs, renameRefs, toFileFormula, fromFileFormula, typedFmt, mayArray, overBlocks, chartNum, type NumFmt, type RefEnd, type Val, Err, type RefText } from './formula';
import { parseXml, all, kids, type El } from '../formats/xmlite';
import { MAX_ROWS, MAX_COLS } from './delimited';
import { shownAs } from './shown-pictures';
import { t, tn, currentLang } from '../i18n/i18n';

import { histogram, CHART_TYPES, type Chart, type ChartType, type ChartOpts } from './chart';

/** A chart's options as saved, checked: only what a chart can have, text kept short. */
function chartOpts(o: unknown): ChartOpts | undefined {
  if (!o || typeof o !== 'object') return undefined;
  const x = o as Record<string, unknown>, out: ChartOpts = {};
  if (typeof x.xTitle === 'string' && x.xTitle) out.xTitle = x.xTitle.slice(0, 120);
  if (typeof x.yTitle === 'string' && x.yTitle) out.yTitle = x.yTitle.slice(0, 120);
  if (x.legend === 'bottom' || x.legend === 'top' || x.legend === 'right' || x.legend === 'none') out.legend = x.legend;
  if (x.labels === true) out.labels = true;
  if (x.trend === true) out.trend = true;
  if (x.fmt === 'number' || x.fmt === 'percent' || x.fmt === 'currency') out.fmt = x.fmt;
  return Object.keys(out).length ? out : undefined;
}
import { readValid, validXml, cleanValid, type Valid } from './sheet-valid';
import { readProtect, cleanProtect, protectXml, type Protect } from './sheet-protect';
import { readSparks, sparksExt, cleanSparks, type Spark } from './sheet-spark';
import { readPivot, cleanPivot, pivotXml, type Pivot } from './sheet-pivot';
import { boxOf as tableBox, columns as tableColumns, structured, renameTable, tableXml, toFileStructured, validName, type Table } from './sheet-table';
import { readDxfs, readRules, rulesXml, dxfXml, cleanRule, type CfRule, type CfLook } from './sheet-cf';

/** A chart or picture from the file, where it sits: its top-left cell and the offset into it, and its size (in
 *  points) or the cell its bottom-right corner is in. `chart` is the chart part's XML; `img` a PNG or JPEG data URL. */
export interface Art { r: number; c: number; dx: number; dy: number; w?: number; h?: number; to?: { r: number; c: number; dx: number; dy: number }; chart?: string; img?: string }

/** One side of a cell's border: Excel's line style (thin, medium, thick, double, dashed, dotted, hair…) and colour. */
export type Edge = { s: string; c?: string };
export const EDGE_STYLES = ['thin', 'medium', 'thick', 'double', 'dashed', 'dotted', 'hair', 'mediumDashed', 'dashDot', 'mediumDashDot', 'dashDotDot', 'mediumDashDotDot', 'slantDashDot'] as const;
export interface Style { b?: boolean; i?: boolean; color?: string; fill?: string;
  /** underlined, struck through, and the font and size (points) where they are not the workbook's own (Sheet.base) */
  u?: boolean; s?: boolean; font?: string; size?: number;
  /** unlocked: it can be changed when the sheet is protected (Excel's Locked box cleared) */
  open?: true;
  /** the cell's border, side by side (left, right, top, bottom) */
  bd?: { l?: Edge; r?: Edge; t?: Edge; b?: Edge }; align?: 'left' | 'center' | 'right'; fmt?: NumFmt; /** ISO currency code for currency cells */ cur?: string;
  /** Excel's Wrap text: the cell shows its lines one under another */
  wrap?: true;
  /** where the text stands in a cell taller than it, when the file says so (Excel's own is the bottom): kept, and
   *  written back */
  va?: 'top' | 'center';
  /** Excel's indent: steps in from the side the text stands at (with align left or right) */
  ind?: number;
  /** the Excel number format the cell came with (code: its format code, or "builtin:N"), written back as it was while
   *  the cell keeps the format it was read as (fmt), so saving does not change how Excel shows it */
  xl?: { code: string; fmt?: NumFmt } }
/** The most steps Excel indents a cell. */
export const MAX_INDENT = 250;
/** A row or column inserted (d 1) or removed (d -1) at `at` (0-based). */
export type LineMove = { row: boolean; at: number; d: 1 | -1 };
/** Rows sorted: where each row that moved went (from, to), in columns c1 to c2 only. */
export type SortMove = { sort: [number, /** -1: the row was taken out */ number][]; c1: number; c2: number };
/** Cells cut and pasted elsewhere on their sheet: where they were (0-based), and how far down and across they went. */
export type CutMove = { cut: { r1: number; c1: number; r2: number; c2: number }; dr: number; dc: number };
export type Move = LineMove | SortMove | CutMove;
/** The moves that put rows or columns in or took them out. */
export const lineMoves = (moves?: Move[]): LineMove[] => (moves ?? []).filter((m): m is LineMove => 'row' in m);
export interface Sheet {
  /** stays the same when the sheet is renamed: live items find their sheet by it */ id?: string; name: string; cells: Map<string, string>; styles: Map<string, Style>; colW: Map<number, number>; freeze: boolean; charts?: Chart[];
  /** names usable in this sheet's formulas (Excel's defined names): name → what it stands for, such as Sheet1!$A$1:$A$9 */
  names?: Record<string, string>;
  /** hidden in Excel: its tab is shown greyed, and it stays hidden when saved */
  hidden?: boolean;
  /** hidden so that Excel's menus do not list it ("very hidden"): written back so while it stays hidden */
  deep?: boolean;
  /** the workbook's own font and size, where they are not Calibri 11 */
  base?: { font?: string; size?: number };
  /** frozen rows and columns as Excel had them (freeze shows the first row; these are written back as they were) */
  split?: { rows: number; cols: number };
  /** rows and columns hidden in Excel (0-based): written back hidden */
  hiddenRows?: number[]; hiddenCols?: number[];
  /** charts and pictures drawn in the workbook (read only: shown and printed where Excel puts them; the file keeps
   *  them as they are when saved back) */
  art?: Art[];
  /** rows given their own height in the file (0-based row, points), for printing as Excel does */
  rowH?: [number, number][];
  /** what the Excel file it came from held that PDFBrick does not keep (macros, merged cells…): asked about again
   *  before saving as .xlsx, also after the workbook has been kept in a project and reopened */
  lost?: string[];
  /** rows and columns inserted or removed, rows sorted, and cells cut and pasted, since the sheet was read from its Excel file, in order:
   *  saving back into that file moves what sits beside the cells (merged cells, notes, links, pictures, tables) with them */
  moves?: Move[];
  /** a CSV's numbers put in the app's own form: by cell, that form and the text the file has (saved back as it was) */
  was?: Record<string, [now: string, file: string]>;
  /** a CSV's own sheet: what is typed is read as the file's values are, with this decimal mark */
  csv?: 'comma' | 'point';
  /** merged cells, as ranges (A1:C2): shown as one cell, its top-left one's value */
  merges?: string[];
  /** the sheet's place in the Excel file it was read from, so saving back finds its original part even after it was
   *  renamed or other sheets were added or removed (none: a sheet made here) */
  from?: number;
  /** Excel's AutoFilter: the range with a filter button on each column of its first row, and for a filtered column the
   *  values still shown (its other rows are hidden: hiddenRows). c counts from the range's first column. */
  filter?: Filter;
  /** conditional formatting: Excel's rules on the sheet, first one first (office/sheet-cf.ts) */
  cf?: CfRule[];
  /** data validation: what may be typed in which cells (office/sheet-valid.ts) */
  valid?: Valid[];
  /** Excel's tables on the sheet (office/sheet-table.ts) */
  tables?: Table[];
  /** Excel's pivot tables on the sheet (office/sheet-pivot.ts): their cells are the sheet's own */
  pivots?: Pivot[];
  /** how the sheet prints (Excel's print area, rows repeated on each page, page setup) */
  print?: PrintSet;
  /** small charts inside cells (office/sheet-spark.ts) */
  sparks?: Spark[];
  /** Excel's protection of the sheet (office/sheet-protect.ts) */
  protect?: Protect;
}
export interface PrintSet {
  /** the cells printed (A1:F40) */
  area?: string;
  /** rows printed at the top of every page (0-based, first and last) */
  titles?: [number, number];
  land?: boolean; paper?: 'a4' | 'letter' | 'legal' | 'a3';
  /** fit to so many pages wide and tall (0: as many as it takes), or print at a scale (%) */
  fitW?: number; fitH?: number; scale?: number;
  grid?: boolean; center?: boolean;
  /** margins in inches: left, right, top, bottom */
  margins?: [number, number, number, number];
  /** more ranges printed after the area, each starting a page (A1:B5,D10:E15) */
  areas?: string[];
  /** columns printed at the left of every page (0-based, first and last) */
  titleCols?: [number, number];
  /** the header and footer as Excel codes them (&L left &C centre &R right, &P page, &N pages, &A sheet, &D date…) */
  head?: string; foot?: string;
  /** rows that start a new page, and columns (0-based: a page break before them) */
  breaks?: number[]; colBreaks?: number[];
}
/** A font's name and a size from a file, when they are ones (a name goes into styles and markup). */
const fontName = (v: unknown) => (typeof v === 'string' && /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]{0,60}$/u.test(v.trim()) ? v.trim() : undefined);
const fontSize = (v: unknown) => { const n = Number(v); return v !== undefined && v !== null && n >= 1 && n <= 409 ? n : undefined; };
const PAPER: Record<string, PrintSet['paper']> = { 1: 'letter', 5: 'legal', 8: 'a3', 9: 'a4' };
const PAPER_ID: Record<string, number> = { letter: 1, legal: 5, a3: 8, a4: 9 };
/** A condition a filtered column's rows meet (Excel's custom, top 10 and average filters). */
export interface FilterCond { op: 'eq' | 'ne' | 'gt' | 'ge' | 'lt' | 'le' | 'between' | 'contains' | 'begins' | 'ends' | 'top' | 'bottom' | 'above' | 'below'; a?: string; b?: string }
/** cols: per filtered column (counted from the range's first), the values shown, or a condition its rows meet */
export interface Filter { ref: string; cols?: { c: number; vals: string[]; cond?: FilterCond; /** a filter kind Sheets does not read, kept as the file had it */ keep?: string }[] }
export const COND_OPS: FilterCond['op'][] = ['eq', 'ne', 'gt', 'ge', 'lt', 'le', 'between', 'contains', 'begins', 'ends', 'top', 'bottom', 'above', 'below'];
export const key = (r: number, c: number) => `${r},${c}`;
export const unkey = (k: string) => k.split(',').map(Number) as [number, number];
/** A sheet's formula cells (row, column, text), for spilled answers (office/formula.ts). */
export function* formulaCells(s: Sheet | undefined): Iterable<[number, number, string]> {
  if (s) for (const [k, v] of s.cells) if (v.startsWith('=')) { const [r, c] = unkey(k); yield [r, c, v]; }
}
export const sheetId = () => `S${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
/** A new sheet's name in the chosen language (Sheet1, Feuille1…), with no space, so formulas name it without quotes.
 *  Only new sheets get it: a sheet keeps its name once made, and live items and formulas find it by that name. */
export const sheetName = (n: number) => t('Sheet{n}', { n });
/** Whether a cell holds a live formula: text that starts with = in a cell formatted as Text is text, never worked out
 *  and never rewritten when cells move. */
export const isLive = (s: Sheet, k: string, raw = s.cells.get(k)): boolean => !!raw && raw.startsWith('=') && s.styles.get(k)?.fmt !== 'text';
export const newSheet = (name: string): Sheet =>({ id: sheetId(), name, cells: new Map(), styles: new Map(), colW: new Map(), freeze: false });
/** Digits that are a code, not an amount: with zeros in front (00123), or 16 or more of them. Numbers are compared by
 *  15 digits, as in Excel: as numbers, two card or account numbers would be one, and a lookup would find the wrong row. */
export const isCode = (v: string) => /^0\d+$/.test(v) || /^-?\d{16,}$/.test(v);
/* 96.1 EUR, as Database writes its CSV, is an amount: its sign goes in front, where a cell's amount is read (as text it
   would be missing from every sum). The file's own spelling is kept for saving it back. */
/* (CHF 5.00 has no sign: it is the number, formatted in that currency) */
const CODED = /^(-?)(\d+(?:\.\d+)?) (CHF|USD|CAD|AUD|NZD|KRW|VND|CLP|ISK|CNY|SEK|NOK|DKK|PLN|CZK|HUF|RON|TRY|ZAR|HKD|SGD|MXN|BRL|INR)$/;
const CODE_SIGN: Record<string, string> = { EUR: '€', GBP: '£', JPY: '¥', '¥': '¥', $: '$' };
function signedCodes(t: Pick<Delimited, 'rows' | 'text' | 'was'>): Pick<Delimited, 'rows' | 'text' | 'was'> {
  const was = [...(t.was ?? [])], had = new Map(was.map(([r, c, w]) => [key(r, c), w])), here = new Set<string>(), guarded = new Set(t.text.map(([r, c]) => key(r, c)));
  const rows = t.rows.map((r, ri) => {
    let out = r;
    r.forEach((v, ci) => {
      const m = /^(-?)(\d+(?:\.\d+)?) (EUR|GBP|JPY|¥|\$)$/.exec(v); if (!m || (/^0\d/.test(m[2]))) return;
      if (out === r) out = r.slice();
      out[ci] = `${m[1]}${CODE_SIGN[m[3]]}${m[2]}`; here.add(key(ri, ci)); was.push([ri, ci, had.get(key(ri, ci)) ?? (guarded.has(key(ri, ci)) ? `'${v}` : v)]);
    });
    return out;
  });
  return here.size ? { rows, text: t.text.filter(([r, c]) => !here.has(key(r, c))), was } : t;
}
/** The rows of a CSV or TSV file as a sheet (see readTable: a file with ; between fields is one saved where the comma
 *  is the decimal mark, so its 1,25 and 1.234,56 are numbers 1.25 and 1234.56). */
export function tableSheet(file: Pick<Delimited, 'rows' | 'text' | 'was'> & Partial<Pick<Delimited, 'csv'>>, name: string): Sheet {
  const s = newSheet(name), t = signedCodes(file), coded: [string, string, string][] = [], first = new Map((file.was ?? []).map(([r, c, w]) => [key(r, c), w]));
  /* an apostrophe in front is the text's own ('tis), unless it guards a sign, as PDFBrick's own CSV writes '=… */
  t.rows.forEach((r, ri) => r.forEach((v, ci) => v !== '' && s.cells.set(key(ri, ci), /^'(?![=+\-@\t\r])/.test(v) ? `'${v}` : v)));
  /* an amount in euros, pounds or yen keeps its sign on screen, as one typed into a cell does */
  t.rows.forEach((r, ri) => r.forEach((v, ci) => { const m = /^[-(]? ?([€£¥])|([€£¥])\s*$/.exec(v); if (m && typeof literal(v) === 'number') s.styles.set(key(ri, ci), { fmt: 'currency', cur: CUR_SYMBOL[m[1] ?? m[2]] }); }));
  for (const [r, c] of t.text) s.styles.set(key(r, c), { fmt: 'text' });
  const guarded = new Set(t.text.map(([r, c]) => key(r, c)));
  t.rows.forEach((r, ri) => r.forEach((v, ci) => {
    const m = /[A-Z]{3}$/.test(v) ? CODED.exec(v) : null; if (!m || /^0\d/.test(m[2]) || guarded.has(key(ri, ci))) return;
    const own = m[1] + m[2]; s.cells.set(key(ri, ci), own); s.styles.set(key(ri, ci), { fmt: 'currency', cur: m[3] }); coded.push([key(ri, ci), own, first.get(key(ri, ci)) ?? v]);
  }));
  if (file.csv) s.csv = file.csv;
  if (t.was) s.was = Object.fromEntries(t.was.map(([r, c, w]) => [key(r, c), [t.rows[r][c], w]]));
  for (const [k, own, w] of coded) (s.was ??= {})[k] = [own, w];
  /* text from a file that starts with = is text, never a live formula (any program's, not only PDFBrick's '=); so is a
     code: its zeros in front, and every digit of a long one, stay as written */
  t.rows.forEach((r, ri) => r.forEach((v, ci) => { if (v.startsWith('=') || isCode(v)) s.styles.set(key(ri, ci), { fmt: 'text' }); }));
  return s;
}
/** Excel's own limits: a workbook may hold more sheets, but nobody needs more than this many tabs */
export const MAX_SHEETS = 255;
export { MAX_ROWS, MAX_COLS };
/** The most defined names kept from a workbook (more is said when the file opens). */
export const MAX_NAMES = 20_000;
/** What the last read could not carry over exactly (shown to the person after opening). */
export const readNotes: string[] = [];
/** What the last write to .xlsx had to change (cells cut to Excel's limit), to say after saving. */
export const writeNotes: string[] = [];

export function used(s: Sheet) {
  let rows = 0, cols = 0;
  const reach = (k: string) => { const [r, c] = unkey(k); if (r >= rows) rows = r + 1; if (c >= cols) cols = c + 1; };
  for (const [k, v] of s.cells) if (v) reach(k);
  for (const k of s.styles.keys()) reach(k);
  return { rows, cols };
}

// ---------------------------------------------------------------- CSV / TSV
import type { Table as Delimited } from './delimited';
export { guessSeparator, parseDelimited, toDelimited, decimalCommas } from './delimited';

// ---------------------------------------------------------------- .xlsx in
const LAST_ROW = 1_048_575, LAST_COL = 16_383;
/** The most XML elements read from one sheet part: about a million cells with their values (a 200,000-row export of
 *  five columns opens whole); a bigger sheet opens its first rows and says so. */
const SHEET_NODES = 3_500_000;

/** Moves the relative references in a formula by a number of rows and columns ($-fixed parts stay put), for
 *  shared formulas and pasting: Excel writes the formula once and the cells below just say "same as B1". Whole
 *  columns (A:A) move only sideways, whole rows (2:5) only up and down. */
export function shiftFormula(f: string, dr: number, dc: number): string {
  return mapRefs(f, x => {
    const mv = (e: RefEnd): RefEnd => ({ ...e, c: x.kind === 'row' || e.cAbs ? e.c : e.c + dc, r: x.kind === 'col' || e.rAbs ? e.r : e.r + dr });
    const a = mv(x.a), b = x.b && mv(x.b);
    const off = (e: RefEnd) => (x.kind !== 'row' && (e.c < 0 || e.c > LAST_COL)) || (x.kind !== 'col' && (e.r < 0 || e.r > LAST_ROW));
    return off(a) || (b && off(b)) ? '#REF!' : { ...x, a, b };
  });
}

/** How many of a list in order come before n: where n is, when it is one of them. */
export const below = (list: number[], n: number): number => { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list[m] < n) lo = m + 1; else hi = m; } return lo; };
/** A row or column put in or taken out of one sheet: every reference to that sheet moves with it, from formulas on any
 *  sheet. Text in quotes and references to other sheets are left alone. A range keeps what is left of it when an
 *  edge row goes; a reference to the removed row itself becomes #REF!. Whole columns (B:B) move with a column put in
 *  or taken out and whole rows with a row; a range through several sheets (Jan:Mar!B2) moves when the sheet is one of
 *  them (`sheets`, the tab order, tells which sheets lie between). */
export function shiftRefs(f: string, o: { target: string; home: string; row: boolean; at: number; d: 1 | -1; sheets?: string[]; /** many at once: d > 0, this many put in at `at`; d < 0, these taken out (in order) */ many?: { n: number; gone?: number[] } }): string {
  const gone = o.many?.gone, isGone = (n: number) => (gone ? gone[below(gone, n)] === n : n === o.at);
  const move = (n: number, end: boolean): number => {
    if (o.d > 0 && o.many) return n >= o.at ? n + o.many.n : n;
    if (gone) return n - below(gone, n) - (end && isGone(n) ? 1 : 0);
    if (o.d > 0) return n >= o.at ? n + 1 : n;
    if (n > o.at) return n - 1;
    if (n < o.at) return n;
    return end ? n - 1 : n; /* the removed row: a range's start stays (the next row moves up), its end steps back */
  };
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  return mapRefs(f, x => {
    if (x.sheet2 !== undefined) {
      const all = o.sheets?.map(n => n.toLowerCase()) ?? [], i = all.indexOf(x.sheet!.toLowerCase()), j = all.indexOf(x.sheet2.toLowerCase()), t = all.indexOf(o.target.toLowerCase());
      const inside = same(x.sheet!, o.target) || same(x.sheet2, o.target) || (i >= 0 && j >= 0 && t >= Math.min(i, j) && t <= Math.max(i, j));
      if (!inside) return undefined;
    } else if (!same(x.sheet ?? o.home, o.target)) return undefined;
    // a whole column does not move when rows are put in, nor a whole row with columns
    if (o.row ? x.kind === 'col' : x.kind === 'row') return undefined;
    const pos = (e: RefEnd) => (o.row ? e.r : e.c), last = o.row ? LAST_ROW : LAST_COL;
    if (!x.b && o.d < 0 && isGone(pos(x.a))) return '#REF!';
    const ends = [x.a, ...(x.b ? [x.b] : [])];
    /* (a range written last cell first, A5:A1, covers the same cells: its ends keep the order they were written in) */
    const back = !!x.b && pos(x.b) < pos(x.a), moved = ends.map((e, i) => move(pos(e), back ? i === 0 : i === 1));
    /* (a range that reached the sheet's last row or column still does; a single cell pushed off it is gone) */
    if (x.b) { const lo = back ? 1 : 0, hi = 1 - lo; if (moved[lo] <= last) moved[hi] = Math.min(moved[hi], last); }
    if (moved.some(n => n < 0 || n > last) || (moved.length === 2 && (back ? moved[0] < moved[1] : moved[1] < moved[0]))) return '#REF!';
    const put = (e: RefEnd, n: number): RefEnd => (o.row ? { ...e, r: n } : { ...e, c: n });
    return { ...x, a: put(x.a, moved[0]), b: x.b && put(x.b, moved[1]) };
  });
}

/** Cells cut and pasted elsewhere on their sheet: references to them (on any sheet, $-fixed or not) follow them to
 *  their new place, as in Excel, where a cut and paste moves cells rather than copying them. A range moves when it
 *  lies wholly inside the cells moved. */
export function moveRefs(f: string, home: string, o: { sheet: string; r1: number; c1: number; r2: number; c2: number; dr: number; dc: number; /** the sheet they were pasted on, when another */ to?: string; /** the formula itself was moved there */ self?: boolean; /** ... into another workbook: nothing there is named after the old sheet */ away?: boolean }): string {
  const named = (x: RefText, sheet: string): RefText => ({ ...x, sheet, prefix: `${sheetRef(sheet)}!` });
  /* (pasted on another sheet: a formula moved along still reads its old sheet's cells, by name) */
  const stay = (x: RefText) => (o.to && o.self && !o.away && x.sheet === undefined && x.sheet2 === undefined ? named(x, home) : undefined);
  return mapRefs(f, x => {
    if (x.sheet2 !== undefined || x.kind !== 'cell' || (x.sheet ?? home).toLowerCase() !== o.sheet.toLowerCase()) return stay(x);
    const inside = (e: RefEnd) => e.r >= o.r1 && e.r <= o.r2 && e.c >= o.c1 && e.c <= o.c2;
    if (!inside(x.a) || (x.b && !inside(x.b))) return stay(x);
    const mv = (e: RefEnd): RefEnd => ({ ...e, r: e.r + o.dr, c: e.c + o.dc });
    const a = mv(x.a), b = x.b && mv(x.b), off = (e: RefEnd) => e.r < 0 || e.r > LAST_ROW || e.c < 0 || e.c > LAST_COL;
    if (off(a) || (b && off(b))) return '#REF!';
    return o.to && !(o.self && x.sheet === undefined) ? { ...named(x, o.to), a, b } : { ...x, a, b };
  });
}

/** Why a sheet name cannot be used, by Excel's rules, or nothing when it can: at most 31 characters, none of
 *  : \ / ? * [ ], no ' at either end, and no other sheet with the same name whatever the case. */
export function sheetNameProblem(name: string, others: string[]): string | undefined {
  if (!name.trim()) return t('A sheet needs a name.');
  if (name.length > 31) return t('A sheet name can have at most 31 characters.');
  if (/[:\\/?*[\]]/.test(name)) return t('A sheet name cannot have any of these: : \\ / ? * [ ]');
  if (/^'|'$/.test(name)) return t('A sheet name cannot start or end with an apostrophe.');
  if (name.toLowerCase() === 'history') return t('History is a name Excel keeps for itself. Choose another.');
  if (others.some(o => o.toLowerCase() === name.toLowerCase())) return t('Another sheet already has that name.');
  return undefined;
}

/** Renames sheet i of a workbook, and every formula and defined name that uses it, on any sheet, as Excel does. */
export function renameSheet(book: Sheet[], i: number, to: string): void {
  const from = book[i].name;
  // a formula finds its sheet by the exact name first, then whatever the case, as when it is worked out
  const target = (n: string) => (n === from || (!book.some(b => b.name === n) && n.toLowerCase() === from.toLowerCase()) ? to : undefined);
  for (const s of book) {
    for (const [k, v] of s.cells) if (isLive(s, k, v)) { const nv = renameRefs(v, target); if (nv !== v) s.cells.set(k, nv); }
    if (s.names) for (const [n, v] of Object.entries(s.names)) s.names[n] = renameRefs(v, target);
    if (s.sparks) for (const sp of s.sparks) sp.src = renameRefs(`=${sp.src}`, target).slice(1);
    // conditional formatting and validation formulas, and a pivot table's source, follow the sheet's new name
    const fix = <T extends { f?: string[] }>(r: T): T => (r.f ? { ...r, f: r.f.map(f => renameRefs(`=${f}`, target).slice(1)) } : r);
    if (s.cf) s.cf = s.cf.map(fix);
    if (s.valid) s.valid = s.valid.map(fix);
    for (const p of s.pivots ?? []) if (p.source?.sheet && target(p.source.sheet)) p.source.sheet = to;
  }
  book[i].name = to;
}

/** Takes sheet i out of a workbook, as Excel does: what read its cells (formulas and names on any sheet, rules, charts)
 *  says #REF!, a span of sheets that started or ended with it (Jan:Mar!A1) starts or ends with the next one in it, and
 *  small charts drawn from it go. A pivot table made here from it stays as its cells. */
export function removeSheet(book: Sheet[], i: number): void {
  const gone = book[i], rest = book.filter((_, k) => k !== i), low = (n: string) => n.toLowerCase(), at = (n: string) => book.findIndex(b => low(b.name) === low(n));
  const is = (n: string | undefined) => n !== undefined && low(n) === low(gone.name);
  const tables = (gone.tables ?? []).map(tb => ({ sheet: gone.name, t: tb })), cell = (_n: string, r: number, c: number) => gone.cells.get(key(r, c)) ?? '';
  const fix = (f: string, home: string, r = 0, c = 0) => mapRefs(tables.length ? structured(f, tables, { sheet: home, r, c }, cell) : f, q => {
    if (!is(q.sheet) && !is(q.sheet2)) return undefined;
    if (q.sheet2 === undefined || is(q.sheet) === is(q.sheet2)) return '#REF!';
    const other = at((is(q.sheet) ? q.sheet2 : q.sheet)!), next = other < 0 ? undefined : book[i + (other > i ? 1 : -1)].name;
    if (next === undefined) return '#REF!';
    const a = is(q.sheet) ? next : q.sheet, b = is(q.sheet2) ? next : q.sheet2;
    return { ...q, sheet: a, sheet2: low(a!) === low(b!) ? undefined : b };
  });
  const rule = <T extends { f?: string[] }>(q: T, home: string): T => (q.f ? { ...q, f: q.f.map(f => fix(`=${f}`, home).slice(1)) } : q);
  for (const s of rest) {
    for (const [k, v] of s.cells) if (isLive(s, k, v)) { const [r, c] = unkey(k), nv = fix(v, s.name, r, c); if (nv !== v) s.cells.set(k, nv); }
    if (s.names) for (const [n, v] of Object.entries(s.names)) s.names[n] = fix(`=${v.replace(/^=/, '')}`, s.name).slice(1);
    if (s.cf) s.cf = s.cf.map(q => rule(q, s.name));
    if (s.valid) s.valid = s.valid.map(q => rule(q, s.name));
    if (s.sparks) { s.sparks = s.sparks.filter(q => !/#REF!/.test(fix(`=${q.src}`, s.name))); if (!s.sparks.length) delete s.sparks; }
    if (s.pivots) { s.pivots = s.pivots.filter(p => p.part || !is(p.source?.sheet)); if (!s.pivots.length) delete s.pivots; }
    for (const a of s.art ?? []) if (a.chart) a.chart = a.chart.replace(/<((?:\w+:)?f)>([^<]*)<\/\1>/g, (_, tag: string, f: string) => `<${tag}>${x(fix(`=${unxml(f)}`, s.name).slice(1))}</${tag}>`);
  }
  book.splice(i, 1);
}
const unxml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&(?:apos|#39);/g, "'").replace(/&amp;/g, '&');

/** A copy of sheet i put right after it, under a name of its own ("Budget (2)"), its tables too. What only the Excel
 *  file holds (its charts and pictures, notes, links, pivot tables) is not in the copy. */
export function copySheet(book: Sheet[], i: number): Sheet {
  const { art: _art, moves: _moves, from: _from, pivots: _pivots, hidden: _hidden, deep: _deep, ...own } = book[i], s: Sheet = structuredClone(own);
  const base = book[i].name.replace(/ \(\d+\)$/, '');
  let n = 1, name: string; do { const tag = ` (${++n})`; name = base.slice(0, 31 - tag.length) + tag; } while (book.some(b => b.name.toLowerCase() === name.toLowerCase()));
  s.id = sheetId(); s.name = name;
  s.charts?.forEach((ch, k) => { ch.id = `C${Date.now().toString(36)}${k}`; });
  const taken = new Set(book.flatMap(b => [...(b.tables ?? []).map(tb => tb.name.toLowerCase()), ...Object.keys(b.names ?? {}).map(q => q.toLowerCase())]));
  for (const tb of s.tables ?? []) {
    delete tb.part;
    const was = tb.name, root = was.replace(/\d+$/, '') || was; let k = 1; while (taken.has(`${root}${k}`.toLowerCase())) k++;
    tb.name = `${root}${k}`; taken.add(tb.name.toLowerCase());
    for (const [at, v] of s.cells) if (isLive(s, at, v)) { const nv = renameTable(v, was, tb.name); if (nv !== v) s.cells.set(at, nv); }
  }
  book.splice(i + 1, 0, s);
  return s;
}

/** Currency number formats: PDFBrick writes "#,##0.00 [$EUR]"; Excel's own forms carry a symbol. */
export const CUR_SYMBOL: Record<string, string> = { '€': 'EUR', '£': 'GBP', '¥': 'JPY', '₹': 'INR', '৳': 'BDT', '₩': 'KRW', '₽': 'RUB', '₺': 'TRY', 'CHF': 'CHF' };
/* currencies written in letters, and the other dollars: Excel puts them in brackets with the country ([$kr-41D]) or in
   quotes ("zł"). Not known here, such a column would be taken for no currency, and added to another one */
const CUR_WORD: Record<string, string> = { 'kr': 'SEK', 'kr.': 'DKK', 'zł': 'PLN', 'R$': 'BRL', '₪': 'ILS', 'Kč': 'CZK', 'lei': 'RON', 'лв': 'BGN', 'лв.': 'BGN', '₫': 'VND', '฿': 'THB', '₴': 'UAH', '₦': 'NGN', '₱': 'PHP', '₸': 'KZT', '₾': 'GEL', 'Fr.': 'CHF', 'Tk': 'BDT', 'US$': 'USD', 'CA$': 'CAD', 'C$': 'CAD', 'AU$': 'AUD', 'A$': 'AUD', 'NZ$': 'NZD', 'HK$': 'HKD', 'S$': 'SGD', 'NT$': 'TWD', 'MX$': 'MXN' };
/* kr is the crown of the country the format names; these two are too short to be read without one */
const CUR_PLACE: Record<string, string> = { 'kr-414': 'NOK', 'kr-814': 'NOK', 'kr-406': 'DKK', 'kr.-406': 'DKK', 'kr-40F': 'ISK', 'kr.-40F': 'ISK', 'Ft-40E': 'HUF', 'R-1C09': 'ZAR', 'R-436': 'ZAR', 'S/-280A': 'PEN' };
const ISO_CODES = new Set('AED ARS AUD BDT BGN BHD BRL CAD CHF CLP CNY COP CZK DKK EGP EUR GBP HKD HUF IDR ILS INR ISK JOD JPY KES KRW KWD LKR MAD MXN MYR NGN NOK NPR NZD OMR PEN PHP PKR PLN QAR RON RSD RUB SAR SEK SGD THB TND TRY TWD TZS UAH UGX USD VND ZAR'.split(' '));
export const isCurrency = (code: string) => ISO_CODES.has(code);
function currencyWord(code: string): string | undefined {
  const at = /\[\$([^\]-]+)-0*([0-9A-F]+)\]/i.exec(code), sign = at?.[1].trim();
  if (sign && CUR_PLACE[`${sign}-${at![2].toUpperCase()}`]) return CUR_PLACE[`${sign}-${at![2].toUpperCase()}`];
  for (const w of [/\[\$([^\]-]+)[-\]]/.exec(code)?.[1], ...[...code.matchAll(/"([^"]*)"/g)].map(m => m[1])]) {
    const s = w?.trim(); if (s && Object.hasOwn(CUR_WORD, s)) return CUR_WORD[s]; if (s && ISO_CODES.has(s)) return s;
  }
  const bare = code.replace(/"[^"]*"|\[[^\]]*\]/g, ' ').replace(/\\(.)/g, '$1');
  return /(?<![A-Za-z])R\$/.test(bare) ? 'BRL' : /[₪₫฿₴₦₱₸₾₹৳₩₽₺]/.exec(bare)?.[0].replace(/./u, c => CUR_WORD[c] ?? CUR_SYMBOL[c]);
}
function currencyOf(code: string): string | undefined {
  const iso = /\[\$([A-Z]{3})(?:[-\]])/.exec(code)?.[1]; if (iso) return iso;
  const sym = /\[\$([^\]-]+)[-\]]/.exec(code)?.[1]; if (sym && CUR_SYMBOL[sym]) return CUR_SYMBOL[sym];
  if (/"€"|€/.test(code)) return 'EUR'; if (/"£"|£/.test(code)) return 'GBP';
  return currencyWord(code);
}

/** `parts`: the file already unpacked, by a caller that reads its parts too (it is not unpacked twice). */
export function readXlsx(bytes: Uint8Array, parts?: Unzipped): Sheet[] {
  readNotes.length = 0;
  const z = parts ?? safeUnzip(bytes);
  /* formulas saved without the dynamic-array mark, checked once names are read */
  const legacy: { s: Sheet; k: string }[] = [];
  if (!z['xl/workbook.xml']) throw new Error(t('it has no workbook part (xl/workbook.xml): it is damaged or not an Excel file'));
  // read with the small XML reader rather than a full DOM: a 100,000-cell sheet is a flat list of <c> elements, and
  // a DOM for it costs many times the memory (and every lookup through it walks the whole tree)
  const xml = (p: string) => (z[p] ? parseXml(strFromU8(z[p])) : parseXml('<x/>'));
  const each = (e: El, n: string) => all(e, n);
  const wb = xml('xl/workbook.xml'), rels = xml('xl/_rels/workbook.xml.rels');
  const rel = new Map(each(rels, 'Relationship').map(r => [r.attrs.Id ?? '', r.attrs.Target ?? '']));
  // a string's text is its own <t> and the <t> of each run; a reading guide (<rPh>, added by Japanese Excel) is not
  // part of the text
  // Excel writes a character XML cannot hold (a carriage return, a tab in some files) as _xHHHH_, and a written
  // "_x" as _x005F_x
  const unX = (t: string) => t.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  const textOf = (e: El) => unX(e.kids.flatMap(k => (k.name === 't' ? [k.text] : k.name === 'r' ? kids(k, 't').map(t => t.text) : [])).join(''));
  const shared = each(xml('xl/sharedStrings.xml'), 'si').map(textOf);
  // styles: cellXfs → bold/italic/colour/fill/alignment/number format
  const st = xml('xl/styles.xml');
  // colours given by the workbook's theme (<color theme="1"/>, the usual case) are looked up in its theme; Excel
  // numbers them light 1, dark 1, light 2, dark 2, then the accents, though the theme lists dark before light
  const themePart = each(rels, 'Relationship').find(r => /\/theme$/.test(r.attrs.Type ?? ''))?.attrs.Target ?? 'theme/theme1.xml';
  const scheme = each(xml(`xl/${themePart.replace(/^\/?xl\//, '')}`), 'clrScheme')[0];
  const themed = scheme ? ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'].map(n => { const e = kids(scheme, n)[0]?.kids[0]; return (e?.attrs.lastClr ?? e?.attrs.val ?? '').slice(-6); }) : [];
  const colorOf = (c: El | undefined): string | undefined => {
    if (!c) return undefined;
    let hex = c.attrs.rgb?.slice(-6) ?? (c.attrs.theme !== undefined ? themed[Number(c.attrs.theme)] : undefined);
    if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return undefined;
    // a tint lightens (above 0) or darkens (below 0) the theme colour
    const tint = Number(c.attrs.tint ?? 0);
    if (tint) hex = [0, 2, 4].map(i => { const v = parseInt(hex!.slice(i, i + 2), 16); return Math.round(tint < 0 ? v * (1 + tint) : v + (255 - v) * tint).toString(16).padStart(2, '0'); }).join('');
    return hex.toUpperCase();
  };
  /* (the cells' own list of fonts: conditional formatting has others) */
  const set = (f: El, n: string) => { const e = kids(f, n)[0]; return !!e && !/^(0|false|none)$/.test(e.attrs.val ?? ''); };
  const fonts = (each(st, 'fonts')[0] ? kids(each(st, 'fonts')[0], 'font') : each(st, 'font')).map(f => ({ b: set(f, 'b'), i: set(f, 'i'), u: set(f, 'u'), s: set(f, 'strike'), font: fontName(kids(f, 'name')[0]?.attrs.val), size: fontSize(kids(f, 'sz')[0]?.attrs.val), color: colorOf(kids(f, 'color')[0]) }));
  const own = fonts[0], base: Sheet['base'] = { ...(own?.font && own.font !== 'Calibri' ? { font: own.font } : {}), ...(own?.size && own.size !== 11 ? { size: own.size } : {}) };
  const fills = each(st, 'fill').map(f => colorOf(each(f, 'fgColor')[0]));
  /* borders: each side's line style and colour (start and end are left and right in a left-to-right sheet) */
  const borders = each(st, 'border').map(b => {
    const out: NonNullable<Style['bd']> = {};
    for (const [k, names] of [['l', ['left', 'start']], ['r', ['right', 'end']], ['t', ['top']], ['b', ['bottom']]] as const) {
      const e = names.map(n => kids(b, n)[0]).find(Boolean), sty = e?.attrs.style;
      if (e && sty && (EDGE_STYLES as readonly string[]).includes(sty)) { const c = colorOf(kids(e, 'color')[0]); out[k] = c && c !== '000000' ? { s: sty, c: `#${c}` } : { s: sty }; }
    }
    return Object.keys(out).length ? out : undefined;
  });
  const numFmts = new Map(each(st, 'numFmt').map(n => [n.attrs.numFmtId, n.attrs.formatCode ?? '']));
  /* the looks conditional formatting gives cells */
  const dxfs = readDxfs(st, colorOf);
  // the 1904 date system (old Mac workbooks) counts days from 1904-01-01: serial 0 there is serial 1462 here
  const wbPr = each(wb, 'workbookPr')[0]?.attrs.date1904;
  const shift1904 = wbPr === '1' || wbPr === 'true' ? 1462 : 0;
  const xfsEl = each(st, 'cellXfs')[0];
  const xfs: Style[] = (xfsEl ? kids(xfsEl, 'xf') : []).map(xf => {
    const f = fonts[Number(xf.attrs.fontId ?? 0)], fill = fills[Number(xf.attrs.fillId ?? 0)], n = Number(xf.attrs.numFmtId ?? 0);
    const alEl = kids(xf, 'alignment')[0], al = alEl?.attrs.horizontal;
    const code = numFmts.get(String(n)) ?? '', cur = n >= 164 ? currencyOf(code) : undefined;
    /* the format's own letters, without its words ("kg", \h) and what is in brackets, but for hours counted on ([h]:mm) */
    const bare = code.replace(/"[^"]*"|\\.|\[(?!(?:h+|m+|s+)\])[^\]]*\]/gi, '');
    // a time of day alone (h:mm, h:mm:ss AM/PM) is a time; with a day, month or year it is a date (shown with its time)
    const time = [18, 19, 20, 21, 45, 46, 47].includes(n) || (n >= 164 && /[hs]|\[m/i.test(bare) && !/[dy]/i.test(bare));
    const dollar = n >= 164 && (/\[\$\$/.test(code) || /\$/.test(code.replace(/\[[^\]]*\]/g, '')));
    const fmt: NumFmt | undefined = time ? 'time' : [9, 10].includes(n) || (n >= 164 && /%/.test(bare)) ? 'percent' : cur || dollar ? 'currency' : [14, 15, 16, 17, 22].includes(n) || (n >= 27 && n <= 36) || (n >= 50 && n <= 58) || n >= 164 && /[dmy]/i.test(bare) ? 'date' : [7, 8, 5, 6, 44].includes(n) ? 'currency' : [2, 4, 39, 40].includes(n) ? 'number' : n === 49 || code === '@' ? 'text' : undefined;
    const s: Style = {};
    if (f?.b) s.b = true; if (f?.i) s.i = true; if (f?.u) s.u = true; if (f?.s) s.s = true;
    if (f?.font && f.font !== own?.font) s.font = f.font; if (f?.size && f.size !== own?.size) s.size = f.size;
    if (f?.color && f.color !== '000000') s.color = `#${f.color}`;
    if (fill && fill !== 'FFFFFF') s.fill = `#${fill}`;
    const bd = borders[Number(xf.attrs.borderId ?? 0)]; if (bd) s.bd = bd;
    if (al === 'center' || al === 'right' || al === 'left') s.align = al;
    if (/^(1|true)$/.test(alEl?.attrs.wrapText ?? '')) s.wrap = true;
    if ((al === 'left' || al === 'right') && Number(alEl?.attrs.indent) >= 1) s.ind = Math.min(MAX_INDENT, Math.floor(Number(alEl!.attrs.indent)));
    { const va = alEl?.attrs.vertical; if (va === 'top' || va === 'center') s.va = va; }
    if (/^(0|false)$/.test(kids(xf, 'protection')[0]?.attrs.locked ?? '')) s.open = true;
    if (fmt) s.fmt = fmt;
    if (cur) s.cur = cur;
    // any number format other than General is kept to be written back as it was (PDFBrick shows it in its nearest form)
    if (n) s.xl = { code: n >= 164 ? code : `builtin:${n}`, ...(fmt ? { fmt } : {}) };
    return s;
  });
  let missing = 0;
  /* the names of the file's own tables, known before its formulas are read */
  const tableNames = new Set(Object.keys(z).filter(p => /^xl\/tables\/[^/]+\.xml$/i.test(p)).flatMap(p => { const te = each(parseXml(strFromU8(z[p])), 'table')[0], n = te?.attrs.displayName ?? te?.attrs.name ?? ''; return validName(n) && /^[A-Z]{1,3}\d+:[A-Z]{1,3}\d+$/.test(te?.attrs.ref ?? '') ? [n.toLowerCase()] : []; }));
  const outside = (f: string) => { const bare = f.replace(/"[^"]*"/g, '').replace(/'[^']*'/g, ''); return /\[\d+\]/.test(bare) || [...bare.matchAll(/([\p{L}_\\][\p{L}\p{N}_.\\]*)\[/gu)].some(m => !tableNames.has(m[1].toLowerCase())); };
  const out = each(wb, 'sheet').map(sh => {
    // r:id: the reader keeps names without their prefix, so it is "id" (the plain sheetId is a different attribute)
    const target = rel.get(sh.attrs.id ?? '') ?? '', part = `xl/${target.replace(/^\/?xl\//, '').replace(/^\.\//, '')}`;
    const s = newSheet(sh.attrs.name ?? 'Sheet');
    // a sheet whose part is not in the file (or not linked to it) is said to be missing, never shown as an empty sheet
    if (!target || !z[part]) { missing++; readNotes.push(t('{sheet}: the sheet\'s cells are missing from the file (it is damaged), so it is empty.', { sheet: s.name })); }
    // a sheet part too big to read whole stops at a limit, and says how far it got
    const d = z[part] ? parseXml(strFromU8(z[part]), SHEET_NODES) : parseXml('<x/>');
    if (sh.attrs.state === 'hidden' || sh.attrs.state === 'veryHidden') s.hidden = true;
    if (sh.attrs.state === 'veryHidden') s.deep = true;
    if (Object.keys(base).length) s.base = { ...base };
    const data = each(d, 'sheetData')[0];
    const rowEls = data ? kids(data, 'row') : [];
    if (d.stopped) rowEls.pop(); /* the last row read may be only part of its row */
    // where each cell is: its r (B3), or, where the file leaves r out (it may), the next column of its row; a row
    // with no r is the row after the one before, as Excel reads them
    const placed: [El, number, number][] = [];
    let r = -1, guessed = 0;
    for (const row of rowEls) {
      const rn = Number(row.attrs.r);
      r = row.attrs.r !== undefined && Number.isInteger(rn) && rn >= 1 ? rn - 1 : r + 1;
      let col = -1;
      for (const c of kids(row, 'c')) {
        const ref = c.attrs.r !== undefined ? parseRef(c.attrs.r) : null;
        if (ref) { col = ref.c; r = ref.r; placed.push([c, ref.r, ref.c]); continue; }
        if (c.attrs.r !== undefined) guessed++;
        col++;
        if (r <= LAST_ROW && col <= LAST_COL) placed.push([c, r, col]);
      }
    }
    if (guessed) readNotes.push(tn(guessed, '{sheet}: {n} cell had a damaged position, so it was placed by its order in the row.', '{sheet}: {n} cells had damaged positions, so they were placed by their order in the row.', { sheet: s.name }));
    // shared formulas: the first cell holds the text, the others only its number (si)
    // (found first, over the whole sheet: a cell that uses one may come before the cell that holds it)
    const masters = new Map<string, { f: string; r: number; c: number }>();
    const arrays: { r: number; c: number; r2: number; c2: number }[] = [];
    let lostShared = 0, lostText = 0, cached = 0;
    for (const [c, cr, cc] of placed) {
      const fEl = kids(c, 'f')[0];
      if (fEl?.attrs.t === 'shared' && fEl.text && fEl.attrs.si !== undefined && !masters.has(fEl.attrs.si)) masters.set(fEl.attrs.si, { f: fromFileFormula(fEl.text), r: cr, c: cc });
    }
    for (const [c, cr, cc] of placed) {
      const ref = { r: cr, c: cc };
      const k = key(ref.r, ref.c), t = c.attrs.t, fEl = kids(c, 'f')[0], v = kids(c, 'v')[0]?.text ?? '';
      let f = fEl?.text ? fromFileFormula(fEl.text) : fEl?.text;
      if (fEl?.attrs.t === 'shared' && fEl.attrs.si !== undefined && !f) {
        const m = masters.get(fEl.attrs.si); if (m) f = shiftFormula(m.f, ref.r - m.r, ref.c - m.c); else lostShared++;
      }
      // an array formula (a dynamic one, or one entered with Ctrl+Shift+Enter) fills its block here by spilling: the
      // values Excel saved in the rest of the block are its answer, not cells of their own
      // (an old Ctrl+Shift+Enter formula of one value shows that value in every cell of its block, as in Excel: those
      // stay as they were saved)
      if (f && fEl?.attrs.t === 'array' && fEl.attrs.ref && (c.attrs.cm !== undefined || mayArray(`=${f}`))) { const [a, b] = fEl.attrs.ref.split(':').map(parseRef); if (a && b) arrays.push({ r: ref.r, c: ref.c, r2: b.r, c2: b.c }); }
      // a formula from before spilling may give a block; Excel shows one value for it (marked once names are known)
      else if (f && c.attrs.cm === undefined) legacy.push({ s, k: key(ref.r, ref.c) });
      // a formula using another workbook ([1]Rates!B2), or a table that is not in this file, cannot be worked out here:
      // the value Excel last saved is shown instead (the opening note says so)
      if (f && v !== '' && outside(f)) { f = ''; cached++; }
      const xs = xfs[Number(c.attrs.s ?? 0)], st: Style = xs ? { ...xs } : {};
      let val = f ? `=${f}` : t === 's' ? (shared[Number(v)] ?? (lostText++, '')) : t === 'inlineStr' ? textOf(kids(c, 'is')[0] ?? c) || v : t === 'str' ? unX(v) : t === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : t === 'e' ? v : v;
      // text that looks like a number (00123, 1e3) stays text: it is marked Text, as Excel shows it
      if (!f && (t === 's' || t === 'inlineStr' || t === 'str') && typeof literal(val) !== 'string') st.fmt = 'text';
      // text that starts with = is kept as text the same way; a formula in a cell formatted as Text still works out,
      // as it does in Excel
      if (!f && val.startsWith('=') && t !== 'e') st.fmt = 'text';
      /* text whose own first sign is an apostrophe ('tis): one more in front, which is the one not shown or saved */
      if (!f && (t === 's' || t === 'inlineStr' || t === 'str') && val.startsWith("'")) val = `'${val}`;
      if (f && st.fmt === 'text') delete st.fmt;
      if (!f && shift1904 && st.fmt === 'date' && typeof literal(val) === 'number') val = String(Number(val) + shift1904);
      if (val !== '') s.cells.set(k, val);
      if (Object.keys(st).length) s.styles.set(k, st);
    }
    if (arrays.length) for (const [k, v] of [...s.cells]) { const [r, c] = unkey(k); if (!v.startsWith('=') && arrays.some(a => r >= a.r && r <= a.r2 && c >= a.c && c <= a.c2 && (r !== a.r || c !== a.c))) s.cells.delete(k); }
    if (lostText) readNotes.push(tn(lostText, '{sheet}: {n} cell pointed at text missing from the file, so it is empty.', '{sheet}: {n} cells pointed at text missing from the file, so they are empty.', { sheet: s.name }));
    if (cached) readNotes.push(tn(cached, '{sheet}: {n} formula uses an Excel table or another workbook, which PDFBrick cannot work out; it shows its last saved value, not recalculated.', '{sheet}: {n} formulas use an Excel table or another workbook, which PDFBrick cannot work out; they show their last saved values, not recalculated.', { sheet: s.name }));
    if (lostShared) readNotes.push(tn(lostShared, '{sheet}: {n} cell shared a formula that is missing from the file, so only the saved value was kept.', '{sheet}: {n} cells shared a formula that is missing from the file, so only the saved value was kept.', { sheet: s.name }));
    if (d.stopped) readNotes.push(t('{sheet} is too big to read whole here: its first {rows} rows were read, and the rest left out.', { sheet: s.name, rows: rowEls.length.toLocaleString(currentLang()) }));
    // hidden rows and columns are kept hidden in the saved file; the opening note says they show here
    const hr = (data ? kids(data, 'row') : []).filter(r => /^(1|true)$/.test(r.attrs.hidden ?? '')).map(r => Number(r.attrs.r) - 1).filter(r => r >= 0 && r < MAX_ROWS);
    const hc: number[] = [];
    /* (each column is set once in a sound file, so this many in all) */
    let room = MAX_COLS + 1;
    for (const col of each(d, 'col')) {
      const w = Number(col.attrs.width), lo = Number(col.attrs.min), hi = Math.min(Number(col.attrs.max), MAX_COLS);
      if (!(lo >= 1)) continue;
      const hid = /^(1|true)$/.test(col.attrs.hidden ?? '');
      if (hid) for (let i = lo; i <= Math.min(hi, lo + 1000); i++) hc.push(i - 1);
      if (!Number.isFinite(w) || (hid && w === 0)) continue;
      for (let i = lo; i <= hi && room > 0; i++, room--) s.colW.set(i - 1, Math.round(w * 7 + 5));
    }
    if (hr.length) s.hiddenRows = hr;
    const rh = (data ? kids(data, 'row') : []).filter(r => /^(1|true)$/.test(r.attrs.customHeight ?? '') && Number(r.attrs.ht) > 0).slice(0, 100_000).map(r => [Number(r.attrs.r) - 1, Math.min(409, Number(r.attrs.ht))] as [number, number]).filter(([r]) => r >= 0 && r < MAX_ROWS);
    if (rh.length) s.rowH = rh;
    if (hc.length) s.hiddenCols = hc;
    // hidden rows and columns stay hidden here too (Data › Show hidden rows, and the column's own menu, show them)
    // merged cells (a range of at least two cells each; at most 20 000)
    const mg = each(d, 'mergeCell').map(m => m.attrs.ref ?? '').filter(r => /^[A-Z]{1,3}\d+:[A-Z]{1,3}\d+$/.test(r) && r.split(':')[0] !== r.split(':')[1]).slice(0, 20_000);
    if (mg.length) s.merges = mg;
    // conditional formatting (rules of kinds not drawn here stay in the file when it is saved back)
    { const ws = kids(d, 'worksheet')[0] ?? d, got = readRules(ws, dxfs, colorOf); if (got.rules.length) s.cf = got.rules.slice(0, 2000).map(r => (r.f ? { ...r, f: r.f.map(fromFileFormula) } : r));
      if (got.other) readNotes.push(tn(got.other, '{sheet}: {n} conditional formatting rule (such as an icon set) is not shown here. It stays when you save into the same file, and is left out of a new one.', '{sheet}: {n} conditional formatting rules (such as icon sets) are not shown here. They stay when you save into the same file, and are left out of a new one.', { sheet: s.name })); }
    { const ws = kids(d, 'worksheet')[0] ?? d, v = readValid(ws, fromFileFormula); if (v.length) s.valid = v; const p = readProtect(ws, n => !!xfs[Number(n ?? 0)]?.open); if (p) s.protect = p; }
    // tables: each one's part, from the sheet's relationships
    if (z[part]) {
      const dir = part.slice(0, part.lastIndexOf('/') + 1), relPart = `${dir}_rels/${part.slice(dir.length)}.rels`;
      const resolve = (to: string) => { if (to.startsWith('/')) return to.slice(1); const out = dir.split('/').slice(0, -1); for (const q of to.split('/')) { if (q === '..') out.pop(); else if (q !== '.') out.push(q); } return out.join('/'); };
      for (const r of z[relPart] ? each(parseXml(strFromU8(z[relPart])), 'Relationship').filter(x => /\/table$/.test(x.attrs.Type ?? '')) : []) {
        const tp = resolve(r.attrs.Target ?? ''), te = z[tp] ? each(parseXml(strFromU8(z[tp])), 'table')[0] : undefined;
        if (!te || !/^[A-Z]{1,3}\d+:[A-Z]{1,3}\d+$/.test(te.attrs.ref ?? '')) continue;
        const name = te.attrs.displayName ?? te.attrs.name ?? '';
        if (!validName(name)) continue;
        const info = each(te, 'tableStyleInfo')[0];
        const tb: Table = { name, ref: te.attrs.ref!, part: tp, cols: each(te, 'tableColumn').map(c => c.attrs.name ?? '').slice(0, MAX_COLS) };
        if (te.attrs.headerRowCount === '0') tb.noHeader = true;
        if (Number(te.attrs.totalsRowCount) > 0) tb.totals = true;
        if (info?.attrs.name) tb.style = info.attrs.name.slice(0, 60);
        if (info && /^(0|false)$/.test(info.attrs.showRowStripes ?? '1')) tb.stripes = false;
        (s.tables ??= []).push(tb);
      }
      // charts and pictures: each drawing's anchors (where it sits), with the chart part's XML or the picture itself
      for (const r of z[relPart] ? each(parseXml(strFromU8(z[relPart])), 'Relationship').filter(x => /\/drawing$/.test(x.attrs.Type ?? '')) : []) {
        const dp = resolve(r.attrs.Target ?? ''); if (!z[dp]) continue;
        const ddir = dp.slice(0, dp.lastIndexOf('/') + 1), drel = `${ddir}_rels/${dp.slice(ddir.length)}.rels`;
        const dRels = new Map((z[drel] ? each(parseXml(strFromU8(z[drel])), 'Relationship') : []).map(x => [x.attrs.Id ?? '', x.attrs.Target ?? '']));
        const at = (to: string) => { if (to.startsWith('/')) return to.slice(1); const out = ddir.split('/').slice(0, -1); for (const q of to.split('/')) { if (q === '..') out.pop(); else if (q !== '.') out.push(q); } return out.join('/'); };
        const dd = parseXml(strFromU8(z[dp])), pt = (v?: string) => (Number(v) || 0) / 12700;
        const cell = (e?: El) => (e ? { r: Math.max(0, Number(kids(e, 'row')[0]?.text) || 0), c: Math.max(0, Number(kids(e, 'col')[0]?.text) || 0), dx: pt(kids(e, 'colOff')[0]?.text), dy: pt(kids(e, 'rowOff')[0]?.text) } : undefined);
        for (const an of [...each(dd, 'twoCellAnchor'), ...each(dd, 'oneCellAnchor'), ...each(dd, 'absoluteAnchor')].slice(0, 200)) {
          const from = cell(kids(an, 'from')[0]) ?? { r: 0, c: 0, dx: pt(kids(an, 'pos')[0]?.attrs.x), dy: pt(kids(an, 'pos')[0]?.attrs.y) }, to = cell(kids(an, 'to')[0]), ext = kids(an, 'ext')[0];
          const a: Art = { ...from, ...(to ? { to } : { w: pt(ext?.attrs.cx), h: pt(ext?.attrs.cy) }) };
          const ch = each(an, 'chart')[0]?.attrs.id, bl = each(an, 'blip')[0]?.attrs.embed;
          if (ch && dRels.get(ch)) { const cp = at(dRels.get(ch)!); if (z[cp] && z[cp].length < 4_000_000) a.chart = strFromU8(z[cp]); }
          else if (bl && dRels.get(bl)) {
            const ip = at(dRels.get(bl)!), b = z[ip], kind = /\.png$/i.test(ip) ? 'png' : /\.jpe?g$/i.test(ip) ? 'jpeg' : '', drawn = b && !kind ? shownAs(b) : null;
            if (b && kind && b.length < 20_000_000) a.img = `data:image/${kind};base64,${toBase64(b)}`; else if (drawn) a.img = drawn;
          }
          if (a.chart || a.img) (s.art ??= []).push(a);
        }
      }
      // pivot tables: each one's definition and its cache's
      for (const r of z[relPart] ? each(parseXml(strFromU8(z[relPart])), 'Relationship').filter(x => /\/pivotTable$/.test(x.attrs.Type ?? '')) : []) {
        const pp = resolve(r.attrs.Target ?? ''); if (!z[pp]) continue;
        const pdir = pp.slice(0, pp.lastIndexOf('/') + 1), prel = `${pdir}_rels/${pp.slice(pdir.length)}.rels`;
        const ct = z[prel] ? each(parseXml(strFromU8(z[prel])), 'Relationship').find(x => /\/pivotCacheDefinition$/.test(x.attrs.Type ?? ''))?.attrs.Target : undefined;
        const cp = ct ? (() => { const out = pdir.split('/').slice(0, -1); for (const q of ct.split('/')) { if (q === '..') out.pop(); else if (q !== '.') out.push(q); } return out.join('/'); })() : '';
        const pv = readPivot(parseXml(strFromU8(z[pp])), cp && z[cp] ? parseXml(strFromU8(z[cp])) : undefined, pp, cp);
        if (pv) (s.pivots ??= []).push(pv);
      }
    }
    // how it prints: page setup, margins, gridlines (the print area and titles are workbook names, read below)
    {
      const ws = kids(d, 'worksheet')[0] ?? d, ps = kids(ws, 'pageSetup')[0], po = kids(ws, 'printOptions')[0], pm = kids(ws, 'pageMargins')[0], fit = /^(1|true)$/.test(kids(kids(ws, 'sheetPr')[0], 'pageSetUpPr')[0]?.attrs.fitToPage ?? '');
      const pr: PrintSet = {};
      if (ps?.attrs.orientation === 'landscape') pr.land = true;
      if (ps?.attrs.paperSize && PAPER[ps.attrs.paperSize]) pr.paper = PAPER[ps.attrs.paperSize];
      if (fit) { pr.fitW = Math.max(0, Math.min(100, Number(ps?.attrs.fitToWidth ?? 1) || 0)); pr.fitH = Math.max(0, Math.min(100, Number(ps?.attrs.fitToHeight ?? 1) || 0)); }
      else if (ps?.attrs.scale && Number(ps.attrs.scale) !== 100) pr.scale = Math.max(10, Math.min(400, Number(ps.attrs.scale) || 100));
      if (/^(1|true)$/.test(po?.attrs.gridLines ?? '')) pr.grid = true;
      if (/^(1|true)$/.test(po?.attrs.horizontalCentered ?? '')) pr.center = true;
      /* the header and footer (odd pages: the ones every page has unless set otherwise) */
      const hf = kids(ws, 'headerFooter')[0], hd = hf ? kids(hf, 'oddHeader')[0]?.text : undefined, ft = hf ? kids(hf, 'oddFooter')[0]?.text : undefined;
      if (hd?.trim()) pr.head = hd.slice(0, 255); if (ft?.trim()) pr.foot = ft.slice(0, 255);
      /* page breaks set by hand: a break after row 10 (id 10) starts the next page at 0-based row 10 */
      const brk = (n: string) => kids(kids(ws, n)[0], 'brk').map(b => Number(b.attrs.id)).filter(v => Number.isInteger(v) && v > 0 && v < MAX_ROWS).slice(0, 1000);
      const rb = brk('rowBreaks'), cb = brk('colBreaks').filter(v => v < MAX_COLS);
      if (rb.length) pr.breaks = rb; if (cb.length) pr.colBreaks = cb;
      if (pm) { const m = ['left', 'right', 'top', 'bottom'].map(k => Number(pm.attrs[k])); if (m.every(v => Number.isFinite(v) && v >= 0 && v < 10) && !(m[0] === 0.7 && m[1] === 0.7 && m[2] === 0.75 && m[3] === 0.75)) pr.margins = m as [number, number, number, number]; }
      if (Object.keys(pr).length) s.print = pr;
    }
    // AutoFilter: its range, and the values each filtered column shows (other kinds of filter keep the range only)
    const af = each(d, 'autoFilter')[0];
    if (af && /^[A-Z]{1,3}\d+(:[A-Z]{1,3}\d+)?$/.test(af.attrs.ref ?? '')) {
      const cols = kids(af, 'filterColumn').map((fc): NonNullable<Filter['cols']>[number] | null => { const cond = readCond(fc); if (cond) return { c: Number(fc.attrs.colId) || 0, vals: [], cond }; const fl = kids(fc, 'filters')[0]; if (fl && !kids(fl, 'dateGroupItem').length) return { c: Number(fc.attrs.colId) || 0, vals: [...kids(fl, 'filter').map(f => f.attrs.val ?? ''), ...(/^(1|true)$/.test(fl.attrs.blank ?? '') ? [''] : [])].slice(0, 10_000) }; const kept = fc.kids[0] && keptFilter(elXml(fc.kids[0])); return kept ? { c: Number(fc.attrs.colId) || 0, vals: [], keep: kept } : null; }).filter((x): x is NonNullable<Filter['cols']>[number] => !!x && x.c >= 0 && x.c < MAX_COLS);
      s.filter = { ref: af.attrs.ref!, ...(cols.length ? { cols } : {}) };
    }
    { const sp = readSparks(d); if (sp.length) s.sparks = sp; }
    const pane = each(d, 'pane').find(p => p.attrs.state === 'frozen');
    s.freeze = !!pane;
    if (pane) { const rows = Math.min(1000, Math.max(0, Math.round(Number(pane.attrs.ySplit) || 0))), cols = Math.min(200, Math.max(0, Math.round(Number(pane.attrs.xSplit) || 0))); if (rows !== 1 || cols) s.split = { rows, cols }; }
    return s;
  });
  if (out.length && missing === out.length) throw new Error(t('none of its sheets could be found in the file (it is damaged)'));
  // defined names: a workbook-wide one goes to every sheet, one for one sheet (localSheetId) to that sheet only
  const allDefs = each(wb, 'definedName').filter(n => n.attrs.name && !/^_xlnm\./i.test(n.attrs.name) && n.text.trim()), defs = allDefs.slice(0, MAX_NAMES);
  if (allDefs.length > MAX_NAMES) readNotes.push(t('The workbook has {count} defined names; the first {kept} were kept, so formulas using the others show #NAME?.', { count: allDefs.length.toLocaleString(currentLang()), kept: MAX_NAMES.toLocaleString(currentLang()) }));
  for (const n of defs) {
    const nm = n.attrs.name!.toUpperCase(), to = fromFileFormula(n.text.trim()).slice(0, 1000), only = n.attrs.localSheetId;
    for (const [i, sh] of out.entries()) if (only === undefined || Number(only) === i) (sh.names ??= {})[nm] = to;
  }
  // a formula from before spilling whose answer may be a block of cells shows one value in Excel (its implicit
  // intersection): it is marked with @, as Excel 365 shows it, so it works out the same here
  for (const { s, k } of legacy) {
    const raw = s.cells.get(k);
    /* (a cell shown by its saved value, its formula not worked out here, is no formula) */
    const f = raw?.startsWith('=') ? raw.slice(1) : '';
    if (f && !f.startsWith('@') && mayArray(`=${f}`, s.names ?? {})) s.cells.set(k, /^[^()+\-*/^&=<>,{}" ]+$/.test(f) ? `=@${f}` : `=@(${f})`);
  }
  // the print area and the rows repeated on each page (Excel's names for them, one sheet each)
  for (const n of each(wb, 'definedName')) {
    const nm = (n.attrs.name ?? '').toLowerCase(), sh = out[Number(n.attrs.localSheetId)];
    if (!sh || (nm !== '_xlnm.print_area' && nm !== '_xlnm.print_titles')) continue;
    /* every range of the area (each starts its own page), and both the rows and the columns of the titles */
    for (const part of n.text.split(',').slice(0, 50)) {
      const ref = part.trim().replace(/^.*!/, '').replace(/\$/g, ''), pr = (sh.print ??= {});
      const box = /^[A-Z]{1,3}\d+:[A-Z]{1,3}\d+$/.test(ref) ? ref : /^[A-Z]{1,3}\d+$/.test(ref) ? `${ref}:${ref}` : '';
      if (nm === '_xlnm.print_area' && box) { if (!pr.area) pr.area = box; else (pr.areas ??= []).push(box); continue; }
      const rows = /^(\d+):(\d+)$/.exec(ref), cols = /^([A-Z]{1,3}):([A-Z]{1,3})$/.exec(ref);
      if (nm === '_xlnm.print_titles' && rows) pr.titles = [Number(rows[1]) - 1, Number(rows[2]) - 1];
      if (nm === '_xlnm.print_titles' && cols) { const ci = (l: string) => [...l].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1; pr.titleCols = [ci(cols[1]), ci(cols[2])]; }
    }
  }
  return out;
}

const curFmt = (cur: string) => `#,##0.00 [$${cur}]`;

// ---------------------------------------------------------------- .xlsx out
/** The frozen-pane part of a sheet: the first row, or the rows and columns Excel had frozen. */
function paneXml(split?: { rows: number; cols: number }) {
  const rows = split?.rows ?? 1, cols = split?.cols ?? 0;
  if (!rows && !cols) return '';
  const col = (n: number) => { let t = ''; for (n++; n > 0; n = Math.floor((n - 1) / 26)) t = String.fromCharCode(65 + ((n - 1) % 26)) + t; return t; };
  const pane = rows && cols ? 'bottomRight' : rows ? 'bottomLeft' : 'topRight';
  return `<pane${cols ? ` xSplit="${cols}"` : ''}${rows ? ` ySplit="${rows}"` : ''} topLeftCell="${col(cols)}${rows + 1}" activePane="${pane}" state="frozen"/>`;
}
/** How a sheet prints, as Excel writes it: gridlines and centring, margins, the page. */
export function printXml(p: PrintSet): string {
  const m = p.margins ?? [0.7, 0.7, 0.75, 0.75];
  const opts = p.grid || p.center ? `<printOptions${p.center ? ' horizontalCentered="1"' : ''}${p.grid ? ' gridLines="1"' : ''}/>` : '';
  const fit = p.fitW !== undefined || p.fitH !== undefined;
  const setup = [p.paper ? `paperSize="${PAPER_ID[p.paper]}"` : '', !fit && p.scale ? `scale="${Math.round(p.scale)}"` : '', fit ? `fitToWidth="${p.fitW ?? 1}" fitToHeight="${p.fitH ?? 1}"` : '', p.land ? 'orientation="landscape"' : ''].filter(Boolean).join(' ');
  const hf = p.head || p.foot ? `<headerFooter>${p.head ? `<oddHeader>${x(p.head)}</oddHeader>` : ''}${p.foot ? `<oddFooter>${x(p.foot)}</oddFooter>` : ''}</headerFooter>` : '';
  const brks = (tag: string, list: number[] | undefined, max: number) => (list?.length ? `<${tag} count="${list.length}" manualBreakCount="${list.length}">${list.map(id => `<brk id="${id}" max="${max}" man="1"/>`).join('')}</${tag}>` : '');
  return `${opts}<pageMargins left="${m[0]}" right="${m[1]}" top="${m[2]}" bottom="${m[3]}" header="0.3" footer="0.3"/>${setup ? `<pageSetup ${setup}/>` : ''}${hf}${brks('rowBreaks', p.breaks, 16383)}${brks('colBreaks', p.colBreaks, 1048575)}`;
}
/** Whether a range meets one of the sheet's tables (a table has its own filter; the sheet's cannot sit on it). */
export const overlapsTable = (s: Sheet, ref: string) => { const a = tableBox(ref.includes(':') ? ref : `${ref}:${ref}`); return !!a && (s.tables ?? []).some(t => { const b = tableBox(t.ref); return !!b && a.r1 <= b.r2 && a.r2 >= b.r1 && a.c1 <= b.c2 && a.c2 >= b.c1; }); };
/** A sheet's AutoFilter as Excel writes it. */
export function filterXml(f: Filter): string {
  const cols = (f.cols ?? []).filter(c => c.vals.length || c.cond || c.keep).sort((a, b) => a.c - b.c);
  return `<autoFilter ref="${x(f.ref)}"${cols.length ? `>${cols.map(c => `<filterColumn colId="${c.c}">${c.cond ? condXml(c.cond) : c.keep && !c.vals.length ? c.keep : `<filters${c.vals.includes('') ? ' blank="1"' : ''}>${c.vals.filter(v => v !== '').map(v => `<filter val="${x(v)}"/>`).join('')}</filters>`}</filterColumn>`).join('')}</autoFilter>` : '/>'}`;
}
/** Text in Excel's filter pattern: * and ? stand for any text, so those typed are marked with ~. */
const wild = (s: string) => s.replace(/[~*?]/g, '~$&');
const OP_XML: Partial<Record<FilterCond['op'], string>> = { ne: 'notEqual', gt: 'greaterThan', ge: 'greaterThanOrEqual', lt: 'lessThan', le: 'lessThanOrEqual' };
/** A filter condition as Excel's file keeps it. */
function condXml(c: FilterCond): string {
  const one = (op: string | undefined, v: string) => `<customFilter${op ? ` operator="${op}"` : ''} val="${x(v)}"/>`;
  switch (c.op) {
    case 'top': case 'bottom': { const q = (c.a ?? '').trim(), pct = q.endsWith('%'), n = Number(pct ? q.slice(0, -1) : q); return `<top10${c.op === 'bottom' ? ' top="0"' : ''}${pct ? ' percent="1"' : ''} val="${Math.max(1, Math.min(pct ? 100 : 500, Math.round(n) || 10))}"/>`; }
    case 'above': case 'below': return `<dynamicFilter type="${c.op === 'above' ? 'aboveAverage' : 'belowAverage'}"/>`;
    case 'between': {
      /* the ends in order, as Sheets reads them either way round */
      const num = (s?: string) => { const v = literal((s ?? '').trim()); return typeof v === 'number' ? v : null; }, na = num(c.a), nb = num(c.b);
      const [lo, hi] = na !== null && nb !== null && na > nb ? [c.b, c.a] : [c.a, c.b];
      return `<customFilters and="1">${one('greaterThanOrEqual', lo ?? '')}${one('lessThanOrEqual', hi ?? '')}</customFilters>`;
    }
    case 'contains': return `<customFilters>${one(undefined, `*${wild(c.a ?? '')}*`)}</customFilters>`;
    case 'begins': return `<customFilters>${one(undefined, `${wild(c.a ?? '')}*`)}</customFilters>`;
    case 'ends': return `<customFilters>${one(undefined, `*${wild(c.a ?? '')}`)}</customFilters>`;
    /* text compared whole: its * ? and ~ are escaped, so "a*" is not read as "begins with a" */
    case 'eq': case 'ne': return `<customFilters>${one(OP_XML[c.op], typeof literal((c.a ?? '').trim()) === 'string' ? wild(c.a ?? '') : c.a ?? '')}</customFilters>`;
    default: return `<customFilters>${one(OP_XML[c.op], c.a ?? '')}</customFilters>`;
  }
}
/** A filter column's condition from Excel's file (null when it holds a kind not read here). */
function readCond(fc: El): FilterCond | null {
  const top = kids(fc, 'top10')[0];
  if (top) { const pct = /^(1|true)$/.test(top.attrs.percent ?? ''); return { op: /^(0|false)$/.test(top.attrs.top ?? '1') ? 'bottom' : 'top', a: `${Math.max(1, Math.min(pct ? 100 : 500, Math.round(Number(top.attrs.val)) || 10))}${pct ? '%' : ''}` }; }
  const dyn = kids(fc, 'dynamicFilter')[0]?.attrs.type;
  if (dyn === 'aboveAverage' || dyn === 'belowAverage') return { op: dyn === 'aboveAverage' ? 'above' : 'below' };
  const cf = kids(fc, 'customFilters')[0]; if (!cf) return null;
  const list = kids(cf, 'customFilter').map(e => ({ op: e.attrs.operator ?? 'equal', v: e.attrs.val ?? '' }));
  const back = Object.fromEntries(Object.entries(OP_XML).map(([k, v]) => [v, k])) as Record<string, FilterCond['op']>;
  if (list.length === 2 && /^(1|true)$/.test(cf.attrs.and ?? '') && list[0].op === 'greaterThanOrEqual' && list[1].op === 'lessThanOrEqual') return { op: 'between', a: list[0].v, b: list[1].v };
  if (list.length !== 1) return null;
  const { op, v } = list[0], plain = (s: string) => !/(^|[^~])[*?]/.test(s), un = (s: string) => s.replace(/~([~*?])/g, '$1');
  if (op === 'equal') {
    const m = /^\*(.*)\*$/.exec(v);
    if (m && plain(m[1])) return { op: 'contains', a: un(m[1]) };
    if (v.endsWith('*') && !v.endsWith('~*') && plain(v.slice(0, -1))) return { op: 'begins', a: un(v.slice(0, -1)) };
    if (v.startsWith('*') && plain(v.slice(1))) return { op: 'ends', a: un(v.slice(1)) };
    return plain(v) ? { op: 'eq', a: un(v) } : null;
  }
  /* "does not contain" and the like (notEqual with * or ?) are not conditions Sheets has: kept as they are */
  if (op === 'notEqual') return plain(v) ? { op: 'ne', a: un(v) } : null;
  return back[op] && plain(v) ? { op: back[op], a: v } : null;
}
/** An element written out again, its attributes and text escaped (a filter column kept as the file had it). */
function elXml(e: El): string {
  const at = Object.entries(e.attrs).filter(([k]) => /^[A-Za-z_][\w.:-]*$/.test(k)).map(([k, v]) => ` ${k}="${x(v)}"`).join('');
  const inner = e.kids.map(elXml).join('') + (e.kids.length ? '' : x(e.text ?? ''));
  return inner ? `<${e.name}${at}>${inner}</${e.name}>` : `<${e.name}${at}/>`;
}
/** The filter kinds kept as they are when Sheets cannot read them, so saving does not drop them. */
const KEPT_FILTERS = new Set(['customFilters', 'top10', 'dynamicFilter', 'colorFilter', 'iconFilter', 'filters']);
/** A kept filter, from a file or a project: only the filter kinds above, written again from what was read. */
export function keptFilter(src: string): string | undefined {
  if (src.length > 20_000) return undefined;
  let e: El; try { e = parseXml(src); } catch { return undefined; }
  const k = e.name === '' || e.name === '#root' ? e.kids[0] : e;
  return k && KEPT_FILTERS.has(k.name) && /^[A-Za-z]+$/.test(k.name) && k.kids.every(q => /^[A-Za-z]+$/.test(q.name)) ? elXml(k) : undefined;
}
/** Defined names: one every sheet has the same is written once for the workbook, the rest for their own sheet. */
function namesXml(sheets: Sheet[], fileFormula: (f: string) => string) {
  const all = new Set(sheets.flatMap(s => Object.keys(s.names ?? {})));
  const out: string[] = [];
  // the print area and the rows repeated on each page, as Excel names them
  sheets.forEach((s, i) => {
    const abs = (r: string) => r.replace(/^([A-Z]+)(\d+)$/, '$$$1$$$2');
    if (s.print?.area) { const all = [s.print.area, ...(s.print.areas ?? [])].map(r => { const [a, b] = r.split(':'); return `${sheetRef(s.name)}!${abs(a)}:${abs(b)}`; }); out.push(`<definedName name="_xlnm.Print_Area" localSheetId="${i}">${x(fileFormula(all.join(',')))}</definedName>`); }
    const colL = (c: number) => { let n = c + 1, l = ''; while (n > 0) { const m = (n - 1) % 26; l = String.fromCharCode(65 + m) + l; n = Math.floor((n - 1) / 26); } return l; };
    const ttl = [s.print?.titleCols ? `${sheetRef(s.name)}!$${colL(s.print.titleCols[0])}:$${colL(s.print.titleCols[1])}` : '', s.print?.titles ? `${sheetRef(s.name)}!$${s.print.titles[0] + 1}:$${s.print.titles[1] + 1}` : ''].filter(Boolean);
    if (ttl.length) out.push(`<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${x(fileFormula(ttl.join(',')))}</definedName>`);
  });
  // an AutoFilter's range, as Excel names it for itself (hidden)
  sheets.forEach((s, i) => { if (s.filter && !overlapsTable(s, s.filter.ref)) { const [a, b] = s.filter.ref.split(':'); const abs = (r: string) => r.replace(/^([A-Z]+)(\d+)$/, '$$$1$$$2'); out.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${x(fileFormula(`${sheetRef(s.name)}!${abs(a)}${b ? `:${abs(b)}` : ''}`))}</definedName>`); } });
  for (const n of [...all].sort()) {
    const vals = sheets.map(s => (s.names?.[n] === undefined ? undefined : fileFormula(s.names[n].replace(/^=/, ''))));
    if (vals.every(v => v !== undefined && v === vals[0])) out.push(`<definedName name="${x(n)}">${x(vals[0]!)}</definedName>`);
    else vals.forEach((v, i) => { if (v !== undefined) out.push(`<definedName name="${x(n)}" localSheetId="${i}">${x(v)}</definedName>`); });
  }
  return out.length ? `<definedNames>${out.join('')}</definedNames>` : '';
}

/** Excel's mark for a formula whose answer spills (a dynamic array): cells point at it with cm="1". */
export const DYNAMIC_META = `${XML}<metadata xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:xda="http://schemas.microsoft.com/office/spreadsheetml/2017/dynamicarray"><metadataTypes count="1"><metadataType name="XLDAPR" minSupportedVersion="120000" copy="1" pasteAll="1" pasteValues="1" merge="1" splitFirst="1" rowColShift="1" clearFormats="1" clearComments="1" assign="1" coerce="1" cellMeta="1"/></metadataTypes><futureMetadata name="XLDAPR" count="1"><bk><extLst><ext uri="{bdbb8cdc-fa1e-496e-a857-3c3f30c029c3}"><xda:dynamicArrayProperties fDynamic="1" fCollapsed="0"/></ext></extLst></bk></futureMetadata><cellMetadata count="1"><bk><rc t="1" v="0"/></bk></cellMetadata></metadata>`;

/** Text as Excel writes it in a cell: a written _xHHHH_ escaped so it is not read as a character code, and a control
 *  character XML cannot hold (or, for a carriage return, would turn into a plain line break) as _x0001_, _x000D_. */
const xlText = (t: string) => t.replace(/_x([0-9A-Fa-f]{4})_/g, '_x005F_x$1_').replace(/[\u0000-\u0008\u000B-\u001F]/g, ch => `_x${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}_`);
/** values: what each cell works out to (saved with formulas, so other programs show it); spillOf: the block a
 *  formula's answer spills into, written as Excel writes a dynamic array. */
/** What was typed in a cell as it is written: the number it is (`lv`; null when written as typed) and the number format
 *  a number typed with no format of the cell's own is given (`tf`: 50% a percentage, 2024-01-31 a date). */
/* (a number that starts with 0, as 007, is a code and stays text; a time or a date, 08:30 or 03/05/2024, is not one:
   written as text, Excel left it out of its totals) */
function typedIn(s: Sheet, k: string, raw: string, heads: Set<string>): { lv: ReturnType<typeof literal> | null; tf: NumFmt | undefined } {
  const lv = raw && !raw.startsWith('=') && !heads.has(k) && s.styles.get(k)?.fmt !== 'text' && (!/^\s*-?0\d/.test(raw) || /^\s*0\d[:/]/.test(raw)) && !/^\s*[-+]?\d{16,}\s*$/.test(raw) ? literalAs(raw, s.styles.get(k)?.fmt) : null;
  return { lv, tf: typeof lv === 'number' && !s.styles.get(k)?.fmt ? typedFmt(raw) : undefined };
}
/** The sheets of a workbook as its undo steps and its copies keep them (one JSON text a sheet). */
export const bookOfCopy = (j: string[]): Sheet[] => j.map(t => JSON.parse(t) as Omit<Sheet, 'cells' | 'styles' | 'colW'> & { cells: [string, string][]; styles: [string, Style][]; colW: [number, number][] }).map(s => ({ ...s, cells: new Map(s.cells), styles: new Map(s.styles), colW: new Map(s.colW) }));

/** Whether writeXlsx gives the cell at `k` a number format of its own from what was typed in it (so its look in the
 *  file is not its style alone). */
export function typedLook(s: Sheet, k: string): boolean {
  const heads = new Set((s.tables ?? []).filter(t => !t.noHeader).flatMap(t => { const b = tableBox(t.ref); return b ? Array.from({ length: b.c2 - b.c1 + 1 }, (_, n) => key(b.r1, b.c1 + n)) : []; }));
  return !!typedIn(s, k, s.cells.get(k) ?? '', heads).tf;
}

/** The cells whose formula gives a date and that have no format of their own, as writeXlsx last wrote each sheet. */
const dated = new WeakMap<Sheet, Set<string>>();
export const datedIn = (s: Sheet, k: string): boolean => !!dated.get(s)?.has(k);

export function writeXlsx(sheets: Sheet[], title: string, values?: (s: Sheet, r: number, c: number) => unknown, spillOf?: (s: Sheet, r: number, c: number) => { rows: number; cols: number; blocked?: boolean } | undefined, shownAs?: (s: Sheet, r: number, c: number) => NumFmt | undefined): Uint8Array {
  // Excel's rules for sheet names: at most 31 characters, none of : \ / ? * [ ], and each one different
  const names: string[] = [];
  for (const sh of sheets) {
    const base = (sh.name.replace(/[:\\/?*[\]]/g, ' ').replace(/^'+|'+$/g, '').trim() || 'Sheet').slice(0, 31);
    let n = base, k = 1;
    while (names.some(x => x.toLowerCase() === n.toLowerCase())) { const tag = ` (${++k})`; n = base.slice(0, 31 - tag.length) + tag; }
    names.push(n);
  }
  // a name changed to meet those rules is changed in every formula and defined name that uses it too (a formula finds
  // its sheet by the exact name first, then whatever the case, as when it is worked out)
  const renamed = sheets.some((sh, i) => sh.name !== names[i]);
  const savedName = (n: string) => { let i = sheets.findIndex(sh => sh.name === n); if (i < 0) i = sheets.findIndex(sh => sh.name.toLowerCase() === n.toLowerCase()); return i < 0 || names[i] === sheets[i].name ? undefined : names[i]; };
  const fileFormula = (f: string) => toFileFormula(renamed ? renameRefs(f, savedName) : f);
  const styleKeys: string[] = [''];
  const styleId = (s?: Style) => { if (!s) return 0; const k = JSON.stringify(s); let i = styleKeys.indexOf(k); if (i < 0) { styleKeys.push(k); i = styleKeys.length - 1; } return i; };
  const files: Record<string, string> = {};
  const drawings: number[] = [], charts: string[] = [], dxfs: CfLook[] = [], tableParts: string[] = [];
  /* every table of the workbook, for formulas naming one (written as Excel's file keeps them), and their ids */
  const allTables = sheets.flatMap(s => (s.tables ?? []).map(t => ({ sheet: s.name, t })));
  let tableId = 0;
  /* pivot tables made here: each its definition and its cache's (Excel works them out again on opening) */
  const pivotCaches: { id: number; rid: string; part: string }[] = [];
  const cellValue = (sh: Sheet, r: number, c: number): Val => { const raw = sh.cells.get(key(r, c)); if (raw === undefined) return null; const v = values?.(sh, r, c); if (v !== undefined && v !== null) return v as Val; const n = Number(raw); return raw.trim() !== '' && Number.isFinite(n) ? n : raw.replace(/^'/, ''); };
  let cut = 0, dynamic = false;
  /* (an error Excel has had all along is written as one; a newer one is left for Excel to work out) */
  const errCode = (v: unknown) => (typeof v === 'number' && !Number.isFinite(v) ? '#NUM!' : v instanceof Err && /^#(NULL!|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A)$/.test(v.code) ? v.code : undefined);
  /* (a text answer as typed text is written: its control characters and carriage returns as Excel writes them) */
  const valueXml = (v: unknown) => (errCode(v) ? `<v>${errCode(v)}</v>` : v !== undefined && v !== null && typeof v !== 'object' ? `<v${typeof v === 'string' && /^\s|\s$/.test(v) ? ' xml:space="preserve"' : ''}>${x(typeof v === 'boolean' ? (v ? '1' : '0') : typeof v === 'string' ? xlText(v) : String(v))}</v>` : '');
  const valueType = (v: unknown) => (errCode(v) ? ' t="e"' : typeof v === 'string' ? ' t="str"' : typeof v === 'boolean' ? ' t="b"' : '');
  sheets.forEach((s, i) => {
    const byRow = new Map<number, [number, string][]>();
    const put = (r: number, c: number, cell: string) => (byRow.get(r) ?? byRow.set(r, []).get(r)!).push([c, cell]);
    /* a table's headings are text in Excel (a heading 2024 is the words "2024") */
    const heads = new Set((s.tables ?? []).filter(t => !t.noHeader).flatMap(t => { const b = tableBox(t.ref); return b ? Array.from({ length: b.c2 - b.c1 + 1 }, (_, k) => key(b.r1, b.c1 + k)) : []; }));
    // only the cells that exist, in order: a lone cell far down the sheet costs one cell, not the whole rectangle
    const keys = [...new Set([...s.cells.keys(), ...s.styles.keys()])].map(unkey).filter(([r, c]) => r < MAX_ROWS && c < MAX_COLS).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    /* styled empty cells a spill has filled (written with their value) */
    const spilledStyled = new Set<string>();
    for (const [r, c] of keys) {
      const k = key(r, c), raw = s.cells.get(k) ?? '';
      if (spilledStyled.has(k)) continue;
      // what was typed as a number, a percentage or a date goes to Excel as one (1,000 → 1000; 50% → 0.5 shown as a
      // percentage; 2024-01-31 → a date), not as text
      // (a number with leading zeros, such as an ID or postcode 00123, stays text so its zeros are kept, and so does a
      // whole number of more than 15 digits, such as a card or parcel number: Excel keeps 15 and loses the rest)
      /* (=TODAY() and =A1+1 where A1 is a date show as dates here: they are dates in the file too) */
      const { lv, tf } = typedIn(s, k, raw, heads), own = s.styles.get(k)?.fmt, asDate = raw.startsWith('=') && (!own || own === 'general') && shownAs?.(s, r, c) === 'date', auto: Style | undefined = tf ? { fmt: tf } : asDate ? { fmt: 'date' } : undefined;
      if (asDate) (dated.get(s) ?? dated.set(s, new Set()).get(s)!).add(k);
      const st = auto ? { ...s.styles.get(k), ...auto } : s.styles.get(k), sid = styleId(st);
      if (!raw && !sid) continue;
      const ref = `${colName(c)}${r + 1}`, sa = sid ? ` s="${sid}"` : '';
      let cell: string;
      // text that starts with = in a cell formatted as Text stays text (an imported payee "=Acme" is never a formula)
      if (raw.startsWith('=') && st?.fmt !== 'text') {
        const v = values?.(s, r, c), f = x(fileFormula(toFileStructured(raw, allTables, { sheet: s.name, r, c }).slice(1)));
        // a spilled answer: the formula over the block it fills (cm marks it a dynamic array), and each spilled
        // cell's value, so other programs show them
        const sp = raw.startsWith('=@') ? undefined : spillOf?.(s, r, c);
        if (sp?.blocked) {
          /* a spill something is in the way of: still a dynamic array (it spills once the way is clear), showing #SPILL! */
          dynamic = true;
          cell = `<c r="${ref}"${sa} cm="1" t="e"><f t="array" ref="${ref}">${f}</f><v>#SPILL!</v></c>`;
        } else if (sp) {
          dynamic = true;
          cell = `<c r="${ref}"${sa} cm="1"${valueType(v)}><f t="array" ref="${ref}:${colName(c + sp.cols - 1)}${r + sp.rows}">${f}</f>${valueXml(v)}</c>`;
          for (let a = 0; a < sp.rows; a++) for (let b = 0; b < sp.cols; b++) {
            if ((!a && !b) || r + a >= MAX_ROWS || c + b >= MAX_COLS || s.cells.has(key(r + a, c + b))) continue;
            const w = values?.(s, r + a, c + b), sid2 = styleId(asDate && !s.styles.get(key(r + a, c + b))?.fmt ? { ...s.styles.get(key(r + a, c + b)), fmt: 'date' } : s.styles.get(key(r + a, c + b)));
            put(r + a, c + b, `<c r="${colName(c + b)}${r + a + 1}"${sid2 ? ` s="${sid2}"` : ''}${valueType(w)}>${valueXml(w)}</c>`);
            if (s.styles.has(key(r + a, c + b))) spilledStyled.add(key(r + a, c + b));
          }
        } else if (!raw.startsWith('=@') && overBlocks(raw, s.names)) {
          /* one answer worked out over a block cell by cell: a dynamic array of one cell, as Excel writes it */
          dynamic = true;
          cell = `<c r="${ref}"${sa} cm="1"${valueType(v)}><f t="array" ref="${ref}">${f}</f>${valueXml(v)}</c>`;
        } else cell = `<c r="${ref}"${sa}${valueType(v)}><f>${f}</f>${valueXml(v)}</c>`;
      }
      else if (typeof lv === 'number' && Number.isFinite(lv)) cell = `<c r="${ref}"${sa}><v>${lv}</v></c>`;
      /* TRUE and FALSE in a cell formatted as Text stay text (review PB-03) */
      else if (st?.fmt !== 'text' && /^(TRUE|FALSE)$/i.test(raw.trim())) cell = `<c r="${ref}"${sa} t="b"><v>${/^TRUE$/i.test(raw.trim()) ? 1 : 0}</v></c>`;
      // a cell holds at most 32,767 characters in Excel (the cut is counted, so it can be said); a written _xHHHH_ is
      // escaped so Excel does not read it as a character code, and a control character XML cannot hold (or, for a
      // carriage return, would turn into a plain line break) is written as Excel writes it, _x000D_
      else { const tx = raw.startsWith("'") ? raw.slice(1) : raw; /* '007 is saved as the text 007, as Excel keeps it (WEBSPACES-11) */
        if (tx.length > 32_767) cut++; cell = raw ? `<c r="${ref}"${sa} t="inlineStr"><is><t xml:space="preserve">${x(xlText(tx.slice(0, 32_767)))}</t></is></c>` : `<c r="${ref}"${sa}/>`; }
      put(r, c, cell);
    }
    const hidCols = new Set(s.hiddenCols ?? []), hidRows = new Set(s.hiddenRows ?? []);
    for (const r of hidRows) if (!byRow.has(r)) byRow.set(r, []);
    /* rows of their own height keep it (Excel's ht, in points) */
    const rowHt = new Map(s.rowH ?? []); for (const r of rowHt.keys()) if (!byRow.has(r)) byRow.set(r, []);
    /* (columns whose empty cells are unlocked on a protected sheet) */
    const openCols = new Set((s.protect?.cols ?? []).flatMap(([a, b]) => Array.from({ length: Math.max(0, b - a + 1) }, (_, k) => a + k)));
    const colsXml = [...new Set([...s.colW.keys(), ...hidCols, ...openCols])].sort((a, b) => a - b).map(c => `<col min="${c + 1}" max="${c + 1}" width="${Math.max(2, ((s.colW.get(c) ?? 69) - 5) / 7).toFixed(2)}" customWidth="1"${openCols.has(c) ? ` style="${styleId({ open: true })}"` : ''}${hidCols.has(c) ? ' hidden="1"' : ''}/>`).join('');
    files[`xl/worksheets/sheet${i + 1}.xml`] = `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${s.print?.fitW !== undefined || s.print?.fitH !== undefined ? '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' : ''}<sheetViews><sheetView workbookViewId="0"${i === 0 ? ' tabSelected="1"' : ''}>${s.freeze ? paneXml(s.split) : ''}</sheetView></sheetViews>${colsXml ? `<cols>${colsXml}</cols>` : ''}<sheetData>${[...byRow].sort((a, b) => a[0] - b[0]).map(([r, cs]) => `<row r="${r + 1}"${rowHt.has(r) ? ` ht="${rowHt.get(r)}" customHeight="1"` : ''}${hidRows.has(r) ? ' hidden="1"' : ''}>${cs.sort((a, b) => a[0] - b[0]).map(q => q[1]).join('')}</row>`).join('')}</sheetData>${protectXml(s.protect)}${s.filter && !overlapsTable(s, s.filter.ref) ? filterXml(s.filter) : ''}${s.merges?.length ? `<mergeCells count="${s.merges.length}">${s.merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}${s.cf?.length ? rulesXml(s.cf, dxfs, f => fileFormula(f)) : ''}${s.valid?.length ? validXml(s.valid, f => fileFormula(f)) : ''}${s.print ? printXml(s.print) : ''}${s.charts?.length ? '<drawing xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rIdDr"/>' : ''}${s.tables?.length ? `<tableParts count="${s.tables.length}">${s.tables.map((_, k) => `<tablePart xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rIdTb${k + 1}"/>`).join('')}</tableParts>` : ''}${s.sparks?.length ? `<extLst>${sparksExt(s.sparks, names[i])}</extLst>` : ''}</worksheet>`;
    // the sheet's charts: a drawing holding them, each its own chart part; its tables, each its own part
    const sheetRels: string[] = [];
    if (s.charts?.length) {
      drawings.push(i);
      sheetRels.push(`<Relationship Id="rIdDr" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${i + 1}.xml"/>`);
      files[`xl/drawings/drawing${i + 1}.xml`] = drawingXml(s.charts, k => `rIdCh${k + 1}`);
      files[`xl/drawings/_rels/drawing${i + 1}.xml.rels`] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${s.charts.map((_, k) => `<Relationship Id="rIdCh${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${i + 1}_${k + 1}.xml"/>`).join('')}</Relationships>`;
      s.charts.forEach((ch, k) => { files[`xl/charts/chart${i + 1}_${k + 1}.xml`] = chartXml(s, ch, names[i], (r, c) => values?.(s, r, c)); charts.push(`chart${i + 1}_${k + 1}`); });
    }
    (s.tables ?? []).forEach((tb, k) => {
      const id = ++tableId, cols = tableColumns(tb, (r, c) => s.cells.get(key(r, c)) ?? '');
      files[`xl/tables/table${id}.xml`] = tableXml(tb, id, cols); tableParts.push(`table${id}`);
      sheetRels.push(`<Relationship Id="rIdTb${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/table${id}.xml"/>`);
    });
    (s.pivots ?? []).forEach((pv, k) => {
      const srcSheet = sheets.find(o => o.name === (pv.source?.sheet ?? s.name)), box = pv.source?.ref ? tableBox(pv.source.ref.includes(':') ? pv.source.ref : `${pv.source.ref}:${pv.source.ref}`) : null;
      if (!srcSheet || !box || (box.r2 - box.r1 + 1) * (box.c2 - box.c1 + 1) > 5_000_000) return;
      const src: Val[][] = []; for (let r = box.r1; r <= Math.min(box.r2, box.r1 + 200_000); r++) { const row: Val[] = []; for (let c = box.c1; c <= box.c2; c++) row.push(cellValue(srcSheet, r, c)); src.push(row); }
      const id = pivotCaches.length + 1, made = pivotXml({ ...pv, source: { ...pv.source, sheet: names[sheets.indexOf(srcSheet)] } }, src, id); if (!made) return;
      const tp = `xl/pivotTables/pivotTable${i + 1}_${k + 1}.xml`, cp = `xl/pivotCache/pivotCacheDefinition${i + 1}_${k + 1}.xml`;
      files[tp] = made.table; files[cp] = made.cache;
      files[`xl/pivotTables/_rels/pivotTable${i + 1}_${k + 1}.xml.rels`] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/pivotCacheDefinition" Target="../pivotCache/pivotCacheDefinition${i + 1}_${k + 1}.xml"/></Relationships>`;
      sheetRels.push(`<Relationship Id="rIdPv${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/pivotTable" Target="../pivotTables/pivotTable${i + 1}_${k + 1}.xml"/>`);
      pivotCaches.push({ id, rid: `rIdPc${id}`, part: cp });
    });
    if (sheetRels.length) files[`xl/worksheets/_rels/sheet${i + 1}.xml.rels`] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheetRels.join('')}</Relationships>`;
  });
  // styles: one font, fill and format entry per used style
  const st = styleKeys.map(k => (k ? JSON.parse(k) as Style : {}));
  // a currency keeps its code (EUR stays EUR) through its own number format
  const curs = [...new Set(st.filter(s => s.fmt === 'currency' && s.cur).map(s => s.cur!))];
  // number formats kept from the Excel file the cell came from, while the cell still has the format it was read as
  const kept = (s: Style) => (s.xl && s.xl.fmt === s.fmt ? s.xl.code : undefined);
  // a date is saved with a four-digit year, year first (Excel's built-in date format reads as mm-dd-yy in some programs)
  const DATE = 'yyyy-mm-dd';
  const codes = [...new Set([...st.map(kept).filter((c): c is string => !!c && !c.startsWith('builtin:')), ...(st.some(s => s.fmt === 'date' && !kept(s)) ? [DATE] : [])])];
  const fmtOf = (s: Style) => { const k = kept(s); return k ? (k.startsWith('builtin:') ? Number(k.slice(8)) || 0 : 164 + curs.length + codes.indexOf(k)) : fmtId(s.fmt, s.cur); };
  const fmtId = (f?: NumFmt, cur?: string) => (f === 'currency' && cur && curs.includes(cur) ? 164 + curs.indexOf(cur) : f === 'number' ? 4 : f === 'currency' ? 7 : f === 'percent' ? 10 : f === 'date' ? 164 + curs.length + codes.indexOf(DATE) : f === 'time' ? 20 : f === 'text' ? 49 : 0);
  const numFmtsXml = curs.length + codes.length ? `<numFmts count="${curs.length + codes.length}">${[...curs.map(curFmt), ...codes].map((c, i) => `<numFmt numFmtId="${164 + i}" formatCode="${x(c)}"/>`).join('')}</numFmts>` : '';
  const base = sheets.find(s => s.base)?.base;
  const fontsXml = st.map(s => `<font>${s.b ? '<b/>' : ''}${s.i ? '<i/>' : ''}${s.s ? '<strike/>' : ''}${s.u ? '<u/>' : ''}<sz val="${s.size ?? base?.size ?? 11}"/>${s.color ? `<color rgb="FF${s.color.slice(1).toUpperCase()}"/>` : ''}<name val="${x(s.font ?? base?.font ?? 'Calibri')}"/></font>`).join('');
  const fillsXml = '<fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' + st.map(s => s.fill ? `<fill><patternFill patternType="solid"><fgColor rgb="FF${s.fill.slice(1).toUpperCase()}"/><bgColor indexed="64"/></patternFill></fill>` : '<fill><patternFill patternType="none"/></fill>').join('');
  /* a border per style (0 is none) */
  const edge = (n: string, e?: Edge) => (e ? `<${n} style="${e.s}">${e.c ? `<color rgb="FF${e.c.slice(1).toUpperCase()}"/>` : '<color auto="1"/>'}</${n}>` : `<${n}/>`);
  const bordersXml = '<border><left/><right/><top/><bottom/><diagonal/></border>' + st.map(s => `<border>${edge('left', s.bd?.l)}${edge('right', s.bd?.r)}${edge('top', s.bd?.t)}${edge('bottom', s.bd?.b)}<diagonal/></border>`).join('');
  const xfsXml = st.map((s, i) => `<xf numFmtId="${fmtOf(s)}" fontId="${i}" fillId="${i + 2}" borderId="${s.bd ? i + 1 : 0}" xfId="0" applyFont="1" applyFill="1"${s.bd ? ' applyBorder="1"' : ''} applyNumberFormat="1"${s.align || s.wrap || s.va ? ' applyAlignment="1"' : ''}${s.open ? ' applyProtection="1"' : ''}${s.align || s.wrap || s.va || s.open ? `>${s.align || s.wrap || s.va ? `<alignment${s.align ? ` horizontal="${s.align}"` : ''}${s.va ? ` vertical="${s.va}"` : ''}${s.wrap ? ' wrapText="1"' : ''}${s.ind && (s.align === 'left' || s.align === 'right') ? ` indent="${s.ind}"` : ''}/>` : ''}${s.open ? '<protection locked="0"/>' : ''}</xf>` : '/>'}`).join('');
  files['xl/styles.xml'] = `${XML}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${numFmtsXml}<fonts count="${st.length}">${fontsXml}</fonts><fills count="${st.length + 2}">${fillsXml}</fills><borders count="${st.length + 1}">${bordersXml}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${st.length}">${xfsXml}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>${dxfs.length ? `<dxfs count="${dxfs.length}">${dxfs.map(dxfXml).join('')}</dxfs>` : ''}</styleSheet>`;
  // Excel needs one sheet showing: when every sheet was hidden, the first one shows and the rest stay hidden
  files['xl/workbook.xml'] = `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((sh, i) => `<sheet name="${x(names[i])}" sheetId="${i + 1}"${sh.hidden && (i > 0 || sheets.some(o => !o.hidden)) ? ` state="${sh.deep ? 'veryHidden' : 'hidden'}"` : ''} r:id="rIdS${i + 1}"/>`).join('')}</sheets>${namesXml(sheets, fileFormula)}<calcPr calcId="191029" fullCalcOnLoad="1"/>${pivotCaches.length ? `<pivotCaches>${pivotCaches.map(pc => `<pivotCache cacheId="${pc.id}" r:id="${pc.rid}"/>`).join('')}</pivotCaches>` : ''}</workbook>`;
  files['xl/_rels/workbook.xml.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rIdS${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rIdSt" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${dynamic ? '<Relationship Id="rIdMeta" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sheetMetadata" Target="metadata.xml"/>' : ''}${pivotCaches.map(pc => `<Relationship Id="${pc.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/pivotCacheDefinition" Target="${pc.part.slice(3)}"/>`).join('')}</Relationships>`;
  writeNotes.length = 0;
  if (cut) writeNotes.push(tn(cut, '{n} cell longer than Excel\'s limit of 32,767 characters was cut to it in the Excel file.', '{n} cells longer than Excel\'s limit of 32,767 characters were cut to it in the Excel file.'));
  files['docProps/core.xml'] = coreProps(title);
  if (dynamic) files['xl/metadata.xml'] = DYNAMIC_META;
  files['_rels/.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
  files['[Content_Types].xml'] = `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${dynamic ? '<Override PartName="/xl/metadata.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheetMetadata+xml"/>' : ''}${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}${drawings.map(i => `<Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`).join('')}${charts.map(n => `<Override PartName="/xl/charts/${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`).join('')}${tableParts.map(n => `<Override PartName="/xl/tables/${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/>`).join('')}${Object.keys(files).filter(n => /^xl\/pivot(Tables\/pivotTable|Cache\/pivotCacheDefinition)[\w]+\.xml$/.test(n)).map(n => `<Override PartName="/${n}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${n.includes('pivotTables') ? 'pivotTable' : 'pivotCacheDefinition'}+xml"/>`).join('')}</Types>`;
  return zip(files);
}

/** A workbook as plain data (for projects), and back. Reading checks every field. */
export function bookToJson(book: Sheet[]) {
  return book.map(s => ({ id: s.id, name: s.name, cells: [...s.cells], styles: [...s.styles], colW: [...s.colW], freeze: s.freeze, charts: s.charts ?? [], ...(s.names ? { names: s.names } : {}), ...(s.hidden ? { hidden: true } : {}), ...(s.hiddenRows?.length ? { hiddenRows: s.hiddenRows } : {}), ...(s.filter ? { filter: s.filter } : {}), ...(s.cf?.length ? { cf: s.cf } : {}), ...(s.valid?.length ? { valid: s.valid } : {}), ...(s.tables?.length ? { tables: s.tables } : {}), ...(s.pivots?.length ? { pivots: s.pivots } : {}), ...(s.print ? { print: s.print } : {}), ...(s.protect ? { protect: s.protect } : {}), ...(s.hiddenCols?.length ? { hiddenCols: s.hiddenCols } : {}), ...(s.split ? { split: s.split } : {}), ...(s.lost?.length ? { lost: s.lost } : {}), ...(s.merges?.length ? { merges: s.merges } : {}), ...(s.rowH?.length ? { rowH: s.rowH } : {}), ...(s.sparks?.length ? { sparks: s.sparks } : {}), ...(s.deep ? { deep: true } : {}), ...(s.base ? { base: s.base } : {}), ...(s.art?.length ? { art: s.art } : {}) }));
}
export function bookFromJson(raw: unknown): Sheet[] {
  if (!Array.isArray(raw)) return [];
  const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
  const int = (v: unknown, max: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max ? (v as number) : 0);
  const okKey = (k: unknown) => typeof k === 'string' && /^\d{1,7},\d{1,5}$/.test(k) && unkey(k)[0] < MAX_ROWS && unkey(k)[1] < MAX_COLS;
  // more sheets than the limit is refused whole: dropping the last ones without a word would lose their data
  if (raw.length > MAX_SHEETS) throw new Error(t('This workbook has {count} sheets; PDFBrick opens up to {max}.', { count: raw.length, max: MAX_SHEETS }));
  return raw.map((x: Record<string, unknown>) => {
    const s = newSheet(str(x?.name, 31) || 'Sheet1');
    if (typeof x?.id === 'string' && /^[\w-]{1,40}$/.test(x.id)) s.id = x.id;
    if (Array.isArray(x?.cells)) { if (x.cells.length > 2_000_000) throw new Error(t('Sheet {sheet} has too many cells to open.', { sheet: s.name })); for (const c of x.cells) if (Array.isArray(c) && okKey(c[0]) && typeof c[1] === 'string') s.cells.set(c[0], c[1].slice(0, 32_767)); }
    if (Array.isArray(x?.styles) && x.styles.length > 2_000_000) throw new Error(t('Sheet {sheet} has too many cells to open.', { sheet: s.name }));
    if (Array.isArray(x?.styles)) for (const c of x.styles) if (Array.isArray(c) && okKey(c[0]) && c[1] && typeof c[1] === 'object') {
      const st = c[1] as Style, ok: Style = {};
      if (st.b) ok.b = true; if (st.i) ok.i = true; if (st.u) ok.u = true; if (st.s) ok.s = true;
      if (fontName(st.font)) ok.font = fontName(st.font); if (fontSize(st.size)) ok.size = fontSize(st.size);
      if (/^#[0-9a-f]{6}$/i.test(String(st.color))) ok.color = st.color; if (/^#[0-9a-f]{6}$/i.test(String(st.fill))) ok.fill = st.fill;
      if (st.open === true) ok.open = true;
      if (st.align === 'left' || st.align === 'center' || st.align === 'right') ok.align = st.align;
      if (st.wrap === true) ok.wrap = true;
      if (st.va === 'top' || st.va === 'center') ok.va = st.va;
      if (Number.isInteger(st.ind) && st.ind! >= 1 && st.ind! <= MAX_INDENT) ok.ind = st.ind;
      if (st.bd && typeof st.bd === 'object') { const bd: NonNullable<Style['bd']> = {}; for (const k of ['l', 'r', 't', 'b'] as const) { const e = (st.bd as Record<string, { s?: unknown; c?: unknown }>)[k]; if (e && (EDGE_STYLES as readonly string[]).includes(String(e.s))) bd[k] = /^#[0-9a-f]{6}$/i.test(String(e.c)) ? { s: String(e.s), c: String(e.c) } : { s: String(e.s) }; } if (Object.keys(bd).length) ok.bd = bd; }
      if (typeof st.fmt === 'string' && /^[a-z]{1,12}$/.test(st.fmt)) ok.fmt = st.fmt;
      if (typeof st.cur === 'string' && /^[A-Z]{3}$/.test(st.cur)) ok.cur = st.cur;
      if (st.xl && typeof st.xl === 'object' && typeof st.xl.code === 'string' && st.xl.code.length <= 255) ok.xl = { code: st.xl.code, ...(typeof st.xl.fmt === 'string' && /^[a-z]{1,12}$/.test(st.xl.fmt) ? { fmt: st.xl.fmt } : {}) };
      s.styles.set(c[0], ok);
    }
    // a width for a column that cannot exist is left out, never moved onto column A
    if (Array.isArray(x?.colW)) for (const c of x.colW.slice(0, MAX_COLS)) if (Array.isArray(c) && Number.isInteger(c[0]) && c[0] >= 0 && c[0] < MAX_COLS) s.colW.set(c[0], Math.min(800, Math.max(20, Number(c[1]) || 96)));
    s.freeze = !!x?.freeze;
    if (x?.hidden === true) s.hidden = true;
    if (x?.deep === true) s.deep = true;
    { const p = cleanProtect(x?.protect); if (p) s.protect = p; }
    { const b = x?.base as { font?: unknown; size?: unknown } | undefined, font = fontName(b?.font), size = fontSize(b?.size); if (font || size) s.base = { ...(font ? { font } : {}), ...(size ? { size } : {}) }; }
    /* the file's own charts and pictures: each where it sits, with its chart part or picture */
    if (Array.isArray(x?.art)) {
      const pt = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-10_000, Math.min(100_000, v)) : 0);
      const cell = (v: Record<string, unknown>) => ({ r: int(v.r, MAX_ROWS - 1), c: int(v.c, MAX_COLS - 1), dx: pt(v.dx), dy: pt(v.dy) });
      const art = (x.art as Record<string, unknown>[]).slice(0, 200).filter(a => a && typeof a === 'object').map((a): Art => ({
        ...cell(a), ...(a.to && typeof a.to === 'object' ? { to: cell(a.to as Record<string, unknown>) } : { w: pt(a.w), h: pt(a.h) }),
        ...(typeof a.chart === 'string' && a.chart.length < 4_000_000 ? { chart: a.chart } : typeof a.img === 'string' && a.img.length < 27_000_000 && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(a.img) ? { img: a.img } : {}),
      })).filter(a => a.chart || a.img);
      if (art.length) s.art = art;
    }
    const lines = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max).filter(n => Number.isInteger(n) && n >= 0 && n < max) as number[] : []);
    if (Array.isArray(x?.rowH)) { const v = (x.rowH as unknown[]).filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && Number.isInteger(p[0]) && p[0] >= 0 && p[0] < MAX_ROWS && typeof p[1] === 'number' && p[1] > 0 && p[1] <= 409).slice(0, 100_000); if (v.length) s.rowH = v; }
    const hr = lines(x?.hiddenRows, MAX_ROWS), hc = lines(x?.hiddenCols, MAX_COLS);
    if (hr.length) s.hiddenRows = hr; if (hc.length) s.hiddenCols = hc;
    if (Array.isArray(x?.merges)) { const mg = (x.merges as unknown[]).filter((m): m is string => typeof m === 'string' && /^[A-Z]{1,3}\d{1,7}:[A-Z]{1,3}\d{1,7}$/.test(m)).slice(0, 20_000); if (mg.length) s.merges = mg; }
    if (x?.print && typeof x.print === 'object') {
      const q = x.print as Record<string, unknown>, pr: PrintSet = {};
      if (typeof q.area === 'string' && tableBox(q.area)) pr.area = q.area;
      if (Array.isArray(q.titles) && q.titles.length === 2 && q.titles.every(n => Number.isInteger(n) && n >= 0 && n < MAX_ROWS)) pr.titles = [Math.min(q.titles[0], q.titles[1]), Math.max(q.titles[0], q.titles[1])];
      if (q.land === true) pr.land = true; if (q.grid === true) pr.grid = true; if (q.center === true) pr.center = true;
      if (q.paper === 'a4' || q.paper === 'letter' || q.paper === 'legal' || q.paper === 'a3') pr.paper = q.paper;
      for (const k of ['fitW', 'fitH'] as const) if (Number.isInteger(q[k]) && (q[k] as number) >= 0 && (q[k] as number) <= 100) pr[k] = q[k] as number;
      if (typeof q.scale === 'number' && q.scale >= 10 && q.scale <= 400) pr.scale = q.scale;
      if (Array.isArray(q.areas)) { const a = (q.areas as unknown[]).filter((v): v is string => typeof v === 'string' && !!tableBox(v)).slice(0, 50); if (a.length) pr.areas = a; }
      if (Array.isArray(q.titleCols) && q.titleCols.length === 2 && q.titleCols.every(n => Number.isInteger(n) && n >= 0 && n < MAX_COLS)) pr.titleCols = [Math.min(q.titleCols[0], q.titleCols[1]), Math.max(q.titleCols[0], q.titleCols[1])];
      if (typeof q.head === 'string' && q.head.trim()) pr.head = q.head.slice(0, 255); if (typeof q.foot === 'string' && q.foot.trim()) pr.foot = q.foot.slice(0, 255);
      for (const k of ['breaks', 'colBreaks'] as const) if (Array.isArray(q[k])) { const v = (q[k] as unknown[]).filter((n): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) < (k === 'breaks' ? MAX_ROWS : MAX_COLS)).slice(0, 1000); if (v.length) pr[k] = v; }
      if (Array.isArray(q.margins) && q.margins.length === 4 && q.margins.every(v => typeof v === 'number' && v >= 0 && v < 10)) pr.margins = q.margins as [number, number, number, number];
      if (Object.keys(pr).length) s.print = pr;
    }
    if (Array.isArray(x?.pivots)) { const ok = (x.pivots as unknown[]).slice(0, 200).map(cleanPivot).filter((v): v is Pivot => !!v); if (ok.length) s.pivots = ok; }
    if (Array.isArray(x?.tables)) {
      const ok = (x.tables as Record<string, unknown>[]).slice(0, 500).filter(t => t && typeof t.name === 'string' && validName(t.name) && typeof t.ref === 'string' && !!tableBox(t.ref)).map(t => {
        const tb: Table = { name: (t.name as string).slice(0, 255), ref: t.ref as string };
        if (t.noHeader === true) tb.noHeader = true; if (t.totals === true) tb.totals = true; if (t.stripes === false) tb.stripes = false;
        if (typeof t.style === 'string' && /^[\w ]{1,60}$/.test(t.style)) tb.style = t.style;
        if (typeof t.part === 'string' && /^xl\/[\w./-]{1,200}\.xml$/.test(t.part)) tb.part = t.part;
        if (Array.isArray(t.cols)) tb.cols = (t.cols as unknown[]).filter((c): c is string => typeof c === 'string').slice(0, MAX_COLS).map(c => c.slice(0, 255));
        return tb;
      });
      { const seen = new Set<string>(); const uniq = ok.filter(t => !seen.has(t.name.toLowerCase()) && !!seen.add(t.name.toLowerCase())); if (uniq.length) s.tables = uniq; }
    }
    if (Array.isArray(x?.valid)) { const ok = (x.valid as unknown[]).slice(0, 2000).map(cleanValid).filter((v): v is Valid => !!v); if (ok.length) s.valid = ok; }
    if (Array.isArray(x?.cf)) { const ok = (x.cf as unknown[]).slice(0, 2000).map(cleanRule).filter((r): r is CfRule => !!r); if (ok.length) s.cf = ok; }
    const fl = x?.filter as { ref?: unknown; cols?: unknown } | undefined;
    if (fl && typeof fl.ref === 'string' && /^[A-Z]{1,3}\d{1,7}(:[A-Z]{1,3}\d{1,7})?$/.test(fl.ref)) {
      const cond = (q: unknown): FilterCond | undefined => { const o = q as Record<string, unknown> | undefined; if (!o || typeof o !== 'object' || !COND_OPS.includes(o.op as FilterCond['op'])) return undefined; return { op: o.op as FilterCond['op'], ...(typeof o.a === 'string' ? { a: o.a.slice(0, 255) } : {}), ...(typeof o.b === 'string' ? { b: o.b.slice(0, 255) } : {}) }; };
      const cols = Array.isArray(fl.cols) ? (fl.cols as { c?: unknown; vals?: unknown; cond?: unknown; keep?: unknown }[]).filter(c => c && Number.isInteger(c.c) && (c.c as number) >= 0 && (c.c as number) < MAX_COLS && Array.isArray(c.vals)).slice(0, 1000).map(c => ({ c: c.c as number, vals: (c.vals as unknown[]).filter((v): v is string => typeof v === 'string').slice(0, 10_000).map(v => v.slice(0, 255)), ...(cond(c.cond) ? { cond: cond(c.cond) } : {}), ...(typeof c.keep === 'string' && keptFilter(c.keep) ? { keep: keptFilter(c.keep) } : {}) })) : [];
      if (tableBox(fl.ref.includes(':') ? fl.ref : `${fl.ref}:${fl.ref}`)) s.filter = { ref: fl.ref, ...(cols.length ? { cols } : {}) };
    }
    const sp = x?.split as { rows?: unknown; cols?: unknown } | undefined;
    if (sp && typeof sp === 'object') s.split = { rows: int(sp.rows, 1000), cols: int(sp.cols, 200) };
    if (x?.names && typeof x.names === 'object' && !Array.isArray(x.names)) {
      const nm: Record<string, string> = {};
      for (const [k, v] of Object.entries(x.names as Record<string, unknown>).slice(0, MAX_NAMES)) if (/^[A-Z_\\][A-Z0-9_.\\]{0,254}$/i.test(k) && typeof v === 'string') nm[k.toUpperCase()] = v.slice(0, 1000);
      if (Object.keys(nm).length) s.names = nm;
    }
    if (Array.isArray(x?.lost)) { const l = x.lost.filter((v: unknown): v is string => typeof v === 'string').slice(0, 20).map((v: string) => v.slice(0, 80)); if (l.length) s.lost = l; }
    // a chart may cover any cells of the sheet (the grid grows past its first 1000 rows and 52 columns)
    const at = (c: Record<string, unknown>, k: string, max: number) => int((c?.range as Record<string, unknown>)?.[k], max);
    { const sp = cleanSparks(x?.sparks); if (sp) s.sparks = sp; }
    if (Array.isArray(x?.charts)) s.charts = x.charts.slice(0, 50).map((c: Record<string, unknown>) => ({
      id: (typeof c?.id === 'string' && /^[\w-]{1,40}$/.test(c.id) ? c.id : '') || `C${Math.random().toString(36).slice(2, 8)}`, type: CHART_TYPES.includes(c?.type as ChartType) ? c.type as ChartType : 'bar', title: str(c?.title, 120),
      range: { r: at(c, 'r', MAX_ROWS - 1), c: at(c, 'c', MAX_COLS - 1), r2: at(c, 'r2', MAX_ROWS - 1), c2: at(c, 'c2', MAX_COLS - 1) },
      x: Math.min(20_000, Math.max(0, Number(c?.x) || 0)), y: Math.min(40_000, Math.max(0, Number(c?.y) || 0)), w: Math.min(1600, Math.max(160, Number(c?.w) || 440)), h: Math.min(1200, Math.max(120, Number(c?.h) || 260)),
      ...(chartOpts(c?.opts) ? { opts: chartOpts(c?.opts) } : {}),
    }));
    return s;
  });
}

// ---------------------------------------------------------------- Sheets' charts as Excel charts
const CHART_COLORS = ['A6321F', '3F6E95', '3B7A57', 'B7791F', '6B5CA5', '5B6270'];
/** A sheet's name as a formula writes it (quoted when it must be). */
const sheetRef = (n: string) => (/^[A-Za-z_][\w.]*$/.test(n) && !/^[A-Za-z]{1,3}\d+$/.test(n) ? n : `'${n.replace(/'/g, "''")}'`);
/** An Excel chart (chartSpace) drawn from a sheet's cells, as Sheets draws it: when the first row is words it names
 *  the series, when the first column is words it labels the points, each other column is a series. Excel and
 *  LibreOffice read the values from the cells when they open the file. */
export function chartXml(s: Sheet, ch: Chart, sheetName = s.name, value?: (r: number, c: number) => unknown): string {
  const g = ch.range, o = ch.opts ?? {}, isNum = (v: string | undefined) => !v || /^=/.test(v) || chartNum(v) !== null;
  const head = Array.from({ length: g.c2 - g.c + 1 }, (_, k) => s.cells.get(key(g.r, g.c + k))).some((v, k) => (k > 0 || g.c2 === g.c) && v && !isNum(v));
  const labels = Array.from({ length: g.r2 - g.r + 1 }, (_, k) => s.cells.get(key(g.r + k, g.c))).some((v, k) => (k > 0 || !head) && v && !isNum(v));
  const r0 = g.r + (head ? 1 : 0), name = sheetRef(sheetName), A = (r: number, c: number) => `$${colName(c)}$${r + 1}`;
  /* a scatter's first column is its x values when no column of labels comes first */
  const xCol = ch.type === 'scatter' && !labels && g.c2 > g.c ? g.c : -1;
  const c0 = g.c + (labels || xCol >= 0 ? 1 : 0);
  // the values as they stand when saved go with the chart, so a program that shows it before working the cells out
  // (or never does, as a preview) still draws it
  const shown = (r: number, c: number) => { const raw = s.cells.get(key(r, c)) ?? ''; if (raw.startsWith('=') || raw === '') { const v = value?.(r, c); return v == null ? '' : String(v); } return raw.startsWith("'") ? raw.slice(1) : raw; };
  const num = (r: number, c: number) => chartNum(shown(r, c));
  const rows = Array.from({ length: Math.max(0, g.r2 - r0 + 1) }, (_, k) => r0 + k);
  const strCache = (list: string[]) => `<c:strCache><c:ptCount val="${list.length}"/>${list.map((v, k) => `<c:pt idx="${k}"><c:v>${x(v)}</c:v></c:pt>`).join('')}</c:strCache>`;
  const numCache = (c: number) => `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${rows.length}"/>${rows.map((r, k) => { const n = num(r, c); return n == null ? '' : `<c:pt idx="${k}"><c:v>${n}</c:v></c:pt>`; }).join('')}</c:numCache>`;
  const rich = (text: string) => `<c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>${x(text)}</a:t></a:r></a:p></c:rich></c:tx>`;
  const dLbls = o.labels ? '<c:dLbls><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>' : '';
  const trend = (fill: string) => (o.trend && ch.type !== 'pie' && ch.type !== 'stacked' && ch.type !== 'histogram' ? `<c:trendline><c:spPr><a:ln w="15875"><a:solidFill><a:srgbClr val="${fill}"/></a:solidFill><a:prstDash val="dash"/></a:ln></c:spPr><c:trendlineType val="linear"/><c:dispRSqr val="0"/><c:dispEq val="0"/></c:trendline>` : '');
  const lineish = ch.type === 'line' || ch.type === 'scatter';
  let series: string;
  if (ch.type === 'histogram') {
    /* the bins are worked out here: written as literal values, the way Excel keeps numbers not in cells */
    const d = histogram({ labels: rows.map(String), series: Array.from({ length: Math.max(0, g.c2 - c0 + 1) }, (_, k) => ({ name: '', values: rows.map(r => num(r, c0 + k)) })) });
    const fill = CHART_COLORS[0];
    series = d.series.length ? `<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>${x(t('Count'))}</c:v></c:tx><c:spPr><a:solidFill><a:srgbClr val="${fill}"/></a:solidFill></c:spPr><c:invertIfNegative val="0"/>${dLbls}<c:cat><c:strLit><c:ptCount val="${d.labels.length}"/>${d.labels.map((l, k) => `<c:pt idx="${k}"><c:v>${x(l)}</c:v></c:pt>`).join('')}</c:strLit></c:cat><c:val><c:numLit><c:formatCode>General</c:formatCode><c:ptCount val="${d.labels.length}"/>${d.series[0].values.map((v, k) => `<c:pt idx="${k}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numLit></c:val></c:ser>` : '';
  } else series = Array.from({ length: Math.max(0, g.c2 - c0 + 1) }, (_, k) => {
    const c = c0 + k, fill = CHART_COLORS[k % CHART_COLORS.length];
    const look = lineish ? `<c:spPr><a:ln w="${ch.type === 'scatter' ? 19050 : 22225}">${ch.type === 'scatter' ? '<a:noFill/>' : `<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>`}</a:ln></c:spPr><c:marker>${ch.type === 'scatter' ? `<c:symbol val="circle"/><c:size val="5"/><c:spPr><a:solidFill><a:srgbClr val="${fill}"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>` : '<c:symbol val="none"/>'}</c:marker>`
      : ch.type === 'pie' ? '' : ch.type === 'area' ? `<c:spPr><a:solidFill><a:srgbClr val="${fill}"><a:alpha val="45000"/></a:srgbClr></a:solidFill></c:spPr>` : `<c:spPr><a:solidFill><a:srgbClr val="${fill}"/></a:solidFill></c:spPr><c:invertIfNegative val="0"/>`;
    const tx = head ? `<c:tx><c:strRef><c:f>${x(`${name}!${A(g.r, c)}`)}</c:f>${strCache([shown(g.r, c)])}</c:strRef></c:tx>` : '';
    const pts = ch.type === 'pie' ? rows.map((_, p) => `<c:dPt><c:idx val="${p}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${CHART_COLORS[p % CHART_COLORS.length]}"/></a:solidFill><a:ln><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:dPt>`).join('') : '';
    const vals = `<c:numRef><c:f>${x(`${name}!${A(r0, c)}:${A(g.r2, c)}`)}</c:f>${numCache(c)}</c:numRef>`;
    if (ch.type === 'scatter') {
      const xv = xCol >= 0 ? `<c:xVal><c:numRef><c:f>${x(`${name}!${A(r0, xCol)}:${A(g.r2, xCol)}`)}</c:f>${numCache(xCol)}</c:numRef></c:xVal>` : labels ? `<c:xVal><c:strRef><c:f>${x(`${name}!${A(r0, g.c)}:${A(g.r2, g.c)}`)}</c:f>${strCache(rows.map(r => shown(r, g.c)))}</c:strRef></c:xVal>` : '';
      return `<c:ser><c:idx val="${k}"/><c:order val="${k}"/>${tx}${look}${dLbls}${trend(fill)}${xv}<c:yVal>${vals}</c:yVal><c:smooth val="0"/></c:ser>`;
    }
    const cat = labels ? `<c:cat><c:strRef><c:f>${x(`${name}!${A(r0, g.c)}:${A(g.r2, g.c)}`)}</c:f>${strCache(rows.map(r => shown(r, g.c)))}</c:strRef></c:cat>` : '';
    return `<c:ser><c:idx val="${k}"/><c:order val="${k}"/>${tx}${look}${pts}${dLbls}${ch.type === 'pie' ? '' : trend(fill)}${cat}<c:val>${vals}</c:val>${ch.type === 'line' ? '<c:smooth val="0"/>' : ''}</c:ser>`;
  }).join('');
  const axes = '<c:axId val="510001"/><c:axId val="510002"/>';
  const plot = ch.type === 'pie' ? `<c:pieChart><c:varyColors val="1"/>${series}<c:firstSliceAng val="0"/></c:pieChart>`
    : ch.type === 'line' ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${series}<c:marker val="1"/>${axes}</c:lineChart>`
    : ch.type === 'area' ? `<c:areaChart><c:grouping val="standard"/><c:varyColors val="0"/>${series}${axes}</c:areaChart>`
    : ch.type === 'scatter' ? `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${series}${axes}</c:scatterChart>`
    : `<c:barChart><c:barDir val="${ch.type === 'hbar' ? 'bar' : 'col'}"/><c:grouping val="${ch.type === 'stacked' ? 'stacked' : 'clustered'}"/><c:varyColors val="0"/>${series}<c:gapWidth val="${ch.type === 'histogram' ? 0 : 80}"/>${ch.type === 'stacked' ? '<c:overlap val="100"/>' : ''}${axes}</c:barChart>`;
  const fmtCode = o.fmt === 'percent' ? '0%' : o.fmt === 'currency' ? '"$"#,##0' : o.fmt === 'number' ? '#,##0.00' : '';
  const numFmt = fmtCode ? `<c:numFmt formatCode="${x(fmtCode)}" sourceLinked="0"/>` : '<c:numFmt formatCode="General" sourceLinked="1"/>';
  const axTitle = (s2?: string) => (s2 ? `<c:title>${rich(s2)}<c:overlay val="0"/></c:title>` : '');
  const flip = ch.type === 'hbar', grid = '<c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E4E7EC"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>';
  const tail = (cross: string) => `<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="${cross}"/><c:crosses val="autoZero"/>`;
  const ax = ch.type === 'pie' ? ''
    : ch.type === 'scatter' ? `<c:valAx><c:axId val="510001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/>${axTitle(o.xTitle)}<c:numFmt formatCode="General" sourceLinked="1"/>${tail('510002')}<c:crossBetween val="midCat"/></c:valAx><c:valAx><c:axId val="510002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/>${grid}${axTitle(o.yTitle)}${numFmt}${tail('510001')}<c:crossBetween val="midCat"/></c:valAx>`
    : `<c:catAx><c:axId val="510001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${flip ? 'l' : 'b'}"/>${axTitle(flip ? o.yTitle : o.xTitle)}<c:numFmt formatCode="General" sourceLinked="1"/>${tail('510002')}<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx><c:valAx><c:axId val="510002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${flip ? 'b' : 'l'}"/>${grid}${axTitle(flip ? o.xTitle : o.yTitle)}${numFmt}${tail('510001')}<c:crossBetween val="between"/></c:valAx>`;
  const many = series.split('<c:ser>').length > 2 || ch.type === 'pie';
  const pos = o.legend === 'right' ? 'r' : o.legend === 'top' ? 't' : 'b';
  const legend = o.legend === 'none' || (!o.legend && !many) ? '' : `<c:legend><c:legendPos val="${pos}"/><c:overlay val="0"/></c:legend>`;
  return `${XML}<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart>${ch.title ? `<c:title>${rich(ch.title)}<c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>` : '<c:autoTitleDeleted val="1"/>'}<c:plotArea><c:layout/>${plot}${ax}</c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
}
/** A sheet's charts placed where Sheets shows them (pixels from the top-left of the cells, as EMU). */
export function drawingXml(charts: Chart[], rid: (i: number) => string): string {
  const E = (px: number) => Math.round(Math.max(0, px) * 9525);
  return `${XML}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${charts.map((ch, i) => `<xdr:absoluteAnchor><xdr:pos x="${E(ch.x)}" y="${E(ch.y)}"/><xdr:ext cx="${E(ch.w)}" cy="${E(ch.h)}"/><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Chart ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="${rid(i)}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:absoluteAnchor>`).join('')}</xdr:wsDr>`;
}
