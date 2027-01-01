import type { Reply, Sources } from '../chat-types';
import { type Act, type Thought } from './judge';
type Turn = (text: string, src: Sources) => Promise<Reply>;
/** Whether a message is an order, by the one reading of it (turn.ts, imperative.ts) and by what was heard of reminders (meant.ts). */
export declare function isOrder(text: string, typed: string): Promise<boolean>;
/** What was said to a question MindBot asked: a yes or a no to a delete, which one was meant, whether to keep it. Each that waits says what it would do with it, and nothing is done before the judge has chosen (brain/one.ts, `asked`).
 *  `again`: the message to read in its place. A question lapses with the message after it. Nothing at all when nothing was asked. */
export declare function awaited(text: string, src: Sources): Promise<{
    again?: string;
    had: Thought[];
}>;
/** What is ordered is done, offered, or said not to be possible here: everybody who can do something with it says what, and nothing is done before the judge has chosen. Each is as sure as the part of the message that is in the order as he read it. What is about one thing of its own
 *  (a rule, a folder, a reminder) goes before what lets go of anything told (`wide`); who only finds out in the doing whether there is such a thing is heard when nobody else is (`near`).
 *  `typed`: the line as it was typed, for the app's shell; `turn`: whoever answers a question said in the same breath. */
export declare function done(text: string, src: Sources, typed: string, turn: Turn): Promise<Thought[]>;
export declare const ruleOf: (text: string) => (src: Sources) => Promise<Act | null>;
export {};
