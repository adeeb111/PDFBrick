import type { Reply, Sources } from '../chat-types';
export interface Worded {
    text: string; /** said in front of the answer */
    lead?: string; /** what is asked back, where it cannot be told which is meant */
    ask?: Reply;
}
/** The message as it stands alone. */
export declare function worded(text: string, src: Sources): Promise<Worded>;
