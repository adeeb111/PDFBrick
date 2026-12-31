import type { Clause, Event, Piece } from './event';
import { type Known } from './fit';
export declare const DAYS: string[];
export declare const each: (p: Piece) => boolean;
export declare const money: (p: Partial<Piece>) => boolean;
/** A time of day in minutes, when the piece says one. */
export declare function clockOf(p: Piece): number | undefined;
export type Day = {
    dow?: number;
    date?: Date;
};
export declare function todayTold(K: Known): number | undefined;
/** The day a piece speaks of, counted from the weekday the person said it is, or else the clock's. */
export declare function dayOf(p: Piece, K: Known, now: Date): Day | undefined;
/** Whether two times can be the same: 1 yes, 0 no, undefined when they are of different sorts (a day and a time of day). */
export declare function sameTime(a: Piece, b: Piece, K: Known, now: Date): number | undefined;
export type Sum = {
    n: number;
    unit?: string; /** the same in other money: never added to the first */
    also?: {
        n: number;
        unit?: string;
    }[];
    mods?: string[];
    because: number[];
    how?: string;
};
/** Whether an amount told is of what is asked for: tomato plants are plants, cousins are people. */
export declare function sameUnit(want: Partial<Piece>, p: Piece, loose?: boolean): boolean;
/** Only what is told of the very thing, where it was told by name: dresses are not shirts because both are clothes. */
export declare function exact<T>(xs: T[], want: Partial<Piece>, unit: (x: T) => string | undefined): T[];
/** How many there are now: what there was, less what went, and what came. */
export declare function stock(want: Partial<Piece>, holder: Piece | undefined, K: Known): Sum | undefined;
export declare const byMinutes: (p: Piece) => number | undefined;
/** The length from a start to an end told in one event, in hours. */
export declare function lengthOf(e: Event): number | undefined;
/** So much for each, times how many there are. */
export declare function times(q: Clause, extra: Clause[], K: Known): Sum | undefined;
export type Placed = {
    name: Piece;
    n: number;
    e: Event;
    p: Piece;
};
export type Order = {
    best: Piece;
    because: number[];
    diff?: Sum;
};
export declare function wayOf(ps: Piece[]): {
    adj: string;
    of: Piece;
} | undefined;
/** Every thing with a measure of its own that "faster" or "older" can be about. */
export declare function measured(adj: string, K: Known, now: Date, want?: Partial<Piece>): Placed[];
/** Who has the most or the least of it. */
export declare function most(adj: string, more: 1 | -1, K: Known, now: Date, want?: Partial<Piece>, among?: Piece[]): Order | undefined;
/** Whether one is more so than the other, by what was told or by their measures. */
export declare function over(a: Piece, adj: string, b: Piece, K: Known, now: Date): {
    yes: boolean;
    because: number[];
} | undefined;
