import type { Doc } from './find';
export interface Warm {
    fit: () => Promise<{
        light: boolean;
        later?: true;
    }>;
    docs?: () => Promise<Doc[]>;
    /** the reading model too */
    reader?: boolean;
    /** indexing's share of one core */
    share: number;
    /** runs work on the MindBot's turn line */
    mine: (work: () => Promise<void>) => Promise<void>;
    /** one message answered in a memory thrown away after it, or nothing when a person's turn is there: false then */
    practice: (text: string) => Promise<boolean>;
    /** a question is waiting behind this read-ahead */
    waiting: () => boolean;
}
export declare function warmUp(w: Warm): Promise<void>;
