import type { Ask } from './ask';
import type { Line } from './lines';
import { type Ranked, type Words } from './rank';
/** `line`: where it was read; `text`: the sentence; `clear`: how far the model's answer stands above "it is not there". */
export interface Value {
    value: string;
    text: string;
    line: Line;
    clear: number; /** the model leans to "it is not there": only ever said as a guess */
    doubt?: true;
}
/** The name a sentence that opens with "she" or "it" speaks of: the one the sentences before it are about. */
export declare function whoBefore(l: Line, all: readonly Line[]): string;
/** One sentence of a line as it is read alone: with the name its "she" or "it" stands for. */
export declare function alone(l: Line, sentence: string, all: readonly Line[]): string;
/** What the model points at in the lines nearest to the question, when it is of the kind asked and clear; null when it is not, or there is no model. */
export declare function valueOf(a: Ask, rs: readonly Ranked[], lines: readonly Line[], W: Words, note: (s: string) => void, pointed?: (v: string) => void): Promise<Value | null>;
