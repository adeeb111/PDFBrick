import type { Want } from '../evidence/ask';
import type { Value } from '../amounts/read';
/** Where something was said, and whose word it is. The order is the owner's (31 December 2026): what he told, what the app reads now, his files, the rest. It speaks only between two that fit the question as well (judge.ts). */
export type Trust = 'corrected' | 'told' | 'app' | 'file' | 'taught' | 'known' | 'world';
export declare const TRUST: readonly Trust[];
export interface From {
    no?: string; /** the source that gave it */
    source: string;
    trust: Trust; /** a file's path, an article, a talk's turn */
    at: string; /** how people call it */
    title: string; /** the sentence or row, word for word, secrets already hidden */
    said: string; /** changes when the source does: what rests on an older one no longer holds */
    rev?: string;
}
/** One thing, told apart from others of the same name by its id within its source; `kind` is a plain word ("city"). */
export interface Thing {
    name: string;
    id?: string;
    kind?: string;
}
/** When it holds: its first and last day (2026-12-28); open where nothing is said. */
export interface When {
    from?: string;
    to?: string;
}
/** `might`, `planned` and `if` are no facts: they never answer as if they held. */
export type Holds = 'is' | 'not' | 'was' | 'planned' | 'might' | 'if';
interface Base {
    from: From; /** how likely the source has it right, 0 to 1, as measured for that source: never a reader's raw score */
    sure: number;
    when?: When; /** the evidence this was worked out from */
    because?: Evidence[]; /** what keeps something worked out from being sure, said to the person */
    open?: string; /** others may hold beside it: one of several brothers */
    several?: true; /** how far off what was asked for it was found: it counts only where the same paper says nothing nearer (what a thing is: where nobody of that source does) */
    near?: number; /** it answers the question as it was asked, not a step a plan made of it: how likely that plan is does not count */
    whole?: true;
}
/** A thing, one of its properties, and the value. */
export interface Fact extends Base {
    form: 'fact';
    thing: Thing;
    is: string;
    value: string; /** the value read as an amount, a time, a date or a count */
    v?: Value; /** the value when it is a thing itself, to go on from */
    to?: Thing;
    holds: Holds; /** the source held the whole question against the whole telling: a yes or no needs no second look at the words */
    settles?: true; /** the telling as it is to be said now, with whose name it was told under */
    line?: string; /** the name asked about may be another one's too: who is meant is asked first */
    either?: string;
}
/** The words themselves, for a question no fact answers: kept whole, read only when a question needs them. */
export interface Passage extends Base {
    form: 'passage';
    about: Thing[];
    text: string;
}
export type Evidence = Fact | Passage;
/** What a step is about: a name, the person asking, a thing described ("my last invoice"), or what an earlier step found. */
export type Ref = {
    by: 'name';
    name: string;
    kind?: string;
} | {
    by: 'me';
} | {
    by: 'words';
    words: string;
} | {
    by: 'step';
    step: number;
};
/** A property looked up: "population of Toronto", "city on my invoice". */
export interface Find {
    do: 'find';
    of: Ref; /** the property in the question's own words */
    is: string;
    want: Want; /** a kind the answer is of ("which country") */
    kind?: string;
    when?: When; /** whose word is asked for: the person's own things, or the world's */
    whose: 'mine' | 'world' | 'any'; /** every value, not the one */
    all?: boolean; /** what is asked holds between it and another thing ("bigger" than that one): `is` has both as words */
    than?: {
        word: string;
        name: string;
    }; /** asked as it was, not as it is now */
    was?: true; /** what is asked is a doing ("what do I drive"), not a thing one has or is */
    does?: true;
}
/** Worked out by exact code from earlier steps, by their numbers. */
export interface Work {
    do: 'more' | 'less' | 'same' | 'gap' | 'sum' | 'count' | 'most' | 'least' | 'before' | 'after';
    on: number[]; /** the property's word, for the reply ("bigger") */
    said: string; /** that word is said of the two things themselves ("is a pond smaller than a lake"), not of a value each has ("is my rent higher") */
    things?: true;
}
export type Step = Find | Work;
/** `whole` is the question with names put in for "his" and "it". Several readings may be given, the likeliest first. */
export interface Plan {
    text: string;
    whole: string;
    steps: Step[];
    sure: number; /** what has to be known before it can be planned ("Which John?") */
    unclear?: string;
}
export declare const MOST: {
    readonly steps: 6;
    readonly deep: 3;
    readonly evidence: 32;
    readonly all: 2000;
    readonly readings: 3;
    readonly ms: 20000;
    readonly turn: 27000;
    readonly beside: 4000;
};
export interface Turn {
    now: Date; /** how long it may look things up, when not MOST.ms */
    ms?: number; /** time is up: a source stops and gives what it has */
    late(): boolean; /** adds a line to "why this answer" */
    note(line: string): void; /** what is worked out once in a turn, however many plans ask for it; gone with the turn */
    once?: Map<string, Promise<unknown>>;
}
/** One place answers come from. It gives an empty list for what it does not have, and never guesses. `q` is the question as it stands alone. */
export interface Source {
    name: string; /** it has to run something to know: asked only for what none of the others has */
    runs?: true; /** what the person told: on this device, quick and all of it theirs, so it is always looked through to the end, whatever the time */
    whole?: true; /** whether it could have an answer at all: quick, reads nothing big */
    has(f: Find, t: Turn): boolean | Promise<boolean>;
    find(f: Find, of: Thing | null, q: string, t: Turn): Promise<Evidence[]>;
}
export type Answer = {
    is: 'answer';
    text: string;
    value: string;
    because: Evidence[];
    sure: number;
} | {
    is: 'ask';
    text: string;
} | {
    is: 'none'; /** what `near` rests on */
    rests?: Evidence[]; /** an answer after all, likelier right than wrong and yet not sure enough to be said as one that is known */
    weak?: {
        is: 'answer';
        text: string;
        value: string;
        because: Evidence[];
        sure: number;
    }; /** the first step nothing was found for */
    step?: number;
    why: string; /** a step that was found by its name, where only what is said of it was not: "Olga's son" is Lars */
    so?: {
        whose: string;
        is: string;
        name: string;
    }; /** what is known that comes close and is worth telling: it may be so, it was so, one of the two sides, why they can't be compared */
    near?: string; /** the sources time ran out for: whether they have it is not known, so nobody may say that nothing has */
    late?: readonly string[];
};
export {};
