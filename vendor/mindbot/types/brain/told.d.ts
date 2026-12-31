import type { Source } from './form';
/** Whether anything was told at all: quick, reads nothing big. */
export declare function anyTold(): Promise<boolean>;
/** What the person told, was corrected on or taught. */
export declare function told(): Source;
