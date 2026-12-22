// The print layout, without the page: which pages, and where each one sits on each sheet (in points, from the sheet's
// top left). The print window's preview, the print-ready PDF and the printout all come from this one layout, so they
// always agree.
import { parsePages } from './form';
import { t } from '../i18n/i18n';

export type Which = 'all' | 'current' | 'custom';
export type Subset = 'all' | 'odd' | 'even';
/** What is being made. scale is ordinary printing; the rest are the print studio's modes. */
export type Handling = 'scale' | 'multi' | 'booklet' | 'tile' | 'handout' | 'photo' | 'labels' | 'engineering';
export type Sizing = 'fit' | 'actual' | 'shrink' | 'custom';
export type Paper = 'auto' | 'custom' | keyof typeof PAPERS;
export type Orient = 'auto' | 'portrait' | 'landscape';
export type Quality = 'draft' | 'normal' | 'high';
export type Duplex = 'off' | 'long' | 'short';

export interface PrintOpts {
  which: Which; range: string; subset: Subset; reverse: boolean; handling: Handling; sizing: Sizing; scale: number; paper: Paper; orient: Orient;
  perSheet: number; gray: boolean; marks: boolean; white: boolean;
  // the studio's settings; all optional, so a layout asked for with only the basics still works
  paperW?: number; paperH?: number;
  /** blank edge kept on each side, in points (most printers cannot print the last few millimetres) */
  margin?: number;
  /** booklet: extra space at the fold for the binding; poster: how much neighbouring sheets overlap */
  gutter?: number; overlap?: number;
  /** booklet: right binding (for right-to-left reading); sheets per folded signature (0: one signature) */
  rightBind?: boolean; signature?: number;
  /** marks drawn on the sheet */
  cutGuides?: boolean; borders?: boolean; tileLabels?: boolean; assembly?: boolean; ruler?: boolean;
  header?: string; footer?: string; watermark?: string;
  /** handouts: lines for notes beside or under each slide; slide numbers */
  noteLines?: boolean; slideNumbers?: boolean;
  /** photos: size, and fill the sheet with copies */
  photo?: keyof typeof PHOTOS; photoFill?: boolean;
  /** labels: sheet template, and each page fills a sheet or the pages run one per label */
  label?: keyof typeof LABELS; labelRun?: 'repeat' | 'sequence'; labelSkip?: number;
  /** engineering: the drawing's scale and the scale to print at (1:from becomes 1:to) */
  scaleFrom?: number; scaleTo?: number;
  /** part of one page only (page points, top left), set by dragging on the preview; i: the page it was chosen on */
  area?: Area | null;
  /** the chosen area from every page, not only the current one (statements: the same box on each page) */
  areaAll?: boolean;
  /** marks for the printout only (highlights, covers, boxes), drawn on the print copy; the file is not changed */
  paint?: Paint[];
  /** pages left out of this printout (Print Doctor's blank pages) */
  skip?: number[];
  /** a deck's hidden slides, left out unless the person asks for them */
  hide?: number[];
  quality?: Quality; copies?: number; duplex?: Duplex; collate?: boolean; printer?: string;
}

const MM = 72 / 25.4, IN = 72;
export const PAPERS = {
  letter: ['Letter (8.5 × 11 in)', 612, 792], legal: ['Legal (8.5 × 14 in)', 612, 1008], tabloid: ['Tabloid (11 × 17 in)', 792, 1224],
  a5: ['A5 (148 × 210 mm)', 148 * MM, 210 * MM], a4: ['A4 (210 × 297 mm)', 595.28, 841.89], a3: ['A3 (297 × 420 mm)', 841.89, 1190.55],
  a2: ['A2 (420 × 594 mm)', 420 * MM, 594 * MM], a1: ['A1 (594 × 841 mm)', 594 * MM, 841 * MM], a0: ['A0 (841 × 1189 mm)', 841 * MM, 1189 * MM],
  archc: ['ARCH C (18 × 24 in)', 18 * IN, 24 * IN], archd: ['ARCH D (24 × 36 in)', 24 * IN, 36 * IN],
  env10: ['Envelope #10 (4.125 × 9.5 in)', 4.125 * IN, 9.5 * IN], envdl: ['Envelope DL (110 × 220 mm)', 110 * MM, 220 * MM],
  photo4x6: ['Photo 4 × 6 in', 4 * IN, 6 * IN], photo5x7: ['Photo 5 × 7 in', 5 * IN, 7 * IN],
} as const satisfies Record<string, readonly [string, number, number]>;

/** Photo sizes (width × height, points). Passport sizes are the official ones. */
export const PHOTOS = {
  'passport-us': ['Passport, US (2 × 2 in)', 2 * IN, 2 * IN], 'passport-ca': ['Passport, Canada (50 × 70 mm)', 50 * MM, 70 * MM],
  'passport-eu': ['Passport, EU / UK / India (35 × 45 mm)', 35 * MM, 45 * MM], wallet: ['Wallet (2.5 × 3.5 in)', 2.5 * IN, 3.5 * IN],
  '4x6': ['4 × 6 in', 4 * IN, 6 * IN], '5x7': ['5 × 7 in', 5 * IN, 7 * IN], contact: ['Contact sheet (16 a sheet)', 0, 0],
} as const satisfies Record<string, readonly [string, number, number]>;

/** Label sheets: paper, columns × rows, label size, top-left corner of the first label, pitch (all points). */
export interface LabelSheet { name: string; paper: keyof typeof PAPERS; cols: number; rows: number; w: number; h: number; left: number; top: number; dx: number; dy: number }
const L = (name: string, paper: keyof typeof PAPERS, cols: number, rows: number, w: number, h: number, left: number, top: number, dx: number, dy: number): LabelSheet => ({ name, paper, cols, rows, w, h, left, top, dx, dy });
export const LABELS = {
  // the ids are kept as they were (they are stored in people's print settings); the names say the sheet's size
  'avery-5160': L('Address, 30 a sheet (2.625 × 1 in)', 'letter', 3, 10, 2.625 * IN, 1 * IN, 0.1875 * IN, 0.5 * IN, 2.75 * IN, 1 * IN),
  'avery-5163': L('Shipping, 10 a sheet (4 × 2 in)', 'letter', 2, 5, 4 * IN, 2 * IN, 0.15625 * IN, 0.5 * IN, 4.1875 * IN, 2 * IN),
  'avery-5167': L('Return address, 80 a sheet (1.75 × 0.5 in)', 'letter', 4, 20, 1.75 * IN, 0.5 * IN, 0.28125 * IN, 0.5 * IN, 2.0625 * IN, 0.5 * IN),
  'avery-22805': L('Square, 24 a sheet (1.5 × 1.5 in)', 'letter', 4, 6, 1.5 * IN, 1.5 * IN, 0.625 * IN, 0.75 * IN, 1.875 * IN, 1.6667 * IN),
  'avery-5395': L('Name badge, 8 a sheet (3.375 × 2.33 in)', 'letter', 2, 4, 3.375 * IN, 2.3333 * IN, 0.6875 * IN, 0.5833 * IN, 3.75 * IN, 2.5 * IN),
  'avery-8371': L('Business card, 10 a sheet (3.5 × 2 in)', 'letter', 2, 5, 3.5 * IN, 2 * IN, 0.75 * IN, 0.5 * IN, 3.5 * IN, 2 * IN),
  'l7163': L('Address, 14 a sheet (L7163, A4)', 'a4', 2, 7, 99.1 * MM, 38.1 * MM, 4.65 * MM, 15.15 * MM, 101.6 * MM, 38.1 * MM),
  'l7160': L('Address, 21 a sheet (L7160, A4)', 'a4', 3, 7, 63.5 * MM, 38.1 * MM, 7.25 * MM, 15.15 * MM, 66 * MM, 38.1 * MM),
  'card-a4': L('Business card, 10 a sheet (A4)', 'a4', 2, 5, 85 * MM, 55 * MM, 15 * MM, 11 * MM, 95 * MM, 55 * MM),
} as const satisfies Record<string, LabelSheet>;

/** A chosen part of a page, in page points from its top left. i: the page it was chosen on (it prints that page). */
export interface Area { x: number; y: number; w: number; h: number; i?: number }

const GRID: Record<number, [number, number]> = { 1: [1, 1], 2: [2, 1], 3: [3, 1], 4: [2, 2], 6: [3, 2], 9: [3, 3], 16: [4, 4] };
const GAP = 12;
/** The room a header or a footer takes at the sheet's edge. */
export const TEXT_ROOM = 18;
export const MARGIN = 18; /* a quarter inch: most printers cannot print to the very edge */

/** A mark for the printout. Where it sits is kept as fractions of the page as it shows (turned, top left), so it
 *  follows the page into any layout: several a sheet, a booklet, a poster. */
export interface Paint { i: number; x: number; y: number; w: number; h: number; kind: PaintKind }
export type PaintKind = 'yellow' | 'green' | 'pink' | 'cover' | 'box';

/** One page placed on a sheet. clip: only this part of the sheet shows the page (tiles, a chosen area). */
export interface Cell { i: number; x: number; y: number; w: number; h: number; clip?: { x: number; y: number; w: number; h: number } }
/** What a sheet carries besides its pages: tile position, lines for notes, a label for the slide, an assembly map. */
export interface Extra { tile?: { page: number; row: number; col: number; rows: number; cols: number; /** how much it overlaps its neighbours here (narrow paper takes less than asked) */ ov?: number }; notes?: { x: number; y: number; w: number; h: number }[]; slide?: { n: number; x: number; y: number }[]; guide?: { page: number; rows: number; cols: number; pw: number; ph: number; xs: number[]; ys: number[] } }
export interface Sheet { w: number; h: number; cells: Cell[]; extra?: Extra }

export const paperSize = (o: PrintOpts, fallback: { w: number; h: number }): [number, number] =>
  o.paper === 'auto' ? [fallback.w, fallback.h] : o.paper === 'custom' ? [Math.max(36, o.paperW ?? 612), Math.max(36, o.paperH ?? 792)] : [PAPERS[o.paper][1], PAPERS[o.paper][2]];

/** The page indexes to print, in order. Throws with a plain message for a range that is not in the file. */
export function chosenPages(o: PrintOpts, total: number, current: number): number[] {
  let list: number[];
  const one = (i: number) => [Math.min(total - 1, Math.max(0, i))];
  // part of one page prints the page it was chosen on, whichever page is open
  if (o.area && !o.areaAll) list = one(o.area.i ?? current);
  else if (o.which === 'current') list = one(current);
  else if (o.which === 'custom') {
    /* (nothing typed is not every page: "All" is the choice for that) */
    if (!o.range.trim()) throw new Error(t('Type the pages to print, such as 1-3, 5.'));
    list = parsePages(o.range, total);
  }
  else list = [...Array(total).keys()];
  // odd and even are the page numbers people see (page 1 is odd)
  if (o.which !== 'current' && !(o.area && !o.areaAll) && o.subset !== 'all') list = list.filter(i => (i % 2 === 0) === (o.subset === 'odd'));
  if (o.skip?.length) { const s = new Set(o.skip); list = list.filter(i => !s.has(i)); }
  /* (the page asked for by itself is printed even when hidden, and so is a deck with every slide hidden) */
  if (o.hide?.length && o.which !== 'current' && !(o.area && !o.areaAll)) { const s = new Set(o.hide); if (s.size < total) list = list.filter(i => !s.has(i)); }
  if (!list.length) throw new Error(t('No pages are left to print with these choices.'));
  return o.reverse ? list.reverse() : list;
}

const turn = (W: number, H: number, land: boolean): [number, number] => ((W > H) !== land ? [H, W] : [W, H]);
/** The margin as it can be on this paper: at most a quarter of its shorter side, so half the paper is always left to
 *  print on (margins as wide as the paper left no room: a page drawn upside down, or a poster of endless sheets). */
export const marginOn = (M: number, W: number, H: number) => Math.max(0, Math.min(M, Math.min(W, H) / 4));
/** A poster larger than this many sheets is refused, as the Poster tool does. */
export const POSTER_MAX = 400;

/** Lays the pages out on sheets (sizes in points). The same layout is used by the preview and the printout. */
export function layoutSheets(sizes: { w: number; h: number }[], pages: number[], o: PrintOpts): Sheet[] {
  // a header or footer is written in the margin, so the margin is kept wide enough for it not to sit on the page
  const M = Math.max((o.header ?? '').trim() || (o.footer ?? '').trim() ? 18 : 0, Math.min(144, o.margin ?? MARGIN));
  switch (o.handling) {
    case 'booklet': return booklet(sizes, pages, o, M);
    case 'tile': return tiles(sizes, pages, o, M);
    case 'handout': return grid(sizes, pages, o, M, [1, 2, 3, 4, 6, 9].includes(o.perSheet) ? o.perSheet : 3, true);
    case 'multi': return grid(sizes, pages, o, M, GRID[o.perSheet] ? o.perSheet : 2, false);
    case 'photo': return photos(sizes, pages, o, M);
    case 'labels': return labels(sizes, pages, o);
    default: return single(sizes, pages, o, M);
  }
}

function single(sizes: { w: number; h: number }[], pages: number[], o: PrintOpts, M: number): Sheet[] {
  const sheets: Sheet[] = [];
  for (const i of pages) {
    // a chosen area prints as if it were the whole page
    const A = o.area && (pages.length === 1 || o.areaAll) ? o.area : null;
    const a = A ? areaOn(A, sizes[i], A.i !== undefined ? sizes[A.i] : undefined) : null;
    const p = a ? { w: a.w, h: a.h } : sizes[i];
    const land = o.orient === 'auto' ? p.w > p.h : o.orient === 'landscape';
    const [W, H] = turn(...paperSize(o, sizes[i]), land);
    // (paper the size of the page has no margin of its own; a page that may shrink makes room for a header or footer)
    const line = o.sizing === 'shrink' && !!((o.header ?? '').trim() || (o.footer ?? '').trim());
    const m = o.paper === 'auto' && o.sizing !== 'fit' && !a ? (line ? marginOn(TEXT_ROOM, W, H) : 0) : marginOn(M, W, H);
    const fit = Math.min((W - 2 * m) / p.w, (H - 2 * m) / p.h);
    const eng = o.handling === 'engineering' ? Math.max(0.01, (o.scaleFrom ?? 1) / Math.max(0.01, o.scaleTo ?? 1)) : 0;
    const s = eng || (o.sizing === 'fit' ? fit : o.sizing === 'actual' ? 1 : o.sizing === 'shrink' ? Math.min(1, fit) : Math.max(0.1, o.scale / 100));
    const w = p.w * s, h = p.h * s, x = (W - w) / 2, y = (H - h) / 2;
    if (!a) { sheets.push({ w: W, h: H, cells: [{ i, x, y, w, h }] }); continue; }
    const page = sizes[i], k = s;
    sheets.push({ w: W, h: H, cells: [{ i, x: x - a.x * k, y: y - a.y * k, w: page.w * k, h: page.h * k, clip: { x, y, w, h } }] });
  }
  return sheets;
}

/** The chosen area on a page. A page smaller than the one it was chosen on gets the same place scaled to it (the
 *  same part of a smaller statement), never a sliver cut off at its edge. */
export function areaOn(A: Area, page: { w: number; h: number }, from?: { w: number; h: number }): Area {
  const sx = Math.min(1, page.w / Math.max(from?.w ?? 0, A.x + A.w, 1)), sy = Math.min(1, page.h / Math.max(from?.h ?? 0, A.y + A.h, 1));
  const x = Math.max(0, Math.min(page.w - 1, A.x * sx)), y = Math.max(0, Math.min(page.h - 1, A.y * sy));
  return { x, y, w: Math.max(1, Math.min(page.w - x, A.w * sx)), h: Math.max(1, Math.min(page.h - y, A.h * sy)), i: A.i };
}

/** A box dragged on the preview (sheet points) as an area of the page in the cell under it, or null when the box
 *  misses the page (a drag in the margin) or is too small to print. */
export function areaFromDrag(box: { x: number; y: number; w: number; h: number }, c: Cell, page: { w: number; h: number }): Area | null {
  const s = c.w / page.w;
  const x = (box.x - c.x) / s, y = (box.y - c.y) / s, x1 = Math.min(page.w, x + box.w / s), y1 = Math.min(page.h, y + box.h / s);
  const x0 = Math.max(0, x), y0 = Math.max(0, y);
  if (x1 - x0 < 9 || y1 - y0 < 9) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, i: c.i };
}

/** What a printer cannot do is not asked of it: a one-sided printer is sent a one-sided job, a black-and-white one a
 *  grayscale job. */
export function fitToPrinter<T extends Pick<PrintOpts, 'duplex' | 'gray'>>(o: T, caps: { duplex: boolean; colour: boolean } | undefined): T {
  if (!caps) return o;
  return { ...o, duplex: caps.duplex ? o.duplex : 'off', gray: caps.colour ? o.gray : true };
}

function booklet(sizes: { w: number; h: number }[], pages: number[], o: PrintOpts, M: number): Sheet[] {
  // folded in half: each sheet side holds two pages; printed on both sides (flip on the short edge), the sheets stacked
  // and folded read in order. Blank pages fill each signature out to a multiple of four. Long books are made of
  // several signatures (folded stacks) sewn or glued side by side.
  const first = sizes[pages[0]] ?? { w: 612, h: 792 };
  let [W, H] = o.paper === 'auto' ? [first.w * 2, first.h] : paperSize(o, first);
  if (W < H) [W, H] = [H, W];
  M = marginOn(M, W, H);
  const g = Math.min(Math.max(0, o.gutter ?? 0) / 2, (W - 2 * M) / 4), half = (W - 2 * M) / 2 - g;
  const per = o.signature && o.signature > 0 ? o.signature * 4 : Infinity;
  const sheets: Sheet[] = [];
  for (let start = 0; start < pages.length; start += per === Infinity ? pages.length : per) {
    const group = pages.slice(start, start + per), n = Math.ceil(group.length / 4) * 4, at = (k: number) => (k < group.length ? group[k] : -1);
    const side = (a: number, b: number): Sheet => {
      // right binding reads from the right: the spread is mirrored
      const [l, r] = o.rightBind ? [b, a] : [a, b];
      return { w: W, h: H, cells: [[l, 0], [r, 1]].filter(([i]) => i >= 0).map(([i, c]) => {
        const p = sizes[i], s = Math.min(half / p.w, (H - 2 * M) / p.h), w = p.w * s, h = p.h * s;
        // pages sit against the fold (and the gutter), so the spread reads as one
        return { i, x: c === 0 ? W / 2 - g - w : W / 2 + g, y: (H - h) / 2, w, h };
      }) };
    };
    for (let k = 0; k < n / 4; k++) { sheets.push(side(at(n - 1 - 2 * k), at(2 * k))); sheets.push(side(at(2 * k + 1), at(n - 2 - 2 * k))); }
  }
  return sheets;
}

function tiles(sizes: { w: number; h: number }[], pages: number[], o: PrintOpts, M: number): Sheet[] {
  // pages larger than the paper print at full size (or the scale chosen) across several sheets that overlap a little,
  // to trim and tape together; each sheet is labelled with its row and column, and a guide sheet shows where each goes
  const sheets: Sheet[] = [];
  for (const i of pages) {
    const p = sizes[i];
    const land = o.orient === 'auto' ? p.w > p.h : o.orient === 'landscape';
    const [W, H] = turn(...(o.paper === 'auto' ? [612, 792] as [number, number] : paperSize(o, p)), land);
    M = marginOn(M, W, H);
    const s = Math.max(0.1, o.scale / 100), pw = p.w * s, ph = p.h * s, aw = W - 2 * M, ah = H - 2 * M;
    const ov = Math.max(0, Math.min(Math.min(aw, ah) / 2, o.overlap ?? 18));
    if (pw <= aw && ph <= ah) { sheets.push({ w: W, h: H, cells: [{ i, x: (W - pw) / 2, y: (H - ph) / 2, w: pw, h: ph }] }); continue; }
    const cols = Math.ceil((pw - ov) / (aw - ov)), rows = Math.ceil((ph - ov) / (ah - ov));
    if (rows * cols > POSTER_MAX) throw new Error(t('As a poster, page {page} would take {sheets} sheets ({rows} rows of {cols}); at most {max} can be printed. Choose a smaller size or larger paper.', { page: i + 1, sheets: rows * cols, rows, cols, max: POSTER_MAX }));
    if (o.assembly) sheets.push(guideSheet(W, H, M, i, p, rows, cols, (aw - ov) / s, (ah - ov) / s, ov / s));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++)
      sheets.push({ w: W, h: H, cells: [{ i, x: M - c * (aw - ov), y: M - r * (ah - ov), w: pw, h: ph, clip: { x: M, y: M, w: aw, h: ah } }], extra: { tile: { page: i, row: r, col: c, rows, cols, ov } } });
  }
  return sheets;
}

/** The poster's map: the page small, with the grid of sheets drawn over it and each sheet's name. */
function guideSheet(W: number, H: number, M: number, i: number, p: { w: number; h: number }, rows: number, cols: number, stepX: number, stepY: number, ov: number): Sheet {
  const top = M + 36, s = Math.max(0.001, Math.min((W - 2 * M) / p.w, (H - top - M) / p.h)), w = p.w * s, h = p.h * s;
  // where each sheet starts once its overlap is cut off (page points, scaled to the guide's picture)
  const xs = Array.from({ length: cols - 1 }, (_, c) => ((c + 1) * stepX + ov) * s), ys = Array.from({ length: rows - 1 }, (_, r) => ((r + 1) * stepY + ov) * s);
  return { w: W, h: H, cells: [{ i, x: (W - w) / 2, y: top, w, h }], extra: { guide: { page: i, rows, cols, pw: w, ph: h, xs, ys } } };
}

function grid(sizes: { w: number; h: number }[], pages: number[], o: PrintOpts, M: number, n: number, handout: boolean, numbers = handout): Sheet[] {
  // several pages a sheet, always fitted, in reading order; the sheet is turned whichever way fits them larger.
  // Handouts: three a sheet sit down the left with lines beside them; others get lines under each slide when asked.
  const first = sizes[pages[0]] ?? { w: 612, h: 792 };
  let [W, H] = o.paper === 'auto' ? [first.w, first.h] : paperSize(o, first);
  if (W > H) [W, H] = [H, W];
  M = marginOn(M, W, H);
  const [a, b] = GRID[n] ?? [n, 1];
  // a slide's number is written under it: without a margin to hold the last row's, the rows leave room for it
  const under = numbers && (o.slideNumbers !== false || !handout) ? Math.max(0, 11 - M) : 0;
  const lines = handout && o.noteLines !== false;
  const besides = handout && n === 3;
  const tryOn = (SW: number, SH: number, cols: number, rows: number) => {
    const cw = Math.max(1, (SW - 2 * M - (cols - 1) * GAP) / cols), ch = Math.max(1, (SH - 2 * M - under - (rows - 1) * GAP) / rows);
    // the slide's own share of the cell: half beside the lines for three a sheet, two thirds above them otherwise
    const sw = besides ? cw / 2 - GAP / 2 : cw, sh = lines && !besides ? ch * (n === 1 ? 0.6 : 0.66) : ch;
    return { SW, SH, cols, rows, cw, ch, sw, sh, s: Math.min(sw / first.w, sh / first.h) };
  };
  const shapes = besides ? [tryOn(W, H, 1, 3)] : o.orient === 'portrait' ? [tryOn(W, H, b, a)] : o.orient === 'landscape' ? [tryOn(H, W, a, b)] : [tryOn(W, H, b, a), tryOn(H, W, a, b)];
  const g = shapes.reduce((x, y) => (y.s > x.s ? y : x));
  const sheets: Sheet[] = [];
  for (let k = 0; k < pages.length; k += n) {
    const notes: { x: number; y: number; w: number; h: number }[] = [], slide: { n: number; x: number; y: number }[] = [];
    const cells: Cell[] = pages.slice(k, k + n).map((i, j) => {
      const p = sizes[i], c = j % g.cols, r = Math.floor(j / g.cols), s = Math.min(g.sw / p.w, g.sh / p.h), w = p.w * s, h = p.h * s;
      const cx = M + c * (g.cw + GAP), cy = M + r * (g.ch + GAP);
      const x = besides ? cx : cx + (g.cw - w) / 2, y = lines && !besides ? cy : cy + (g.ch - h) / 2;
      if (lines) notes.push(besides ? { x: cx + g.sw + GAP, y: cy + 6, w: g.cw - g.sw - GAP, h: g.ch - 12 } : { x: cx, y: cy + h + 10, w: g.cw, h: g.ch - h - 10 });
      if (handout && o.slideNumbers !== false) slide.push({ n: i + 1, x, y: y + h + 9 });
      return { i, x, y, w, h };
    });
    sheets.push({ w: g.SW, h: g.SH, cells, extra: handout ? { notes, slide } : undefined });
  }
  return sheets;
}

function photos(sizes: { w: number; h: number }[], pages: number[], o: PrintOpts, M: number): Sheet[] {
  const kind = o.photo ?? 'passport-us';
  if (kind === 'contact') return grid(sizes, pages, { ...o, perSheet: 16, orient: 'portrait' }, M, 16, false, true).map(s => ({ ...s, extra: { slide: s.cells.map(c => ({ n: c.i + 1, x: c.x, y: c.y + c.h + 9 })) } }));
  // each picture is cut to the photo's shape from its middle (as photo labs do) and printed at exactly that size
  const [, pw, ph] = PHOTOS[kind];
  let [W, H] = o.paper === 'auto' ? [612, 792] : paperSize(o, { w: 612, h: 792 });
  if (W > H) [W, H] = [H, W];
  M = marginOn(M, W, H);
  const gap = 9, cols = Math.max(1, Math.floor((W - 2 * M + gap) / (pw + gap))), rows = Math.max(1, Math.floor((H - 2 * M + gap) / (ph + gap)));
  if (pw > W - 2 * M || ph > H - 2 * M) throw new Error(t('This photo size does not fit on the paper. Choose larger paper.'));
  const per = cols * rows, list = o.photoFill !== false ? pages.flatMap(i => Array(per).fill(i) as number[]) : pages;
  const ox = (W - (cols * pw + (cols - 1) * gap)) / 2, oy = (H - (rows * ph + (rows - 1) * gap)) / 2;
  const sheets: Sheet[] = [];
  for (let k = 0; k < list.length; k += per) {
    sheets.push({ w: W, h: H, cells: list.slice(k, k + per).map((i, j) => {
      const p = sizes[i], s = Math.max(pw / p.w, ph / p.h), w = p.w * s, h = p.h * s;
      const x = ox + (j % cols) * (pw + gap), y = oy + Math.floor(j / cols) * (ph + gap);
      return { i, x: x + (pw - w) / 2, y: y + (ph - h) / 2, w, h, clip: { x, y, w: pw, h: ph } };
    }) });
  }
  return sheets;
}

/** How many labels a sheet of this kind holds. */
export const perLabelSheet = (k: PrintOpts['label']) => { const l = LABELS[k ?? 'avery-5160']; return l.cols * l.rows; };

function labels(sizes: { w: number; h: number }[], pages: number[], o: PrintOpts): Sheet[] {
  // each page is fitted inside one label. repeat: every label on a sheet shows the same page (one sheet a page);
  // sequence: the pages run one a label, and labels already used on a partly used sheet can be skipped
  const t = LABELS[o.label ?? 'avery-5160'], [W, H] = [PAPERS[t.paper][1], PAPERS[t.paper][2]], per = t.cols * t.rows;
  const skip = o.labelRun === 'sequence' ? Math.max(0, Math.min(per - 1, Math.floor(o.labelSkip ?? 0))) : 0;
  const list: number[] = o.labelRun === 'sequence' ? [...Array(skip).fill(-1) as number[], ...pages] : pages.flatMap(i => Array(per).fill(i) as number[]);
  const sheets: Sheet[] = [];
  for (let k = 0; k < list.length; k += per) {
    const cells: Cell[] = [];
    list.slice(k, k + per).forEach((i, j) => {
      if (i < 0) return;
      const p = sizes[i], lx = t.left + (j % t.cols) * t.dx, ly = t.top + Math.floor(j / t.cols) * t.dy;
      const s = Math.min(t.w / p.w, t.h / p.h), w = p.w * s, h = p.h * s;
      cells.push({ i, x: lx + (t.w - w) / 2, y: ly + (t.h - h) / 2, w, h, clip: { x: lx, y: ly, w: t.w, h: t.h } });
    });
    sheets.push({ w: W, h: H, cells });
  }
  return sheets;
}

/** Modes printed on one side of the paper whatever two-sided setting was remembered: poster tiles are cut and taped,
 *  label and photo sheets are fed once. */
export const ONE_SIDED: Handling[] = ['tile', 'labels', 'photo'];

/** Whether a header or a footer would be written over the pages (printed at true size, they fill the paper). */
export const textOver = (sheets: Sheet[], o: PrintOpts) => sheets.some(sh => sh.cells.some(c => { const b = c.clip ?? c; return (!!(o.header ?? '').trim() && b.y < TEXT_ROOM - 4) || (!!(o.footer ?? '').trim() && b.y + b.h > sh.h - TEXT_ROOM + 4); }));

/** The two-sided setting a job is sent with. A booklet always flips on the short edge (its sheets lie sideways, so a
 *  long-edge flip prints every back upside down); posters, labels and photos print on one side. */
export function duplexFor(o: Pick<PrintOpts, 'duplex' | 'handling'>, oneSided = false): Duplex {
  if (oneSided) return 'off';
  if (o.handling === 'booklet') return 'short';
  if (ONE_SIDED.includes(o.handling)) return 'off';
  return o.duplex ?? 'off';
}

/** Sheets of paper used and printed sides, for the estimate (duplex prints two sides a sheet). */
export function paperUse(sheets: number, o: Pick<PrintOpts, 'copies' | 'duplex' | 'handling'>, oneSided = false) {
  const copies = Math.max(1, Math.floor(o.copies ?? 1)), sides = sheets * copies;
  // a booklet is printed on both sides, unless the printer can only print one
  const two = duplexFor(o, oneSided) !== 'off';
  const perCopy = two ? Math.ceil(sheets / 2) : sheets;
  return { sides, paper: perCopy * copies, saved: two ? sides - perCopy * copies : 0 };
}
