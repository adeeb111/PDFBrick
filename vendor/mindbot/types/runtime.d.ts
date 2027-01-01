import type { Reply, Sources } from './chat';
/** One turn as a stage sees it: the message (already read to at most 4,000 characters) and the chat's sources. */
export interface Turn {
    text: string;
    src: Sources;
}
/** A stage: answers the turn, or null to let the next stage try. */
export interface Stage {
    id: string;
    answer(turn: Turn): Promise<Reply | null>;
}
