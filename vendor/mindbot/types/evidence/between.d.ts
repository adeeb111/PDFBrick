import type { Ask } from './ask';
import type { Line } from './lines';
import type { Words } from './rank';
export interface Entry {
    l: Line;
    at: number; /** the time of day alone, in seconds */
    clock: number;
    day: boolean;
    says: string[];
}
export declare const entry: (l: Line) => Entry | null;
/** The time between the two, with both entries; each time it happened, and all together, when it was more than once. */
export declare function between(a: Ask, lines: readonly Line[], W: Words): {
    text: string;
    lines: Line[];
    steps: string[];
} | null;
