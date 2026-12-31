import type { Fact, Find, Turn } from './form';
import type { Piece } from '../mind/event';
export declare function byModel(q: string, names: readonly string[], f: Find, times: readonly Piece[], t: Turn): Promise<Fact[]>;
