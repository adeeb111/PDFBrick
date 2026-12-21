import type { Reply } from '../chat-types.js';
export { pathKey, samePath, inFolder, inFolders } from '../paths.js';
export type DoorAccess = 'off' | 'look' | 'act';
/** A tool the app adds. `needs: 'act'` for one that changes anything (a file written, a setting moved). */
export interface DoorTool {
    name: string;
    title: string;
    description: string;
    /** JSON Schema of its arguments */
    input: Record<string, unknown>;
    needs: 'look' | 'act';
    run(args: Record<string, unknown>, signal: AbortSignal): Promise<{
        text: string;
        ok?: boolean;
        data?: unknown;
    }>;
}
export interface DoorOptions {
    /** The app's name as agents see it ("pdfbrick"), its title and version. */
    name: string;
    title?: string;
    version: string;
    /** The level the person chose, read on every message: a change takes effect at once. */
    access: () => DoorAccess;
    /** Asks the app's MindBot, with the app's own sources (its folder index, what is open). `folders`: the ones agents may
     *  use, when the app keeps them to some: its sources are to be kept to them (keptToFolders). */
    ask?: (question: string, signal: AbortSignal, scope: {
        folders?: string[];
    }) => Promise<Reply>;
    /** The folders agents may use, read on every call (none given: all the app's own). An answer never cites a file
     *  outside them, however the app's sources were made. */
    folders?: () => string[];
    tools?: DoorTool[];
    /** The person's yes for a tool that acts (shown by the app); no yes, nothing runs. Without it, acting is refused. */
    confirm?: (tool: DoorTool, args: Record<string, unknown>) => Promise<boolean>;
    /** Calls a minute (60 unless said) and how long one may take (120 s unless said). */
    perMinute?: number;
    timeoutMs?: number;
    /** Told after each call, for the app's "last asked" line (the tool's name only, never what was asked). */
    heard?: (tool: string, ok: boolean) => void;
    now?: () => number;
}
export interface Door {
    /** The answer to one line from the agent, or null when none is due (a notification). Never throws. */
    handle(line: string): Promise<string | null>;
    /** The tools an agent may call at the level chosen now. */
    listed(): {
        name: string;
        title: string;
        description: string;
        needs: 'look' | 'act';
    }[];
}
/** The `ask` tool's answer: the reply, then each source as file, page and the line it rests on. */
export declare function askResult(r: Reply): {
    text: string;
    data: unknown;
};
/** An app's sources kept to some folders, for an agent's question: the files listed, the workbooks and what may be
 *  read are only those inside them (by inFolders: any way of writing a path). The rest of the sources as they are. */
export declare function keptToFolders<S extends {
    docs?: () => Promise<{
        path: string;
    }[]>;
    books?: (text: string) => Promise<{
        path: string;
    }[]>;
    read?: (path: string) => Promise<Uint8Array>;
}>(src: S, folders: readonly string[]): S;
export declare function createDoor(o: DoorOptions): Door;
