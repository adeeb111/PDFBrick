import type { Doc } from './find';
interface FileLine {
    name: string;
    path: string;
    where: string;
    text: string;
}
/** The amount the files give for a thing ("rent" -> "The monthly rent is $1,600." -> 1600), from the store (store.ts),
 *  with the line it came from. */
type Amount = {
    v: number;
    cur: string;
    at: FileLine;
    differ?: undefined;
} | {
    differ: {
        v: number;
        cur: string;
        at: FileLine;
    }[];
};
/** Sums and comparisons of amounts named in your files: "the rent plus the deposit", "which is more, the rent or
 *  the deposit?", "is the deposit bigger than the rent?". Each amount is the file's own, with where it is. */
export declare function fileMath(text: string, docs?: Doc[], /** what was found for a thing where no amount is kept for it */ has?: (thing: string) => Amount | null): {
    text: string;
    cites: FileLine[];
    differ?: boolean;
} | null;
/** "did I pay Acme?", "is the Acme invoice paid?": yes only when a file says it was paid; a bill is not a payment. Read
 *  from the lines about that company only (its name whole: "AcmeCorp" is not "Acme"; another company's payment is not
 *  its payment), each for what it says happened, the later line winning: not paid, to be paid, partly paid, still
 *  owing, paid, or a payment taken back. */
export declare function paidOf(text: string, lines: FileLine[]): {
    text: string;
    cites: FileLine[];
} | null;
/** What the amounts and days printed on the papers come to: a bill's day counted from today, whether it was paid, a sum or a comparison of two of them, and where the files give one thing two values. */
export declare function amounts(text: string, docs: Doc[], now: Date, note: (s: string) => void, /** the line of the files for a thing no amount is kept for */ look?: (thing: string) => Promise<{
    text: string;
    path: string;
    name: string;
    where: string;
} | null>): Promise<import('./chat-types').Reply | null>;
export {};
