import type { Clause, Event, Piece, Told } from './event';
import { type Known, type View } from './fit';
export type Answer = Exclude<Told, null>;
export type Hit = {
    v: View;
    got: Piece[];
    score: number;
    used: Set<Piece>;
};
/** Asked of a habit: one time that was told apart is not it. */
export declare const HABIT: RegExp;
export declare const wordless: (p: Piece) => boolean;
export declare const made: (answer: string, text: string, because: number[], sure: number, guess?: boolean) => Answer;
export declare const live: (e: Event) => boolean;
export declare const unsaid: (p: Piece) => boolean;
/** Every event side that fits, best first. `all`: also what was denied, ended or replaced. */
export declare function hits(q: Clause, K: Known, now: Date, all?: boolean): Hit[];
export declare function lookUp(q: Clause, K: Known, now: Date): Answer | undefined;
/** A name without what tells who it is: Lena, for "my sister Lena". */
export declare const properName: (p: Piece) => string;
export declare function ownerSaid(p: Piece, K: Known): string;
