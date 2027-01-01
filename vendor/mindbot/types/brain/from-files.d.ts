import type { Reply, Sources } from '../chat-types';
import type { Thought } from './judge';
import type { Doc } from '../find';
import type { Meant } from './same-record';
/** Said all the same, to be put right: an answer that was found is never kept back (his order, 29 December 2026). */
export declare const doubted: (r: Reply, why?: string) => Reply;
/** What was found, how sure of it, and whether it is only near the question: a line that sounds like it, beside a value read in its field or beside the words of whom was asked. */
export interface Read {
    reply: Reply;
    sure: number;
    near?: true; /** what is to be written down when it is the one said: reading writes nothing */
    said?(): Promise<unknown>;
}
/** The same turn with only these files to read. */
export declare const only: (src: Sources, ds: Doc[]) => Sources;
/** Which record the question names, held against all the files of the turn (same-record.ts): read once. */
export declare function record(text: string, src: Sources): Promise<Meant>;
/** The one check of everything that stands on files, whoever read it: what is proven to be of another record than the one asked for is said with that doubt, and only when nobody has one that is not. A list of files none of which is the one asked for is no answer. */
export declare function ofRecord<T extends Thought>(text: string, all: readonly T[], src: Sources): Promise<T[]>;
/** How sure an answer read in the files is: the share of the question (judge.ts understood) that is in the answer, in the lines it stands on and the names of their files, and in what was taken in to work it out (`took`). A word that a line says in other words,
 *  or that its paper is of ("bill" of an invoice), is in it too, by the measure the reader of the lines has for each word of the question (evidence/rank.ts); so is the one that says what kind of thing is asked for ("which vendor"), where one of that kind was found. What is done with it ("owe") is not: a paper's total does not say what is still owed. */
export declare function sureOf(text: string, r: Reply, src: Sources, ...took: readonly (string | undefined)[]): Promise<number>;
/** The answer the person pinned to this question: it is the answer, until a file it came from is changed, gone, or not among those that may be read (which is noted whoever answers then). */
export declare function pinned(text: string, src: Sources, note: (s: string) => void): Promise<Reply | null>;
/** What the lines say: every reading of them that came to something, each as sure as it is; none when no paper says anything of it. */
export declare function lines(text: string, src: Sources): Promise<Read[]>;
/** What was worked out over several papers, as it may be said: none when it is of another thing than was asked (the rent where the salary was), with that doubt when a paper it stands on says otherwise. */
export declare function stands(text: string, r: Reply, src: Sources): Promise<Reply | null>;
