import type { Reply, Sources } from './chat';
/** The words of such a question: the label, which is held against what was kept, and the word that says before. */
export declare const beforeTook: (t: string) => string[];
export declare function beforeAnswer(t: string, src: Sources, note: (s: string) => void): Promise<Reply | null>;
