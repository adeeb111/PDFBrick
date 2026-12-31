import { type Meaning } from '../meaning';
import { nameOf } from './words';
import { type Article, type Library, type Text } from './open';
import type { Want } from '../evidence/ask';
export interface Ties {
    labels: string[];
    words: Record<string, number[]>;
}
export interface Way {
    value: string;
    text: string;
    steps: {
        said: string;
        title: string;
        label: string;
    }[]; /** how much of the question it explains, 0 to 1 */
    worth: number;
}
/** What the word tables say of a word: others that say the same, and its opposites, which stand near it in the meaning table (husband, wife)
    and are never taken for it. */
export interface Others {
    same: ReadonlySet<string>;
    not: ReadonlySet<string>; /** whether a label names who does it: who paints is a painter, and a painter is an artist */
    doer(label: string): boolean;
}
export declare function othersOf(raw: readonly string[]): Promise<Others[]>;
/** How well each kind of fact answers to each word of the question. */
export declare function fitter(words: readonly string[], raw: readonly string[], T: Ties | null, M: Meaning | null, O?: readonly Others[]): (label: string) => number[];
/** Whether a value is the kind of thing asked for: a date for when, no figure for who and where, a figure for how many. */
export declare function shaped(want: Want, value: string): boolean;
/** Whether a "who" would be answered with what is nobody, the museum of a painting: its label does not say the question's word itself, and it leads to no person. */
export declare const nobody: (l: Text, words: readonly string[], L: Library) => Promise<boolean>;
export interface Asked {
    words: string[];
    raw: string[];
    weigh: number[];
    want: Want;
    kind: string | null;
}
/** The ways through the facts from one article, the best first. */
export declare function ways(from: Article, a: Asked, open: ReadonlySet<number>, L: Library, fit: (label: string) => number[], ofKind: (a: Article, kind: string) => boolean, itsKind: (a: Article, kind: string) => Promise<{
    value: string;
    said: string;
} | null>): Promise<Way[]>;
export { nameOf };
