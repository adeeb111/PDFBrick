import { opposites } from './wordnet';
/** what chain needs of a kept claim */
export interface Fact {
    q: string;
    s: string;
    ss: string;
    v: string;
    o: string;
    os: string;
    neg: boolean;
    if?: string;
    said: string;
    most?: boolean;
    freq?: string;
    past?: boolean;
}
export interface Chained {
    text: string;
    why: string; /** the sentences it rests on */
    rests: string[];
}
/** Loads the roles of roles once, and the packed WordNet with them. A failure leaves it empty for now: comparisons are then read only as said, and
 *  the next call tries again. */
export declare function loadRelations(): Promise<void>;
export { opposites };
/** Whether a role is one of a role: "grandmother", "sister-in-law". */
export declare const composed: (r: string) => boolean;
/** An answer worked out along a chain of told facts, or null when the question isn't one or no chain answers it. */
export declare function chained(facts: Fact[], question: string, quote: (s: string) => string, isKind: (thing: string, kind: string) => boolean): Chained | null;
