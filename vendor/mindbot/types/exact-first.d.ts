/** The clock asked, from first word to last; its word is in one of the four groups (date, time, day, year, month). */
export declare const CLOCK: RegExp;
/** Whether exact code answers this whole message, so that the reading model need not be loaded for it. */
export declare function exactAlone(said: string, now?: Date): Promise<boolean>;
