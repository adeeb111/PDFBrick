/** Loads it; false when it can't be read: every word is then unknown, and nothing is held against an answer. */
export declare const loadWordNet: () => Promise<boolean>;
export interface Word {
    id: number; /** its meanings as a noun, a verb, an adjective, an adverb, the most used first */
    as: [number[], number[], number[], number[]]; /** it is used as a noun at least as often as anything else */
    noun: boolean;
}
/** A word as it is written there: small letters, and one alone ("dentist", never "dentists"). */
export declare function word(w: string): Word | undefined;
/** The direct opposites of a word, as an adjective unless another part of speech is asked (0 noun, 1 verb, 2 adjective, 3 adverb). */
export declare function opposites(w: string, part?: number): string[];
export type Related = 'same' | 'opposite' | 'one sort' | undefined;
/** How two nouns stand to each other. "same" is one word for the other, or a kind of it: what is told of one may be asked by the other. */
export declare function related(a: Word, b: Word): Related;
/** Whether a noun, in one of its two commonest meanings, is a kind of what the other word mostly means: a family is a group. What is only somebody's name (Singer, who made sewing machines) counts where the word is nothing else. */
export declare function isKindOf(w: string, kind: string): boolean;
/** Whether what a verb does, in one of its two commonest meanings, is a way of doing the other: to buy is to get. */
export declare function isWayOf(verb: string, of: string): boolean;
/** Whether a word is used for something done more than as anything else: "redact", "flatten". */
export declare function mostlyDone(w: string): boolean;
/** Whether two verbs have a meaning in common: to charge and to bill. */
export declare function sameDoing(a: string, b: string): boolean;
/** Of some words of a question, those that a text says in another word. None when the card can't be read. */
export declare function inOtherWords(asked: readonly string[], found: string): Promise<string[]>;
/** What a text speaks of: its nouns, each once. A word used more often as something else ("leave", "have") is none. */
export declare function nouns(text: string): Map<string, Word>;
/** The card of a question: its words looked up once, to hold what is found against. */
export interface Card {
    another(said: string, /** the answer found in them: that is not what they speak of */ value?: string): [string, string] | undefined;
}
export declare function cardOf(question: string): Promise<Card | null>;
