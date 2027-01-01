type Thing = [names: string[], kind: string, is: string, fields: Record<string, string>];
interface World {
    things: Thing[];
    elements: [string, string][]; /** words that mean nearly the same, a line a group */
    same: string[];
}
export interface Known {
    text: string;
    from: string;
}
export declare const WORDS = "Everyday words (WordNet)";
export declare const load: () => Promise<{
    by: Map<string, Thing>;
    w: World;
}>;
export declare const singular: (x: string) => string[];
export declare function noun(x: string): Promise<{
    w: string;
    is: string;
    kinds: string[][];
} | null>;
/** What a word is a kind of, by its first two meanings, nearest first (src/situate/). */
export declare const kindsOf: (w: string) => Promise<string[]>;
/** What the everyday knowledge calls a thing ("carrot": vegetable), and the lines of words that mean nearly the same. */
export declare const everyday: (ws: Iterable<string>) => Promise<{
    kinds: Map<string, string>;
    same: string[];
}>;
/** A name of its own as it is written: "united kingdom" is "the United Kingdom", "uk" is "the UK". */
export declare const properName: (n: string) => string;
/** last: everything else had its turn, so kinds and plain meanings may be said too; before that only a thing's own facts. A question the
 *  readers of a thing's line leave is read by its parts, over every store (reach.ts), and a word is then said from the dictionaries. */
export declare function askWorld(question: string, last?: boolean): Promise<Known | null>;
export {};
