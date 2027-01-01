import type { ShellTool } from './host';
import { type Goal, type Step } from './investigate';
import { type Meaning } from './meaning';
import type { ReadModel } from './mind/read-model';
/** One part of a message, and the command that does it. */
export interface Part {
    text: string; /** how sure the command is what is meant: the share of the part it accounts for */
    sure: number;
    step?: Step; /** more than one file is there for an input that takes one */
    which?: {
        input: string;
        files: string[];
    };
}
export interface Plan {
    parts: Part[];
    steps: Step[]; /** what no command of the app does, as it was said */
    left: string[]; /** of the whole message, as each part is */
    sure: number;
}
/** What only the person can say before the plan is begun: a value that is needed, or which of several files. */
export declare const lacking: (p: Plan) => string[];
/** The plan for what is ordered: each part with its command, and what no command does. `files` in the goal are the ones the app has, `attached` the ones given with the message. */
export declare function planOrder(g: Goal, catalog: readonly ShellTool[], small: Meaning | null, model: ReadModel | null): Promise<Plan>;
/** The same, with what is there to read by: the small model of meaning and the reading model, each where there is one. */
export declare function planned(g: Goal, catalog: readonly ShellTool[], meaning?: Meaning | null): Promise<Plan>;
/** As sure as the word of the app must be, where the sentence alone does not say that it is an order. */
export declare const SURELY = 0.45;
/** A message that opens with a word one of the commands is called by, with a doing word every grammar has in its place; one that opens with another doing word as it is; null where it opens with neither. */
export declare function readAsDoing(text: string, catalog: readonly ShellTool[]): string | null;
