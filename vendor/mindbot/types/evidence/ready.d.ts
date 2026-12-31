import type { Doc } from '../find';
import type { ReadModel } from '../mind/read-model';
import type { Pages } from '../stages/scholar.js';
/** Works out the numbers of the facts of these studied files that have none yet, for as long as `on` says so. How many facts. */
export declare function prepare(pages: Pages, docs: readonly Doc[], factsOf: (d: Doc) => {
    text: string;
}[], m: ReadModel, on: () => Promise<boolean>): Promise<number>;
/** The numbers of a text: those kept while studying, else worked out now. */
export declare function numbers(m: ReadModel, pages: Pages): Promise<((t: string) => Int8Array) & {
    ready: (t: string) => boolean;
}>;
/** Lets the numbers of one file go. */
export declare function dropTies(pages: Pages, path: string): void;
