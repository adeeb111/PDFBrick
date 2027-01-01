import type { Reply, Sources } from '../chat';
/** What the message asks, a piece for each; the message itself when it asks one thing. */
export declare function asked(text: string): string[];
/** Whether it asks several things. (A percent with what it is of said in another part, "a coat costs 60 and is 25% off. What is the price now?", is worked out whole) */
export declare const several: (text: string) => Promise<boolean>;
/** The reply to a message of several questions, each answered by `turn`. */
export declare function splitTurn(text: string, given: Sources, turn: (text: string, given: Sources) => Promise<Reply>): Promise<Reply>;
