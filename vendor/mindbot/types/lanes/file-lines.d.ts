import { type Doc, type Passage } from '../find';
import type { Cite, Reply } from '../chat';
/** Who somebody is by the label of a line, or by what was done ("who signed the lease?"): the form of the question says which of the two is asked. */
export declare function whoField(text: string, docs: Doc[]): {
    reply: Reply;
    why: string;
} | null;
/** The sentence of a passage that an answer rests on most (to mark it when the file opens). */
export declare function lineOf(passage: string, answerText: string): string;
/** Which passages come from text a reader may not see, or hold words aimed at AI tools. */
export declare function hiddenIn(ps: Passage[], read?: (path: string) => Promise<Uint8Array>, /** files given with the question, which have no path */ attached?: {
    name: string;
    bytes: Uint8Array;
}[]): Promise<Map<Passage, Cite['hidden']>>;
/** The invoices whose lines do not add up: a line whose quantity × price is not its amount, or lines whose sum is not the
 *  subtotal. Checked in code, from the file's own numbers. */
export declare function linesOff(docs: Doc[]): Promise<(Cite & {
    why: string;
})[] | undefined>;
