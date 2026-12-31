import { keptNow, lastKept, forgotSaid } from './told-last';
export { keptNow, lastKept, forgotSaid };
import { madeBetween } from './told-made';
export { madeBetween };
/** Forgets what the last kept sentence made, in every store, by when it was made (from the start of its turn), not
 *  by its words: an older fact that shares them stays. Returns how many things went. */
export declare function forgetLast(): Promise<number>;
/** Whether the last forget of told knowledge took everything out of every store (false: some of it is still kept). */
export declare const forgotWhole: () => boolean;
/** Forgets what was made from `from` to `to` (one turn, from its start to its end), in every store of told knowledge:
 *  what one reply kept, for "forget that" and for Undo (index.ts, a reply's `undo` "told <from> <to>"). How many went;
 *  forgotWhole() says whether every store let it go. */
export declare function forgetBetween(from: number, to: number): Promise<number>;
/** Where some of what was forgotten last is still kept, in words; none when it is gone from everywhere. */
export declare const forgetLeft: () => readonly string[];
/** The end of every forget: whatever else still holds what was just taken out (its sentences, its names and numbers) lets it go:
 *  the lines and notes of every conversation, answers kept for reuse, the sentence another fact was read from. What some other
 *  thing still told says stays ("Lee" is your neighbour's name too). Then every told store is looked through, and what is
 *  still there is said (forgetLeft), never "done". `what`: the thing named, if one was. */
export declare function forgetRest(what?: string): Promise<void>;
/** One value of the person's own whose card was just taken away: gone from the talk and every told store too. */
export declare function forgetValue(value: string): Promise<void>;
/** What a sentence would make if it were told now: read by `read` (the same steps as any turn) into an empty memory
 *  of its own, with this conversation's notes put back after. Nothing of the reading stays. */
export declare function madeBy(sentence: string, read: (s: string) => Promise<unknown>): Promise<Set<string>>;
/** Forgets what a sentence says (`said`), read the way it was read when told, so its own facts go wherever they are kept
 *  and in whatever words they were told, and a fact that only shares its words stays; or everything told about a name
 *  or a thing (`about`), where that name is one of the fact's parts. Returns how many things went. */
export declare function forgetTold(o: {
    said?: string;
    about?: string;
}, read?: (s: string) => Promise<unknown>): Promise<number>;
/** "Forget Omar", "erase everything about him": what an order to forget names, forgotten by it. How many went. */
export declare function forgetNamed(order: string): Promise<{
    n: number;
    what: string;
}>;
/** Erases everything you told MindBot, for good, from every store of told knowledge: what you said about yourself and
 *  your people, notes, dates, names, taught answers, lessons with what they replaced, named people and things, your
 *  standing rules, and what this conversation was on. Nothing is copied anywhere first. Returns how many facts and
 *  lessons went (notes and the rest are cleared whole). */
export declare function purgeTold(): Promise<number>;
/** "Forget everything I told you about Sam": every fact you stated with Sam as who or what it is about, from the
 *  paged store and the old part together (said.ts forgetSaid), and the notes those facts were kept from. How many
 *  facts went. Never throws. */
export declare function forgetAbout(what: string): Promise<number>;
