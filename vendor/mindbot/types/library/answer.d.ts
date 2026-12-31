import type { ReadModel, Reading } from '../mind/read-model';
import { type Meaning } from '../meaning';
import type { Library, Link, Article } from './open';
import { type Way } from './facts';
import { type Want } from '../evidence/ask';
export interface Say {
    text: string;
    id: number;
    title: string;
    links: Link[];
    score: number; /** which of the question's words it says */
    has: number[]; /** the sentence that led here */
    from?: Say; /** what its place rests on (rank.ts) */
    parts?: number[];
}
export interface Known {
    text: string;
    value: string;
    steps: {
        said: string;
        title: string;
    }[];
    clear: number;
}
export interface Thing {
    name: string;
    ids: number[];
    rare: number;
    at: number;
    n: number;
}
/** The names in a question that lead somewhere, the rarest first. */
export declare function thingsIn(q: string, L: Library, M?: Meaning | null): Promise<Thing[]>;
/** What was found is let go, with what the library itself holds. */
export declare const forgetThings: (L: Library) => void;
declare class Words2 {
    readonly words: string[];
    readonly raw: string[];
    private readonly m;
    private readonly v;
    private readonly weigh;
    constructor(words: string[], raw: string[], rare: number[], m: Meaning | null);
    private vec;
    /** How well a text says each word of the question: as it is, or by a word that means much the same. */
    fit(text: string): number[];
    cover(f: readonly number[]): number;
}
/** An article's lines as sentences that stand by themselves: under its name, where they don't say it. */
export declare function sayings(a: Article, from?: number, to?: number): Say[];
/** What a thing says it is, its first sentence. */
export declare const isA: (a: Article) => string;
export declare function kindAsked(q: string): string | null;
/** Whether an article is about a thing of a kind, as its first sentence says after "is a" or "was the". */
export declare function ofKind(a: Article, kind: string): boolean;
/** The thing of a kind an article's first sentences link to: the country a town says it is in, the sport a club says it plays. */
export declare function itsKind(a: Article, kind: string, L: Library): Promise<{
    value: string;
    said: string;
} | null>;
/** What sort of answer a question wants, whatever the names in it mean as words (Bill Murray is no bill). */
export declare const wantAsked: (q: string) => Want;
/** The sentences of the library nearest to a question. */
export declare function near(q: string, L: Library, M: Meaning | null): Promise<{
    says: Say[];
    W: Words2;
    things: Thing[];
}>;
/** Where the links of a sentence lead, as far as it says what is still open of the question. */
export declare function onward(s: Say, L: Library, W: Words2, kind: string | null): Promise<Say[]>;
/** One reading of a few sentences. */
export interface Seen {
    value: string;
    text: string;
    kind: Reading['kind'];
    clear: number;
    sure: number;
    of: Say;
    round: number; /** the kind asked for: it is one, it is another thing, or nobody says */
    fits: boolean | null;
    more: Say[]; /** whether it has the shape of what is asked */
    shape: boolean; /** what trusting it rests on (rank.ts) */
    signs: number[];
}
/** What the reading model makes of the sentences near a question, group by group, and then of where their links lead. */
export declare function readings(q: string, L: Library, m: ReadModel, M: Meaning | null, ws?: readonly Way[], note?: (s: string) => void, whole?: boolean): Promise<Seen[]>;
/** The best ways through the facts of what a question names. */
export declare function followed(q: string, L: Library, M: Meaning | null): Promise<Way[]>;
/** What was read, the most to be trusted first: how clearly the words answer, how near the sentence is, whether others say the same, and
    whether it is the kind of thing asked for; how much each counts was learned (rank.ts). */
export declare function trusted(q: string, all: readonly Seen[], ws: readonly Way[]): {
    s: Seen;
    worth: number;
}[];
/** How likely a reading has to be right to be said, and to stop reading; how much a way through the facts has to explain, and stand above another. */
export declare const SAY = 0.55, HALF = 0.3, SURELY = 0.85, FOLLOWED = 0.75, ABOVE = 0.08;
/** The answer a library gives, with the sentences it goes through; null when it gives none that is clear. What a question only describes is
    settled first ("the son of Ann Lee"), and then what it asks of that; an answer is as sure as the least sure step to it. */
export declare function answerFrom(q: string, L: Library, m: ReadModel | null, M: Meaning | null, note?: (s: string) => void, least?: number, deep?: number): Promise<Known | null>;
export {};
