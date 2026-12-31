import type { Doc } from './find';
import type { Reply } from './chat-types';
import type { Meaning } from './meaning';
import { type Book } from './book/build';
export declare const FORMS: readonly ['one', 'sum', 'avg', 'max', 'min', 'count', 'last', 'use', 'owe', 'dueOn', 'other'];
export type Form = typeof FORMS[number];
/** Practice's numbers: one row a form over the features; `sure` is how sure a reading must be to be used. */
export interface Weights {
    w: Float32Array;
    dims: number;
    sure: number;
}
/** What the reader sees: the meaning of the whole question, and the strongest meaning each way among its words. */
export declare function features(q: string, m: Meaning): Float32Array;
export declare function formsOf(w: Float32Array, x: Float32Array): number[];
export declare function readForm(L: Weights, q: string, m: Meaning): {
    form: Form;
    sure: number;
};
/** The numbers kept, one byte each with a scale a form. */
export declare function unpack(k: {
    dims: number;
    sure: number;
    scale: number[];
    w: string;
}): Weights;
/** Who a question names: a company of the book by its name or its first word, or what it sells, as it is written there. */
export declare function whoIn(text: string, book: Book): string | undefined;
/** The question with who and when put aside, as practice saw it. */
export declare const maskOf: (text: string, who: string, when?: string) => string;
/** Other numbers to read by, for a match between two versions (tests); none: the kept ones. */
export declare const readBy: (L?: Weights) => void;
/** The book's answer to a question practice can read, said as a guess; undefined when it is not one, or it is not sure. */
export declare function learnedTurn(text: string, docs: Doc[], now: Date, note: (s: string) => void, L?: Weights): Promise<Reply | undefined>;
