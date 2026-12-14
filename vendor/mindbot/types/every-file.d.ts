import type { Doc, Corpus } from './find';
type Index = {
    around(question: string, o?: {
        files?: number;
    }): Promise<{
        docs: Doc[];
        corpus: Corpus | null;
    }>;
    all(): Promise<Doc[]>;
    facts?(): Promise<Doc[]>;
    docs?(paths: string[]): Promise<Doc[]>;
};
/** Every file of the index: by its saved facts, and whole for the files the question will use. An index that keeps no
 *  facts gives every file whole, as before. */
export declare function everyFile(ix: Index, text: string, now: Date): Promise<Doc[]>;
export {};
