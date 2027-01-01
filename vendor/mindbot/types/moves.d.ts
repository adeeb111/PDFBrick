export type Move = {
    key: 'react_awe' | 'handoff' | 'nudge' | 'laugh' | 'insulted' | 'vent' | 'listen' | 'loss' | 'receiving' | 'recall_none';
} | {
    key: 'good_news' | 'setback' | 'plan' | 'listen_echo' | 'recall';
    v: string;
};
/** "I got the job" said back as "you got the job": the person's words, turned to face them. */
export declare function turned(s: string): string;
export declare const keepPeople: () => 'ask' | 'always' | 'never' | undefined;
export declare const setKeepPeople: (v: 'ask' | 'always' | 'never') => void;
export declare const askToKeep: (text: string) => void;
/** What Ask asked to remember in the last 5 minutes, waiting for yes or no. */
export declare const pendingKeep: () => string | null;
export declare const clearKeep: () => void;
export declare const stopListening: () => void;
/** The move a message makes, or null when it is a question for the files (or nothing this reads). `raw` is the
 *  message as typed (names keep their capitals); `lastKind` is the kind of Ask's reply before it. */
export declare function moveOf(text: string, raw: string, opts: {
    techy: boolean;
    lastKind?: string;
    prev?: string;
    now?: number; /** the message is a thanks, a bye, a "never mind" (intent.ts): not a thing to listen to */
    chat?: boolean;
}): Move | null;
/** The same as it is read: `does` is what it sets for the messages after it, done when its line is the one said. */
export declare function moveRead(text: string, raw: string, opts: Parameters<typeof moveOf>[2]): {
    move: Move;
    does?: () => void;
} | null;
