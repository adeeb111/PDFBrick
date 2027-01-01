/**
 * The folder all apps with a door share, for this user only: the same one the native core uses (native/src/remote.rs).
 * APPDOOR_HOME names another one (tests).
 */
export declare function sharedFolder(): string;
/**
 * On Windows a file can't be replaced in the instant another program reads it, nor read in the instant it is replaced:
 * both are over in milliseconds, and neither means the file is damaged. Anything else is said at once.
 */
export declare function patiently(fn: any, ms?: number): any;
/** Written whole or not at all: a reader never sees half of it, and what was there stays until the new one is on the disk. */
export declare function writeWhole(file: any, text: any, ms?: number): void;
/** Half-written files a program left when it was ended in the middle. */
export declare function sweep(dir: any): void;
/** What is going on is written anew this often; what was not for longer than FRESH_MS belongs to a program that is gone. */
export declare const BEAT_MS = 2000;
export declare const FRESH_MS = 15000;
/** Whether a program with this number runs now. Not proof that it is the same one: Windows gives numbers out again. */
export declare function alive(pid: any): boolean;
