export interface Span {
    from: number;
    to: number;
    said: string;
}
/** The time a text names, if any, and the words that named it (to leave out when looking for what it is about). */
export declare function whenSaid(text: string, now?: Date): Span | null;
export declare function datesIn(text: string): number[];
/** True when a file is from that time: a date written in its first pages falls in it, or (with no date written) it
 *  last changed then. */
export declare function fromThen(span: Span, d: {
    modified?: number;
    units: {
        text: string;
    }[];
}): boolean;
/** A time of day or a day in a line ("leaves at 9", "7:15 pm", "noon", "on Fridays", "tomorrow"): enough to answer
 *  "when does the bus leave?", which asks for a time more often than a date. */
export declare function timeSaid(text: string): boolean;
