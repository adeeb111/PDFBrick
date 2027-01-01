/** Whether exact code answers this whole message, so that the reading model need not be loaded for it: the tool itself is asked (brain/exact.ts), and nothing is kept of it. */
export declare function exactAlone(said: string, now?: Date): Promise<boolean>;
