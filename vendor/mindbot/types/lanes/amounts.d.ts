import { type Reply, type Sources } from '../chat';
/** Whether a message tells something measured, counted or timed. The other readers (lanes/taught.ts) keep the sentence in their own way too. */
export declare function tellsAmount(text: string): Promise<boolean>;
/** Keeps it, and notes in `src` which of its sentences an amount was kept from. */
export declare function keepAmounts(text: string, src: Sources): Promise<void>;
/** Whether it gives the reason of something. */
export declare const tellsReason: (text: string) => boolean;
/** The reply to a message an amount was kept from, when nothing else took it or took only part: said as kept. */
export declare function keptSaid(x: Reply, kept: string[], text: string): Reply;
