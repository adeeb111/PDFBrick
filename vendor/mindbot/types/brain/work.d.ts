import { type Answer, type Plan, type Source, type Turn } from './form';
import { type Value } from '../amounts/read';
type Told = {
    value: string;
    v?: Value;
};
/** Which of two values is more: 1, 0 or -1; or why that can't be said. */
export declare function compared(a: Told, b: Told, now: Date): number | string;
/** How far apart two values are; or why that can't be said. */
export declare function apart(a: Told, b: Told, now: Date): {
    text: string;
    v?: Value;
} | string;
/** Everything added up; different money is added apart. */
export declare function summed(xs: readonly Told[]): {
    text: string;
    v?: Value;
} | string;
/** The readings of a question carried out, the likeliest first, until one answers clearly. No answer after time ran out says for whom. */
export declare function think(plans: readonly Plan[], sources: readonly Source[], t: Turn): Promise<Answer>;
export {};
