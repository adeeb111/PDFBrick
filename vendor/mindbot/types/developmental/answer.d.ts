import { type FinderMind } from "./finder.js";
import { type Mind, type Words } from "./reader.js";
import { type SpeakerMind } from "./speaker.js";
export type Learned = {
    reader: Mind;
    finder: FinderMind;
    speaker: SpeakerMind;
};
export type Answer = {
    text: string;
    answer: string; /** how likely it is right */
    chance: number;
    because: string[];
};
export type Answerer = {
    answer(told: string[], ask: string): Answer; /** what a question names */
    names(ask: string): string[]; /** whether a sentence says something that can be followed: it puts things in an order, moves one, or says where one is */
    follows(said: string, on: boolean): "moves" | "orders" | "states" | false;
};
/** `least`: how sure it has to be; below that it says it does not know. */
export declare function answerer(k: Learned, W: Words & {
    opposites(w: string): string[];
}, least?: number): Answerer;
