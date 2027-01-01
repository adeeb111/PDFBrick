import type { Kept, Told } from './event';
import type { Reading, ReadModel } from './read-model';
export declare const sureOf: (r: Reading) => boolean;
export type Both = {
    text: string; /** the answer alone, and how sure it is */
    value?: string;
    sure?: number;
    from: string;
    how: 'exact' | 'read' | 'quoted' | 'not told'; /** a yes or a no off a line that is only near in words: no proof, so whoever works it out is asked first, and it is said with doubt */
    doubt?: true;
};
export declare const plain: (s: string) => string;
export declare const DOUBT = "I may be wrong here, so correct me if I am:";
export declare const UNSURE = "I don't know for sure.";
/** What a reading says, worked out; none when its parts don't go together. */
export declare function said(r: Reading, told: readonly string[]): {
    text: string; /** the answer alone */
    value: string;
    from: string;
} | null;
export declare const same: (a: string, b: string) => boolean;
/** `t`: what the exact part says; `before`: the question asked just before this one, which a short one leans on;
    `seen`: what the model read, by whoever read it before with pauses. */
export declare function together(question: string, t: Told, kept: Kept, told: readonly string[], m: ReadModel, before?: string, seen?: Reading | null): Both | null;
