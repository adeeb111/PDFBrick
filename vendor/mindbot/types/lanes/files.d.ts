import { Reply, Sources } from '../chat';
import { type Reader, type Thought } from '../brain/judge';
export declare const DOING: Set<string>;
export declare const SUMMING: Set<string>;
/** Who speaks of the app itself, each asked by itself: how something is done in it, what its own documents say, its tools by name. */
export declare function appReaders(text: string, /* (each is asked with the turn of its own) */ _src: Sources): Reader[];
/** Who speaks of the file open in front of the person, each asked by itself: found in it, gone to a part of it or summed up; and which one is meant when none is open. */
export declare function openReaders(text: string, src: Sources): Reader[];
/** What was found of the open file, as a thought; that it has no such part is one too. */
export declare const openThought: (by: string, r: Reply | null, sure: number) => Thought | null;
/** Whether the app has steps for what a message asks to be done. */
export declare function acts(text: string, src: Sources): Promise<boolean>;
/** What an order comes to in steps of the app, offered and never run. `turn`: whoever answers the question said in the same breath. */
export declare function stepsFor(text: string, src: Sources, turn: (text: string, src: Sources) => Promise<Reply>): Promise<Reply | null>;
/** A word they taught, said back; and what their files say of it beside it when that differs. */
export declare function wordTaught(text: string, src: Sources): Promise<Reply | null>;
/** Says Linux or the terminal, and not of a file or a thing of the person's own ("our Linux invoice"). */
