import type { IconName } from './icons.js';
/** A kind of file (bot.learned()), one and many. */
export declare const KIND: Record<string, [string, string]>;
export declare const FACE: Record<string, IconName>;
export declare const subjectFace: (id: string) => IconName;
/** "just now", "5 min ago", "today, 3:40 PM", "yesterday", "Dec 3"; ahead of now: "tomorrow", "in 4 days". */
export declare function whenSaid(at: number, now?: number): string;
