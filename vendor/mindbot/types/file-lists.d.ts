import type { Doc } from './find';
import type { Reply } from './chat';
import { type Ask, type Facts } from './ontology';
/** The words that ask for every file, as they stand in the message. */
export declare const everyAsked: (text: string) => string | undefined;
/** "what files do I have?", "list my files", "how many documents are there?": every file, by name. */
export declare function everyFile(text: string, docs: Doc[], note: (s: string) => void): Reply | null;
/** 'order': "which invoice is due first?" (more than a kind, so not a list); 'when': "when is the Acme invoice due?",
 *  "what's the due date on my bills?". */
export declare function dueKind(text: string): 'order' | 'when' | null;
/** The bills a due question is about: all of them, or those of the name it says. */
export declare function dueFacts(text: string, kind: 'order' | 'when', docs: Doc[], now?: Date): Ask | null;
/** The bills by the due date each gives: the first (or last), or for one bill its own due line. */
export declare function byDue(text: string, kind: 'order' | 'when', rows: {
    d: Doc;
    f: Facts;
}[], note: (s: string) => void): Reply | null;
/** How many files of a kind there are, with no time asked: counted from each file's saved facts, never by reading every file whole (review of 902d5ca, H13). */
export declare function countOfKind(text: string, mine: Doc[], note: (s: string) => void): Reply | null;
