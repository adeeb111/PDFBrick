import type { Kept } from './event';
import type { Said } from './store';
/** The text with its days as they are seen now; the same text when it was said today. */
export declare function asOf(text: string, at: number | undefined, now: Date): string;
/** Everything told, seen from now. */
export declare function seen(kept: Kept, said: readonly Said[], now: Date): Kept;
/** After a turn heard over what was seen: what nobody changed goes back to how it was kept. */
export declare function kept(after: Kept, before: Kept): Kept;
