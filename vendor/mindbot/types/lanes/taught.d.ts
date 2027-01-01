import type { Sources } from '../chat';
import type { Said } from '../followed';
/** What the readers of what is told in order, measured or taught make of a message. Nothing is kept yet. */
export interface Taught {
    /** keeps what it measures, counts or times (lanes/amounts.ts), beside whoever says something to it */
    amounts(): Promise<void>;
    /** keeps its line of a story, and who was named in it, for the messages after it */
    line(): Promise<void>;
    /** the whole of it is part of a story */
    story?: Said;
    /** read in a way of saying learned from reading: keeps it and says as what; null when it can't be kept after all */
    worded?(): Promise<{
        text: string;
        why: string;
    } | null>;
    /** what a lesson read from it would be: the reason of something, or about something that was taught before */
    lesson?: 'reason' | 'known';
}
export declare function taughtIn(text: string, src: Sources): Promise<Taught>;
