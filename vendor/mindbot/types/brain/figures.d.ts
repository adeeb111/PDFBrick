import type { Reply, Sources } from '../chat-types';
/** "Explain ...", "how does ... work": an answer of the files said one step at a time, from the same source (steps.ts). It adds nothing to it. */
export declare function inSteps(text: string, r: Reply, src: Sources): Promise<Reply>;
