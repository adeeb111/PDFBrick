import type { Reply, Sources } from '../chat-types';
import { type Marks, type Reader } from './judge';
/** What is done and said once a reading is the one chosen. Null when it could not be done after all: the next one is heard. */
export type Does = (src: Sources) => Promise<Reply | null> | Reply | null;
/** What a reader read, before anything is done with it: what it would do, the words of the message it took in, how likely that is where it was measured on them, and what the thought is. */
export interface Took extends Marks {
    does: Does;
    of: readonly string[];
    likely?: number;
}
/** A reader that finds out what a message is and hands back what it would do: nothing is kept, counted or settled before it is said. It is as sure as the part of the message it took in. */
export declare function doing(text: string, by: string, read: (own: Sources) => Promise<Took | null> | Took | null): Reader;
/** Every reader of small talk, none when it is off. A line the person gave himself is his own; what leans on something said before rests on that too (`steps`). */
export declare function smallTalk(t: string, src: Sources): Promise<Reader[]>;
