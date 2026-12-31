import type { Reply, Sources } from '../chat-types';
import type { Plan, Trust } from './form';
/** `is`: whether a plan is of this kind. `from`: whose word answers it here; when anybody else has a word on it too, the turn goes on to them. `none`: what is said when nothing known answers it; without it the turn goes on. */
export interface Kind {
    name: string;
    is(plan: Plan): boolean;
    from?: readonly Trust[]; /** only what the person told may answer it here */
    told?: true; /** nobody but the person can say it: nothing else is asked when they have not */
    only?(plan: Plan): boolean; /** the reply is given */
    said?(plan: Plan, text: string): Promise<void>;
    none?(plan: Plan, src: Sources): Promise<Reply | null>;
}
/** Whether a question is about the person and theirs, which the brain answers: then no older reader does. */
export declare const aboutYours: (text: string, src: Sources) => Promise<boolean>;
/** What is said to a question of a kind of the brain's that nothing answered. */
export declare function brainNone(text: string, src: Sources): Promise<Reply | null>;
/** The brain's reply to a question of a kind that is its own, or null when the question is of no such kind. */
export declare function brainFirst(text: string, src: Sources): Promise<Reply | null>;
