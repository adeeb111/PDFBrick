import type { Scope, Interval } from './contracts';
import * as E from './developmental/entities.js';
/** At most this many of each are kept (the oldest facts go first). */
export declare const LIMITS: {
    entities: number;
    facts: number;
    merges: number;
    distinct: number;
};
/** Erases every named person and thing and every fact about them (purgeTold in forget-told.ts). */
export declare function purgeEntities(): void;
/** Whether any fact about a named person or thing is kept (the index only: nothing loaded). */
export declare const hasEntityFacts: () => boolean;
export declare function load(): E.Book;
/** What entityTurn would say of a message, with nothing kept or asked yet. */
export declare function entityRead(text: string, read?: string): Turned | null;
export declare function save(b: E.Book): void;
interface Told {
    name: string;
    attrs?: Record<string, string>;
    /** "Rogers is my ISP": the relation, as said */
    yours?: string;
    /** said as a correction ("actually", "no wait"): it replaces what was said before, rather than following it */
    fix?: boolean;
    fact?: {
        rel: string;
        o: string;
        past?: boolean;
        scope?: Scope;
        interval?: Interval;
        when?: string;
    };
}
/** A statement about a named thing or person, or null. */
export declare function toldOf(text: string): Told | null;
/** `again`: the question asked before, now with the name that was meant. */
interface Turned {
    text: string;
    note: string; /** it is asked which one is meant: nothing is kept before that is said */
    asks?: true;
}
/** What was meant: the question to ask again with it, or what is said, and written down, of it. */
type Meant = {
    again: string;
} | {
    again?: undefined;
    say(): Turned;
};
/** The answer to "which one do you mean?", or null when nothing was asked or the message is no answer to it. Read before anything takes the
 *  message for something told: "not the first, the second" is nobody's news. */
export declare function whichAnswered(text: string): Meant | null;
/** One turn about named things, or null when the message is not one (the rest of Ask answers it). */
export declare function entityTurn(text: string, /** the guess it rests on, when it was read with one */ read?: string): Turned | null;
/** Every "they are the same" and "they are different" told, with how to take it back: part of what a sentence made (forget-told.ts). */
export declare function ties(): {
    a: string;
    b: string;
    same: boolean;
    undo: () => boolean;
}[];
/** What was told of the one a name means, through the names taken for the same: each fact by its id, said in the tense today gives it. Null for a
 *  name nobody told of. `either`: the name fits several, and nothing says which. `other`: whether a name is known as somebody else's. */
export declare function toldOfName(mention: string, now: Date): {
    lines: Map<string, string>;
    either: boolean;
    other(name: string): boolean;
} | null;
/** Asks which of the known ones a name means, and waits for it: the question is asked again with that name. */
export declare function askWhich(q: string, mention: string): string;
export declare function aboutName(text: string, now: Date): {
    text: string;
    note: string;
} | null;
/** The facts kept about named people and things ("Mia lives in Ottawa", "Sam worked at Acme from 2019 to 2022"),
 *  with the name each is about, for an app's Memory screen (my-mind.ts). */
export declare function entityFacts(): {
    id: string;
    name: string;
    rel: string;
    o: string;
    at: number;
    when?: string;
    negated?: boolean;
}[];
/** The facts about named people and things, for recall.ts: each with its words in the tense today gives it, and
 *  whether it held in a given year (true when it has no dates: said as holding now). */
export declare function recallAllFacts(now: Date): {
    name: string;
    rel: string;
    o: string;
    negated: boolean;
    past: boolean;
    dated: boolean;
    text: string;
    inYear(y: number): boolean;
    nowHolds: boolean;
}[];
/** Whether a text names anyone or anything told of by name. */
export declare const namesTold: (text: string) => boolean;
/** Forgets named people and things whole: every entity `hit` takes, with what identifies it, how it is
 *  yours, every fact about it and every merge or "kept apart" that names it. How many entities went. */
export declare function forgetEntities(hit: (name: string) => boolean): number;
/** Takes one such fact away, or puts another value in its place; false when it is not kept. */
/** The words a fact about a named thing was told in (its source), for what else was kept from them (lessons.ts rels). */
export declare function entityFactSaid(id: string): string | undefined;
export declare function changeEntityFact(id: string, o: string | null): boolean;
export {};
