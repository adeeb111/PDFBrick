import type { Sources } from './chat-types';
export declare function indexedFiles(src: Sources): Promise<number>;
/** The folder index for one turn: the same thing asked of it by many readers is looked up once. What fails is asked again. */
export declare function indexOnce<T extends object>(ix: T): T;
/** The turn's sources, each read once, under the one wait, with secrets hidden before anything reads them. */
export declare function guarded(src: Sources, text?: string): Sources;
