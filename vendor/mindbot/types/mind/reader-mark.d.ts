export declare function readerMark(b: Uint8Array): string;
/** The places of a file of that length the mark is made of, for whoever reads it a piece at a time. */
export declare function spotsOf(length: number): {
    from: number;
    n: number;
}[];
export declare function markOf(length: number, spots: readonly Uint8Array[]): string;
