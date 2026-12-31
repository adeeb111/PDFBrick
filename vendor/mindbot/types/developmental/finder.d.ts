export type Token = {
    w: string;
    tag: string; /** as it was written */
    s: string;
    at: number;
    base: string;
    doing: boolean;
    points: boolean;
};
export type FinderMind = {
    one: Record<string, number>;
    two: Record<string, number>;
    n: number;
    sum1?: Record<string, number>;
    sum2?: Record<string, number>;
};
export type Span = [from: number, to: number];
export declare const newFinder: () => FinderMind;
export declare class Finder {
    readonly mind: FinderMind;
    constructor(mind: FinderMind);
    find(all: Token[][]): Span[][];
    practise(all: Token[][], marked: Span[][]): void;
    private learn;
    /** The mean over practice, which holds up better on what is new. */
    settled(least?: number): FinderMind;
}
