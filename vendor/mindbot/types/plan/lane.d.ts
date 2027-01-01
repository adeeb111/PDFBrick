import type { Doc } from '../find';
import type { Reply, Sources } from '../chat';
/** The book's reply, when it answers. (`half`, a question read as a plan but not answered by one, is never set now
 *  that no plan is read here; kept in the shape search.ts reads.) */
export declare function planLane(text: string, docs: Doc[], now: Date | undefined, note: (s: string) => void, /** only whether it is the book's question */ ask?: true): Promise<{
    reply?: Reply;
    half?: boolean;
    closed?: boolean;
    read?: boolean;
}>;
/** Every file of the index with its text, for a sum: 'same' when these are they already, a number when they are too much. */
export declare function everyWhole(src: Pick<Sources, 'every' | 'index'>, docs: Doc[], text?: string): Promise<Doc[] | 'same' | number>;
