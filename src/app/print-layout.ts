// The print layout, without the page: which pages, and where each one sits on each sheet (in points). Used by the
// print window's preview and by the printout, so the two always agree.
import { parsePages } from './form';

export type Which = 'all' | 'current' | 'custom';
export type Subset = 'all' | 'odd' | 'even';
export type Handling = 'scale' | 'multi' | 'booklet' | 'tile';
export type Sizing = 'fit' | 'actual' | 'shrink' | 'custom';
export type Paper = 'auto' | 'letter' | 'a4' | 'legal' | 'a3';
export type Orient = 'auto' | 'portrait' | 'landscape';
export interface PrintOpts { which: Which; range: string; subset: Subset; reverse: boolean; handling: Handling; sizing: Sizing; scale: number; paper: Paper; orient: Orient; perSheet: number; gray: boolean; marks: boolean; white: boolean }

const PAPER: Record<Exclude<Paper, 'auto'>, [number, number]> = { letter: [612, 792], a4: [595.28, 841.89], legal: [612, 1008], a3: [841.89, 1190.55] };
const GRID: Record<number, [number, number]> = { 1: [1, 1], 2: [2, 1], 4: [2, 2], 6: [3, 2], 9: [3, 3] };
const MARGIN = 18, GAP = 12; /* a quarter inch: most printers cannot print to the very edge */

export interface Cell { i: number; x: number; y: number; w: number; h: number }
export interface Sheet { w: number; h: number; cells: Cell[] }

/** The page indexes to print, in order. Throws with a plain message for a range that is not in the file. */
export function chosenPages(o: PrintOpts, total: number, current: number): number[] {
  let list: number[];
  if (o.which === 'current') list = [Math.min(total - 1, Math.max(0, current))];
  else if (o.which === 'custom') list = o.range.trim() ? parsePages(o.range, total) : [...Array(total).keys()];
  else list = [...Array(total).keys()];
  // odd and even are the page numbers people see (page 1 is odd)
  if (o.which !== 'current' && o.subset !== 'all') list = list.filter(i => (i % 2 === 0) === (o.subset === 'odd'));
  if (!list.length) throw new Error('No pages are left to print with these choices.');
  return o.reverse ? list.reverse() : list;
}

/** Lays the pages out on sheets (sizes in points). The same layout is used by the preview and the printout. */
export function layoutSheets(sizes: { w: number; h: number }[], pages: number[], o: PrintOpts): Sheet[] {
  const sheets: Sheet[] = [];
  const paperFor = (p: { w: number; h: number }): [number, number] => o.paper === 'auto' ? [p.w, p.h] : PAPER[o.paper];
  if (o.handling === 'booklet') {
    // folded in half: each sheet side holds two pages; printed on both sides (flip on the short edge), the sheets
    // stacked and folded read in order. Blank pages fill the booklet out to a multiple of four.
    const first = sizes[pages[0]] ?? { w: 612, h: 792 };
    let [W, H] = o.paper === 'auto' ? [first.w * 2, first.h] : PAPER[o.paper];
    if (W < H) [W, H] = [H, W];
    const n = Math.ceil(pages.length / 4) * 4, at = (k: number) => (k < pages.length ? pages[k] : -1);
    const half = (W - 2 * MARGIN) / 2;
    const side = (l: number, r: number): Sheet => ({ w: W, h: H, cells: [[l, 0], [r, 1]].filter(([i]) => i >= 0).map(([i, c]) => {
      const p = sizes[i], s = Math.min(half / p.w, (H - 2 * MARGIN) / p.h), w = p.w * s, h = p.h * s;
      // pages sit against the fold, so the spread reads as one
      return { i, x: c === 0 ? MARGIN + half - w : MARGIN + half, y: (H - h) / 2, w, h };
    }) });
    for (let k = 0; k < n / 4; k++) { sheets.push(side(at(n - 1 - 2 * k), at(2 * k))); sheets.push(side(at(2 * k + 1), at(n - 2 - 2 * k))); }
    return sheets;
  }
  if (o.handling === 'tile') {
    // pages larger than the paper print at full size across several sheets that overlap a little, to tape together;
    // pages that fit print as they are
    for (const i of pages) {
      const p = sizes[i];
      let [W, H] = o.paper === 'auto' ? PAPER.letter : PAPER[o.paper];
      const land = o.orient === 'auto' ? p.w > p.h : o.orient === 'landscape';
      if ((W > H) !== land) [W, H] = [H, W];
      const s = Math.max(0.1, o.scale / 100), pw = p.w * s, ph = p.h * s, aw = W - 2 * MARGIN, ah = H - 2 * MARGIN, ov = 18;
      if (pw <= aw && ph <= ah) { sheets.push({ w: W, h: H, cells: [{ i, x: (W - pw) / 2, y: (H - ph) / 2, w: pw, h: ph }] }); continue; }
      const cols = Math.ceil((pw - ov) / (aw - ov)), rows = Math.ceil((ph - ov) / (ah - ov));
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++)
        sheets.push({ w: W, h: H, cells: [{ i, x: MARGIN - c * (aw - ov), y: MARGIN - r * (ah - ov), w: pw, h: ph }] });
    }
    return sheets;
  }
  const n = o.handling === 'multi' && GRID[o.perSheet] ? o.perSheet : 1;
  if (n === 1) {
    for (const i of pages) {
      const p = sizes[i];
      let [W, H] = paperFor(p);
      const land = o.orient === 'auto' ? p.w > p.h : o.orient === 'landscape';
      if ((W > H) !== land) [W, H] = [H, W];
      const m = o.paper === 'auto' && o.sizing !== 'fit' ? 0 : MARGIN;
      const fit = Math.min((W - 2 * m) / p.w, (H - 2 * m) / p.h);
      const s = o.sizing === 'fit' ? fit : o.sizing === 'actual' ? 1 : o.sizing === 'shrink' ? Math.min(1, fit) : Math.max(0.1, o.scale / 100);
      const w = p.w * s, h = p.h * s;
      sheets.push({ w: W, h: H, cells: [{ i, x: (W - w) / 2, y: (H - h) / 2, w, h }] });
    }
    return sheets;
  }
  // several pages a sheet: always fitted, in reading order; the sheet is turned whichever way fits them larger
  const first = sizes[pages[0]] ?? { w: 612, h: 792 };
  let [W, H] = o.paper === 'auto' ? [first.w, first.h] : PAPER[o.paper];
  if (W > H) [W, H] = [H, W];
  const [a, b] = GRID[n];
  const tryOn = (SW: number, SH: number, cols: number, rows: number) => {
    const cw = (SW - 2 * MARGIN - (cols - 1) * GAP) / cols, ch = (SH - 2 * MARGIN - (rows - 1) * GAP) / rows;
    return { SW, SH, cols, rows, cw, ch, s: Math.min(cw / first.w, ch / first.h) };
  };
  const options = o.orient === 'portrait' ? [tryOn(W, H, b, a)] : o.orient === 'landscape' ? [tryOn(H, W, a, b)] : [tryOn(W, H, b, a), tryOn(H, W, a, b)];
  const g = options.reduce((x, y) => (y.s > x.s ? y : x));
  for (let k = 0; k < pages.length; k += n) {
    const cells: Cell[] = pages.slice(k, k + n).map((i, j) => {
      const p = sizes[i], c = j % g.cols, r = Math.floor(j / g.cols), s = Math.min(g.cw / p.w, g.ch / p.h), w = p.w * s, h = p.h * s;
      return { i, x: MARGIN + c * (g.cw + GAP) + (g.cw - w) / 2, y: MARGIN + r * (g.ch + GAP) + (g.ch - h) / 2, w, h };
    });
    sheets.push({ w: g.SW, h: g.SH, cells });
  }
  return sheets;
}

