import type { Doc } from '../find';
import type { Reply } from '../chat';
import { type QPlan } from './read';
export declare function runQPlan(p: QPlan, docs: Doc[], note?: (s: string) => void): Reply | null;
