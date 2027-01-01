/**
 * One goal, several apps: a list of calls, each to one app's door, done one after the other.
 *
 * - Every step is written down before it is sent, under a name of its own. After a crash the same name is sent again, and the app's
 *   door gives the answer it gave then; it never does the thing twice (jobs.mjs, native/src/ops.rs).
 * - No yes is kept here and none is passed on. Each app asks the person itself, for each step, as for any other agent.
 * - "Not done" is said only when the app says that nothing was begun. A refusal, a stop or silence says nothing about a write: the same
 *   request is asked about again, or the person says.
 * - What can't be known is asked: a step that may or may not have been done stops the task until the person says which.
 * - A step may use what an earlier one gave: { "$from": "report", "path": "file" } anywhere in its arguments. It is put in as a value, and
 *   the app it goes to checks it like any other input. Only such values are written down; other answers stay in memory. When a task is over,
 *   they and the arguments go from the file: what is left is what was done, not with what. Keep the folder among the app's own private files.
 * - After a restart nothing goes on by itself: unfinished() lists what there is, and run() is the person's to press.
 */
export declare const TaskState: Readonly<{
    READY: "ready";
    RUNNING: "running";
    PAUSED: "paused";
    COMPLETED: "completed";
    CANCELLED: "cancelled";
}>;
export declare class TaskManager {
    folder: string;
    connect: (app: string) => Promise<object>;
    page: object;
    onChange: (task: object) => void;
    pollMs: any;
    answers: Map<any, any>;
    runs: Map<any, any>;
    damaged: any[];
    /**
     * @param {object} o
     * @param {string} o.folder where tasks are kept, one file each
     * @param {(app: string) => Promise<object>} o.connect a connection to one app's door: createAppDoorClient().connect, or anything with
     *   callTool(name, args, { operationId }) and, for work that takes long, getJobStatus(jobId) and cancelJob(jobId)
     * @param {object} [o.page] an ActivityPage: tasks are then shown among what agents do
     * @param {(task: object) => void} [o.onChange]
     */
    constructor({ folder, connect, page, onChange, pollMs }: {
        folder: string;
        connect: (app: string) => Promise<object>;
        page?: object;
        onChange?: (task: object) => void;
    });
    _file(id: any): string;
    _save(task: any): void;
    _end(task: any, state: any): any;
    _tell(task: any): void;
    _read(id: any): any;
    _view(task: any): any;
    create(plan: any): any;
    get(id: any): any;
    /** Every task that can be read, newest first. Damaged ones are named in `damaged`, never left out in silence. */
    list(): any[];
    /** What was begun and not finished, by this program or one before it: for "Go on?" after a start. */
    unfinished(): any[];
    remove(id: any): void;
    _hold(id: any): {
        check: () => void;
        letGo: () => void;
    };
    /** Starts it, or goes on where it stopped. Ends when it is finished, or needs the person: then `needs` says what for. */
    run(id: any): any;
    _run(id: any, r: any): Promise<any>;
    _given(task: any, u: any): {
        gone?: undefined;
        value: any;
        wrong?: undefined;
    } | {
        value?: undefined;
        gone: boolean;
        wrong?: undefined;
    } | {
        value?: undefined;
        gone?: undefined;
        wrong: boolean;
    };
    _step(task: any, s: any, r: any): Promise<{
        step: any;
        app: any;
        what: any;
        code: string;
        message: string;
        choices: string[];
        cancelled?: undefined;
        detail?: undefined;
        may_run?: undefined;
    } | {
        code?: undefined;
        message?: undefined;
        step?: undefined;
        app?: undefined;
        what?: undefined;
        cancelled: boolean;
        detail?: undefined;
        may_run?: undefined;
        choices?: undefined;
    } | {
        step?: undefined;
        app?: undefined;
        what?: undefined;
        cancelled?: undefined;
        code: string;
        may_run: boolean;
        message: string;
        detail: string;
        choices: string[];
    } | {
        step?: undefined;
        app?: undefined;
        what?: undefined;
        cancelled?: undefined;
        detail?: undefined;
        code: any;
        may_run: boolean;
        message: string;
        choices: string[];
    } | {
        step?: undefined;
        app?: undefined;
        what?: undefined;
        cancelled?: undefined;
        detail?: undefined;
        may_run?: undefined;
        code: any;
        message: string;
        choices: string[];
    } | null>;
    _notKnown(s: any): {
        code: string;
        message: string;
        choices: string[];
    };
    _keep(task: any, s: any, h: any): void;
    /** The person's answer to `needs`: 'again' (try it once more), 'done' (it was done), 'stop' (end the task). Then run() goes on. */
    decide(id: any, choice: any): any;
    /** Ends it: what waits or runs is taken back where the app still can. What was done stays done, and is listed as done. */
    cancel(id: any): Promise<any>;
}
