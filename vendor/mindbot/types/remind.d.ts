import { type Every } from './voice';
export type Reminder = {
    every: Every;
} | {
    again: string;
    at: string;
    what: string;
} | {
    when: string; /** what was said of when, and can't be kept so */
    not?: string;
};
/** When a message asks to be reminded of this (`about`, words of it); null when nothing is left to be reminded of. */
export declare function reminderOf(text: string, about: string, now?: Date): Reminder | null;
