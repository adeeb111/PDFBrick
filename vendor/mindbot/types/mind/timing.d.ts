import type { Clause, Piece } from './event';
import { type Known } from './fit';
import { type Answer } from './look';
import { type Amount } from '../amounts/read';
/** The length of time a piece tells. */
export declare function spanOf(p: Piece): Amount | undefined;
/** A question about when, or how long, answered by working it out; nothing when it was told as it is, which look.ts finds. */
export declare function timed(q: Clause, others: Clause[], K: Known, now: Date): Answer | undefined;
