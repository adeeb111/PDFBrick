/** What a sentence says of its things: still so, not so, no longer so, was so before, or only thought so. */
export type Holds = "is" | "not" | "ended" | "was" | "maybe";
/** One thing said. `rel`: the plain form of the words that tie the things ("work at", "in", "cost"); a kind or a quality is
    "be" ("a heron is a bird": be, [heron, bird]). `args`: the names, who or what it is about first. In a rule a name may be
    a variable, "?x". `at`: the number of the sentence, so later is higher. */
export type Fact = {
    rel: string;
    args: string[];
    holds: Holds;
    at: number; /** the day, time or order said with it */
    when?: string; /** whose word it is, when not the person's own */
    by?: string; /** how that one knows: saw it, was told, guesses */
    basis?: string;
};
/** Said of a whole kind, or with "if", "whenever", "unless": holds for anything that fits. */
export type Rule = {
    if: Fact[];
    unless: Fact[];
    then: Fact;
    at: number;
};
/** One of these and no other: "one of the four took it", "either Ana or Ben". */
export type Choice = {
    rel: string;
    args: string[]; /** which place is open */
    open: number;
    among: string[];
    at: number;
};
/** What a question asks. An open place is "?"; none open is a yes-or-no question. */
export type Query = {
    rel: string;
    args: string[]; /** now unless said */
    when?: "now" | "before" | "first" | "last" | string; /** what to do with all that fits */
    of?: "one" | "all" | "count" | "sum" | "most" | "least" | "why" | "order"; /** for most and least: by which tie they are measured; for order: what is set beside what */
    by?: string; /** only those of which this holds too */
    where?: Fact[];
};
/** One way a sentence may be meant. `signs`: what in the wording speaks for it, each with a learned number. */
export type Meaning = {
    facts: Fact[];
    rules: Rule[];
    choices: Choice[];
    query?: Query;
    signs: string[];
    score: number;
};
/** How a tie behaves, as far as was learned, from -1 (it does not) to 1 (it does), 0 not known:
    one: a thing has one of it at a time, so a new one ends the old; onward: a-b and b-c give a-c; both: a-b gives b-a. */
export type Tie = {
    one: number;
    onward: number;
    both: number; /** ties that say the same (1) or the same the other way round (-1), and how surely */
    like: Record<string, {
        way: 1 | -1;
        sure: number;
    }>;
};
/** What reasoning gives: the answer, the sentences it rests on, the steps by name ("join", "newer ends older", "rule",
    "ruled out", "count", "whose word"), so learning can tell which step helped. "unknown" when it does not follow. */
export type Found = {
    answer: string;
    also: string[];
    because: number[];
    steps: string[];
    score: number;
};
export declare const NOT_KNOWN = "unknown";
export declare const newTie: () => Tie;
