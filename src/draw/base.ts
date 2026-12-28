// The small pure parts of the drawing model that drawing itself needs (model.ts also reads and cleans files, for which it
// uses the window): a new item's id, and a box's edges.
import type { DBox } from './model';

let seq = 0;
export type ItemKind = 'DB:' | 'DT:' | 'DN:' | 'DL:' | 'K:' | 'TB:' | 'DP:' | 'TF:' | 'CV:';
/** What an item laid out from a diagram's text stands for: its id there, its words, and for a link the ids of its ends. */
export interface Stands { part: 'box' | 'link' | 'label' | 'group'; of?: string; /** which piece of it, when it is drawn in several (the line down from someone in a sequence) */ piece?: string; name: string; from?: string; to?: string }
/** Gives each item of a drawing its id. The kit names them after what they stand for; the app gives new ones (uid). */
export type Namer = (prefix: ItemKind, stands: Stands) => string;
export const uid = (prefix: ItemKind) => `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}`;

export interface BB { left: number; right: number; top: number; bottom: number }
export const bbOf = (b: DBox): BB => ({ left: b.x - b.w / 2, right: b.x + b.w / 2, top: b.y - b.h / 2, bottom: b.y + b.h / 2 });

export const rgbOf = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
export const lum = (c: string) => { const [r, g, b] = rgbOf(c).map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** How clearly one colour stands out from another: 1 (the same) to 21 (black on white). */
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** A group's fill, moved towards its ground until the links and words that stand on it can be read. */
export function paleOn(c: string, ground: string, ink: string): string {
  let v = rgbOf(c); const to = rgbOf(ground);
  for (let k = 0; k < 40 && contrast(c, ink) < 7; k++) { v = v.map((x, i) => x + (to[i] - x) * 0.1); c = `#${v.map(x => Math.round(x).toString(16).padStart(2, '0')).join('')}`.toUpperCase(); }
  return c;
}
