import type { Doc } from '../find';
import type { Reply } from '../chat';
/** The plan's reply; or `half` when the question was read as a plan but not answered by one (a word it couldn't
 *  place, or no file with what it needs): then no reader of fixed plans may answer it without that word. */
export declare function planLane(text: string, docs: Doc[], now: Date | undefined, note: (s: string) => void): Promise<{
    reply?: Reply;
    half?: boolean;
}>;
