import { type Turn } from './turn';
export declare const WHICH_ASKED = "ask.whichpending";
export declare function waitingOn(): Turn['waiting'];
export declare function turnNo(): number;
export declare function nextTurnNo(): number;
/** Whether a question asked at turn `n` is answered by this message (the one right after it). */
export declare const answersNow: (n: unknown) => boolean;
/** This message's guesses so far, and a reading that may become one. */
export declare const guessed: () => {
    guesses: string[];
    pending?: {
        what: string;
        words: string[];
    };
};
export declare function openTurn(text: string, prev?: string, whole?: boolean): Turn;
