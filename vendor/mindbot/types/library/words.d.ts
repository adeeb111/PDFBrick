/** A name as it is looked up: "The Beatles" and "the beatles" are one. */
export declare const nameOf: (s: string) => string;
export declare const rootOf: (w: string) => string;
/** The words of a text that can find it. */
export declare const wordsIn: (s: string) => string[];
export declare const small: (w: string) => boolean;
/** The words a thing is told apart by, in order. ("World War I": its last word is a number, not whoever speaks) */
export declare const rootsOf: (s: string) => string[];
/** A word or a name as 48 bits, two numbers: 24 and 24. */
export declare function markOf(s: string): number;
