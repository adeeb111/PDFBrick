/** The page a word stands on. */
export declare const nounPageOf: (w: string) => string;
/** Loads a page; undefined when there is none of that name. A file that can't be read throws. */
export declare function nounPage(p: string): Promise<string | undefined>;
/** A page already loaded. */
export declare const nounPageNow: (p: string) => string | undefined;
