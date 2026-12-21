import type { Reply } from '../chat-types';
/** At most this long for an Ask turn (milliseconds): past it, nothing more is waited for and the turn goes on. */
export declare const SHELL_TURN_MS = 6000;
export declare function byShell(text: string, o?: {
    why?: string[];
    signal?: AbortSignal;
    files?: string[];
}): Promise<Reply | null>;
