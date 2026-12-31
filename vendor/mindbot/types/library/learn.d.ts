import type { Clause, Kept } from '../mind/event';
import { type Article, type Library, type Text } from './open';
import { type Says } from './grown';
/** One row of a table. */
export type Row = [under: string, cells: [is: string, value: string][]];
/** Which reader read it. One more each time it understands more: what was read before is then read again, so nothing it once missed stays missed. */
export declare const READER = 8;
/** What was learned from one article: the sentences that were understood, and how many were not. Only the sentences are kept: what they
 *  mean is read from them again when it is asked, so a better reader understands more of the same reading. */
export interface Lesson {
    v: 1;
    id: number;
    title: string; /** what the article itself calls its thing beside its title: "Mozart", "Wolfgang Amadeus Mozart" */
    called?: string[]; /** what the article sets apart at its head, each with what it is: "birth date", "27 January 1756" */
    facts?: [is: string, value: string][]; /** the rows of its tables, each with the heading it stands under and its cells: what the column is called, and what stands in it */
    rows?: Row[]; /** how many other articles link to it: of two of one name, how much better one is known */
    into?: number;
    said: string[]; /** by the place of a sentence in `said`: what its "they" or "it" stands for, where that is not the article's own thing */
    who?: Record<number, Stands>;
    left: number; /** sentences it passed over: what stood before them in the same part gave it nothing */
    unread?: number; /** the articles it speaks of, with how often */
    of: [id: number, n: number][]; /** each word of the things its sentences speak of: what it is found by (learned.ts), not kept in it */
    things?: string[]; /** what it says of its own thing in general, for what is made of all of its kind (grown.ts); not kept in it */
    says?: Says & {
        words: Record<string, string>;
    }; /** what it said that a person called wrong */
    not?: string[];
}
type Stands = Record<string, string>;
declare const parts: () => Promise<{
    P: typeof import("../mind/pieces");
    F: typeof import("../mind/fit");
    A: typeof import("./answer");
    K: typeof import("../mind/keep");
    S: typeof import("../mind/say");
    G: typeof import("../grammar/words");
    C: typeof import("../domains/grammar-words");
    N: typeof import("../wordnet");
}>;
type Parts = Awaited<ReturnType<typeof parts>>;
/** What keeps a sentence from being understood, or '' when its clauses are what it says: each has somebody or something and what is said of it,
 *  none has a word the sentence does not, and said back one after the other they leave nothing out. */
export declare function unclear(sentence: string, cs: readonly Clause[], P: Parts): string;
/** What an article looks like before it is read: how long its lines are, in steps. What such a look is worth nobody says here: the reader learns it from what it read (learned.ts). */
export declare const lookOf: (a: Article) => number;
export declare function rowsOf(a: Article): Map<Text, Row>;
/** One article read. `late` ends it early: then nothing of it is kept, and it is read another time. `usual` is the share of sentences it understands
 *  elsewhere: when so many in a row say nothing to it that this would hardly ever happen there, it leaves that part of the article and goes on with the next. */
export declare function study(L: Library, id: number, now: Date, late?: () => boolean | Promise<boolean>, usual?: number, isOne?: (name: string) => Promise<string>): Promise<Lesson | null>;
/** A lesson, or the sentences of it at these places, as a memory that can be asked (mind/ask.ts): its sentences as events, each by the turn of its place in it. */
export declare function asMemory(l: Lesson, now: Date, at?: readonly number[]): Promise<Kept>;
export {};
