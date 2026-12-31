export type Part = {
    text: string; /** what is taken off is -1 */
    sign: 1 | -1; /** the words right after it in what was told */
    after?: string;
};
/** What the marked things come to, said, and how; none when they don't go together. */
export declare function reckon(told: readonly Part[], times: boolean, now?: Date): {
    text: string;
    how: string;
} | undefined;
