import type { Sources } from '../chat-types';
import type { Gate } from './one';
import { type Thought } from './judge';
/** What each way of reading less finds, all of it for the judge; asked as part of the place `files` (places.ts). */
export declare function narrowed(g: Gate, src: Sources): Promise<Thought[]>;
