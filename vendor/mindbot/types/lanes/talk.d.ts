import type { Reply } from '../chat';
/** The reply to a greeting and nothing else: back after a while, once, how something you told Ask went (thread.ts);
 *  else the app's own hello, when it gives one and you gave Ask none of your own for it; else a hello back. */
export declare function greetBack(t: string, gap: number, T: typeof import('../talk'), V: typeof import('../voice'), Th: typeof import('../thread-core'), note: (x: string) => void): Reply;
/** A hello or a thanks in front of a question: the line back to it, and the question. Null when there is none, or nothing is asked after it. */
export declare function inFront(text: string): Promise<{
    line: string;
    rest: string;
} | null>;
