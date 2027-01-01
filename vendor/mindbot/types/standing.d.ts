export interface Standing {
    rule: string;
    at: number;
    src: 'you';
}
export declare const standingRules: () => Standing[];
/** A message about your standing rules: kept, listed or forgotten. Null when it isn't one. */
export declare const standingTurn: (text: string, now?: number) => string | null;
/** What a message about them asks for, with nothing done yet: called, it is done, and what is said of it comes back. Null when it isn't one. */
export declare function standingAct(text: string, now?: number): (() => string) | null;
/** Which standing rules an order to forget names, by the thing its parts say (mind/pieces.ts): the rule about cables, the cable rule, rule 2, that rule. Null when what it names is
 *  no rule, or a rule kept elsewhere ("the rules of chess"). `ask`: what has to be asked or said first; `all`: every one of them is meant, which waits for a yes. */
export declare function rulesNamed(order: string): {
    gone: Standing[];
    ask?: string;
    all?: true;
} | null;
/** Takes these rules away, and says what went. */
export declare function dropRules(gone: readonly Standing[]): string;
