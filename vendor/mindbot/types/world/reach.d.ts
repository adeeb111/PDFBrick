type Thing = [names: string[], kind: string, is: string, fields: Record<string, string>];
export interface Found {
    text: string;
    from: string;
}
export declare const degree: (w: string) => {
    base: string;
    most: boolean;
} | null;
/** The answer to a question in any wording, from what the stores hold; null when they don't, or a word is left over. `q` is the question in small
 *  letters without its politeness, `typed` as it was written. */
export declare function reach(q: string, typed: string, things: Thing[]): Promise<Found | null>;
export {};
