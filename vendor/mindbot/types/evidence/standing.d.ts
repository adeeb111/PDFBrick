import type { Reply } from '../chat-types';
import { LABEL_ASKED, type Ask } from './ask';
export { LABEL_ASKED };
/** The header of a message: who, to whom, when, about what. */
export declare const HEADING: RegExp;
export declare const needsAll: (a: Ask) => boolean;
/** How a reply made before stands: it answers ("good"), it gave up, or it says something of another kind than was asked. */
export type Standing = 'good' | 'gave up' | 'unfit';
export declare function standing(r: Reply, a: Ask): Standing;
/** Every line with a name in it, where one thing was asked ("which river is it on"): no answer yet. */
export declare const onlyLists: (r: Reply, a: Ask) => boolean;
/** A passage of several sentences given whole, where one value was asked for: the sentence that says it is still to be picked out. */
export declare const wholePassage: (r: Reply, a: Ask) => boolean;
