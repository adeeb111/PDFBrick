import type { Reply, Sources } from '../chat';
/** The reply, or `again`: the message to read instead, as anything else is. */
export declare function askedTurn(text: string, given: Sources): Promise<Reply | {
    again: string;
} | null>;
