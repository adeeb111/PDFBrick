export declare const worthOf: (parts: readonly number[]) => number;
/** What stands against each reading: another answer counts by how much of the question its own sentence says, and how near that is, beside this one's. "Eight", said
 *  clearly of something else, is no reason to doubt "5,000". `signs`: those above, of every reading; `alike`: whether two gave the same answer. */
export declare function rivals(signs: readonly (readonly number[])[], alike: (i: number, j: number) => boolean): number[][];
/** A yes or a no is weighed as above; every other answer by small nets learned from questions of many kinds (how many, when, what for, ...), since a sign does not count
    the same for each. */
export declare const trustOf: (signs: readonly number[], yesNo: boolean) => number;
