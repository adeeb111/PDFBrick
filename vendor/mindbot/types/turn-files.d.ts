import type { Sources } from './chat-types';
export declare function indexedFiles(src: Sources): Promise<number>;
/** The turn's sources, each read once, under the one wait, with secrets hidden before anything reads them. */
export declare function guarded(src: Sources, text?: string): Sources;
