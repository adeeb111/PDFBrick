import { type Every } from './voice';
export type Reminder = {
    every: Every;
} | {
    none: string;
} | {
    again: string;
    at: string;
    what: string;
} | {
    when: string; /** what was said of when, and can't be kept so */
    not?: string;
};
/** Whether it tells of a reminder somebody or something else gives ("Dana reminds me at five"), by the parts of its sentence: nothing is asked for. An order names nobody, read as "I", or the one asked. */
export declare const byAnother: (text: string) => boolean;
/** Whether it asks for the reminders there are: they are what is asked for ("which reminders have I set"), what is to be shown, or all that is said. */
export declare const listSaid: (text: string) => boolean;
/** What follows "remind me" (with a day or a time said before it, if one is), for a message that says just that; null for any other. */
export declare function remindSaid(text: string): string | null;
/** A reminder asked for with its day or time first ("on Friday remind me to call Sam"), and whoever reminds is no one else: what is said before it and after it. Given to the turn reader (order-ready.ts). */
export declare function whenFirst(text: string, now?: Date): {
    when: string;
    rest: string;
} | null;
/** When a message asks to be reminded of this (`about`, words of it); null when nothing is left to be reminded of. */
export declare function reminderOf(text: string, about: string, now?: Date): Reminder | null;
/** The reminder as a correction of it leaves it: a day, a time or what it is about said anew stands in the place of the old one, the rest stays; null when the message is not about it. */
export declare function remindInstead(said: string, was: Every, now?: Date): Every | null;
