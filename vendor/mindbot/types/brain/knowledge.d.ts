import type { Reply, Sources } from '../chat-types';
import { type Thought } from './judge';
interface Opts {
    last?: boolean; /** the question before this one, with this one in it */
    again?: string | null;
    cut?: string[];
}
/** What the world's knowledge says to a question that is asked of nobody else, as the judge says it; or null. */
export declare function knowledge(text: string, src: Sources, opts?: Opts): Promise<Reply | null>;
/** What each of them knows, as thoughts for the judge (brain/one.ts): all that was found. They are asked one after the other, for they share the word tables of the sentence they take apart. */
export declare function known(text: string, src: Sources, opts?: Opts): Promise<Thought[]>;
export {};
