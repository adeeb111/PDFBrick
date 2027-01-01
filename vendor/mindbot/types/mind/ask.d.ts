import type { Clause, Kept, Now, Told } from './event';
import { type Known } from './fit';
export { readyAsk } from './fit';
export type Last = {
    question: string;
    told: Told;
};
/** The answer to a question from what was told, or that it wasn't told; null when nothing told bears on it. */
export declare function tell(question: string, kept: Kept, now: Now, last?: Last): Told;
/** The same, from a question already read. */
export declare const tellFrom: (cs: Clause[], kept: Kept, now: Now, last?: Last, suppose?: boolean) => Told;
/** The same, of tellings that are laid out already: many questions asked of them lay them out once. */
export declare function tellOf(cs: Clause[], K: Known, now: Now, last?: Last, suppose?: boolean): Told;
