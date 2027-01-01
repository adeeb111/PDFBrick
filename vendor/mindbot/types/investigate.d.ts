import type { Shell, ShellTool, ShellInput } from './host';
import { type TimeRange } from './time-range';
import { type Meaning } from './meaning';
/** What was said before the goal, as the screen or the door keeps it. */
export interface Conversation {
    /** things named earlier ("example.com", "the router", "PE1-OTT"), newest last */
    targets?: string[];
    /** files named or opened earlier (full paths), newest last */
    files?: string[];
    /** earlier results (a command's data), newest last: their values fill inputs of the same name */
    readings?: Record<string, unknown>[];
}
export interface Goal {
    goal: string;
    /** what it is about, when the caller knows (a site, a device, a file) */
    target?: string;
    /** quick: at most 2 commands; full: at most 4 (3 unless said) */
    depth?: 'quick' | 'full';
    conversation?: Conversation;
    /** files the goal may name by their names (an agent's folders, full paths): only one its words name fills a file
     *  input, never one because it is there */
    files?: string[];
    /** files given with the message: what an order works on when it names none (order-plan.ts) */
    attached?: string[];
    /** the app's state now, by input name or type ("folder": the folder open, "file": the file open) */
    state?: Record<string, string | string[]>;
    now?: Date;
}
export interface Step {
    id: string;
    tool: ShellTool;
    command: string;
    args: Record<string, string | string[]>; /** required inputs nothing gave */
    missing: string[]; /** chosen by meaning alone, and it makes traffic or takes long: it waits for a yes as an act does */
    ask?: true; /** another command about as near to what was said: the person chooses */
    or?: Step; /** the file inputs the order named itself: what an earlier step made never takes their place */
    own?: string[]; /** the file input that is given what the step before works on or makes */
    result?: string; /** the person's yes was for a plan that showed this very step */
    agreed?: true;
}
export interface Evidence {
    tool: string;
    command: string;
    numbers: Record<string, number | string | boolean>;
    verdict?: string;
    level?: string;
    exit: number;
}
export interface Investigation {
    verdict: string;
    level: 'bad' | 'warn' | 'fine' | 'unknown';
    evidence: Evidence[];
    /** the command lines run, in order */
    ran: string[];
    /** what can be done next: a command not needed or not run, an input to give, the act waiting for a yes */
    next: string[];
    /** the commands planned, in order */
    planned: string[];
    /** an act waiting for the person's yes, by its exact command line, and the steps after it */
    waiting?: Step;
    rest?: Step[];
    /** what only the person can say, asked before anything is planned for good */
    asks?: string[];
    /** parts of the order no command of the app does, as they were said */
    left?: string[];
    /** the host refused a command (its allowance, a setting it keeps closed): its own words */
    refused?: string;
    /** the time read from the goal */
    time?: TimeRange;
    /** a setting to change (the settings command: inputs `key` and `value`) */
    setting?: {
        key: string;
        value: string;
        command: string;
    };
}
export declare const PARTS: RegExp;
/** The command line for a command and its inputs: `name --input value`, or the value bare where it is positional. Once a
 *  positional input is left out, the ones after it are written `--name value`: a bare word would take the empty one's place.
 *  Each value is one word (quote above); one that starts with - is written after its `--name`, never bare. */
export declare function commandLine(t: ShellTool, args: Record<string, string | string[]>): string;
/** Fills a command's inputs: the goal, the caller's target, the conversation, the app's state; null what nothing gives. */
export declare function fill(t: ShellTool, g: Goal, raws: string[], time: TimeRange | null, commandWords?: Set<string>): {
    args: Record<string, string | string[]>;
    missing: string[];
};
/** The commands an order may choose from. One that takes something away or ends it ("cancel the 7 pm alarm") never chooses the
 *  command that sets such a thing, nor the very doing it wants ended ("stop the restart"), nor a look: only one that takes away
 *  too, or changes a setting. A part said after it that names a command by its own doing word ("... and add numbers") may. */
export declare function mayChoose(goal: string, tools: ShellTool[], sharing?: boolean): ShellTool[];
/** The commands for a goal, in the order it says them, with their inputs; none when nothing in the catalog says it. */
export declare function planTools(g: Goal, catalog: ShellTool[], meaning?: Meaning | null): Step[];
/** When no command is sure to answer a goal (its words are shared by many, "dns" in a catalog of hundreds): the commands
 *  nearest to it that only look, each as a line to run, those with the goal's words in their name first. Never an act. */
export declare function nearestCommands(g: Goal, catalog: ShellTool[], most?: number): string[];
/** Runs steps through the shell one by one (one session), each act only with a yes. */
export declare function runSteps(steps0: Step[], shell: Pick<Shell, 'run' | 'needsOf'>, o?: {
    yes?: (s: Step) => Promise<boolean> | boolean;
    signal?: AbortSignal;
    onlyLooks?: boolean;
    once?: boolean; /** what the step before these gave back */
    gave?: unknown;
}): Promise<Omit<Investigation, 'planned'>>;
/** A goal investigated with the app's shell: planned from its catalog, run, and put together. `yes`: the person's yes
 *  for one act, by its exact command line; without it every act waits (Investigation.waiting). */
/** At most this long for the app to list its commands (milliseconds). */
export declare const CATALOG_MS = 8000;
export declare function investigate(g: Goal, shell: Shell, o?: {
    yes?: (s: Step) => Promise<boolean> | boolean;
    signal?: AbortSignal;
    meaning?: Meaning | null;
    catalogMs?: number; /** only looks run here: traffic waits as an act does (Step in `waiting`) */
    onlyLooks?: boolean; /** a look already asked for this message is not run again: what it gave is used */
    once?: boolean; /** it was read as an order already, however it is said ("can you ...?"), and this is what it asks for (order-plan.ts) */
    plan?: import('./order-plan').Plan;
}): Promise<Investigation>;
/** An investigation in words, for a reply or an agent: the verdict, each command's figures, what ran, what is next. */
export declare function investigationText(v: Investigation): string;
export type { ShellInput };
/** Each command's figures as rows for the screen (at most four a command). */
export declare const factsOf: (v: Investigation) => {
    name: string;
    value: string;
    level?: "bad" | "fine" | "unknown" | "warn" | undefined;
}[];
/** What a step still needs, and who can give it: a secret is typed in the app and never here. */
export declare const needs: (s: Step) => string;
/** What is said of the parts of an order no command does. */
export declare const unable: (left: readonly string[]) => string;
/** The steps planned after an offer's act, to run once it is done. */
export declare const stepsAfter: (offer: object) => Step[];
/** The id of the step an offer stands for (given to Shell.run with its line). */
export declare const stepIdOf: (offer: object) => string | undefined;
/** What is left of a plan once its first step ran on the person's yes, run with what that step gave back. The yes was for the plan as the offer showed it: every step in it is run, and one it did not show waits for a yes of its own. */
export declare const runRest: (offer: object, gave: unknown, shell: Pick<Shell, 'run' | 'needsOf'>, signal?: AbortSignal) => Promise<Omit<Investigation, 'planned'>>;
/** An investigation as a reply for the screen: a setting to change, or the verdict with its figures; the act waiting
 *  for a yes is an offer by its exact command line (`run:` and the line), run only on the person's press. */
export declare function investigationReply(v: Investigation): import('./chat-types').Reply;
