import type { Doc } from './find.js';
import type { Reply, Sources } from './chat-types.js';
/** An app's sources kept to the folders in `within`; as they are when there is no limit. */
export declare function sourcesWithin<S extends Partial<Sources>>(src: S, folders: readonly string[]): S;
/** The folder index a MindBot was given, for a turn kept to folders. */
export declare const ownIndexWithin: (ix: NonNullable<Sources['index']>, folders: readonly string[]) => {
    around(question: string, o?: {
        files?: number;
    }): Promise<{
        docs: Doc[];
        corpus: import("./find.js").Corpus | null;
    }>;
    all(): Promise<Doc[]>;
    facts?(): Promise<Doc[]>;
    docs?(paths: string[]): Promise<Doc[]>;
    nearest?(q: Float32Array, n?: number): Promise<Doc[]>;
    size?(): number | Promise<number>;
    cut?(): Promise<string[]>;
    knows?(words: string[]): Promise<string[]>;
};
/** One turn kept to the folders of who asks: what is given, kept and held is so from its start to its end, and its reply is looked at once more. Every
 *  way to ask goes through here (index.ts). */
export declare function turnWithin<S extends Sources>(src: S, folders: readonly string[], work: (src: S) => Promise<Reply>): Promise<Reply>;
/** The second lock, on the reply: nothing in it from a file outside the folders, and none that rests on a file it does not name. */
export declare function replyWithin(r: Reply, folders: readonly string[]): Reply;
