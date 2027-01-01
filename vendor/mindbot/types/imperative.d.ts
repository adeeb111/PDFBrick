/** The first word of a message after its polite lead, and what follows it. */
export declare function orderWord(text: string): {
    word: string;
    rest: string;
    polite: boolean;
} | null;
/** Whether a message is an order by its form. `own`: the app's own doing words and tool names, as one test. */
export declare function imperative(text: string, own?: (w: string) => boolean, isVerb?: (w: string) => boolean): boolean;
/** What a message orders done with what is kept, read once a turn (turn.ts): every reader that forgets, reminds or takes away takes it from there. */
export interface Order {
    /** forget: something told goes; wipe: said of everything ("clear all of it"); end: something set or running stops; remind: a reminder is asked for; keep: something is to be remembered */
    act: 'forget' | 'wipe' | 'end' | 'remind' | 'keep';
    /** its doing word, and all that follows it */
    word: string;
    rest: string;
    /** what it names, without the words that only say it was told ("what I told you about Omar" names Omar) */
    about: string;
    /** what it names is a whole sentence ("forget that ..."), all that was told of something ("what I said about ..."), or the thing itself */
    of: 'sentence' | 'told' | 'thing';
    /** its word takes away in general, so in an app it may be the app's own to do; forgetting never is */
    undoes: boolean;
    /** for a reminder: the day or time said before it ("on Friday remind me ...") */
    when?: string;
}
/** The order in a message, or null. `first`: the reminder whose day or time is said before it, which only the parts of the sentence tell from somebody else's (remind.ts). */
export declare function orderIn(text: string, first?: (text: string) => {
    when: string;
    rest: string;
} | null, /** whether what follows is a sentence of its own */ tells?: (rest: string) => boolean): Order | null;
