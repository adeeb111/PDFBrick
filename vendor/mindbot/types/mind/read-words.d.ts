export type Piece = {
    id: number;
    from: number;
    to: number;
};
export type Cutter = {
    cls: number;
    sep: number;
    pieces(text: string): Piece[];
};
export declare function ready(words: readonly string[], scores: Float32Array): Cutter;
/** The same for the finder: small letters, no accents, the longest piece that fits first (BERT's WordPiece). */
export declare function readyPlain(words: readonly string[]): Cutter;
