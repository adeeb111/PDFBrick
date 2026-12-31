import type { Doc } from '../find';
import type { ReadModel, Reading } from '../mind/read-model';
import { type Line } from './lines';
import type { Ask } from './ask';
import type { Words } from './rank';
import type { Pages } from '../stages/scholar.js';
/** One thing a file says: its words, the lines they are from, and the names in it. */
export interface Said {
    text: string;
    lines: Line[];
    names: string[];
}
/** The facts of one file, in order. */
export declare function factsIn(d: Doc): Said[];
export interface Linked {
    facts: Said[]; /** facts that share a name with each */
    to: Set<number>[];
}
/** Every file's facts, and the links between them. */
export declare function link(docs: readonly Doc[]): Linked;
export interface Chain {
    of: number[];
    r: Reading; /** how much of the question its facts say, 0 to 1 */
    cover: number;
    clear: number;
    says: string;
    value: string;
    good: number; /** names what was asked about, and clearly enough to stand against another */
    holds: boolean;
}
export interface Found {
    best?: Chain;
    all: Chain[]; /** words of the question no file says, in any word near them */
    nowhere: string[];
}
/** The question read over the facts nearest to it, each time going on to the facts of the name the model points at. */
export declare function follow(a: Ask, L: Linked, m: ReadModel, W: Words): Found;
type Known = ((t: string) => Int8Array) & {
    ready?: (t: string) => boolean;
};
/** The facts that belong together for a question, the likeliest first: those near the question, and those near the question with one of them
    said before it, so that "who runs the firm" and the firm's name bring the one who runs it. `from`: the fact each was reached through.
    The thread is given back between two facts: the numbers of one take up to a tenth of a second, those of all up to MAY_TAKE. */
export declare function gather(a: Ask, L: Linked, m: ReadModel, W: Words, known?: Known): Promise<{
    order: number[];
    from: Map<number, number>;
}>;
/** The question read over the facts gathered for it, all that fit at once. */
export declare function together(a: Ask, L: Linked, m: ReadModel, W: Words, known?: Known, tell?: (pointed: string) => void): Promise<Chain | null>;
/** More files about a name, from a folder too big to hold: asked for by the names in what is held. */
export type More = (name: string) => Promise<Doc[]>;
export interface Answered {
    text: string;
    value: string;
    lines: Line[];
    steps: string[];
}
/** After a study pass: the numbers of what the studied files say, ready for a question. Gives way at once, and goes on in the next pass. */
export declare function tie(pages: Pages, refused: (path: string) => boolean, idle: () => boolean): Promise<void>;
/** Whether lines found for a question say nothing that answers it, as the reading model reads them: a line with the question's words in it
    may be about another person or another thing. (The lines alone: beside a
    heading it would read the heading.) Without the model nobody can say, and the lines stand. */
export declare function sayNothing(a: Ask, lines: readonly Line[]): Promise<boolean>;
/** The answer two or more facts give together, with the lines it goes through; null when none does, or it is not clear. */
export declare function linked(a: Ask, docs: readonly Doc[], W: Words, more?: More, note?: (s: string) => void, pointed?: (v: string) => void): Promise<Answered | null>;
export {};
