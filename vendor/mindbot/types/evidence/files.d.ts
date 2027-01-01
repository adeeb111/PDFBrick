import type { Reply, Sources } from '../chat-types';
/** What the lines of the files come to; null when they come to nothing. */
export declare function fromFiles(text: string, src: Sources): Promise<Reply | null>;
