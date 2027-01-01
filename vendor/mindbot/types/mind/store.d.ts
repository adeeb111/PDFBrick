import { type Kept } from './event';
import { type Held } from './pages';
export type Said = {
    t: string; /** as the finder reads it */
    v?: string; /** the same, in the form the older stores hold it */
    c?: string; /** its turn */
    n: number; /** when, by the clock */
    at?: number; /** for this talk only */
    here?: true; /** and only because it holds for a while ("14 today"): what it stands in for comes back */
    while?: true;
};
/** How many messages last: past that the oldest go first (Adeeb, 29 December 2026). */
export declare const LASTING = 5000;
export declare const keptAny: () => boolean;
/** Everything told, of this talk and before it. A new talk stands well apart from the last one, so "he" never reaches back over it. */
export declare function load(): Held;
/** What was told as it stands now, message by message: where one thing of it was put right or changed since, what it is now stands in its place
 *  ("Dinner is on Friday at 6", "No, I meant Thursday": "Dinner is on Thursday at 6"). One of which nothing holds any more, and that cannot be put so, is not among them. */
export declare function asItStands(h: Kept, said: readonly Said[]): Said[];
/** The messages that what was told between two times had put right, each the first of its line of corrections. */
export declare function putRightBetween(from: number, to: number): number[];
/** One of them as it reads now. */
export declare const messageNow: (n: number) => Said | undefined;
/** What was told and still holds, clause by clause, with the name each "he" and "it" stands for in its place; one about the person, or
 *  about somebody never made out, is not among them: the memory of the talk answers those itself. */
export declare function named(h: Kept & {
    said: readonly Said[];
}): Promise<{
    t: string;
    id: number;
}[]>;
export declare function save(h: Held): void;
/** The last telling with these words is kept beyond this talk. Whether it was only of this talk. */
export declare function stays(text: string): boolean;
/** Whether what was said holds for a while only. */
export declare const forNow: (text: string) => boolean;
/** Whether what was said may be kept beyond this talk. `instead`: it takes the place of something that lasts ("I moved to Bergen last month"), so it lasts as that did. */
export declare function lasts(text: string, instead?: boolean): Promise<boolean>;
/** Whether it may be kept beyond this talk, whatever day it names: said as so, and nothing private. */
export declare function lasting(text: string): Promise<boolean>;
/** Everything the older stores hold, said as sentences. */
export declare function older(now: Date): Promise<string[]>;
/** Reads in what the older stores hold, once. How many sentences came over. */
export declare function move(now: Date): Promise<number>;
/** Something changed in the Memory screen, or was taken back: what the older stores no longer hold goes from here, what they now hold comes in. */
export declare function following<T>(act: () => Promise<T> | T): Promise<T>;
/** What was told as the finder reads it, the newest first, a few at a time: kept with the message, and gone with it. */
export declare function findable(said: Said[], m: {
    embed(text: string): Int8Array;
}, most?: number): number;
/** What of all that was told a question can be about, for the reading model: the newest, and of the older what is nearest to it in
    meaning and in its words, each with what was said right after it. `m`: the finder; without it, or for a message it has not read
    yet, the small table that files are searched with says what is near. */
export declare function near(question: string, said: readonly Said[], m?: {
    embed(text: string): Int8Array;
} | null): Promise<string[]>;
/** Takes out every event that names all of these words, and what stands on it; or those of the last telling. How many went. */
export declare const bare: (s: string) => string;
export declare const sents: (t: string) => string[];
/** A value whose card or fact went from another store. */
export declare const lose: (value: string) => void;
/** What was taken out since this was last asked. */
export declare function takeLost(): {
    said: string[];
    values: string[];
};
export declare function forgetEvents(want: readonly string[] | 'last' | {
    from: number;
    to: number;
} | {
    said: string;
} | {
    ids: readonly number[];
}, /** with what each was before a correction: so for a thing forgotten, never for a telling taken back */ before?: boolean): number;
/** A fact another store lets go ("your car is a Civic") goes from here too: every sentence that says its value, of the one it is
    about; of the person's own, every one with the value and the word for it. */
export declare function forgetFact(about: string, rel: string, value: string, /** with what it was before a correction: forgotten, not taken back */ before?: boolean): number;
