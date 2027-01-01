import type { ReadModel } from './mind/read-model';
export interface Slot {
    name: string;
    what?: string;
    type: 'text' | 'time' | 'file' | 'files' | 'pages' | 'other';
    required?: boolean; /** a password or key: never taken from a message */
    secret?: boolean;
}
export interface Doable {
    name: string;
    what: string;
    slots: Slot[];
}
export interface OrderRead {
    at: number;
    score: number; /** how far it is ahead of the next one */
    ahead: number;
    values: Record<string, string>;
    missing: string[]; /** the next one, when it is about as near: then the person chooses */
    or?: Omit<OrderRead, 'or'>;
}
/** Under this nothing is meant; told as an order it takes less than in a talk. */
export declare const MEANT = 0.3, SURELY = 0.42;
/** The files an order names, by whole name, by the name as words or by a long word of it that no other file has. */
export declare function filesNamed(text: string, files: readonly string[]): {
    file: string;
    as: string;
}[];
/** How near two texts lie in meaning, by their numbers. */
export declare const closeness: (a: Int8Array, b: Int8Array) => number;
/** What one input is to be given, as the order says it, and how sure that is. */
export declare function given(text: string, s: Slot, m: ReadModel, names: readonly {
    as: string;
}[]): {
    v: string;
    sure: number;
} | null;
/** The command an order means, with what it is to be given; null when none is near enough. `likely`: the commands the words alone
 *  point at. */
export declare function readOrder(text: string, can: readonly Doable[], m: ReadModel, o?: {
    files?: readonly string[];
    likely?: readonly number[];
    least?: number;
}): OrderRead | null;
/** A file or a list of files, in the words of the order, for an app that finds them itself. */
export declare function fileSaid(text: string, s: Slot, m: ReadModel): string[];
