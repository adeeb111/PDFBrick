import type { Order } from './imperative';
export declare const LAST = "told.last";
/** Notes the last sentence a step kept ("Got it: …") and its turn (from its start to its end), so "forget that" knows
 *  what "that" is: what was made in that turn, wherever it was kept. A turn that keeps nothing ("when is the review?")
 *  leaves it in place, for two more turns: "forget that" after asking about a note still means the note. */
export declare function keptNow(text: string, since?: number, until?: number): void;
export declare const last: () => {
    text: string;
    since: number;
    until?: number;
    after?: number;
} | null;
declare let how: () => {
    whole: boolean;
    left: readonly string[];
};
export declare const saysHow: (f: typeof how) => void;
/** What a forget says when it is over: done only when a look through every store afterwards found nothing; else where some of it still
 *  is, or that some store would not let go. `what`: what it was about. */
export declare function forgotSaid(what?: string): string;
/** The order to forget something told, as the turn read it (turn.ts), or null. "Forget" is always about that; a word that takes away in general ("delete") is not
 *  where an app here may do it, nor said of what is never told ("the old logs"). */
export declare const forgets: (text: string) => Order | null;
/** What an order to forget names, without the order: "forget what I told you about Omar", "drop the rule about builds". */
export declare const toForget: (order: string) => string;
/** The last sentence kept in this conversation, if any. */
export declare const lastKept: () => string | null;
export {};
