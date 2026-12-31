export type Asked = 'none' | 'remind' | 'reminders' | 'search' | 'turn' | 'press';
export type Meant = {
    kind: Asked; /** 0 to 1 */
    sure: number; /** the same for each kind */
    all: Record<Asked, number>; /** clockwise, for a turn: null when it can't be known */
    deg: number | null;
    degSure: number;
};
/** As sure as it must be to act on: set on practice it had not seen, so that an ordinary message is seldom taken for an order. */
export declare const SURE = 0.85;
/** Between this and SURE it is asked, not done. */
export declare const MAYBE = 0.6;
/** Lets go of all that was learned from this person's answers. */
export declare function forgetMeant(): void;
/** The reading model is there, but this layer was taught on another one: nothing is heard, and it is said why (lanes/asked.ts). */
export declare let otherReader: boolean;
/** Learns from the person's own answer: this message asked for that. Only its numbers are kept; false when it wasn't read. */
export declare function learn(text: string, kind: Asked, control?: string): Promise<boolean>;
/** Reads what a message asks for, once; null without the reading model, or for one too long to be a plain order. */
export declare function hear(text: string): Promise<Meant | null>;
/** What was heard of a message, for code that can't wait; undefined when it was not read. */
export declare const heard: (text: string) => Meant | undefined;
/** Whether a message asks for this, surely enough to act on. */
export declare const asks: (text: string, kind: Asked, least?: number) => boolean;
/** How much nearer an order is to the second of each two names than to the first, all together; 0 without the reading model. */
export declare function leans(order: string, pairs: readonly (readonly [string, string])[]): Promise<number>;
/** The one of these names an order is nearest to, and how far it stands out from the next; null without the reading model. */
export declare function nearest(order: string, names: readonly string[]): Promise<{
    at: number;
    near: number;
    ahead: number;
    next: number;
} | null>;
/** The words of a message that answer a question about it ("what should I be reminded to do?"), pointed at by the reader. */
export declare function wordsOf(text: string, question: string): Promise<string | null>;
