import type { Span, Token } from "./finder.js";
export type Lesson = {
    told: string[];
    ask: string;
    answer: string;
};
export type Words = {
    find?(all: Token[][]): Span[][];
    opposite(a: string, b: string): boolean;
    alike(a: string, b: string): boolean;
    base(w: string): string; /** what a word is sure to be: a doing word in a form no thing has ("went", "holds") */
    doing(w: string): boolean; /** a word that places or measures and names nothing ("left", "east", "lightest"): it has an opposite */
    points(w: string): boolean;
};
export type Mind = {
    trust?: Record<string, number>;
    w: Record<string, number>;
    n: number; /** each number times when it changed, so its mean over practice can be read */
    u?: Record<string, number>;
};
export type Reading = {
    answer: string; /** how far ahead of the next answer */
    sure: number;
    because: string[]; /** how likely it is right, by what practice showed of readings like it; only when that was learned (trust) */
    chance?: number;
};
export declare const newReader: () => Mind;
type Thing = {
    said: string;
    head: string;
    mods: string[];
    from: number;
    to: number;
};
type Frame = {
    text: string;
    words: string[];
    things: Thing[];
};
/** The things a sentence speaks of, in order, and all its words. `spans`: runs of words other sentences name things by. */
export declare function frameOf(text: string, W: Words, spans?: ReadonlySet<string>): Frame;
/** The words of a sentence as the finder sees them. */
export declare const finderTokens: (text: string, W: Words) => Token[];
type Pair = {
    a: number;
    b: number;
    key: string[];
    content: string[];
    small: string; /** where the first pointing word stands: before both, between, after */
    at: string; /** how much the rest speaks of the two: in how many other places each comes up */
    tied?: string;
};
type Scene = {
    things: Thing[];
    pairs: Pair[][];
    frames: Frame[];
    ask: Pair;
    asked: number[];
    wants: string;
    q: Frame;
};
export declare class Reader {
    readonly mind: Mind;
    private readonly W;
    constructor(mind: Mind, W: Words);
    private sum;
    private whole;
    private lines;
    private ways;
    /** Words an app or the lexicon says are the other way round. */
    opposites: (w: string) => string[];
    private moves;
    private all;
    private fitting;
    private clocks;
    private told;
    private tries;
    /** Every answer some reading gives, and what was found to speak of: to see which part failed. */
    scene(told: string[], ask: string): Scene;
    could(told: string[], ask: string): {
        answers: string[];
        pairs: number;
        asked: number;
        things: string[];
    };
    /** What practice made over its whole course: steadier than where its last lessons left it. `least`: numbers smaller are dropped. */
    settled(least?: number): Mind;
    /** What the sentences answer, how sure (how far ahead of the next answer), and which sentences say so. */
    read(told: string[], ask: string): Reading;
    private about;
    /** Whether a sentence says something a question can follow: what somebody did with a thing or a place, or how two things
     *  stand to each other. A sentence with one thing ("then she went out") only goes on with what was told before. */
    follows(said: string, on: boolean): "moves" | "orders" | "states" | false;
    /** What a reading of this looked like, to learn from later whether such readings are right. */
    seen(told: string[], ask: string): {
        answer: string;
        about: Record<string, number>;
    } | undefined;
    /** The answer with one way of finding things only. */
    readBy(told: string[], ask: string, learned: boolean): string;
    /** One lesson: the reading that came out right is made likelier, the one it would have given less so. */
    practise(l: Lesson, rate?: number): boolean;
}
/** When readings can be trusted, from readings of lessons that were not practised on, and whether each was right. */
export declare function learnTrust(xs: {
    about: Record<string, number>;
    right: boolean;
}[]): Record<string, number>;
/** A lesson nobody marked still shows what it speaks of: where one way of finding things leads to the right answer and the
    other does not, that one was right. Gives the marks to learn from, or nothing. */
export declare function marksFrom(r: Reader, l: Lesson, W: Words): {
    all: Token[][];
    marked: Span[][];
} | undefined;
/** Whether an answer is the one meant (same-answer.ts); a time or a length may be said another way, "15:00" for "3 pm". */
export declare function fits(got: string, want: string): boolean;
export {};
