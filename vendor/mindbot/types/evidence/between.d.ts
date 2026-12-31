import type { Ask } from './ask';
import type { Line } from './lines';
import type { Words } from './rank';
/** The time between the two, with both entries; each time it happened, and all together, when it was more than once. */
export declare function between(a: Ask, lines: readonly Line[], W: Words): {
    text: string;
    lines: Line[];
    steps: string[];
} | null;
