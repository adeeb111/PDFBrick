// Draw ▸ Arrange (TopoDraw's Arrange, from Illustrator): bring to front or send to back (within an item's kind: boxes
// over boxes, pictures over pictures), align the picked items' left, centre or right edges and their top, middle or
// bottom, space three or more evenly across or down, and lock or hide one (locked items stay where they are; hidden
// ones are not drawn, printed or exported until shown again). Plain code on a page: no screen.
import { mapInk, type DPage } from './model';
import { ROW_H } from './display';

export type Align = 'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom';
interface Item { id: string; lock?: boolean; hide?: boolean }
type Kind = 'boxes' | 'texts' | 'notes' | 'tables' | 'pics' | 'ink' | 'frames' | 'links';
const KINDS: Kind[] = ['boxes', 'texts', 'notes', 'tables', 'pics', 'ink', 'frames', 'links'];
const list = (p: DPage, k: Kind) => ((p as unknown as Record<string, Item[] | undefined>)[k] ?? []);

/** An item's box on the page: left, top, right, bottom (null for one without a place of its own, a line). */
export function boundsOf(p: DPage, id: string): [number, number, number, number] | null {
  const b = p.boxes.find(x => x.id === id); if (b) return [b.x - b.w / 2, b.y - b.h / 2, b.x + b.w / 2, b.y + b.h / 2];
  const i = p.pics.find(x => x.id === id); if (i) return [i.x, i.y, i.x + i.w, i.y + i.h];
  const f = p.frames?.find(x => x.id === id); if (f) return [f.x, f.y, f.x + f.w, f.y + f.h];
  const tb = p.tables.find(x => x.id === id); if (tb) { const w = tb.cols.reduce((s, c) => s + c, 0), h = tb.rows.length * ROW_H(tb); return [tb.x, tb.y, tb.x + w, tb.y + h]; }   /* rows as tall as they are drawn */
  const k = p.ink.find(x => x.id === id); if (k && k.pts.length) { const xs = k.pts.map(q => q[0]), ys = k.pts.map(q => q[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
  const tx = p.texts.find(x => x.id === id); if (tx) { const s = tx.size ?? 12, w = Math.max(...tx.text.split('\n').map(l => l.length)) * s * 0.55; return [tx.x, tx.y - s, tx.x + w, tx.y + s * (tx.text.split('\n').length - 1) + s * 0.3]; }
  const n = p.notes.find(x => x.id === id); if (n) return [n.x, n.y, n.x + 160, n.y + 80];
  return null;
}

/** Moves one item (unless locked) by dx, dy. */
export function shift(p: DPage, id: string, dx: number, dy: number) {
  if (!dx && !dy) return;
  for (const b of p.boxes) if (b.id === id && !b.lock) { b.x += dx; b.y += dy; }
  for (const x of [...p.pics, ...p.tables, ...(p.frames ?? [])]) if (x.id === id && !x.lock) { x.x += dx; x.y += dy; }
  for (const x of [...p.texts, ...p.notes]) if (x.id === id && !x.lock) { x.x += dx; x.y += dy; }
  for (const k of p.ink) if (k.id === id && !k.lock) mapInk(k, q => [q[0] + dx, q[1] + dy, q[2]]);
}

/** The picked items lined up on the edge or middle of all of them together (locked ones are the anchor: not moved). */
export function align(p: DPage, ids: string[], how: Align) {
  const all = ids.map(id => [id, boundsOf(p, id)] as const).filter((x): x is readonly [string, [number, number, number, number]] => !!x[1]);
  if (all.length < 2) return;
  const L = Math.min(...all.map(x => x[1][0])), T = Math.min(...all.map(x => x[1][1])), R = Math.max(...all.map(x => x[1][2])), B = Math.max(...all.map(x => x[1][3]));
  for (const [id, [l, t, r, b]] of all) {
    const dx = how === 'left' ? L - l : how === 'right' ? R - r : how === 'centre' ? (L + R) / 2 - (l + r) / 2 : 0;
    const dy = how === 'top' ? T - t : how === 'bottom' ? B - b : how === 'middle' ? (T + B) / 2 - (t + b) / 2 : 0;
    shift(p, id, dx, dy);
  }
}

/** Three or more picked items spaced evenly between the first and the last, across (x) or down (y): the gaps between
 *  them made equal, whatever their sizes. */
export function spaceEvenly(p: DPage, ids: string[], axis: 'x' | 'y') {
  const all = ids.map(id => [id, boundsOf(p, id)] as const).filter((x): x is readonly [string, [number, number, number, number]] => !!x[1]);
  if (all.length < 3) return;
  const [a, z] = axis === 'x' ? [0, 2] : [1, 3];
  all.sort((m, n) => m[1][a] - n[1][a]);
  const first = all[0][1][a], last = all[all.length - 1][1][z];
  const used = all.reduce((s, x) => s + (x[1][z] - x[1][a]), 0), gap = (last - first - used) / (all.length - 1);
  let at = first;
  for (const [id, bb] of all) { const d = at - bb[a]; shift(p, id, axis === 'x' ? d : 0, axis === 'y' ? d : 0); at += bb[z] - bb[a] + gap; }
}

/** The picked items brought to the front, or sent to the back, of their kind (their order among themselves kept). */
export function restack(p: DPage, ids: Set<string>, to: 'front' | 'back') {
  for (const k of KINDS) {
    const l = list(p, k); if (!l.length) continue;
    /* a locked item keeps its place in the stack too */
    const go = (x: { id: string; lock?: boolean }) => ids.has(x.id) && !x.lock, picked = l.filter(go), rest = l.filter(x => !go(x));
    if (!picked.length) continue;
    l.splice(0, l.length, ...(to === 'front' ? [...rest, ...picked] : [...picked, ...rest]));
  }
}

/** The picked items locked or unlocked, hidden or shown (lines are never locked; a hidden box hides its lines). */
export function setFlag(p: DPage, ids: Set<string> | 'all', flag: 'lock' | 'hide', on: boolean) {
  for (const k of KINDS) for (const x of list(p, k)) if ((ids === 'all' || ids.has(x.id)) && !(flag === 'lock' && k === 'links')) { if (on) x[flag] = true; else delete x[flag]; }
}

/** How many items are hidden on the page (for "Show all"). */
export const hiddenCount = (p: DPage) => KINDS.reduce((n, k) => n + list(p, k).filter(x => x.hide).length, 0);

/** Whether every one of these items has the flag (a second Lock unlocks). */
export const allFlagged = (p: DPage, ids: string[], flag: 'lock' | 'hide') => ids.every(id => KINDS.some(k => list(p, k).some(x => x.id === id && x[flag])));

/** Every item on the page that is not locked or hidden (Ctrl+A). */
export const everything = (p: DPage) => KINDS.flatMap(k => list(p, k).filter(x => !x.lock && !x.hide).map(x => x.id));
