/** The way words are read now: raised whenever terms() or stem() read a word another way, so a folder index made the
 *  old way reads its files again (folder-index.ts). 2: a four-letter plural or verb form is its word (ends, fees). 3: every form of a
 *  five-letter word with a final e is one word (lease, leased), rows and laws are row and law. 4: a clock time is one time however it is written. */
export declare const TERMS_VERSION = 4;
/** Words that ask, point or join: they say nothing about what to look for. */
export declare const QUIET: Set<string>;
/** The words of a text that carry meaning, plain and lower case ("Invoices," -> "invoice"). Numbers stay as written. */
export declare const NOT_WORD: RegExp;
/** A clock time is one time however it is written: "11:30 pm" is 23:30, "9 am" and "9:00" are 09:00. */
export declare const oneClock: (s: string) => string;
export declare function terms(text: string): string[];
/** A word without its ending, so "invoices", "invoiced" and "invoicing" are found as one. */
export declare function stem(w: string): string;
