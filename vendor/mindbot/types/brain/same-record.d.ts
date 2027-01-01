import type { Doc } from '../find';
/** A number asked for, and the words that say of what: "invoice number HX-20" is the HX-20 of an invoice. */
export interface Code {
    said: string; /** where it stands in the question, with the words that say of what */
    from: number;
    to: number;
    of: readonly string[];
    rx: RegExp;
    digits: string;
}
export type Stands = 'own' | 'says' | 'other' | 'open';
/** What a question names, held against these files. */
export interface Meant {
    codes: readonly Code[];
    party?: string; /** the files with a paper that is the one named; and those that speak of it */
    own: readonly Doc[];
    says: readonly Doc[]; /** how a paper stands to it, by its file and, where a file holds several, a line of it */
    of(path: string, quote?: string): {
        is: Stands; /** what it is instead */
        why?: string;
    };
}
/** The numbers a question names a record by: none that is an amount, a day or how many there are of something. */
export declare function codesIn(text: string, now: Date): Code[];
/** A question about several records, asked of each: "the amount due on invoices 1001 and 1003" is asked of 1001 and of 1003. None where they do not stand beside each other, as one part of the sentence. */
export declare function apiece(text: string, codes: readonly Code[]): string[];
/** Whether an answer only says back the number that was asked with. */
export declare const saidBack: (value: string, codes: readonly Code[]) => boolean;
/** What a question names, held against the files: read once a turn (places.ts). */
export declare function meant(text: string, docs: readonly Doc[], now: Date): Meant;
