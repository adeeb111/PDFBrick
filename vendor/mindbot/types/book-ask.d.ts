import { type AskBook, type BookReply } from './host';
export type { AskBook, BookReply };
export declare const isBook: (name: string) => boolean;
export declare const readBook: (name: string, bytes: Uint8Array) => unknown[];
export declare const askBooks: (q: string, books: AskBook[], o: {
    now?: Date | number;
    ask?: unknown;
    note: (s: string) => void;
}) => Promise<BookReply | null>;
