import type { Doc } from './find';
export interface Side {
    label: string;
    total: number;
    currency: string;
    files: {
        path: string;
        name: string;
        where: string;
        page?: number;
        amount: string;
    }[];
    without: number;
}
export interface Comparison {
    left: Side;
    right: Side;
    changes: {
        name: string;
        delta: number;
    }[];
    currency: string;
}
/** The two sides of a comparison, each completed with what they share ("December invoices" and "November" → the
 *  November invoices). null: the text compares nothing. */
export declare function sidesOf(text: string): [string, string] | null;
export declare function compare(text: string, docs: Doc[], now?: Date): Comparison | null;
