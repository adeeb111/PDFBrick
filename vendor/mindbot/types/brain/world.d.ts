import type { Fact, Find, Source, Thing, Turn, When } from './form';
import type { Value } from '../amounts/read';
import type { Article, Library, Text } from '../library/open';
import type { Meaning } from '../meaning';
export declare const parts: () => Promise<{
    A: typeof import("../library/answer");
    F: typeof import("../library/facts");
    O: typeof import("../library/ask");
    W: typeof import("../library/words");
    R: typeof import("../amounts/read");
    S: typeof import("../small-meaning");
    X: typeof import("../amounts/words");
    K: typeof import("../plain");
}>;
type Parts = Awaited<ReturnType<typeof parts>>;
/** The words of a property that can find it, and how well a row or a word says it. */
interface Prop {
    is: string;
    words: string[];
    fit(label: string): number; /** how well a word of a sentence speaks of it */
    said(w: string): number; /** the kind of amount it is, where the word says so */
    kind?: string; /** other words a count is said by */
    by: string[][]; /** asked the other way round: what this is the capital of */
    back: boolean; /** the start of a life or its end: the first or the second of two days */
    ends?: 0 | 1;
}
export declare function propOf(f: Find, L: Library, M: Meaning | null, P: Parts): Promise<Prop>;
interface Got {
    is: string;
    value: string;
    v?: Value;
    to?: Thing;
    when?: When;
    said: string;
    sure: number;
    fit: number; /** the box's line it is */
    row?: Text;
}
/** A measure or a day as the article's own sentences say it: the figure nearest to a word that speaks of the property. */
export declare function measured(a: Article, f: Find, p: Prop, P: Parts, date: string): Got[];
/** What sort of thing an article says it is about: "city" of "is the capital city of". */
export declare function kindIn(a: Article, isA: (a: Article) => string): string | undefined;
/** The library of articles the app or the person has (src/library/): none, then it has nothing to say. */
export declare function library(): Source;
/** What a definition says beside the noun: the words that describe it, what it has, what it is for and of. */
export declare function defined(is: string): [string, string][];
/** What is known without looking anything up (education/, src/world/): what a thing is, has, can do, is for. */
export declare function common(): Source;
export type { Fact, Turn };
