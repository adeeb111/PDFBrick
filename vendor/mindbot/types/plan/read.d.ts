import type { Doc } from '../find';
import { type Kind } from '../ontology';
import { type Span } from '../when';
export type Cond = {
    by: 'who';
    who: string;
    not?: boolean;
} | {
    by: 'kind';
    kind: Kind; /** "invoices or receipts": either */
    or?: Kind[];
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
    measure: 'amount' | 'owed' | 'paid' | 'field';
    /** the label of the field measured ("new charges", "tip", "HST"), as the question says it */
    field?: string[];
    op: PlanOp;
    least?: boolean;
    take?: number;
    group?: 'who' | 'month';
    /** one is asked for ("which bill went up the most", "who did I pay most"), not every one */
    one?: boolean;
    /** two times compared ("between October and November", "this year vs last year") */
    sides?: [Span, Span];
    /** what each word was read as, said with the answer */
    guesses: string[];
}
/** The labels the files write before a value, each as its words' stems ("Total new charges $94.59": total, new,
 *  charge). */
export declare function labelsOf(docs: Doc[]): {
    doc: string;
    words: Set<string>;
}[];
export declare const LABELLED: RegExp;
/** The plan a question asks for, or null when some word of it plays no part (or it is not about the files' facts). */
export declare function readPlan(text: string, docs: Doc[], now?: Date): Promise<QPlan | {
    unknown: string;
} | {
    unread: string[];
} | null>;
/** The plan in a few words, step by step, as said with the answer. */
export declare function planSteps(p: QPlan): string[];
