import { type Span } from './when';
/** True when a file is from that time: what it covers or when it was issued, in its first pages, falls in it (when it is due, for a question about that), or (with no date written) it
 *  last changed then. */
type FileLike = {
    name?: string;
    modified?: number;
    units: {
        text: string;
        where?: string;
    }[];
};
/** When a file's record is from (records work, 15 December 2026): the end of what it covers, else when it was issued,
 *  else the year in its name or first lines, else when it last changed. Files of one kind (a lease of each year, a
 *  statement of each month) are told apart by it: the newest is the one meant when no time is asked. */
export declare function whenFrom(d: FileLike, /** only what the file itself says, never when it last changed (a copy changes that) */ said?: boolean): number | undefined;
/** A record's time as a person says it: "Feb 2026". */
export declare const whenLabel: (n: number) => string;
export declare function fromThen(span: Span, d: FileLike, /** the time asked is when it is due */ byDue?: boolean): boolean;
export {};
