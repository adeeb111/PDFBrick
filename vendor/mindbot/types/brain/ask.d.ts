import type { Reply, Sources } from '../chat-types';
import type { Answer, Plan, Trust } from './form';
import type { Rules, Thought as Thought1 } from './judge';
interface Talk {
    last?: {
        whole: string;
        on: {
            name: string;
            kind?: string;
        }[];
    };
}
/** What the talk is about. */
export declare const before: () => Talk;
/** What "it" and "he" stand for from now on. The one note of what the talk is about: every reader's answer writes it, and every reader reads it. */
export declare const noteTalk: (whole: string, on: {
    name: string;
    kind?: string;
}[], src: Sources) => void;
/** What was asked is what the talk is about, whoever answered it, and also when nobody could. */
export declare function noteAsked(text: string, r: Reply, src: Sources): Promise<void>;
/** The readings of a question, the likeliest first; none when it is no question of fact. */
export declare function planned(text: string, src: Sources): Promise<Plan[]>;
/** What the one way through makes of a message: its plans and its answer, or null when it is no question of fact. */
export declare function brain(text: string, src: Sources): Promise<Thought | null>;
export declare const onceIn: (turn: readonly string[]) => Map<string, Promise<unknown>>;
export declare const turnEnds: (src: Sources) => number;
type Thought = {
    plans: Plan[];
    answer: Answer; /** whose word there was on it, in the answer or not */
    had: ReadonlySet<Trust>; /** what "it" and "he" stand for from now on: called when the answer is given */
    keep(): void;
};
/** What the person told, and nothing else, says to a question: a fact. What a word was taught to mean is no fact about anybody (recall.ts), and
    what only comes close is said when nobody knows better, a file above all (turn.ts). A name that fits several is asked about before one of
    them answers. */
/** What needs more than one of them, what was told, the files and the library ("how many people live in the city where my sister lives"): the plan of the question carried out over all together. Nothing when one of them has it all: its own place says that.
 *  And what is asked of somebody's son, where only his name was found: with the name in its place, the files are asked again. */
export declare function togetherThought(text: string, src: Sources): Promise<Thought1[]>;
/** What built-in knowledge, what was read and the library come to together, by the plan of the question; none when they find nothing. */
export declare function worldThought(text: string, src: Sources): Promise<Thought1 | null>;
/** What the plan carried out over the files comes to; none when it finds nothing. */
export declare function planThought(text: string, src: Sources): Promise<(Thought1 & {
    answer: Extract<Answer, {
        is: 'answer';
    }>;
}) | null>;
/** What the reader of the lines finds in the files, told nothing of what others said; null when it finds nothing. */
export declare function lineReply(text: string, src: Sources): Promise<Reply | null>;
/** What a question worked out step by step over what was told comes to, as thoughts for the judge; none when it is no question of fact. */
export declare function toldThoughts(text: string, src: Sources): Promise<Thought1[]>;
/** What the rules that were taught come to (lessons.ts), as a thought for the judge; none when nothing follows from them, or it is only said back as told. Worked out once in a turn. */
export declare function ruleThought(text: string, src: Sources): Promise<Rules | null>;
/** Where things and people are after all that happened, and what stands before what: followed from sentence to sentence (followed.ts). It knows how often readings like it were right. */
export declare function storyThought(text: string, src: Sources, /** somebody points at an answer: that nothing was found is no thought beside it */ beside?: boolean): Promise<Thought1 | null>;
/** Who is above, under or a parent of whom, worked out from what was told of people: the family and who works for whom (kin.ts). */
export declare function kinThought(text: string, src: Sources): Promise<Thought1 | null>;
/** What follows from facts told of people (reason.ts). It knows no more of a relation than that it goes on from one to the next. */
export declare function reasonedThought(text: string, src: Sources): Promise<Thought1 | null>;
/** All that is told of somebody or something named (entity-talk.ts): "who is Lena", "what do you know about Acme". */
export declare function nameThought(text: string, src: Sources): Promise<Thought1 | null>;
/** A note the person asked to keep that has the words of the question, or words that answer them (voice.ts, everyday.ts): only near. */
export declare function noteThought(text: string, src: Sources): Promise<Thought1 | null>;
/** The answer the person taught for this question ("when I ask that, say ..."). It never stands over a fact: that it was taught is on it (trust), and the judge says it beside one. */
export declare function answerThought(text: string, src: Sources): Promise<Thought1 | null>;
/** What follows from a situation: what the question says is going on, the conditions that then hold, the steps of how something goes, so many to each (situate/): read from the sentences told by what they mean. */
export declare function situationThought(text: string, src: Sources): Promise<Thought1 | null>;
/** "Who had the car before?": whoever sold it or gave it away. */
export declare function beforeThought(text: string, src: Sources): Promise<Thought1 | null>;
/** Amounts, times and counts told, worked out exactly (amounts/told.ts): never from what was changed since. `fresh`: it says a figure that no sentence told says, or a yes or no. */
export declare function amountThought(text: string, src: Sources): Promise<(Thought1 & {
    fresh: boolean;
}) | null>;
/** Where time ran out before it was looked in, as it is said to the person; empty when everything was looked at. */
export declare function unread(text: string, src: Sources): Promise<string[]>;
/** The reply the one way through would give by itself, or null when it has none that is sure. */
export declare function brainReply(text: string, src: Sources): Promise<Reply | null>;
export {};
