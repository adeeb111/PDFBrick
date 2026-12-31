import type { Reply, Sources } from '../chat-types';
/** What the world's knowledge says to a question, or null. `last`: everything else had its turn, so what only comes near may be said, and the long reads are worth their time. */
export declare function knowledge(text: string, src: Sources, opts?: {
    last?: boolean; /** the question before this one, with this one in it */
    again?: string | null;
    cut?: string[];
}): Promise<Reply | null>;
