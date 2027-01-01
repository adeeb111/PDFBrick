import type { Sources } from '../chat-types';
import type { Source } from './form';
import { type Kind } from '../ontology';
/** How a value was found. */
export type Way = 'row' | 'saved' | 'label' | 'other' | 'said' | 'address' | 'prose' | 'mine' | 'is' | 'passage' | 'app';
/** How often each way gives the right value, as tests/brain/files.test.ts measures it on invented files and those of tests/fixtures (right of
 *  given, by the rule of succession: (right + 1) / (given + 2)). TO BE MEASURED AGAIN when a reader below changes. */
export declare const SURE: Record<Way, number>;
export declare const SMALL: RegExp;
export declare const kindSaid: (s: string) => Kind | undefined;
export declare const whole1: (id: string) => RegExp;
/** A word that says only that a number follows, not of what. */
export declare const NUMBER: RegExp;
/** Whether a question asks what something is for or about, by the grammar: that is asked of what a paper says, never which papers there are. */
export declare function whatFor(q: string, now: Date): Promise<boolean>;
/** The files as a source. Made for one turn: what it opens is kept for that turn. */
export declare function files(src: Sources): Source;
/** What the app reads of its own data, by its shell's commands that only look (host.ts Shell): no act and no traffic from a question. */
export declare function app(src: Sources): Source;
