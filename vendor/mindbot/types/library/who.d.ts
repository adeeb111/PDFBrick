import type { Clause, Piece } from '../mind/event';
/** One that was spoken of. */
interface One {
    name: string;
    words: ReadonlySet<string>; /** what it was said to be: "the commune" is it too */
    also?: Set<string>; /** the article's own thing */
    own?: true; /** the sentence it was last spoken of in, and whether that was about it */
    at: number;
    about: boolean; /** the clause */
    clause: number;
    times: number;
    large: boolean;
    can(w: string): boolean | undefined; /** the word it was called by */
    called?: string;
}
export interface Tools {
    own(s: string): string[];
    proper(p: Piece): boolean;
    pointing(w: string | undefined): boolean;
    canBe(p: Piece, w: string): boolean | undefined;
    about(c: Clause): Piece | undefined;
}
export interface Itself {
    name: string;
    words: ReadonlySet<string>;
    is(p: Piece): boolean;
    called(w: string): boolean | undefined;
}
export declare class Spoken {
    private all;
    private at;
    private clause;
    private heard;
    private readonly self;
    private readonly T;
    constructor(self: Itself, T: Tools);
    /** A new part of the article: it is about its own thing, or about the name that heads it. */
    part(under?: string): void;
    sentence(): void;
    /** The one a piece speaks of by name, when it was spoken of before. */
    private known;
    private name;
    private again;
    /** Everyone the word can stand for, with what is known of each. */
    could(w: string, p: Piece, c: Clause): {
        x: One;
        looks: number[];
    }[];
    /** Who is meant by a word of the clause, and how surely; nobody when it is not known well enough. */
    who(w: string, p: Piece, c: Clause): {
        name: string;
        own: boolean;
        sure: number;
    } | undefined;
    /** A clause begins: whom it is about is in mind before its other words are heard. */
    begins(c: Clause): void;
    /** A clause was heard: the others it speaks of are in mind too. */
    ends(c: Clause): void;
    /** The words of a sentence mean one thing each; the next sentence hears them anew. */
    over(): void;
}
export {};
