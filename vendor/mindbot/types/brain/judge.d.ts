import type { Cite, Reply, Sources } from '../chat-types';
import { type Answer, type From, type Trust } from './form';
import type { Where } from './one';
/** What one reader makes of a question, and the way to say it when it is chosen. */
export interface Thought {
    by: string;
    answer: Answer; /** it is a list of files, and files were what was asked for */
    papers?: true; /** it needs no other reading of the same words: it held the whole question against the whole telling (who is left out, what one only may), or it answers what MindBot itself asked. It says nothing against who read other words, a file or the app (`only`) */
    settles?: true; /** one sentence was pointed at, by a reader that does not follow what came of it after */
    read?: true; /** the words it would rest on are only near the question: said for want of an answer */
    near?: true; /** it was found, and is said with its doubt: near, and yet never kept back for a word that nothing was told */
    doubted?: true; /** how many of the sentences told it was worked out from */
    steps?: number; /** the person's own word, or what he named himself: between two that fit as well it goes first, and what was told of this very thing is never passed over without a word */
    own?: true; /** nothing put right since says a file may not be held against it */
    files?: true; /** it is what the talk itself recalls of the very thing: what follows from rules, or was followed through what happened, is held against it (heldAgainst) */
    recalls?: true; /** it followed what happened from one sentence to the next, or from one person to another */
    follows?: true; /** it is about more than what was asked (all that is told of a name, what a situation comes to), or only says that nothing is there: it gives way to a thought about the thing itself */
    wide?: true; /** it is about somebody the question does not name (which.ts): it gives way to one that is not */
    others?: true; /** only the person could have said it: that it was never told goes before what is only near */
    theirs?: true; /** saying it does something (would): two that differ are never both true, only one of them meant */
    does?: true; /** it is a list of papers and says nothing in words: it can't differ from what one of them says */
    lists?: true;
    say(): Promise<Reply | null>;
}
/** What follows from the rules that were taught: they keep how a thing was said (on a condition, of most, as somebody's belief), what outranks what, and where two disagree. */
export interface Rules extends Thought {
    as: 'told' | 'worked' | 'hedged' | 'open' | 'unknown'; /** the sentences it rests on */
    rests: readonly string[];
}
/** Whether the rules are to be heard over the memory: they are when the memory has nothing, and when both rest on the same sentence, which the
    memory then read without its condition, its "most" or whose word it is. The same, worked out from more of what was told, is said with
    the steps to it. What it was told of the thing itself, in a sentence the rules do not know, stands. */
export declare function overrules(rules: Rules, memory: Thought): boolean;
export declare const found: (t: Thought) => t is Thought & {
    answer: Extract<Answer, {
        is: 'answer';
    }>;
};
/** What a reply comes to, in words that can be held against another: its text, or the values of one that is shown as a table ("sum" alone is no value). */
export declare const comesTo: (r: Reply) => string;
/** The thoughts in an order of their own, so that the list they came in decides nothing: the surer one, then the one whose evidence speaks more of what was asked (`fits`), then the one with more for it, then the one more others came to as well (`agreed`), then the one that says more; what is left after that are the same words. */
export declare const inOrder: <T>(all: readonly T[], of: (x: T) => Thought, fits?: (t: Thought) => number) => T[];
/** Thoughts one after the other as they would be said: the best first, and what to say when that one can't be said after all. `one`: a word of the question (`word`). */
export declare function ranked(all: readonly Thought[], one: number, evidence?: (t: Thought) => number): Thought[];
/** What is close to the one chosen and says something else. A list of papers and a thing to do can't differ from what one of them says. `adds`: what an answer tells beside the words of the question; two that add the same, "Paris is the capital of France" and "The capital of France is Paris", say the same. */
export declare const besides: (t: Thought, all: readonly Thought[], one: number, adds?: (said: string) => string) => (Thought & {
    answer: Answered;
})[];
/** The thought to say: an answer before none, one about the thing itself before one about more, and of two answers that differ the surer one. Those that say the same are one, said as the surest of them says it. It goes by what each thought says of itself, never by who handed it in. */
export declare function weigh(thoughts: readonly Thought[]): Thought | undefined;
type Answered = Extract<Answer, {
    is: 'answer';
}>;
export declare function agree(one: Answered, file: Answered): boolean;
export declare function joined(text: string, one: Thought, file: Thought & {
    answer: Extract<Answer, {
        is: 'answer';
    }>;
}): Promise<Reply | null>;
export declare const alike: (a: Answered, b: Answered) => boolean;
/** Whether something is of another paper than the one whose number was asked, by the numbers of the papers it stands on (From.no, Cite.no) and by all it says: why, or nothing. */
export declare function another(text: string, papers: readonly (string | undefined)[], says: readonly string[], now?: Date): Promise<string>;
/** What speaks against an answer read from files, by the note handed in with it (Cite): it is of another paper than the one whose number was asked, or its own line gives another value.
 *  Proof only: that it does not look like what was asked is none (of ten answers turned down for that, 29 December, ten were right). */
export declare function amiss(text: string, r: Reply, now?: Date): Promise<string>;
/** Which of the reasons of THE ORDER put the chosen one first, by the names Journey shows (journey/record.ts Rule). */
export type Rule = 'settles' | 'own' | 'differs' | 'now' | 'files' | 'surest' | 'near' | 'taught' | 'tie' | 'nobody';
/** What was decided, said at the moment it is: the thought chosen (null when nobody knew), the reason in plain words, and why each of the others was not said. For "why this answer" and for the replay of an answer (Sources.judged). */
export interface Judged {
    pick: Thought | null;
    rule: Rule;
    why: string;
    passed: {
        of: Thought;
        why: string;
    }[];
}
/** Everybody has handed in; here, and only here, it is decided what is said: the first of THE ORDER above, whoever has it. What the person told of this very thing is said beside a file that says otherwise, and what is as good as the one chosen is named with the doubt. Whatever was found is said, and that it
 *  was never told counts only when nobody has anything. Nothing answers after this: null when nobody knows. */
export declare function choose(text: string, given: readonly (readonly [Where, Thought])[], src: Sources, /** it may be about the person: that it was never told may be said */ theirs?: boolean): Promise<Reply | null>;
/** What a reply stands on, as the judge holds it: the paper, its own number where it has one, and the line. */
export declare const fromCite: (source: string, trust: Trust, c: Cite, text: string) => From;
/** What a place found, as a thought: `sure` where the reply has no doubt of its own. */
export declare function thoughtOf(by: string, r: Reply | null, sure: number, trust?: Trust): Thought | null;
/** What was found, and how sure that is: from the message and from what was found, never from who found it. */
export interface Sure extends Marks {
    reply: Reply; /** (none is needed of what settles it) */
    sure?: number;
}
/** What a thought is, said by what was found; never by a lower number. */
export type Marks = Partial<Pick<Thought, 'settles' | 'own' | 'near' | 'doubted' | 'wide' | 'steps' | 'papers'>>;
/** How much of a message somebody has understood, 0 to 1: of its telling words, the share that is in what he read or found (`of`: the words of the message he took in, the line he found, what he worked with), in that word or in another of the same meaning (wordnet.ts), so that a question in other words is met as well as one in the words of the paper. A number is only ever itself. The one measure for all, so that any two can be held against each other.
 *  Who has a likelihood measured on the message itself (a model's, a match's) multiplies it by this. */
export declare function understood(text: string, ...of: readonly string[]): Promise<number>;
/** A thought whose own likelihood was measured on something else than this message (how often a reading like it was right), on the one scale of all: times how much of the message is in what it says and stands on. */
export declare function measured<T extends Thought | null>(text: string, t: T): Promise<T>;
/** One reader of a place: what it makes of the message, and how sure it is where the reply has no doubt of its own. What it writes down for the next message it does in `say`, when it is the one chosen. */
export interface Reader {
    by: string; /** a number of the reader's own: an old place (scripts/old-places.mjs); it is to come with what was found */
    sure?: number;
    trust?: Trust;
    near?: true;
    read(src: Sources): Promise<Reply | Sure | null> | Reply | Sure | null;
    say?(src: Sources): Promise<Reply | null>;
}
/** Every reader of a place is asked, none waits for another to be silent, and what each found is a thought for the judge. The notes of a reader are written down only when its thought is said. */
export declare function heard(readers: readonly Reader[], src: Sources, /** how a place makes a thought of a reply */ make?: (by: string, r: Reply | null, sure: number, trust?: Trust) => Thought | null): Promise<Thought[]>;
/** How something is done or kept, once it is chosen; null when it could not be done after all, and the next thought is heard. */
export type Act = () => Promise<Reply | null> | Reply | null;
/** One reader of what is to be done: it reads what is meant and does nothing. What it hands back is how it would be done. */
export interface Doer {
    by: string; /** as for a Reader */
    sure?: number;
    read(src: Sources): Promise<Act | Would | null> | Act | Would | null;
}
/** What would be done, how sure that is what is meant (as in Sure), and, where two readers may find the same to do, what it comes to. */
export interface Would extends Marks {
    act: Act;
    sure?: number;
    what?: string;
}
/** Every reader of what is to be done is asked, and what each would do is a thought for the judge: only the one he chooses is done, and only then its notes are written down. */
export declare function would(doers: readonly Doer[], src: Sources): Promise<Thought[]>;
export {};
