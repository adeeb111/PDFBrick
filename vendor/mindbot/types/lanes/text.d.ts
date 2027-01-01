import type { Reader, Sure } from '../brain/judge';
import type { Reply, Sources } from '../chat-types';
/** A request to check or fix the writing of the text that follows it: which, and the text. */
export declare function grammarAsk(text: string): {
    mode: 'check' | 'fix';
    text: string;
} | null;
type Proofed = {
    reply: Reply;
    why: string;
    of: readonly string[];
};
/** Which of two wordings is right: answered only when one is written right and the other is not. */
export declare function proofTurn(text: string): Promise<Proofed | null> | null;
/** Everybody who works on the person's own writing. Each is as sure as it has read what is wanted: the words that ask for it, and the text they are about. */
export declare function ofWriting(text: string): Reader[];
/** What a computer printed, read line by line. `keep`: it is kept for what is asked of it next; not while it is only read. */
export declare function pastedTurn(text: string, src: Sources, keep?: boolean): Promise<Sure | null>;
export {};
