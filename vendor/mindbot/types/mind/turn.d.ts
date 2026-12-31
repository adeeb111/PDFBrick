import { forgetEvents, keptAny } from './store';
import type { Reply, Sources } from '../chat-types';
import type { Thought } from '../brain/judge';
export { keptAny, forgetEvents };
export declare const removedNow: () => number | null;
export declare const neverTold: () => boolean;
/** What was found is about something else (brain/judge.ts): the question was met with "you haven't told me". */
export declare const metNothing: () => void;
export declare const thoughtOf: (text: string) => Thought | undefined;
/** Another reader's thought was chosen over this one: what its answer rests on is what a correction means next. */
export declare function otherSaid(ids: readonly number[]): void;
/** A question a slip kept from being read as one ("waht number of…"), as it was meant; undefined for any other message, which stays as typed. */
export declare function askedSlip(text: string): Promise<string | undefined>;
/** Whether it did: no older reader then takes the nearest thing told for one. */
export declare const readNone: (text: string) => boolean;
export declare function mindFirst(given: string, src: Sources, typed?: string): Promise<Reply | null>;
/** "Forget where my bike is", "the colour of my jacket": what would answer it goes. How many went. */
export declare function forgetAsked(what: string): Promise<number>;
/** The end of the turn: a question about something told whose answer was never told is said to be so, whatever nearby sentence
    another reader would say back; a statement that was taken in is never met with "I don't know". */
export declare function mindLast(text: string, r: Reply, src: Sources): Promise<Reply>;
/** The question of this turn as the reading model asks it of the lines of common knowledge; undefined when it is about the person or what was told. */
export declare const askedOfWorld: (text: string) => (() => Promise<{
    text: string;
    from: string;
} | null>) | undefined;
/** A question that had been taken for something told is not kept, now that it was answered. */
export declare function wasAsked(): void;
