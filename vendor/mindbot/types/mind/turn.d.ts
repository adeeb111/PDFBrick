import { type Draft } from '../space';
import { forgetEvents, keptAny } from './store';
import type { Reply, Sources } from '../chat-types';
import type { Thought } from '../brain/judge';
export { keptAny, forgetEvents };
export declare const removedNow: () => number | null;
export declare const neverTold: () => boolean;
/** What was found is about something else (brain/judge.ts): the question was met with "you haven't told me". */
export declare const metNothing: () => void;
export declare const thoughtOf: (text: string) => Thought | undefined;
declare const write: (d: Draft) => void;
/** Hears a message and asks who reads with what it says, and writes nothing. Everybody asked after in the same round sees it as heard; it is kept in `say` of the thought chosen, and else let go. `search`: words to look for, which tell nothing: whoever reads does not hear them back */
export declare function hears<T>(text: string, src: Sources, as: 'told' | 'asked' | 'search', read: (first: Reply | null) => Promise<T>): Promise<{
    is: T;
    draft: Draft;
}>;
/** A thought of the memory is chosen: it is said from what was heard with it, and that is kept when there was something to say. */
export declare function chosen(d: Draft, say: () => Promise<Reply | null>): Promise<Reply | null>;
/** Something told is taken in, whichever reader says so: once. */
export declare const heardTold: typeof write;
/** Another's answer was chosen, or nobody had one. What was told beside the question is kept only where the answer rests on what was told (Adeeb, 31 December 2026). What was asked is what a short question next leans on, whoever answered it, and nothing told is what its answer rests on. */
export declare function others(text: string, rests?: boolean): void;
/** Another reader's thought was chosen over this one: what its answer rests on is what a correction means next. */
export declare function otherSaid(ids: readonly number[]): void;
/** Whether it did: no older reader then takes the nearest thing told for one. */
export declare const readNone: (text: string) => boolean;
export declare function mindFirst(given: string, src: Sources, typed?: string): Promise<Reply | null>;
/** "Forget where my bike is", "the colour of my jacket": what would answer it goes. How many went. */
export declare function forgetAsked(what: string): Promise<number>;
/** The end of the turn: a question about something told whose answer was never told is said to be so, whatever nearby sentence
    another reader would say back; a statement that was taken in is never met with "I don't know". */
export declare const GOT = "Got it.", HEARD = "Okay, for this talk.", UNFIT = "I don't know what that corrects, so I changed nothing. Say the whole of it, like \"Imke works at the port\".";
/** What the memory of the talk took in of the message being heard: what it changed as it reads now, or the parts that tell something. */
export declare const tookIn: (says: readonly string[]) => readonly string[];
/** What a message puts right of what was told, and the thing and the value it was understood by; nothing is changed before it is said. Null where it puts nothing right. */
export declare function puttingRight(text: string, src: Sources, own: Sources): Promise<{
    of: string[];
    say(): Promise<Reply>;
} | null>;
/** An order to forget that reached the memory beside others: done when it is the one chosen. */
export declare const forgetting: (text: string, src: Sources) => (() => Promise<Reply | null>) | null;
/** What the older readers hear of a message: of a correction that names nothing, the sentence it puts right. */
export declare const putRight: (text: string) => string;
/** The sentence this one stands in the place of, when this turn put one right: a store that has it writes over it, and keeps no second. */
export declare const stoodFor: (text: string) => string | undefined;
export declare function mindLast(text: string, r: Reply, src: Sources): Promise<Reply>;
/** The question of this turn as the reading model asks it of the lines of common knowledge; undefined when it is about the person or what was told. */
export declare const askedOfWorld: (text: string) => (() => Promise<{
    text: string;
    from: string;
} | null>) | undefined;
/** A question that had been taken for something told is not kept, now that it was answered. */
export declare function wasAsked(): void;
