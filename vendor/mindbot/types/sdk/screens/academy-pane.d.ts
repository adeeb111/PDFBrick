import type { MindBot } from '../../index.js';
export interface AcademyPane {
    draw(): Promise<void>;
}
export declare function academyPane(o: {
    el: HTMLElement;
    bot: Promise<MindBot>;
    shown: () => boolean;
    subjects?: (s: string) => boolean; /** the face of who studies */
    face?: (busy: boolean) => string; /** study goes on while the app is idle */
    background: () => boolean;
    setBackground: (on: boolean) => void;
    studying: (on: boolean) => void; /** why study waits or goes on, in the host's words */
    note?: () => string; /** subjects the person put first (the SDK's tabs) */
    first?: () => string[];
    setFirst?: (subjects: string[]) => void;
}): AcademyPane;
