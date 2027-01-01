import type { Sources } from '../chat-types';
import { type Sure } from './judge';
/** What it is, can do, costs and speaks; where the last answer came from; this machine. */
export declare function ofItself(t: string, src: Sources): Promise<Sure | null>;
