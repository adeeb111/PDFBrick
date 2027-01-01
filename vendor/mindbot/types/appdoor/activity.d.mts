/** Where a piece of work can stand. Both cores say it in these words here. */
export declare const ACTIVITY_STATES: readonly string[];
export declare class ActivityPage {
    dir: string;
    file: string;
    head: {
        v: number;
        app: any;
        name: any;
        pid: number;
    };
    lines: Map<any, any>;
    timer: NodeJS.Timeout | null;
    beat: NodeJS.Timeout | null;
    closed: boolean;
    hidden: boolean;
    failed: unknown;
    constructor({ appId, appName, dir }: {
        appId: any;
        appName?: any;
        dir?: null | undefined;
    });
    /** What stands now, or stands otherwise than before. */
    note(line: any): void;
    /** What is taken off the page: a task the person removed. */
    forget(id: any): void;
    _quiet(): void;
    flush(): void;
    /** The person does not want this app shown: its page goes, and nothing is written until show(). */
    hide(): void;
    show(): void;
    close(): void;
}
/**
 * Every app's page: { apps, going, waiting, work }. `work` is all of it, newest first, each line with its app.
 * An app that ended without saying so is shown closed, and what it was doing as not known.
 */
export declare function readActivity({ dir }?: {
    dir?: null | undefined;
}): {
    apps: any[];
    going: number;
    waiting: number;
    work: any[];
};
/** Stops agents in every app with a door: those open now within a second, the others before they do anything again. */
export declare function stopEverywhere({ dir }?: {
    dir?: null | undefined;
}): string;
/**
 * The last "stop everywhere", or null when there never was one. A note that is there and can't be understood is a stop too.
 * Throws when it can't be read: then nobody knows, and nothing new may begin.
 */
export declare function lastStop({ dir }?: {
    dir?: null | undefined;
}): any;
