export type Amount = {
    kind: "day" | "at" | "len";
    v: number;
    from: number;
    to: number;
};
export type Said = {
    events: {
        n: number;
        at: number;
    }[];
    amounts: Amount[]; /** the other words, with where each stands */
    words: {
        w: string;
        at: number;
    }[];
};
export type ClockTry = {
    answer: string;
    signs: string[];
    because: number[];
};
export declare function amountsIn(text: string): Amount[];
/** Said back: a day by its name, a time by the clock, a length in its plainest unit. */
export declare const sayValue: (kind: "day" | "at" | "len", v: number) => string;
/** Two lengths or times said differently are the same ("90 minutes", "an hour and a half"). */
export declare const sameValue: (a: string, b: string) => boolean;
/** Every way the sentences and the question could be meant, worked through. `sum`: how likely signs are by what was learned. */
export declare function clock(told: Said[], q: Said, name: (n: number) => string, wants: string, sum: (s: string[]) => number): Generator<ClockTry>;
