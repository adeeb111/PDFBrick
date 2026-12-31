export declare const aimedAtAI: (text: string) => boolean;
/** A page's text without what is written to an AI tool: from the line that addresses it to the end of that paragraph, since an order runs on over the lines after it. */
export declare function withoutOrders(text: string): {
    kept: string;
    cut: string;
};
/** Files as every reader gets them: what is written in one to an AI tool is cut before anything reads it (secrets.ts, the one way in). A file it was cut from says
 *  where (`aimed`), so that who takes nothing from such a file still leaves it out. A file with none is the same object. */
export declare function withoutAimed<D extends {
    units: {
        text: string;
        where?: string;
    }[];
    aimed?: string[];
}>(docs: D[]): D[];
/** Whether anything in a file is, or was, written to an AI tool. */
export declare const aimedFile: (d: {
    units: readonly {
        text: string;
    }[];
    aimed?: string[];
}) => boolean;
export type Hidden = 'invisible' | 'white';
export declare const hiddenPages: (bytes: Uint8Array, pages: number[]) => Promise<Map<number, Hidden>>;
