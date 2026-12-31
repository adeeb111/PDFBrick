import type { Pages } from './stages/scholar.js';
import type { Doc } from './find';
/** Learns across every studied file what is not yet learned from them. True when all of it is done. */
export declare function learnAcross(pages: Pages, docs: Doc[], go: () => Promise<boolean>): Promise<boolean>;
