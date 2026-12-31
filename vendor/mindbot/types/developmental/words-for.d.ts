import type { Words } from './reader.js';
export declare function base(w: string): string;
export declare function wordsFor(texts: string[]): Promise<Words & {
    opposites(w: string): string[];
}>;
