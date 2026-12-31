import { type Kept } from './event';
import type { Said } from './store';
export type Held = Kept & {
    said: Said[];
};
export declare const KEY = "mind.v1";
export declare const parsed: (raw: string | null) => Held;
/** Changes with every change of what lasts; empty when nothing was told. */
export declare const mindSign: () => string;
/** Everything told that lasts. */
export declare function lastingHeld(): Held;
/** Writes the pages that changed. Whether anything did. */
export declare function keepLasting(k: Held): boolean;
/** What an earlier version kept as one text is in the pages for good: that text goes. */
export declare function pagesOnly(): Promise<void>;
/** Every page's text, for a look through what is kept (forget-told.ts). One put aside that holds what was forgotten can't be put right: it goes. */
export declare function mindTexts(holds: (raw: string) => boolean): string[];
/** Everything told goes. */
export declare function dropMind(): void;
