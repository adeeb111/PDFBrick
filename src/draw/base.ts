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
