import type { Clause, Piece } from '../mind/event';
/** A kind by its own word, one of it: "birds" and "bird" are one. */
export declare const kindWord: (w: string) => string;
/** What one article says of its own thing in general: what it is one of, and what it does, has and is ("lay|what|egg"), with whether it does. */
export interface Says {
    kinds: string[];
    does: [prop: string, holds: boolean][];
}
/** Of one kind: how many were read of, and of each thing said: for, against, how it is said, and some of the articles that say it. */
export interface Kind {
    n: number;
    says: Record<string, [yes: number, no: number, words: string, of: number[]]>;
}
/** What is said, without who it is said of; '' when it is only of this one: by name, by number, at one time, of somebody pointed at. */
export declare function prop(c: Pick<Clause, 'verb' | 'pieces'>, itself: (p: Piece) => boolean, proper: (p: Piece) => boolean): {
    key: string;
    words: string;
}[];
/** What an article says of its own thing, from the clauses that were understood. */
export declare function saysOf(cs: readonly Clause[], itself: (p: Piece) => boolean, proper: (p: Piece) => boolean, isNoun: (w: string) => boolean): Says & {
    words: Record<string, string>;
};
/** The kinds a thing counts for: what it is said to be, and what those are kinds of, a few steps up. */
export declare const upFrom: (kinds: readonly string[], of: (w: string) => readonly string[]) => string[];
/** One more article counted for a kind. */
export declare function count(k: Kind, id: number, s: Says & {
    words: Record<string, string>;
}): void;
/** Two halves of what was read, put together. */
export declare function addKind(a: Kind, b: Kind): Kind;
export interface Grown {
    yes: boolean;
    words: string[]; /** how many say so, how many say not, of how many read of */
    says: number;
    not: number;
    n: number;
    of: number[];
    sure: number;
}
/** What holds of a kind, asked for one thing said ("lay|what|egg") or for all with a verb ("eat|what|"); null when too few say it, or they do not agree. */
export declare function holdsOf(k: Kind, key: string): Grown | null;
