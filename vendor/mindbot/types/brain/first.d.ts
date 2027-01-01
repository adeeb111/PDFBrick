import type { Reply, Sources } from '../chat-types';
import type { Plan } from './form';
import type { Thought } from './judge';
/** `is`: whether a plan is of this kind. `none`: what is said when nothing known answers it; without it the turn goes on. */
export interface Kind {
    name: string;
    is(plan: Plan): boolean; /** only what the person told may answer it here */
    told?: true; /** nobody but the person can say it: nothing else is asked when they have not */
    only?(plan: Plan): boolean; /** the reply is given */
    said?(plan: Plan, text: string): Promise<void>;
    none?(plan: Plan, src: Sources): Promise<Reply | null>;
}
/** Whether a question is about the person and theirs, which the brain answers: then no older reader does. */
export declare const aboutYours: (text: string, src: Sources) => Promise<boolean>;
/** What is said to a question of a kind of the brain's that nothing answered. */
export declare function brainNone(text: string, src: Sources): Promise<Reply | null>;
/** What nobody but the person can say ("what is my name"), as a thought for the gate: that it was never told. Null for every other question. */
export declare function onlyTheirs(text: string, src: Sources): Promise<Thought | null>;
/** What was just asked and answered of the person: what "no, it's green" puts right. */
export declare function asked(plan: Plan, text: string): Promise<void>;
