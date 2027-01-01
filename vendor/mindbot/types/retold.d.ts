import type { Doc } from './find';
/** The files without what they only report. */
export declare function firsthand<D extends Doc>(given: D[], question?: string): Promise<D[]>;
/** What was left out of these files, by itself: what each of those lines reports. */
export declare const onlyRetold: (docs: Doc[]) => Doc[];
/** What somebody, or a file that is named, says: the lines asked for ("what did Tilda say?", "what does round 3 say about the dentist?"), or who said it.
 *  Who is asked for is known here, before a reported line is second to any other. */
export declare function saying(files: () => Promise<Doc[]>, question: string, who: boolean): Promise<{
    text: string;
    lines: {
        d: Doc;
        u: Doc['units'][number];
        l: string;
    }[];
} | null>;
