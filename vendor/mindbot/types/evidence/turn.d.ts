import type { Reply } from '../chat-types';
import type { Doc } from '../find';
import { type Line } from './lines';
import { type Ranked } from './rank';
import { answers } from './values';
export declare const OTHER_KIND: RegExp;
export interface Given {
    docs: Doc[];
    now: Date;
    meaning: import('../meaning').Meaning | null;
    note: (s: string) => void; /** hears what the reading model pointed at, sure or not */
    pointed?: (v: string) => void; /** every file's lines, for a question over all of them */
    every?: () => Promise<Line[]>; /** files about a name, from a folder not all held */
    more?: (name: string) => Promise<Doc[]>;
}
export declare function evidence(text: string, before: Reply, g: Given): Promise<Reply | null>;
export { answers, type Ranked };
