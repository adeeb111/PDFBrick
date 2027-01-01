import type { Reply } from '../chat-types';
import type { ShellTool } from '../host';
import type { Plan } from '../order-plan';
/** The command that looks a question names: all the words of its name said (as they stand, "can I start"; or each, with one
 *  that tells, "agents", "passport"), two words or one long one. The one naming most wins. None for what something means,
 *  how it works or why. */
export declare function namedCommand(text: string, catalog: ShellTool[]): ShellTool | null;
/** What the app's commands would be asked for a message: found, and nothing of it run. `run` runs it, for whoever says its answer. */
export interface Look {
    tools: ShellTool[];
    run(why?: string[], signal?: AbortSignal): Promise<Reply | null>;
}
/** That command, found and run. */
export declare const byNamedCommand: (text: string, o?: {
    why?: string[];
    signal?: AbortSignal;
}) => Promise<Reply | null>;
/** A question that names a command that looks: that command. Null when none is named, or its inputs can't all be read from the question. */
export declare function namedLook(text: string): Promise<Look | null>;
/** At most this long for an Ask turn (milliseconds): past it, nothing more is waited for and the turn goes on. */
export declare const SHELL_TURN_MS = 6000;
type Opts = {
    why?: string[];
    signal?: AbortSignal; /** the files it may be about (paths), as the app has them */
    files?: string[]; /** choose from these only */
    among?: ShellTool[]; /** a question about something never told: a command answers it only when it is near in meaning too */
    near?: boolean;
};
export declare const byShell: (text: string, o?: Opts) => Promise<Reply | null>;
/** The plan the judge chose, as it was scored: its looks run, its changes shown for the yes. Nothing is read or planned here. */
export declare const byPlan: (text: string, plan: Plan, why?: string[]) => Promise<Reply | null>;
/** An order for something at a time or of a length ("wake me at 6:45", "timer 10 min"), in an app with a command of its own for
 *  that: that command, waiting for the yes, before MindBot's own reminder is set or offered. Null where a reminder is what was
 *  asked for, by its word or as the nearer of the two, or the app has no such command. */
export declare function byOwnSetting(text: string, why?: string[]): Promise<Reply | null>;
/** What the app's commands would be asked for a message, by their words or, with the reading model, by their meaning. Null for how something works or why: the app's answer and knowledge say that, no command is run. */
export declare function lookFor(text: string, o?: Opts): Promise<Look | null>;
export {};
