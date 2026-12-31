import { type ReadModel, type Reading } from '../mind/read-model';
import type { Ties } from './facts';
/** Reads `n` bytes of one of the library's files, from `at`. */
export type Reads = (file: string, at: number, n: number) => Promise<Uint8Array>;
export interface About {
    v: number;
    name: string;
    licence: string;
    date: string;
    articles: number;
    passages: number;
    mean: number; /** the kinds of fact of `back` */
    labels?: string[];
}
export interface Link {
    to: number;
    words: string;
}
/** A line as people read it, and the links in it. */
export interface Text {
    text: string;
    links: Link[]; /** a fact box's label */
    label?: string; /** the heading it stands under */
    under?: string;
}
export interface Article {
    id: number;
    title: string;
    lines: Text[];
}
export interface Passage {
    id: number;
    from: number;
    to: number;
    score: number;
}
export declare class Library {
    readonly about: About;
    private readonly read;
    private readonly size;
    private readonly pages;
    private readonly blocks;
    private readonly held;
    constructor(about: About, read: Reads, size: Record<string, number>);
    private tied;
    private readonly readings;
    /** What the reading model makes of these sentences for a question. They never change, so whoever asks the same again in a turn gets the same reading. */
    reading(m: ReadModel, q: string, texts: string[]): Promise<Reading | null>;
    /** Which words speak of which kind of fact, as learned from this library. */
    ties(): Promise<Ties | null>;
    private keep;
    /** What was read is let go; the next question reads it again. */
    letGo(): void;
    private at;
    private row;
    /** The articles a name leads to, the one it is most often used for first, each with how often. */
    named(name: string): Promise<{
        id: number;
        w: number;
    }[]>;
    /** How many other articles link to one: how much there is to say of it. */
    into(id: number): Promise<number>;
    /** The articles that name this one in a fact, with the kind of fact, the best known first of each kind. */
    back(id: number): Promise<{
        from: number;
        label: string;
    }[]>;
    article(id: number): Promise<Article>;
    private open;
    private readonly found;
    private word;
    /** How rare a word is, 0 (everywhere) to 1 (in one passage alone); 1.1 for a word nobody has. */
    rare(w: string): Promise<number>;
    /** The passages that say most of these words, the rarer the more. */
    passages(words: readonly string[], most: number): Promise<Passage[]>;
}
/** Whether an article is of a person: it says when they were born. */
export declare const isPerson: (a: Article) => boolean;
