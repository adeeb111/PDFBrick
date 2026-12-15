import type { Doc } from '../find';
import type { Reply } from '../chat';
import { type QPlan } from './read';
/** The plan's answer, worked out on these files; null when no file has the facts it needs. */
export declare function runQPlan(p: QPlan, docs: Doc[], note?: (s: string) => void): Reply | null;
