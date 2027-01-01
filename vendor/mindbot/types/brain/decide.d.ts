import { type Evidence, type Fact, type Find, type Passage, type Thing } from './form';
import type { Want } from '../evidence/ask';
import { type Value } from '../amounts/read';
/** How likely an answer has to be right before it is said, by the kind of answer. TO BE LEARNED: these are set by hand for at least 85
    in 100 right as long as the sources' own `sure` is right; replace them by what is measured, never by what one question needs. */
export declare const FLOOR: Record<Want | 'passage' | 'worked', number>;
/** One value, the evidence for it (each origin once is counted, all of it is kept), and how sure they make it together. */
export interface Pick {
    fact: Fact;
    sure: number;
    because: Fact[];
}
export type Missing = 'nothing' | 'weak' | 'unsaid' | 'past' | 'denied' | 'other time';
export type Choice = {
    is: 'one';
    pick: Pick;
} | {
    is: 'words';
    passage: Passage;
    sure: number;
} | {
    is: 'many';
    picks: Pick[]; /** how many were left out for not being sure enough */
    left: number; /** what is meant too, but says nothing of it (a source tells of it with no sureness) */
    silent: Passage[];
} | {
    is: 'differ';
    picks: Pick[];
} | {
    is: 'which';
    picks: Pick[];
} | {
    is: 'none';
    why: Missing; /** what came nearest, to say so */
    near?: Evidence;
};
export declare const p01: (x: number) => number, odds: (p: number) => number;
/** The most trusted evidence, no more than `most` of it. */
export declare const best: (es: readonly Evidence[], most: number) => Evidence[];
export declare const iso: (d: Date) => string;
export declare const NEGATED: RegExp, figures: (s: string) => string;
/** Whether the words say it is not so: "not $500"; what stands after the value is about something else ("$1,100: lease.txt, no date on it"). */
export declare const denies: (s: string) => boolean;
/** The one value a fact's words hold; none when they hold several, or are about something else than an amount. */
export declare function valueOf(f: Told): Value | undefined;
/** What a count is of, when the units don't know it ("atomic mass unit", "Swiss francs"): each word in its plain form. */
export declare function unitOf(f: Told): string;
/** A bare year ("1988"), which a day can be held against. */
export declare const yearOf: (f: Told) => number | undefined;
type Told = {
    value: string;
    v?: Value;
};
export declare const perOf: (v: Value) => string;
export declare function sameValue(a: Told, b: Told): boolean;
/** What a fact says to a yes-or-no question: whether the property asked about holds; null when its words don't settle it. */
export declare function polar(f: Fact, find: Find): 'yes' | 'no' | null;
export declare const ofKind: (value: string, want: Want) => boolean;
/** What the evidence of one step comes to. */
export declare function nearest(find: {
    is: string;
    all?: Find['all'];
}, es: readonly Evidence[]): Evidence[];
export declare function decide(find: Find, evidence: readonly Evidence[], now: Date, of?: Thing | null): Choice;
export {};
