export type Said = {
    ask: string;
    answer: string;
    say: string;
};
export type SpeakerMind = {
    w: Record<string, number>;
    n: number;
    u?: Record<string, number>; /** small words seen to lead an answer in */
    lead: string[]; /** words that change with who speaks: "your" asked, "my" said */
    turn: Record<string, string>;
};
export declare const newSpeaker: () => SpeakerMind;
/** Where the names in a question stand, by its words: from the finder, when there is one. */
export type Names = (ask: string) => [from: number, to: number][];
declare const same: (a: string, b: string) => boolean;
export declare class Speaker {
    readonly mind: SpeakerMind;
    private readonly names?;
    constructor(mind: SpeakerMind, names?: Names);
    private at;
    private turned;
    private timed;
    private tries;
    private helpFor;
    private made;
    private sum;
    /** The answer as a full sentence, and how far ahead of the next way of putting it. */
    say(ask: string, answer: string, source?: string): {
        text: string;
        sure: number;
    } | undefined;
    /** What small words lead an answer in, and which words change with who speaks: seen in the examples before practising. */
    hear(xs: Said[]): void;
    /** One example: the way people put it is made likelier than what it would have said. False when no way of putting it is theirs. */
    practise(x: Said): boolean;
    settled(least?: number): SpeakerMind;
}
export declare const saidTheSame: typeof same;
export {};
