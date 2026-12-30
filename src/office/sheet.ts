import { addSheetTab, frontSheet, showSheet, sheetTabs, tabChanged } from '../app/sheet-tabs';
import type { Item } from '../app/contextmenu';
import { nextTurn, SaveLine } from '../core/save-turn';
import { plainPath } from '../core/paths';
import { ask, askText, askForm, askUnsaved } from '../app/form';
// Spreadsheet: a grid with formulas, formatting and several sheets. Opens and saves .xlsx and
// CSV, and saves as PDF. Only the visible rows are drawn, so big sheets stay fast.
import { chartSvg, chartData, chartPng, chartFromXml, chartRefs, chartName, CHART_TYPES, type Chart, type ChartType, type ChartOpts } from './chart';
import { PDFDocument, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath, type PDFImage } from 'pdf-lib';
import { esc, toast, replaceMenu } from '../app/dom';
import { keyMenu } from '../app/menu';
import { state, unsavedElsewhere, studioUnsaved } from '../app/state';
import { keepBook } from '../app/sheet-copies';
import { onPhone } from '../app/kept';
import { Calc, show, FILL, typedCommas, typedHere, renameRefs, chartText, chartNum, addr, colName, colIndex, sheetRef, formulaSteps, takenFormula, dataText, Err, literal, parseRef, type Val } from './formula';
import { below, isCode, newSheet, tableSheet, sheetName, key, unkey, isLive, lineMoves, type LineMove, type FilterCond, used, parseDelimited, shiftRefs, shiftFormula, moveRefs, renameSheet, removeSheet, copySheet, MAX_INDENT, sheetNameProblem, toDelimited, readXlsx, writeNotes, bookToJson, bookFromJson, readNotes, MAX_SHEETS, type Sheet, type Style, type Edge, bookOfCopy } from './sheet-io';
import { currentProject, keepWorkbook, noteShift, forgetShifts, type Workbook } from '../project/project';
import { Stamper } from '../tools/_text';
import { missingSentence } from '../text/line';
import { paperSize } from './paper';
import { fromBase64 } from '../rebuild/ooxml';
import { backCrumb, barEnd } from '../app/nav';
import { speaking } from '../i18n/relabel';
import { readTable, csvSafe, type Table } from './delimited';
import { asWritten, plainText } from './sheet-csv';
import { todayHere } from '../core/today';
import { friendly } from '../formats/open';
import { sheetLosses, okToSaveSheet, officeLosses, UNCHECKED } from './losses';
import type { Origin } from './origin';
import { moveRef, notesIn, sheetHeld } from './package';
import { workbookFile } from './write-file';
import { validAt, allowed, choices, type Valid } from './sheet-valid';
import { pivotGrid, placeFor, fitsExcel, type Pivot, type PivotFn } from './sheet-pivot';
import { bookCalc, combinedSheet, rowsToCombine, shownText as shownIn, xlShow } from './book-calc';
import { structured, renameColumn, boxOf as tBox, columns as tCols, type Table as XTable } from './sheet-table';
import { cfLooks, moveRules, boxesOf, refOf, type CfRule, type CfShown } from './sheet-cf';
import { removeDuplicates, followRow, changeText, splitPlan, splitColumn, joinColumns, combineTables, goalSeek, readsOf, plainRefs, readersOf, sameSheet, type TextChange } from './sheet-clean';
import { sparkSvg, type Spark } from './sheet-spark';
import { FN_ARGS, fnMatches, formulaContext, whyNot } from './fn-catalog';
import { fnEnglish, fnHere, formulaOut } from './fn-names';
import { isOn, locked, forbids, broken as breaks, hasPassword, passwordOk } from './sheet-protect';
import { currentRegion, hasHeader, sortRows, refBox, boxRef, columnValues, applyFilter, type Box } from './sheet-data';
import { t, tn, currentLang } from '../i18n/i18n';
import { pageRtl, pointerFromStart, columnAt, visibleColumns, scrollFromStart, scrollLeftFor, defaultAlign, widthDrag, entryDir } from './sheet-geom';

const ROW_H = 24, DEF_W = 96;
/* (a phone's row numbers take less of its narrow screen) */
let HEAD_W = 46;
/** A row's height in points (Excel's usual one is 15) as it is on the screen, and back. */
const rowPx = (pt: number) => Math.max(4, Math.round(pt * (ROW_H / 15))), rowPt = (px: number) => Math.min(409, Math.round((px * 60) / ROW_H) / 4);
// the grid is at least 1000 rows by 52 columns, and grows past the data so every cell can be seen and edited
let ROWS = 1000, COLS = 52;
/** The last copy made inside Sheets: its cells as typed, for pasting formulas as formulas. */
let sheetClip: { text: string; raw: string[][]; r: number; c: number; /** the row each copied row came from (a filter's hidden rows are not copied) */ from: number[]; /** copied cells formatted as Text whose text starts with = (they stay text) */ asText?: boolean[][]; /** the cells' formats, which go with them */ looks: (Style | undefined)[][]; /** this copy's own sign on the clipboard: the same text copied somewhere else is not these cells */ mark: string; /** the workbook window they came from, and its sheets as they were: which rows were put in or taken out since */ win: symbol; id?: string; sheets: { id?: string; name: string; lines: number }[]; /** where cut cells came from: pasting them moves them. `before`: the undo step of the cut, which ends it when it is undone */ cut?: { sheet: string; r1: number; c1: number; r2: number; c2: number; before?: string[] } } | null = null;
const CLIP_TYPE = 'application/x-pdfbrick-cells';
/** The open sheet windows, each with whether it has changes not saved or kept: closing PDFBrick asks about them. */
const openWindows = new Set<{ el: HTMLElement; name: () => string; dirty: () => boolean; book: () => { sheets: Sheet[]; at: number } }>();
/* the window title's unsaved dot asks by window, not by name (two sheets can share a name) */
studioUnsaved.of = (inside: Element) => [...openWindows].some(w => w.el.contains(inside) && w.dirty());
/** Names of the sheet windows open now with unsaved changes. */
export const unsavedSheets = () => [...openWindows].filter(w => w.el.isConnected && w.dirty()).map(w => w.name());
unsavedElsewhere.add(unsavedSheets);
/** The workbook in front, as it is now (unsaved changes too), for Ask PDFBrick to answer from. */
export function sheetInFront(): { name: string; sheets: Sheet[]; at: number } | null {
  const top = [...document.querySelectorAll<HTMLElement>('body > .sheetapp:not([hidden])')].at(-1), w = [...openWindows].find(x => x.el === top);
  return w ? { name: w.name(), ...w.book() } : null;
}

/* several sheets open at once (Open with many files): each header shows how many are open, and a list to bring any of
 * them to the front. The one shown is the last in the page. */
const shownSheets = () => [...document.querySelectorAll<HTMLElement>('body > .sheetapp')];
function syncSwitchers() {
  const all = shownSheets();
  for (const w of all) {
    const b = w.querySelector<HTMLElement>('[data-c="switch"]'); if (!b) continue;
    /* (sheets with tabs of their own are changed there) */
    b.hidden = all.length < 2 || w.classList.contains('tabbed');
    const n = b.querySelector('.scount'); if (n) n.textContent = String(all.length);
    b.setAttribute('aria-label', tn(all.length, '{n} sheet open', '{n} sheets open'));
    b.title = b.getAttribute('aria-label')!;
  }
}
if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') new MutationObserver(ms => {
  if (ms.some(m => [...m.addedNodes, ...m.removedNodes].some(n => (n as Element).classList?.contains('sheetapp')))) syncSwitchers();
}).observe(document.body, { childList: true });

function switchMenu(from: HTMLElement) {
  const m = document.createElement('div'); m.className = 'menu newmenu';
  const a = from.getBoundingClientRect();
  Object.assign(m.style, pageRtl() ? { position: 'fixed', left: 'auto', right: `${innerWidth - a.right}px`, top: `${a.bottom + 4}px` } : { position: 'fixed', left: `${a.left}px`, top: `${a.bottom + 4}px` });
  const all = shownSheets(), top = frontSheet()?.el ?? all[all.length - 1];
  const nameOf = (w: HTMLElement) => w.querySelector<HTMLInputElement>('.sname')?.value || t('Spreadsheet');
  m.setAttribute('role', 'menu');
  m.innerHTML = all.map((w, i) => `<button role="menuitemradio" aria-checked="${w === top}" data-i="${i}"><b dir="auto">${w === top ? '✓ ' : ''}${esc(nameOf(w))}</b></button>`).reverse().join('');
  document.body.append(m);
  const close = () => { m.remove(); removeEventListener('pointerdown', out, true); removeEventListener('keydown', key, true); };
  const out = (e: Event) => { if (!m.contains(e.target as Node)) close(); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); from.focus(); } };
  replaceMenu('.newmenu', m, close);
  addEventListener('pointerdown', out, true); addEventListener('keydown', key, true);
  m.querySelector<HTMLElement>('button')?.focus();
  m.addEventListener('click', e => {
    const i = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i; if (i === undefined) return;
    close();
    const w = all[Number(i)];
    /* brought to the front: moved to the end of the page (the window title follows the last one) */
    const tab = sheetTabs().find(x => x.el === w);
    if (tab) showSheet(tab.id); else if (w !== top) { document.body.append(w); dispatchEvent(new Event('resize')); }
    w.querySelector<HTMLElement>('[data-c="switch"]')?.focus();
  });
}

/** False when the file could not be read (said so already). */
/* each Sheets window watches its workbook under its own key (two windows on one file are two watchers) */
/** The values a chart's formula names ('Sales'!$B$2:$B$4, or a range on its own sheet), as shown, row by row. */
function refCells(book: Sheet[], calc: Calc, f: string, here: string): string[] {
  const m = /^(?:(?:'((?:[^']|'')+)'|([^!]+))!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$/.exec(f.trim()); if (!m) return [];
  const name = (m[1]?.replace(/''/g, "'") ?? m[2] ?? here), sh = book.find(x => x.name === name); if (!sh) return [];
  const ci = (l: string) => [...l].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  const r1 = Number(m[4]) - 1, c1 = ci(m[3]), r2 = m[6] ? Number(m[6]) - 1 : r1, c2 = m[5] ? ci(m[5]) : c1, out: string[] = [];
  for (let r = r1; r <= Math.min(r2, r1 + 9999); r++) for (let c = c1; c <= Math.min(c2, c1 + 9999); c++) { const v = sh.cells.has(key(r, c)) || calc.spilled(sh.name, r, c) ? calc.value(sh.name, r, c) : ''; out.push(v instanceof Err ? '' : String(v ?? '')); }
  return out;
}

/** The cells a chart of the file is drawn from as they are now, hidden rows and columns left out as Excel does; nothing
 *  when they cannot be told here (another workbook, a function not known here), so the chart's own values show. */
export function artCells(book: Sheet[], calc: Calc, f: string, here: string, names = false): string[] | undefined {
  const m = /^(?:(?:'((?:[^']|'')+)'|([^!]+))!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$/.exec(f.trim()), name = m?.[1]?.replace(/''/g, "'") ?? m?.[2] ?? here, sh = m && book.find(x => x.name === name); if (!m || !sh) return undefined;
  const a = parseRef(`${m[3]}${m[4]}`), b = m[5] ? parseRef(`${m[5]}${m[6]}`) : a, out: string[] = []; if (!a || !b) return undefined;
  const rows = new Set(sh.hiddenRows ?? []), cols = new Set(sh.hiddenCols ?? []);
  for (let r = a.r; r <= Math.min(b.r, a.r + 9999); r++) if (!rows.has(r)) for (let c = a.c; c <= Math.min(b.c, a.c + 9999); c++) if (!cols.has(c)) {
    const v = sh.cells.has(key(r, c)) || calc.spilled(sh.name, r, c) ? calc.value(sh.name, r, c) : null; if (v instanceof Err && v.code === '#NAME?') return undefined;
    /* (a chart's names read as their cells show: 2026-01-05, not 46027; its values stay the numbers they are) */
    out.push(v instanceof Err ? '' : names && typeof v === 'number' ? shownIn(calc, sh, r, c) : String(v ?? ''));
  }
  return out;
}

/** A cell's border as inset shadows (they take no room, so the text stays where it is): a thin line 1 px, medium 2,
 *  thick and double 3; in a right-to-left sheet its left side is drawn on the right. */
const unxml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&(?:apos|#39);/g, "'").replace(/&amp;/g, '&');
const edgeW = (e: Edge) => (/^(thick|double)$/.test(e.s) ? 3 : /^medium/.test(e.s) ? 2 : 1);
/** The line between two cells that both carry it is drawn once (by the next cell), not twice as thick. */
function oneLine(bd: NonNullable<Style['bd']>, right?: Edge, below?: Edge): NonNullable<Style['bd']> {
  const r = bd.r && right && edgeW(right) >= edgeW(bd.r), b = bd.b && below && edgeW(below) >= edgeW(bd.b);
  return r || b ? { ...bd, ...(r ? { r: undefined } : {}), ...(b ? { b: undefined } : {}) } : bd;
}
function edgesCss(bd: NonNullable<Style['bd']>, rtl: boolean): string {
  const w = edgeW, sh: string[] = [];
  const side = (e: Edge | undefined, dx: number, dy: number) => { if (e) sh.push(`inset ${dx * w(e)}px ${dy * w(e)}px 0 ${e.c ?? '#16181D'}`); };
  side(bd.l, rtl ? -1 : 1, 0); side(bd.r, rtl ? 1 : -1, 0); side(bd.t, 0, 1); side(bd.b, 0, -1);
  return sh.length ? `box-shadow:${sh.join(',')};` : '';
}
/** A cell's own font, size (as much bigger or smaller than the workbook's as in Excel, as far as the row is tall),
 *  underline and strike. */
function fontCss(st: Style | undefined, base = 11, tall = 24): string {
  if (!st) return '';
  const k = st.size ? Math.min(st.size / base, Math.max(1.35, (tall / 24) * 1.35)) : 1, line = [st.u ? 'underline' : '', st.s ? 'line-through' : ''].filter(Boolean).join(' ');
  return `${st.font ? `font-family:'${st.font.replace(/[^\p{L}\p{M}\p{N} ._-]/gu, '')}',sans-serif;` : ''}${k !== 1 ? `font-size:${k.toFixed(2)}em;` : ''}${line ? `text-decoration:${line};` : ''}`;
}
/** A number of no format of its own in a cell with room for `max` characters: rounded to fit, as Excel does, and ####
 *  only where its whole part does not fit either. */
export function fitNumber(v: number, txt: string, max: number): string {
  if (txt.length <= max || !Number.isFinite(v)) return txt;
  if (!/E/i.test(txt)) for (let d = Math.min(10, Math.max(0, max - 2)); d >= 0; d--) { const s = String(Number(v.toFixed(d))); if (s.length <= max && !/e/i.test(s) && (Number(s) || !v)) return s; }
  for (let d = 5; d >= 0; d--) { const s = v.toExponential(d).replace(/e([+-])(\d)$/, 'E$10$2').toUpperCase(); if (s.length <= max && Math.abs(v) < 1) return s; }
  return '#'.repeat(Math.max(1, max));
}
const general = (f?: string) => !f || f === 'general';
/** The lines a text needs: its own, and for a wrapped cell those its width makes (about 7 pixels a letter). */
const lineCount = (txt: string, wrap: boolean, w: number, letter = 7) => { const per = Math.max(1, Math.floor((w - 8) / letter)); return txt.split(/\r?\n/).reduce((n, l) => n + (wrap ? Math.max(1, Math.ceil([...l].length / per)) : 1), 0); };
/** Where a cell's text stands in a row taller than usual: at the bottom, as in Excel, or at the top or in the middle. */
export function placeCss(va: Style['va'], tall: number, lines: string): string {
  if (tall <= ROW_H + 2) return lines || (tall !== ROW_H ? `line-height:${tall}px;` : '');
  return `${lines || 'line-height:1.4;'}align-content:${va === 'top' ? 'start' : va === 'center' ? 'center' : 'end'};`;
}
/** A cell that wraps (Excel's Wrap text) or holds a line break shows its lines one under another, as many as its
 *  height has room for: two in a row of the usual height, set a little closer. Other cells stay on one line. */
export function linesCss(txt: string, wrap: boolean, w: number, h: number, big = 1): string {
  if (!wrap && !txt.includes('\n')) return '';
  const need = lineCount(txt, wrap, w, 7 * big);
  if (need < 2) return wrap ? 'white-space:pre-wrap;' : '';
  const fit = Math.max(1, Math.min(need, Math.floor(h / (12 * big)))), lh = Math.min(Math.round(18 * big), Math.floor(h / fit));
  return `white-space:pre-wrap;overflow-wrap:anywhere;text-overflow:clip;line-height:${lh}px;${lh < 15 && big === 1 ? 'font-size:11px;' : ''}`;
}
/** One step of Excel's indent, in pixels here, and the space it puts beside the text. */
const INDENT = 9;
const indentCss = (st: Style | undefined, align: string) => (st?.ind && (align === 'left' || align === 'right') ? `padding-${align}:${4 + st.ind * INDENT}px;` : '');
/** The class of a cell whose text runs on over the empty ones beside it. */
const RUN = ' runs', RAN = '<span class="run"';
/** How wide a text is drawn in the grid, in pixels. */
let ruler: CanvasRenderingContext2D | null | undefined; const measured = new Map<string, number>();
function textPx(txt: string, st: Style | undefined, base = 11, tall = 24): number {
  const k = st?.size ? Math.min(st.size / base, Math.max(1.35, (tall / 24) * 1.35)) : 1, font = `${st?.i ? 'italic ' : ''}${st?.b ? 700 : 400} ${13 * k}px ${st?.font ? `"${st.font.replace(/[^\p{L}\p{M}\p{N} ._-]/gu, '')}",sans-serif` : 'Calibri,"Noto Sans","Noto Sans Arabic",sans-serif'}`;
  const id = `${font}|${txt}`, had = measured.get(id); if (had !== undefined) return had;
  if (ruler === undefined) ruler = document.createElement('canvas').getContext('2d');
  if (ruler) ruler.font = font;
  const w = ruler ? ruler.measureText(txt).width : txt.length * 7 * k;
  if (measured.size > 5000) measured.clear(); measured.set(id, w); return w;
}
/** A data bar behind a cell's number, from `at` on (parts of the width). */
const barCss = (bar: number, at: number, color: string, rtl: boolean) => { const a = (at * 100).toFixed(1), b = ((at + bar) * 100).toFixed(1); return `background-image:linear-gradient(to ${rtl ? 'left' : 'right'},transparent ${a}%,${color}99 ${a}%,${color}99 ${b}%,transparent ${b}%);`; };
/** A cell's text, with what its number format fills the spare width with ($ at one side, the number at the other). */
function filled(txt: string): string {
  const i = txt.indexOf(FILL); if (i < 0) return esc(txt);
  const ch = [...txt.slice(i + 1)][0] ?? ' ', rest = txt.slice(i + 1 + ch.length);
  return `<span style="display:flex;white-space:pre" dir="ltr"><span>${esc(txt.slice(0, i))}</span><span style="flex:1 1 0;min-width:0;overflow:hidden" aria-hidden="true">${ch === ' ' ? '' : esc(ch.repeat(200))}</span><span>${esc(rest)}</span></span>`;
}
/** The Borders menu's pictures: the lines each choice draws, the others faint. */
const FAINT = '<path d="M4 4h16v16H4zM12 4v16M4 12h16" opacity=".25"/>';
const BORDERS: Record<string, string> = { all: '<path d="M4 4h16v16H4zM12 4v16M4 12h16"/>', outside: `${FAINT}<path d="M4 4h16v16H4z"/>`, inside: `${FAINT}<path d="M12 4v16M4 12h16"/>`, none: FAINT, top: `${FAINT}<path d="M4 4h16"/>`, bottom: `${FAINT}<path d="M4 20h16"/>`, left: `${FAINT}<path d="M4 4v16"/>`, right: `${FAINT}<path d="M20 4v16"/>` };
const FONTS = ['Arial', 'Calibri', 'Cambria', 'Consolas', 'Courier New', 'Georgia', 'Segoe UI', 'Tahoma', 'Times New Roman', 'Verdana'], SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];
let sheetWindows = 0;
export function openSheet(file?: { name: string; bytes: Uint8Array }, wb?: Workbook, opts: { usedIn?: boolean; /** a CSV or TSV already read (in the reader worker) */ table?: Table; /** the .xlsx on disk it came from: Ctrl+S saves back into it */ origin?: Origin; /** saved as .xlsx, the cells are laid back into the file it was opened from (office/package.ts) */ repack?: boolean; /** the CSV or TSV on disk it came from: Save writes this sheet's values back into it */ csv?: { path: string; stamp?: string }; /** a crash copy brought back: its sheets as Undo keeps them, and the copy's key */ again?: { sheets: string[]; from: string } } = {}): boolean {
  let name = file ? file.name.replace(/\.[^.]+$/, '') : wb?.name ?? t('Spreadsheet');
  let book: Sheet[] = wb ? bookFromJson(bookToJson(wb.book)) : [newSheet(sheetName(1))];
  if (!book.length) book = [newSheet(sheetName(1))];
  // the random part keeps two workbooks made in the same moment apart (live items find theirs by this id)
  const wbId = wb?.id ?? `W${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  // rows or columns moved in an earlier window that was closed without keeping do not apply to this copy
  forgetShifts(wbId);
  /* each sheet's row and column moves when the workbook was last kept in the project (or opened) */
  const keptMoves = new Map<string, LineMove[]>();
  const inProject = () => !!currentProject()?.books.some(b => b.id === wbId);
  if (file && !opts.again) {
    try {
      const notes: string[] = [];
      // the old binary Excel format is not read: said plainly, rather than shown as garbled text
      if (/\.xls$/i.test(file.name) || (file.bytes[0] === 0xd0 && file.bytes[1] === 0xcf && file.bytes[2] === 0x11 && file.bytes[3] === 0xe0)) throw new Error(t('it is an old Excel file (.xls). Open it in Excel or LibreOffice and save it as .xlsx, then open that'));
      if (/\.(xlsx|xlsm)$/i.test(file.name)) { book = readXlsx(file.bytes); notes.push(...readNotes); if (opts.repack) book.forEach((s, i) => { s.from = i; }); }
      else { const tb = opts.table ?? readTable(file.bytes, file.name); notes.push(...tb.notes); book = [tableSheet(tb, name.slice(0, 28) || sheetName(1))]; }
      if (!book.length) book = [newSheet(sheetName(1))];
      // what the file had that is not kept goes with the workbook, so saving it as .xlsx asks first, even later
      const lost = sheetLosses(file.bytes); if (lost) for (const s of book) s.lost = lost;
      if (notes.length) toast(notes.length > 3 ? t('{name} opened, but check it: {notes} (and {more} more)', { name: file.name, notes: notes.slice(0, 3).join(' '), more: notes.length - 3 }) : t('{name} opened, but check it: {notes}', { name: file.name, notes: notes.join(' ') }), 'bad');
    } catch (e) { toast(t('{name} could not be read: {why}.', { name: file.name, why: friendly(e) }), 'bad'); return false; }
  }
  let cur = 0, sel = { r: 0, c: 0, r2: 0, c2: 0 }, editing: HTMLTextAreaElement | null = null, dirty = false;
  /** What is typed in the formula bar and not in its cell yet: the sheet and cell it belongs to. */
  let bar: { at: number; sheet: string; r: number; c: number } | null = null;
  /** Saves under way: until one is done its work is not in the file. */
  let writing = 0;
  /** Goes up with every change, for the crash copy (app/sheet-copies.ts). */
  let edits = 0;
  /** Whether this workbook is in a file now (opened from one, or kept as Excel or in a project since). */
  let inFile = !!(opts.origin || opts.csv);
  // each undo step is one text per sheet; a sheet that did not change shares the previous step's text, and the
  // steps kept are capped by size as well as count, so a big workbook does not hold 100 full copies
  const undo: string[][] = [], redo: string[][] = [];
  /** This window's workbook, on the clipboard: another one can have a sheet of the same name. */
  const me = Symbol('workbook');
  /** A cut that was undone is a cut no more: its cells are back where they were, and what is pasted is a copy. */
  const uncut = (step?: string[]) => { if (step && sheetClip?.cut?.before === step) sheetClip.cut = undefined; };
  const UNDO_CHARS = 48_000_000;
  const sizeOf = (st: string[][]) => { let n = 0; const seen = new Set<string>(); for (const step of st) for (const t of step) if (!seen.has(t)) { seen.add(t); n += t.length; } return n; };
  const sheet = () => book[cur];
  const calc = bookCalc(() => book);
  const snap = (): string[] => {
    const prev = undo.at(-1) ?? [];
    return book.map((s, i) => { const t = JSON.stringify({ ...s, cells: [...s.cells], styles: [...s.styles], colW: [...s.colW] }); return prev[i] === t ? prev[i] : prev.find(x => x === t) ?? t; });
  };
  const restore = (j: string[]) => { book = bookOfCopy(j); cur = Math.min(cur, book.length - 1); };
  /** The workbook as last saved (or opened): undone back to it, nothing is unsaved. */
  let savedSnap: string[] | null = null;
  const stepTo = (from: string[][], to: string[][]) => { const now = snap(), next = from.pop()!; if (from === undo) uncut(next); if (!dirty) savedSnap = now; to.push(now); restore(next); dirty = !savedSnap || next.length !== savedSnap.length || next.some((s, i) => s !== savedSnap![i]); edits++; };
  let checks = 0;
  if (opts.again) { name = wb!.name; restore(opts.again.sheets); dirty = true; }
  /** The formula arrows shown: the cells a cell's formula reads ('in'), or the formulas that read it ('out'). Any change
   *  takes them away, as in Excel. */
  let arrows: { r: number; c: number; dir: 'in' | 'out'; readers?: { r: number; c: number }[] } | null = null;
  /** The state before a change to a workbook with a protected sheet, until the change is seen not to break it. */
  let guard: { was: string[]; at: number; saved: boolean } | null = null;
  const PROTECTED = () => t('This sheet is protected, so that was not changed. Data ▸ Unprotect sheet lets you change it.');
  /** Puts the workbook back when the change just made is one a sheet's protection forbids (checked before it is drawn). */
  const keepProtected = () => {
    const g = guard; guard = null; if (!g) return;
    const old = g.was.map(x => JSON.parse(x) as Omit<Sheet, 'cells' | 'styles' | 'colW'> & { cells: [string, string][]; styles: [string, Style][]; colW: [number, number][] }).map((s): Sheet => ({ ...s, cells: new Map(s.cells), styles: new Map(s.styles), colW: new Map(s.colW) }));
    /* (rows moved on another sheet, or a sheet renamed, change the formulas of every sheet: only the one being worked on counts) */
    const wide = old.length === book.length && old.every((s, i) => s.name === book[i].name && lineMoves(s.moves).length === lineMoves(book[i].moves).length);
    if (!old.some((s, i) => { if (!wide && i !== g.at) return false; const now = book.find(b => (s.id ? b.id === s.id : b.name === s.name)); return !!now && breaks(s, now); })) return;
    uncut(undo.pop()); restore(g.was); dirty = !g.saved; edits++;
    toast(PROTECTED(), 'bad');
  };
  const commit = () => {
    arrows = null; edits++;
    keepProtected();
    const now = snap();
    if (book.some(isOn)) guard = { was: now, at: cur, saved: !dirty };
    undo.push(now); if (!dirty) savedSnap = undo.at(-1)!; if (undo.length > 100) undo.shift(); redo.length = 0; dirty = true;
    if (++checks % 5 === 0) while (undo.length > 2 && sizeOf(undo) > UNDO_CHARS) undo.shift();
  };
  /* (a hidden column takes no room) */
  let hidCols = new Set<number>();
  const width = (c: number) => (hidCols.has(c) ? 0 : sheet().colW.get(c) ?? DEF_W);
  // column left edges, added up once per redraw (each cell used to add up every column before it)
  let colXs: number[] = [];
  const edges = () => { colXs = [0]; for (let i = 0; i < COLS; i++) colXs.push(colXs[i] + width(i)); };
  const colX = (c: number) => { if (colXs.length > c && c >= 0) return colXs[c]; let x = 0; for (let i = 0; i < c; i++) x += width(i); return x; };
  // rows hidden (in Excel, or by a filter) take no room: each row's top counts only the shown rows above it
  let hidList: number[] = [], hidSet = new Set<number>();
  const hidSync = () => { hidList = [...new Set(sheet().hiddenRows ?? [])].sort((a, b) => a - b); hidSet = new Set(hidList); hidCols = new Set(sheet().hiddenCols ?? []); };
  const hidBefore = (r: number) => { let lo = 0, hi = hidList.length; while (lo < hi) { const m = (lo + hi) >> 1; if (hidList[m] < r) lo = m + 1; else hi = m; } return lo; };
  /* the rows with a height of their own (the file's, or set here): what each adds to the usual height, with the sum up
     to it, so a row's place is found without adding up every row above it */
  let tallRows: { r: number; sum: number }[] = [], tallOf = new Map<number, number>(), tallFor: Sheet['rowH'], tallHid = '';
  const tallSync = () => {
    const list = sheet().rowH, sig = `${hidList.length}|${hidList.reduce((a, b) => (a * 31 + b) % 2147483647, 7)}`; if (list === tallFor && sig === tallHid) return;
    tallFor = list; tallHid = sig; tallOf = new Map((list ?? []).map(([r, pt]) => [r, rowPx(pt)]));
    let sum = 0; tallRows = [...tallOf].filter(([r]) => !hidSet.has(r)).sort((a, b) => a[0] - b[0]).map(([r, h]) => ({ r, sum: (sum += h - ROW_H) }));
  };
  const height = (r: number) => tallOf.get(r) ?? ROW_H;
  const extraBefore = (r: number) => { let lo = 0, hi = tallRows.length; while (lo < hi) { const m = (lo + hi) >> 1; if (tallRows[m].r < r) lo = m + 1; else hi = m; } return lo ? tallRows[lo - 1].sum : 0; };
  const rowY = (r: number) => (r - hidBefore(r)) * ROW_H + extraBefore(r);
  const rowAt = (y: number) => { let lo = 0, hi = ROWS - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (rowY(m) <= y) lo = m; else hi = m - 1; } return lo; };
  const setHeight = (r: number, px: number) => { const s = sheet(), own = new Map(s.rowH ?? []); own.set(r, rowPt(Math.max(8, px))); s.rowH = [...own].sort((a, b) => a[0] - b[0]); };
  /** Rows made as tall as their text needs: wrapped cells, line breaks and bigger letters. A row that needs no more
   *  than the usual height keeps none of its own; with `grow`, a row already tall enough stays as it is. */
  const fitRows = (r1: number, r2: number, grow = false) => {
    const s = sheet(), need = new Map<number, number>(), base = s.base?.size ?? 11, u = used(s), end = Math.min(r2, Math.max(r1, u.rows));
    const merged = new Set((s.merges ?? []).flatMap(m => { const b = mergeBox(m); return b ? [key(b.r1, b.c1)] : []; }));
    const ask = (r: number, px: number) => need.set(r, Math.max(need.get(r) ?? 0, px));
    for (const [k, st] of s.styles) {
      const [r, c] = unkey(k); if (r < r1 || r > end || hidCols.has(c) || (!st.wrap && !(st.size && st.size > base))) continue;
      const big = Math.max(1, (st.size ?? base) / base), line = Math.round(18 * big);
      if (big > 1.3) ask(r, line + 4);
      if (st.wrap && s.cells.get(k) && !merged.has(k)) ask(r, lineCount(shownText(r, c), true, width(c), 7 * big) * line + 6);
    }
    for (const [k, raw] of s.cells) if (raw.includes('\n') && !raw.startsWith('=')) { const [r] = unkey(k); if (r >= r1 && r <= end) ask(r, raw.split('\n').length * 18 + 6); }
    const own = new Map(s.rowH ?? []);
    for (let r = r1; r <= end; r++) {
      const px = Math.min(rowPx(409), need.get(r) ?? 0), had = own.get(r);
      if (grow && (had === undefined ? ROW_H : rowPx(had)) >= px) continue;
      if (px > ROW_H) own.set(r, rowPt(px)); else own.delete(r);
    }
    if (own.size) s.rowH = [...own].sort((a, b) => a[0] - b[0]); else delete s.rowH;
  };
  /** The next shown row from r in the direction d (r itself when shown). */
  const shownRow = (r: number, d: number) => { while (hidSet.has(r) && r + d >= 0 && r + d < ROWS) r += d; return hidSet.has(r) ? Math.max(0, r - d) : r; };
  /** The next shown column from c in the direction d; at the edge of the sheet, the nearest one the other way. */
  const shownCol = (c: number, d: number) => { let to = c; while (hidCols.has(to) && to + d >= 0 && to + d < COLS) to += d; while (hidCols.has(to) && to - d >= 0 && to - d < COLS) to -= d; return to; };

  const el = document.createElement('div');
  HEAD_W = onPhone() ? 30 : 46;
  for (const w of openWindows) if (!w.el.isConnected) openWindows.delete(w);
  openWindows.add({ el, name: () => name, dirty: () => dirty || writing > 0 || !!bar || (!!editing && editing.value !== rawHere(sel.r, sel.c)), book: () => ({ sheets: book, at: cur }) });
  const copies = keepBook({
    open: () => el.isConnected, unsaved: () => dirty || writing > 0, mark: () => `${edits}|${changes}|${name}`, finish: () => finishEdit(true), from: opts.again?.from, opened: !!file,
    work: () => {
      const at = opts.origin ?? opts.csv, whole = (opts.repack || /\.(csv|tsv|tab)$/i.test(file?.name ?? '')) && file, ext = opts.origin ? '.xlsx' : /\.[^.]+$/.exec(file?.name ?? '')?.[0] ?? '';
      return { name: name + ext, bytes: whole ? file.bytes : new Uint8Array(), ...(at ? { path: at.path, stamp: at.stamp } : {}),
        book: { id: wbId, title: name, sheets: snap(), ...(whole ? { file: file.name } : {}), ...(opts.repack ? { repack: true } : {}), ...(at ? { kind: opts.origin ? 'xlsx' as const : 'csv' as const, shown: opts.origin?.shown } : {}) } };
    },
  });
  // an Excel file opened from disk is watched while its window is open (a change elsewhere, who else has it)
  if (opts.origin) { const o = opts.origin; void import('./origin').then(O => O.share(`sheet:${o.path}:${sheetWindows++}`, o, () => el.isConnected)); }
  el.className = 'sheetapp'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t('Spreadsheet'));
  const ic = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  /* undo and redo point along the line: they turn round in a right-to-left window */
  const icd = (d: string) => `<svg class="ico dirarrow" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const asks = state.prefs.suggestions !== 'off'; /* (as it was when the window opened) */
  speaking(el, () => `<header class="sbar">
      <button class="rb press sback" data-c="close" aria-label="${esc(t('Close'))}" title="${esc(t('Close'))}">${ic('<path d="m15 18-6-6 6-6"/>')}</button>
      ${backCrumb(t('Sheets'))}
      <input class="sname" value="${esc(name)}" aria-label="${esc(t('File name'))}"><span class="sstate" role="status"></span>
      <button class="rb press sswitch" data-c="switch" aria-haspopup="menu" hidden>${ic('<rect x="7" y="7" width="13" height="13" rx="2"/><path d="M4 16V6a2 2 0 0 1 2-2h10"/>')}<span class="scount"></span></button>
      <div class="stabsrow" role="tablist" aria-label="${esc(t('Ribbon'))}">${([['file', t('File')], ['home', t('Home')], ['insert', t('Insert')], ['data', t('Data')], ['make', t('Make')]] as const).map(([k, l]) => `<button class="wtab" role="tab" data-stab-go="${k}" aria-selected="${k === 'home'}" tabindex="${k === 'home' ? 0 : -1}">${esc(l)}</button>`).join('')}</div>
      <div class="sgroup"><button class="rb press" data-c="undo" title="${esc(t('Undo (Ctrl+Z)'))}">${icd('<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>')}</button><button class="rb press" data-c="redo" title="${esc(t('Redo (Ctrl+Y)'))}">${icd('<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>')}</button>${!asks ? '' : `<button class="rb press" data-c="ask" aria-label="${esc(t('Ask PDFBrick'))}" title="${esc(t('Ask PDFBrick'))} (Ctrl+.)">${ic('<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-4 3v-3H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>')}</button>`}</div>
      <div class="stools">
        <div class="sgroup" data-stab="home"><button class="rb press" data-c="cut" title="${esc(t('Cut'))} (Ctrl+X)" aria-label="${esc(t('Cut'))}">${ic('<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M7.5 16 17 3M16.5 16 7 3"/>')}</button><button class="rb press" data-c="copy" title="${esc(t('Copy'))} (Ctrl+C)" aria-label="${esc(t('Copy'))}">${ic('<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2"/>')}</button><button class="rb press" data-c="paste" title="${esc(t('Paste'))} (Ctrl+V)" aria-label="${esc(t('Paste'))}">${ic('<rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 5V3h6v2M9 11h6M9 15h6"/>')}</button><button class="rb press" data-c="paint" aria-pressed="false" title="${esc(t('Copy this cell\'s look to the next cells you select'))}">${ic('<rect x="4" y="3" width="14" height="6" rx="1"/><path d="M18 6h2v6h-8v3M10 15h4v6h-4z"/>')}</button><button class="rb press" data-c="plain" title="${esc(t('Clear the formatting'))}">${ic('<path d="m13 4 7 7-8 8H8l-4-4z"/><path d="m8.5 8.5 7 7M12 20h8"/>')}</button></div>
        <div class="sgroup" data-stab="home"><select class="sfont" data-c="font" aria-label="${esc(t('Font'))}"></select><select data-c="size" aria-label="${esc(t('Font size'))}"></select><button class="rb press" data-c="b" title="${esc(t('Bold (Ctrl+B)'))}"><span class="glyph" style="font-weight:700">B</span></button><button class="rb press" data-c="i" title="${esc(t('Italic (Ctrl+I)'))}"><span class="glyph" style="font-style:italic;font-family:serif">I</span></button><button class="rb press" data-c="u" title="${esc(t('Underline (Ctrl+U)'))}"><span class="glyph" style="text-decoration:underline">U</span></button><button class="rb press" data-c="s" title="${esc(t('Strikethrough'))}"><span class="glyph" style="text-decoration:line-through">S</span></button><label class="rb colorpick" title="${esc(t('Text colour'))}"><span class="glyph" style="border-bottom:3px solid #E5484D">A</span><input type="color" data-c="color" value="#E5484D"></label><label class="rb colorpick" title="${esc(t('Fill colour'))}">${ic('<path d="m5 13 7-7 6 6-7 7z"/><path d="M19 15s2 2.5 2 4a2 2 0 0 1-4 0c0-1.5 2-4 2-4z"/>')}<input type="color" data-c="fill" value="#FFF2CC"></label><button class="rb press" data-c="nofill" title="${esc(t('No fill'))}">${ic('<path d="M4 4l16 16"/><rect x="5" y="5" width="14" height="14" rx="1"/>')}</button></div>
        <div class="sgroup" data-stab="home"><button class="rb press" data-c="left" title="${esc(t('Align left'))}">${ic('<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>')}</button><button class="rb press" data-c="center" title="${esc(t('Centre'))}">${ic('<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>')}</button><button class="rb press" data-c="right" title="${esc(t('Align right'))}">${ic('<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>')}</button><button class="rb press" data-c="outdent" title="${esc(t('Decrease indent'))}" aria-label="${esc(t('Decrease indent'))}">${ic('<path d="M4 6h16M10 10h10M10 14h10M4 18h16M7 9l-3 3 3 3"/>')}</button><button class="rb press" data-c="indent" title="${esc(t('Increase indent'))}" aria-label="${esc(t('Increase indent'))}">${ic('<path d="M4 6h16M10 10h10M10 14h10M4 18h16M4 9l3 3-3 3"/>')}</button><button class="rb press" data-c="vtop" title="${esc(t('Align top'))}">${ic('<path d="M4 4h16M12 20V9M8 13l4-4 4 4"/>')}</button><button class="rb press" data-c="vmid" title="${esc(t('Align middle'))}">${ic('<path d="M4 12h16M12 2v6M9.5 5.5 12 8l2.5-2.5M12 22v-6M9.5 18.5 12 16l2.5 2.5"/>')}</button><button class="rb press" data-c="vbot" title="${esc(t('Align bottom'))}">${ic('<path d="M4 20h16M12 4v11M8 11l4 4 4-4"/>')}</button><button class="rb press" data-c="wrap" title="${esc(t('Wrap text'))}">${ic('<path d="M4 6h16M4 12h13a3 3 0 0 1 0 6h-4M15 16l-2 2 2 2M4 18h5"/>')}</button><button class="rb press" data-c="merge" title="${esc(t('Merge the selected cells into one, or unmerge them'))}">${ic('<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M6 12h4M8.5 10.5 10 12l-1.5 1.5M18 12h-4M15.5 10.5 14 12l1.5 1.5"/>')}</button></div>
        <div class="sgroup" data-stab="home"><select data-c="fmt" aria-label="${esc(t('Number format'))}"><option value="general">${t('General')}</option><option value="number">${t('Number 1,234.56')}</option><option value="currency">${t('Currency $')}</option><option value="percent">${t('Percent %')}</option><option value="date">${t('Date')}</option><option value="time">${t('Time')}</option><option value="text">${t('Text')}</option></select><button class="rb press" data-c="cur" title="${esc(t('Currency'))}"><span class="glyph">$</span></button><button class="rb press" data-c="pct" title="${esc(t('Percent'))}"><span class="glyph">%</span></button><button class="rb press" data-c="decup" title="${esc(t('More decimals'))}"><span class="glyph dec">.00+</span></button><button class="rb press" data-c="decdown" title="${esc(t('Fewer decimals'))}"><span class="glyph dec">.0−</span></button><button class="rb press" data-c="borders" aria-haspopup="menu" title="${esc(t('Borders'))}">${ic(BORDERS.all)}<span class="bmore" aria-hidden="true"></span></button></div>
        <div class="sgroup" data-stab="home"><button class="rb wide press" data-c="sum" title="${esc(t('AutoSum'))}">Σ ${t('Sum')}</button><button class="rb press" data-c="sortaz" title="${esc(t('Sort A to Z'))}">${ic('<path d="M7 4v16M4 17l3 3 3-3M14 6h3M14 12h5M14 18h7"/>')}</button><button class="rb press" data-c="sortza" title="${esc(t('Sort Z to A'))}">${ic('<path d="M7 4v16M4 17l3 3 3-3M14 6h7M14 12h5M14 18h3"/>')}</button><button class="rb press" data-c="filter" title="${esc(t('Filter'))}">${ic('<path d="M3 5h18l-7 8v6l-4 2v-8z"/>')}</button><button class="rb press" data-c="find" title="${esc(t('Find and replace'))} (Ctrl+F)">${ic('<circle cx="11" cy="11" r="6"/><path d="m16 16 5 5"/>')}</button></div>
        <div class="sgroup" data-stab="insert"><button class="rb wide press" data-c="rowins" title="${esc(t('Insert row above'))}">+ ${t('Row')}</button><button class="rb wide press" data-c="colins" title="${esc(t('Insert column left'))}">+ ${t('Column')}</button><button class="rb wide press" data-c="rowdel" title="${esc(t('Delete row'))}">− ${t('Row')}</button><button class="rb wide press" data-c="coldel" title="${esc(t('Delete column'))}">− ${t('Column')}</button></div>
        <div class="sgroup" data-stab="insert"><button class="rb wide press" data-c="table" title="${esc(t('Format as table'))}">${ic('<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 9h18M3 14.5h18M9 9v11M15 9v11"/><path d="M3 4h18v5H3z" fill="currentColor"/>')}${t('Table')}</button><button class="rb wide press" data-c="chart" title="${esc(t('Chart the selected cells'))}">${ic('<path d="M4 20V10M10 20V4M16 20v-7M3 20h18"/>')}${t('Chart')}</button><button class="rb wide press" data-c="viz" title="${esc(t('Flows, maps, timelines, gantt, heatmaps and more, from the selected cells'))}">${ic('<path d="M3 5h4c6 0 6 9 14 9M3 11h4c5 0 6-6 14-6M3 18h18"/>')}${t('More charts')}</button></div>
        <div class="sgroup" data-stab="insert"><button class="rb wide press" data-c="link">${ic('<path d="M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>')}${t('Link')}</button><button class="rb wide press" data-c="today" title="${esc(t('Today\'s date'))}">${ic('<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>')}${t('Date')}</button><button class="rb wide press" data-c="now" title="${esc(t('The time now'))}">${ic('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>')}${t('Time')}</button><button class="rb wide press" data-c="symbol" aria-haspopup="menu">${ic('<path d="M4 20h5v-2.5a7 7 0 1 1 6 0V20h5"/>')}${t('Symbol')}</button></div>
        <div class="sgroup" data-stab="data"><button class="rb wide press" data-c="data" aria-haspopup="menu" title="${esc(t('Sort, filter and the other data tools'))}">${ic('<path d="M3 5h18l-7 8v6l-4 2v-8z"/>')}${t('Data')}</button><button class="rb wide press" data-c="cf">${ic('<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 9.5h18M3 14.5h18M12 4v16"/><path d="M12 9.5h9v5h-9z" fill="currentColor"/>')}${t('Highlight cells')}</button><button class="rb wide press" data-c="freeze" title="${esc(t('Keep the rows above the cursor and the columns before it in view (in A1: the top row). Again to stop.'))}">${t('Freeze')}</button></div>
        <div class="sgroup" data-stab="data"><button class="rb wide press" data-c="live" title="${esc(t('A live value: put this cell on any page; it updates when the workbook changes (projects)'))}">${ic('<circle cx="12" cy="12" r="3"/><path d="M5 12a7 7 0 0 1 14 0M8.5 12a3.5 3.5 0 0 1 7 0" />')}${t('Live')}</button><button class="rb wide press" data-c="usedin" title="${esc(t('Where this workbook\'s values and charts are used in your documents'))}">${ic('<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.3 11l7.4-3.8M8.3 13l7.4 3.8"/>')}${t('Used in')}</button></div>
        <div class="sgroup" data-stab="make"><button class="rb wide press" data-c="mkapp" title="${esc(t('Turn the selected cells into a web app: numbers become inputs, formulas become results'))}">${ic('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M8 15h2M12 15h2"/>')}${t('Make a web app')}</button><button class="rb wide press" data-c="dashboard" title="${esc(t('A one-page dashboard from this sheet: totals, charts by month and category, the biggest rows'))}">${ic('<rect x="3" y="3" width="8" height="6" rx="1"/><rect x="13" y="3" width="8" height="10" rx="1"/><rect x="3" y="11" width="8" height="10" rx="1"/><rect x="13" y="15" width="8" height="6" rx="1"/>')}${t('Dashboard')}</button></div>
        <div class="sgroup" data-stab="file"><button class="rb wide press" data-c="filenew">${ic('<path d="M6 3h8l5 5v13H6zM14 3v5h5M12.5 12v6M9.5 15h6"/>')}${t('New')}</button><button class="rb wide press" data-c="fileopen" title="${esc(t('Open'))} (Ctrl+O)">${ic('<path d="M3 19V5h6l2 3h9v3M3 19l3-8h16l-3 8z"/>')}${t('Open')}</button></div>
        <div class="sgroup" data-stab="file"><button class="rb wide press" data-c="filesave" title="${esc(t('Save'))} (Ctrl+S)">${ic('<path d="M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-7h8v7"/>')}${t('Save')}</button><button class="rb wide press" data-c="filesaveas" aria-haspopup="menu">${ic('<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/>')}${t('Save as…')}</button></div>
        <div class="sgroup" data-stab="file"><button class="rb wide press" data-c="print" title="${esc(t('Print (Ctrl+P)'))}">${ic('<path d="M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z"/>')}${t('Print')}</button><button class="rb wide press" data-c="filepdf">${ic('<path d="M6 3h8l5 5v13H6zM14 3v5h5M9 13h6M9 17h6"/>')}${t('Save as PDF')}</button></div>
      </div>
      <div class="spacer"></div>
      <div class="sgroup"><button class="primary press" data-c="save" title="${esc(t('Save'))} (Ctrl+S)">${t('Save')}</button><button class="secondary press" data-c="saveas">${t('Save as…')}</button><button class="secondary press" data-c="close">${t('Close')}</button>${barEnd()}</div>
    </header>
    <div class="snext"></div>
    <div class="fbar"><span class="fref">A1</span><span class="fx">fx</span><textarea class="finput" rows="1" wrap="off" dir="auto" aria-label="${esc(t('Cell contents'))}" spellcheck="false"></textarea></div>
    <form class="sfind" hidden><input data-fi="what" aria-label="${esc(t('Find'))}" placeholder="${esc(t('Find'))}" spellcheck="false" dir="auto"><input data-fi="with" aria-label="${esc(t('Replace with'))}" placeholder="${esc(t('Replace with'))}" spellcheck="false" dir="auto"><button class="secondary press" type="submit">${t('Next')}</button><button class="secondary press" type="button" data-fi="one">${t('Replace')}</button><button class="secondary press" type="button" data-fi="all">${t('Replace all')}</button><span class="sfound" role="status"></span><button class="iconbtn press" type="button" data-fi="shut" aria-label="${esc(t('Close'))}">${ic('<path d="m6 6 12 12M18 6 6 18"/>')}</button></form>
    <div class="grid" tabindex="0" aria-label="${esc(t('Cells'))}"><div class="gsize"></div><div class="gcols"></div><div class="grows"></div><div class="gcells"></div><div class="gsel"></div><div class="gcharts"></div></div>
    <footer class="tabsbar"><div class="stabs"></div><button class="iconbtn press" data-c="addsheet" title="${esc(t('Add sheet'))}" aria-label="${esc(t('Add sheet'))}">+</button><span class="sstat"></span></footer>`, () => {
    el.setAttribute('aria-label', t('Spreadsheet')); el.querySelector<HTMLElement>('.sstate')!.dataset.now = '-';
    /* Arabic turns the grid round: every place in it is counted from the other side, and the same columns stay in view */
    grid.scrollLeft = scrollLeftFor(leftSeen, pageRtl()); draw(); tips(); syncSwitchers();
    return grid;
  });
  document.body.append(el);
  if (onPhone()) void import('../mobile/sheets').then(m => m.phoneSheet(el));
  /* the tab carries the file's whole name, as a letter's or a deck's does */
  addSheetTab(el, () => opts.origin?.shown ?? name, () => dirty || writing > 0, undefined, undefined, () => { finishEdit(true); return { name: `${(opts.origin?.shown ?? name).replace(/\.(xlsx|xlsm|csv|tsv)$/i, '')}.xlsx`, bytes: xlsxBytes() }; });
  el.addEventListener('pb-park', () => finishEdit(true));
  /* the ribbon's tabs (UI redesign 1.1): Home, Insert, Data and Make each show their own groups on one line; undo,
     redo, Save, Save as and Close stay on every tab */
  const showStab = (k: string) => {
    el.querySelectorAll<HTMLElement>('[data-stab-go]').forEach(b => { const on = b.dataset.stabGo === k; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    el.querySelectorAll<HTMLElement>('.stools [data-stab]').forEach(g => { g.hidden = g.dataset.stab !== k; });
  };
  showStab('home');
  const stabs = el.querySelector<HTMLElement>('.stabsrow')!;
  stabs.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-stab-go]'); if (b) showStab(b.dataset.stabGo!); });
  stabs.addEventListener('keydown', e => {
    const all = [...stabs.querySelectorAll<HTMLElement>('[data-stab-go]')], at = all.findIndex(b => b.getAttribute('aria-selected') === 'true'), rtl = getComputedStyle(stabs).direction === 'rtl';
    const to = ({ ArrowRight: at + (rtl ? -1 : 1), ArrowLeft: at + (rtl ? 1 : -1), Home: 0, End: all.length - 1 } as Record<string, number>)[e.key];
    if (to === undefined) return;
    e.preventDefault(); const b = all[(to + all.length) % all.length]; showStab(b.dataset.stabGo!); b.focus();
  });
  syncSwitchers();
  const grid = el.querySelector<HTMLElement>('.grid')!, cellsEl = el.querySelector<HTMLElement>('.gcells')!, colsEl = el.querySelector<HTMLElement>('.gcols')!, rowsEl = el.querySelector<HTMLElement>('.grows')!, linesEl = el.querySelector<HTMLElement>('.gsize')!, selEl = el.querySelector<HTMLElement>('.gsel')!;
  const finput = el.querySelector<HTMLTextAreaElement>('.finput')!, fref = el.querySelector<HTMLElement>('.fref')!;

  const range = () => ({ r1: Math.min(sel.r, sel.r2), r2: Math.max(sel.r, sel.r2), c1: Math.min(sel.c, sel.c2), c2: Math.max(sel.c, sel.c2) });
  /** The selection, a very large one (Ctrl+A) only as far as the sheet is filled. */
  const workRange = () => { const g = range(); if ((g.r2 - g.r1 + 1) * (g.c2 - g.c1 + 1) <= 200_000) return g; const u = used(sheet()), e = calc.spillEnd(sheet().name); return { ...g, r2: Math.max(g.r1, Math.min(g.r2, Math.max(u.rows, e.rows) - 1)), c2: Math.max(g.c1, Math.min(g.c2, Math.max(u.cols, e.cols) - 1)) }; };
  /** Every cell of the selection; in a filtered list only the rows shown, as in Excel (Delete once cleared the rows
   *  the filter hid, without a word). */
  const forRange = (fn: (r: number, c: number) => void) => { const g = workRange(), skip = new Set(sheet().filter?.cols?.some(x => x.vals.length || x.cond || x.keep) ? sheet().hiddenRows : []); for (let r = g.r1; r <= g.r2; r++) if (!skip.has(r)) for (let c = g.c1; c <= g.c2; c++) fn(r, c); };
  /* the look picked up with the brush, for the next cells selected */
  let painter: Style | null = null;
  const setStyle = (patch: Partial<Style> | null) => { commit(); forRange((r, c) => { const k = key(r, c), s = { ...(sheet().styles.get(k) ?? {}), ...patch }; for (const p of Object.keys(s) as (keyof Style)[]) if (s[p] === undefined || s[p] === false) delete s[p]; if (patch === null || !Object.keys(s).length) sheet().styles.delete(k); else sheet().styles.set(k, s); }); if (patch === null || 'size' in patch || 'wrap' in patch) { const g = workRange(); fitRows(g.r1, g.r2); } draw(); };
  /* a pasted cell that was text keeps the Text format, so its = never makes it a formula */
  const keepText = (r: number, c: number) => { sheet().styles.set(key(r, c), { ...sheet().styles.get(key(r, c)), fmt: 'text' }); };
  const setCell = (r: number, c: number, v: string) => {
    if (v === '') { sheet().cells.delete(key(r, c)); return; }
    sheet().cells.set(key(r, c), v);
    // a typed date shows as a date (it is stored as a day number, so date sums work)
    const st = sheet().styles.get(key(r, c));
    if (/^\s*\d{4}-\d{2}-\d{2}([ T]\d{1,2}:\d{2}(:\d{2})?)?\s*$/.test(v) && (!st?.fmt || st.fmt === 'general')) sheet().styles.set(key(r, c), { ...st, fmt: 'date' });
    // money typed in euros, pounds or yen shows in that currency (dollars, percentages and times show as typed by
    // themselves)
    const money = /^\s*\(?\s*-?\s*([€£¥])/.exec(v) ?? /([€£¥])\s*$/.exec(v);
    if (money && typeof literal(v) === 'number' && (!st?.fmt || st.fmt === 'general')) sheet().styles.set(key(r, c), { ...st, fmt: 'currency', cur: money[1] === '€' ? 'EUR' : money[1] === '£' ? 'GBP' : 'JPY' });
  };

  let sizedFor = '', leftSeen = 0;
  function tips() { void import('../onboard/next').then(m => m.mountWorkbookNext(el.querySelector<HTMLElement>('.snext')!, wbId, name, c => act(c))); }
  // Worked-out values are kept until something they are worked out from changes (cells, sheets and their names, cells
  // formatted as text or dates, merged cells, tables, named cells, hidden and filtered rows): scrolling and selecting redraw without
  // working every visible formula out again. Every change to any sheet's cells is counted as it happens.
  let changes = 0, workedFor = '';
  const watched = new WeakMap<Map<string, string>, number>(), looked = new WeakMap<Sheet['styles'], number>(); let mapIds = 0;
  const watch = (m: Map<string, string>) => {
    if (watched.has(m)) return watched.get(m)!; watched.set(m, ++mapIds);
    const set = m.set.bind(m), del = m.delete.bind(m), clr = m.clear.bind(m);
    m.set = (k, v) => { changes++; return set(k, v); }; m.delete = k => { changes++; return del(k); }; m.clear = () => { changes++; clr(); };
    return mapIds;
  };
  /* (of a cell's look, only its kind of number counts in a formula) */
  const watchLooks = (m: Sheet['styles']) => {
    if (looked.has(m)) return looked.get(m)!; looked.set(m, ++mapIds);
    const set = m.set.bind(m), del = m.delete.bind(m), clr = m.clear.bind(m);
    m.set = (k, v) => { if (m.get(k)?.fmt !== v.fmt) changes++; return set(k, v); }; m.delete = k => { if (m.get(k)?.fmt) changes++; return del(k); }; m.clear = () => { changes++; clr(); };
    return mapIds;
  };
  function freshValues() {
    // (a sheet put back by Undo is a new set of cells: its own number changes the signature too)
    const ids = book.flatMap(s => [watch(s.cells), watchLooks(s.styles)]);
    /* (hiding or filtering rows changes what SUBTOTAL adds up) */
    const sig = `${changes}|${ids.join(',')}|${book.map(s => s.name).join('\u0000')}|${book.map(s => s.hiddenRows?.join(',') ?? '').join(';')}|${JSON.stringify(book.map(s => [s.merges, s.names, s.tables, s.filter?.ref]))}`;
    if (sig !== workedFor) { workedFor = sig; calc.reset(); }
  }
  /** A merged range's rows and columns (0-based). */
  const mergeBox = (m: string) => { const x = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(m); if (!x) return null; const cn = (q: string) => [...q].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1; return { r1: Number(x[2]) - 1, c1: cn(x[1]), r2: Number(x[4]) - 1, c2: cn(x[3]) }; };
  function draw() {
    if (guard) keepProtected();
    freshValues();
    hidSync();
    markSaved();
    colXs = []; /* widths may have changed; recounted once ROWS/COLS are known */
    { const sh = sheet(), sig = `${cur}:${sh.cells.size}:${sh.styles.size}`;
      if (sig !== sizedFor) { sizedFor = sig; const u0 = used(sh), e = calc.spillEnd(sh.name), sk = sparkEnd(sh), u = { rows: Math.max(u0.rows, e.rows, sk.rows), cols: Math.max(u0.cols, e.cols, sk.cols) }; ROWS = Math.min(1_048_576, Math.max(1000, u.rows + 200)); COLS = Math.min(16_384, Math.max(52, u.cols + 10)); } }
    edges(); tallSync();
    const s = sheet(), W = colX(COLS), H = rowY(ROWS);
    linesEl.style.cssText = `width:${W + HEAD_W}px;height:${H + ROW_H}px`;
    // (in Arabic the grid is mirrored: places are measured from the right, and the scroll counts from there too)
    const top = grid.scrollTop, left = leftSeen = scrollFromStart(grid.scrollLeft), vh = grid.clientHeight, vw = grid.clientWidth, rtl = pageRtl();
    const r0 = Math.max(0, rowAt(top) - 2), r1 = Math.min(ROWS - 1, rowAt(top + vh) + 2);
    const { c0, c1 } = visibleColumns(left, vw, colX, COLS);
    const g = range();
    colsEl.style.cssText = `top:${top}px`;
    colsEl.innerHTML = Array.from({ length: c1 - c0 + 1 }, (_, k) => { const c = c0 + k; if (hidCols.has(c)) return ''; return `<div class="ch${c >= g.c1 && c <= g.c2 ? ' on' : ''}${hidCols.has(c - 1) ? ' afterhid' : ''}" style="inset-inline-start:${HEAD_W + colX(c)}px;width:${width(c)}px" data-col="${c}">${colName(c)}<i data-resize="${c}"></i></div>`; }).join('');
    rowsEl.style.cssText = `inset-inline-start:${left}px`;
    rowsEl.innerHTML = Array.from({ length: r1 - r0 + 1 }, (_, k) => { const r = r0 + k; if (hidSet.has(r)) return ''; return `<div class="rh${r >= g.r1 && r <= g.r2 ? ' on' : ''}${hidSet.has(r - 1) ? ' afterhid' : ''}" style="top:${ROW_H + rowY(r)}px;height:${height(r)}px;line-height:${height(r)}px" data-row="${r}">${r + 1}<i data-rowsize="${r}"></i></div>`; }).join('');
    const looks = cfFor(s);
    // tables: the heading row, rows in bands, the total row (where the cell has no fill of its own)
    const tbs = (s.tables ?? []).map(tb => ({ tb, b: tBox(tb.ref)! })).filter(x => x.b);
    const tableFill = (r: number, c: number): string => {
      const x = tbs.find(q => r >= q.b.r1 && r <= q.b.r2 && c >= q.b.c1 && c <= q.b.c2); if (!x) return '';
      if (!x.tb.noHeader && r === x.b.r1) return 'background:#E4E9F0;font-weight:700;box-shadow:inset 0 -1px 0 #8E95A1;';
      if (x.tb.totals && r === x.b.r2) return 'font-weight:700;box-shadow:inset 0 1px 0 #8E95A1;';
      return x.tb.stripes !== false && (r - x.b.r1 - (x.tb.noHeader ? 0 : 1)) % 2 === 0 ? 'background:#F3F5F8;' : '';
    };
    let html = '', late = '';
    /* text longer than its cell runs on over the empty cells beside it, up to the next filled one, as in Excel; the
       lines it covers are not drawn. from, to: the columns it may take (a frozen part ends at its edge once scrolled) */
    const gaps = new Map<number, Set<number>>(), boxes = (s.merges ?? []).map(mergeBox).filter((q): q is NonNullable<typeof q> => !!q);
    const empty = (r: number, c: number) => !s.cells.get(key(r, c)) && !calc.spilled(s.name, r, c) && !sparkAt?.has(addr(r, c)) && !boxes.some(b => r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2);
    const runOver = (r: number, c: number, need: number, align: string, from: number, to: number): { a: number; b: number } | null => {
      const go = (d: 1 | -1, want: number) => { let j = c, got = 0; while (got < want && j + d >= from && j + d <= to && empty(r, j + d)) { j += d; got += width(j); } return j; };
      const back = rtl ? 1 : -1, on = (rtl ? -1 : 1) as 1 | -1;
      const x = align === 'right' ? c : go(on, align === 'center' ? need / 2 : need), y = align === 'left' ? c : go(back, align === 'center' ? need / 2 : need);
      const a = Math.min(x, y), b = Math.max(x, y); if (a === b) return null;
      for (let j = a; j < b; j++) (gaps.get(j) ?? gaps.set(j, new Set()).get(j)!).add(r);
      return { a, b };
    };
    /* a cell (and the box typed into) is placed by the page's side, not inset-inline-start: its own dir="auto" makes a
       number or a Latin word left-to-right, which would put it at the mirrored column in Arabic */
    const sparkAt = s.sparks?.length ? new Map(s.sparks.map(x => [x.ref, x])) : undefined;
    // merged cells: drawn as their top-left cell, as wide and tall as the range; the cells under it are not drawn
    const covered = new Set<string>(), spans = new Map<string, { w: number; h: number }>();
    for (const m of s.merges ?? []) {
      const b = mergeBox(m); if (!b || b.r2 < r0 || b.r1 > r1 || b.c2 < c0 || b.c1 > c1) continue;
      for (let r = Math.max(b.r1, r0); r <= Math.min(b.r2, r1); r++) for (let c = Math.max(b.c1, c0); c <= Math.min(b.c2, c1); c++) if (r !== b.r1 || c !== b.c1) covered.add(key(r, c));
      spans.set(key(b.r1, b.c1), { w: colX(b.c2 + 1) - colX(b.c1), h: rowY(b.r2 + 1) - rowY(b.r1) });
    }
    // a merge whose top-left cell is scrolled out of view is still drawn from it
    const extra: [number, number][] = [];
    for (const m of s.merges ?? []) { const b = mergeBox(m); if (b && (b.r1 < r0 || b.c1 < c0) && b.r2 >= r0 && b.c2 >= c0 && b.r1 <= r1 && b.c1 <= c1) extra.push([b.r1, b.c1]); }
    /* one cell's drawing at a place (the frozen rows and columns draw theirs over the scrolled ones, empty or not) */
    const cellHtml = (r: number, c: number, x: number, y: number, span: { w: number; h: number } | undefined, cls = '', always = false, from = 0, to = COLS - 1): string => {
      const k = key(r, c), raw = s.cells.get(k), st = s.styles.get(k);
      const cfl = looks?.get(k);
      const tf = tbs.length ? tableFill(r, c) : '';
      const sp = !raw && calc.spilled(s.name, r, c), spk = sparkAt?.get(addr(r, c));
      if (!always && !raw && !sp && !st && !span && !cfl && !tf && !spk) return '';
      const v = raw || sp ? calc.value(s.name, r, c) : null, fmt = raw || sp ? calc.fmtAt(s.name, r, c, st?.fmt) : st?.fmt, own = xlShow(v, st, true); let txt = own ?? show(v, fmt, st?.cur);
      /* (a digit is a little over 7 pixels wide) */
      if (typeof v === 'number' && own === undefined && general(fmt)) txt = fitNumber(v, txt, Math.floor(((span ? span.w : width(c)) - 8) / (7.3 * Math.max(1, (st?.size ?? 11) / (s.base?.size ?? 11)))));
      const align = st?.align ?? defaultAlign(v, v instanceof Err, rtl), tall = span ? span.h : height(r);
      const lines = placeCss(st?.va, tall, linesCss(txt, !!st?.wrap, span ? span.w : width(c), tall, tall > ROW_H ? Math.max(1, (st?.size ?? 11) / (s.base?.size ?? 11)) : 1)), pad = indentCss(st, align);
      let body = filled(txt), runs = '';
      if (typeof v === 'string' && !span && !st?.wrap && !/[\n\r]/.test(txt) && !txt.includes(FILL)) {
        const need = textPx(txt, cfl?.b ? { ...st, b: true } : st, s.base?.size, tall) + 10 + (st?.ind ?? 0) * INDENT - width(c), over = need > 0 ? runOver(r, c, need, align, from, to) : null;
        if (over) { const a = colX(c) - colX(over.a), b = colX(over.b + 1) - colX(c + 1); runs = RUN;
          /* (in a frozen part each cell draws its own lines: covered where the text runs, unless a cell there is coloured) */
          let plain = always && !cfl?.fill && !st?.fill && !tf; for (let j = over.a; plain && j <= over.b; j++) plain = j === c || !(s.styles.get(key(r, j))?.fill || looks?.get(key(r, j))?.fill || (tbs.length && tableFill(r, j)));
          body = `${RAN} style="${plain ? 'background:#fff;bottom:1px;' : ''}${rtl ? `right:${-a}px;left:${-b}px` : `left:${-a}px;right:${-b}px`};${pad}">${body}</span>`; }
      }
      return `<div class="cell${v instanceof Err ? ' err' : ''}${span ? ' merged' : ''}${cls}${runs}" dir="auto" style="${rtl ? 'right' : 'left'}:${x}px;top:${y}px;width:${span ? span.w : width(c)}px;${tall !== ROW_H ? `height:${tall}px;` : ''}${lines}${pad}text-align:${align};${!st?.fill && !cfl?.fill ? tf : ''}${st?.b || cfl?.b ? 'font-weight:700;' : ''}${st?.i || cfl?.i ? 'font-style:italic;' : ''}${fontCss(st, s.base?.size, tall)}${cfl?.color ? `color:${cfl.color};` : st?.color ? `color:${st.color};` : ''}${cfl?.fill ? `background:${cfl.fill};` : st?.fill ? `background:${st.fill};` : ''}${cfl?.bar ? barCss(cfl.bar, cfl.barAt ?? 0, cfl.barColor ?? '', rtl) : ''}${st?.bd ? edgesCss(span ? st.bd : oneLine(st.bd, hidCols.has(c + 1) ? undefined : s.styles.get(key(r, c + 1))?.bd?.l, hidSet.has(r + 1) ? undefined : s.styles.get(key(r + 1, c))?.bd?.t), rtl) : ''}">${spk ? sparkSvg(refCells(book, calc, spk.src, s.name).map(chartNum), spk.type, span ? span.w : width(c), span ? span.h : ROW_H, spk.color) : ''}${body}</div>`;
    };
    for (const [r, c] of [...extra, ...Array.from({ length: (r1 - r0 + 1) * (c1 - c0 + 1) }, (_, i) => [r0 + Math.floor(i / (c1 - c0 + 1)), c0 + (i % (c1 - c0 + 1))] as [number, number])]) {
      const k = key(r, c), span = spans.get(k);
      if (covered.has(k) || ((hidSet.has(r) || hidCols.has(c)) && !span)) continue;
      const one = cellHtml(r, c, HEAD_W + colX(c), ROW_H + rowY(r), span);
      /* (one that runs on over its neighbours is drawn after them) */
      if (one.includes(RAN)) late += one; else html += one;
    }
    // the filter's buttons, on its first row (a filtered column's button shows it)
    const fb = s.filter && refBox(s.filter.ref);
    if (fb && !hidSet.has(fb.r1) && fb.r1 >= r0 && fb.r1 <= r1 && fb.r1 >= panes(s).rows) for (let c = Math.max(fb.c1, c0); c <= Math.min(fb.c2, c1); c++) {
      if (hidCols.has(c)) continue;
      const on = !!s.filter!.cols?.some(x => x.c === c - fb.c1 && (x.vals.length || x.cond || x.keep));
      html += `<button class="fbtn${on ? ' on' : ''}" data-fcol="${c}" aria-haspopup="menu" aria-label="${esc(t('Filter {column}', { column: colName(c) }))}" style="${rtl ? 'right' : 'left'}:${HEAD_W + colX(c + 1) - 19}px;top:${ROW_H + rowY(fb.r1) + 3}px">${on ? '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 5h18l-7 8v6l-4 2v-8z"/></svg>' : '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m6 9 6 6 6-6"/></svg>'}</button>`;
    }
    /* text that starts out of view and runs into it */
    const last = used(s).cols, starts = (r: number, lo: number, hi: number) => {
      const out: number[] = [];
      for (let c = lo - 1; c >= Math.max(0, lo - 60); c--) if (s.cells.get(key(r, c))) { out.push(c); break; }
      for (let c = hi + 1; c < Math.min(last, hi + 40); c++) if (s.cells.get(key(r, c))) { out.push(c); break; }
      return out;
    };
    for (let r = r0; r <= r1; r++) if (!hidSet.has(r)) for (const c of starts(r, c0, c1)) { if (hidCols.has(c)) continue; const one = cellHtml(r, c, HEAD_W + colX(c), ROW_H + rowY(r), undefined); if (one.includes(RAN)) late += one; }
    cellsEl.innerHTML = html + late;
    /* the lines between the cells in view, under everything else (a cell with a colour covers its own, as in Excel) */
    const gw = colX(c1 + 1) - colX(c0), gh = rowY(r1 + 1) - rowY(r0); let lines = '';
    /* each line on whole pixels of the screen: at 125 % a column's edge falls on half a pixel, and its line came out twice
       as thick as the rows' (`from` is where the lines' picture starts in the grid) */
    const dpr = window.devicePixelRatio || 1, thin = Math.max(1, Math.floor(dpr)) / dpr, onPixel = (edge: number, from: number) => +(Math.round((from + edge) * dpr) / dpr - from - thin / 2).toFixed(4);
    const gx = HEAD_W + colX(c0), gy = ROW_H + rowY(r0);
    for (let c = c0; c <= c1; c++) if (width(c) > 0) {
      const x = onPixel(colX(c + 1) - colX(c0), gx), X = rtl ? gw - x : x; let y = 0;
      for (const r of [...(gaps.get(c) ?? [])].filter(q => q >= r0 && q <= r1).sort((a, b) => a - b)) { const top = rowY(r) - rowY(r0); if (top > y) lines += `M${X} ${y}V${top}`; y = top + height(r); }
      if (y < gh) lines += `M${X} ${y}V${gh}`;
    }
    for (let r = r0; r <= r1; r++) if (!hidSet.has(r)) lines += `M0 ${onPixel(rowY(r + 1) - rowY(r0), gy)}H${gw}`;
    linesEl.innerHTML = `<svg class="glines" aria-hidden="true" width="${gw}" height="${gh}" style="inset-inline-start:${gx}px;top:${gy}px"><path stroke-width="${+thin.toFixed(4)}" d="${lines}"/></svg>`;
    if (arrows) cellsEl.insertAdjacentHTML('beforeend', arrowSvg(W, H, rtl));
    // frozen rows and columns stay where they are while the rest scrolls (drawn over it, at the scroll's place)
    const pn = panes(s);
    if (pn.rows || pn.cols) {
      /* merged cells in the frozen part: drawn whole from their first cell; the cells under one are not drawn */
      const paneCell = (r: number, c: number, x: number, y: number, cls: string) => {
        if (hidCols.has(c)) return '';
        const m = boxes.find(q => r >= q.r1 && r <= q.r2 && c >= q.c1 && c <= q.c2);
        if (m && (r !== m.r1 || c !== m.c1)) return '';
        return cellHtml(r, c, x, y, m ? { w: colX(m.c2 + 1) - colX(m.c1), h: rowY(m.r2 + 1) - rowY(m.r1) } : undefined, ` ${cls}`, true, left && c >= pn.cols ? pn.cols : 0, left && c < pn.cols ? pn.cols - 1 : COLS - 1);
      };
      /* (text that runs on is drawn after the cells it runs over; the corner's stays over the rest by its class) */
      let fr = '', frLate = '';
      const put = (one: string) => { if (one.includes(RAN)) frLate += one; else fr += one; };
      /* the edge lines go on the last frozen row and column that show */
      let lastR = pn.rows - 1; while (lastR > 0 && hidSet.has(lastR)) lastR--;
      let lastC = pn.cols - 1; while (lastC > 0 && hidCols.has(lastC)) lastC--;
      for (let r = 0; r < pn.rows; r++) { if (hidSet.has(r)) continue; const lo = Math.max(c0, pn.cols), cell = (c: number) => paneCell(r, c, HEAD_W + colX(c), top + ROW_H + rowY(r), `frozen${r === lastR ? ' fedge' : ''}`); for (let c = lo; c <= c1; c++) put(cell(c)); for (const c of starts(r, lo, c1)) if (c >= pn.cols) { const one = cell(c); if (one.includes(RAN)) frLate += one; } }
      for (let c = 0; c < pn.cols; c++) for (let r = Math.max(r0, pn.rows); r <= r1; r++) { if (hidSet.has(r)) continue; put(paneCell(r, c, left + HEAD_W + colX(c), ROW_H + rowY(r), `frozen${c === lastC ? ' fcol' : ''}`)); }
      for (let r = 0; r < pn.rows; r++) for (let c = 0; c < pn.cols; c++) { if (hidSet.has(r)) continue; put(paneCell(r, c, left + HEAD_W + colX(c), top + ROW_H + rowY(r), `frozen corner${r === lastR ? ' fedge' : ''}${c === lastC ? ' fcol' : ''}`)); }
      fr += frLate;
      // a filter's buttons on a frozen row stay with it
      const fb2 = s.filter && refBox(s.filter.ref);
      if (fb2 && fb2.r1 < pn.rows && !hidSet.has(fb2.r1)) for (let c = Math.max(fb2.c1, c0); c <= Math.min(fb2.c2, c1); c++) {
        if (hidCols.has(c)) continue;
        const on = !!s.filter!.cols?.some(x => x.c === c - fb2.c1 && (x.vals.length || x.cond || x.keep)), x0 = c < pn.cols ? left : 0;
        fr += `<button class="fbtn frozenb${on ? ' on' : ''}" data-fcol="${c}" aria-haspopup="menu" aria-label="${esc(t('Filter {column}', { column: colName(c) }))}" style="${rtl ? 'right' : 'left'}:${x0 + HEAD_W + colX(c + 1) - 19}px;top:${top + ROW_H + rowY(fb2.r1) + 3}px">${on ? '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 5h18l-7 8v6l-4 2v-8z"/></svg>' : '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m6 9 6 6 6-6"/></svg>'}</button>`;
      }
      cellsEl.insertAdjacentHTML('beforeend', fr);
    }
    // a single cell inside a merge selects the whole merged cell, as Excel shows it
    const inMerge = g.r1 === g.r2 && g.c1 === g.c2 ? (s.merges ?? []).map(mergeBox).find(b => b && g.r1 >= b.r1 && g.r1 <= b.r2 && g.c1 >= b.c1 && g.c1 <= b.c2) : null;
    const sb = inMerge ?? g;
    // a selection inside the frozen rows or columns shows where they are drawn
    const pz = panes(s), dy = sb.r2 < pz.rows ? top : 0, dx = sb.c2 < pz.cols ? left : 0;
    Object.assign(selEl.style, { insetInlineStart: `${HEAD_W + colX(sb.c1) + dx}px`, top: `${ROW_H + rowY(sb.r1) + dy}px`, width: `${colX(sb.c2 + 1) - colX(sb.c1)}px`, height: `${rowY(sb.r2 + 1) - rowY(sb.r1)}px`, zIndex: dy || dx ? '4' : '' });
    // the selected cell's list of choices (a drop-down button) and its note, from its data validation
    el.querySelector('.vdrop')?.remove(); el.querySelector('.vprompt')?.remove();
    const vr = g.r1 === g.r2 && g.c1 === g.c2 ? validAt(s.valid, sel.r, sel.c) : undefined;
    if (vr?.type === 'list' && !vr.noDropdown) cellsEl.insertAdjacentHTML('beforeend', `<button class="vdrop" aria-haspopup="menu" aria-label="${esc(t('Choices'))}" style="${rtl ? 'right' : 'left'}:${HEAD_W + colX(sel.c + 1) + 1}px;top:${ROW_H + rowY(sel.r)}px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m6 9 6 6 6-6"/></svg></button>`);
    if (vr?.prompt) cellsEl.insertAdjacentHTML('beforeend', `<div class="vprompt" dir="auto" style="${rtl ? 'right' : 'left'}:${HEAD_W + colX(sel.c)}px;top:${ROW_H + rowY(sel.r + 1) + 4}px">${vr.promptTitle ? `<b>${esc(vr.promptTitle)}</b>` : ''}${esc(vr.prompt)}</div>`);
    fref.textContent = g.r1 === g.r2 && g.c1 === g.c2 ? addr(sel.r, sel.c) : `${addr(g.r1, g.c1)}:${addr(g.r2, g.c2)}`;
    // a cell showing part of a spilled answer: its formula is shown greyed, and the block it fills is outlined
    el.querySelector('.spillbox')?.remove();
    const spill = g.r1 === g.r2 && g.c1 === g.c2 ? calc.spillAt(s.name, sel.r, sel.c) : undefined;
    const ghost = !!spill && !s.cells.get(key(sel.r, sel.c));
    finput.readOnly = ghost; finput.classList.toggle('ghost', ghost);
    if (document.activeElement !== finput) finput.value = ghost ? rawHere(spill!.r, spill!.c) : rawHere(sel.r, sel.c);
    finput.dir = entryDir(finput.value);
    if (spill && (spill.rows > 1 || spill.cols > 1)) cellsEl.insertAdjacentHTML('beforeend', `<div class="spillbox${spill.blocked ? ' blocked' : ''}" aria-hidden="true" style="${rtl ? 'right' : 'left'}:${HEAD_W + colX(spill.c)}px;top:${ROW_H + rowY(spill.r)}px;width:${colX(spill.c + spill.cols) - colX(spill.c)}px;height:${rowY(spill.r + spill.rows) - rowY(spill.r)}px"></div>`);
    const st0 = s.styles.get(key(sel.r, sel.c));
    (el.querySelector('[data-c="fmt"]') as HTMLSelectElement).value = st0?.fmt ?? 'general';
    el.querySelector('[data-c="b"]')!.setAttribute('aria-pressed', String(!!st0?.b));
    el.querySelector('[data-c="i"]')!.setAttribute('aria-pressed', String(!!st0?.i));
    const press = (c: string, on: boolean) => el.querySelector(`[data-c="${c}"]`)!.setAttribute('aria-pressed', String(on));
    press('u', !!st0?.u); press('s', !!st0?.s); press('wrap', !!st0?.wrap); press('merge', !!inMerge); press('filter', !!s.filter);
    press('left', st0?.align === 'left'); press('center', st0?.align === 'center'); press('right', st0?.align === 'right');
    press('vtop', st0?.va === 'top'); press('vmid', st0?.va === 'center'); press('paint', !!painter);
    const pick = (c: string, list: (string | number)[], at: string | number) => { const x = el.querySelector<HTMLSelectElement>(`[data-c="${c}"]`)!, all = list.includes(at) ? list : [at, ...list], sig = all.join('|'); if (x.dataset.has !== sig) { x.dataset.has = sig; x.innerHTML = all.map(o => `<option>${esc(String(o))}</option>`).join(''); } x.value = String(at); };
    pick('font', FONTS, st0?.font ?? s.base?.font ?? 'Calibri'); pick('size', SIZES, st0?.size ?? s.base?.size ?? 11);
    drawCharts();
    el.querySelector('[data-c="freeze"]')!.setAttribute('aria-pressed', String(!!(panes(s).rows || panes(s).cols)));
    el.querySelector('.stabs')!.innerHTML = book.map((b, i) => `<button class="stab${b.hidden ? ' hid' : ''}" data-sheet="${i}" aria-current="${i === cur}"${b.hidden ? ` title="${esc(t('Hidden in Excel; it stays hidden when saved'))}"` : ''}>${esc(b.name)}</button>`).join('');
    // status: sum / average / count of the selection, like Excel's status bar
    const nums: number[] = [], noRow = new Set(s.hiddenRows), noCol = new Set(s.hiddenCols); let count = 0;
    if ((g.r2 - g.r1 + 1) * (g.c2 - g.c1 + 1) > 1 && (g.r2 - g.r1 + 1) * (g.c2 - g.c1 + 1) < 50000) forRange((r, c) => { if (noRow.has(r) || noCol.has(c) || (!s.cells.get(key(r, c)) && !calc.spilled(s.name, r, c))) return; count++; const v = calc.value(s.name, r, c); if (typeof v === 'number') nums.push(v); });
    el.querySelector('.sstat')!.textContent = count > 1 ? (nums.length ? t('Count {count} · Sum {sum} · Average {average}', { count, sum: show(nums.reduce((a, b) => a + b, 0)), average: show(nums.reduce((a, b) => a + b, 0) / nums.length) }) : t('Count {count}', { count })) : '';
  }
  // one redraw a frame however many scroll events arrive in it
  let queued = 0;
  const framed = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; draw(); }); };
  grid.addEventListener('scroll', framed, { passive: true });
  /* (and one a frame while the window is being resized) */
  addEventListener('resize', framed); addEventListener('pdfbrick:grid', framed);

  // ---- selecting and editing
  /* how much larger than its own size the grid is shown (a phone's cells are enlarged, mobile.css .phs) */
  const shownAt = () => (grid.offsetWidth ? grid.getBoundingClientRect().width / grid.offsetWidth : 1) || 1;
  const cellAt = (e: MouseEvent) => {
    const rc = grid.getBoundingClientRect(), pn = panes(sheet());
    const k = shownAt();
    let y = (e.clientY - rc.top) / k + grid.scrollTop - ROW_H;
    let x = pointerFromStart(rc.left + (e.clientX - rc.left) / k, { left: rc.left, clientLeft: grid.clientLeft, clientWidth: grid.clientWidth, scrollLeft: grid.scrollLeft }, pageRtl()) - HEAD_W;
    // a frozen row or column is where it shows, whatever the scroll
    if (pn.rows && y - grid.scrollTop < rowY(pn.rows)) y -= grid.scrollTop;
    const sx = scrollFromStart(grid.scrollLeft);
    if (pn.cols && x - sx < colX(pn.cols)) x -= sx;
    return { r: Math.max(0, Math.min(ROWS - 1, rowAt(y))), c: columnAt(x, colX, COLS) };
  };
  grid.addEventListener('pointerdown', e => {
    const t = e.target as HTMLElement;
    if (pointing(e)) return;
    if (t.closest('.vdrop')) { e.preventDefault(); if (editing) finishEdit(true); listChoices(t.closest<HTMLElement>('.vdrop')!); return; }
    const fbt = t.closest<HTMLElement>('.fbtn');
    if (fbt) { e.preventDefault(); if (editing) finishEdit(true); openFilter(Number(fbt.dataset.fcol), fbt); return; }
    if (t.dataset.resize && e.button === 0) { /* drag a column edge */
      if (forbids(sheet(), 'formatColumns')) { e.preventDefault(); toast(PROTECTED(), 'bad'); return; }
      e.preventDefault(); const c = Number(t.dataset.resize), x0 = e.clientX, w0 = width(c), rtl = pageRtl();
      // the first move makes an undo step, so Undo puts this width back on its own
      let moved = false;
      const mv = (m: PointerEvent) => { if (!moved) { commit(); moved = true; } sheet().colW.set(c, Math.max(24, w0 + widthDrag((m.clientX - x0) / shownAt(), rtl))); draw(); };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); dirty = true; edits++; copies.touch(); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); return;
    }
    if (t.dataset.rowsize && e.button === 0) { /* drag a row edge */
      if (forbids(sheet(), 'formatRows')) { e.preventDefault(); toast(PROTECTED(), 'bad'); return; }
      e.preventDefault(); const r = Number(t.dataset.rowsize), y0 = e.clientY, h0 = height(r);
      let moved = false;
      const mv = (m: PointerEvent) => { if (!moved) { commit(); moved = true; } setHeight(r, h0 + (m.clientY - y0) / shownAt()); draw(); };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (!moved) return; dirty = true; edits++; copies.touch(); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); return;
    }
    if (editing) finishEdit(true);
    /* the right button keeps the selection it is pressed in (its menu is for all of it), or selects what is under it */
    if (e.button === 2) {
      const g = range(), at = cellAt(e), isRow = t.dataset.row ?? t.dataset.rowsize, isCol = t.dataset.col ?? t.dataset.resize;
      if (isCol !== undefined) { const c = Number(isCol); if (g.r1 !== 0 || g.r2 !== ROWS - 1 || c < g.c1 || c > g.c2) sel = { r: 0, c, r2: ROWS - 1, c2: c }; }
      else if (isRow !== undefined) { const r = Number(isRow); if (g.c1 !== 0 || g.c2 !== COLS - 1 || r < g.r1 || r > g.r2) sel = { r, c: 0, r2: r, c2: COLS - 1 }; }
      else if (at.r < g.r1 || at.r > g.r2 || at.c < g.c1 || at.c > g.c2) sel = { r: at.r, c: at.c, r2: at.r, c2: at.c };
      draw(); grid.focus({ preventScroll: true }); return;
    }
    if (t.dataset.col) { const c = Number(t.dataset.col); sel = { r: 0, c, r2: ROWS - 1, c2: c }; draw(); return; }
    if (t.dataset.row) { const r = Number(t.dataset.row); sel = { r, c: 0, r2: r, c2: COLS - 1 }; draw(); return; }
    const p = cellAt(e);
    if (e.shiftKey) { sel.r2 = p.r; sel.c2 = p.c; } else sel = { r: p.r, c: p.c, r2: p.r, c2: p.c };
    draw(); grid.focus({ preventScroll: true });
    const mv = (m: PointerEvent) => { const q = cellAt(m); if (q.r !== sel.r2 || q.c !== sel.c2) { sel.r2 = q.r; sel.c2 = q.c; draw(); } };
    const up = () => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
      if (!painter) return;
      const look = painter; painter = null; commit();
      forRange((r, c) => { if (Object.keys(look).length) sheet().styles.set(key(r, c), { ...look }); else sheet().styles.delete(key(r, c)); });
      const g = workRange(); fitRows(g.r1, g.r2, true); draw();
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
  /** A column as wide as its longest text (a double-click on its edge, as in Excel). */
  const fitCol = (c: number) => {
    const s = sheet(), pen = document.createElement('canvas').getContext('2d'); let w = 0;
    for (const k of s.cells.keys()) {
      const [r, cc] = unkey(k), st = s.styles.get(k); if (cc !== c || st?.wrap) continue;
      const big = (st?.size ?? 11) / (s.base?.size ?? 11);
      if (pen) pen.font = `${st?.b ? 700 : 400} ${13 * big}px Calibri, "Noto Sans", sans-serif`;
      for (const l of shownText(r, c).split('\n')) w = Math.max(w, (pen ? pen.measureText(l).width : l.length * 7 * big) + (st?.ind ?? 0) * INDENT);
    }
    if (w) s.colW.set(c, Math.min(600, Math.max(32, Math.ceil(w) + 14)));
  };
  /* the right-click menu: what can be done with the selected cells, rows or columns (app/contextmenu.ts shows it) */
  grid.addEventListener('pb-menu', e => {
    const out = (e as CustomEvent<Item[]>).detail, g = range(), rows = g.c1 === 0 && g.c2 === COLS - 1, cols = g.r1 === 0 && g.r2 === ROWS - 1, all = rows && cols, s = sheet();
    const add = (label: string, c: string, rule = false) => out.push({ label, rule, run: () => { void act(c); } });
    if (!cols || all) add(t('Insert row above'), 'rowins', true);
    if (!rows || all) add(t('Insert column left'), 'colins', cols && !all);
    if (!cols) add(t('Delete row'), 'rowdel');
    if (!rows) add(t('Delete column'), 'coldel');
    out.push({ label: t('Clear contents'), keys: 'Delete', run: () => { commit(); forRange((r, c) => setCell(r, c, '')); draw(); } });
    add(t('Clear the formatting'), 'plain');
    { const l = g.r1 === g.r2 && g.c1 === g.c2 ? linkOf(g.r1, g.c1) : null; if (l && goodLink(l.url)) out.push({ label: t('Open link'), rule: true, run: () => openLink(l.url) }); }
    if (rows && !all) {
      const change = (fn: () => void) => { if (forbids(sheet(), 'formatRows')) { toast(PROTECTED(), 'bad'); return; } commit(); fn(); dirty = true; draw(); };
      out.push({ label: t('Fit the row height'), rule: true, run: () => change(() => fitRows(g.r1, g.r2)) });
      out.push({ label: t('Hide rows'), run: () => change(() => { const sh = sheet(); sh.hiddenRows = [...new Set([...(sh.hiddenRows ?? []), ...Array.from({ length: g.r2 - g.r1 + 1 }, (_, i) => g.r1 + i)])].sort((a, b) => a - b); }) });
      if (s.hiddenRows?.some(r => r >= g.r1 - 1 && r <= g.r2 + 1)) out.push({ label: t('Show hidden rows'), run: () => change(() => { const sh = sheet(); sh.hiddenRows = sh.hiddenRows!.filter(r => r < g.r1 - 1 || r > g.r2 + 1); if (!sh.hiddenRows.length) delete sh.hiddenRows; }) });
    }
    if (cols && !all) {
      const change = (fn: (sh: Sheet) => void) => { if (forbids(sheet(), 'formatColumns')) { toast(PROTECTED(), 'bad'); return; } commit(); fn(sheet()); dirty = true; draw(); };
      out.push({ label: t('Hide columns'), rule: true, run: () => change(sh => { sh.hiddenCols = [...new Set([...(sh.hiddenCols ?? []), ...Array.from({ length: g.c2 - g.c1 + 1 }, (_, i) => g.c1 + i)])].sort((a, b) => a - b); }) });
      if (s.hiddenCols?.some(c => c >= g.c1 - 1 && c <= g.c2 + 1)) out.push({ label: t('Show hidden columns'), run: () => change(sh => {
        /* the hidden ones among the picked columns, and those right beside them, however many stand together */
        const hid = new Set(sh.hiddenCols); let a = g.c1, b = g.c2; while (hid.has(a - 1)) a--; while (hid.has(b + 1)) b++;
        sh.hiddenCols = sh.hiddenCols!.filter(c => c < a || c > b); if (!sh.hiddenCols.length) delete sh.hiddenCols;
      }) });
    }
    if (cols && !all) out.push({ label: t('Fit the column width'), run: () => { if (forbids(sheet(), 'formatColumns')) { toast(PROTECTED(), 'bad'); return; } commit(); for (let c = g.c1; c <= g.c2; c++) fitCol(c); draw(); } });
    add(t('Sort A to Z'), 'sortaz', true); add(t('Sort Z to A'), 'sortza');
    add(s.filter ? t('Remove the filter') : t('Filter'), 'filter');
    add(t('Borders'), 'borders', true); add(t('Highlight cells'), 'cf'); add(t('Allowed values'), 'valid');
    if (!rows && !cols) { add(t('Merge or unmerge'), 'merge'); add(t('Chart'), 'chart'); }
  });
  grid.addEventListener('dblclick', e => {
    const { resize: col, rowsize: row } = (e.target as HTMLElement).dataset; if (col === undefined && row === undefined) return;
    if (forbids(sheet(), col !== undefined ? 'formatColumns' : 'formatRows')) { toast(PROTECTED(), 'bad'); return; }
    commit(); if (col !== undefined) fitCol(Number(col)); else fitRows(Number(row), Number(row)); draw();
  });
  grid.addEventListener('dblclick', e => { if ((e.target as HTMLElement).closest('.ch,.rh')) return; startEdit(); });
  /* pointing at cells while a formula is typed, as in Excel: after = ( + , and the like a click, a drag or an arrow key
     puts that cell or range in the formula, and the next one takes its place until something is typed */
  let pointed: { i: HTMLTextAreaElement; from: number; to: number; r: number; c: number; r2: number; c2: number } | null = null, typing = false;
  const formulaInput = () => { const i = editing ?? (bar && document.activeElement === finput ? finput : null); return i && i.value.startsWith('=') ? i : null; };
  const canPoint = (i: HTMLTextAreaElement) => { if (pointed?.i === i) return true; const at = i.selectionStart ?? 0, before = i.value.slice(0, at); return at > 0 && (before.match(/"/g)?.length ?? 0) % 2 === 0 && /[=+\-*/^&<>,;:({]\s*$/.test(before); };
  /** The cell or range (whole columns or rows by their letters or numbers) put where the caret is. */
  function pointAt(i: HTMLTextAreaElement, r: number, c: number, r2 = r, c2 = c, whole?: 'row' | 'col') {
    const from = pointed?.i === i ? pointed.from : i.selectionStart ?? i.value.length, to = pointed?.i === i ? pointed.to : i.selectionEnd ?? from;
    const [a, b, d, e] = [Math.min(r, r2), Math.max(r, r2), Math.min(c, c2), Math.max(c, c2)];
    const ref = whole === 'col' ? `${colName(d)}:${colName(e)}` : whole === 'row' ? `${a + 1}:${b + 1}` : a === b && d === e ? addr(a, d) : `${addr(a, d)}:${addr(b, e)}`;
    /* the formula bar's formula can be on another sheet than the one shown */
    const home = i === finput && bar ? bar.sheet : sheet().name, full = home === sheet().name ? ref : `${/^[A-Za-z_]\w*$/.test(sheet().name) && !/^[A-Za-z]{1,3}\d+$/.test(sheet().name) ? sheet().name : `'${sheet().name.replace(/'/g, "''")}'`}!${ref}`;
    i.value = i.value.slice(0, from) + full + i.value.slice(to); i.setSelectionRange(from + full.length, from + full.length);
    pointed = { i, from, to: from + full.length, r, c, r2, c2 };
    typing = true; try { i.dispatchEvent(new Event('input')); } finally { typing = false; }
  }
  /** A press on the grid while a formula waits for a cell; true when it was used for that. */
  function pointing(e: PointerEvent): boolean {
    const i = formulaInput(), t = e.target as HTMLElement; if (!i || e.button !== 0 || t === i || t.closest('.chart') || t.dataset.resize || t.dataset.rowsize || !canPoint(i)) return false;
    e.preventDefault();
    const whole = t.dataset.col ? 'col' : t.dataset.row ? 'row' : undefined;
    const inM = (p: { r: number; c: number }) => { const m = (sheet().merges ?? []).map(mergeBox).find(b => b && p.r >= b.r1 && p.r <= b.r2 && p.c >= b.c1 && p.c <= b.c2); return m ? { r: m.r1, c: m.c1 } : p; };
    const at = whole === 'col' ? { r: 0, c: Number(t.dataset.col) } : whole === 'row' ? { r: Number(t.dataset.row), c: 0 } : inM(cellAt(e));
    const from = e.shiftKey && pointed?.i === i ? pointed : at;
    pointAt(i, from.r, from.c, at.r, at.c, whole);
    let last = `${at.r},${at.c}`;
    const mv = (m: PointerEvent) => { const q = cellAt(m), k = `${q.r},${q.c}`; if (k === last) return; last = k; pointAt(i, from.r, from.c, whole === 'col' ? from.r : q.r, whole === 'row' ? from.c : q.c, whole); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); i.focus({ preventScroll: true }); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
    return true;
  }
  function startEdit(initial?: string, took?: HTMLTextAreaElement) {
    if (locked(sheet(), sel.r, sel.c)) { toast(PROTECTED(), 'bad'); if (took) { took.remove(); catcher = newCatcher(); catcher.focus({ preventScroll: true }); } return; }
    const inp = took ?? document.createElement('textarea');
    if (took) took.style.cssText = '';
    inp.className = 'cedit'; inp.rows = 1; inp.wrap = 'off'; inp.spellcheck = false; inp.removeAttribute('aria-label');
    Object.assign(inp.style, { [pageRtl() ? 'right' : 'left']: `${HEAD_W + colX(sel.c)}px`, top: `${ROW_H + rowY(sel.r)}px`, width: `${Math.max(width(sel.c), 120)}px` });
    if (!took) inp.value = initial ?? rawHere(sel.r, sel.c);
    else { catcher = newCatcher(); }
    // a formula reads left to right; other text follows its own letters
    inp.dir = entryDir(inp.value);
    if (!took) { grid.append(inp); inp.focus({ preventScroll: true }); }
    if (initial !== undefined) inp.setSelectionRange(inp.value.length, inp.value.length);
    editing = inp;
    pointed = null;
    inp.addEventListener('input', () => { if (!typing) pointed = null; finput.value = inp.value; inp.dir = finput.dir = entryDir(inp.value); grow(inp); });
    grow(inp);
    aid.attach(inp);
    inp.addEventListener('keydown', ev => {
      ev.stopPropagation();
      if (aid.key(ev)) return;
      /* (a cell opened with F2 or a double-click keeps the arrows for its text, as in Excel) */
      const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[ev.key];
      if (step && !ev.ctrlKey && !ev.metaKey && !ev.altKey && (took || initial !== undefined) && inp.value.startsWith('=') && canPoint(inp)) {
        ev.preventDefault();
        const p = pointed ?? { r: sel.r, c: sel.c, r2: sel.r, c2: sel.c }, r = Math.max(0, Math.min(ROWS - 1, shownRow(p.r2 + step[0], step[0] || 1))), c = shownCol(Math.max(0, Math.min(COLS - 1, p.c2 + step[1])), step[1] || 1);
        if (ev.shiftKey) pointAt(inp, p.r, p.c, r, c); else pointAt(inp, r, c);
        return;
      }
      if (step) pointed = null;
      if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && !ev.altKey && ev.key.toLowerCase() === 's') { ev.preventDefault(); void save(); return; }
      if (ev.key === 'Enter' && ev.altKey) { ev.preventDefault(); lineBreak(inp); }
      else if (ev.key === 'Enter') { ev.preventDefault(); finishEdit(true); enterMove(ev.shiftKey); }
      else if (ev.key === 'Tab') { ev.preventDefault(); finishEdit(true); tabMove(ev.shiftKey); }
      else if (ev.key === 'Escape') { finishEdit(false); }
    });
  }
  // Text that comes without a key press for each letter (an IME for Chinese, Japanese or Bengali, an on-screen
  // keyboard, dictation) needs a text field to land in: while a cell is only selected, the keyboard is in this unseen
  // field, and the moment text starts arriving it becomes the cell's editor where it stands (WEBSPACES-5)
  function newCatcher() {
    const c = document.createElement('textarea');
    c.className = 'gcatch'; c.rows = 1; c.wrap = 'off'; c.spellcheck = false; c.setAttribute('autocomplete', 'off');
    c.setAttribute('aria-label', grid.getAttribute('aria-label') ?? '');
    /* (picking a cell on a phone does not bring the keyboard up: the contents box below it does) */
    if (onPhone()) c.inputMode = 'none';
    Object.assign(c.style, { position: 'absolute', left: '0', top: '0', width: '1px', height: '1px', opacity: '0', padding: '0', border: '0', pointerEvents: 'none' });
    const take = () => { if (!editing && catcher === c) startEdit('', c); };
    c.addEventListener('compositionstart', take);
    c.addEventListener('beforeinput', take);
    grid.append(c);
    return c;
  }
  let catcher = newCatcher();
  // The cell editor, the formula bar and the field behind the grid are text areas, not one-line inputs: an input
  // drops the line breaks of a value set into it, so a two-line cell opened and left as it was came back as one line.
  // Alt+Enter starts a new line in the cell, as in Excel; the cell editor grows to show every line.
  function lineBreak(i: HTMLTextAreaElement) {
    const a = i.selectionStart ?? i.value.length, b = i.selectionEnd ?? a;
    i.value = `${i.value.slice(0, a)}\n${i.value.slice(b)}`; i.setSelectionRange(a + 1, a + 1);
    i.dispatchEvent(new Event('input'));
  }
  function grow(i: HTMLTextAreaElement) { i.style.height = `${Math.max(i === editing ? height(sel.r) : 24, 24 * (i.value.split('\n').length))}px`; if (i === editing && i.scrollWidth > i.clientWidth) i.style.width = `${Math.min(640, i.scrollWidth + 16)}px`; }
  grid.addEventListener('focus', () => { if (!editing) { Object.assign(catcher.style, { [pageRtl() ? 'right' : 'left']: `${HEAD_W + colX(sel.c)}px`, top: `${ROW_H + rowY(sel.r)}px` }); catcher.focus({ preventScroll: true }); } });
  /** A value typed into a cell, with what Excel does around a table: a heading typed over renames its column in the
   *  formulas that name it; a row typed under the table, or a column typed beside it, joins it (a row brings the
   *  formulas of the column above it down). */
  function typedIn(r: number, c: number, v: string) {
    const s = sheet();
    const tb = (s.tables ?? []).find(x => { const b = tBox(x.ref); return !!b && !x.noHeader && r === b.r1 && c >= b.c1 && c <= b.c2; });
    const oldName = tb ? tCols(tb, (rr, cc) => s.cells.get(key(rr, cc)) ?? '')[c - tBox(tb.ref)!.c1] : '';
    setCell(r, c, v);
    if (v.includes('\n') || s.styles.get(key(r, c))?.wrap) fitRows(r, r, true);
    if (tb && oldName) {
      const now = tCols(tb, (rr, cc) => s.cells.get(key(rr, cc)) ?? '')[c - tBox(tb.ref)!.c1];
      if (now && now !== oldName) { const all = book.flatMap(b => (b.tables ?? []).map(t2 => ({ sheet: b.name, t: t2 }))), me = all.find(w => w.t === tb)!; for (const o of book) for (const [k, f] of o.cells) if (isLive(o, k, f) && f.includes('[')) { const [rr, cc] = unkey(k); const g = renameColumn(f, me, oldName, now, all, { sheet: o.name, r: rr, c: cc }); if (g !== f) o.cells.set(k, g); } }
    }
    if (v === '') return;
    for (const t2 of s.tables ?? []) {
      const b = tBox(t2.ref); if (!b) continue;
      if (!t2.totals && r === b.r2 + 1 && c >= b.c1 && c <= b.c2) {
        t2.ref = boxRef({ ...b, r2: b.r2 + 1 });
        // a column whose rows above all hold the same formula (moved down a row each time) gets it in the new row
        for (let cc = b.c1; cc <= b.c2; cc++) {
          if (cc === c || s.cells.get(key(r, cc))) continue;
          const up = s.cells.get(key(b.r2, cc)); if (!up?.startsWith('=')) continue;
          const first = b.r1 + (t2.noHeader ? 0 : 1);
          let same = true; for (let rr = first; rr < b.r2 && same; rr++) same = shiftFormula(s.cells.get(key(rr, cc)) ?? '', b.r2 - rr, 0) === up;
          if (same) s.cells.set(key(r, cc), shiftFormula(up, 1, 0));
        }
      } else if (c === b.c2 + 1 && r >= b.r1 && r <= b.r2) t2.ref = boxRef({ ...b, c2: b.c2 + 1 });
    }
  }
  // ---- help while a formula is typed: the functions that fit what is typed (Tab takes one), the arguments of the
  // function the caret is in, and a coloured box round each range the formula reads
  const aid = (() => {
    const box = document.createElement('div'); box.className = 'fhelp'; box.setAttribute('role', 'listbox'); box.hidden = true;
    el.append(box);
    let input: HTMLTextAreaElement | null = null, list: string[] = [], at = 0;
    const COLORS = ['#1F5FD6', '#B54708', '#1E8E5A', '#6B47D6', '#A6321F', '#0E7490'];
    const refs = () => {
      cellsEl.querySelectorAll('.refbox').forEach(x => x.remove());
      const f = input?.value ?? ''; if (!f.startsWith('=')) return;
      const rtl = pageRtl();
      readsOf(f).filter(a => sameSheet(a, sheet().name)).slice(0, 30).forEach((a, i) => cellsEl.insertAdjacentHTML('beforeend', `<div class="refbox" aria-hidden="true" style="${rtl ? 'right' : 'left'}:${HEAD_W + colX(a.c1)}px;top:${ROW_H + rowY(a.r1)}px;width:${colX(Math.min(a.c2, COLS - 1) + 1) - colX(a.c1)}px;height:${rowY(Math.min(a.r2, ROWS - 1) + 1) - rowY(a.r1)}px;border-color:${COLORS[i % COLORS.length]}"></div>`));
    };
    const place = () => { if (!input) return; const r = input.getBoundingClientRect(); Object.assign(box.style, { position: 'fixed', left: `${Math.max(4, Math.min(r.left, innerWidth - 340))}px`, top: `${r.bottom + 2}px` }); };
    const update = () => {
      if (!input) return;
      const f = input.value, ctx = formulaContext(f, input.selectionStart ?? f.length);
      refs();
      list = ctx.word.length >= 1 ? fnMatches(ctx.word) : [];
      if (list.length === 1 && list[0] === fnEnglish(ctx.word) && f[(input.selectionStart ?? f.length)] === '(') list = [];
      at = Math.min(at, Math.max(0, list.length - 1));
      if (list.length) {
        box.innerHTML = list.map((n, i) => `<div role="option" data-fn="${n}" aria-selected="${i === at}"><b>${fnHere(n)}</b><span>(${esc(FN_ARGS[n])})</span></div>`).join('') + `<p>${esc(t('Tab adds it'))}</p>`;
      } else if (ctx.fn && FN_ARGS[fnEnglish(ctx.fn)] !== undefined) {
        const parts = FN_ARGS[fnEnglish(ctx.fn)].split(', '), rep2 = parts.findIndex(p => p === '…');
        const cur = rep2 >= 0 && ctx.arg >= rep2 ? rep2 - 1 : Math.min(ctx.arg, parts.length - 1);
        box.innerHTML = `<div class="fsig"><b>${ctx.fn}</b>(${parts.map((p, i) => (i === cur ? `<u>${esc(p)}</u>` : esc(p))).join(', ')})</div>`;
      } else if (ctx.fn && whyNot(ctx.fn)) box.innerHTML = `<p>${esc(whyNot(ctx.fn)!)}</p>`;
      else { box.hidden = true; return; }
      box.hidden = false; place();
    };
    const take = (fn: string) => {
      if (!input) return;
      const name = fnHere(fn);
      const f = input.value, caret = input.selectionStart ?? f.length, word = formulaContext(f, caret).word;
      /* the whole word is replaced (the caret may sit inside it), and a bracket already after it is not doubled */
      const tail = /^[\p{L}\p{M}\p{N}_.]*/u.exec(f.slice(caret))![0], after = f.slice(caret + tail.length), open = after.startsWith('(');
      const start = caret - word.length, next = `${f.slice(0, start)}${name}${open ? '' : '('}${after}`;
      input.value = next; const pos = start + name.length + 1; input.setSelectionRange(pos, pos);
      input.dispatchEvent(new Event('input'));
      update();
    };
    box.addEventListener('pointerdown', e => { const n = (e.target as HTMLElement).closest<HTMLElement>('[data-fn]')?.dataset.fn; if (n) { e.preventDefault(); take(n); } });
    return {
      attach(i: HTMLTextAreaElement) {
        if (input === i) return;
        input = i; at = 0;
        for (const ev of ['input', 'click', 'keyup'] as const) i.addEventListener(ev, e => { if (ev === 'keyup' && ['ArrowDown', 'ArrowUp', 'Tab', 'Enter', 'Escape'].includes((e as KeyboardEvent).key)) return; if (input === i) update(); });
        i.addEventListener('blur', () => setTimeout(() => { if (input === i && document.activeElement !== i) this.hide(); }));
        update();
      },
      /** A key while the list shows: up and down choose, Tab takes, Escape closes. True when used. */
      key(e: KeyboardEvent): boolean {
        if (box.hidden || !list.length) return false;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length; update(); return true; }
        if (e.key === 'Tab') { e.preventDefault(); take(list[at]); return true; }
        if (e.key === 'Escape') { e.preventDefault(); list = []; box.hidden = true; return true; }
        return false;
      },
      hide() { box.hidden = true; list = []; input = null; cellsEl.querySelectorAll('.refbox').forEach(x => x.remove()); },
    };
  })();
  /** Whether typing v over a cell would cover part of a spilled answer: said and refused (Excel would show #SPILL!). */
  function spillGuard(r: number, c: number, v: string): boolean {
    if (v === '' || sheet().cells.get(key(r, c)) || !calc.spilled(sheet().name, r, c)) return false;
    const sp = calc.spillAt(sheet().name, r, c);
    toast(t('This cell shows part of {cell}’s answer. Change {cell} instead.', { cell: sp ? addr(sp.r, sp.c) : '' }), 'bad');
    return true;
  }
  /** A value typed for a rule: a formula (formula: also without its =) with the English function names; words stay. */
  function ruleIn(x: unknown, formula = false, words = false): string {
    const v = String(x ?? '').trim();
    return words || !v || !(formula || v.startsWith('=')) ? v : typedHere(`=${v.replace(/^=/, '')}`);
  }
  /** What a cell holds, as the formula bar shows it: a formula with the chosen language's function names. */
  function rawHere(r: number, c: number): string {
    const raw = sheet().cells.get(key(r, c)) ?? '', fmt = sheet().styles.get(key(r, c))?.fmt;
    /* (a cell showing 150% holds 1.5: it is shown and changed as 150%, as in Excel) */
    if (fmt === 'percent' && raw && !/[=%]/.test(raw)) { const n = literal(raw); if (typeof n === 'number') return `${Number((n * 100).toPrecision(15))}%`; }
    return fmt === 'text' ? raw : formulaOut(raw);
  }
  /** The text in the formula bar goes into the cell it was begun for, wherever the selection is by now. */
  function finishBar() {
    const b = bar; bar = null; if (!b) return;
    aid.hide();
    const at = book[b.at]?.name === b.sheet ? b.at : book.findIndex(s => s.name === b.sheet); if (at < 0) return;
    const was = { cur, sel }; cur = at; sel = { r: b.r, c: b.c, r2: b.r, c2: b.c };
    enter(finput.value);
    if (was.cur !== cur || was.sel.r !== sel.r || was.sel.c !== sel.c || was.sel.r2 !== sel.r2 || was.sel.c2 !== sel.c2) { ({ cur, sel } = was); draw(); }
  }
  function finishEdit(save: boolean) {
    if (!editing) { if (save) finishBar(); return; }
    aid.hide();
    const v = editing.value; editing.remove(); editing = null;
    if (save) { enter(v); return; }
    grid.focus({ preventScroll: true }); draw();
  }
  /** A formula typed or pasted: its open brackets closed; one that still cannot be read is kept as text, and that is
   *  said (written as a formula, it would make the saved file a damaged one to Excel). */
  function taken(v: string): string {
    if (!v.startsWith('=') || v === '=') return v;
    const f = takenFormula(v);
    if (f === undefined) toast(t('This formula could not be read, so it is kept as text: {formula}', { formula: v.length > 60 ? `${v.slice(0, 60)}…` : v }), 'bad');
    return f ?? `'${v}`;
  }
  /** A value typed or pasted into a cell, as that cell reads it: in a CSV's sheet the way the file writes its own (14,50
   *  where the comma is its decimal mark), and 5 where the format is a percentage is 5%, 0.5 is 50%, as in Excel. */
  function typedAt(raw: string, r: number, c: number): string {
    const s = sheet(); let v = typedHere(raw);
    if (s.csv === 'comma' && !raw.startsWith('=')) v = /^\s*-?[1-9]\d{0,2}(\.\d{3})+\s*$/.test(raw) ? raw.trim().replace(/\./g, '') : typedHere(raw, 'de');
    if (s.styles.get(key(r, c))?.fmt === 'percent' && /^\s*-?[\d,]+(\.\d+)?\s*$/.test(v)) { const n = literal(v.trim()); if (typeof n === 'number' && Math.abs(n) >= 1) v = `${n}%`; }
    return v;
  }
  /* (0009 is a code, and so are 16 digits or more: text from the moment it is typed, as it is saved, so a total is the
     same before and after the file is opened again; a cell given a number format of its own keeps that) */
  const typedCode = (r: number, c: number, v: string) => { const own = sheet().styles.get(key(r, c))?.fmt; if (isCode(v.trim()) && (!own || own === 'general')) keepText(r, c); };
  /** A value typed for the selected cell, in the cell or in the formula bar. False when it was not taken. */
  function enter(v: string): boolean {
    /* a value opened and left as it was stays exactly as the workbook holds it (a text area gives a line break
     * held as \r\n back as \n, so that counts as left as it was too) */
    const shown = rawHere(sel.r, sel.c);
    v = v === shown || v === shown.replace(/\r\n?/g, '\n') ? sheet().cells.get(key(sel.r, sel.c)) ?? '' : sheet().styles.get(key(sel.r, sel.c))?.fmt === 'text' ? typedCommas(v) : taken(typedAt(v, sel.r, sel.c));
    if (locked(sheet(), sel.r, sel.c) && v !== (sheet().cells.get(key(sel.r, sel.c)) ?? '')) { toast(PROTECTED(), 'bad'); grid.focus({ preventScroll: true }); draw(); return false; }
    if (spillGuard(sel.r, sel.c, v)) { grid.focus({ preventScroll: true }); draw(); return false; }
    // a value the cell's data validation does not allow: refused, asked about, or only said, as the rule says
    const r = sel.r, c = sel.c, rule = validAt(sheet().valid, r, c);
    if (rule && rule.check !== false && v !== (sheet().cells.get(key(r, c)) ?? '') && !validOk(rule, v, r, c)) {
      const msg = rule.error || t('This value is not allowed here.');
      if (!rule.style || rule.style === 'stop') { toast(msg, 'bad'); grid.focus({ preventScroll: true }); draw(); return false; }
      if (rule.style === 'warning') { void ask(`${msg} ${t('Keep it anyway?')}`, t('Keep')).then(ok => { if (ok) { commit(); typedIn(r, c, v); dirty = true; draw(); } }); grid.focus({ preventScroll: true }); draw(); return false; }
      toast(msg);
    }
    if (v !== (sheet().cells.get(key(sel.r, sel.c)) ?? '')) { commit(); typedIn(sel.r, sel.c, v); typedCode(sel.r, sel.c, v); }
    grid.focus({ preventScroll: true }); draw();
    return true;
  }
  /** A row filled with Tab: where it began, and the selection Tab left (any other way of going to a cell makes a new one,
   *  so a click elsewhere and back ends the row). */
  let tabRow: { from: number; at: typeof sel } | null = null;
  function tabMove(back: boolean) {
    const from = tabRow?.at === sel ? Math.min(tabRow.from, sel.c) : sel.c;
    move(0, back ? -1 : 1); tabRow = { from: Math.min(from, sel.c), at: sel };
  }
  /** Enter at the end of a row filled with Tab goes to the start of the next one, as in Excel. */
  function enterMove(up: boolean) {
    const t0 = tabRow; tabRow = null;
    if (!up && t0?.at === sel) move(1, t0.from - sel.c); else move(up ? -1 : 1, 0);
  }
  function move(dr: number, dc: number, extend = false) {
    hidSync();
    /* a hidden row or column is stepped over */
    if (extend) { sel.r2 = shownRow(Math.max(0, Math.min(ROWS - 1, sel.r2 + dr)), dr || 1); sel.c2 = shownCol(Math.max(0, Math.min(COLS - 1, sel.c2 + dc)), dc || 1); }
    else { const r = shownRow(Math.max(0, Math.min(ROWS - 1, sel.r + dr)), dr || 1), c = shownCol(Math.max(0, Math.min(COLS - 1, sel.c + dc)), dc || 1); sel = { r, c, r2: r, c2: c }; }
    // keep the active cell in view
    const y = ROW_H + rowY(sel.r2), x = HEAD_W + colX(sel.c2);
    const pn = panes(sheet()), fh = rowY(pn.rows), fw = colX(pn.cols);
    if (sel.r2 < pn.rows) { /* a frozen row is always in view */ } else if (y < grid.scrollTop + ROW_H + fh) grid.scrollTop = y - ROW_H - fh; else if (y + height(sel.r2) > grid.scrollTop + grid.clientHeight) grid.scrollTop = y + height(sel.r2) - grid.clientHeight;
    const sx = scrollFromStart(grid.scrollLeft), rtl = pageRtl();
    if (sel.c2 < pn.cols) { /* a frozen column is always in view */ } else if (x < sx + HEAD_W + fw) grid.scrollLeft = scrollLeftFor(x - HEAD_W - fw, rtl); else if (x + width(sel.c2) > sx + grid.clientWidth) grid.scrollLeft = scrollLeftFor(x + width(sel.c2) - grid.clientWidth, rtl);
    draw();
  }
  grid.addEventListener('keydown', e => {
    /* Ctrl+S saves into the file the workbook came from (an .xlsx as Excel, a CSV as CSV), not a PDF of the page
       behind; a workbook with no file to save back into (new, or an .xlsm, never written over) opens Save as */
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') { e.preventDefault(); e.stopPropagation(); void save(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'h')) { e.preventDefault(); e.stopPropagation(); openFind(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p') { e.preventDefault(); e.stopPropagation(); void act('print'); return; }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') { e.preventDefault(); e.stopPropagation(); act('saveas'); return; }
    if (editing) return;
    const mod = e.ctrlKey || e.metaKey, k = e.key;
    const arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (arrows[k]) { e.preventDefault(); move(...arrows[k], e.shiftKey); return; }
    if (mod && (k === 'Home' || k === 'End')) {
      e.preventDefault();
      const u = used(sheet()), r = k === 'Home' ? 0 : Math.max(0, u.rows - 1), c = k === 'Home' ? 0 : Math.max(0, u.cols - 1);
      // and brought into view: Ctrl+End selected the last cell off screen (PB-R1-010)
      sel = e.shiftKey ? { ...sel, r2: r, c2: c } : { r, c, r2: r, c2: c }; move(0, 0, e.shiftKey); return;
    }
    if (k === 'Enter') { e.preventDefault(); enterMove(e.shiftKey); return; }
    if (k === 'Tab' && !e.ctrlKey) { e.preventDefault(); tabMove(e.shiftKey); return; }
    if (k === 'F2') { e.preventDefault(); startEdit(); return; }
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); commit(); forRange((r, c) => setCell(r, c, '')); draw(); return; }
    if (mod && k.toLowerCase() === 'z') { e.preventDefault(); act(e.shiftKey ? 'redo' : 'undo'); return; }
    if (mod && k.toLowerCase() === 'y') { e.preventDefault(); act('redo'); return; }
    if (mod && k.toLowerCase() === 'b') { e.preventDefault(); act('b'); return; }
    if (mod && k.toLowerCase() === 'i') { e.preventDefault(); act('i'); return; }
    if (mod && k.toLowerCase() === 'u') { e.preventDefault(); act('u'); return; }
    if (k === 'Escape' && painter) { e.preventDefault(); painter = null; draw(); return; }
    if (mod && k.toLowerCase() === 'a') { e.preventDefault(); sel = { r: 0, c: 0, r2: ROWS - 1, c2: COLS - 1 }; draw(); return; }
    if (!mod && !e.altKey && k.length === 1) { e.preventDefault(); startEdit(k); }
  });
  // copy and paste as tab-separated text (works with Excel, Sheets, Word tables)
  /** A spilled cell copied with its formula: nothing of its own (the formula spills again where pasted); undefined
   *  when its formula is not copied too (its value is pasted). */
  const spilledCopy = (r: number, c: number, g: { r1: number; c1: number; r2: number; c2: number }) => { const sp = calc.spillAt(sheet().name, r, c); return sp && sp.r >= g.r1 && sp.r <= g.r2 && sp.c >= g.c1 && sp.c <= g.c2 ? '' : undefined; };
  /* in a filtered list only the rows shown are copied, as in Excel (all of them when they are cut: the block is moved) */
  let cutting = false;
  const shownRows = (g: { r1: number; r2: number }) => { const skip = new Set(!cutting && sheet().filter?.cols?.some(x => x.vals.length || x.cond || x.keep) ? sheet().hiddenRows : []), out: number[] = []; for (let r = g.r1; r <= g.r2; r++) if (!skip.has(r)) out.push(r); return out.length ? out : [g.r1]; };
  const itsSheet = (a: { id?: string; name: string }, b: { id?: string; name: string }) => (a.id ? a.id === b.id : a.name === b.name);
  /** The cells on the clipboard as they are now: rows and columns put in or taken out of this workbook since move them and
   *  what their formulas read, and a sheet renamed since has its new name. A cut whose place was written in again, or
   *  taken apart, is a copy. */
  const clipNow = (k: NonNullable<typeof sheetClip>): NonNullable<typeof sheetClip> => {
    if (k.win !== me) return k;
    const src = book.find(o => itsSheet({ id: k.id, name: k.sheets.find(s => s.id === k.id)?.name ?? '' }, o)); if (!src) return { ...k, cut: undefined };
    let from = k.from, cols = k.raw[0].map((_v, j) => k.c + j), raw = k.raw;
    const each = (fn: (v: string) => string) => { raw = raw.map((row, i) => row.map((v, j) => (v.startsWith('=') && !k.asText?.[i]?.[j] ? fn(v) : v))); };
    const named = new Map(k.sheets.flatMap(s => { const o = book.find(x => itsSheet(s, x)); return o && o.name !== s.name ? [[s.name.toLowerCase(), o.name] as [string, string]] : []; }));
    if (named.size) each(v => renameRefs(v, n => named.get(n.toLowerCase())));
    for (const s of k.sheets) {
      const o = book.find(x => itsSheet(s, x)); if (!o) continue;
      for (const m of lineMoves(o.moves).slice(s.lines)) {
        each(v => shiftRefs(v, { target: o.name, home: src.name, row: m.row, at: m.at, d: m.d, sheets: book.map(x => x.name) }));
        const to = (n: number) => (m.d > 0 ? (n >= m.at ? n + 1 : n) : n === m.at ? -1 : n > m.at ? n - 1 : n);
        if (o === src) { if (m.row) from = from.map(to); else cols = cols.map(to); }
      }
    }
    if (from.includes(-1) || cols.some((c, j) => c < 0 || c !== cols[0] + j)) return { ...k, cut: undefined };
    const r1 = from[0], c1 = cols[0], r2 = r1 + raw.length - 1, c2 = c1 + cols.length - 1;
    const still = k.cut && from[from.length - 1] === r2 && raw.every((row, i) => row.every((_v, j) => !src.cells.has(key(r1 + i, c1 + j))));
    return { ...k, raw, from, r: r1, c: c1, cut: still ? { ...k.cut!, sheet: src.name, r1, c1, r2, c2 } : undefined };
  };
  grid.addEventListener('copy', e => { if (editing) return; e.preventDefault(); const g = workRange(), from = shownRows(g); const rows: string[][] = []; for (const r of from) { const row: string[] = []; for (let c = g.c1; c <= g.c2; c++) { const v = calc.value(sheet().name, r, c), fmt = sheet().styles.get(key(r, c))?.fmt;
        // the value, not its look ($1.00 or 12.5% would come back as text), dates as dates; text that Excel would run
        // as a formula (=, +, -, @ at the start) gets a leading ' so opening the CSV never runs anything
        const f = calc.fmtAt(sheet().name, r, c, fmt); let t = plainText(v, f);
        if (typeof v === 'string') t = csvSafe(t);
        row.push(t); } rows.push(row); }
    const text = toDelimited(rows, '\t');
    /* a document or an e-mail takes this table, with the values as they show (€22.77, 5%) */
    const mark = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    e.clipboardData?.setData(CLIP_TYPE, mark);
    e.clipboardData?.setData('text/html', `<table data-cells="${mark}">${from.map(r => `<tr>${Array.from({ length: g.c2 - g.c1 + 1 }, (_, i) => `<td>${esc(shownText(r, g.c1 + i)).replace(/\r?\n/g, '<br>')}</td>`).join('')}</tr>`).join('')}</table>`);
    e.clipboardData?.setData('text/plain', text);
    // inside PDFBrick the cells themselves are kept too, so a pasted formula stays a formula and its references move
    const raw: string[][] = []; for (const [i, r] of from.entries()) { const row: string[] = []; for (let c = g.c1; c <= g.c2; c++) row.push(sheet().cells.get(key(r, c)) ?? (calc.spilled(sheet().name, r, c) ? spilledCopy(r, c, g) ?? rows[i][c - g.c1] : '')); raw.push(row); }
    const asText = raw.map((row, i) => row.map((v, j) => v.startsWith('=') && !isLive(sheet(), key(from[i], g.c1 + j), v)));
    const looks = raw.map((row, i) => row.map((_v, j) => sheet().styles.get(key(from[i], g.c1 + j))));
    sheetClip = { text, raw, r: g.r1, c: g.c1, from, asText, looks, mark, win: me, id: sheet().id, sheets: book.map(s => ({ id: s.id, name: s.name, lines: lineMoves(s.moves).length })) }; });
  grid.addEventListener('cut', e => {
    if (editing) return; cutting = true; try { grid.dispatchEvent(new ClipboardEvent('copy', { clipboardData: e.clipboardData })); } finally { cutting = false; } e.preventDefault();
    const g = workRange(); if (sheetClip) sheetClip.cut = { sheet: sheet().name, ...g };
    /* (the whole block is moved, the rows a filter hides too: they were copied with it) */
    commit(); if (sheetClip?.cut) sheetClip.cut.before = undo.at(-1);
    for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) { setCell(r, c, ''); sheet().styles.delete(key(r, c)); } draw();
  });
  /* a copied cell's format comes with it, as in Excel: a code kept as text stays text, a price stays a price */
  const look = (k: NonNullable<typeof sheetClip>, i: number, j: number) => { const st = k.looks[i]?.[j], at = key(sel.r + i, sel.c + j); if (st) sheet().styles.set(at, { ...st }); else sheet().styles.delete(at); };
  grid.addEventListener('paste', e => {
    if (editing) return; e.preventDefault();
    const text = e.clipboardData?.getData('text/plain') ?? ''; if (!text) return;
    /* the cells copied here, when these are they: the same words copied anywhere else are only words */
    const ours = sheetClip && sheetClip.text === text && (e.clipboardData!.getData(CLIP_TYPE) === sheetClip.mark || (e.clipboardData!.getData('text/html') ?? '').includes(sheetClip.mark)) ? sheetClip : null, clip = ours && clipNow(ours);
    /* one value pasted on several selected cells goes into each of them, as in Excel (not a cut one: it is moved) */
    { const own = clip, one = own ? (own.raw.length === 1 && own.raw[0].length === 1 && !own.cut ? own.raw[0][0] : undefined) : /[\t\n]/.test(text.replace(/\r?\n$/, '')) ? undefined : parseDelimited(text.replace(/\n$/, ''), '\t')[0]?.[0], g = workRange();
      if (one !== undefined && (g.r2 > g.r1 || g.c2 > g.c1)) {
        if (spillIn(g)) return;
        const txt = own?.asText?.[0]?.[0], st = own?.looks[0]?.[0];
        commit();
        forRange((r, c) => {
          const at = key(r, c);
          if (own) { if (st) sheet().styles.set(at, { ...st }); else sheet().styles.delete(at); setCell(r, c, one.startsWith('=') && !txt ? shiftFormula(one, r - own.from[0], c - own.c) : one); if (txt) keepText(r, c); }
          else setCell(r, c, one.startsWith('=') ? taken(typedHere(one)) : sheet().styles.get(at)?.fmt === 'text' ? one : typedAt(one, r, c));
          if (!own) typedCode(r, c, one);
        });
        draw(); return;
      } }
    /* part of a spilled answer is not pasted over, as it is not typed over */
    { const rows = clip ? clip.raw : parseDelimited(text.replace(/\n$/, ''), '\t', undefined, Infinity, true), h = rows.length, w = Math.max(1, ...rows.slice(0, 1000).map(q => q.length));
      for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) { const r = sel.r + i, c = sel.c + j, sp = rows[i][j] && !sheet().cells.get(key(r, c)) && calc.spilled(sheet().name, r, c) ? calc.spillAt(sheet().name, r, c) : undefined; if (sp && !(sp.r >= sel.r && sp.r < sel.r + h && sp.c >= sel.c && sp.c < sel.c + w)) { spillGuard(r, c, rows[i][j]); return; } } }
    commit();
    if (clip?.cut) {
      // cut cells are moved, as in Excel: their formulas stay as they were, and formulas that pointed at them (on
      // any sheet, and in defined names) now point where they went
      /* (cells of another workbook are moved here with what they read among themselves; nothing here pointed at them) */
      const k = clip, away = k.win !== me, { before: _step, ...from } = k.cut!, mv = { ...from, dr: sel.r - k.r, dc: sel.c - k.c, ...(!away && from.sheet === sheet().name ? {} : { to: sheet().name }), ...(away ? { away } : {}) };
      ours!.cut = undefined;
      if (!away) {
        for (const o of book) {
          for (const [ck, v] of o.cells) if (isLive(o, ck, v)) { const nv = moveRefs(v, o.name, mv); if (nv !== v) o.cells.set(ck, nv); }
          if (o.names) for (const [n, v] of Object.entries(o.names)) o.names[n] = moveRefs(`=${v}`, o.name, mv).slice(1);
        }
      }
      /* cells of another sheet of this workbook, still cut (not taken back by Undo, nor moved since) */
      const left = mv.to ? !away ? book.find(o => o.name === from.sheet) : undefined : undefined;
      /* the file's own notes and links on them go along when it is saved (not after an Undo put the cut cells back) */
      { const s = sheet(), { r1, c1, r2, c2 } = from;
        if (!away && !mv.to && (mv.dr || mv.dc)) s.moves = [...(s.moves ?? []), { cut: { r1, c1, r2, c2 }, dr: mv.dr, dc: mv.dc }]; }
      k.raw.forEach((row, i) => row.forEach((v, j) => { const txt = k.asText?.[i]?.[j]; look(k, i, j); setCell(sel.r + i, sel.c + j, v.startsWith('=') && !txt ? moveRefs(v, from.sheet, { ...mv, self: true }) : v); if (txt) keepText(sel.r + i, sel.c + j); }));
      draw();
      if (left && pkg && notesIn(pkg, book, left, from)) toast(t('The notes and links of these cells stay on {sheet}: only the cells themselves can be moved to another sheet.', { sheet: left.name }), 'bad');
      return;
    }
    if (clip) { const k = clip; k.raw.forEach((row, i) => row.forEach((v, j) => { const txt = k.asText?.[i]?.[j]; look(k, i, j); setCell(sel.r + i, sel.c + j, v.startsWith('=') && !txt ? shiftFormula(v, sel.r + i - k.from[i], sel.c - k.c) : v); if (txt) keepText(sel.r + i, sel.c + j); })); draw(); return; }
    parseDelimited(text.replace(/\n$/, ''), '\t', undefined, Infinity, true).forEach((row, i) => row.forEach((v, j) => { const r = sel.r + i, c = sel.c + j; setCell(r, c, v.startsWith('=') ? taken(typedHere(v)) : sheet().styles.get(key(r, c))?.fmt === 'text' ? v : typedAt(v, r, c)); typedCode(r, c, v); })); draw();
  });
  finput.addEventListener('input', () => { if (!typing) pointed = null; if (!finput.readOnly) bar ??= { at: cur, sheet: sheet().name, r: sel.r, c: sel.c }; finput.dir = entryDir(finput.value); });
  finput.addEventListener('focus', () => { if (!finput.readOnly) aid.attach(finput); });
  /* leaving the bar any way but Escape keeps what was typed, as in Excel: before a click does anything else, and when
     the keyboard goes somewhere else (not when only the window is left) */
  el.addEventListener('pointerdown', e => { if (!bar || e.target === finput || (e.target as HTMLElement).closest('.fhelp')) return;
    /* (a cell or a sheet's name pressed while the formula waits for a cell is part of it) */
    const i = formulaInput(); if (i && canPoint(i) && (e.target as HTMLElement).closest('.grid, .stabs')) { if ((e.target as HTMLElement).closest('.stabs')) e.preventDefault(); return; }
    finishBar(); }, true);
  finput.addEventListener('blur', e => { if (document.activeElement === finput) return; if (bar) { finishBar(); (e.relatedTarget as HTMLElement | null)?.focus?.({ preventScroll: true }); } else if (el.isConnected) draw(); });
  finput.addEventListener('keydown', e => { if (!finput.readOnly && aid.key(e)) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') { e.preventDefault(); e.stopPropagation(); void save(); return; } if (e.key === 'Enter' && finput.readOnly) { e.preventDefault(); grid.focus(); move(1, 0); return; } if (e.key === 'Enter' && e.altKey) { e.preventDefault(); lineBreak(finput); return; } if (e.key === 'Enter') { e.preventDefault(); bar = null; if (enter(finput.value)) move(1, 0); } if (e.key === 'Escape') { bar = null; finput.value = rawHere(sel.r, sel.c); grid.focus(); } });

  // ---- charts: drawn from their cells every time the cells change
  const chartsEl = el.querySelector<HTMLElement>('.gcharts')!;
  let chartSig = '';
  const chartCells = (ch: Chart) => { const out: string[][] = []; for (let r = ch.range.r; r <= ch.range.r2; r++) { const row: string[] = []; for (let c = ch.range.c; c <= ch.range.c2; c++) row.push(sheet().cells.has(key(r, c)) || calc.spilled(sheet().name, r, c) ? chartText(calc.value(sheet().name, r, c), calc.fmtAt(sheet().name, r, c)) : ''); out.push(row); } return out; };
  const svgOf = (ch: Chart) => chartSvg(ch.type, chartData(chartCells(ch), chartNum), ch.title, ch.w, ch.h, ch.opts);
  /* the workbook's own charts and pictures, where Excel puts them (shown as they are; Excel keeps them on saving) */
  const artHtml = () => (sheet().art ?? []).map(a => {
    const x = colX(a.c) + a.dx / 0.75, y = rowY(a.r) + a.dy / 0.75;
    const w = a.to ? colX(a.to.c) + a.to.dx / 0.75 - x : (a.w ?? 0) / 0.75, h = a.to ? rowY(a.to.r) + a.to.dy / 0.75 - y : (a.h ?? 0) / 0.75;
    if (w < 4 || h < 4) return '';
    const body = a.chart ? chartFromXml(a.chart, w, h, (f, names) => artCells(book, calc, f, sheet().name, names)) ?? '' : a.img ? `<img src="${esc(a.img)}" alt="" style="width:100%;height:100%;object-fit:fill">` : '';
    return body ? `<div class="chart art" title="${esc(t('From the file: kept as Excel has it'))}" style="inset-inline-start:${HEAD_W + x}px;top:${ROW_H + y}px;width:${w}px;height:${h}px">${body}</div>` : '';
  }).join('');
  function drawCharts() {
    const list = sheet().charts ?? [];
    // the charts and the cells they show decide what is drawn, so they are compared first, and the pictures are made
    // again only when one of them changed: making every chart's picture on each draw cost more than the check saved
    const cells = list.map(chartCells), sig = JSON.stringify([cur, list, cells, (sheet().art ?? []).map(a => [a.r, a.c, a.dx, a.dy, a.to, a.chart && chartRefs(a.chart).map(f => [artCells(book, calc, f, sheet().name), artCells(book, calc, f, sheet().name, true)])]), sheet().hiddenRows?.length ?? 0, sheet().hiddenCols?.length ?? 0]);
    if (sig === chartSig) return;
    chartSig = sig;
    const svgs = list.map((ch, i) => chartSvg(ch.type, chartData(cells[i], chartNum), ch.title, ch.w, ch.h, ch.opts));

    chartsEl.innerHTML = list.map((ch, i) => `<div class="chart" data-chart="${esc(ch.id)}" style="inset-inline-start:${HEAD_W + ch.x}px;top:${ROW_H + ch.y}px;width:${ch.w}px;height:${ch.h}px">${svgs[i]}
      <div class="chartbar" role="toolbar" aria-label="${esc(t('Chart'))}"><select class="chartkind" data-ck="${esc(ch.id)}" aria-label="${esc(t('Kind of chart'))}">${CHART_TYPES.map(ct => `<option value="${ct}"${ch.type === ct ? ' selected' : ''}>${esc(chartName(ct))}</option>`).join('')}</select>
        <button class="rb press" data-ct="opts" title="${esc(t('Title, axes, key, values and trend line'))}">${t('Edit')}</button><button class="rb press" data-ct="brick" title="${esc(t('Save as a brick to use in documents and slides'))}">${t('Brick')}</button><button class="rb press" data-ct="del" title="${esc(t('Delete chart'))}" aria-label="${esc(t('Delete chart'))}">×</button></div></div>`).join('') + artHtml();
  }
  chartsEl.addEventListener('click', async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ct]'), box = (e.target as HTMLElement).closest<HTMLElement>('[data-chart]');
    if (!b || !box) return;
    const ch = sheet().charts!.find(x => x.id === box.dataset.chart)!, k = b.dataset.ct!;
    if (k === 'brick') {
      const png = await chartPng(svgOf(ch));
      const { saveBrick } = await import('../draw/bricks');
      const pic = { id: `DI:${Date.now().toString(36)}`, x: 40, y: 40, w: ch.w * 0.75, h: ch.h * 0.75, src: png.src,
        // the link to this workbook is kept even before it is in a project: once it is kept in one, the brick is live
        live: { book: wbId, sheet: sheet().name, sheetId: sheet().id, range: { ...ch.range }, chart: { type: ch.type, title: ch.title, w: ch.w, h: ch.h, ...(ch.opts ? { opts: ch.opts } : {}) } } };
      await saveBrick(ch.title || t('Chart from {name}', { name }), { kind: 'pdfbrick-drawing', page: { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [pic], frames: [], covers: [] } });
      toast(inProject() ? t('Saved as a live brick: it updates when this workbook changes. Add it in Draw from Your drawings.') : t('Saved as a brick. In Draw, add it from Your drawings to any document or slide. Keep this workbook in a project and the brick updates with it.'));
      return;
    }
    commit();
    if (k === 'del') sheet().charts = sheet().charts!.filter(x => x !== ch);
    else if (k === 'opts') { if (!(await chartForm(ch))) return; }
    draw();
  });
  chartsEl.addEventListener('change', e => {
    const sel2 = (e.target as HTMLElement).closest<HTMLSelectElement>('select.chartkind'); if (!sel2) return;
    const ch = sheet().charts?.find(x => x.id === sel2.dataset.ck); if (!ch) return;
    commit(); ch.type = sel2.value as ChartType; dirty = true; draw();
  });
  /** Asks for a chart's title, axis titles, key, values on the points, trend line and number format. */
  async function chartForm(ch: Chart): Promise<boolean> {
    const o = ch.opts ?? {}, axes = ch.type !== 'pie';
    const v = await askForm(t('Chart'), [
      { k: 'text', id: 'title', label: t('Chart title'), value: ch.title, raw: true },
      ...(axes ? [{ k: 'text' as const, id: 'x', label: t('Title of the horizontal axis'), value: o.xTitle ?? '', raw: true },
        { k: 'text' as const, id: 'y', label: t('Title of the vertical axis'), value: o.yTitle ?? '', raw: true }] : []),
      { k: 'select', id: 'legend', label: t('Key'), value: o.legend ?? 'auto', raw: true, options: [['auto', t('When there are several series')], ['bottom', t('Below')], ['top', t('Above')], ['right', t('Right')], ['none', t('None')]] },
      { k: 'check', id: 'labels', label: t('Show the values'), value: !!o.labels, raw: true },
      ...(axes && ch.type !== 'stacked' && ch.type !== 'histogram' ? [{ k: 'check' as const, id: 'trend', label: t('Trend line'), value: !!o.trend, raw: true }] : []),
      { k: 'select', id: 'fmt', label: t('Numbers'), value: o.fmt ?? 'general', raw: true, options: [['general', t('As they are')], ['number', t('Number')], ['percent', t('Percent')], ['currency', t('Currency')]] },
    ], t('Apply'));
    if (!v) return false;
    commit();
    ch.title = String(v.title ?? '').slice(0, 120);
    const n: ChartOpts = {}, xs = String(v.x ?? '').trim().slice(0, 120), ys = String(v.y ?? '').trim().slice(0, 120);
    if (xs) n.xTitle = xs;
    if (ys) n.yTitle = ys;
    if (v.legend !== 'auto') n.legend = v.legend as ChartOpts['legend'];
    if (v.labels) n.labels = true; if (v.trend) n.trend = true;
    if (v.fmt !== 'general') n.fmt = v.fmt as ChartOpts['fmt'];
    if (Object.keys(n).length) ch.opts = n; else delete ch.opts;
    dirty = true;
    return true;
  }
  // drag a chart by its body to move it
  chartsEl.addEventListener('pointerdown', e => {
    const box = (e.target as HTMLElement).closest<HTMLElement>('[data-chart]');
    if (!box || (e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    if (forbids(sheet(), 'objects')) {
      const x = e.clientX, y = e.clientY; box.setPointerCapture(e.pointerId);
      box.onpointermove = ev => { if (Math.hypot(ev.clientX - x, ev.clientY - y) > 4) { box.onpointermove = null; toast(PROTECTED(), 'bad'); } };
      box.onpointerup = box.onpointercancel = () => { box.onpointermove = null; };
      return;
    }
    const ch = sheet().charts!.find(x => x.id === box.dataset.chart)!, x0 = e.clientX, y0 = e.clientY, cx = ch.x, cy = ch.y, rtl = pageRtl();
    let moved = false;
    box.setPointerCapture(e.pointerId);
    box.onpointermove = ev => { if (!moved) { commit(); moved = true; } ch.x = Math.max(0, cx + widthDrag((ev.clientX - x0) / shownAt(), rtl)); ch.y = Math.max(0, cy + (ev.clientY - y0) / shownAt()); box.style.insetInlineStart = `${HEAD_W + ch.x}px`; box.style.top = `${ROW_H + ch.y}px`; };
    box.onpointerup = box.onpointercancel = () => { box.onpointermove = null; if (moved) { chartSig = ''; draw(); } };
  });

  const stableJson = (v: unknown) => JSON.stringify(v);
  // ---- sorting and filtering (office/sheet-data.ts does the work)
  const cellValue = (r: number, c: number): unknown => { const s = sheet(); return s.cells.get(key(r, c)) || calc.spilled(s.name, r, c) ? calc.value(s.name, r, c) : null; };
  const shownText = (r: number, c: number) => shownIn(calc, sheet(), r, c);
  const lang = () => document.documentElement.lang || undefined;
  /** The block a Data command works on: the filter's when the cursor is in it, the selection, or the filled block around the cursor. */
  const block = (): { b: Box; header: boolean } => {
    const s = sheet(), g = range(), f = s.filter && refBox(s.filter.ref);
    if (f && sel.r >= f.r1 && sel.r <= f.r2 && sel.c >= f.c1 && sel.c <= f.c2) return { b: f, header: true };
    // in a table: its rows, its total row left where it is
    const tb = tableAt(sel.r, sel.c), tbb = tb && tBox(tb.ref);
    if (tb && tbb) return { b: { ...tbb, r2: tbb.r2 - (tb.totals ? 1 : 0) }, header: !tb.noHeader };
    const b = g.r1 === g.r2 && g.c1 === g.c2 ? currentRegion(s, sel.r, sel.c, ROWS, COLS) : g;
    return { b, header: hasHeader(s, b, cellValue) };
  };
  /** Whether a block holds part of a spilled answer: said, and the change refused (moving those cells would change
   *  the answer, not the cells, as Excel refuses to change part of an array). */
  function spillIn(b: { r1: number; c1: number; r2: number; c2: number }): boolean {
    const s = sheet();
    for (const [r, c] of calc.spillCells(s.name)) if (r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2) {
      const sp = calc.spillAt(s.name, r, c);
      toast(t('These cells hold part of {cell}’s answer. Change {cell}, or the cells it reads.', { cell: sp ? addr(sp.r, sp.c) : '' }), 'bad');
      return true;
    }
    return false;
  }
  function sortBy(desc: boolean, col = sel.c, given?: { b: Box; header: boolean }) {
    freshValues();
    let { b, header } = given ?? block();
    /* one column of a wider table selected: its rows are sorted whole (sorted alone, each value ended up beside another
       row's name) */
    let whole = false;
    if (!given && b.c1 === b.c2 && b.r2 > b.r1) {
      const s = sheet(), end = Math.min(b.r2, used(s).rows - 1); let r = b.r1; while (r < end && !s.cells.get(key(r, b.c1))) r++;
      const all = currentRegion(s, r, b.c1, ROWS, COLS);
      if (all.c2 > all.c1 && !tableAt(sel.r, sel.c)) { b = { ...all, r1: Math.max(b.r1, all.r1), r2: Math.min(b.r2, all.r2) }; header = hasHeader(s, b, cellValue); whole = true; }
    }
    if (spillIn(b)) return;
    if (b.r2 - b.r1 < (header ? 2 : 1)) { toast(t('Select the rows to sort, or a cell in a table of them.')); return; }
    commit();
    if (sortRows(sheet(), b, col, desc, cellValue, header, lang()) === 'merged') { undo.pop(); toast(t('Unmerge the merged cells in these rows to sort them.'), 'bad'); return; }
    if (whole) toast(t('Whole rows were sorted, so each row stays together.'));
    if (sheet().filter) applyFilter(sheet(), shownText, ROWS, cellValue);
    dirty = true; draw();
  }
  function toggleFilter() {
    freshValues();
    const s = sheet();
    commit();
    if (s.filter) {
      const f = refBox(s.filter.ref);
      if (f && s.hiddenRows) { s.hiddenRows = s.hiddenRows.filter(r => r <= f.r1 || r > f.r2); if (!s.hiddenRows.length) delete s.hiddenRows; }
      delete s.filter;
    } else {
      const { b } = block();
      if (b.r2 <= b.r1) { undo.pop(); toast(t('Select a table with a row of headings, or a cell in one.')); return; }
      s.filter = { ref: boxRef(b) };
    }
    dirty = true; draw();
  }
  /** A rule's first cell (its formula is written for it). */
  const anchorOf = (ref: string) => { const b = boxesOf(ref)[0]; return b ? { r: b.r1, c: b.c1 } : { r: 0, c: 0 }; };
  /** A rule's formula read at another first cell (its relative references moved there, as Excel keeps them). */
  const reanchor = <T extends { ref: string; f?: string[] }>(was: string, r: T): T => {
    if (!r.f || !r.ref) return r;
    const a = anchorOf(was), b = anchorOf(r.ref);
    return a.r === b.r && a.c === b.c ? r : { ...r, f: r.f.map(f => shiftFormula(`=${f}`, b.r - a.r, b.c - a.c).slice(1)) };
  };
  // conditional formatting: worked out once for each change to the cells or the rules
  let cfSig = '', cfMap: Map<string, CfShown> | undefined;
  function cfFor(s: Sheet): Map<string, CfShown> | undefined {
    if (!s.cf?.length) return undefined;
    const sig = `${workedFor}|${cur}|${JSON.stringify(s.cf)}`;
    if (sig !== cfSig) {
      cfSig = sig;
      cfMap = cfLooks(s.cf, [...s.cells.keys(), ...calc.spillCells(s.name).map(([r, c]) => key(r, c))], (r, c) => (s.cells.get(key(r, c)) || calc.spilled(s.name, r, c) ? calc.value(s.name, r, c) : null), (f, r, c, r0, c0) => calc.evaluate(s.name, shiftFormula(`=${f}`, r - r0, c - c0), r, c));
    }
    return cfMap;
  }
  /** Asks for a rule and puts it on the selection. */
  async function highlight() {
    const g = range(), s = sheet();
    const LOOKS: [string, string, CfRule['look']][] = [
      ['red', t('Light red fill with dark red text'), { fill: '#FFC7CE', color: '#9C0006' }],
      ['yellow', t('Yellow fill with dark yellow text'), { fill: '#FFEB9C', color: '#9C5700' }],
      ['green', t('Green fill with dark green text'), { fill: '#C6EFCE', color: '#006100' }],
      ['redtext', t('Red text'), { color: '#9C0006' }],
      ['bold', t('Bold'), { b: true }],
    ];
    const v = await askForm(t('Highlight cells'), [
      { k: 'select', id: 'kind', label: t('Condition'), value: 'gt', raw: true, options: [['gt', t('Greater than')], ['lt', t('Less than')], ['between', t('Between')], ['eq', t('Equal to')], ['text', t('Text that contains')], ['dup', t('Duplicate values')], ['top', t('Top values')], ['bottom', t('Bottom values')], ['above', t('Above average')], ['below', t('Below average')], ['formula', t('A formula is true')], ['scale', t('Colour scale')], ['bar', t('Data bars')]] },
      { k: 'text', id: 'v1', label: t('Value'), value: '', placeholder: t('100, words, =B2*2, or how many'), raw: true },
      { k: 'text', id: 'v2', label: t('Second value (for Between)'), value: '', raw: true },
      { k: 'select', id: 'look', label: t('Look'), value: 'red', raw: true, options: LOOKS.map(l => [l[0], l[1]] as [string, string]) },
    ], t('Apply'), t('On {range}', { range: refOf(g) }));
    if (!v) return;
    const kind = String(v.kind), v1 = ruleIn(v.v1, kind === 'formula', kind === 'text'), v2 = ruleIn(v.v2), look = LOOKS.find(l => l[0] === v.look)?.[2] ?? LOOKS[0][2];
    const val = (x: string) => (x.startsWith('=') ? x.slice(1) : typeof literal(x) === 'number' ? String(literal(x)) : `"${x.replace(/"/g, '""')}"`);
    const ref = refOf(g);
    let rule: CfRule | null = null;
    if (kind === 'gt' || kind === 'lt' || kind === 'eq') { if (!v1) { toast(t('Type the value to compare with.')); return; } rule = { ref, type: 'cellIs', op: kind === 'gt' ? 'greaterThan' : kind === 'lt' ? 'lessThan' : 'equal', f: [val(v1)], look }; }
    else if (kind === 'between') { if (!v1 || !v2) { toast(t('Type both values.')); return; } rule = { ref, type: 'cellIs', op: 'between', f: [val(v1), val(v2)], look }; }
    else if (kind === 'text') { if (!v1) { toast(t('Type the words to look for.')); return; } rule = { ref, type: 'containsText', text: v1.replace(/^=/, ''), look }; }
    else if (kind === 'dup') rule = { ref, type: 'duplicateValues', look };
    else if (kind === 'top' || kind === 'bottom') rule = { ref, type: 'top10', rank: Math.max(1, Math.min(1000, Math.round(Number(v1)) || 10)), ...(kind === 'bottom' ? { bottom: true } : {}), look };
    else if (kind === 'above' || kind === 'below') rule = { ref, type: 'aboveAverage', ...(kind === 'below' ? { below: true } : {}), look };
    else if (kind === 'formula') { if (!v1) { toast(t('Type the formula, such as =A1>100.')); return; } rule = { ref, type: 'expression', f: [v1.replace(/^=/, '')], look }; }
    else if (kind === 'scale') rule = { ref, type: 'colorScale', scale: [{ t: 'min', color: '#F8696B' }, { t: 'percentile', v: '50', color: '#FFEB84' }, { t: 'max', color: '#63BE7B' }] };
    else if (kind === 'bar') rule = { ref, type: 'dataBar', bar: '#638EC6' };
    if (!rule) return;
    commit();
    (s.cf ??= []).unshift(rule);
    dirty = true; draw(); grid.focus({ preventScroll: true });
  }
  /** Takes the rules off the selected cells (the rest of each rule's cells keep it). */
  function clearHighlight() {
    const g = range(), s = sheet();
    if (!s.cf?.length) return;
    const cut = (b: { r1: number; c1: number; r2: number; c2: number }) => {
      if (b.r2 < g.r1 || b.r1 > g.r2 || b.c2 < g.c1 || b.c1 > g.c2) return [b];
      const out = [];
      if (b.r1 < g.r1) out.push({ ...b, r2: g.r1 - 1 });
      if (b.r2 > g.r2) out.push({ ...b, r1: g.r2 + 1 });
      const r1 = Math.max(b.r1, g.r1), r2 = Math.min(b.r2, g.r2);
      if (b.c1 < g.c1) out.push({ r1, r2, c1: b.c1, c2: g.c1 - 1 });
      if (b.c2 > g.c2) out.push({ r1, r2, c1: g.c2 + 1, c2: b.c2 });
      return out;
    };
    const next = s.cf.map(r => reanchor(r.ref, { ...r, ref: boxesOf(r.ref).flatMap(cut).map(refOf).join(' ') })).filter(r => r.ref);
    if (stableJson(next) === stableJson(s.cf)) { toast(t('No highlighting on the selected cells.')); return; }
    commit();
    if (next.length) s.cf = next; else delete s.cf;
    dirty = true; draw();
  }
  // ---- data validation (office/sheet-valid.ts)
  /** A list's cells, or a range a rule names (on this sheet, another one, or through a defined name). */
  const rangeValues = (f: string): Val[] => {
    const s = sheet(); let ref = f.replace(/^=/, '');
    const nm = s.names?.[ref.toUpperCase()]; if (nm) ref = nm.replace(/^=/, '');
    const m = /^(?:'((?:[^']|'')+)'!|([^!'\s]+)!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$/i.exec(ref.trim());
    if (!m) return [];
    const name = m[1]?.replace(/''/g, "'") ?? m[2] ?? s.name, cn = (q: string) => [...q.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
    const r1 = Number(m[4]) - 1, c1 = cn(m[3]), r2 = m[6] ? Number(m[6]) - 1 : r1, c2 = m[5] ? cn(m[5]) : c1, out: Val[] = [];
    for (let r = Math.min(r1, r2); r <= Math.max(r1, r2) && out.length < 1000; r++) for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) out.push(calc.value(name, r, c));
    return out;
  };
  const validOk = (rule: Valid, v: string, r: number, c: number) => {
    freshValues();
    const b = (rule.ref.split(' ')[0].match(/^([A-Z]+)(\d+)/) ?? []) as string[], r0 = Number(b[2]) - 1, c0 = [...(b[1] ?? 'A')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
    return allowed(rule, v, f => calc.evaluate(sheet().name, shiftFormula(`=${f}`, r - r0, c - c0), r, c), listAt(rule, r, c));
  };
  /** A list's cells as seen from a cell: a range written without $ moves with the cell, as in Excel. */
  const listAt = (rule: Valid, r: number, c: number) => (f: string) => { const a = anchorOf(rule.ref); return rangeValues(shiftFormula(`=${f}`, r - a.r, c - a.c).slice(1)); };
  function listChoices(anchor: HTMLElement) {
    freshValues();
    const rule = validAt(sheet().valid, sel.r, sel.c); if (!rule) return;
    const r = sel.r, c = sel.c, list = choices(rule, listAt(rule, r, c));
    if (!list.length) { toast(t('The list of choices is empty.')); return; }
    void import('./finish').then(F => F.menu(anchor, list.map((v, i) => `<button role="menuitem" data-k="${i}" dir="auto">${esc(v)}</button>`).join(''), k => {
      const v = list[Number(k)]; if (v === undefined) return;
      commit(); setCell(r, c, v); dirty = true; draw(); grid.focus({ preventScroll: true });
    }));
  }
  /** Asks what may be typed in the selected cells. */
  async function allowedValues() {
    const g = range(), s = sheet(), now = validAt(s.valid, g.r1, g.c1);
    const kindOf = (v?: Valid) => (!v || v.type === 'none' ? 'any' : v.type);
    const opNames: [string, string][] = [['between', t('Between')], ['greaterThanOrEqual', t('At least')], ['lessThanOrEqual', t('At most')], ['equal', t('Equal to')], ['notEqual', t('Not equal to')], ['greaterThan', t('Greater than')], ['lessThan', t('Less than')]];
    const shownF = (i: number) => { const f = now?.f?.[i]; if (!f) return ''; const q = /^"((?:[^"]|"")*)"$/.exec(f); return q ? q[1].replace(/""/g, '"') : now!.type === 'list' ? formulaOut(`=${f}`) : formulaOut(`=${f}`).slice(1); };
    const v = await askForm(t('Allowed values'), [
      { k: 'select', id: 'kind', label: t('Allow'), value: kindOf(now), raw: true, options: [['any', t('Any value')], ['list', t('A list of choices')], ['whole', t('Whole numbers')], ['decimal', t('Numbers')], ['date', t('Dates')], ['textLength', t('Text of a length')], ['custom', t('A formula is true')]] },
      { k: 'select', id: 'op', label: t('Which'), value: now?.op ?? 'between', raw: true, options: opNames },
      { k: 'text', id: 'v1', label: t('Choices, or a value'), value: shownF(0), placeholder: t('Yes, No, Maybe  or  =A1:A9  or  1'), raw: true },
      { k: 'text', id: 'v2', label: t('Second value (for Between)'), value: shownF(1), raw: true },
      { k: 'text', id: 'msg', label: t('Message when something else is typed'), value: now?.error ?? '', raw: true },
      { k: 'check', id: 'blank', label: t('Empty is allowed'), value: now ? !!now.blank : true, raw: true },
    ], t('Apply'), t('On {range}', { range: refOf(g) }));
    if (!v) return;
    const kind = String(v.kind), v1 = ruleIn(v.v1, kind === 'custom'), v2 = ruleIn(v.v2), op = String(v.op) as Valid['op'];
    const ref = refOf(g);
    // the selection no longer under any rule it had (a rule's other cells keep it)
    const cut = (b: { r1: number; c1: number; r2: number; c2: number }) => {
      if (b.r2 < g.r1 || b.r1 > g.r2 || b.c2 < g.c1 || b.c1 > g.c2) return [b];
      const out = [];
      if (b.r1 < g.r1) out.push({ ...b, r2: g.r1 - 1 }); if (b.r2 > g.r2) out.push({ ...b, r1: g.r2 + 1 });
      const r1 = Math.max(b.r1, g.r1), r2 = Math.min(b.r2, g.r2);
      if (b.c1 < g.c1) out.push({ r1, r2, c1: b.c1, c2: g.c1 - 1 }); if (b.c2 > g.c2) out.push({ r1, r2, c1: g.c2 + 1, c2: b.c2 });
      return out;
    };
    const rest = (s.valid ?? []).map(x => reanchor(x.ref, { ...x, ref: boxesOf(x.ref).flatMap(cut).map(refOf).join(' ') })).filter(x => x.ref);
    let rule: Valid | null = null;
    const num = (x: string) => (x.startsWith('=') ? x.slice(1) : typeof literal(x) === 'number' ? String(literal(x)) : '');
    if (kind === 'list') {
      if (!v1) { toast(t('Type the choices, with a comma between them.')); return; }
      const typed = v1.split(',').map(x => x.trim()).filter(Boolean).join(',');
      // Excel takes at most 255 characters of choices written in the rule; more go in cells, named by a range
      if (!v1.startsWith('=') && typed.length > 255) { toast(t('That is too many choices to write in the rule. Type them in cells and give the range, such as =Lists!$A$1:$A$40.')); return; }
      rule = { ref, type: 'list', f: [v1.startsWith('=') ? v1.slice(1) : `"${typed.replace(/"/g, '""')}"`] };
    } else if (kind === 'custom') {
      if (!v1) { toast(t('Type the formula, such as =A1>100.')); return; }
      rule = { ref, type: 'custom', f: [v1.replace(/^=/, '')] };
    } else if (kind !== 'any') {
      const a = num(v1), b = num(v2);
      if (!a || ((op === 'between') && !b)) { toast(op === 'between' ? t('Type both values.') : t('Type the value to compare with.')); return; }
      rule = { ref, type: kind as Valid['type'], op, f: op === 'between' ? [a, b] : [a] };
    }
    /* the note shown when the cell is selected stays, whatever is allowed */
    if (!rule && now?.prompt) rule = { ref, type: 'none', check: false };
    if (rule && now?.prompt) { rule.prompt = now.prompt; if (now.promptTitle) rule.promptTitle = now.promptTitle; }
    if (rule && rule.type !== 'none') { if (v.blank) rule.blank = true; const m = String(v.msg ?? '').trim(); if (m) rule.error = m.slice(0, 255); }
    commit();
    const next = rule ? [...rest, rule] : rest;
    if (next.length) s.valid = next; else delete s.valid;
    dirty = true; draw(); grid.focus({ preventScroll: true });
  }
  // ---- tables (office/sheet-table.ts)
  const tableAt = (r: number, c: number) => (sheet().tables ?? []).find(tb => { const b = tBox(tb.ref); return !!b && r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2; });
  function makeTable() {
    freshValues();
    const s = sheet(), g = range();
    const b = g.r1 === g.r2 && g.c1 === g.c2 ? currentRegion(s, sel.r, sel.c, ROWS, COLS) : g;
    if (b.r2 <= b.r1) { toast(t('Select a table with a row of headings, or a cell in one.')); return; }
    if ((s.tables ?? []).some(tb => { const x = tBox(tb.ref); return !!x && x.r1 <= b.r2 && x.r2 >= b.r1 && x.c1 <= b.c2 && x.c2 >= b.c1; })) { toast(t('These cells are already in a table.')); return; }
    if ((s.merges ?? []).some(m => { const x = mergeBox(m); return !!x && x.r1 <= b.r2 && x.r2 >= b.r1 && x.c1 <= b.c2 && x.c2 >= b.c1; })) { toast(t('Unmerge the merged cells first: a table cannot hold them.'), 'bad'); return; }
    const taken = new Set(book.flatMap(x => [...(x.tables ?? []).map(tb => tb.name.toLowerCase()), ...Object.keys(x.names ?? {}).map(n => n.toLowerCase())]));
    let n = 1; while (taken.has(`table${n}`)) n++;
    commit();
    // each heading a name of its own (an empty one becomes Column1…)
    for (let c = b.c1; c <= b.c2; c++) if (!(s.cells.get(key(b.r1, c)) ?? '').trim()) s.cells.set(key(b.r1, c), `Column${c - b.c1 + 1}`);
    const tb: XTable = { name: `Table${n}`, ref: boxRef(b) };
    (s.tables ??= []).push(tb);
    // the sheet's own filter cannot sit on a table (the table has its own)
    if (s.filter && refBox(s.filter.ref) && (() => { const f = refBox(s.filter!.ref)!; return f.r1 <= b.r2 && f.r2 >= b.r1 && f.c1 <= b.c2 && f.c2 >= b.c1; })()) delete s.filter;
    dirty = true; draw();
    toast(t('Made {name}. Formulas can use its columns, such as ={name}[{column}].', { name: tb.name, column: tCols(tb, (r, c) => s.cells.get(key(r, c)) ?? '')[0] }));
  }
  function totalRow(tb: XTable) {
    freshValues();
    const s = sheet(), b = tBox(tb.ref)!;
    commit();
    if (tb.totals) {
      for (let c = b.c1; c <= b.c2; c++) setCell(b.r2, c, '');
      tb.ref = boxRef({ ...b, r2: b.r2 - 1 }); delete tb.totals;
    } else {
      const below = b.r2 + 1;
      if ([...Array(b.c2 - b.c1 + 1)].some((_, k) => (s.cells.get(key(below, b.c1 + k)) ?? '') !== '')) { undo.pop(); toast(t('The row under the table has something in it. Clear it first.')); return; }
      const cols = tCols(tb, (r, c) => s.cells.get(key(r, c)) ?? '');
      cols.forEach((name, k) => {
        const c = b.c1 + k, numbers = [...Array(b.r2 - b.r1)].some((_, i) => typeof cellValue(b.r1 + 1 + i, c) === 'number');
        if (k === 0 && !numbers) setCell(below, c, t('Total'));
        else if (numbers) setCell(below, c, `=SUBTOTAL(109,${tb.name}[${name.replace(/(['[\]#@])/g, "'$1")}])`);
      });
      tb.ref = boxRef({ ...b, r2: below }); tb.totals = true;
    }
    dirty = true; draw();
  }
  function unTable(tb: XTable) {
    const s = sheet();
    commit();
    // formulas naming it keep working: each becomes the cells it stood for
    for (const o of book) for (const [k, v] of o.cells) if (isLive(o, k, v) && v.toLowerCase().includes(`${tb.name.toLowerCase()}[`)) {
      const [r, c] = unkey(k);
      o.cells.set(k, structured(v, [{ sheet: s.name, t: tb }], { sheet: o.name, r, c }, (s2, r2, c2) => book.find(b => b.name === s2)?.cells.get(key(r2, c2)) ?? ''));
    }
    s.tables = s.tables!.filter(x => x !== tb); if (!s.tables.length) delete s.tables;
    dirty = true; draw();
  }
  // ---- pivot tables (office/sheet-pivot.ts): worked out again from their source cells
  async function refreshPivots(only?: Pivot, quiet = false) {
    freshValues();
    const problems: string[] = [], odd: string[] = []; let n = 0;
    if (!quiet) commit();
    for (const s of book) for (const pv of s.pivots ?? []) {
      if (only && pv !== only) continue;
      if (pv.odd) { odd.push(pv.name); continue; }
      // the source: a range on a sheet, or a table or a defined name standing for one
      const { sn, ref } = pivotSource(pv, s);
      const b = ref && refBox(ref.includes(':') ? ref : `${ref}:${ref}`), src = book.find(x => x.name === sn);
      if (!b || !src) { problems.push(pv.name); continue; }
      if ((Math.min(b.r2, b.r1 + 200_000) - b.r1 + 1) * (b.c2 - b.c1 + 1) > 5_000_000) { problems.push(pv.name); continue; }
      const rows: Val[][] = []; for (let r = b.r1; r <= Math.min(b.r2, b.r1 + 200_000); r++) { const row = []; for (let c = b.c1; c <= b.c2; c++) row.push(src.cells.get(key(r, c)) || calc.spilled(sn, r, c) ? calc.value(sn, r, c) : null); rows.push(row); }
      /* what each source column's numbers are shown as: a label that is a date is shown as one, not as its day number */
      const looks = Array.from({ length: b.c2 - b.c1 + 1 }, (_, j) => { for (let i = 1; i < Math.min(rows.length, 1000); i++) if (typeof rows[i][j] === 'number') { const st = src.styles.get(key(b.r1 + i, b.c1 + j)), fmt = calc.fmtAt(sn, b.r1 + i, b.c1 + j, st?.fmt); return fmt === 'date' || fmt === 'time' || fmt === 'percent' || fmt === 'currency' ? { fmt, ...(st?.cur ? { cur: st.cur } : {}) } : undefined; } return undefined; });
      const lookOf = (field: string | undefined) => (field === undefined ? undefined : looks[rows[0].findIndex(h => show(h).trim().toLowerCase() === field.trim().toLowerCase())]);
      const grid = pivotGrid(pv, rows, { total: t('Grand Total'), blank: t('(blank)'), rowLabels: t('Row Labels'), shown: (v, field) => { const l = lookOf(field); return show(v, l?.fmt, l?.cur); } });
      if (typeof grid === 'string') { problems.push(pv.name); continue; }
      // the old cells go, the new ones from the same top-left cell (cells in the way are asked about first)
      const old = refBox(pv.ref.includes(':') ? pv.ref : `${pv.ref}:${pv.ref}`)!;
      const room = refBox(placeFor(pv.ref, grid.length, grid[0]?.length ?? 1))!;
      let busy = false; for (let r = room.r1; r <= room.r2 && !busy; r++) for (let c = room.c1; c <= room.c2; c++) if ((r > old.r2 || c > old.c2) && s.cells.get(key(r, c))) { busy = true; break; }
      if (busy && !(await ask(t('{name} needs more room: cells next to it have something in them. Replace them?', { name: pv.name }), t('Replace')))) { problems.push(pv.name); continue; }
      for (let r = old.r1; r <= old.r2; r++) for (let c = old.c1; c <= old.c2; c++) s.cells.delete(key(r, c));
      grid.forEach((row, i) => row.forEach((v, j) => {
        const at = key(old.r1 + i, old.c1 + j), st = s.styles.get(at), look = typeof v === 'number' ? (i > 0 && j < pv.rows.length ? lookOf(pv.rows[j]) : i === 0 ? lookOf(pv.cols[0]) : undefined) : undefined;
        if (look) s.styles.set(at, { ...st, ...look }); else if (st?.fmt === 'date' && (i === 0 || j < pv.rows.length)) { const { fmt: _f, cur: _c, ...rest } = st; s.styles.set(at, rest); }
        if (v === null || v === undefined || v === '') return;
        const raw = typeof v === 'number' ? String(v) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : v instanceof Err ? v.code : /^[=+\-@']/.test(String(v)) || typeof literal(String(v)) === 'number' ? `'${v}` : String(v);
        s.cells.set(key(old.r1 + i, old.c1 + j), raw);
      }));
      pv.ref = placeFor(pv.ref, grid.length, grid[0]?.length ?? 1); pv.refreshed = true; n++;
    }
    if (!n && !quiet) undo.pop();
    if (quiet) { if (n) { dirty = true; draw(); } return; }
    if (odd.length) toast(t('{names} has filters, grouping or calculations that only Excel can work out, so it was left as it is.', { names: odd.join(', ') }), 'bad');
    if (problems.length) toast(t('Could not refresh {names}: its source cells are not in the workbook, or a field\'s heading changed.', { names: problems.join(', ') }), 'bad');
    else if (n || !odd.length) toast(tn(n, 'Refreshed {n} pivot table.', 'Refreshed {n} pivot tables.'));
    if (n) { dirty = true; draw(); }
  }
  /** The pivot table's fields as a form: up to three down the side, one across, up to three values each summed,
   *  counted or averaged, a report filter and dates grouped. Null when cancelled or not filled in right. */
  async function pivotForm(title: string, heads: string[], pv: Pivot | null, guess: { rows: string; val: string }, ok: string): Promise<Pick<Pivot, 'rows' | 'cols' | 'values' | 'filters' | 'group'> | null> {
    const opt = heads.map(h => [h, h] as [string, string]), none: [string, string] = ['', t('Nothing')];
    /* the two Excel has that the form adds only when the pivot already uses them */
    const fns: [string, string][] = [['sum', t('Sum')], ['count', t('Count')], ['average', t('Average')], ['max', t('Largest')], ['min', t('Smallest')], ...(pv?.values.some(x => x.fn === 'countNums') ? [['countNums', t('Count numbers')] as [string, string]] : []), ...(pv?.values.some(x => x.fn === 'product') ? [['product', t('Product')] as [string, string]] : [])];
    const g0 = pv?.group?.[0], f0 = pv?.filters?.[0];
    const v = await askForm(title, [
      { k: 'select', id: 'r1', label: t('Down the side'), value: pv?.rows[0] ?? guess.rows, raw: true, options: opt },
      { k: 'select', id: 'r2', label: t('Then down the side'), value: pv?.rows[1] ?? '', raw: true, options: [none, ...opt] },
      { k: 'select', id: 'r3', label: t('Then down the side'), value: pv?.rows[2] ?? '', raw: true, options: [none, ...opt] },
      { k: 'select', id: 'cols', label: t('Across the top'), value: pv?.cols[0] ?? '', raw: true, options: [none, ...opt] },
      ...[1, 2, 3].flatMap(i => [
        { k: 'select' as const, id: `v${i}`, label: i === 1 ? t('Values') : t('And values'), value: pv?.values[i - 1]?.field ?? (i === 1 ? guess.val : ''), raw: true, options: i === 1 ? opt : [none, ...opt] },
        { k: 'select' as const, id: `f${i}`, label: t('Worked out as'), value: pv?.values[i - 1]?.fn ?? 'sum', raw: true, options: fns },
      ]),
      { k: 'select', id: 'gf', label: t('Group dates in'), value: g0?.field ?? '', raw: true, options: [none, ...opt] },
      { k: 'select', id: 'gby', label: t('By'), value: g0?.by ?? 'month', raw: true, options: [['month', t('Month')], ['quarter', t('Quarter')], ['year', t('Year')]] },
      { k: 'select', id: 'ff', label: t('Only rows whose'), value: f0?.field ?? '', raw: true, options: [none, ...opt] },
      { k: 'text', id: 'fv', label: t('Is one of (separated by commas)'), value: f0?.vals.join(', ') ?? '', raw: true },
    ], ok, t('Excel keeps it as a pivot table with one field down the side and one value (or several values and nothing across); otherwise its cells are saved as they are.'));
    if (!v) return null;
    const rows = [v.r1, v.r2, v.r3].map(String).filter(Boolean), cols = v.cols ? [String(v.cols)] : [];
    if (new Set([...rows, ...cols]).size !== rows.length + cols.length) { toast(t('Use each field once down the side and across the top.')); return null; }
    const word = (fn: string) => ({ sum: 'Sum', count: 'Count', average: 'Average', max: 'Max', min: 'Min', countNums: 'Count', product: 'Product' } as Record<string, string>)[fn] ?? 'Sum';
    /* a value left as it was keeps its own name ("Total"); fields past the form's three stay as they were */
    const values = [1, 2, 3].filter(i => v[`v${i}`]).map(i => { const field = String(v[`v${i}`]), fn = String(v[`f${i}`]) as PivotFn, old = pv?.values[i - 1]; return { field, fn, name: old && old.field === field && old.fn === fn ? old.name : `${word(fn)} of ${field}` }; });
    for (const x of pv?.values.slice(3) ?? []) values.push({ ...x });
    for (const r of pv?.rows.slice(3) ?? []) if (!rows.includes(r) && !cols.includes(r)) rows.push(r);
    const out: Pick<Pivot, 'rows' | 'cols' | 'values' | 'filters' | 'group'> = { rows, cols, values };
    if (v.gf) out.group = [{ field: String(v.gf), by: v.gby as 'month' }];
    const fv = String(v.fv ?? '').split(',').map(x => x.trim()).filter(Boolean);
    if (v.ff && fv.length) out.filters = [{ field: String(v.ff), vals: fv }];
    return out;
  }
  /** A new pivot table from the cells round the cursor (their first row naming the fields), on a sheet of its own,
   *  laid out in the pivot form. Saved as Excel's own where Excel's file can hold the layout. */
  async function newPivot() {
    const s = sheet(), g = range();
    const b = g.r1 === g.r2 && g.c1 === g.c2 ? currentRegion(s, sel.r, sel.c, ROWS, COLS) : g;
    const heads: string[] = []; for (let c = b.c1; c <= b.c2; c++) heads.push(String(s.cells.has(key(b.r1, c)) || calc.spilled(s.name, b.r1, c) ? show(calc.value(s.name, b.r1, c)) : '').trim());
    if (b.r2 <= b.r1 || heads.length < 2 || heads.some(h => !h) || new Set(heads.map(h => h.toLowerCase())).size !== heads.length) { toast(t('Put the cursor in a table whose first row names each column (each name different), then try again.')); return; }
    const numeric = heads.find((_, i) => { for (let r = b.r1 + 1; r <= Math.min(b.r2, b.r1 + 50); r++) if (typeof calc.value(s.name, r, b.c1 + i) === 'number') return true; return false; }) ?? heads[heads.length - 1];
    const lay = await pivotForm(t('New pivot table'), heads, null, { rows: heads[0], val: numeric }, t('Make'));
    if (!lay) return;
    if (book.length >= MAX_SHEETS) { toast(t('A workbook can have up to {n} sheets.', { n: MAX_SHEETS }), 'bad'); return; }
    commit();
    /* Excel's names: "Sum of Sales" on a sheet "Pivot1", the table at A3 */
    let k = 1; while (book.some(x => x.name.toLowerCase() === `pivot${k}`) || book.some(x => x.pivots?.some(p => p.name === `PivotTable${k}`))) k++;
    const ps = newSheet(`Pivot${k}`), pv: Pivot = { name: `PivotTable${k}`, ref: 'A3', source: { sheet: s.name, ref: boxRef(b) }, ...lay };
    ps.pivots = [pv];
    book.splice(cur + 1, 0, ps); cur += 1; sel = { r: 2, c: 0, r2: 2, c2: 0 };
    await refreshPivots(pv, true);
    if (!fitsExcel(lay)) toast(t('In this layout {name} is saved to Excel as plain cells.', { name: pv.name }));
    dirty = true; draw(); grid.focus({ preventScroll: true });
  }
  /** Where a pivot's source cells are: a range on a sheet, or a table or a defined name standing for one. */
  function pivotSource(pv: NonNullable<Sheet['pivots']>[number], s: Sheet): { sn: string; ref?: string } {
    let sn = pv.source?.sheet ?? s.name, ref = pv.source?.ref;
    if (!ref && pv.source?.name) {
      const nm = pv.source.name, tb = book.flatMap(b => (b.tables ?? []).map(x => ({ b, x }))).find(q => q.x.name.toLowerCase() === nm.toLowerCase());
      if (tb) { sn = tb.b.name; ref = tb.x.ref; }
      else { const to = s.names?.[nm.toUpperCase()]?.replace(/^=/, '').replace(/\$/g, ''); const m = to && /^(?:'((?:[^']|'')+)'|([^!]+))!([A-Z]+\d+(?::[A-Z]+\d+)?|[A-Z]+:[A-Z]+|\d+:\d+)$/.exec(to);
        if (m) {
          sn = m[1]?.replace(/''/g, "'") ?? m[2]; ref = m[3];
          /* whole columns or rows: as far as the sheet is used */
          const on = book.find(b => b.name === sn), [a, b] = ref.split(':'), u = on ? used(on) : { rows: 0, cols: 0 };
          if (/^[A-Z]+$/.test(a)) ref = u.rows ? `${a}1:${b}${u.rows}` : undefined;
          else if (/^\d+$/.test(a)) ref = u.cols ? `A${a}:${colName(u.cols - 1)}${Math.min(Number(b), Math.max(Number(a), u.rows))}` : undefined;
        }
      }
    }
    return { sn, ref };
  }
  /** The pivot table the cursor is in, if any. */
  const pivotAt = () => sheet().pivots?.find(p => { const b = refBox(p.ref.includes(':') ? p.ref : `${p.ref}:${p.ref}`); return !!b && sel.r >= b.r1 && sel.r <= b.r2 && sel.c >= b.c1 && sel.c <= b.c2; });
  /** The pivot table the cursor is in, laid out again in the pivot form. */
  async function editPivot() {
    const pv = pivotAt(); if (!pv) return;
    const { sn, ref } = pivotSource(pv, sheet()), src = book.find(x => x.name === sn), b = ref ? refBox(ref.includes(':') ? ref : `${ref}:${ref}`) : null;
    if (!src || !b) { toast(t('This pivot table\'s source cells are not in the workbook, so it cannot be changed here.'), 'bad'); return; }
    freshValues();
    const heads: string[] = []; for (let c = b.c1; c <= b.c2; c++) heads.push(String(src.cells.has(key(b.r1, c)) || calc.spilled(sn, b.r1, c) ? show(calc.value(sn, b.r1, c)) : '').trim());
    const lay = await pivotForm(t('Edit {name}', { name: pv.name }), heads.filter(Boolean), pv, { rows: pv.rows[0] ?? heads[0], val: pv.values[0]?.field ?? heads[0] }, t('Apply'));
    if (!lay) return;
    /* (Excel's own pivot table, in a layout that cannot be written for Excel: said before it is lost) */
    if (pv.part && (pv.odd || !fitsExcel(lay)) && !(await ask(fitsExcel(lay) ? t('{name} has filters, grouping or calculations from Excel that this layout replaces. Apply it?', { name: pv.name }) : t('In this layout {name} is saved to Excel as plain cells, no longer a pivot table. Apply it?', { name: pv.name }), t('Apply')))) return;
    commit();
    Object.assign(pv, lay); delete pv.odd;
    for (const k of ['filters', 'group'] as const) if (!lay[k]) delete pv[k];
    /* a pivot made from a table keeps its table, and saves with the cells the table covers */
    if (!pv.source?.ref) pv.source = { ...pv.source, sheet: sn, ref };
    /* a pivot Excel made: its own part no longer says what it shows, so a new one takes its place when saved */
    if (pv.part) pv.was = pv.part;
    delete pv.part; delete pv.cache;
    await refreshPivots(pv, true);
    dirty = true; draw(); grid.focus({ preventScroll: true });
  }
  /** Asks how the sheet prints (and is made into a PDF). */
  async function pageSetup() {
    const s = sheet(), pr = s.print ?? {}, g = range();
    const v = await askForm(t('Page setup'), [
      { k: 'select', id: 'paper', label: t('Paper'), value: pr.paper ?? 'auto', raw: true, options: [['auto', t('As for my region')], ['a4', 'A4'], ['letter', t('Letter')], ['legal', t('Legal')], ['a3', 'A3']] },
      { k: 'select', id: 'way', label: t('Way up'), value: pr.land === undefined && !s.print ? 'auto' : pr.land ? 'land' : 'port', raw: true, options: [['auto', t('Turned when the columns are wide')], ['port', t('Portrait')], ['land', t('Landscape')]] },
      { k: 'select', id: 'fit', label: t('Size'), value: pr.fitH ? 'page' : pr.fitW ? 'width' : pr.scale ? 'scale' : s.print ? 'scale' : 'width', raw: true, options: [['width', t('Fit to the page width')], ['page', t('Fit on one page')], ['scale', t('At a scale')]] },
      { k: 'number', id: 'pct', label: t('Scale'), value: pr.scale ?? 100, min: 10, max: 400, step: 5, unit: '%' },
      { k: 'text', id: 'area', label: t('Cells to print'), value: pr.area ?? '', placeholder: g.r1 !== g.r2 || g.c1 !== g.c2 ? refOf(g) : t('All of them'), raw: true },
      { k: 'text', id: 'titles', label: t('Rows on every page'), value: pr.titles ? (pr.titles[0] === pr.titles[1] ? String(pr.titles[0] + 1) : `${pr.titles[0] + 1}:${pr.titles[1] + 1}`) : '', placeholder: '1', raw: true },
      { k: 'text', id: 'tcols', label: t('Columns on every page'), value: pr.titleCols ? (pr.titleCols[0] === pr.titleCols[1] ? colName(pr.titleCols[0]) : `${colName(pr.titleCols[0])}:${colName(pr.titleCols[1])}`) : '', placeholder: 'A', raw: true },
      { k: 'text', id: 'breaks', label: t('New page before rows'), value: (pr.breaks ?? []).map(r => r + 1).join(', '), placeholder: '20, 40', raw: true },
      { k: 'text', id: 'cbreaks', label: t('New page before columns'), value: (pr.colBreaks ?? []).map(colName).join(', '), placeholder: 'F', raw: true },
      { k: 'check', id: 'grid', label: t('Print the gridlines'), value: s.print ? !!pr.grid : true, raw: true },
      { k: 'check', id: 'center', label: t('Centre on the page'), value: !!pr.center, raw: true },
    ], t('Apply'));
    if (!v) return;
    const area = String(v.area ?? '').trim().toUpperCase().replace(/\$/g, ''), titles = String(v.titles ?? '').trim();
    if (area && !refBox(area.includes(':') ? area : `${area}:${area}`)) { toast(t('Type the cells as a range, such as A1:F40.')); return; }
    const tm = /^(\d+)(?::(\d+))?$/.exec(titles);
    if (titles && !tm) { toast(t('Type the rows as a number, or two numbers such as 1:2.')); return; }
    const tcols = String(v.tcols ?? '').trim().toUpperCase().replace(/\$/g, ''), cm = /^([A-Z]{1,3})(?::([A-Z]{1,3}))?$/.exec(tcols);
    if (tcols && !cm) { toast(t('Type the columns as a letter, or two letters such as A:B.')); return; }
    const rowList = String(v.breaks ?? '').split(/[,;\s]+/).filter(Boolean), colList = String(v.cbreaks ?? '').toUpperCase().split(/[,;\s]+/).filter(Boolean);
    if (rowList.some(x => !/^\d+$/.test(x) || Number(x) < 2) || colList.some(x => !/^[A-Z]{1,3}$/.test(x) || x === 'A')) { toast(t('Type page breaks as row numbers (20, 40) and column letters (F, K).')); return; }
    const next: NonNullable<Sheet['print']> = { ...(pr.margins ? { margins: pr.margins } : {}) };
    if (v.paper !== 'auto') next.paper = v.paper as 'a4';
    if (v.way !== 'auto') next.land = v.way === 'land';
    if (v.fit === 'page') { next.fitW = 1; next.fitH = 1; } else if (v.fit === 'scale') { const pc = Math.round(Number(v.pct) || 100); if (pc !== 100) next.scale = Math.max(10, Math.min(400, pc)); } else { next.fitW = 1; next.fitH = 0; }
    if (cm) { const a = colIndex(cm[1]), b = colIndex(cm[2] ?? cm[1]); next.titleCols = [Math.min(a, b), Math.max(a, b)]; }
    if (rowList.length) next.breaks = [...new Set(rowList.map(x => Number(x) - 1))].sort((a, b) => a - b).slice(0, 1000);
    if (colList.length) next.colBreaks = [...new Set(colList.map(colIndex))].sort((a, b) => a - b).slice(0, 200);
    if (pr.head) next.head = pr.head; if (pr.foot) next.foot = pr.foot; if (pr.areas) next.areas = pr.areas;
    if (area) next.area = area.includes(':') ? area : `${area}:${area}`;
    if (tm) { const a = Number(tm[1]) - 1, b = Number(tm[2] ?? tm[1]) - 1; next.titles = [Math.max(0, Math.min(a, b)), Math.max(0, a, b)]; }
    if (v.grid) next.grid = true; if (v.center) next.center = true;
    commit();
    // a sheet printed as PDFBrick prints it by default (gridlines, fitted to the width) keeps no settings
    if (Object.keys(next).length === 3 && next.grid && next.fitW === 1 && next.fitH === 0 && !s.print) delete s.print; else s.print = next;
    dirty = true; draw(); grid.focus({ preventScroll: true });
  }
  /** The formula arrows as one drawing over the grid: a box round each range read, an arrow to the formula's cell. */
  function arrowSvg(W: number, H: number, rtl: boolean): string {
    if (!arrows) return '';
    const s = sheet(), tw = W + HEAD_W, X = (x: number) => (rtl ? tw - x : x);
    const mid = (r: number, c: number) => ({ x: X(HEAD_W + colX(c) + width(c) / 2), y: ROW_H + rowY(r) + height(r) / 2 });
    const parts: string[] = [];
    const line = (a: { x: number; y: number }, b: { x: number; y: number }) => parts.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" marker-end="url(#sarrow)"/><circle cx="${a.x}" cy="${a.y}" r="3"/>`);
    const here = mid(arrows.r, arrows.c);
    if (arrows.dir === 'in') {
      for (const a of readsOf(plainRefs(s.cells.get(key(arrows.r, arrows.c)) ?? '', book, { sheet: s.name, r: arrows.r, c: arrows.c }))) {
        if (!sameSheet(a, s.name)) continue;
        if (a.r1 !== a.r2 || a.c1 !== a.c2) { const x1 = X(HEAD_W + colX(a.c1)), x2 = X(HEAD_W + colX(a.c2 + 1)); parts.push(`<rect x="${Math.min(x1, x2)}" y="${ROW_H + rowY(a.r1)}" width="${Math.abs(x2 - x1)}" height="${rowY(a.r2 + 1) - rowY(a.r1)}"/>`); }
        line(mid(a.r1, a.c1), here);
      }
    } else for (const x of arrows.readers ?? []) line(here, mid(x.r, x.c));
    return `<svg class="farrows" aria-hidden="true" style="width:${tw}px;height:${H + ROW_H}px"><defs><marker id="sarrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z"/></marker></defs>${parts.join('')}</svg>`;
  }
  /** Shows the cells the selected cell's formula reads, or the formulas that read it. */
  function showArrows(dir: 'in' | 'out') {
    const s = sheet(), raw = s.cells.get(key(sel.r, sel.c)) ?? '';
    if (dir === 'in') {
      if (!raw.startsWith('=')) { toast(t('The selected cell has no formula. Pick a cell with one to see the cells it uses.')); return; }
      const reads = readsOf(plainRefs(raw, book, { sheet: s.name, r: sel.r, c: sel.c })), away = reads.filter(a => !sameSheet(a, s.name));
      if (!reads.length) { toast(t('This formula uses no other cells.')); return; }
      // cells on other sheets cannot be drawn to: they are listed, each one a way to go there
      if (away.length) awayMenu(away.map(a => ({ sheet: book.find(b => b.name.toLowerCase() === a.sheet!.toLowerCase())?.name ?? a.sheet!, r: a.r1, c: a.c1, text: `${sheetRef(a.sheet!)}!${addr(a.r1, a.c1)}${a.r2 !== a.r1 || a.c2 !== a.c1 ? `:${addr(a.r2, a.c2)}` : ''}` })), t('Also uses, on other sheets:'));
    }
    /* the formulas reading it are found once, not at every redraw; those on other sheets are listed */
    const readers = dir === 'out' ? readersOf(book, s.name, s.name, sel.r, sel.c) : undefined;
    if (dir === 'out') {
      const elsewhere = book.filter(b => b !== s).flatMap(b => readersOf(book, b.name, s.name, sel.r, sel.c, 50)).slice(0, 50);
      if (elsewhere.length) awayMenu(elsewhere.map(x => ({ ...x, text: `${sheetRef(x.sheet)}!${addr(x.r, x.c)}` })), t('Also used by formulas on other sheets:'));
      if (!readers!.length) { if (!elsewhere.length) toast(t('No formula uses the selected cell.')); return; }
    }
    arrows = { r: sel.r, c: sel.c, dir, readers }; draw();
  }
  /** A list of cells on other sheets: picking one goes there. */
  function awayMenu(list: { sheet: string; r: number; c: number; text: string }[], head: string) {
    const b = el.querySelector<HTMLElement>('[data-c="data"]')!;
    void import('./finish').then(F => F.menu(b, `<p class="mhead">${esc(head)}</p>` + list.map((x, i) => `<button role="menuitem" data-k="${i}" class="logoitem"><span><b>${esc(x.text)}</b></span></button>`).join(''), k => {
      const x = list[Number(k)]; if (!x) return;
      const i = book.findIndex(q => q.name === x.sheet); if (i < 0) return;
      cur = i; arrows = null; sel = { r: x.r, c: x.c, r2: x.r, c2: x.c }; move(0, 0); grid.focus({ preventScroll: true });
    }));
  }
  /** Evaluate formula: each part of the selected cell's formula with what it works out to, innermost first. */
  function evaluateSteps() {
    freshValues();
    const s = sheet(), raw = s.cells.get(key(sel.r, sel.c)) ?? '';
    if (!raw.startsWith('=')) { toast(t('The selected cell has no formula.')); return; }
    /* table columns (T1[Qty]) are read as the cells they stand for */
    const steps = formulaSteps(raw.includes('[') ? structured(raw, book.flatMap(b => (b.tables ?? []).map(t => ({ sheet: b.name, t }))), { sheet: s.name, r: sel.r, c: sel.c }, (s2, r2, c2) => book.find(b => b.name === s2)?.cells.get(key(r2, c2)) ?? '') : raw);
    if (!steps.length) { toast(t('This formula could not be read.')); return; }
    const fmt = calc.fmtAt(s.name, sel.r, sel.c, s.styles.get(key(sel.r, sel.c))?.fmt);
    const val = (f: string) => {
      const v = calc.evaluateBlock(s.name, `=${f}`, sel.r, sel.c);
      if (!Array.isArray(v)) return show(v, fmt);
      /* a block shows as Excel writes one: {1;2;3}, the first values of a big one */
      const rows = v as Val[][], cells = rows.slice(0, 6).map(row => row.slice(0, 6).map(x => show(x)).join(',') + (row.length > 6 ? ',…' : ''));
      return `{${cells.join(';')}${rows.length > 6 ? ';…' : ''}}`;
    };
    const rows = steps.slice(-300).map(f => `<div class="estep"><code>${esc((x => (x.length > 80 ? `${x.slice(0, 79)}…` : x))(formulaOut(`=${f}`).slice(1)))}</code><b>${esc(val(f))}</b></div>`).join('');
    const b = el.querySelector<HTMLElement>('[data-c="data"]')!;
    void import('./finish').then(F => F.menu(b, `<p class="mhead">${esc(t('{cell}, step by step', { cell: addr(sel.r, sel.c) }))}</p>${rows}`, () => undefined));
  }
  /** The block the cleaning works on: the selection, or the table round the cursor when one cell is selected. */
  const workBlock = () => { const g = range(); return g.r1 === g.r2 && g.c1 === g.c2 ? currentRegion(sheet(), sel.r, sel.c, ROWS, COLS) : g; };
  /** A change that turned out to change nothing: the step it kept for Undo goes, and the window is as it was. */
  let before: { dirty: boolean; redo: string[][] } | null = null;
  let undoWas: string[][] = [];
  const step = () => { before = { dirty, redo: [...redo] }; undoWas = [...undo]; commit(); };
  const noStep = () => { undo.length = 0; undo.push(...undoWas); if (before) { dirty = before.dirty; redo.push(...before.redo); } before = null; };
  async function dedupe() {
    const s = sheet(), blk = block(), u = used(s);
    /* (a whole column selected stops at the last filled row) */
    const b = { ...blk.b, r2: Math.min(blk.b.r2, Math.max(blk.b.r1, u.rows - 1)) };
    if (b.r2 <= b.r1) { toast(t('Select the rows to check, or put the cursor in a table.')); return; }
    freshValues(); if (spillIn(b)) return;
    if ((s.hiddenRows ?? []).some(r => r >= b.r1 && r <= b.r2)) { toast(t('Some of these rows are hidden or filtered out. Show all rows first, so nothing hidden is taken out.'), 'bad'); return; }
    const head = blk.header;
    const names = Array.from({ length: b.c2 - b.c1 + 1 }, (_, k) => (head ? shownText(b.r1, b.c1 + k).trim() : '') || colName(b.c1 + k));
    const v = await askForm(t('Remove duplicates'), [
      { k: 'check', id: 'head', label: t('The first row names the columns'), value: head },
      ...names.map((n, k) => ({ k: 'check' as const, id: `c${k}`, label: n, value: true, raw: true })),
    ], t('Remove'), t('Rows whose ticked columns match an earlier row are taken out; the rows below move up. Letter case and spaces at the ends do not count.'));
    if (!v) return;
    const cols = names.map((_, k) => (v[`c${k}`] ? b.c1 + k : -1)).filter(c => c >= 0);
    if (!cols.length) { toast(t('Tick at least one column.')); return; }
    freshValues(); step();
    const n = removeDuplicates(s, b, !!v.head, cellValue, cols, book);
    if (n === 'merged') { noStep(); toast(t('Merged cells are in the way. Unmerge them first.'), 'bad'); return; }
    if (!n) { noStep(); toast(t('No duplicate rows were found.')); return; }
    /* a table ends where its rows now end, its total row (left out of the check) moved up under them */
    const tb = tableAt(b.r1, b.c1), tbb = tb && tBox(tb.ref);
    if (tb && tbb && tbb.c1 === b.c1 && tbb.c2 === b.c2) {
      if (tb.totals) followRow(book, s, tbb.r2, tbb.r2 - n, tbb.c1, tbb.c2);
      if (tb.totals) for (let c = tbb.c1; c <= tbb.c2; c++) { const k = key(tbb.r2, c), to = key(tbb.r2 - n, c), raw = s.cells.get(k), st = s.styles.get(k); s.cells.delete(k); s.styles.delete(k); if (raw !== undefined) s.cells.set(to, raw); if (st !== undefined) s.styles.set(to, st); }
      tb.ref = boxRef({ ...tbb, r2: tbb.r2 - n });
    }
    dirty = true; draw(); toast(tn(n, '{n} duplicate row removed.', '{n} duplicate rows removed.'));
  }
  async function cleanText() {
    const v = await askForm(t('Clean text'), [{ k: 'select', id: 'how', label: t('Change'), value: 'trim', raw: true, options: [['trim', t('Remove extra spaces')], ['upper', t('UPPER CASE')], ['lower', t('lower case')], ['proper', t('Capital At The Start Of Each Word')]] }], t('Apply'), t('In the selected cells (or the table round the cursor). Formulas, numbers and dates stay as they are.'));
    if (!v) return;
    freshValues(); if (spillIn(workBlock())) return;
    step();
    const n = changeText(sheet(), workBlock(), String(v.how) as TextChange, currentLang());
    if (!n) { noStep(); toast(t('Nothing needed changing.')); return; }
    dirty = true; draw(); toast(tn(n, '{n} cell changed.', '{n} cells changed.'));
  }
  async function splitCol() {
    const g = range(), b = g.r1 === g.r2 ? currentRegion(sheet(), sel.r, sel.c, ROWS, COLS) : g, c = sel.c;
    freshValues(); if (spillIn({ r1: b.r1, c1: Math.min(c, COLS - 1), r2: b.r2, c2: COLS - 1 })) return;
    const v = await askForm(t('Split column'), [
      { k: 'select', id: 'sep', label: t('Split at'), value: ',', raw: true, options: [[',', t('Comma')], [';', t('Semicolon')], [' ', t('Spaces')], ['\t', t('Tab')], ['|', '|'], ['other', t('Other…')]] },
      { k: 'text', id: 'other', label: t('Other separator'), value: '', raw: true },
    ], t('Split'), t('Column {col}, rows {from} to {to}: each piece goes into the next column to the right.', { col: colName(c), from: b.r1 + 1, to: b.r2 + 1 }));
    if (!v) return;
    const sep = v.sep === 'other' ? String(v.other ?? '') : String(v.sep);
    if (!sep) { toast(t('Type the separator to split at.')); return; }
    const plan = splitPlan(sheet(), c, b.r1, b.r2, sep);
    if (plan.width < 2) { toast(t('No cell in that column has the separator.')); return; }
    if ((sheet().merges ?? []).map(mergeBox).some(m => m && m.r2 >= b.r1 && m.r1 <= b.r2 && m.c2 >= c && m.c1 <= c + plan.width - 1)) { toast(t('Merged cells are in the way. Unmerge them first.'), 'bad'); return; }
    if (plan.covers && !(await ask(tn(plan.covers, '{n} filled cell to the right would be written over. Split anyway?', '{n} filled cells to the right would be written over. Split anyway?'), t('Split')))) return;
    commit();
    const n = splitColumn(sheet(), c, b.r1, b.r2, sep);
    dirty = true; draw(); toast(tn(n, '{n} cell split.', '{n} cells split.'));
  }
  async function joinCols() {
    const g = range();
    if (g.c1 === g.c2) { toast(t('Select the columns to join (two or more side by side).')); return; }
    freshValues(); if (spillIn(g)) return;
    const v = await askForm(t('Join columns'), [{ k: 'select', id: 'sep', label: t('Between the values'), value: ' ', raw: true, options: [[' ', t('A space')], [', ', t('A comma')], ['; ', t('A semicolon')], ['', t('Nothing')], ['\n', t('A new line')]] }], t('Join'), t('Each row\'s values go into column {col}, as shown; the other columns are emptied.', { col: colName(g.c1) }));
    if (!v) return;
    freshValues(); commit();
    const n = joinColumns(sheet(), g, String(v.sep), (r, c) => {
      /* (a long number shows shortened, 1.23457E+18: its digits are joined, as they are in the cell) */
      const shown = shownText(r, c), raw = sheet().cells.get(key(r, c)) ?? ''; if (!/\dE[+-]\d/.test(shown)) return shown;
      const n = calc.value(sheet().name, r, c); return /^-?\d+$/.test(raw) ? raw : typeof n === 'number' && Math.abs(n) < 1e21 ? n.toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: 15 }) : shown;
    });
    dirty = true; draw(); toast(tn(n, '{n} row joined.', '{n} rows joined.'));
  }
  async function combineFiles() {
    const { pickWith } = await import('../app/dom');
    const files = await pickWith('.csv,.tsv,.txt,.xlsx,.xlsm', true);
    if (!files.length) return;
    if (files.length > 200) { toast(t('Pick up to 200 files at a time.'), 'bad'); return; }
    const v = await askForm(t('Combine files'), [{ k: 'check', id: 'head', label: t('Each file starts with a row naming its columns'), value: true }], t('Combine'), tn(files.length, 'The rows of {n} file go on a new sheet, each with the file it came from.', 'The rows of {n} files go on a new sheet, each with the file it came from.'));
    if (!v) return;
    const tables: { name: string; rows: string[][] }[] = [], bad: string[] = [], firstOnly: string[] = [], cut: string[] = [], check: string[][] = [];
    for (const f of files) {
      try {
        if (/\.xls[xm]$/i.test(f.name)) {
          const all = readXlsx(f.bytes), sh = all[0]; if (!sh) continue;
          if (all.length > 1) firstOnly.push(f.name);
          const got = rowsToCombine(all, !!v.head); if (got.cut) cut.push(f.name);
          tables.push({ name: f.name, rows: got.rows });
        } else { const tb = readTable(f.bytes, f.name); tables.push({ name: f.name, rows: tb.rows }); if (tb.notes.length) check.push([f.name, tb.notes[0]]); }
      } catch { bad.push(f.name); }
    }
    const { rows, odd } = combineTables(tables, !!v.head, t('File'));
    if (!rows.length) { toast(t('Those files have no rows.')); return; }
    if (rows.length > 1_048_576) { toast(t('Together those files have more rows than a sheet can hold.'), 'bad'); return; }
    if (book.length >= MAX_SHEETS) { toast(t('A workbook can have up to {n} sheets.', { n: MAX_SHEETS }), 'bad'); return; }
    commit();
    let k = 1; while (book.some(x => x.name.toLowerCase() === (k === 1 ? 'combined' : `combined${k}`))) k++;
    /* what was text in the files stays text: =SUM(A1) or -x from a CSV is never made a live formula */
    const ns = combinedSheet(rows, k === 1 ? 'Combined' : `Combined${k}`);
    book.splice(cur + 1, 0, ns); cur += 1; sel = { r: 0, c: 0, r2: 0, c2: 0 };
    dirty = true; draw(); grid.focus({ preventScroll: true });
    const notes = [tn(rows.length - (v.head ? 1 : 0), '{n} row combined.', '{n} rows combined.')];
    if (odd.length) notes.push(t('These files name their columns differently, so their first row was kept as a row: {files}.', { files: odd.join(', ') }));
    if (bad.length) notes.push(t('These files could not be read: {files}.', { files: bad.join(', ') }));
    if (firstOnly.length) notes.push(t('Only the first sheet of these workbooks was used: {files}.', { files: firstOnly.join(', ') }));
    if (cut.length) notes.push(t('Only the first 200,000 rows of these files were used: {files}.', { files: cut.join(', ') }));
    if (check.length) notes.push(`${check[0][0]}: ${check[0][1]}`);
    if (check.length > 1) notes.push(t('Check these files too: {files}.', { files: check.slice(1).map(x => x[0]).join(', ') }));
    toast(notes.join(' '), check.length || odd.length || bad.length || firstOnly.length || cut.length ? 'bad' : undefined);
  }
  async function seekGoal() {
    const s = sheet(), here = s.cells.get(key(sel.r, sel.c)) ?? '';
    const v = await askForm(t('Goal Seek'), [
      { k: 'text', id: 'set', label: t('Cell with the formula'), value: here.startsWith('=') ? addr(sel.r, sel.c) : '', raw: true, required: true },
      { k: 'text', id: 'to', label: t('Result wanted'), value: '', raw: true, required: true },
      { k: 'text', id: 'by', label: t('By changing cell'), value: '', raw: true, required: true },
    ], t('Find'), t('PDFBrick tries values in the changing cell until the formula gives the result wanted.'));
    if (!v) return;
    const set = parseRef(String(v.set).trim().replace(/\$/g, '').toUpperCase()), by = parseRef(String(v.by).trim().replace(/\$/g, '').toUpperCase()), target = literal(String(v.to).trim());
    if (!set || !(s.cells.get(key(set.r, set.c)) ?? '').startsWith('=')) { toast(t('The first cell must hold a formula.'), 'bad'); return; }
    if (!by || (s.cells.get(key(by.r, by.c)) ?? '').startsWith('=')) { toast(t('The changing cell must hold a number, not a formula.'), 'bad'); return; }
    if (typeof target !== 'number') { toast(t('The result wanted must be a number.'), 'bad'); return; }
    const k = key(by.r, by.c), was = s.cells.get(k);
    const start = typeof literal(was ?? '') === 'number' ? (literal(was ?? '') as number) : 0;
    const tryX = (x: number) => { s.cells.set(k, String(x)); calc.reset(); return calc.value(s.name, set.r, set.c); };
    let found: number | null = null;
    try { found = goalSeek(tryX, target, start); }
    finally { if (was === undefined) s.cells.delete(k); else s.cells.set(k, was); calc.reset(); }
    if (found === null) { draw(); toast(t('No value was found that gives {target}.', { target: show(target) }), 'bad'); return; }
    const nice = Number(found.toPrecision(12));
    if (!(await ask(t('{cell} = {value} gives {target}. Put it in?', { cell: addr(by.r, by.c), value: show(nice), target: show(target) }), t('Put it in')))) { draw(); return; }
    commit(); s.cells.set(k, String(nice)); dirty = true; draw();
  }
  /** Takes the sheet's protection off, with its password when it has one. */
  async function unprotect() {
    const s = sheet(), p = s.protect!;
    if (hasPassword(p)) {
      const v = await askForm(t('Unprotect sheet'), [{ k: 'text', id: 'pw', label: t('Password'), value: '', password: true, raw: true }], t('Unprotect'));
      if (!v) return;
      toast(t('Checking the password…'));
      if (!(await passwordOk(p, String(v.pw ?? '')))) { toast(t('That is not the sheet\'s password.'), 'bad'); return; }
    }
    if (book.indexOf(s) < 0) return;
    commit(); s.protect = { ...p, off: true }; dirty = true; draw();
    toast(t('The sheet can be changed. Saved like this, the file has no protection: Data ▸ Protect sheet again puts it back.'), 'ok');
  }
  function dataMenu() {
    const s = sheet(), b = el.querySelector<HTMLElement>('[data-c="data"]')!;
    const item = (k: string, label: string, hint: string) => `<button role="menuitem" data-k="${k}" class="logoitem"><span><b>${esc(label)}</b><span>${esc(hint)}</span></span></button>`;
    const filtered = !!s.filter?.cols?.some(x => x.vals.length || x.cond || x.keep), hidden = s.hiddenRows?.length ?? 0;
    void import('./finish').then(F => F.menu(b, [
      item('sortaz', t('Sort A to Z'), t('Smallest first, by the column the cursor is in')),
      item('sortza', t('Sort Z to A'), t('Largest first, by the column the cursor is in')),
      item('sortby', t('Sort by several columns'), t('Up to three columns, each A to Z or Z to A')),
      ...(s.filter || !tableAt(sel.r, sel.c) ? [item('filter', s.filter ? t('Remove the filter') : t('Filter'), s.filter ? t('Every row shows again') : t('A button on each heading to choose the rows shown'))] : []),
      ...(tableAt(sel.r, sel.c) ? [item('total', tableAt(sel.r, sel.c)!.totals ? t('Remove the total row') : t('Total row'), tableAt(sel.r, sel.c)!.totals ? t('The table ends with its data') : t('Sums under the table\'s number columns')), item('untable', t('Convert to a range'), t('The cells stay as they are; formulas keep their values'))]
        : [item('table', t('Format as table'), t('A named table with headings and banded rows; formulas can use its columns'))]),
      item('newpivot', t('New pivot table'), t('Sum up the table round the cursor on a sheet of its own')),
      ...(pivotAt() ? [item('editpivot', t('Edit pivot table'), t('Its fields down the side and across, its values, filter and date groups'))] : []),
      ...(book.some(b => b.pivots?.length) ? [item('pivot', t('Refresh pivot tables'), t('Work them out again from their source cells'))] : []),
      item('dedupe', t('Remove duplicates'), t('Rows that repeat an earlier row, in the selection or the table')),
      item('cleantext', t('Clean text'), t('Extra spaces out, or UPPER, lower or Capital case')),
      item('split', t('Split column'), t('At a comma, space or other separator, into the columns to the right')),
      item('join', t('Join columns'), t('The selected columns\' values into one, with a separator')),
      item('combine', t('Combine files'), t('Rows from several CSV or Excel files on one new sheet')),
      item('goal', t('Goal Seek'), t('The value a cell needs for a formula to give the result you want')),
      arrows ? item('noarrows', t('Hide formula arrows'), t('Take the arrows off the grid')) : item('arrowsin', t('Cells this formula uses'), t('Arrows from each cell the selected formula reads')),
      ...(arrows ? [] : [item('arrowsout', t('Formulas using this cell'), t('Arrows to each formula on this sheet that reads the selected cell'))]),
      item('steps', t('Evaluate formula'), t('Each part of the selected formula with what it works out to')),
      ...(s.protect ? [isOn(s) ? item('unprotect', t('Unprotect sheet'), hasPassword(s.protect) ? t('Its password is needed') : t('Lets every cell be changed')) : item('protect', t('Protect sheet again'), t('As it was when the file was opened'))] : []),
      item('print', t('Page setup'), t('Paper, way up, size, the cells printed and the rows on every page')),
      item('spark', t('Sparklines'), t('A small chart in a cell for each selected row')),
      ...(s.sparks?.some(x => { const p = parseRef(x.ref); return !!p && p.r >= range().r1 && p.r <= range().r2 && p.c >= range().c1 && p.c <= range().c2; }) ? [item('nospark', t('Remove sparklines'), t('From the selected cells'))] : []),
      item('inspect', t('Check workbook'), t('Formulas with errors, hidden sheets, rows and columns, broken names')),
      item('valid', t('Allowed values'), t('A list of choices, or numbers and dates in a range, for the selected cells')),
      item('cf', t('Highlight cells'), t('Colour the cells that meet a rule, or show colour scales and data bars')),
      ...(sheet().cf?.length ? [item('cfclear', t('Clear highlighting'), t('From the selected cells'))] : []),
      ...(filtered ? [item('clearf', t('Show all rows of the filter'), t('The filter stays on'))] : []),
      ...(hidden ? [item('unhide', t('Show hidden rows'), tn(hidden, '{n} row hidden', '{n} rows hidden'))] : []),
    ].join(''), k => {
      // the keyboard goes back to the cells (forms put it back themselves when they close)
      setTimeout(() => { if (!document.querySelector('dialog[open]')) grid.focus({ preventScroll: true }); });
      if (k === 'sortaz' || k === 'sortza') sortBy(k === 'sortza');
      else if (k === 'sortby') void sortMany();
      else if (k === 'filter') toggleFilter();
      else if (k === 'cf') void highlight();
      else if (k === 'valid') void allowedValues();
      else if (k === 'pivot') void refreshPivots();
      else if (k === 'unprotect') void unprotect();
      else if (k === 'protect') { commit(); delete sheet().protect!.off; dirty = true; draw(); toast(t('The sheet is protected again.'), 'ok'); }
      else if (k === 'newpivot') void newPivot();
      else if (k === 'editpivot') void editPivot();
      else if (k === 'print') void pageSetup();
      else if (k === 'inspect') void inspect();
      else if (k === 'spark') void addSparks();
      else if (k === 'nospark') { const g = range(); commit(); sheet().sparks = sheet().sparks?.filter(x => { const p = parseRef(x.ref); return !p || p.r < g.r1 || p.r > g.r2 || p.c < g.c1 || p.c > g.c2; }); if (!sheet().sparks?.length) delete sheet().sparks; dirty = true; draw(); }
      else if (k === 'dedupe') void dedupe();
      else if (k === 'cleantext') void cleanText();
      else if (k === 'split') void splitCol();
      else if (k === 'join') void joinCols();
      else if (k === 'combine') void combineFiles();
      else if (k === 'goal') void seekGoal();
      else if (k === 'arrowsin' || k === 'arrowsout') showArrows(k === 'arrowsin' ? 'in' : 'out');
      else if (k === 'noarrows') { arrows = null; draw(); }
      else if (k === 'steps') evaluateSteps();
      else if (k === 'table') makeTable();
      else if (k === 'total') { const tb = tableAt(sel.r, sel.c); if (tb) totalRow(tb); }
      else if (k === 'untable') { const tb = tableAt(sel.r, sel.c); if (tb) unTable(tb); }
      else if (k === 'cfclear') clearHighlight();
      else if (k === 'clearf') { commit(); delete sheet().filter!.cols; applyFilter(sheet(), shownText, ROWS, cellValue); dirty = true; draw(); }
      else if (k === 'unhide') { commit(); const sh = sheet(); delete sh.hiddenRows; if (sh.filter) delete sh.filter.cols; dirty = true; draw(); }
    }));
  }
  /** Sparklines: one small chart per selected row, in the column after the selection (or the one typed). */
  async function addSparks() {
    const g = range();
    if (g.c1 === g.c2 && g.r1 === g.r2) { toast(t('Select the numbers to draw: a row (or several rows) of them.')); return; }
    /* a single column of numbers is one sparkline, under it */
    const oneCol = g.c1 === g.c2;
    const v = await askForm(t('Sparklines'), [
      { k: 'select', id: 'type', label: t('Kind'), value: 'line', raw: true, options: [['line', t('Line')], ['column', t('Column')], ['stacked', t('Win/loss')]] },
      { k: 'text', id: 'at', label: oneCol ? t('In the cell') : t('In the column'), value: oneCol ? addr(g.r2 + 1, g.c1) : colName(g.c2 + 1), raw: true },
    ], t('Add'));
    if (!v) return;
    const at = String(v.at ?? '').trim().toUpperCase().replace(/\$/g, '');
    const s = sheet(), list = s.sparks ?? [], type = v.type as Spark['type'];
    const put = (ref: string, src: string) => { const i = list.findIndex(x => x.ref === ref); const sp: Spark = { ref, src, type }; if (i >= 0) list[i] = sp; else list.push(sp); };
    if (oneCol) { const p = parseRef(at); if (!p) { toast(t('Type a cell, such as {cell}.', { cell: addr(g.r2 + 1, g.c1) })); return; } commit(); put(addr(p.r, p.c), `${addr(g.r1, g.c1)}:${addr(g.r2, g.c1)}`); }
    else {
      if (!/^[A-Z]{1,3}$/.test(at)) { toast(t('Type a column letter, such as {col}.', { col: colName(g.c2 + 1) })); return; }
      const c = colIndex(at); if (c >= g.c1 && c <= g.c2) { toast(t('Put the sparklines outside the numbers they draw.')); return; }
      commit(); for (let r = g.r1; r <= Math.min(g.r2, g.r1 + 5000); r++) put(addr(r, c), `${addr(r, g.c1)}:${addr(r, g.c2)}`);
    }
    s.sparks = list; dirty = true; draw();
  }
  /** Check workbook: its findings as a list; picking one goes to its cell (or shows its hidden sheet). */
  async function inspect() {
    freshValues();
    const { inspectBook } = await import('./sheet-inspect');
    const parts = pkg ? officeLosses(/\.xls[xm]$/i.test(name) ? name : `${name}.xlsx`, pkg).filter(p => p !== UNCHECKED) : [];
    const found = inspectBook(book, calc, parts);
    if (!found.length) { toast(t('Nothing to check: no formula errors, nothing hidden.')); return; }
    const b = el.querySelector<HTMLElement>('[data-c="data"]')!;
    void import('./finish').then(F => F.menu(b, found.slice(0, 60).map((f, i) => `<button role="menuitem" data-k="${i}" class="logoitem"><span><b>${esc(f.text)}</b></span></button>`).join('') + (found.length > 60 ? `<p class="mhead">${esc(tn(found.length - 60, 'And {n} more.', 'And {n} more.'))}</p>` : ''), k => {
      const f = found[Number(k)]; if (!f) return;
      if (f.sheet) { commit(); const sh = book.find(x => x.name === f.sheet); if (sh) { sh.hidden = false; delete sh.deep; cur = book.indexOf(sh); dirty = true; } draw(); return; }
      if (f.at) { const i = book.findIndex(x => x.name === f.at!.sheet); if (i >= 0) { cur = i; arrows = null; sel = { r: f.at.r, c: f.at.c, r2: f.at.r, c2: f.at.c }; move(0, 0); grid.focus({ preventScroll: true }); } }
    }));
  }
  /** Sort by up to three columns: the first decides, the next settle ties. */
  async function sortMany() {
    freshValues();
    const { b, header } = block();
    if (b.r2 - b.r1 < (header ? 2 : 1)) { toast(t('Select the rows to sort, or a cell in a table of them.')); return; }
    if (spillIn(b)) return;
    const s = sheet(), cols: [string, string][] = [];
    for (let c = b.c1; c <= b.c2 && cols.length < 200; c++) { const h = header ? shownText(b.r1, c) : ''; cols.push([String(c), h ? `${colName(c)} · ${h}` : colName(c)]); }
    const none: [string, string][] = [['', t('(none)')]], ord: [string, string][] = [['az', t('A to Z')], ['za', t('Z to A')]];
    const v = await askForm(t('Sort by several columns'), [
      { k: 'select', id: 'c1', label: t('Sort by'), value: String(Math.max(b.c1, Math.min(b.c2, sel.c))), raw: true, options: cols }, { k: 'select', id: 'o1', label: t('Order'), value: 'az', raw: true, options: ord },
      { k: 'select', id: 'c2', label: t('Then by'), value: '', raw: true, options: [...none, ...cols] }, { k: 'select', id: 'o2', label: t('Order'), value: 'az', raw: true, options: ord },
      { k: 'select', id: 'c3', label: t('Then by'), value: '', raw: true, options: [...none, ...cols] }, { k: 'select', id: 'o3', label: t('Order'), value: 'az', raw: true, options: ord },
      { k: 'check', id: 'head', label: t('The first row is headings'), value: header, raw: true },
    ], t('Sort'));
    if (!v) return;
    const keys = [1, 2, 3].filter(i => v[`c${i}`] !== '').map(i => ({ c: Number(v[`c${i}`]), desc: v[`o${i}`] === 'za' }));
    commit();
    if (sortRows(s, b, keys, false, cellValue, !!v.head, lang()) === 'merged') { undo.pop(); toast(t('Unmerge the merged cells in these rows to sort them.'), 'bad'); return; }
    if (s.filter) applyFilter(s, shownText, ROWS, cellValue);
    dirty = true; draw(); grid.focus({ preventScroll: true });
  }
  /** A filter's condition for a column: numbers compared, text matched, the top or bottom N, above or below average. */
  async function condFilter(col: number, c1: number) {
    const sh = sheet(), was = sh.filter?.cols?.find(x => x.c === col - c1)?.cond;
    const ops: [FilterCond['op'], string][] = [['eq', t('equals')], ['ne', t('does not equal')], ['gt', t('is greater than')], ['ge', t('is at least')], ['lt', t('is less than')], ['le', t('is at most')], ['between', t('is between')], ['contains', t('contains')], ['begins', t('begins with')], ['ends', t('ends with')], ['top', t('is in the top (how many)')], ['bottom', t('is in the bottom (how many)')], ['above', t('is above average')], ['below', t('is below average')]];
    const v = await askForm(t('Show rows where {column}', { column: colName(col) }), [
      { k: 'select', id: 'op', label: t('Condition'), value: was?.op ?? 'gt', raw: true, options: ops },
      { k: 'text', id: 'a', label: t('Value'), value: was?.a ?? '', raw: true },
      { k: 'text', id: 'b', label: t('And (for between)'), value: was?.b ?? '', raw: true },
    ], t('Apply'));
    if (!v) return;
    const op = v.op as FilterCond['op'], a = String(v.a ?? '').trim(), b = String(v.b ?? '').trim();
    if (!['above', 'below'].includes(op) && !a) { toast(t('Type the value to compare with.')); return; }
    if (op === 'between' && !b) { toast(t('Type both ends of the range.')); return; }
    if ((op === 'top' || op === 'bottom') && !/^[1-9]\d{0,2}%?$/.test(a)) { toast(t('Type a whole number of rows, or a percent such as 10%.')); return; }
    commit();
    const f = sheet().filter!, cols = (f.cols ?? []).filter(x => x.c !== col - c1);
    cols.push({ c: col - c1, vals: [], cond: { op, ...(a ? { a } : {}), ...(op === 'between' ? { b } : {}) } });
    f.cols = cols;
    applyFilter(sheet(), shownText, ROWS, cellValue);
    dirty = true; draw(); grid.focus({ preventScroll: true });
  }
  /** A filter button's list: sort by the column, and tick the values whose rows are shown. */
  function openFilter(col: number, anchor: HTMLElement) {
    freshValues();
    const s = sheet(), f = s.filter && refBox(s.filter.ref); if (!f) return;
    const vals = columnValues(f, col, shownText, cellValue), shownNow = s.filter!.cols?.find(x => x.c === col - f.c1)?.vals;
    const MAX = 500, list = vals.slice(0, MAX);
    const m = document.createElement('div');
    m.className = 'menu fmenu'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', t('Filter {column}', { column: colName(col) }));
    const cond = s.filter!.cols?.find(x => x.c === col - f.c1)?.cond;
    m.innerHTML = `<button data-k="az">${esc(t('Sort A to Z'))}</button><button data-k="za">${esc(t('Sort Z to A'))}</button><hr>
      <button data-k="cond">${esc(cond ? t('Change the condition…') : t('Show rows where…'))}</button>${cond ? `<button data-k="nocond">${esc(t('Remove the condition'))}</button>` : ''}<hr>
      <label class="fall"><input type="checkbox" data-all ${!shownNow ? 'checked' : ''}> ${esc(t('Select all'))}</label>
      <div class="flist">${list.map((v, i) => `<label><input type="checkbox" data-i="${i}" ${!shownNow || shownNow.includes(v) ? 'checked' : ''}> ${v === '' ? `<i>${esc(t('(Blanks)'))}</i>` : `<bdi>${esc(v)}</bdi>`}</label>`).join('')}</div>
      ${vals.length > MAX ? `<p class="fmore">${esc(tn(vals.length - MAX, '{n} more value is not listed; it stays as it is.', '{n} more values are not listed; they stay as they are.'))}</p>` : ''}
      <div class="fbtns"><button class="primary" data-k="ok">${esc(t('OK'))}</button><button class="secondary" data-k="cancel">${esc(t('Cancel'))}</button></div>`;
    const r = anchor.getBoundingClientRect();
    Object.assign(m.style, { position: 'fixed', left: `${Math.max(8, Math.min(r.left, innerWidth - 268))}px`, top: `${r.bottom + 4}px` });
    document.body.append(m);
    const mh = m.getBoundingClientRect().height;
    if (r.bottom + 4 + mh > innerHeight - 8) m.style.top = `${Math.max(8, innerHeight - 8 - mh)}px`;
    if (document.documentElement.dir === 'rtl') m.style.left = `${Math.max(8, r.right - m.offsetWidth)}px`;
    const boxes = [...m.querySelectorAll<HTMLInputElement>('input[data-i]')], all = m.querySelector<HTMLInputElement>('input[data-all]')!;
    all.addEventListener('change', () => boxes.forEach(x => { x.checked = all.checked; }));
    boxes.forEach(x => x.addEventListener('change', () => { all.checked = boxes.every(y => y.checked); }));
    const quiet = () => { m.remove(); removeEventListener('pointerdown', out, true); removeEventListener('keydown', key_, true); };
    const close = () => { quiet(); grid.focus({ preventScroll: true }); };
    replaceMenu('.fmenu', m, quiet);
    const out = (e: Event) => { if (!m.contains(e.target as Node) && e.target !== anchor) close(); };
    const key_ = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    addEventListener('pointerdown', out, true); addEventListener('keydown', key_, true);
    m.addEventListener('click', e => {
      const k = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')?.dataset.k; if (!k) return;
      if (k === 'cancel') { close(); return; }
      if (k === 'az' || k === 'za') { close(); sortBy(k === 'za', col, { b: f, header: true }); return; }
      if (k === 'cond') { close(); void condFilter(col, f.c1); return; }
      if (k === 'nocond') { close(); commit(); const sh = sheet(), cols = (sh.filter!.cols ?? []).filter(x => x.c !== col - f.c1); if (cols.length) sh.filter!.cols = cols; else delete sh.filter!.cols; applyFilter(sh, shownText, ROWS, cellValue); dirty = true; draw(); return; }
      if (k !== 'ok') return;
      const chosen = list.filter((_, i) => boxes[i].checked), rest = vals.slice(MAX).filter(v => !shownNow || shownNow.includes(v));
      if (!chosen.length) { toast(t('Tick at least one value to show.')); return; }
      close();
      commit();
      const sh = sheet(), cols = (sh.filter!.cols ?? []).filter(x => x.c !== col - f.c1);
      if (chosen.length + rest.length < vals.length) cols.push({ c: col - f.c1, vals: [...chosen, ...rest] });
      if (cols.length) sh.filter!.cols = cols; else delete sh.filter!.cols;
      applyFilter(sh, shownText, ROWS, cellValue);
      dirty = true; draw();
    });
    boxes[0]?.focus();
  }

  // ---- find and replace, on this sheet
  const sfind = el.querySelector<HTMLFormElement>('.sfind')!, fwhat = sfind.querySelector<HTMLInputElement>('[data-fi="what"]')!, fwith = sfind.querySelector<HTMLInputElement>('[data-fi="with"]')!, found = sfind.querySelector<HTMLElement>('.sfound')!;
  function openFind() { finishEdit(true); sfind.hidden = false; draw(); fwhat.focus(); fwhat.select(); }
  /** The cells that hold the text (as shown, or as typed), row by row. */
  const hits = () => {
    const q = fwhat.value.toLowerCase(), s = sheet(); if (!q) return [];
    return [...s.cells.keys()].map(k => unkey(k)).filter(([r, c]) => !hidSet.has(r) && (shownText(r, c).toLowerCase().includes(q) || (s.cells.get(key(r, c)) ?? '').toLowerCase().includes(q))).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  };
  const say = (list: number[][], at: number) => { found.textContent = !fwhat.value ? '' : list.length ? t('{n} of {all}', { n: at + 1, all: list.length }) : t('Not found'); };
  function findNext(back = false) {
    const list = hits(); if (!list.length) { say(list, 0); return; }
    const after = ([r, c]: number[]) => r > sel.r || (r === sel.r && c > sel.c), before = ([r, c]: number[]) => r < sel.r || (r === sel.r && c < sel.c);
    const i = back ? list.findLastIndex(before) : list.findIndex(after), at = i >= 0 ? i : back ? list.length - 1 : 0, [r, c] = list[at];
    sel = { r, c, r2: r, c2: c }; move(0, 0, false); say(list, at);
  }
  /** The text swapped in the cells given, in what was typed in them; one step to undo. The number changed. */
  function swap(cells: number[][]): number {
    const re = new RegExp(fwhat.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), s = sheet(), todo = cells.flatMap(([r, c]) => { const raw = s.cells.get(key(r, c)) ?? '', now = raw.replace(re, () => fwith.value); return now === raw || locked(s, r, c) ? [] : [[r, c, now] as const]; });
    if (!todo.length) return 0;
    commit(); for (const [r, c, now] of todo) typedIn(r, c, now.startsWith('=') ? taken(now) : now); dirty = true; draw(); return todo.length;
  }
  sfind.addEventListener('submit', e => { e.preventDefault(); findNext(); });
  sfind.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); shutFind(); }
    else if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); findNext(true); }
  });
  const shutFind = () => { sfind.hidden = true; draw(); grid.focus({ preventScroll: true }); };
  sfind.addEventListener('click', e => {
    const k = (e.target as HTMLElement).closest<HTMLElement>('button[data-fi]')?.dataset.fi; if (!k) return;
    if (k === 'shut') { shutFind(); return; }
    const list = hits(), here = list.filter(([r, c]) => r === sel.r && c === sel.c); if (!fwhat.value) { fwhat.focus(); return; }
    if (k === 'one') { if (here.length) swap(here); findNext(); return; }
    const n = swap(list); found.textContent = n ? tn(n, '{n} cell changed', '{n} cells changed') : list.length ? t('Nothing could be replaced') : t('Not found');
  });

  // ---- borders
  let pen: Edge = { s: 'thin' };
  function borderMenu() {
    showStab('home');
    const names: [string, string][] = [['all', t('All borders')], ['outside', t('Outside borders')], ['inside', t('Inside borders')], ['none', t('No border')], ['top', t('Top border')], ['bottom', t('Bottom border')], ['left', t('Left border')], ['right', t('Right border')]];
    const lines: [string, string][] = [['thin', t('Thin')], ['medium', t('Medium')], ['thick', t('Thick')]];
    void import('./finish').then(F => {
      F.menu(el.querySelector<HTMLElement>('[data-c="borders"]')!, `<div class="bline" role="group" aria-label="${esc(t('Line'))}">${lines.map(([k, l]) => `<button type="button" data-bw="${k}" aria-pressed="${pen.s === k}"><i class="${k}"></i>${esc(l)}</button>`).join('')}<input type="color" value="${pen.c ?? '#16181D'}" aria-label="${esc(t('Line colour'))}" title="${esc(t('Line colour'))}"></div><div class="bpick">${names.map(([k, l]) => `<button type="button" role="menuitem" data-k="${k}">${ic(BORDERS[k])}<span>${esc(l)}</span></button>`).join('')}</div>`, putBorders);
      const m = document.querySelector<HTMLElement>('.finishmenu:has(.bpick)'); if (!m) return;
      m.classList.add('bmenu');
      m.addEventListener('click', e => { const w = (e.target as HTMLElement).closest<HTMLElement>('[data-bw]')?.dataset.bw; if (!w) return; pen = { ...pen, s: w }; m.querySelectorAll<HTMLElement>('[data-bw]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.bw === w))); });
      m.querySelector('input')!.addEventListener('input', e => { const c = (e.target as HTMLInputElement).value; pen = c.toLowerCase() === '#16181d' ? { s: pen.s } : { s: pen.s, c }; });
    });
  }
  /** Lines round or between the selected cells, as Excel's Borders menu puts them. A line belongs to both cells it runs
   *  between, so the neighbour's own line on that side is taken out with it: none stays behind after No border. */
  function putBorders(v: string) {
    commit();
    const g = workRange(), s = sheet(), side = (r: number, c: number, k: 'l' | 'r' | 't' | 'b', line: Edge | undefined) => {
      if (r < 0 || c < 0) return;
      const at = key(r, c), cur = { ...(s.styles.get(at) ?? {}) }, bd = { ...(cur.bd ?? {}) }; if (!line && !bd[k]) return;
      if (line) bd[k] = { ...line }; else delete bd[k];
      if (Object.keys(bd).length) cur.bd = bd; else delete cur.bd;
      if (Object.keys(cur).length) s.styles.set(at, cur); else s.styles.delete(at);
    };
    const line = v === 'none' ? undefined : pen, all = v === 'all' || v === 'none', out = all || v === 'outside', ins = all || v === 'inside';
    forRange((r, c) => {
      const L = c === g.c1, R = c === g.c2, T = r === g.r1, B = r === g.r2;
      if (L ? out || v === 'left' : ins) { side(r, c, 'l', line); side(r, c - 1, 'r', L ? undefined : line); }
      if (R ? out || v === 'right' : ins) { side(r, c, 'r', line); side(r, c + 1, 'l', R ? undefined : line); }
      if (T ? out || v === 'top' : ins) { side(r, c, 't', line); side(r - 1, c, 'b', T ? undefined : line); }
      if (B ? out || v === 'bottom' : ins) { side(r, c, 'b', line); side(r + 1, c, 't', B ? undefined : line); }
    });
    dirty = true; draw(); grid.focus({ preventScroll: true });
  }

  // ---- toolbar
  async function act(c: string, v?: string) {
    const st0 = sheet().styles.get(key(sel.r, sel.c)) ?? {};
    if (c === 'ask') { void import('../agent/chat-ui').then(m => m.toggleChat()); return; }
    if (c === 'cut' || c === 'copy') { clipKey(c); return; }
    if (c === 'paste') { void pasteHere(); return; }
    if (c === 'symbol') { symbolMenu(); return; }
    if (c === 'filenew') { finishEdit(true); openSheet(); return; }
    if (c === 'fileopen') { finishEdit(true); await (await import('../app/actions')).openFiles(); return; }
    if (c === 'filesave') { void save(); return; }
    if (c === 'filesaveas') { void saveMenu(c); return; }
    if (c === 'filepdf') { finishEdit(true); try { await saveAs('pdf'); } catch (e) { toast(t('Not saved: {reason}', { reason: t(String((e as Error)?.message ?? e)) }), 'bad'); } if (el.isConnected) grid.focus({ preventScroll: true }); return; }
    if (c === 'print') { try { await printBook(); } catch (e) { toast(t('Not printed: {reason}', { reason: t(String((e as Error)?.message ?? e)) }), 'bad'); } return; }
    if (c === 'undo' && undo.length) stepTo(undo, redo);
    else if (c === 'redo' && redo.length) stepTo(redo, undo);
    else if (c === 'b') return setStyle({ b: !st0.b });
    else if (c === 'i') return setStyle({ i: !st0.i });
    else if (c === 'u') return setStyle({ u: !st0.u });
    else if (c === 's') return setStyle({ s: !st0.s });
    else if (c === 'font' && v) { const own = sheet().base?.font ?? 'Calibri'; setStyle({ font: v === own ? undefined : v }); grid.focus({ preventScroll: true }); return; }
    else if (c === 'size' && Number(v)) { const own = sheet().base?.size ?? 11; setStyle({ size: Number(v) === own ? undefined : Number(v) }); grid.focus({ preventScroll: true }); return; }
    else if (c === 'wrap') return setStyle({ wrap: st0.wrap ? undefined : true });
    else if (c === 'vtop' || c === 'vmid' || c === 'vbot') return setStyle({ va: c === 'vtop' ? 'top' : c === 'vmid' ? 'center' : undefined });
    else if (c === 'plain') return setStyle(null);
    else if (c === 'paint') { painter = painter ? null : structuredClone(st0); if (painter) toast(t('Now select the cells that should look the same.')); draw(); return; }
    else if (c === 'cur') return setStyle({ fmt: st0.fmt === 'currency' ? undefined : 'currency', xl: undefined });
    else if (c === 'pct') return setStyle({ fmt: st0.fmt === 'percent' ? undefined : 'percent', xl: undefined });
    else if (c === 'decup' || c === 'decdown') {
      /* one decimal more or fewer than the cell shows now, for every selected cell */
      const v0 = calc.value(sheet().name, sel.r, sel.c), fmt = calc.fmtAt(sheet().name, sel.r, sel.c, st0.fmt);
      if (typeof v0 !== 'number' || fmt === 'date' || fmt === 'time') { toast(t('Select a number first.')); return; }
      const now = /[.,٫](\d+)\D*$/.exec(shownText(sel.r, sel.c).normalize('NFKC').replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[০-৯]/g, d => String(d.charCodeAt(0) - 0x9E6)))?.[1].length ?? 0;
      const grouped = Number.isInteger(v0) && st0.fmt && !st0.xl && now === 3 ? 0 : now, d = Math.max(0, Math.min(15, grouped + (c === 'decup' ? 1 : -1))), dec = d ? `.${'0'.repeat(d)}` : '';
      const kind = !fmt || fmt === 'general' || fmt === 'text' ? 'number' : fmt, code = kind === 'percent' ? `0${dec}%` : kind === 'currency' ? (st0.cur ? `#,##0${dec} [$${st0.cur}]` : `"$"#,##0${dec}`) : `${st0.fmt === 'number' && !/^0/.test(st0.xl?.code ?? '') ? '#,##0' : '0'}${dec}`;
      return setStyle({ fmt: kind, xl: { code, fmt: kind } });
    }
    else if (c === 'cf') { void highlight(); return; }
    else if (c === 'valid') { void allowedValues(); return; }
    else if (c === 'table') { makeTable(); return; }
    else if (c === 'sortaz' || c === 'sortza') { sortBy(c === 'sortza'); return; }
    else if (c === 'filter') { toggleFilter(); return; }
    else if (c === 'find') { openFind(); return; }
    else if (c === 'color') return setStyle({ color: v });
    else if (c === 'fill') return setStyle({ fill: v });
    else if (c === 'nofill') return setStyle({ fill: undefined });
    else if (c === 'left' || c === 'center' || c === 'right') return setStyle({ align: c, ...(c === 'center' ? { ind: undefined } : {}) });
    else if (c === 'indent' || c === 'outdent') {
      /* each cell one step from its own indent; one with no side of its own, or centred, stands at the left, as in Excel */
      if (c === 'outdent' && !st0.ind && sel.r === sel.r2 && sel.c === sel.c2) return;
      commit();
      forRange((r, cc) => {
        const at = key(r, cc), st = { ...(sheet().styles.get(at) ?? {}) }, n = Math.min(MAX_INDENT, (st.ind ?? 0) + (c === 'indent' ? 1 : -1));
        if (n < 0) return;
        if (n) { st.ind = n; if (st.align !== 'right') st.align = 'left'; } else delete st.ind;
        if (Object.keys(st).length) sheet().styles.set(at, st); else sheet().styles.delete(at);
      });
      draw(); return;
    }
    else if (c === 'today' || c === 'now') {
      /* the day or the time as it is now, as Ctrl+; and Ctrl+Shift+; put it in Excel: it does not change later */
      finishEdit(true);
      const d = new Date(), at = key(sel.r, sel.c); if (locked(sheet(), sel.r, sel.c)) { toast(PROTECTED(), 'bad'); return; }
      if (spillGuard(sel.r, sel.c, '1')) return;
      commit(); typedIn(sel.r, sel.c, c === 'today' ? todayHere(d) : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
      const st = { ...(sheet().styles.get(at) ?? {}), fmt: c === 'today' ? 'date' as const : 'time' as const }; delete st.xl; sheet().styles.set(at, st);
      grid.focus({ preventScroll: true });
    }
    else if (c === 'link') { await linkForm(); return; }
    else if (c === 'fmt') return setStyle({ fmt: v === 'general' ? undefined : v as Style['fmt'], xl: undefined });
    else if (c === 'borders') { if (v) putBorders(v); else borderMenu(); return; }
    // (the button freezes the top row: a column-only freeze from Excel is replaced by it)
    else if (c === 'data') { dataMenu(); return; }
    else if (c === 'merge') {
      // the selection becomes one cell (merges it overlaps are taken out); the very same range again unmerges it
      const g = range(), sh = sheet(), ref = `${addr(g.r1, g.c1)}:${addr(g.r2, g.c2)}`, list = sh.merges ?? [];
      const overlaps = (m: string) => { const b = mergeBox(m); return !!b && b.r1 <= g.r2 && b.r2 >= g.r1 && b.c1 <= g.c2 && b.c2 >= g.c1; };
      if (g.r1 === g.r2 && g.c1 === g.c2 && !list.some(overlaps)) { toast(t('Select two or more cells to merge them.')); return; }
      commit();
      const had = list.some(m => m === ref) || (g.r1 === g.r2 && g.c1 === g.c2);
      const rest = list.filter(m => !overlaps(m));
      sh.merges = had ? rest : [...rest, ref];
      if (!sh.merges.length) delete sh.merges;
      if (!had && [...Array(g.r2 - g.r1 + 1)].some((_, i) => [...Array(g.c2 - g.c1 + 1)].some((__, j) => (i || j) && sh.cells.get(key(g.r1 + i, g.c1 + j))))) toast(t('Merged. Only the top-left cell\'s value shows; the others are kept and come back when unmerged.'));
    }
    else if (c === 'freeze') {
      commit();
      const sh = sheet(), p = panes(sh);
      if (p.rows || p.cols) { sh.freeze = false; sh.split = undefined; }
      // the rows above the cursor and the columns before it, as Excel's Freeze Panes; in A1 the top row
      else { const rows = Math.min(1000, sel.r), cols = Math.min(200, sel.c); sh.freeze = true; sh.split = !rows && !cols || (rows === 1 && !cols) ? undefined : { rows, cols }; }
    }
    else if (c === 'sum') {
      // sums the numbers directly above (or to the left of) the cell, like Excel's AutoSum
      const s = sheet(), isNum = (r: number, col: number) => typeof calc.value(s.name, r, col) === 'number';
      let r = sel.r - 1; while (r >= 0 && isNum(r, sel.c)) r--;
      let f = '';
      if (r < sel.r - 1) f = `=SUM(${addr(r + 1, sel.c)}:${addr(sel.r - 1, sel.c)})`;
      else { let col = sel.c - 1; while (col >= 0 && isNum(sel.r, col)) col--; if (col < sel.c - 1) f = `=SUM(${addr(sel.r, col + 1)}:${addr(sel.r, sel.c - 1)})`; }
      if (!f) { toast(t('No numbers right above or to the left to add up.')); return; }
      commit(); setCell(sel.r, sel.c, f);
    }
    else if (c === 'rowins' || c === 'rowdel' || c === 'colins' || c === 'coldel') {
      /* every selected row or column, the last first (so each is still where it was), as one step to undo; in a filtered
         list only the rows shown are deleted, as in Excel. Whole columns selected are no rows to count, nor the reverse */
      commit();
      const g = range(), row = c.startsWith('row'), del = c.endsWith('del'), a = row ? g.r1 : g.c1, b = row ? g.r2 : g.c2, u = used(sheet());
      const skip = new Set(row && del && b > a && sheet().filter?.cols?.some(x => x.vals.length || x.cond || x.keep) ? sheet().hiddenRows : []);
      if (b - a + 1 >= (row ? ROWS : COLS)) shift(c, [a]);
      else { const lines: number[] = []; for (let n = del ? Math.max(a, Math.min(b, row ? u.rows : u.cols)) : b; n >= a; n--) if (!skip.has(n)) lines.push(del ? n : a); if (lines.length) shift(c, lines); }
    }
    else if (c === 'addsheet') { if (book.length >= MAX_SHEETS) { toast(t('A workbook can have up to {n} sheets.', { n: MAX_SHEETS }), 'bad'); return; } commit(); let n = book.length + 1; while (book.some(b => b.name === sheetName(n))) n++; book.push(newSheet(sheetName(n))); cur = book.length - 1; sel = { r: 0, c: 0, r2: 0, c2: 0 }; }
    else if (c === 'chart') {
      const g = range();
      if (g.r1 === g.r2 && g.c1 === g.c2) { toast(t('Select the cells to chart first, with their headings.')); return; }
      commit();
      (sheet().charts ??= []).push({ id: `C${Date.now().toString(36)}`, type: 'bar', title: '', range: { r: g.r1, c: g.c1, r2: g.r2, c2: g.c2 }, x: colX(g.c2 + 1) + 16, y: rowY(g.r1), w: 440, h: 260 });
    }
    else if (c === 'mkapp') {
      const g = range();
      if (g.r1 === g.r2 && g.c1 === g.c2) { toast(t('Select the cells to make the app from: the numbers, their formulas and the words beside them.')); return; }
      commit();
      void Promise.all([import('../apps/from-sheet'), import('../apps/builder'), import('../apps/templates')]).then(([F, B, T]) => {
        const { app, unknown } = F.appFromCells({ raw: (r, cc) => sheet().cells.get(key(r, cc)) ?? '', range: g, title: `${name} › ${sheet().name}` }, T.newBlockId);
        if (unknown.length) toast(t('Some formulas use what a web app does not have ({names}). They show a mistake in the app until you change them.', { names: unknown.slice(0, 6).join(', ') }));
        void B.openAppBuilder({ app });
      });
      return;
    }
    else if (c === 'viz') {
      const g = range();
      if (g.r1 === g.r2) { toast(t('Select the cells to chart first, with their headings.')); return; }
      commit();
      const grid: string[][] = [];
      for (let r = g.r1; r <= Math.min(g.r2, g.r1 + 4999); r++) { const row: string[] = []; for (let cc = g.c1; cc <= g.c2; cc++) row.push(sheet().cells.has(key(r, cc)) || calc.spilled(sheet().name, r, cc) ? dataText(calc.value(sheet().name, r, cc), calc.fmtAt(sheet().name, r, cc, sheet().styles.get(key(r, cc))?.fmt), sheet().styles.get(key(r, cc))?.cur) : ''); grid.push(row); }
      const live = { book: wbId, sheet: sheet().name, sheetId: sheet().id, range: { r: g.r1, c: g.c1, r2: g.r2, c2: g.c2 } };
      void import('../viz/studio').then(m => m.openViz({ source: { id: `s:${wbId}`, name: `${name} › ${sheet().name}`, grid, live }, insert: { label: t('Save as a brick'), run: async v => {
        const { saveBrick } = await import('../draw/bricks');
        await saveBrick(v.title || t('Chart from {name}', { name }), { kind: 'pdfbrick-drawing', page: { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [{ id: `DI:${Date.now().toString(36)}`, x: 40, y: 40, w: v.w * 0.75, h: v.h * 0.75, src: v.src, ...(v.ref ? { live: v.ref } : {}) }], frames: [], covers: [] } });
        toast(inProject() ? t('Saved as a live brick: it updates when this workbook changes. Add it in Draw from Your drawings.') : t('Saved as a brick. In Draw, add it from Your drawings to any document or slide. Keep this workbook in a project and the brick updates with it.'));
      } } }));
      return;
    }
    else if (c === 'usedin') usedInMenu();
    else if (c === 'dashboard') {
      commit();
      // the dashboard opens as a drawing behind this window; Show it closes Sheets (asking first if it is unsaved)
      void import('./dashboard').then(async m => { if (await m.dashboardFromBook({ name: /\.(csv|tsv|tab)$/i.test(file?.name ?? '') ? file!.name : `${name}.xlsx`, book }, cur, true)) toast(t('Dashboard made.'), 'ok', el.classList.contains('tabbed') ? undefined : { label: t('Show it'), run: () => el.querySelector<HTMLElement>('[data-c="close"]')?.click() }); });
    }
    else if (c === 'live') {
      if (!inProject()) { toast(t('Keep this workbook in a project first: Save as › Keep in project. Then live values update everywhere they are used.')); return; }
      const ref = { book: wbId, sheet: sheet().name, sheetId: sheet().id, range: { r: sel.r, c: sel.c, r2: sel.r, c2: sel.c } };
      const text = sheet().cells.has(key(sel.r, sel.c)) || calc.spilled(sheet().name, sel.r, sel.c) ? show(calc.value(sheet().name, sel.r, sel.c), calc.fmtAt(sheet().name, sel.r, sel.c, sheet().styles.get(key(sel.r, sel.c))?.fmt), sheet().styles.get(key(sel.r, sel.c))?.cur) : '';
      void import('../draw/bricks').then(m => m.saveBrick(`${name} ${addr(sel.r, sel.c)}`, { kind: 'pdfbrick-drawing', page: { boxes: [], texts: [{ id: `DT:${Date.now().toString(36)}`, text, x: 40, y: 40, size: 14, live: ref }], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] } }))
        .then(() => toast(t('Live value {cell} saved as a brick. Add it in Draw from Your drawings.', { cell: addr(sel.r, sel.c) })));
      return;
    }
    else if (c === 'saveas') return void saveMenu();
    else if (c === 'switch') { switchMenu(el.querySelector<HTMLElement>('[data-c="switch"]')!); return; }
    else if (c === 'save') { void save(); return; }
    else if (c === 'close') {
      finishEdit(true);
      /* Save, Don't save or Cancel, as for the other files (PDFCORE-1): Save closes only when the save went through */
      /* (on a phone the workbook is kept on it, and opens again from Recent) */
      if ((dirty || writing) && !onPhone()) {
        const how = await askUnsaved(t('{name} has unsaved changes. Save before closing?', { name }));
        if (!how || (how === 'save' && (!(await save()) || dirty))) return;
      }
      el.remove(); copies.drop(); removeEventListener('resize', framed); removeEventListener('pdfbrick:grid', framed); return;
    }
    draw();
  }
  /* Cut, Copy and Paste from the ribbon do what the keys do: the grid's own handlers take them (the browser only sends
     the event to a place that says it has something to copy) */
  for (const k of ['beforecopy', 'beforecut']) grid.addEventListener(k, e => { if (!editing) e.preventDefault(); });
  function clipKey(c: 'cut' | 'copy') {
    const i = editing ?? (document.activeElement === finput ? finput : null); if (!i) grid.focus({ preventScroll: true });
    if (!document.execCommand(c) && !i) toast(t('Press {key} to do this.', { key: c === 'cut' ? 'Ctrl+X' : 'Ctrl+C' }), 'bad');
  }
  async function pasteHere() {
    const at = editing ?? (document.activeElement === finput ? finput : null), dt = new DataTransfer();
    try {
      for (const item of await navigator.clipboard.read()) for (const k of ['text/plain', 'text/html']) if (item.types.includes(k)) dt.setData(k, await (await item.getType(k)).text());
    } catch { toast(t('PDFBrick was not allowed to read the clipboard here. Press Ctrl+V to paste.'), 'bad'); return; }
    if (at) { at.focus({ preventScroll: true }); document.execCommand('insertText', false, dt.getData('text/plain')); return; }
    grid.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    grid.focus({ preventScroll: true });
  }
  /** Prints every sheet as Save as PDF makes it (PDFBrick's own print window). */
  async function printBook() {
    finishEdit(true); calc.reset();
    if (!book.some(s => !s.hidden && (used(s).rows || s.charts?.length || s.art?.length))) { toast(t('There is nothing to print yet.')); return; }
    const bytes = await sheetsToPdf(book, calc, name); if (printNotes.length) toast(printNotes.join(' '));
    await (await import('../app/print')).printBytes(name, bytes);
  }
  const SYMBOLS = '° ± × ÷ ≤ ≥ ≠ ≈ √ ∑ ∞ π µ Ω Δ α β ½ ¼ ¾ ² ³ € £ ¥ ₹ ৳ ¢ © ® ™ § • – — … ← → ↑ ↓ ✓ ✗ ★'.split(' ');
  function symbolMenu() {
    showStab('insert');
    /* (where the letter goes is kept: the menu takes the keys while it is open) */
    const i = editing ?? (bar && document.activeElement === finput ? finput : null), from = i?.selectionStart ?? 0, to = i?.selectionEnd ?? from;
    void import('./finish').then(F => {
      F.menu(el.querySelector<HTMLElement>('[data-c="symbol"]')!, `<div class="sympick">${SYMBOLS.map(x => `<button type="button" role="menuitem" data-k="${x}">${x}</button>`).join('')}</div>`, x => {
        let into = i?.isConnected ? i : null;
        if (!into) {
          /* added to the words of the cell; a number or a formula is typed over, as in Excel */
          const raw = sheet().cells.get(key(sel.r, sel.c)) ?? '', words = raw && !raw.startsWith('=') && typeof literal(raw) === 'string' ? rawHere(sel.r, sel.c) : '';
          startEdit(words); into = editing; if (!into) return;
          into.setRangeText(x, words.length, words.length, 'end');
        } else into.setRangeText(x, from, to, 'end');
        into.focus({ preventScroll: true }); into.dispatchEvent(new Event('input'));
      });
      document.querySelector<HTMLElement>('.finishmenu:has(.sympick)')?.classList.add('symmenu');
    });
  }
  /** The address a cell's link opens (=HYPERLINK("address", "words") with the address written in it), or nothing. */
  const linkOf = (r: number, c: number): { url: string; words: string } | null => {
    const m = /^=HYPERLINK\(\s*"((?:[^"]|"")*)"\s*(?:,\s*"((?:[^"]|"")*)"\s*)?\)$/i.exec(sheet().cells.get(key(r, c)) ?? ''); if (!m) return null;
    const url = m[1].replace(/""/g, '"'); return { url, words: m[2]?.replace(/""/g, '"') ?? url };
  };
  const goodLink = (u: string) => /^(https?:\/\/[^\s/]+|mailto:[^\s@]+@[^\s@]+$)/i.test(u);
  /** A web or mail address on the cell, kept as Excel's own HYPERLINK formula so it works there too. */
  async function linkForm() {
    finishEdit(true);
    const r = sel.r, c = sel.c, s = sheet(), at = key(r, c), had = linkOf(r, c), raw = s.cells.get(at) ?? '';
    if (locked(s, r, c)) { toast(PROTECTED(), 'bad'); return; }
    if (raw.startsWith('=') && !had) { toast(t('This cell holds a formula. Pick an empty cell or one with text for the link.')); return; }
    const v = await askForm(t('Link'), [{ k: 'text', id: 'url', label: t('Web or e-mail address'), value: had?.url ?? '', raw: true }, { k: 'text', id: 'words', label: t('Text to show'), value: had?.words ?? (raw ? shownText(r, c) : ''), raw: true }], t('Apply'));
    if (!v || !el.isConnected || sheet() !== s) return;
    let url = String(v.url ?? '').trim(); if (!url) return;
    if (!/^[a-z][a-z\d+.-]*:/i.test(url)) url = /^[^\s@/]+@[^\s@/]+$/.test(url) ? `mailto:${url}` : `https://${url}`;
    const words = String(v.words ?? '').trim() || url.replace(/^mailto:/i, '');
    if (!goodLink(url)) { toast(t('That is not a web or e-mail address.'), 'bad'); return; }
    if (url.length > 255 || words.length > 255) { toast(t('Excel keeps links and their text up to 255 characters each.'), 'bad'); return; }
    const q = (x: string) => x.replace(/"/g, '""');
    if (spillGuard(r, c, 'x')) return;
    commit(); s.cells.set(at, `=HYPERLINK("${q(url)}","${q(words)}")`);
    const st = { ...(s.styles.get(at) ?? {}), u: true, color: s.styles.get(at)?.color ?? '#0563C1' }; if (st.fmt === 'text') delete st.fmt; s.styles.set(at, st);
    draw(); grid.focus({ preventScroll: true });
  }
  async function openLink(url: string) { if (goodLink(url) && await ask(`${t('Open this link in your browser?')}\n\n${url}`, t('Open'))) void (await import('../app/native')).openPdfLink(url); }
  /* what the Excel file says stands in the way of changing its sheets (package.ts), looked up once for each */
  const heldNow = new Map<string, ReturnType<typeof sheetHeld>>();
  const heldBy = (s: Sheet) => { if (!pkg) return undefined; const k = String(s.from ?? '-'); if (!heldNow.has(k)) heldNow.set(k, sheetHeld(pkg, book, s)); return heldNow.get(k); };
  /** Deletes, copies or moves a sheet, from its tab's menu; each is one step to undo. */
  function tabAct(i: number, what: 'delete' | 'copy' | 'left' | 'right') {
    finishEdit(true);
    const s = book[i], why = heldBy(s); if (!s) return;
    if (why === 'locked') { toast(t('The structure of this workbook is protected in Excel, so its sheets cannot be added, moved or deleted here.'), 'bad'); return; }
    if (what === 'delete') {
      if (!book.some((x, k) => k !== i && !x.hidden)) { toast(t('A workbook needs at least one sheet that shows.'), 'bad'); return; }
      if (why) { toast(why === 'macros' ? t('This workbook has macros, which can stop working without this sheet. Delete it in Excel.') : t('Excel keeps a pivot table or slicer with this sheet, and deleting it here could damage the file. Delete it in Excel.'), 'bad'); return; }
      const on = book[cur]; commit(); removeSheet(book, i);
      cur = on === s ? Math.min(i, book.length - 1) : book.indexOf(on);
      if (book[cur].hidden) cur = Math.max(0, book.findIndex(x => !x.hidden));
      if (on === s) sel = { r: 0, c: 0, r2: 0, c2: 0 };
      toast(t('{sheet} deleted. Undo brings it back.', { sheet: s.name }));
    } else if (what === 'copy') {
      if (book.length >= MAX_SHEETS) { toast(t('A workbook can have up to {n} sheets.', { n: MAX_SHEETS }), 'bad'); return; }
      const box = { r1: 0, c1: 0, r2: 1_048_575, c2: 16_383 }, left = !!(s.art?.length || s.pivots?.length || (pkg && s.from !== undefined && notesIn(pkg, book, s, box)));
      commit(); copySheet(book, i); cur = i + 1; sel = { r: 0, c: 0, r2: 0, c2: 0 };
      if (left) toast(t('The copy has the cells and their look. The notes, links, pictures, charts and pivot tables the Excel file has on {sheet} stay only there.', { sheet: s.name }));
    } else {
      const to = i + (what === 'left' ? -1 : 1); if (to < 0 || to >= book.length) return;
      const on = book[cur]; commit(); book.splice(i, 1); book.splice(to, 0, s); cur = book.indexOf(on);
    }
    sizedFor = ''; chartSig = ''; arrows = null; dirty = true; draw(); grid.focus({ preventScroll: true });
  }
  /** Inserts or removes rows or columns and moves cells, styles and formula references with them. `lines`: the ones to
   *  remove, the last first; or, for each one put in, the same place. The cells and formulas move once for all of them
   *  (2,000 rows out of 20,000 were 2,000 times through the whole sheet), what else the sheet has, line by line. */
  function shift(c: string, lines: number[]) {
    const s = sheet(), isRow = c.startsWith('row'), d = c.endsWith('ins') ? 1 : -1;
    const gone = d < 0 ? [...lines].reverse() : [], first = lines[lines.length - 1];
    const moveKey = (k: string) => { const [r, col] = unkey(k), n = isRow ? r : col; if (n < first) return k; const i = d < 0 ? below(gone, n) : 0; if (d < 0 && gone[i] === n) return null; const to = d < 0 ? n - i : n + lines.length; return isRow ? key(to, col) : key(r, to); };
    const sheets = book.map(b => b.name), many = d < 0 ? { n: lines.length, gone } : { n: lines.length };
    const fix = (f: string, home: string) => shiftRefs(f, { target: s.name, home, row: isRow, at: first, d: d as 1 | -1, sheets, many });
    for (const map of [s.cells, s.styles] as Map<string, unknown>[]) {
      const next = new Map<string, unknown>();
      for (const [k, v] of map) { const nk = moveKey(k); if (nk) next.set(nk, typeof v === 'string' && isLive(s, k, v) ? fix(v, s.name) : v); }
      map.clear(); for (const [k, v] of next) map.set(k, v);
    }
    // formulas on the other sheets that point at this one move too
    for (const o of book) if (o !== s) for (const [k, v] of o.cells) if (typeof v === 'string' && isLive(o, k, v)) o.cells.set(k, fix(v, o.name));
    for (const at of lines) shiftLine(isRow, at, d as 1 | -1);
  }
  /* what a sheet has besides its cells, moved for one row or column */
  function shiftLine(isRow: boolean, at: number, d: 1 | -1) {
    const s = sheet(), sheets = book.map(b => b.name), fix = (f: string, home: string) => shiftRefs(f, { target: s.name, home, row: isRow, at, d, sheets });
    // defined names that point at this sheet move too (they are written as Sheet!$A$1 and read from any sheet)
    for (const o of book) if (o.names) for (const [n, v] of Object.entries(o.names)) o.names[n] = fix(`=${v}`, o.name).slice(1);
    // a chart below (or after) the change moves with its cells
    const edge = !s.charts?.length ? 0 : isRow ? rowY(at) : colX(at), by = isRow ? height(at) : width(at);
    for (const ch of s.charts ?? []) { if (isRow && ch.y >= edge) ch.y = Math.max(0, ch.y + d * by); if (!isRow && ch.x >= edge) ch.x = Math.max(0, ch.x + d * by); }
    /* the file's own charts and pictures too, each corner with its cell, and the cells those charts are drawn from */
    const corner = (p: { r: number; c: number; dx: number; dy: number }) => {
      const n = isRow ? p.r : p.c, k = isRow ? 'r' : 'c';
      if (n > at || (d > 0 && n === at)) p[k] += d; else if (d < 0 && n === at) p[isRow ? 'dy' : 'dx'] = 0;
    };
    for (const a of s.art ?? []) { corner(a); if (a.to) corner(a.to); }
    for (const o of book) for (const a of o.art ?? []) if (a.chart) a.chart = a.chart.replace(/<((?:\w+:)?f)>([^<]*)<\/\1>/g, (_, tag: string, f: string) => `<${tag}>${esc(fix(`=${unxml(f)}`, o.name).slice(1))}</${tag}>`);
    // and the charts drawn from this sheet's cells; a chart whose every row (or column) was removed goes too, rather
    // than charting whatever moved into its place (Undo brings it back)
    const gone = new Set<Chart>();
    for (const ch of s.charts ?? []) {
      const g = ch.range, lo = isRow ? g.r : g.c, hi = isRow ? g.r2 : g.c2;
      const nl = d > 0 ? (lo >= at ? lo + 1 : lo) : lo > at ? lo - 1 : lo, nh = d > 0 ? (hi >= at ? hi + 1 : hi) : hi >= at ? hi - 1 : hi;
      if (nh < nl) { gone.add(ch); continue; }
      if (isRow) { g.r = nl; g.r2 = nh; } else { g.c = nl; g.c2 = nh; }
    }
    if (gone.size) { s.charts = s.charts!.filter(ch => !gone.has(ch)); toast(tn(gone.size, 'A chart drawn only from the removed cells was removed too. Undo brings it back.', '{n} charts drawn only from the removed cells were removed too. Undo brings them back.')); }
    // sparklines move with their cells, and the cells they draw move too (one whose cell was removed goes)
    for (const o of book) if (o.sparks) {
      o.sparks = o.sparks.flatMap(sp => {
        const p = parseRef(sp.ref); if (!p) return [];
        let ref = sp.ref;
        if (o === s) { const n = isRow ? p.r : p.c; if (d < 0 && n === at) return []; if (n >= at + (d < 0 ? 1 : 0)) ref = isRow ? addr(p.r + d, p.c) : addr(p.r, p.c + d); }
        const src = fix(`=${sp.src.includes('!') ? sp.src : `${sheetRef(o.name)}!${sp.src}`}`, o.name).slice(1);
        return /#REF!/.test(src) ? [] : [{ ...sp, ref, src }];
      });
      if (!o.sparks.length) delete o.sparks;
    }
    // merged cells move with it (one left with a single cell is no merge)
    // conditional formatting and data validation: their cells move, and their formulas follow the cells they name
    /* (a rule on another sheet names its own cells unless it says a sheet: read as from there, so they stay) */
    const fixF = <T extends { f?: string[] }>(r: T, home: string): T => (r.f ? { ...r, f: r.f.map(f => fix(`=${f}`, home).slice(1)) } : r);
    /* a rule on this sheet: its cells move, and its formula, written for the rule's first cell, is read at the cell
       that is first after the move (where that cell was before it), then fixed for the move */
    const moveAnchored = <T extends { ref: string; f?: string[] }>(list: T[]): T[] => list.flatMap(r => {
      const moved = moveRules([r], isRow, at, d as 1 | -1)[0]; if (!moved) return [];
      if (!r.f) return [moved];
      const a0 = anchorOf(r.ref), a1 = anchorOf(moved.ref), back = (n: number) => (d > 0 ? (n > at ? n - 1 : n) : n >= at ? n + 1 : n);
      const pr = isRow ? back(a1.r) : a1.r, pc = isRow ? a1.c : back(a1.c);
      return [{ ...moved, f: r.f.map(f => fix(shiftFormula(`=${f}`, pr - a0.r, pc - a0.c), s.name).slice(1)) }];
    });
    for (const o of book) {
      if (o.cf?.length) { o.cf = o === s ? moveAnchored(o.cf) : o.cf.map(r => fixF(r, o.name)); if (!o.cf.length) delete o.cf; }
      if (o.valid?.length) { o.valid = o === s ? moveAnchored(o.valid) : o.valid.map(r => fixF(r, o.name)); if (!o.valid.length) delete o.valid; }
    }
    const mv = [{ row: isRow, at, d: d as 1 | -1 }];
    if (s.pivots?.length) { s.pivots = s.pivots.flatMap(pv => { const n = moveRef(pv.ref, mv); return n ? [{ ...pv, ref: n }] : []; }); if (!s.pivots.length) delete s.pivots; }
    for (const o of book) for (const pv of o.pivots ?? []) if (pv.source?.ref && (pv.source.sheet ?? o.name) === s.name) { const n = moveRef(pv.source.ref, mv); if (n) pv.source.ref = n; }
    if (s.print?.area) { const n = moveRef(s.print.area, mv); if (n && n.includes(':')) s.print.area = n; else delete s.print.area; }
    /* the other print ranges, the repeated columns, the page breaks and row heights move with their rows and columns */
    const nf = (n: number) => (d > 0 ? (n >= at ? n + 1 : n) : n > at ? n - 1 : n === at ? -1 : n);
    if (s.print?.areas) { s.print.areas = s.print.areas.map(r => moveRef(r, mv)).filter((r): r is string => !!r && r.includes(':')); if (!s.print.areas.length) delete s.print.areas; }
    if (s.print?.titleCols && !isRow) { const [a, b] = s.print.titleCols, na = nf(a) < 0 ? a : nf(a), nb = nf(b) < 0 ? b - 1 : nf(b); if (nb < na) delete s.print.titleCols; else s.print.titleCols = [na, nb]; }
    const brk = (l: number[] | undefined) => { const v = (l ?? []).map(nf).filter(n => n > 0); return v.length ? v : undefined; };
    if (s.print && isRow && s.print.breaks) { const v = brk(s.print.breaks); if (v) s.print.breaks = v; else delete s.print.breaks; }
    if (s.print && !isRow && s.print.colBreaks) { const v = brk(s.print.colBreaks); if (v) s.print.colBreaks = v; else delete s.print.colBreaks; }
    if (isRow && s.rowH?.length) { s.rowH = s.rowH.map(([r, h]) => [nf(r), h] as [number, number]).filter(([r]) => r >= 0); if (!s.rowH.length) delete s.rowH; }
    if (s.print?.titles && isRow) { const [a, b] = s.print.titles, f = (n: number) => (d > 0 ? (n >= at ? n + 1 : n) : n > at ? n - 1 : n); const na = f(a), nb = d < 0 && a === b && a === at ? -1 : f(b); if (nb < na) delete s.print.titles; else s.print.titles = [na, nb]; }
    if (s.tables?.length) { s.tables = s.tables.map(tb => ({ ...tb, ref: moveRef(tb.ref, [{ row: isRow, at, d: d as 1 | -1 }]) })).filter(tb => tb.ref.includes(':')); if (!s.tables.length) delete s.tables; }
    if (s.filter) { const n = moveRef(s.filter.ref, [{ row: isRow, at, d: d as 1 | -1 }]); if (!n) delete s.filter; else { if (!isRow && s.filter.cols) { const f0 = refBox(s.filter.ref)!; s.filter.cols = at > f0.c1 && at <= f0.c2 + (d > 0 ? 1 : 0) ? s.filter.cols.filter(x => d > 0 || f0.c1 + x.c !== at).map(x => ({ ...x, c: f0.c1 + x.c >= at ? x.c + d : x.c })).filter(x => x.c >= 0) : d < 0 && at === f0.c1 ? s.filter.cols.filter(x => x.c !== 0).map(x => ({ ...x, c: x.c - 1 })) : s.filter.cols; } s.filter.ref = n.includes(':') ? n : `${n}:${n}`; } }
    if (s.merges?.length) { s.merges = s.merges.map(m => moveRef(m, [{ row: isRow, at, d: d as 1 | -1 }])).filter(m => m.includes(':')); if (!s.merges.length) delete s.merges; }
    /* kept on the sheet (so Undo takes it back): saving into the Excel file moves its merged cells, notes and pictures */
    s.moves = [...(s.moves ?? []), { row: isRow, at, d: d as 1 | -1 }];
    if (!isRow) { const w = new Map<number, number>(); for (const [col, v] of s.colW) { if (d < 0 && col === at) continue; w.set(col >= at + (d < 0 ? 1 : 0) ? col + d : col, v); } s.colW = w; }
    // hidden rows and columns move with the rest (a hidden row that was removed is gone)
    const line = (n: number) => (d < 0 && n === at ? -1 : n >= at + (d < 0 ? 1 : 0) ? n + d : n);
    if (isRow && s.hiddenRows?.length) s.hiddenRows = s.hiddenRows.map(line).filter(n => n >= 0);
    if (!isRow && s.hiddenCols?.length) s.hiddenCols = s.hiddenCols.map(line).filter(n => n >= 0);
  }
  tips();
  if (opts.usedIn) requestAnimationFrame(() => void usedInMenu());
  el.querySelector('header')!.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-c]'); if (b) act(b.dataset.c!); });
  el.querySelector('header')!.addEventListener('change', e => { const t = e.target as HTMLInputElement; if (t.dataset.c) act(t.dataset.c, t.value); });
  el.querySelector('header')!.addEventListener('mousedown', e => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); });
  el.querySelector('.sname')!.addEventListener('change', e => { name = (e.target as HTMLInputElement).value.trim() || t('Spreadsheet'); });
  el.querySelector('footer')!.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return; if (b.dataset.sheet) { /* a formula in the bar that waits for a cell: only the sheet shown changes */ const fi = formulaInput(); if (fi && fi === finput && canPoint(fi)) { cur = Number(b.dataset.sheet); draw(); return; } /* an entry being typed is kept in its own sheet first */ finishEdit(true); cur = Number(b.dataset.sheet); arrows = null; sel = { r: 0, c: 0, r2: 0, c2: 0 }; draw(); grid.focus({ preventScroll: true }); /* so Ctrl+Z and the arrows work at once (PB-R1-010) */ } if (b.dataset.c) act(b.dataset.c); });
  el.querySelector('footer')!.addEventListener('pb-menu', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-sheet]'), out = (e as CustomEvent<Item[]>).detail; if (!b) return;
    out.push({ label: t('Rename'), run: () => renameTab(Number(b.dataset.sheet)) }, { label: t('Add sheet'), run: () => { void act('addsheet'); } });
    const i = Number(b.dataset.sheet);
    out.push({ label: t('Make a copy'), run: () => tabAct(i, 'copy') }, { label: t('Move left'), off: i === 0, rule: true, run: () => tabAct(i, 'left') }, { label: t('Move right'), off: i === book.length - 1, run: () => tabAct(i, 'right') }, { label: t('Delete sheet'), rule: true, off: book.length < 2, run: () => tabAct(i, 'delete') });
  });
  el.querySelector('footer')!.addEventListener('dblclick', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-sheet]'); if (b) void renameTab(Number(b.dataset.sheet)); });
  async function renameTab(i: number) {
    const n = (await askText(t('Sheet name'), book[i].name))?.trim();
    if (!n || n === book[i].name) return;
    // the names Excel accepts, checked as they are typed; formulas that use the sheet are changed to the new name
    const problem = sheetNameProblem(n, book.filter((_, k) => k !== i).map(x => x.name));
    if (problem) { toast(problem, 'bad'); return; }
    commit(); renameSheet(book, i, n); draw();
  }

  // Brick Graph: from the workbook, everything that shows it, and a way to each
  async function usedInMenu() {
    const m = document.createElement('div'); m.className = 'menu newmenu usedin';
    const a = el.querySelector('[data-c="usedin"]')!.getBoundingClientRect();
    /* the menu opens from the button's start edge (its right edge in Arabic) */
    Object.assign(m.style, pageRtl() ? { position: 'fixed', left: 'auto', right: `${innerWidth - a.right}px`, top: `${a.bottom + 4}px` } : { position: 'fixed', left: `${a.left}px`, top: `${a.bottom + 4}px` });
    const { usesOf } = await import('../project/project');
    const uses = inProject() ? usesOf(wbId) : [];
    m.innerHTML = !inProject() ? `<p class="hint usedin-note">${esc(t('Not in a project yet. Keep it in one (Save as ▸ Keep in project), then use Live or Chart ▸ Brick to put its values on pages.'))}</p>`
      : uses.length ? uses.map((u, i) => `<button data-u="${i}"><b>${esc(t('{doc} · page {page}', { doc: u.doc, page: u.page + 1 }))}</b><span>${esc(t('{what} from {where}', { what: u.what, where: u.where.split(' › ').slice(1).join(' › ') }))}</span></button>`).join('')
      : `<p class="hint usedin-note">${esc(t('Nothing in your open documents uses this workbook yet.'))}</p>`;
    document.body.append(m);
    const close = () => { m.remove(); removeEventListener('pointerdown', out, true); };
    const out = (e: Event) => { if (!m.contains(e.target as Node)) close(); };
    replaceMenu('.newmenu', m, close);
    addEventListener('pointerdown', out, true);
    m.addEventListener('click', async e => {
      const i = (e.target as HTMLElement).closest<HTMLElement>('[data-u]')?.dataset.u; if (i === undefined) return;
      const u = uses[Number(i)]; close();
      if (dirty && !await ask(t('Leave {name} to show it? Changes not kept in the project stay here only until you close the sheet.', { name }))) return;
      el.remove(); copies.drop(); removeEventListener('resize', framed);
      const { state, refresh } = await import('../app/state');
      const { drawings } = await import('../draw/store');
      state.activeDoc = u.docId; state.currentPage = u.page;
      state.workspace = drawings.page(u.docId, 0).frames.some(f => f.flow) ? 'edit' : 'draw';
      refresh('chrome', 'workspace', 'doc');
    });
  }

  /** The workbook as an Excel file (formulas kept, with their last values for readers that do not calculate). */
  /* a workbook opened from an .xlsx is laid back into that file: cells not changed keep their exact XML, and what
     PDFBrick does not edit (charts, pivot tables, comments, macros…) comes back as it was */
  const pkg = opts.repack && file ? file.bytes : undefined;
  const xlsxBytes = () => workbookFile(book, calc, name, pkg);
  /* (a phone's Share asks for it: phone/share.ts) */
  el.addEventListener('pdfbrick:book', e => { finishEdit(true); (e as CustomEvent<(name: string, make: () => Uint8Array) => void>).detail(name, xlsxBytes); });

  /* the bytes last saved (or the file as opened): Ctrl+S with nothing changed since writes them again at once, instead
     of working out a large workbook again (seconds for 30,000 rows) */
  let savedBytes: Uint8Array | null = pkg ?? null;
  async function saveBackXlsx(): Promise<boolean> {
    const o = opts.origin!, turn = nextTurn();
    let bytes: Uint8Array;
    if (!dirty && savedBytes) bytes = savedBytes;
    else { calc.reset(); bytes = xlsxBytes(); }
    /* what is written is what the workbook is now: a change made while it is being written marks it unsaved again */
    const was = dirty, kept = savedBytes; dirty = false; savedBytes = bytes;
    let ok = false;
    try { ok = await (await import('./origin')).saveOffice(o, bytes, book.find(s => s.lost?.length)?.lost, pkg, turn); }
    finally { if (!ok) { savedBytes = kept; notSaved(was); } }
    if (!ok) return false;
    markSaved();
    if (writeNotes.length) toast(writeNotes.join(' '), 'bad');
    return true;
  }

  /* this sheet's values as the rows of a CSV: the value, not its look ($1.00 or 12.5% would come back as text), dates as
     dates; text that Excel would run as a formula (=, +, -, @ at the start) gets a leading ' so opening the CSV never
     runs anything. back: into the CSV it came from, where what was written there stays as it was */
  const csvRows = (back = false): string[][] => {
    const u = used(sheet()), e = calc.spillEnd(sheet().name), rows = Math.max(u.rows, e.rows), cols = Math.max(u.cols, e.cols), out: string[][] = [];
    for (let r = 0; r < rows; r++) {
      const row: string[] = [];
      for (let c = 0; c < cols; c++) {
        const v = calc.value(sheet().name, r, c), f = calc.fmtAt(sheet().name, r, c, sheet().styles.get(key(r, c))?.fmt);
        const tx = (back ? asWritten(sheet(), r, c, v) : undefined) ?? plainText(v, f);
        row.push(typeof v === 'string' ? csvSafe(tx) : tx);
      }
      out.push(row);
    }
    return out;
  };
  /* (a CSV that came in goes out in its own shape: its separator, decimal mark and encoding) */
  const csvBytes = async () => { if (!file || !sheet().csv || /\.(tsv|tab)$/i.test(file.name)) return new TextEncoder().encode('﻿' + toDelimited(csvRows())); const C = await import('./sheet-csv'); return C.csvFileBytes(csvRows(true), C.csvShape(file.bytes, file.name)); };
  /* what a save into the CSV leaves out is agreed to once for this window, and asked again only when there is more */
  let csvAgreed = '';
  /** Saves this sheet's values back into the CSV or TSV it came from, in that file's own shape. True when saved. */
  async function saveBackCsv(): Promise<boolean | 'menu'> {
    const at = opts.csv!, shown = at.path.split(/[\\/]/).pop() ?? `${name}.csv`;
    const C = await import('./sheet-csv');
    calc.reset();
    const lost = C.csvLosses(book, cur), said = lost.join('|');
    if (lost.length && said !== csvAgreed) {
      if (!(await ask(t('Save over {name}? A CSV or TSV file keeps only the values of one sheet, so {things} will be left out. Save as keeps everything as an Excel file.', { name: shown, things: C.joinList(lost) }), t('Save over it'), { cancelFirst: true }))) return false;
      csvAgreed = said;
    }
    const n = await import('../app/native');
    const was = dirty; dirty = false;
    try {
      at.stamp = await n.saveToPath(at.path, C.csvFileBytes(csvRows(true), C.csvShape(file!.bytes, shown)), false, at.stamp) ?? at.stamp;
    } catch (e) {
      /* changed or moved since it was opened, or not writable: said, and Save as offered instead */
      notSaved(was);
      toast(n.changedElsewhere(e) ? t('{name} was changed by another program after it was opened here, so it was not saved over. Choose where to save.', { name: shown })
        : n.missingFile(e) ? t('{name} is no longer where it was opened from. Choose where to save.', { name: shown })
        : t('Not saved: {reason}', { reason: String((e as Error)?.message ?? e) }), 'bad');
      return 'menu';
    }
    savedBytes = null; markSaved();
    toast(t('Saved to {path}.', { path: plainPath(at.path) }));
    return true;
  }

  /** Save (the button and Ctrl+S): into the file the workbook came from; one with no file to save back into opens the
   *  Save as menu. True when saved. */
  const line = new SaveLine();
  async function save(): Promise<boolean> {
    finishEdit(true);
    const toMenu = () => !opts.origin && !(opts.csv && file);
    if (toMenu() && !writing) return saveMenu();
    writing++;
    let r: boolean | 'menu';
    /* (which file it goes into is looked at when its turn comes: a Save as before it may have moved the workbook) */
    try { r = await line.run<boolean | 'menu'>(async () => (toMenu() ? 'menu' : opts.origin ? saveBackXlsx() : saveBackCsv())); } finally { writing--; copies.touch(); tabChanged(); }
    return r === 'menu' ? el.isConnected && saveMenu() : r;
  }
  /** A Save as while it writes: in the same line as Ctrl+S, and unsaved (its crash copy kept, asked about on closing)
   *  until the file is there. */
  async function writingIn<T>(fn: () => Promise<T>): Promise<T> {
    writing++;
    try { return await line.alone(fn); } finally { writing--; copies.touch(); tabChanged(); }
  }
  /** A save that did not go through: what was unsaved before it still is. */
  const notSaved = (was: boolean) => { dirty = dirty || was; if (dirty) savedSnap = null; copies.touch(); };

  /** The mark beside the name: unsaved changes, or saved (nothing is said of new work never saved). */
  function markSaved() {
    copies.touch();
    const m = el.querySelector<HTMLElement>('.sstate'); if (!m) return;
    const now = dirty ? 'dirty' : inFile ? 'saved' : '';
    if (m.dataset.now === now) return;
    m.dataset.now = now; tabChanged();
    m.textContent = now === 'dirty' ? t('Unsaved changes') : now === 'saved' ? t('Saved') : '';
  }

  /** The Save as menu: Excel, CSV, PDF, a PDF opened here, or the project. True when the whole workbook was kept (as
   *  Excel or in the project); false when only a PDF or CSV of it was made, or nothing was chosen. */
  function saveMenu(from = 'saveas'): Promise<boolean> {
    finishEdit(true);
    return new Promise<boolean>(settle => {
      const m = document.createElement('div'); m.className = 'menu newmenu'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', t('Save as…'));
      const a = el.querySelector(`[data-c="${from}"]`)!.getBoundingClientRect(), start = from !== 'saveas';
      /* the menu opens from the button's end edge (its left edge in Arabic); from the File tab, at its start */
      Object.assign(m.style, start !== pageRtl() ? { position: 'fixed', left: `${a.left}px`, top: `${a.bottom + 4}px` } : { position: 'fixed', left: 'auto', right: `${innerWidth - a.right}px`, top: `${a.bottom + 4}px` });
      m.innerHTML = `<button role="menuitem" data-k="xlsx"><b>Excel</b><span>${esc(t('.xlsx with formulas'))}</span></button><button role="menuitem" data-k="csv"><b>CSV</b><span>${esc(t('this sheet\'s values'))}</span></button><button role="menuitem" data-k="pdf"><b>PDF</b><span>${esc(t('all sheets, ready to print or share'))}</span></button><button role="menuitem" data-k="open"><b>${esc(t('PDF, opened in PDFBrick'))}</b><span>${esc(t('to sign, stamp or merge it'))}</span></button><button role="menuitem" data-k="workspace"><b>${esc(t('Workspace'))}</b><span>${esc(t('a new version'))}</span></button><button role="menuitem" data-k="project"><b>${esc(t('Keep in project'))}</b><span>${esc(currentProject() ? t('in {project}; live values and charts update', { project: currentProject()!.name }) : t('starts a project; live values and charts can then update'))}</span></button>`;
      document.body.append(m);
      let chosen = false;
      /* the keys go through it (Ctrl+S opened it with the keys left in the cells, so nothing in it could be chosen):
         arrows, Enter, and Esc back to the cells */
      const keys = keyMenu(m, { close: () => { m.remove(); if (!chosen) settle(false); if (el.isConnected && document.activeElement === document.body) grid.focus({ preventScroll: true }); } });
      const close = () => keys.close();
      replaceMenu('.newmenu', m, close);
      m.addEventListener('click', async e => {
        const k = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')?.dataset.k; if (!k) return; chosen = true; close();
        /* (the keys go back to the cells: left on the button or on nothing, typing, Undo and Ctrl+S did nothing) */
        grid.focus({ preventScroll: true });
        try { settle(await saveAs(k)); } finally { if (el.isConnected && document.activeElement === document.body) grid.focus({ preventScroll: true }); }
      });
    });
  }
  /** Live items in the documents follow the rows and columns put in and taken out since the workbook was last kept. What
   *  was undone since is not among the sheets' moves any more; moves undone after they were kept are taken back. */
  function noteMoves() {
    forgetShifts(wbId);
    for (const s of book) {
      const k = s.id ?? s.name, was = keptMoves.get(k) ?? [], now = lineMoves(s.moves);
      let same = 0; while (same < was.length && same < now.length && was[same].row === now[same].row && was[same].at === now[same].at && was[same].d === now[same].d) same++;
      for (const m of [...was.slice(same).reverse().map(m => ({ ...m, d: -m.d as 1 | -1 })), ...now.slice(same)]) noteShift(wbId, { sheetId: s.id, sheet: s.name, row: m.row, at: m.at, d: m.d });
      keptMoves.set(k, now);
    }
  }
  /** The workbook belongs to the Excel file just written (Save as): Ctrl+S saves into it from now on. */
  async function nowAt(path: string, stamp?: string) {
    const O = await import('./origin'), shown = path.split(/[\\/]/).pop() ?? path;
    if (opts.origin) O.moveOrigin(opts.origin, { path, stamp, shown, over: true, fewer: undefined, seen: undefined });
    else { const o = opts.origin = { path, stamp, kind: 'xlsx', shown, over: true }; if (el.isConnected) O.share(`sheet:${path}:${sheetWindows++}`, o, () => el.isConnected); }
    name = shown.replace(/\.xlsx$/i, ''); el.querySelector<HTMLInputElement>('.sname')!.value = name;
  }
  /** Saves the workbook in the kind chosen in the Save as menu (see saveMenu). */
  async function saveAs(k: string): Promise<boolean> {
    calc.reset();
    if (k === 'xlsx' && !(await okToSaveSheet(book.find(s => s.lost?.length)?.lost, file?.name ?? `${name}.xlsx`))) return false;
    if (k === 'workspace') { await (await import('../together/window')).openWorkspaces({ name: `${name}.xlsx`, bytes: xlsxBytes() }); return false; }
    if (k === 'project') return writingIn(async () => { const was = dirty; dirty = false; let n: number; try { noteMoves(); n = await keepWorkbook({ id: wbId, name, book: bookFromJson(bookToJson(book)) }); } catch (e) { notSaved(was); throw e; } savedBytes = null; inFile = true; markSaved(); toast(n ? tn(n, 'Kept in project {project}. {n} live item in your documents can take the new values: the bar at the top asks. Save the project from its menu at the top.', 'Kept in project {project}. {n} live items in your documents can take the new values: the bar at the top asks. Save the project from its menu at the top.', { project: currentProject()!.name }) : t('Kept in project {project}. Save the project from its menu at the top.', { project: currentProject()!.name })); return true; });
    // the desktop app asks where each file goes, as Save as PDF does (PB-R1-004); a browser downloads it
    const nameFor = (x: string) => x === 'csv' ? `${name}${book.length > 1 ? `-${sheet().name}` : ''}.csv` : `${name}.${x}`;
    const N = await import('../app/native');
    if (k === 'open') { const { openFiles } = await import('../app/actions'); await openFiles([{ name: `${name}.pdf`, bytes: await sheetsToPdf(book, calc, name) }]); if (printNotes.length) toast(printNotes.join(' ')); return false; }
    let place: import('../app/native').Place | null = null;
    const why = (e: unknown) => t('Not saved: {reason}', { reason: t(String((e as Error)?.message ?? e)) });
    if (N.isTauri()) {
      /* one dialog offers Excel, PDF and CSV, the one chosen in the menu first: the file is made for the type picked */
      const kinds = [k, ...(['xlsx', 'pdf', 'csv'] as const).filter(x => x !== k)] as ('xlsx' | 'pdf' | 'csv')[];
      try { place = await N.pickSave(nameFor(k), kinds); } catch (e) { toast(why(e), 'bad'); return false; }
      if (!place) return false;
      if (place.kind === 'xlsx' && k !== 'xlsx' && !(await okToSaveSheet(book.find(s => s.lost?.length)?.lost, file?.name ?? `${name}.xlsx`))) { void N.forgetPlace(place); return false; }
    }
    return writingIn(() => writeAs(k, place));

    async function writeAs(k: string, place: import('../app/native').Place | null): Promise<boolean> {
      let where: string | null = null, savedKind: string = k;
      calc.reset();
      if (place) {
        const turn = nextTurn(), bytes = place.kind === 'xlsx' ? xlsxBytes() : place.kind === 'csv' ? await csvBytes() : await sheetsToPdf(book, calc, name);
        savedKind = place.kind;
        const was = dirty, got: { stamp?: string } = {}, o = opts.origin; if (place.kind === 'xlsx') dirty = false;
        if (o) o.saving = true;
        try { where = await N.writePlace(place, bytes, got, turn); } catch (e) { notSaved(was); void N.forgetPlace(place); toast(why(e), 'bad'); return false; }
        finally { if (o) o.saving = false; }
        if (place.kind === 'xlsx') await nowAt(where, got.stamp);
        if (place.kind === 'xlsx' && writeNotes.length) toast(writeNotes.join(' '), 'bad');
      } else {
        const keep = async (n: string, b: Uint8Array, mime: string) => { where = await N.keepFile(n, b, mime); };
        if (k === 'xlsx') { const b = xlsxBytes(), was = dirty; dirty = false; try { await keep(nameFor('xlsx'), b, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); } catch (e) { notSaved(was); throw e; } if (!where) notSaved(was); }
        if (k === 'xlsx' && writeNotes.length) toast(writeNotes.join(' '), 'bad');
        if (k === 'csv') await keep(nameFor('csv'), await csvBytes(), 'text/csv');
        if (k === 'pdf') { await keep(nameFor('pdf'), await sheetsToPdf(book, calc, name), 'application/pdf'); if (printNotes.length) toast(printNotes.join(' ')); }
      }
      /* only an Excel file holds the whole workbook: after a PDF or CSV the window still has unsaved work */
      if (!where) return false;
      if (savedKind === 'xlsx') inFile = true;
      savedBytes = null; markSaved();
      toast(where === 'download' ? t('Saved to your downloads.') : t('Saved to {path}.', { path: plainPath(where) }));
      return savedKind === 'xlsx';
    }
  }
  draw(); grid.focus();
  return true;
}

/** Whether the first row shows frozen: a freeze of columns only (from Excel) freezes no row. */
/** How far a sheet's sparklines reach (rows, columns), so a sparkline past the typed cells is shown and printed. */
const sparkEnd = (s: Sheet) => { let rows = 0, cols = 0; for (const sp of s.sparks ?? []) { const p = parseRef(sp.ref); if (p) { rows = Math.max(rows, p.r + 1); cols = Math.max(cols, p.c + 1); } } return { rows, cols }; };
const frozenRow = (s: Sheet) => s.freeze && (!s.split || s.split.rows > 0);
/** The rows and columns frozen at the top and start of a sheet (the top row when only that is frozen). */
const panes = (s: Sheet) => (s.freeze ? { rows: s.split ? s.split.rows : 1, cols: s.split ? s.split.cols : 0 } : { rows: 0, cols: 0 });

/** A chart's number from a shown value: 1,234 or $1.50, and a shown 12.5% is the value 0.125. */
/** A cell as a chart reads it: a number as the number itself (never its shown text, whose separators differ by
 *  language: 1 200,50 $ is 1200.5, not 120050), a date or a time as shown (they name the categories). */

/** Prints the used part of every sheet: rows split over pages, wide sheets turned landscape and scaled to fit. */
/** A spreadsheet file (.xlsx, .csv, .tsv) as a PDF, for "Convert to PDF". */
export async function spreadsheetToPdf(file: { name: string; bytes: Uint8Array }): Promise<Uint8Array> {
  let book: Sheet[];
  if (/\.(xlsx|xlsm)$/i.test(file.name)) { await (await import('./shown-pictures')).readyPictures(file.bytes); book = readXlsx(file.bytes); }
  else {
    book = [tableSheet(readTable(file.bytes, file.name), 'Sheet1')];
    // a first row of names over the data is a header: it is repeated at the top of every page, as a frozen row is
    const s = book[0], { rows, cols } = used(s), first = Array.from({ length: cols }, (_, c) => s.cells.get(key(0, c)) ?? '');
    if (rows > 1 && first.some(v => v.trim()) && first.every(v => !v.trim() || typeof literal(v) === 'string')) s.freeze = true;
  }
  const calc = bookCalc(() => book);
  return sheetsToPdf(book, calc);
}

/** What the last print could not fit as it is: columns cut at the page edge, sheets split across pages side by side. */
export const printNotes: string[] = [];
async function sheetsToPdf(book: Sheet[], calc: Calc, file = ''): Promise<Uint8Array> {
  const doc = await PDFDocument.create(), st = new Stamper(doc);
  printNotes.length = 0;
  const PAPERS: Record<string, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008], a3: [841.89, 1190.55] };
  /* Excel's own: rows 15 pt, its default text (11 pt Calibri) as wide as 10 pt here, margins 0.7" and 0.75" */
  const ROW = 15, TEXT = 10;
  for (const s of book) {
    /* a hidden sheet is not printed, as in Excel */
    if (s.hidden) continue;
    const u = used(s), e = calc.spillEnd(s.name), sk = sparkEnd(s); /* (a merged cell with text prints whole) */ for (const mref of (s.merges ?? []).slice(0, 20_000)) { const bx = refBox(mref); if (bx && s.cells.get(key(bx.r1, bx.c1))) { u.rows = Math.max(u.rows, bx.r2 + 1); u.cols = Math.max(u.cols, bx.c2 + 1); } }
    const rows = Math.max(u.rows, e.rows, sk.rows), cols = Math.max(u.cols, e.cols, sk.cols); if (!rows && !s.charts?.length && !s.art?.length) continue;
    const pr = s.print, hidR = new Set(s.hiddenRows ?? []), hidC = new Set(s.hiddenCols ?? []), rowH = new Map(s.rowH ?? []);
    /* a column of no width of its own prints as Excel's default one (8.43 characters, 64 px), as the saved file does */
    const wOf = (c: number) => (s.colW.get(c) ?? 64) * 0.75, hOf = (r: number) => rowH.get(r) ?? ROW;
    /* where each column and row starts, from the sheet's corner, hidden ones taking no room */
    const starts = (size: (n: number) => number, hid: Set<number>) => { const at = [0]; return (n: number) => { while (at.length <= n) at.push(at[at.length - 1] + (hid.has(at.length - 1) ? 0 : size(at.length - 1))); return at[n]; }; };
    const X = starts(wOf, hidC), Y = starts(hOf, hidR);
    /* the charts and pictures over the cells, in points from the sheet's corner: the file's own where Excel puts them,
       and the charts made here over the same cells as on the screen (whose columns and rows are wider and taller) */
    const scr = starts(c => s.colW.get(c) ?? DEF_W, hidC), scrY = starts(r => (rowH.has(r) ? rowPx(rowH.get(r)!) : ROW_H), hidR);
    const onPaper = (px: number, from: (n: number) => number, to: (n: number) => number, max: number) => { let n = 0; while (n < max && from(n + 1) <= px) n++; const z = from(n + 1) - from(n); return to(n) + (z ? ((px - from(n)) / z) * (to(n + 1) - to(n)) : 0); };
    const over: { x: number; y: number; w: number; h: number; make: () => Promise<PDFImage | null>; img?: PDFImage | null }[] = [];
    for (const a of s.art ?? []) {
      const x = X(a.c) + a.dx, y = Y(a.r) + a.dy, w = a.to ? X(a.to.c) + a.to.dx - x : a.w ?? 0, h = a.to ? Y(a.to.r) + a.to.dy - y : a.h ?? 0;
      if (w < 4 || h < 4) continue;
      over.push({ x, y, w, h, make: async () => {
        if (a.chart) { const svg = chartFromXml(a.chart, w, h, (f, names) => artCells(book, calc, f, s.name, names)); return svg ? doc.embedPng((await chartPng(svg, 3)).src) : null; }
        if (!a.img) return null;
        const bin = fromBase64(a.img.split(',')[1]); if (!bin) return null;
        return a.img.startsWith('data:image/png') ? doc.embedPng(bin) : doc.embedJpg(bin);
      } });
    }
    for (const ch of s.charts ?? []) {
      const x = onPaper(ch.x, scr, X, 16_383), y = onPaper(ch.y, scrY, Y, 1_048_575), w = onPaper(ch.x + ch.w, scr, X, 16_383) - x, h = onPaper(ch.y + ch.h, scrY, Y, 1_048_575) - y;
      if (w < 4 || h < 4) continue;
      over.push({ x, y, w, h, make: async () => {
        const cells: string[][] = [];
        for (let r = ch.range.r; r <= ch.range.r2; r++) { const row: string[] = []; for (let c = ch.range.c; c <= ch.range.c2; c++) row.push(s.cells.has(key(r, c)) || calc.spilled(s.name, r, c) ? chartText(calc.value(s.name, r, c), calc.fmtAt(s.name, r, c)) : ''); cells.push(row); }
        /* (drawn as wide as on the screen, in the shape it has on paper) */
        return doc.embedPng((await chartPng(chartSvg(ch.type, chartData(cells, chartNum), ch.title, ch.w, Math.round((ch.w * h) / w), ch.opts), 3)).src);
      } });
    }
    /* what prints: each range of the print area (each starts a page), or every used cell; an area past the used cells
       stops at them (A1:F1048576 is not a million empty rows) */
    const blocks = (pr?.area ? [pr.area, ...(pr.areas ?? [])] : ['']).map(ref => {
      const area = ref ? refBox(ref) : null;
      /* with no print area, the charts and pictures count as used too (Excel prints the columns they sit over) */
      const last = (from: (n: number) => number, end: number, max: number) => { let n = 0; while (n < max && from(n + 1) < end - 0.01) n++; return n; };
      const artR = Math.max(-1, ...over.map(o => last(Y, o.y + o.h, 5000))), artC = Math.max(-1, ...over.map(o => last(X, o.x + o.w, 500)));
      const R0 = area?.r1 ?? 0, R1 = area ? Math.min(area.r2, Math.max(rows - 1, artR)) : Math.max(rows - 1, artR), C0 = area?.c1 ?? 0, C1 = area ? Math.min(area.c2, Math.max(cols - 1, artC)) : Math.max(cols - 1, artC);
      const rl: number[] = [], cl: number[] = [];
      for (let r = R0; r <= R1; r++) if (!hidR.has(r)) rl.push(r);
      for (let c = C0; c <= C1; c++) if (!hidC.has(c)) cl.push(c);
      return { rl, cl };
    }).filter(b => b.rl.length && b.cl.length);
    if (!blocks.length) continue;
    const widest = Math.max(...blocks.map(b => b.cl.reduce((a, c) => a + wOf(c), 0)));
    // the page: as set for the sheet, else the paper of the person's region (Letter in the Americas, A4 elsewhere),
    // turned when the columns are wider than it and nothing was set
    const [pw, ph] = pr?.paper ? PAPERS[pr.paper] : paperSize(), land = pr?.land ?? (pr ? false : widest > pw - 72);
    const [PW, PH] = land ? [ph, pw] : [pw, ph];
    const mm = (pr?.margins ?? [0.7, 0.7, 0.75, 0.75]).map(v => v * 72), m = mm[0], top = mm[2], bottom = mm[3];
    const usableW = PW - mm[0] - mm[1], usableH = PH - top - bottom, grid = pr ? !!pr.grid : true;
    // rows and columns printed on every page: Excel's print titles, or the frozen first row
    // (they print on every page even when the print area starts below them, as in Excel)
    const titleRows = pr?.titles ? Array.from({ length: Math.min(50, pr.titles[1] - pr.titles[0] + 1) }, (_, i) => pr.titles![0] + i).filter(r => !hidR.has(r)) : frozenRow(s) ? Array.from({ length: Math.min(50, panes(s).rows) }, (_, i) => i).filter(r => !hidR.has(r)) : [];
    const titleCols = pr?.titleCols ? Array.from({ length: Math.min(30, pr.titleCols[1] - pr.titleCols[0] + 1) }, (_, i) => pr.titleCols![0] + i).filter(c => !hidC.has(c)) : [];
    const tW = titleCols.reduce((a, c) => a + wOf(c), 0), tH = titleRows.reduce((a, r) => a + hOf(r), 0);
    // the scale: as set (a percentage), or fitted to so many pages wide and tall; never below Excel's 10%
    let k = pr?.scale ? pr.scale / 100 : 1;
    const allH = Math.max(...blocks.map(b => b.rl.filter(r => !titleRows.includes(r)).reduce((a, r) => a + hOf(r), 0)));
    if (pr?.fitW) k = Math.min(k, (usableW * pr.fitW) / (widest + tW * (pr.fitW - 1)));
    if (pr?.fitH) k = Math.min(k, (usableH * pr.fitH) / (allH + tH * pr.fitH));
    k = Math.max(0.1, k);
    /* the pages: columns split into bands as wide as the page, rows into pages as tall; Excel's order, down then over;
       a page break set by hand starts a new page or band */
    const split = <T,>(list: T[], size: (v: T) => number, room: number, breakAt: (v: T) => boolean) => {
      const out: T[][] = []; let cur: T[] = [], used = 0;
      /* (a hair over the room is rounding, not another page: fitted to the width must stay one page wide) */
      for (const v of list) { const z = size(v); if (cur.length && (used + z > room + 0.01 || breakAt(v))) { out.push(cur); cur = []; used = 0; } cur.push(v); used += z; }
      if (cur.length) out.push(cur);
      return out;
    };
    const rb = new Set(pr?.breaks ?? []), cbk = new Set(pr?.colBreaks ?? []);
    const pageList: { rs: number[]; cs: number[] }[] = [];
    let wideBands = 0, cut = 0;
    for (const b of blocks) {
      const body = b.cl.filter(c => !titleCols.includes(c));
      const bands = split(body, wOf, Math.max(body.length ? wOf(body[0]) : 0, usableW / k - tW), c => cbk.has(c));
      wideBands = Math.max(wideBands, bands.length); cut += body.filter(c => (wOf(c) + tW) * k > usableW + 0.5).length;
      const downs = split(b.rl.filter(r => !titleRows.includes(r)), hOf, Math.max(ROW, usableH / k - tH), r => rb.has(r));
      for (const band of bands.length ? bands : [[]]) for (const down of downs.length ? downs : [[]]) pageList.push({ rs: [...titleRows, ...down], cs: [...titleCols, ...band] });
    }
    if (cut) printNotes.push(tn(cut, '{sheet}: {n} column is wider than the page and is cut at its edge.', '{sheet}: {n} columns are wider than the page and are cut at its edge.', { sheet: s.name }));
    if (wideBands > 1 && !pr?.colBreaks?.length && !pr?.fitW) printNotes.push(t('{sheet} prints {n} pages wide. Page setup › Fit to the page width puts it on one.', { sheet: s.name, n: wideBands }));
    const sparkAt = new Map((s.sparks ?? []).map(q => [q.ref, q]));
    // conditional formatting and tables print as they show
    const looks = s.cf?.length ? cfLooks(s.cf, [...s.cells.keys(), ...calc.spillCells(s.name).map(([r, c]) => key(r, c))], (r, c) => (s.cells.get(key(r, c)) || calc.spilled(s.name, r, c) ? calc.value(s.name, r, c) : null), (f, r, c, r0, c0) => calc.evaluate(s.name, shiftFormula(`=${f}`, r - r0, c - c0), r, c)) : undefined;
    const tbs = (s.tables ?? []).map(tb => ({ tb, b: tBox(tb.ref)! })).filter(q => q.b);
    const tableLook = (r: number, c: number): { fill?: string; b?: boolean } => {
      const q = tbs.find(x => r >= x.b.r1 && r <= x.b.r2 && c >= x.b.c1 && c <= x.b.c2); if (!q) return {};
      if (!q.tb.noHeader && r === q.b.r1) return { fill: '#E4E9F0', b: true };
      if (q.tb.totals && r === q.b.r2) return { b: true };
      return q.tb.stripes !== false && (r - q.b.r1 - (q.tb.noHeader ? 0 : 1)) % 2 === 0 ? { fill: '#F3F5F8' } : {};
    };
    /* merged cells print as one: the first cell holds the text over the whole range, the others are covered */
    const merged = new Map<string, { r2: number; c2: number }>(), covered = new Set<string>();
    for (const mref of (s.merges ?? []).slice(0, 20_000)) { const bx = refBox(mref); if (!bx) continue; merged.set(key(bx.r1, bx.c1), { r2: bx.r2, c2: bx.c2 }); for (let r = bx.r1; r <= Math.min(bx.r2, bx.r1 + 500); r++) for (let c = bx.c1; c <= Math.min(bx.c2, bx.c1 + 200); c++) if (r !== bx.r1 || c !== bx.c1) covered.add(key(r, c)); }
    const fillRect = (page: ReturnType<typeof doc.addPage>, hex: string, x: number, y: number, w: number, h: number) => { const n = parseInt(hex.slice(1, 7), 16); page.drawRectangle({ x, y, width: w, height: h, color: rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255) }); };
    const left0 = m + (pr?.center ? Math.max(0, (usableW - (tW + Math.max(...pageList.map(p => p.cs.reduce((a, c) => a + wOf(c), 0) - tW))) * k) / 2) : 0);
    const when = new Date(), lang = currentLang();
    for (const [pi, pg] of pageList.entries()) {
      const page = doc.addPage([PW, PH]), stamps = [];
      const xs: number[] = []; { let x = left0; for (const c of pg.cs) { xs.push(x); x += wOf(c) * k; } }
      const ys: number[] = []; { let y = top; for (const r of pg.rs) { ys.push(y); y += hOf(r) * k; } }
      const xi = new Map(pg.cs.map((c, i) => [c, i])), yi = new Map(pg.rs.map((r, i) => [r, i]));
      for (const [ri, r] of pg.rs.entries()) {
        const yTop = ys[ri], rh = hOf(r) * k;
        for (const [ci, c] of pg.cs.entries()) {
          const kk = key(r, c);
          if (covered.has(kk)) continue;
          /* a merged range spans the columns and rows of it on this page */
          const mg = merged.get(kk);
          let w = wOf(c) * k, h = rh;
          if (mg) { w = 0; for (let cc = c; cc <= mg.c2; cc++) if (xi.has(cc)) w += wOf(cc) * k; h = 0; for (let rr = r; rr <= mg.r2; rr++) if (yi.has(rr)) h += hOf(rr) * k; }
          const x = xs[ci], sty = s.styles.get(kk), raw = s.cells.get(kk);
          const cl = looks?.get(kk), tl = tableLook(r, c), fill = cl?.fill ?? sty?.fill ?? tl.fill;
          if (fill) fillRect(page, fill, x, PH - yTop - h, w, h);
          if (cl?.bar) fillRect(page, cl.barColor ?? '#638EC6', x + 1 + (w - 2) * (cl.barAt ?? 0), PH - yTop - h + 2, (w - 2) * cl.bar, h - 4);
          if (grid) page.drawRectangle({ x, y: PH - yTop - h, width: w, height: h, borderColor: rgb(0.85, 0.87, 0.9), borderWidth: 0.4 });
          /* the cell's own border, side by side, as Excel prints it (thin 0.5 pt, medium 1, thick 1.5, double two lines) */
          if (sty?.bd) {
            const yb = PH - yTop - h, yt = PH - yTop;
            for (const [e, a, b2] of [[sty.bd.l, { x, y: yb }, { x, y: yt }], [sty.bd.r, { x: x + w, y: yb }, { x: x + w, y: yt }], [sty.bd.t, { x, y: yt }, { x: x + w, y: yt }], [sty.bd.b, { x, y: yb }, { x: x + w, y: yb }]] as const) {
              if (!e) continue;
              const n = parseInt((e.c ?? '#16181D').slice(1), 16), color = rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
              const thick = e.s === 'thick' ? 1.5 : /^medium/.test(e.s) ? 1 : e.s === 'hair' ? 0.25 : 0.5, dash = /dot/i.test(e.s) && !/dash/i.test(e.s) ? [1, 1.5] : /dash/i.test(e.s) ? [3, 2] : undefined;
              if (e.s === 'double') { const v = a.x === b2.x; for (const o of [-0.8, 0.8]) page.drawLine({ start: v ? { x: a.x + o, y: a.y } : { x: a.x, y: a.y + o }, end: v ? { x: b2.x + o, y: b2.y } : { x: b2.x, y: b2.y + o }, thickness: 0.4, color }); }
              else page.drawLine({ start: a, end: b2, thickness: thick, color, ...(dash ? { dashArray: dash } : {}) });
            }
          }
          // a sparkline: drawn in the cell with lines and bars, as on the screen
          const spk = sparkAt.get(addr(r, c));
          if (spk) {
            const vals = refCells(book, calc, spk.src, s.name).map(chartNum), nums = vals.filter((q): q is number => q !== null);
            if (nums.length) {
              const n = parseInt((spk.color ?? '#376092').slice(1), 16), col = rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255), red = rgb(0.82, 0, 0);
              const pad = 2, IW = w - 2 * pad, IH = h - 2 * pad, yb = PH - yTop - h + pad;
              let lo = spk.type === 'line' ? Math.min(...nums) : Math.min(0, ...nums), hi = spk.type === 'line' ? Math.max(...nums) : Math.max(0, ...nums); if (hi === lo) hi = lo + 1;
              const Y = (q: number) => yb + ((q - lo) / (hi - lo)) * IH, step = IW / Math.max(1, vals.length);
              vals.forEach((q, i) => {
                if (q === null) return;
                const X = x + pad + step * (i + 0.5);
                if (spk.type === 'line') { const nx = vals[i + 1]; if (nx !== null && nx !== undefined) page.drawLine({ start: { x: X, y: Y(q) }, end: { x: X + step, y: Y(nx) }, thickness: 0.8, color: col }); }
                else { const z = spk.type === 'stacked' ? yb + IH / 2 : Y(0), tp = spk.type === 'stacked' ? (q >= 0 ? yb + IH : yb) : Y(q); page.drawRectangle({ x: X - step * 0.35, y: Math.min(z, tp), width: step * 0.7, height: Math.max(0.5, Math.abs(tp - z)), color: q < 0 ? red : col }); }
              });
            }
          }
          if (!raw && !calc.spilled(s.name, r, c)) continue;
          const v: Val = calc.value(s.name, r, c); const pf = calc.fmtAt(s.name, r, c, sty?.fmt), own = xlShow(v, sty, true); let txt = own ?? show(v, pf, sty?.cur);
          /* the cell's own size, as much bigger or smaller than the workbook's as in Excel, and no taller than its row */
          const size = Math.min((TEXT * k * (sty?.size ?? s.base?.size ?? 11)) / (s.base?.size ?? 11), Math.max(TEXT * k, h * 0.85));
          const color = cl?.color ?? sty?.color ?? (v instanceof Err ? '#E5484D' : '#16181D'), bold = !!(sty?.b || cl?.b || tl.b);
          /* a format that fills the spare width: what is before it at the left, the rest at the right */
          const fillAt = txt.indexOf(FILL);
          if (fillAt >= 0) { const before = txt.slice(0, fillAt).trim(), fillCh = [...txt.slice(fillAt + 1)][0] ?? ' '; txt = txt.slice(fillAt + 1 + fillCh.length); if (before && (before.length + txt.length) * size * 0.55 < w - 6) stamps.push({ s: before, x: x + 3, y: yTop + h / 2, size, color, anchor: 'start' as const, bold }); else txt = before + txt; }
          const al = sty?.align ?? (typeof v === 'number' ? 'right' : 'left'), inx = al === 'center' ? 0 : (sty?.ind ?? 0) * INDENT * 0.75 * k;
          /* text runs on over the empty cells beside it, as in Excel (left-aligned: to the right) */
          let room = w - inx;
          if (!mg && typeof v !== 'number' && al === 'left') for (let j = ci + 1; j < pg.cs.length; j++) { const nk = key(r, pg.cs[j]); if (s.cells.get(nk) || covered.has(nk) || merged.has(nk) || calc.spilled(s.name, r, pg.cs[j])) break; room += wOf(pg.cs[j]) * k; }
          const max = Math.floor((room - 4) / (size * 0.55)); let yMid = yTop + h / 2;
          // a number is never cut (123456789012… would read as another number): it is drawn smaller to fit, and
          // shown as #### when even that is too small, as spreadsheets do; text is cut with …
          let cs = size;
          if (typeof v === 'number' && own === undefined && general(pf)) { const fit = fitNumber(v, txt, max); if (!fit.startsWith('#')) txt = fit; }
          if (txt.length > max && typeof v === 'number') { cs = size * Math.max(1, max) / txt.length; if (cs < size * 0.55) { txt = '#'.repeat(Math.max(1, max)); cs = size; } }
          else if (typeof v === 'string' && /\n/.test(txt)) {
            /* its lines one under another, as many as the cell is tall for; the last is drawn below */
            const all = txt.split(/\r?\n/), lh = size * 1.2, n = Math.max(1, Math.min(all.length, Math.floor((h + 0.5) / lh))), short = (z: string) => (z.length > max ? `${z.slice(0, Math.max(1, max - 1))}…` : z), lines = n < all.length ? [...all.slice(0, n - 1), all.slice(n - 1).join(' ')] : all;
            const y0 = sty?.va === 'top' && n > 1 ? yTop + lh * 0.6 : yTop + h / 2 - ((n - 1) * lh) / 2;
            lines.slice(0, -1).forEach((z, i) => stamps.push({ s: short(z), x: al === 'right' ? x + w - 3 - inx : al === 'center' ? x + w / 2 : x + 3 + inx, y: y0 + i * lh, size, color, anchor: (al === 'right' ? 'end' : al === 'center' ? 'middle' : 'start') as 'end' | 'middle' | 'start', bold, italic: !!(sty?.i || cl?.i) }));
            txt = short(lines.at(-1)!); yMid = y0 + (n - 1) * lh;
          }
          else if (txt.length > max) txt = txt.slice(0, Math.max(1, max - 1)) + '…';
          stamps.push({ s: txt, x: al === 'right' ? x + w - 3 - inx : al === 'center' ? x + w / 2 : x + 3 + inx, y: yMid, size: cs, color, anchor: (al === 'right' ? 'end' : al === 'center' ? 'middle' : 'start') as 'end' | 'middle' | 'start', bold, italic: !!(sty?.i || cl?.i) });
          if (sty?.u || sty?.s) {
            const tw = await st.width(txt, cs, bold), x0 = al === 'right' ? x + w - 3 - inx - tw : al === 'center' ? x + (w - tw) / 2 : x + 3 + inx, n = parseInt(color.slice(1, 7), 16), ink = rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255), mid = PH - yMid;
            for (const dy of [sty.u ? -0.47 : null, sty.s ? -0.07 : null]) if (dy !== null) page.drawLine({ start: { x: x0, y: mid + dy * cs }, end: { x: x0 + tw, y: mid + dy * cs }, thickness: Math.max(0.3, cs * 0.06), color: ink });
          }
        }
      }
      /* the charts and pictures over the cells. One that runs past the page goes on at the next, as in Excel: the page's
         columns and rows are runs of neighbours (repeated ones are a run of their own), and each shows its part */
      const runs = (list: number[], from: (n: number) => number, size: (n: number) => number, at: number[]) => { const out: { a: number; b: number; p: number }[] = []; list.forEach((n, i) => { const l = out.at(-1), a = from(n); if (l && Math.abs(l.b - a) < 0.01) l.b = a + size(n); else out.push({ a, b: a + size(n), p: at[i] }); }); return out; };
      const across = over.length ? runs(pg.cs, X, wOf, xs) : [], down = over.length ? runs(pg.rs, Y, hOf, ys) : [];
      for (const o of over) for (const cx of across) for (const ry of down) {
        if (o.x >= cx.b || o.x + o.w <= cx.a || o.y >= ry.b || o.y + o.h <= ry.a) continue;
        /* (a picture that cannot be read is left out, the rest prints) */
        if (o.img === undefined) try { o.img = await o.make(); } catch { o.img = null; }
        if (!o.img) continue;
        page.pushOperators(pushGraphicsState(), rectangle(cx.p, PH - ry.p - (ry.b - ry.a) * k, (cx.b - cx.a) * k, (ry.b - ry.a) * k), clip(), endPath());
        page.drawImage(o.img, { x: cx.p + (o.x - cx.a) * k, y: PH - ry.p - (o.y - ry.a + o.h) * k, width: o.w * k, height: o.h * k });
        page.pushOperators(popGraphicsState());
      }
      /* the header and footer as Excel codes them: &L, &C and &R parts, &P page, &N pages, &A sheet, &D date, &T time */
      const parts = (code: string | undefined) => {
        const out: Record<'L' | 'C' | 'R', string> = { L: '', C: '', R: '' }; if (!code) return out;
        let at: 'L' | 'C' | 'R' = 'C';
        for (const bit of code.split(/(&[LCR])/)) { if (/^&[LCR]$/.test(bit)) { at = bit[1] as 'L' | 'C' | 'R'; continue; } out[at] += bit; }
        for (const z of ['L', 'C', 'R'] as const) out[z] = out[z].replace(/&&/g, '\u0000').replace(/&P/g, () => String(pi + 1)).replace(/&N/g, () => String(pageList.length)).replace(/&A/g, () => s.name.replace(/&/g, '\u0000')).replace(/&F/g, () => file.replace(/&/g, '\u0000')).replace(/&D/g, () => when.toLocaleDateString(lang)).replace(/&T/g, () => when.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })).replace(/&"[^"]*"|&\d+|&[BIUSEXYKFZG](?:[0-9A-F]{6})?/g, '').replace(/\u0000/g, '&').trim();
        return out;
      };
      for (const [code, y] of [[pr?.head, 0.3 * 72 + 8], [pr?.foot, PH - 0.3 * 72 - 4]] as const) {
        const p3 = parts(code);
        for (const [z, x, anchor] of [['L', m, 'start'], ['C', PW / 2, 'middle'], ['R', PW - mm[1], 'end']] as const) if (p3[z]) stamps.push({ s: p3[z], x, y, size: 9, color: '#16181D', anchor });
      }
      await st.draw(page, stamps);
    }
  }
  if (!doc.getPageCount()) doc.addPage(paperSize());
  await st.finish();
  // letters no font here has (emoji, or Chinese with no Chinese font installed) are said, not silently boxed
  const boxes = missingSentence([...st.missing]);
  if (boxes) setTimeout(() => toast(boxes, 'bad'), 400);
  return doc.save();
}
