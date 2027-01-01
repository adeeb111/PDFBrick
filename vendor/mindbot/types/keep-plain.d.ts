import type { Reply } from './chat-types';
/** Keeps a plain sentence about you, or null when it isn't one to keep. */
export declare const keepPlain: (text: string) => Promise<Reply | null>;
/** The same as it is read, with nothing kept yet: what is called keeps it and says so. */
export declare function plainIn(text: string): Promise<(() => Reply) | null>;
