import type { Reply, Sources } from '../chat-types';
/** Whether a message is in a language this app does not answer. */
export declare const foreign: (text: string, src: Sources) => Promise<boolean>;
/** A message in a language this app does not answer, said so and nothing else done with it (Host.languages). */
export declare function notSpoken(text: string, src: Sources): Promise<Reply | null>;
/** Whether a language to speak is asked for: "speak Bangla". */
export declare function asksLanguage(t: string): Promise<boolean>;
/** "Speak Bangla": the language spoken from now on. Null when none is asked for. */
export declare const chosen: (t: string, src: Sources) => Promise<Reply | null>;
/** The language a message is written in is spoken from now on, or what to do so that it can be: said in front of the answer. */
export declare function writtenIn(t: string, src: Sources): Promise<{
    lead?: string;
    langDir?: string;
} | null>;
