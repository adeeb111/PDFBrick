import type { Ask } from './ask';
import type { Line } from './lines';
import type { Words } from './rank';
export declare function within(a: Ask, lines: readonly Line[], W: Words): Promise<{
    text: string;
    lines: Line[];
    said: string;
} | null>;
