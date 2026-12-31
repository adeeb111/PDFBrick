import type { Choice, Fact, Rule, Tie } from "./known.js";
/** Why something holds: the sentences, the steps by name, how sure, and for a rule the things it was drawn from. */
export type Proof = {
    because: number[];
    steps: string[];
    score: number;
    rule?: Rule;
    parts?: Atom[];
};
export type Atom = Proof & {
    rel: string;
    args: string[];
    key: string; /** newest sentence it rests on */
    at: number; /** it did hold once */
    ended?: boolean;
};
/** A tie after all names for the same thing were put together. `fwd`: a thing has one value; `back`: a value has one holder. */
export type Way = {
    fwd: number;
    back: number;
    onward: number;
    both: number;
};
export type Pattern = (string | null)[];
export type Env = Record<string, string>;
export type Answered = {
    env: Env;
    proof: Proof;
    parts: Atom[];
};
export declare const isOpen: (name: string) => boolean;
export type Amount = {
    digits: bigint;
    places: number;
    before: string;
    unit: string;
};
/** "1,250.50 borps" as an exact number with its unit; null when it is no amount. */
export declare function amountOf(name: string): Amount | null;
export declare const single: (word: string) => string;
export declare const sameUnit: (a: Amount, b: Amount) => boolean;
export declare const addAmounts: (a: Amount, b: Amount) => Amount;
export declare const compareAmounts: (a: Amount, b: Amount) => number;
export declare function sayAmount(a: Amount): string;
/** Names are the same whatever their capitals, spaces or way of writing a number. */
export declare function keyOf(name: string): string;
export type Moment = {
    sort: string;
    n: number;
};
/** When something was, as a number that can be set beside another of the same sort. */
export declare function momentOf(text: string | undefined): Moment | null;
/** Below 0 when a was earlier, 0 when their times say nothing. */
export declare const byMoment: (a: Moment | null, b: Moment | null) => number;
type Named = {
    rel: string;
    way: 1 | -1;
    sure: number;
};
/** Names for the same tie put together, starting from the one asked for. */
export declare class Ways {
    private to;
    private ways;
    private ties;
    private taken;
    constructor(ties: Record<string, Tie>, first: string, atLeast: number, taken?: (rel: string, way: Way) => Way);
    of(rel: string): Named;
    tie(rel: string): Way;
}
export declare const joined: (a: Proof, b: Proof, step?: string, worth?: number) => Proof;
export declare const PLAIN: Proof;
export type Event = {
    t: number;
    moment: Moment | null;
    when?: string;
    args: string[];
    value: string | null;
    proof: Proof;
};
/** All that was said, with what each word is still worth. */
export declare class Told {
    private said;
    readonly names: Map<string, string>;
    readonly maybe: Set<string>;
    private byKey;
    private byRoom;
    private byName;
    readonly ways: Ways;
    constructor(facts: readonly Fact[], ways: Ways);
    name(name: string): string;
    /** A name that says its own kind: "3 borps", "old borp", "borp 305". */
    saysKind(name: string, kind: string): boolean;
    private long;
    /** Names of more than one word, among which those that carry a kind are. */
    carrying(kind: string): string[];
    amounts(): string[];
    /** Whether it is written as a name of its own: two such names are two things. */
    own(name: string): boolean;
    /** Whether something was said about it. */
    isThing(name: string): boolean;
    /** Whether a thing has several values of a tie anywhere, and whether a value is again tied by it: only then can it matter if one ends the other or if it runs on. */
    shape(rel: string): {
        several: boolean;
        chained: boolean;
    };
    /** What cannot be so together with it. */
    private against;
    /** In a box and in the house that the box is in: two values, no quarrel. */
    private within;
    private reaches;
    speaksOf(rel: string): boolean;
    /** What holds now by what was said alone, of the ties that bear on the question. */
    base(bears: (rel: string) => boolean): Store;
    /** Ties by which a thing goes wherever the other goes: it is in one at a time, and in what that is in. */
    private carries;
    /** Ties that a name has to anything, except this one. */
    tiesOf(name: string, except: string): string[];
    /** Where a thing was over time: its own values and those it had by going along with something. `extra`: a tie taken as going along, either way round. */
    along(rel: string, name: string, extra?: string, path?: string[]): Event[];
    /** What was said of a name in a place, of one tie or (rel "") of any. */
    private pick;
    private anyTie;
    /** What was so over time for a pattern, oldest first. */
    events(rel: string, pat: Pattern): Event[];
}
type Kind = {
    name: string;
    far: number;
    proof: Proof;
};
export declare class Store {
    readonly unsettled: Set<string>;
    private yes;
    private no;
    private index;
    private noIndex;
    private room;
    private up;
    /** What the store below has that is over in this one. */
    private gone;
    /** `under`: a store that this one adds to, which is never changed. */
    readonly ways: Ways;
    readonly told: Told;
    private readonly under?;
    constructor(ways: Ways, told: Told, under?: Store);
    above(): Store;
    yesAt(key: string): Atom | undefined;
    noAt(key: string): Atom | undefined;
    /** What was added and taken away since the store below, to see whether another round brought anything. */
    get change(): string;
    private list;
    private put;
    private putNo;
    private turned;
    add(a: Atom): void;
    deny(a: Atom): void;
    private drop;
    /** Something newer ended it. */
    end(a: Atom, by: Proof, at: number): void;
    /** A newer yes takes the place of a no. */
    undeny(key: string): void;
    direct(rel: string, pat: Pattern): Atom[];
    /** The kinds a thing is of, nearest first. */
    kinds(name: string): Kind[];
    /** "3 herons" are birds when a heron is one. */
    private kindsOfUnit;
    /** All that is of a kind. */
    members(kind: string): string[];
    private walk;
    /** All that fits, said or following by chains and kinds. */
    rows(rel: string, pat: Pattern): Atom[];
    private inherit;
    /** Why it is not so: denied, over, denied of its kind, or the only place is taken. Null when nothing says so. */
    denied(rel: string, args: string[]): Atom | null;
    private noRows;
    denials(rel: string): readonly Atom[];
    /** Every way in which all of it holds at once. */
    solve(conditions: readonly Fact[], env?: Env, limit?: number): Answered[];
}
/** The names that make a pattern the same as what was found, or null. */
export declare function bind(pattern: readonly string[], args: readonly string[], env: Env): Env | null;
/** What holds once rules and choices have been followed as far as they go. */
export declare function follow(base: Store, rules: readonly Rule[], choices: readonly Choice[]): Store;
export {};
