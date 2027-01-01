/** [names it goes by, what it is] */
export declare const TERMS: [string[], string][];
/** Whether a word names something of networks or operating systems. */
export declare const isTerm: (w: string) => boolean;
/** "what is a subnet", "define DNS", "explain swap", "what does MTU mean": its meaning, or null. */
export declare function term(text: string): {
    text: string;
    note: string;
} | null;
