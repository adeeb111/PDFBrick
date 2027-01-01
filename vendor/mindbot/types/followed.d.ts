export interface Said {
    text: string;
    why: string; /** the answer alone, how often readings like it were right, and the sentences it rests on */
    value?: string;
    chance?: number;
    rests?: string[];
}
/** What is told as part of a story: `keep` keeps its line, and `said` is there when the whole message is one. Null when none of it can be followed. Nothing is kept yet. */
export declare function storyIn(text: string): Promise<{
    keep(): Promise<void>;
    said: Said | null;
} | null>;
/** One message: a question about what was told is answered, a sentence that can be followed is kept; null when neither. */
export declare function followed(text: string, ask: boolean): Promise<Said | null>;
