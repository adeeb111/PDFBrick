import { RelGraph } from './relgraph';
type Graph = RelGraph;
/** The family in what you told: every sentence read for who is whose. */
export declare function familyOf(sentences: string[]): Graph;
export interface Kin {
    sure: string[];
    maybe: {
        who: string;
        why: string;
    }[];
}
/** Everyone who is `x`'s <word> (keys): `sure` follows from what you said; `maybe` might be, and says why not sure. */
export declare function kinOf(g: Graph, x: string, word: string): Kin;
/** An answer about family from what you told, or null when the question is not about family. */
export declare function kinAnswer(question: string, told: string[]): {
    text: string;
    why: string;
} | null;
/** Every sentence you told, from each store of told knowledge (said.ts, notes in voice.ts, lessons.ts). */
export declare function toldSentences(): Promise<string[]>;
/** Whether a question may be about family (cheap, before the stores are read). */
export declare const kinAsked: (q: string) => boolean;
export {};
