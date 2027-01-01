import type { Worth } from '../clean';
export interface Chunk extends Worth {
    shape: string;
    values: string[];
    as: string;
}
export declare const keepAll: (l: Chunk[]) => void;
/** A question's shape and the values in it, in order. */
export declare function shapeOf(text: string): {
    shape: string;
    values: string[];
};
export declare const read: () => Chunk[];
/** The plan reader could not answer this question: kept for the next two messages, in case it is asked again. */
export declare function stuck(text: string): void;
/** A plan answered this question: when it is a rewording of one it got stuck on, it waits for whether it was right. */
export declare function answered(text: string): void;
/** Every message, heard where its turn starts: after a rewording's answer, "that's right" keeps the rewording. */
export declare function heard(text: string): void;
/** A question of a shape you confirmed a rewording for, read as that rewording with its own values: the question to
 *  give the plan reader, and the one it was confirmed for. Null when none fits. */
export declare function reworded(text: string): {
    as: string;
    was: string;
} | null;
type R = import('../chat').Reply;
/** The way of asking this message is read as, when the person confirmed one like it before. */
export declare const confirmed: (text: string) => ReturnType<typeof reworded>;
/** A question read that way was answered: what is said of it, that it is a guess, and the person's no undoes it. */
export declare function asConfirmed(text: string, as: string): string;
/** What came of a question: a way of asking that found nothing is learned from what the person asks instead. */
export declare function after(text: string, r: R): void;
/** Every kept rewording forgotten. */
export declare function forgetChunks(): void;
export {};
