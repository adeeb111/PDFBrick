import { type Doc } from '../find';
import { Reply, Sources } from '../chat';
import { whenSaid } from '../when';
import type { Place } from './one';
import { type Thought } from './judge';
import { type Read } from './from-files';
export interface Asked {
    text: string; /** without the time, which chooses among the files */
    unsaid: string;
    src: Sources; /** all that may be used, with the guides of the app */
    mine: Doc[]; /** those of the time asked, where a time was */
    then: Doc[];
    span: ReturnType<typeof whenSaid>;
    note: (s: string) => void;
    attached: boolean;
}
export declare const asked: (typed: string, src: Sources) => Promise<Asked>;
export declare function thought(by: string, r: Reply | null, sure: number, say?: () => Promise<Reply>): Thought | null;
/** What the lines of his files say to the question, read once a turn whoever asks (narrowed.ts too): the papers of the time asked and the newest versions first, all of them where those say nothing. */
export declare const firstRead: (A: Asked) => Promise<{
    xs: Read[];
    docs: readonly Doc[];
    older: Map<string, Doc[]>;
    of: (ds: Doc[]) => Sources;
}>;
export declare const files: Place;
/** What is worked out of several papers: a sum, a count, one held against another. */
export declare const book: Place;
/** A file itself, or a list of them. */
export declare const finder: Place;
/** The guides of the app, which are not his files: Linux commands, and what is in it to read. Asked first where the question says Linux, and else when his files have nothing. */
export declare function guides(text: string, src: Sources, first: boolean): Promise<Reply | null>;
