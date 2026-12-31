import type { Reply } from '../chat-types';
import type { Answer, Evidence, Fact, Find, Thing } from './form';
import type { Choice, Pick } from './decide';
/** An answer with how it was worked out, step by step; an answer that was only looked up has no `worked`. */
export type Said = Extract<Answer, {
    is: 'answer';
}> & {
    worked?: string[];
};
export declare const bare: (is: string) => string;
export declare const cut: (s: string, n: number) => string;
/** Whose word it is, as a name for it. */
export declare const fromSaid: (e: Evidence) => string;
/** What was asked for in a step, in words: "your rent", "the population of Toronto". */
export declare function asked(f: Find, of: Thing | null): string;
/** The thing a value is of, as it is named in a comparison. */
/** A file's name as people say it. */
export declare const fileName: (s: string) => string;
export declare const nameOf: (f: Fact) => string;
/** A value as it was said, with its time when that is over. */
export declare const valueSaid: (f: Fact, day: string) => string;
/** One looked-up value: the value by itself, with whose it is when an earlier step found that; `full` says what it is of. */
export declare function one(p: Pick, find: Find, of: Thing | null, day: string, went: boolean): {
    text: string;
    value: string;
    full: string;
};
export declare const list: (ps: readonly Pick[], left: number, day: string) => {
    text: string;
    value: string;
};
/** What was meant too and does not say it, named after a result. */
export declare const silent: (names: readonly string[], what: string) => string;
/** Two values that both stand: each with who says it. */
export declare const differ: (ps: readonly Pick[], what: string, day: string) => string;
/** Which of the things of one name is meant, each told apart by what it has and where it is. */
export declare function which(ps: readonly Pick[], day: string): string;
/** Why there is no answer, with what came nearest. */
export declare function missing(c: Extract<Choice, {
    is: 'none';
}>, find: Find, of: Thing | null, late: readonly string[]): string;
/** What is known and comes close, as a sentence for the person: it may be so, it was so, or it is not so. Nothing for weak evidence. */
export declare function close(c: Extract<Choice, {
    is: 'none';
}>, find: Find, of: Thing | null): string | undefined;
/** A thing and its value; a value named by itself is said once. */
export declare const both: ([name, value]: readonly [string, string]) => string;
/** "Berlin (3,700,000) is bigger than Toronto (2,794,356)"; a word that is no plain comparison is not put into the sentence. */
export declare function against(ok: boolean, said: string, a: [name: string, value: string], b: [name: string, value: string], be?: string): string;
/** The most and the least: the one it is, its value, and what the others have. */
export declare const top: (first: readonly (readonly [string, string])[], rest: readonly (readonly [string, string])[]) => string;
/** A reply under the way its question was taken: "By area, yes: ...". */
export declare const by: (prop: string, text: string, /** the only way it can be answered: yes or no comes first */ alone?: boolean) => string;
/** Every piece an answer rests on, down to what was read. */
export declare function pieces(es: readonly Evidence[]): Evidence[];
/** The lines for "why this answer": how it was worked out, then each piece with where it is from. */
export declare function why(a: Answer): string[];
/** The sources of these names, as they are said to the person. */
export declare const placesOf: (names: readonly string[]) => string[];
/** A reply that found nothing, when time ran out first: what was not looked in to the end is said, so that it never reads as "nobody knows". */
export declare function cutShort(r: Reply, places: readonly string[]): Reply;
/** The answer as a reply of the chat, its files cited. */
export declare function reply(a: Answer, first?: boolean): Reply;
