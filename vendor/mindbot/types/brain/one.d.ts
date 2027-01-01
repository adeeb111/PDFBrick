import type { Reply, Sources } from '../chat-types';
import type { Plan } from './form';
import type { Thought } from './judge';
/** What a message is. `ask` covers a request to tell something. */
export type Kind = 'order' | 'tell' | 'talk' | 'ask' | 'given';
/** What a question wants: a value or a passage; something worked out of several (a sum, a count, one held against another); how or why something is; a file itself. */
export type Wants = 'value' | 'worked' | 'how' | 'file';
export type Where = 'exact' | 'memory' | 'files' | 'book' | 'finder' | 'app' | 'knowledge' | 'together' | 'itself' | 'given' | 'order' | 'tell' | 'talk' | 'asked' | 'again' | 'several' | 'nobody' | 'shelter';
/** Everybody who may know something: asked together when the gate is not sure. */
export declare const ALL: readonly Where[];
export interface Gate {
    text: string;
    kind: Kind; /** words to look for: nothing is told by them */
    search?: true;
    /** of a question; undefined where the sentence does not show it */
    wants?: Wants;
    /** the person's own, or not; 'unsure' is asked of everybody */
    whose: 'mine' | 'not' | 'unsure';
    /** who is asked */
    to: readonly Where[];
    sure: boolean;
    /** the readings of the question, the likeliest first; none when it could not be taken apart */
    plans: readonly Plan[];
    /** trouble is told or asked about: something does not work as it should */
    trouble?: true;
    /** the message as it was read before the gate, where that settles who is asked */
    read?: Read;
    /** what the gate went by, for "why this answer" and for the tests */
    why: string;
}
/** A message read once, before the gate: made whole, and whether it is an answer to what MindBot asked, the same question again, or several of them. */
interface Read {
    text: string; /** the one place it is for, and what that has to say */
    to?: Where;
    reply?: Reply; /** what each question that waited would do with it */
    answers?: readonly Thought[];
    why?: string; /** each of several questions is a turn of its own */
    turns?: Turns;
}
interface Turns {
    given: Sources;
    turn(text: string, given: Sources): Promise<Reply>;
}
/** One place answers come from. */
/** (a place whose readers each found something hands in all of it: which is said is for the judge) */
export interface Place {
    name: Where;
    hand(gate: Gate, src: Sources): Promise<Thought | readonly Thought[] | null>;
}
/** What a message is and who is asked. It answers nothing and keeps nothing. */
export declare function gate(text: string, src: Sources, read?: Read): Promise<Gate>;
/** What there is to say of a text handed over with the message, or null when there is none. */
export declare const given: (text: string, src: Sources) => Promise<readonly Thought[] | null>;
export declare const inner: (text: string, src: Sources) => Promise<Reply>;
/** What nothing is done with but to say so: a big decision about somebody's life, or a language this app does not answer. Nothing of it is kept, and nothing is learned from it. */
export declare const aside: (text: string, src: Sources) => Promise<boolean>;
/** A message read once, taken to the gate, and answered by the places the gate names: the one reply to it. */
export declare function answered(typed: string, src: Sources, turns: Turns): Promise<{
    gate: Gate;
    text: string;
    reply: Reply;
}>;
export {};
