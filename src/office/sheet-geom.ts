// Where things are in the Sheets grid, in both reading directions. In a right-to-left page the grid is mirrored:
// column A is on the right, the row numbers are on the right, and the grid scrolls towards the left. Positions here
// are measured from the inline start (the left edge in English, the right edge in Arabic), so the drawing code places
// everything with inset-inline-start and the same numbers serve both directions.

/** True when the page reads right to left (Arabic). */
export const pageRtl = () => typeof document !== 'undefined' && document.documentElement.dir === 'rtl';

/** How far the grid is scrolled from its start, in pixels. Browsers give a right-to-left scroll as 0 or a negative
 *  number (some older engines as a positive one), so only its size counts. */
export const scrollFromStart = (scrollLeft: number) => Math.abs(scrollLeft);

/** The scrollLeft that scrolls a grid `x` pixels from its start. */
export const scrollLeftFor = (x: number, rtl: boolean) => (rtl ? -Math.max(0, x) : x);

/** A pointer's distance from the start edge of the grid's scrolled content (its visible part plus what is scrolled
 *  past). `box` is the grid's place on screen with its border and scrollbar sizes. */
export function pointerFromStart(clientX: number, box: { left: number; clientLeft: number; clientWidth: number; scrollLeft: number }, rtl: boolean): number {
  /* in a right-to-left grid the vertical scrollbar sits on the left, inside clientLeft; the content starts at the
     right edge of the area inside the border and scrollbar */
  if (rtl) return box.left + box.clientLeft + box.clientWidth - clientX + scrollFromStart(box.scrollLeft);
  return clientX - box.left + box.scrollLeft;
}

/** The column under a distance `x` from the start of the first column (row headers already taken off). */
export function columnAt(x: number, colX: (c: number) => number, cols: number): number {
  let c = 0; while (c < cols - 1 && colX(c + 1) <= x) c++;
  return c;
}

/** The first and last columns that show in a window `vw` wide, scrolled `scrollLeft` (either direction's form). */
export function visibleColumns(scrollLeft: number, vw: number, colX: (c: number) => number, cols: number): { c0: number; c1: number } {
  const from = scrollFromStart(scrollLeft);
  let c0 = 0; while (c0 < cols - 1 && colX(c0 + 1) < from) c0++;
  let c1 = c0; while (c1 < cols - 1 && colX(c1) < from + vw) c1++;
  return { c0, c1 };
}

/** A cell's alignment when none is set: text from the reading start, numbers to the reading end, errors and
 *  true/false centred. Given as left/right so a cell's own direction (it follows its text) does not move it. */
export function defaultAlign(v: unknown, isErr: boolean, rtl: boolean): 'left' | 'right' | 'center' {
  if (isErr || typeof v === 'boolean') return 'center';
  const end = typeof v === 'number';
  return end === rtl ? 'left' : 'right';
}

/** How much wider a column gets when its edge is dragged `dx` pixels: in a mirrored grid its edge is on the left. */
export const widthDrag = (dx: number, rtl: boolean) => (rtl ? -dx : dx);

/** The text direction for what is typed in a cell: a formula always reads left to right, anything else follows its
 *  own first letters. */
export const entryDir = (text: string) => (text.trimStart().startsWith('=') ? 'ltr' : 'auto');
