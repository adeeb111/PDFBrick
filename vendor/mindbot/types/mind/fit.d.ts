import type { Event, Kept, Piece } from './event';
/** Loads what looking up these texts needs; tell() itself waits for nothing. */
export declare function readyAsk(...texts: string[]): Promise<void>;
/** What a word is a kind of, nearest first, from the tables MindBot already has. */
export declare const kinds: (w: string) => string[];
/** Whether one is a part of the other, or in it: Lyon and France. */
export declare const inside: (w: string, whole: string, n?: number) => boolean;
/** Everything a place is in, as far as the tables know. */
export declare const wholes: (w: string, n?: number) => string[];
export declare const isKind: (w: string, kind: string) => boolean;
/** Whether a word names a sort of person. */
export declare const isPerson: (w: string) => boolean;
export declare const facing: (a: string, b: string) => boolean;
export declare const low: (s: string | undefined) => string;
export declare const mine: (s: string | undefined) => boolean;
/** What a piece is known by: its main word, or the name a "he" or "it" stands for, in plain form. */
export declare function nameOf(p: Piece): string;
export declare const proper: (p: Piece) => boolean;
/** What a thing is also known as: "my sister Lena", "Ella is my daughter". */
export type Known = {
    kept: Kept;
    alias: Map<string, Piece[]>;
    quality: Map<string, Set<string>>;
    views: View[];
};
/** An event from one of its sides. `worth`: how surely that side follows from it. */
export type View = {
    e: Event;
    verb: string;
    pieces: Piece[];
    worth: number; /** only on the day set apart */
    apart?: boolean;
};
export declare function known(kept: Kept): Known;
/** "cancelled", "connected": the verb of a quality that says what was done to it. */
export declare const doneVerb: (p: Piece) => string | undefined;
/** Whether a verb hands something to somebody: "send", "pay". */
export declare const handsOver: (verb: string) => boolean;
/** How surely a piece of a question means a piece told, 0 to 1. */
export declare function same(q: Piece, e: Piece, K: Known, deep?: boolean): number;
/** Whether a piece told is one of the kind asked for: "which sister", "which gate". */
export declare function ofKind(want: Partial<Piece>, e: Piece, K: Known): number;
/** How surely one verb says what the other does. */
export declare function likeVerb(q: string, e: string): number;
export declare const ending: (verb: string) => boolean;
