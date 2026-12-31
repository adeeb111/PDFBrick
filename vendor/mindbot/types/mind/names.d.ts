/** The words written as names: a capital that no sentence start explains. */
export declare const namesIn: (text: string) => string[];
/** Whether a text holds this name, as itself. */
export declare const holds: (text: string, name: string) => boolean;
/** Whether a question is about somebody or something by name, and nothing told holds any of its names: what was told is then about others. `not`: a word
    that is no name, though written like one (a day, a month, "Mum"). */
export declare const strangers: (asked: string, told: readonly string[], not: (w: string) => boolean) => string | undefined;
/** The name asked about that a text only seems to say, holding another one like it: undefined when there is none. */
export declare function mistaken(asked: string, said: string): string | undefined;
