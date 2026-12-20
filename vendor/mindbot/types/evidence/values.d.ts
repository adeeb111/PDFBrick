import type { Want } from './ask';
export interface Val {
    said: string;
    at: number;
    end: number; /** in the kind's base unit, to compare and add */
    n?: number;
    kind: string;
    unit?: string; /** an amount's currency, when it is written */
    cur?: string;
}
/** Every value of a line, with its kind: money, s (a length of time), clock, date, count, or another unit's kind. */
export declare function values(text: string): Val[];
/** The people (or companies) a sentence names, in order. */
export declare function names(text: string): Val[];
/** The kind of value a unit measures ("kilowatt hours" and "kWh" are one), or none. */
export declare const unitKind: (unit: string) => string | undefined;
/** The kinds of value that answer what is asked. */
export declare function fits(want: Want, unit: string | undefined, v: Val): boolean;
/** The values of a sentence that could answer the question. */
export declare function answers(want: Want, unit: string | undefined, said: string): Val[];
/** Whether a line holds a value of the kind asked (or the words that give a place or a reason). */
export declare function holdsKind(want: Want, unit: string | undefined): (text: string) => boolean;
export declare const KIND_SAID: Partial<Record<Want, string>>;
