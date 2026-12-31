import type { Reply, Sources } from '../chat-types';
/** The reply after every reader of the files handed in what he found, or the reply as it was when it is not theirs. */
export declare function fromFiles(text: string, r: Reply, src: Sources): Promise<Reply>;
