import type { Event, Piece } from './event';
/** The person's words as MindBot says them. */
export declare const flipped: (s: string) => string;
export declare const Cap: (s: string) => string;
export declare const listed: (xs: string[]) => string;
export declare const count: (n: number) => string;
export declare const amountOf: (n: number, unit?: string, mods?: string[]) => string;
/** A piece's own words, from MindBot's side, with the name a "he" or "it" stands for. */
export declare function words(p: Piece): string;
export declare const withPrep: (p: Piece) => string;
export declare function verbMade(verb: string, span: Event['span'], many: boolean, no?: boolean): string;
export declare const manyIn: (p: Piece) => boolean;
/** The event in a sentence, with only the pieces wanted. */
export declare function sentence(e: Event, pieces: Piece[], want: (p: Piece) => boolean, verb?: string): string;
/** Whether a correction's own words leave out what it is told of ("wrong, it is 500 mbps", "sorry, I meant Dr Lund"): it is said by its parts then. */
export declare const leavesOut: (e: Event) => boolean;
/** The clause as said, from MindBot's side: for reasons and for what someone said. */
export declare function clause(e: Event): string;
export declare const lowered: (s: string) => string;
export declare const asOwner: (n: string) => string;
