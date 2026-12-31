import type { Reply, Sources } from '../chat-types';
export declare const lost: (r: Reply) => boolean;
/** The reply after what everything knows together was asked, or the reply as it was; and what was asked is noted, for the "it" and "he" of the next question. */
export declare function afterBrain(text: string, r: Reply, src: Sources): Promise<Reply>;
