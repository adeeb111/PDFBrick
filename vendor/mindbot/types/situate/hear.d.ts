import type { Reply } from '../chat-types';
/** How it would be kept; nothing is before this is called. Null when it is no such statement. */
export declare function toKeep(text: string): Promise<(() => Reply) | null>;
/** Everything told that is said as so, in order, from the stores that keep it. */
export declare function toldNow(): Promise<{
    said: string;
    at: number;
}[]>;
