export declare const MAYBE: {
    test: (t: string) => boolean;
};
/** "Tell me how to reset the clock" is the question "how to reset the clock?": what is asked for is the telling. Read before any order is
    looked for, or the doing in it ("reset the clock") is taken for what is ordered. Null when it is no such message: "find the note on how to
    reset it" names something else to be found. */
export declare function howAsked(text: string): Promise<string | null>;
/** The message without the manners around it: "sorry, forget the lab", "excuse me, where is it?", "back to normal please". What comes after "sorry"
    goes on alone only when it asks or orders: before a statement it says that something told is put right ("sorry, it's on Friday"). */
export declare function plainly(t: string): Promise<string>;
/** The statement in the form the readers of told knowledge read; the text as it was when there is nothing to change. */
export declare function canonical(text: string): Promise<string>;
