import type { Reply } from '../chat-types';
export interface Step {
    text: string; /** a path or an address the app knows how to show */
    picture?: string;
    warning?: string;
    tools?: string[];
}
export interface Guide {
    id: string;
    title: string;
    tools: string[];
    steps: Step[]; /** read before the first step */
    warning?: string;
}
/** Where somebody is: `at` counts from 0; at the number of steps it is done. */
export interface Place {
    guide: string;
    at: number;
}
export interface Shown {
    title: string; /** from 1 */
    step: number;
    steps: number; /** short enough for a small screen */
    text: string; /** the rest of a long step */
    more?: string;
    picture?: string;
    warning?: string; /** what this step needs; at the first step, all the guide needs */
    tools: string[];
    done: boolean;
    can: {
        next: boolean;
        back: boolean;
    };
}
/** A written guide as steps: a title, "Tools: …", numbered steps, and under a step its "Warning: …" and picture. Null when it has no numbered steps. */
export declare function guideFrom(text: string, id: string, title?: string): Guide | null;
/** A chat reply that is steps, as a guide; null for any other. */
export declare const guideOf: (r: Reply, id: string) => Guide | null;
export declare const begin: (g: Guide) => Place;
/** What to show now. */
export declare function show(g: Guide, p: Place): Shown;
/** Where a message or a button ("next", "back", "resume", "step 4") leads; null when it is about something else, so the chat answers it. */
export declare function move(g: Guide, p: Place, said: string): Place | null;
