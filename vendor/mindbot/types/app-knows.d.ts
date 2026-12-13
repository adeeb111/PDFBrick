import { type Knows, type Said } from './host';
import type { Doc } from './find';
import type { Meaning } from './meaning';
export type { Knows, Said };
export declare const aboutApp: (q: string) => boolean;
export declare const askApp: (q: string, k: Knows, extra?: Doc[], m?: Meaning | null) => Promise<Said | null>;
