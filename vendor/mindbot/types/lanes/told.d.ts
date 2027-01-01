import type { Act } from '../brain/judge';
import { Reply } from '../chat';
/** "forget everything": asked first, since it can't be undone; null when the order is about less. Your files and what was learned from them stay: the app's own Forget does that. */
export declare function wipeAsked(text: string, note: (s: string) => void): Promise<Act | null>;
/** The yes or no right after that question: then what you told me (facts, notes, dates, names, taught answers) goes, or stays. The question lapses with the message after it, whatever that says. */
export declare function wipeAnswered(t: string, note: (s: string) => void): Act | null;
/** Your reminders, said back. */
export declare function remindersTurn(V: typeof import('../voice'), T: typeof import('../talk'), note: (s: string) => void): Reply;
/** Your birthday, as you told it or as the wish you set for it says. */
export declare function birthdayTurn(t: string, V: typeof import('../voice'), T: typeof import('../talk'), note: (s: string) => void): Reply | null;
/** What the person set, or asked to see of what is kept: the reply says itself which of the two was done. */
export declare function toldAsk(ins: import('../voice').Instruction, T: typeof import('../talk'), V: typeof import('../voice'), Sd: typeof import('../said'), said?: string): Promise<Reply>;
