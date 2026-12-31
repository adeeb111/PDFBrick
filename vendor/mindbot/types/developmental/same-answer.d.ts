export type Parts = {
    denied: boolean;
    unsure: boolean;
    amount?: {
        n: string;
        unit: string;
    };
    name: string;
};
/** The parts of a short answer. */
export declare function partsOf(said: string): Parts;
/** Whether `got` answers just what `want` answers. A unit the wanted answer leaves out may be said ("3 people" for "3"),
    never another one, and none may be missing. */
export declare function sameAnswer(got: string, want: string): boolean;
