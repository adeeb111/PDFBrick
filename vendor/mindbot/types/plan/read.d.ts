import type { Doc } from '../find';
import { QTY } from '../domains/plan-words';
export { QTY };
import { type Kind } from '../ontology';
import { type Span } from '../when';
import { type Query } from '../meaning/query';
export type Cond = {
    by: 'who';
    who: string;
    not?: boolean;
} | {
    by: 'kind';
    kind: Kind; /** "invoices or receipts": either */
    or?: Kind[]; /** said as a bill: an invoice, a statement, or any file with an amount due */
    bill?: boolean;
    not?: boolean;
} | {
    by: 'about';
    word: string; /** the words the files have for it, through what is known (plan/classify.ts) */
    any?: string[];
    not?: boolean;
} | {
    by: 'when';
    span: Span;
    not?: boolean;
} | {
    by: 'amount';
    over?: number;
    under?: number;
    incl?: boolean;
} | {
    by: 'status';
    status: 'unpaid' | 'paid';
} | {
    by: 'recurring';
};
export type PlanOp = 'list' | 'sum' | 'count' | 'avg' | 'top' | 'change';
export interface QPlan {
    keep: Cond[];
    /** what a record's number is: what it bills, what is still owed on it, what it shows as paid, or a field it labels */
    /** qty: how much was used, a number with its unit ("Total 508 kWh", "Gas used 154 m3") */
    measure: 'amount' | 'owed' | 'paid' | 'field' | 'qty';
    /** the unit asked for, when one is ("how many kWh") */
    unit?: string;
    /** each field word with the other words a label may write it as ("yearly": annual) */
    fieldAs?: string[][];
    /** the label of the field measured ("new charges", "tip", "HST"), as the question says it */
    field?: string[];
    op: PlanOp;
    least?: boolean;
    take?: number;
    group?: 'who' | 'month';
    /** one is asked for ("which bill went up the most", "who did I pay most"), not every one */
    one?: boolean;
    /** one document is asked of ("the water bill"): the latest that fits, never a sum (one-doc.ts) */
    latest?: boolean;
    /** two times compared ("between October and November", "this year vs last year") */
    sides?: [Span, Span];
    /** what each word was read as, said with the answer */
    guesses: string[];
}
export declare const stem: (w: string) => string;
/** The labels the files write before a value, each as its words' stems ("Total new charges $94.59": total, new,
 *  charge). */
export declare function labelsOf(docs: Doc[]): {
    doc: string;
    words: Set<string>;
}[];
export declare const LABELLED: RegExp;
/** What a question asks of the files' facts, as an MIR query (S1: the one reading every engine compiles from), or null
 *  when some word of it plays no part (or it is not about the files' facts). */
export declare function readQuery(text: string, docs: Doc[], now?: Date): Promise<Query | {
    unknown: string;
} | {
    unread: string[];
} | null>;
/** The planner's plan for a question: compiled from its MIR query, never read a second way. */
export declare function readPlan(text: string, docs: Doc[], now?: Date): Promise<QPlan | {
    unknown: string;
} | {
    unread: string[];
} | null>;
/** The reader's working form while it reads (conditions as it finds them), before it is said as MIR. Only readQuery
 *  and the round-trip test use it; S1 M3 moves its words into domain contracts and has it build MIR directly. */
export declare function workingPlan(text: string, docs: Doc[], now?: Date): Promise<QPlan | {
    unknown: string;
} | {
    unread: string[];
} | null>;
/** The plan in a few words, step by step, as said with the answer. */
export declare function planSteps(p: QPlan): string[];
