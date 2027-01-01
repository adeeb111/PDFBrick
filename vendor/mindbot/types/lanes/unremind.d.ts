import type { Every } from '../voice';
type Kept = {
    q: string;
    e: Every;
};
/** Whether a message opens by taking something away ("call off ..."). */
export declare const undoes: (text: string) => boolean;
/** Whether it says so of a reminder in so many words: it is that, whatever hears it. */
export declare const cutSaid: (text: string) => boolean;
/** Whether a message asks for a reminder to go, more than for one to be set or shown. */
export declare function cancels(text: string): Promise<boolean>;
/** Those of the kept ones a message can mean by what it says; none when it says nothing that tells them apart. */
export declare function meantOnes(text: string, kept: Kept[], now?: Date, /** a word of the same meaning counts: not where the message may set one ("take" and "pay" can mean the same) */ alike?: boolean): Kept[];
export {};
