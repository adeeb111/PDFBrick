import { type Lesson } from './learn';
import { type Grown } from './grown';
/** What was read is put down: every page changed since the last time. */
export declare function putDown(): void;
/** What is known of a kind by what was read of those that are one, asked for a thing said (grown.ts). */
export declare function ofKind(kind: string, said: string): Promise<(Grown & {
    named: string[];
}) | null>;
/** What the thing of this name is, in one word, by what was read of it; '' when nothing was, or when several have the name and are not the same. */
export declare function isOne(name: string): Promise<string>;
/** The lessons with a sentence that speaks of this thing, the ones that have most of the question's other words first; with the places of those sentences, and of the rows of its tables that name it. */
export declare function spokenOf(name: string, question: string, most?: number): Promise<{
    lesson: Lesson;
    at: number[];
    rows: number[];
}[]>;
/** Whether anything was read at all. */
export declare const anyRead: () => boolean;
/** Those of these words that are a word of something it read of. */
export declare function namesRead(words: string[]): Promise<string[]>;
/** What was understood of the things of this name. A name that says which one ("Mercury (element)") is only that one; one that doesn't is
 *  the thing known by the bare name when there is one, or else each of them. */
export declare function lessonsOf(name: string): Promise<Lesson[]>;
/** What articles say that somebody called wrong: whoever reads the library again leaves it out. */
export declare function calledOff(title: string, said: string): Promise<boolean>;
/** The one thing of this name that was read of; null when there is none, or when the name doesn't say which. */
export declare const lessonOf: (name: string) => Promise<Lesson | null>;
/** What it read in, by name. */
export declare const readFrom: () => string;
/** How much was read: articles, sentences understood and not understood, and how many it means to read. */
export declare function readSoFar(): {
    articles: number;
    understood: number;
    left: number;
    next: number;
};
/** The person asked about this: it is read before what it would have gone to by itself. */
export declare function wondered(id: number): void;
/** Whether a person called it wrong of this one, though it holds of its kind. */
export declare const notOfIt: (name: string, prop: string) => boolean;
/** What two articles say otherwise is not settled: what they speak of is read next, whatever else waits. */
export declare function doubted(titles: readonly string[]): Promise<void>;
/** Another reply was given since: what was read is no longer what "that's wrong" is said of. */
export declare const saidNow: (reply: string) => void;
/** Said in the chat to be wrong: all the last reply rested on. */
export declare function thatIsWrong(): Promise<void>;
/** "No, Socrates was not a footballer": what the last reply rested on that says just that is wrong, and the rest of it stays. */
export declare function denied(text: string, now: Date): Promise<void>;
/** The reply that was called wrong rested on these: they go. */
export declare function calledWrong(reply: string): Promise<void>;
/** How it reads. `every`: after how many articles what was read is put down (one, unless somebody reads a whole library at once); `mine`: which articles are its to read, where several share the work. */
export interface Reads {
    every?: number;
    mine?: (id: number) => boolean;
}
/** Reads one more article and keeps what it understood of it; its title, or null when nothing was read. */
export declare function readOn(now: Date, late: () => boolean | Promise<boolean>, how?: Reads): Promise<string | null>;
/** What somebody else read of the same library, put to what was read here: the pages of a store that read other articles of it. */
export declare function join(theirs: {
    getItem(k: string): string | null;
    keys(): string[];
}): Promise<number>;
