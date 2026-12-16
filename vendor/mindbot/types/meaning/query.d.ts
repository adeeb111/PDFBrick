import { type Proposition } from '../developmental/mir';
import type { QPlan } from '../plan/read';
export type Ask = 'records' | 'amount' | 'count' | 'usage' | 'field';
export type Operation = 'list' | 'sum' | 'count' | 'average' | 'rank' | 'change';
/** A period: milliseconds since the epoch, both ends included, and how the question said it ("last March"). */
export interface Period {
    start: number;
    end: number;
    said: string;
}
/** A condition: an MIR statement about the record, or "either" of several is-a statements. */
export type Condition = Extract<Proposition, {
    kind: 'statement';
}> | {
    kind: 'either';
    polarity: 'positive' | 'negative';
    of: Extract<Proposition, {
        kind: 'statement';
    }>[];
};
export interface Query {
    kind: 'query';
    version: 1;
    ask: Ask;
    /** what is measured: what a record bills, what is still owed, what was paid, a labelled field, or a usage */
    measure: {
        property: 'amount' | 'owed' | 'paid' | 'field' | 'usage';
        unit?: string;
        field?: string[];
        fieldAlts?: string[][];
    };
    conditions: Condition[];
    operation: Operation;
    group?: 'party' | 'month';
    order?: 'most' | 'least';
    take?: number;
    /** one is asked for ("which bill went up the most"), not every one */
    one?: boolean;
    /** one document is asked of ("the water bill"): the latest that fits, never a sum of all of them (one-doc.ts) */
    latest?: boolean;
    /** periods each condition or comparison names, by the id an interval role uses ("p1") */
    periods?: Record<string, Period>;
    /** two periods compared, by id */
    compare?: [string, string];
    /** the words each topic was read as, from the domain contracts (a topic "hydro": electricity, power) */
    senses?: Record<string, string[]>;
    /** what each word of the question was read as, said with the answer */
    guesses: string[];
}
/** Whether a query is well formed. Valid is not answerable: it only means every part is one this form knows. */
export declare function validateQuery(q: unknown): q is Query;
/** The planner's plan for a query, or null when the query asks something the planner can't do. Nothing is dropped:
 *  a condition the planner has no form for makes the whole query null, never a plan that answers half of it. */
export declare function toQPlan(q: Query): QPlan | null;
/** A plan in the planner's working form, said as an MIR query: what plan/read.ts builds while it reads, given to every
 *  engine as MIR. toQPlan(fromQPlan(p)) is p again (tests/s1-one-reader.test.ts checks it on every exam question). */
export declare function fromQPlan(p: QPlan): Query;
