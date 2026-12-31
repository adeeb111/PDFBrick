/** What the answer is: not told, one run of words, several things, yes, no, something to add and take off, to multiply, to count. */
export declare const KINDS: readonly ['none', 'span', 'list', 'yes', 'no', 'calc', 'times', 'count'];
export type Kind = typeof KINDS[number];
export type Marked = {
    text: string; /** taken off */
    sign: 1 | -1; /** the message it stands in, and where */
    of: number;
    from: number;
    to: number; /** the letters right after it */
    after: string;
};
export type Reading = {
    kind: Kind; /** how sure of the kind, 0 to 1 */
    sure: number; /** the same for every kind, as in KINDS */
    all: number[]; /** the things marked */
    parts: Marked[]; /** the best run of words, and how far above "it isn't there" */
    span: Marked;
    spanSure: number;
};
export type ReadModel = {
    read(question: string, told: readonly string[], before?: string): Reading | null; /** the same, with the thread given back between two layers: for whoever can wait, a long text holds the window for seconds */
    readEasy?(question: string, told: readonly string[], before?: string): Promise<Reading | null>; /** a text as numbers that lie near those of a text that means much the same, a long one in parts */
    embed(text: string): Int8Array; /** what the reader itself makes of a text: its last layer at the start and on the whole, 2 x WIDE numbers (meant.ts) */
    sense?(text: string): Float32Array; /** what MindBot knows by itself, as sentences: which thing each is about, and its numbers for the finder */
    facts?: {
        said: string[];
        of: Uint16Array;
        v: Int8Array;
    };
    bytes: number; /** which reader it is (reader-mark.ts) */
    mark?: string;
};
/** Why the model could not be read, for the app to say. */
export declare let failed: string;
/** Whether there is a model: so it is taken to be until the file proved not to be there (the sources by themselves have none). */
export declare const readerGiven: () => boolean;
export declare function readModel(): Promise<ReadModel | null>;
/** What it points at while it leans to "not said": no answer to be sure of, and no reason to keep it to itself. Of 36 such finds of the kind asked for 20 were right; further down than
 *  this one in three (30 December 2026). Whoever hands it on says that it may be wrong. */
export declare const maybe: (r: Reading) => boolean;
/** Reads with pauses where the model can. */
export declare const easy: (m: ReadModel, question: string, told: readonly string[], before?: string) => Promise<Reading | null>;
