import type { Reply } from '../chat-types';
import { Library, type Article } from '../library/open';
import { type Given } from '../library/ask';
export type { Given } from '../library/ask';
/** A library in a folder on this device, for `host.library`. */
export declare const libraryFolder: (dir: string) => Promise<Given>;
/** The library as the functions here take it. */
export declare const openLibrary: (g: Given) => Library;
export interface Related {
    topic: string;
    ask: string;
}
export interface Card {
    text: string; /** what the rest of the answer says, when there is more */
    more?: string;
    article?: string; /** where it is from, said as its licence asks */
    source: string;
    sure: 'sure' | 'likely' | 'unsure'; /** 0 to 1, when it was worked out */
    chance?: number;
    related: Related[];
}
/** The topics nearest to an article: what its first lines and its facts lead to, best known first among those named together. */
export declare function related(a: Article, L: Library, most?: number): Promise<Related[]>;
/** A reply of the chat laid out as a card; null when it is not something looked up or known (an order, a question back, a file's answer). */
export declare function cardOf(question: string, r: Reply, L: Library | null, most?: number): Promise<Card | null>;
export interface Learned {
    topic: string;
    fact: string;
    source: string;
    why: string;
    related: Related[];
}
/** One thing learned on a day, the same all day: from what was looked up that day when `looked` names it, else a thing many other articles lead
 *  to. `known`: topics said on days before, never said again. Why it matters is what its own article says, or how much else rests on it. */
export declare function learnedToday(L: Library, o?: {
    day?: Date;
    looked?: readonly string[];
    known?: readonly string[];
}): Promise<Learned | null>;
