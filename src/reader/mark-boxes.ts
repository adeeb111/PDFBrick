// Where a highlight goes, from the boxes of the selected words: one box to a line, never over the line beside it, and
// never a second coat where the same colour already is.
export interface Box { x: number; y: number; w: number; h: number }

const over = (a: Box, b: Box) => Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
const oneLine = (a: Box, b: Box) => over(a, b) > Math.min(a.h, b.h) * 0.5;
const meet = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w;

/** The words' boxes joined into lines (a gap as wide as a column's stays open), lines that touch parted halfway. */
export function linesOf(words: Box[]): Box[] {
  const out: Box[] = [];
  for (const b of words) {
    if (b.w < 0.5 || b.h < 0.5) continue;
    const gap = Math.max(4, b.h * 0.8), on = out.find(q => oneLine(q, b) && b.x <= q.x + q.w + gap && q.x <= b.x + b.w + gap);
    if (!on) { out.push({ ...b }); continue; }
    const right = Math.max(on.x + on.w, b.x + b.w), low = Math.max(on.y + on.h, b.y + b.h);
    on.x = Math.min(on.x, b.x); on.y = Math.min(on.y, b.y); on.w = right - on.x; on.h = low - on.y;
  }
  out.sort((a, b) => a.y - b.y);
  out.forEach((a, i) => { for (const b of out.slice(i + 1)) if (meet(a, b) && !oneLine(a, b) && over(a, b) > 0) { const mid = b.y + over(a, b) / 2, low = b.y + b.h; a.h = mid - a.y; b.y = mid; b.h = low - mid; } });
  return out;
}

/** What is left of a box once the places in `taken` are left out. */
export function without(box: Box, taken: Box[]): Box[] {
  let left = [{ ...box }];
  for (const k of taken) left = left.flatMap(b => {
    if (!meet(b, k) || over(b, k) <= 0) return [b];
    if (!oneLine(b, k)) { const low = b.y + b.h; return [k.y > b.y ? { ...b, h: k.y - b.y } : { ...b, y: k.y + k.h, h: low - k.y - k.h }]; }
    return [{ ...b, w: k.x - b.x }, { ...b, x: k.x + k.w, w: b.x + b.w - k.x - k.w }];
  }).filter(b => b.w > 1 && b.h > 1);
  return left;
}
