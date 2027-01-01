import type { Sources } from '../chat-types';
import type { Thought } from './judge';
/** The part of a message a reader took in: words are taken off its two ends for as long as he still finds the same in it. What he passed over on either side he has not understood (judge.ts understood). `read` only looks: it is asked again and again. */
export declare function taken(text: string, read: (part: string) => unknown): Promise<string>;
/** What every tool here works out from the message alone, each a thought for the judge; none when it is no such question. `keep`: what a next sum goes on from ("double it") is kept when the sum is said. */
export declare function workings(raw: string, src: Pick<Sources, 'now' | 'why'>, keep?: boolean): Promise<Thought[]>;
