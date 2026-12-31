import type { Clause } from './event';
import { type Known } from './fit';
import { type Sum } from './work';
/** The question with what it asks for put plainly: "what does it come to" and "what would 30 cost" ask for an amount. */
export declare function asSum(q: Clause): Clause;
/** What is still to do: so many, less those done. */
export declare function leftOver(q: Clause, K: Known): Sum | undefined;
/** What the things asked about cost against what one has; `short`: what is missing, 0 when it is enough. */
export declare function enough(q: Clause, K: Known): {
    short: number;
    unit?: string;
    because: number[];
    how: string;
} | undefined;
/** "How many minutes behind Dana was Omid": a length of time that is a difference. */
export declare const behind: (q: Clause, K: Known) => Sum | undefined;
export declare function summed(q: Clause, K: Known, now: Date): Sum | undefined;
