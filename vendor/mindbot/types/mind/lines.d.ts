/** A sentence without who is speaking: "our house is old" and "your house is old" are one. */
export declare const plainOf: (s: string) => string;
export interface Line {
    t: string;
    at: number; /** its message */
    n: number; /** for this talk only */
    here?: true; /** put right or ended since */
    over?: true;
}
export declare function oldLines(): {
    t: string;
    at: number;
}[];
export declare const dropOld: () => void;
/** Every sentence told. `not`: the message being told now, when it was heard already. */
export declare function lines(not?: string): Line[];
/** A sentence some reader takes that the memory did not hear by itself (a message of several lines) is told all the same. `stays`: it is kept beyond this
 *  talk though it names a day, when it is done ("I paid $20 today"): what is so around that day only ("the dentist is in three days") goes with it, and so
 *  does what stands in for something only until then. */
export declare function keepLine(text: string, stays?: boolean, at?: number): void;
/** What a sentence told says now, where it points at something told before: "wrong, it is 500 mbps" is "your internet plan is 500 mbps". As it was told where it points at nothing. */
export declare function saysNow(l: Line): string;
/** Forgets one sentence, with what was read from it. `before`: with what it was before it was put right (forgotten, not taken back). Whether it was there. */
export declare function dropLine(t: string, before?: boolean): boolean;
