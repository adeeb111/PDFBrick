/** A module that holds things in memory between turns registers how to let them go when the namespace changes. */
export declare const onSpace: (reset: () => void, holds?: 'text') => (() => void);
export declare const nsOf: (name: string) => string;
/** The key prefix for a namespace, by its other name. */
export declare const spaceName: (name: string) => string;
/** The current namespace's name as given (space() is that name written as a prefix). */
export declare const spaceGiven: () => string;
export declare const setSpace: (name: string) => void;
/** The prefix a name's keys were kept under before audit MB-A22, when it differs from today's; null when it doesn't. */
export declare const oldPrefixOf: (name: string) => string | null;
/** Whether an old prefix may have been shared by two names, so its keys can't be given to either. */
export declare const sharedOldPrefix: (prefix: string) => boolean;
/** The old prefixes whose keys wait in quarantine in the current store (each could have been one of two names). */
export declare function quarantined(): string[];
/** Gives what waits in quarantine under an old prefix to one name, the app's or the person's decision: its keys move
 *  under that name, never over a key it already has. */
export declare function claimQuarantined(oldPrefix: string, name: string): number;
export declare const space: () => string;
export declare class Revoked extends Error {
    constructor();
}
/** Sets (or clears) the signal of the turn that holds the line. */
export declare const authorize: (signal: AbortSignal | undefined) => void;
/** Throws when the turn that holds the line was stopped. Long loops call it between steps. */
export declare const checkpoint: () => void;
/** The signal of the turn that holds the line, for work that can be told to stop (a host call, a worker). */
export declare const turnSignal: () => AbortSignal | undefined;
/** Lets go of everything modules hold in memory for the namespace, as a change of namespace does (forget.ts, after
 *  what the namespace kept was cleared). Each reset runs even when another fails. */
export declare const letGo: () => void;
interface Kept {
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
    removeItem(k: string): void; /** all of them, or those that begin so: a store finds these without going through the rest */
    keys(prefix?: string): string[];
    clear(): void;
}
/** Where an app keeps what MindBot keeps until forgotten, instead of the browser's localStorage: for a Node host, a
 *  file on disk (src/node.ts sqliteStorage), so long-term memory does not sit in RAM. `keys(prefix)` lists the keys
 *  that start with prefix. */
export interface KeptStore {
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
    removeItem(k: string): void;
    keys(prefix: string): string[];
    /** Runs several writes as one: all land or none (a SQLite transaction). Optional; batched.ts uses it for a flush. */
    atomic?(writes: () => void): void;
    /** Gives back the disk space of what was deleted, when there is enough of it; how many bytes. Asked in a quiet spell. */
    compact?(): number;
}
type Backing = Storage | KeptStore;
/** Sets the store the current MindBot keeps things in (index.ts, at the start of each of its turns). */
/** The store set now (undefined: localStorage), so a step can put it back after working in another. */
export declare const currentStore: () => KeptStore | undefined;
export declare const setStore: (store: KeptStore | undefined, keepSession?: boolean, aside?: boolean) => void;
export declare const readFailed: () => boolean;
export declare const clearReadFailed: () => void;
/** Notes a read that failed (memory.ts, reading a part around another check). */
export declare const markReadFailed: () => void;
export interface Within {
    inside(path: string): boolean;
    given(key: string, value: string | null, talk?: boolean): string | null;
}
/** The limit the turn that holds the line is under, if any: every store a turn reads gives through it. */
export declare const within: () => Within | undefined;
/** Sets the limit, or ends it: what it was. What modules hold was read under the other, so it goes. */
export declare const limitTo: (w: Within | undefined) => Within | undefined;
/** Holds a turn to looking, or ends that: what it was. */
export declare const looksOnly: (on: boolean) => boolean;
/** Lets nothing of this turn into what is kept beyond its talk, or ends that: what it was. */
export declare const forTalkOnly: (on: boolean) => boolean;
/** Holds the turn's writes (1), or ends the hold (0): what it was (0 none, 1 held, 2 a write let go). */
export declare const hold: (h?: number) => number;
export interface Draft {
    on?: Draft;
    writes: Map<Backing, Map<string, string | null>>; /** it is seen, and what others write goes past it */
    laid?: true;
    then: readonly unknown[];
}
/** What a module notes while a message is read, for later in the same turn: it belongs to the draft it was noted in. */
export declare const turnState: <S>(get: () => S, set: (v: S) => void) => void;
/** Whether what is written now is only a draft. */
export declare const drafting: () => boolean;
/** Does work that only reads: what it would write is handed back beside what it found, and nothing of it is written. */
export declare function drafted<T>(work: () => Promise<T>): Promise<{
    is: T;
    draft: Draft;
}>;
/** What was drafted until now is let go; what is found out from here on is not. */
export declare const unwrite: () => void;
/** Writes a draft, to where whoever calls this writes. */
export declare function commit(d: Draft): void;
/** One round of asking: a draft laid down in it is seen by all who are asked after, until the round is over. */
export declare function round<T>(work: () => Promise<T>): Promise<T>;
/** Lays a draft over the stores for the rest of the round; outside of one, nothing. */
export declare const lay: (d: Draft) => void;
/** Work that is not of the message read now, what an earlier version kept is read in, is written at once also while a draft is open. */
export declare function pastDraft<T>(work: () => Promise<T> | T): Promise<T>;
/** A store that does not go through here (fact-pages.ts), seen with the drafts over it; only the keys that `mine` names. */
export declare const withDraft: (s: Kept, mine: (k: string) => boolean) => Kept;
/** Kept until forgotten (the store the app gave, or the browser's localStorage, under this namespace). */
export declare const local: Kept;
export declare const setTalk: (name: string) => void;
/** Which conversation is open: this memory's, and the chat in it. */
export declare const conversation: () => string;
export declare const session: Kept;
/** Every conversation of this memory, not only the one open now, key by key as it is kept: for a forget that reaches them all (forget-told.ts). */
export declare const everyTalk: {
    keys: () => string[];
    getItem: (k: string) => string | null;
    setItem: (k: string, v: string) => void;
    removeItem: (k: string) => void;
};
/** Kept until forgotten, always under one named namespace, whichever namespace is current. For work that runs
 *  between turns (indexing in the background), when another MindBot may have set its own namespace meanwhile.
 *  `store`: that MindBot's own store, when its app gave one. */
export declare const localIn: (name: string, store?: KeptStore, between?: boolean) => Kept;
/** As localIn, for a namespace already written as a prefix (space(), spaceName()): it is not written out again, since
 *  "~" is escaped too and a prefix written twice is another namespace. */
export declare const localAt: (prefix: string, store?: KeptStore) => Kept;
export type { Kept };
