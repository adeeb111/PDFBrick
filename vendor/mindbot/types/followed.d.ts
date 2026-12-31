export interface Said {
    text: string;
    why: string; /** the answer alone, how often readings like it were right, and the sentences it rests on */
    value?: string;
    chance?: number;
    rests?: string[];
}
/** One message: a question about what was told is answered, a sentence that can be followed is kept; null when neither. */
export declare function followed(text: string, ask: boolean): Promise<Said | null>;
