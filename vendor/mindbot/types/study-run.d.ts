import { type ResourceSample } from "./developmental/resources.js";
import type { Governor, ModeState } from "./modes.js";
/** What one step of study did. */
export interface SliceReport {
    /** whether it learned or read anything */
    ran: boolean;
    /** why nothing ran: busy, memory, paused, aborted, resources:<reason>, failed, or done (nothing waits and nothing is left to read) */
    waited?: string;
    /** how many of the waiting files it learned */
    files?: number;
    /** the article of the library it read, by its title */
    article?: string;
}
export interface StudyRunnerDeps {
    modes: ModeState;
    gov: Governor;
    turns: () => number;
    hostBusy: () => boolean;
    idle: () => boolean;
    short: () => "ok" | "tight" | "critical";
    onLine: <T>(fn: () => Promise<T>) => Promise<T>;
    /** how many files wait to be learned, in memory and on disk (study-queue.ts) */
    waiting: () => number;
    /** learns what waits, a share of it, in this pass */
    learnFirst: () => Promise<void>;
}
export interface StudyCallOptions {
    slices?: number;
    sample?: ResourceSample;
    now?: number;
    deep?: boolean;
    signal?: AbortSignal;
    force?: boolean;
}
export declare function runStudyPass(deps: StudyRunnerDeps, so?: StudyCallOptions): Promise<SliceReport[]>;
