import type { Clause, Event, Piece } from './event';
import { type Known } from './fit';
import type { Found } from '../developmental/known';
/** The events that are only told as part of a rule: not so by themselves. */
export declare const supposed: (events: Event[]) => Set<number>;
/** The answer that follows, in the reasoner's own words, or nothing. `ruled`: only what a rule or a ruling out leads to, so where none was told there is nothing to reason over. */
export declare function follows(q: Clause, K: Known, ruled?: boolean): Found | undefined;
/** Who somebody's brother or grandmother is, through the family told. */
export declare function family(p: Piece, K: Known): {
    names: string[];
    guess: boolean;
    because: number[];
} | undefined;
