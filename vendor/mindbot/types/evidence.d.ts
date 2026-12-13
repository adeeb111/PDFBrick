export type State = 'verified' | 'inferred' | 'closest' | 'contradictory';
export interface Check {
    label: string;
    ok: boolean;
}
/** What a question asks for: a date, an amount, a count, or something else. */
export declare function asksFor(q: string): 'date' | 'money' | 'count' | null;
/** Lines from different files that give different values for what was asked: the files disagree. */
export declare function disagree(q: string, lines: {
    text: string;
    path: string;
}[]): boolean;
/** The state of an answer, and the checks behind it. */
export declare function judge(o: {
    from: 'model' | 'files';
    text: string;
    sources: string[];
    numbersChecked: boolean;
    quotesChecked: boolean;
    contradictory: boolean;
    hidden: number; /** words asked about that no file has */
    absent?: string[]; /** the field the lines give, when it is not the one asked about */
    otherField?: string; /** only the user's own pinned notes answer */
    note?: boolean; /** values differ by file date (newest first) */
    changed?: boolean;
}): {
    state: State;
    checks: Check[];
};
/** Parts of a question that asks more than one thing ("what is the rent and when does the lease end?"). */
export declare function parts(q: string): string[];
