import type { Sources } from '../chat-types';
import type { Place } from './one';
import { type Thought } from './judge';
/** What each reader of what was told makes of a question, all of them: what the memory of the talk makes of it, the amounts told, what only the person could have told, the rules that were taught, a story followed, who is whose, the plan carried
 *  out over what was told, all that is told of a name, an answer taught for the question, what a situation comes to, the notes that were asked to be kept. Each says of itself how far it goes; which of them is said is for the judge. */
export declare function recalled(text: string, src: Sources, first?: Thought): Promise<Thought[]>;
/** Everybody who knows something of what was told is asked, and all of it is handed in. */
export declare const memory: Place;
