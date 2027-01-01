import type { Clause, Heard, Kept, Now, Piece } from './event';
/** Whether a word points at one person. */
export declare const somebody: (head: string | undefined) => boolean;
/** Whether a word only points at somebody or something: who is meant is what `is` of its piece says, once known. */
export declare const pointing: (head: string | undefined) => boolean;
/** The word a piece goes by: what a pronoun stands for, else its own. */
export declare const headOf: (p: Piece) => string;
export declare const severalOf: (x: Piece) => boolean;
/** What a pronoun piece stands for in what was told; undefined when nothing fits or it is no pronoun. */
export declare function whoIs(p: Piece, kept: Kept, not?: string[], verb?: string, asks?: boolean, on?: readonly number[]): Piece | undefined;
/** A clause with its pronouns, owners and bare numbers filled in from what was told. */
export declare function resolved(c: Clause, kept: Kept, now: Now): Clause;
export declare function hear(text: string, kept0: Kept, now: Now): Heard;
