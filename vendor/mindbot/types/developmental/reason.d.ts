import { type Choice, type Fact, type Found, type Query, type Rule, type Tie } from "./known.js";
type Known = {
    facts: Fact[];
    rules: Rule[];
    choices: Choice[];
};
/** Every answer that follows, best first; NOT_KNOWN when nothing does. `weigh` adds what was learned of each step. */
export declare function reason(known: Known, q: Query, ties: Record<string, Tie>, weigh?: (step: string) => number): Found[];
export {};
