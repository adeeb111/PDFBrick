import { type AskMode } from '../ui-model.js';
export interface ModePick {
    mode(): AskMode;
    set(mode: AskMode): void;
}
export declare function modePick(at: HTMLElement, change: (mode: AskMode) => void, first?: AskMode): ModePick;
