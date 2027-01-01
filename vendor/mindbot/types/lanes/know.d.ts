import type { Reply, Sources } from '../chat-types';
export declare const DEV_CUE: RegExp;
export declare const DESIGN_CUE: RegExp;
export declare const SCREEN_CUE: RegExp;
export declare const CORE_CUE: RegExp;
/** What MindBot knows of a question, from its knowledge packs in order (win, transfer, dev, design, scenes, core, net);
 *  "I don't know …" only when no pack knew more. */
export declare function knowHow(asked: string, src: Sources): Promise<string | null>;
/** What is known of a question about computers: the reply, with the pack it came from (review 1, H3-28: never a bare line). `late`: a pack
 *  no word of the question calls for knew it. `keep` when it is the one said. */
export interface Known {
    reply: Reply & {
        kind: 'say';
    };
    at: string;
    late: boolean;
    keep(): void;
}
/** What a process, error code, command, folder or word is (os/ask.ts), and what the packs know. `cued`: only what a word of the question calls
 *  for is loaded and asked; without it every pack is, for a question nobody else knows. */
export declare function computerKnows(asked: string, src: Sources, cued: boolean): Promise<Known | null>;
/** The last word on a question nobody knew: what a pack says of a code or an error it does not know, or null. */
export declare const notKnown: (asked: string, src: Sources) => Reply | null;
/** Whether what is said is about computers: it says so, or a fair part of its words are things the packs explain. */
export declare function ofComputers(said: string): Promise<boolean>;
/** The packs asked in order; the first that knows answers. Exported for its tests. */
type Pack = [string, (a: string) => boolean | Promise<boolean>, () => Promise<string | null>];
export declare function firstAnswer(given: (Pack | [string, () => Promise<string | null>])[], asked: string, note: (w: string) => void, /** the packs without a cue are left alone */ only?: boolean): Promise<{
    text: string;
    pack?: string;
    late?: boolean;
} | null>;
/** Whether an answer speaks to every content word of the question (a word, or one starting the same 4 letters). */
export declare function covers(q: string, a: string): boolean;
export {};
