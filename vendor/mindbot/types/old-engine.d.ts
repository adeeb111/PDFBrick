import type { Kept } from './space';
/** `space`: whose memory; `kept`: where the app keeps it; `pages`: where the fact table is (fact-pages.ts). Every part is tried; throws when one would not go. */
export declare function dropOldEngine(space: string, kept: Pick<Kept, 'getItem' | 'removeItem'>, pages: Kept): Promise<void>;
