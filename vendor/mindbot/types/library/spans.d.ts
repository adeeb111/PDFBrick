import type { Piece } from '../mind/event';
/** From the beginning of the one year to before the other; a year before Christ is below nought. */
export type Years = [from: number, to: number];
/** The years a time says; undefined when it says none. A bare number of three figures is a year only where it is known to be a time (`time`): elsewhere it is a 747. */
export declare function yearsOf(text: string, time?: boolean): Years | undefined;
/** Whether a value says when by itself, as a year alone does not: "430 BC", "the 17th century", "the 1920s". */
export declare const saysWhen: (text: string) => boolean;
/** A day said without its year, on the page of a year: "January 30" there is of that year. */
export declare const dayIn: (p: Piece, page: string) => Piece;
/** The years a clause speaks of, by all its times: from the first to the second where it says two. */
export declare function when(pieces: readonly Piece[]): Years | undefined;
export declare const meet: (a: Years, b: Years) => boolean;
/** Whether two times are one and the same: of rows that say 1901 to 1921 and 1921 to 1940 only one is of the time from 1901 to 1921, though both know 1921. */
export declare const sameTime: (a: Years, b: Years) => boolean;
/** The pieces of a clause with "430 BC" as the time it is. The reader takes it for a thing, a place or an amount, and what stands behind a span for one more. */
export declare function timesIn(pieces: readonly Piece[]): Piece[];
