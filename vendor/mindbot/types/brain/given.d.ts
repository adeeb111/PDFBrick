import type { Sources } from '../chat-types';
import { type Thought } from './judge';
/** What every reader makes of the text in the message, or of the one pasted before; null when there is none, or it is not asked about. A text pasted before is only leant on: it comes near, and what is said of the text in the message itself goes before it. Nothing is kept while it is read: what was pasted is kept, for this conversation only, when it is that which is spoken of. */
export declare function ofGiven(text: string, src: Sources): Promise<readonly Thought[] | null>;
