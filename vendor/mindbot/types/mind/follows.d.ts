import type { Clause, Event, Piece } from './event';
import { type Known } from './fit';
import type { Found } from '../developmental/known';
/** The events that are only told as part of a rule: not so by themselves. */
export declare const supposed: (events: Event[]) => Set<number>;
/** The answer that follows, in the reasoner's own words, or nothing. */
export declare function follows(q: Clause, K: Known): Found | undefined;
/** Who somebody's brother or grandmother is, through the family told. */
export declare function family(p: Piece, K: Known): {
    names: string[];
    guess: boolean;
    because: number[];
} | undefined;
