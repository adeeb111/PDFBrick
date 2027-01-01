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
/** A line as the reading model is given it, and as it is to be trained on it: the paper, then the line ("power oct: invoice, Tamarack Electric, Oct 2026: Amount due: $81.40"). */
export declare const toldOf: (l: Line, all: readonly Line[]) => string;
/** What the model points at in the lines nearest to the question, each with its paper, when it is of the kind asked; null when it is not, or there is no model. What it is not sure of is handed on as that. */
export declare function valueOf(a: Ask, rs: readonly Ranked[], lines: readonly Line[], W: Words, note: (s: string) => void, pointed?: (v: string) => void): Promise<Value | null>;
