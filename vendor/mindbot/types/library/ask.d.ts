import type { Sources } from '../chat-types';
import type { Thought } from '../brain/judge';
import { Library, type About, type Reads } from './open';
export interface Given {
    about: About;
    read: Reads; /** each file's length: text, arts, blocks, pass, names, words, posts, back, ties */
    size: Record<string, number>;
}
/** Whether there is a library to ask. */
export declare const libraryGiven: () => boolean;
/** A library in a folder on this device, for Host.library: read a piece at a time, never loaded whole. */
export declare function folder(dir: string): Promise<Given>;
/** The library, opened once and kept as long as the app gives the same one (its hook is wrapped anew each turn: fence.ts). */
export declare function library(): Promise<Library | null>;
/** What the library says to a question, as a thought for the judge; `cut` gets it when it took too long. */
export declare function libraryThought(text: string, src: Sources, cut?: string[]): Promise<Thought | null>;
