import type { Sources } from '../chat';
import { type Thought } from '../brain/judge';
/** What waits for an answer, read once: a wording not sure to ask for a reminder, and the reminders shown to be taken away. Both lapse with the message after them. */
export declare const waits: () => {
    was: string | null;
    cut: string[];
};
/** What was said to a question about reminders: a yes or a no to setting one or taking one away, or what was wrong with the one just set. `again`: the message to read instead, as anything else is. */
export declare function awaited(text: string, { was, cut }: ReturnType<typeof waits>, given: Sources): Promise<{
    again?: string;
    had: Thought[];
}>;
/** What there is to do about a reminder, set, listed or taken away, each as a thought for the judge; none when the message is about none. `yes`: the person said that it is. */
export declare function reminded(text: string, given: Sources, yes?: boolean): Promise<Thought[]>;
