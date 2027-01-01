import type { Reply, Sources } from '../chat-types';
import { type Thought } from './judge';
/** How to be talked to, a name, a date, a note, or what is asked of these: read by voice.ts, carried out by lanes/told.ts. */
export declare function instructed(text: string, src: Sources): Promise<Reply | null>;
/** What every reader makes of a thing told, with nothing of it kept in a lasting store yet. Whichever thought is said, every store that understood the message keeps its part, once (Adeeb, 31 December 2026); the sentence is kept as it is only where none did.
 *  What stops it, a secret, a word that does not fit what was told before, which of two is meant, is said, and then nothing is kept. */
export declare function told(text: string, src: Sources): Promise<Thought[]>;
/** What was told in the same breath as an order (brain/orders.ts): the judge says one of the same thoughts. What is said in front of a reply is said by the turn itself. */
export declare function kept(text: string, src: Sources): Promise<Reply>;
