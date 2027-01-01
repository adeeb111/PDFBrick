import type { Reply, Sources } from '../chat-types';
import type { Gate, Where } from './one';
import type { Thought } from './judge';
import type { Trust } from './form';
type State = 'sure' | 'guess' | 'differs' | 'unknown' | 'asks' | 'done';
export interface Handed {
    by: string;
    answer: string | null;
    sure?: number; /** what it says of itself: every mark a Thought carries */
    marks?: string[];
    because?: {
        trust: Trust;
        title: string;
        said: string;
        at?: string;
    }[];
    hops?: number;
}
/** What an app gives to have one answer written down: a new one for each message. */
export interface Recorder {
    read(s: {
        text: string;
        fixes?: {
            from: string;
            to: string;
        }[];
        kind: Gate['kind'];
        wants?: Gate['wants'];
        whose: Gate['whose'];
    }): void;
    asked(s: {
        round: 1;
        to: Where[];
        skipped: {
            place: Where;
        }[];
        sure: boolean;
        why: string;
    }): void;
    /** opens the clock of one place; what it gives back is called with what the place handed in, and says the id each got */
    place(p: Where): (found: Handed[], failed?: string) => {
        id: string;
    }[];
    judged(s: {
        pick: string | null;
        rule?: 'differs' | 'nobody' | 'tie';
    }): void;
    refused(s: {
        id: string;
        why: string;
    }): void;
    said(s: {
        text: string;
        state: State;
    }): void;
    /** a recorder for one of several questions */ part(text: string): Recorder;
}
/** How the message was read, and who is asked. */
export declare function readAs(r: Recorder, g: Gate, src: Sources, all: readonly Where[]): void;
/** One round of asking. Which thought was said is seen from outside: the judge has them say what they found in his order, and stops at the first that holds. */
export declare function noting(r: Recorder): {
    place(w: Where): (ts: readonly Thought[], failed?: string) => readonly Thought[];
    judged(said: Reply | null): void;
};
/** The reply, as it was said. */
export declare function saidAs(r: Recorder, reply: Reply): Promise<void>;
export {};
