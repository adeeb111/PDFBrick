import type { Plan } from './form';
import { type Spoken } from './refer';
import { type Want } from '../evidence/ask';
/** `is` of a step whose words are the value itself: "today", "1500 dollars". */
export declare const ITSELF = "itself";
/** `is` of a step that asks what or who a thing is, and nothing more of it. */
export declare const WHAT_IT_IS = "is";
/** A find whose question no plan could take apart: what is asked is read off the question itself, by the grammar. */
export declare const AS_ASKED = "";
export declare const paper: (w: string) => boolean;
export declare const many: (w: string) => boolean;
export declare const headOf: (np: string) => string;
/** One step's question in the words its answer is told in: a birth place is told as where somebody was born, a country as what a place lies in.
 *  Asked as "the birth place of Mozart", no sentence that says it would be known for the answer. */
export declare function askStep(is: string, want: Want, name: string, kind?: string, does?: boolean): string;
export declare function wantOf(is: string): Want;
/** The plans a message can be read as, the likeliest first; none when it asks for no fact. */
export declare function planOf(text: string, talk: {
    last?: Spoken;
}, now: Date): Promise<Plan[]>;
