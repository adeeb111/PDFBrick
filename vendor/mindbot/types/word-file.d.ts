/** Whether the file could not be read: an app that did not ship it has no word tables (MindBot.status). */
export declare let missing: boolean;
/** The file as it lies, read once until a quiet spell. */
export declare const wordFile: () => Promise<ArrayBuffer>;
/** A page of the word tables ("lexicon/ab"), as a module of it would give it. */
export declare function wordPage(name: string): Promise<{
    default: unknown;
}>;
