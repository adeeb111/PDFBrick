/** Whether an input takes an angle, by its name and what is said of it, or by its choices. */
export declare const takesAngle: (name: string, what?: string, choices?: readonly unknown[]) => boolean;
/** Has a message heard before an input that takes an angle is filled (the readers below can't wait). */
export declare const readyAngle: (text: string, inputs: readonly {
    name: string;
    what?: string;
    choices?: readonly unknown[];
}[]) => Promise<void>;
/** The degrees said, clockwise, 0 to 359; null when none are. A bare number ("by 90") counts, a page's number does not. */
export declare function angleSaid(text: string): number | null;
/** The one of these choices that is the angle said (270 and -90 are the same turn); null when none is. */
export declare const angleOf: <T>(text: string, choices: readonly T[]) => T | null;
