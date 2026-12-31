import type { Reply, Sources } from '../chat-types';
import type { Answer } from './form';
/** What one reader makes of a question, and the way to say it when it is chosen. */
export interface Thought {
    by: string;
    answer: Answer; /** it held the whole question against the whole telling (who is left out, what one only may): its yes or no, and that the telling says neither, need no other reading of the same words */
    settles?: true; /** one sentence was pointed at, by a reader that does not follow what came of it after */
    read?: true; /** the words it would rest on are only near the question: said for want of an answer */
    near?: true; /** how many of the sentences told it was worked out from */
    steps?: number; /** there are files at hand, which may say something else */
    files?: true; /** kept back until the readers of the files had their turn */
    hold?(): void;
    say(): Promise<Reply | null>;
}
/** What follows from the rules that were taught: they keep how a thing was said (on a condition, of most, as somebody's belief), what outranks what, and where two disagree. */
export interface Rules extends Thought {
    as: 'worked' | 'hedged' | 'open'; /** the sentences it rests on */
    rests: readonly string[];
}
/** Whether the rules are to be heard over the memory: they are when the memory has nothing, and when both rest on the same sentence, which the
    memory then read without its condition, its "most" or whose word it is. The same, worked out from more of what was told, is said with
    the steps to it. What it was told of the thing itself, in a sentence the rules do not know, stands. */
export declare function overrules(rules: Rules, memory: Thought): boolean;
/** The thought to say: an answer before none, and of two answers that differ the surer one. Those that say the same are one, said as the first of them says it. */
export declare function weigh(thoughts: readonly Thought[]): Thought | undefined;
type Answered = Extract<Answer, {
    is: 'answer';
}>;
export declare const alike: (a: Answered, b: Answered) => boolean;
/** What speaks against an answer read from files, by the note handed in with it (Cite): it is of another paper than the one whose number was asked, or its own line gives another value.
 *  Proof only: that it does not look like what was asked is none (of ten answers turned down for that, 29 December, ten were right). */
export declare function amiss(text: string, r: Reply, now?: Date): Promise<string>;
/** The one way out: what any other reader answered, held against the question. What was told, by the word card; the files and the world have their own places (from-files.ts, knowledge.ts). */
export declare function lastWord(text: string, r: Reply, src: Sources): Promise<Reply>;
/** What was told, held against the files at hand: both are said when they differ. Null when nothing told answers it. */
export declare function besideFiles(text: string, src: Sources): Promise<Reply | null>;
/** What the rules come to where the memory of the talk has no thought about the question at all; the clock, a sum and thanks need none of it. */
export declare function byRules(text: string, src: Sources): Promise<Reply | null>;
/** The reply to a question something told bears on: what the memory of the talk makes of it, held against what the question worked out step by step comes to, and against the files when there are any. */
export declare function judged(text: string, src: Sources, first: Thought): Promise<Reply | null>;
export {};
