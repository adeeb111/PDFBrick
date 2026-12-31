export interface Spoken {
    whole: string;
    on: {
        name: string;
        kind?: string;
    }[];
}
export interface Whole {
    text: string;
    sure: number;
    unclear?: string; /** the question before was needed for it */
    from?: true;
}
export declare const ASKS: RegExp;
type Sort = 'person' | 'place' | 'thing' | '';
/** What a named thing is, by the kind it was given; '' when nothing says. */
export declare const sortOf: (kind?: string) => Sort;
/** Whether a question means nothing whole without the one asked before it. */
export declare const leansOn: (text: string, before: string) => boolean;
/** The question as it stands alone, the likeliest reading first. */
export declare function wholeOf(text: string, last?: Spoken): Whole[];
export {};
