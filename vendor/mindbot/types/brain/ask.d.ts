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
/** What everything together comes to: files, the app's data, what is built in and the library too. */
export declare function allThought(text: string, src: Sources): Promise<Thought1 | null>;
/** What the files alone come to; none when it is no question of fact. */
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
/** What the files alone come to; none when it is no question of fact. */
export declare function fileThought(text: string, src: Sources): Promise<Thought1 | null>;
/** What a question worked out step by step over what was told comes to, as a thought for the judge; none when it is no question of fact. */
export declare function toldThought(text: string, src: Sources): Promise<Thought1 | null>;
/** What the rules that were taught come to (lessons.ts), as a thought for the judge; none when nothing follows from them, or it is only said back as told. */
export declare function ruleThought(text: string, src: Sources): Promise<Rules | null>;
/** Where things and people are after all that happened, and what stands before what: followed from sentence to sentence (followed.ts). It knows how often readings like it were right. */
export declare function storyThought(text: string, src: Sources, /** somebody points at an answer: that nothing was found is no thought beside it */ beside?: boolean): Promise<Thought1 | null>;
/** Who is above, under or a parent of whom, worked out from what was told of people (reason.ts). */
export declare function peopleThought(text: string, src: Sources): Promise<Thought1 | null>;
export declare function toldReply(text: string, src: Sources): Promise<Reply | null>;
/** Where time ran out before it was looked in, as it is said to the person; empty when everything was looked at. */
export declare function unread(text: string, src: Sources): Promise<string[]>;
/** The reply the one way through would give, or null when it has none that is sure; what rests on a file only as `files` lets it: always, never, or when the value is one of those another reader pointed at. `only`: an answer, and only when nobody else than these had any word on it. */
export declare function brainReply(text: string, src: Sources, files?: boolean | readonly string[], only?: readonly Trust[]): Promise<Reply | null>;
export {};
