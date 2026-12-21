import type { Reply } from '../chat-types.js';
import type { Shell } from '../host.js';
export { pathKey, samePath, inFolder, inFolders } from '../paths.js';
export type { Reply, Cite } from '../chat-types.js';
export type { Shell, ShellRun, ShellTool, ShellInput } from '../host.js';
export type { Investigation, Step, Evidence } from '../investigate.js';
/** The shell line for a command and its inputs (the one the planner writes): `name --input value`, positional ones bare. */
export { commandLine } from '../investigate.js';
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
    /** The tool's own MCP hints, sent as they are (readOnlyHint follows `needs` unless said). */
    annotations?: {
        readOnlyHint?: boolean;
        destructiveHint?: boolean;
        idempotentHint?: boolean;
        openWorldHint?: boolean;
    };
    /** JSON Schema of `data`, sent as outputSchema: an agent then gets `data` as structuredContent. */
    output?: Record<string, unknown>;
    /** What one call will do, in the person's words, for the yes ("Compress (high) invoice.pdf, a new file beside it"). */
    describe?: (args: Record<string, unknown>) => string;
}
/** A prompt an agent may offer the person (MCP prompts): its words, made from its arguments. */
export interface DoorPrompt {
    name: string;
    title?: string;
    description: string;
    arguments?: {
        name: string;
        description?: string;
        required?: boolean;
    }[];
    get(args: Record<string, string>): {
        description?: string;
        text: string;
    } | Promise<{
        description?: string;
        text: string;
    }>;
}
/** What an agent may read by address (MCP resources): fixed ones listed, and templates for the rest. */
export interface DoorResources {
    list(): Promise<{
        uri: string;
        name: string;
        title?: string;
        description?: string;
        mimeType?: string;
    }[]>;
    templates?: {
        uriTemplate: string;
        name: string;
        title?: string;
        description?: string;
        mimeType?: string;
    }[];
    /** The resource's text, or null when there is no such one (or it is outside what agents may use). */
    read(uri: string): Promise<{
        text: string;
        mimeType?: string;
    } | null>;
}
/** The app's state for an agent: whether answers are ready, and how far the reading of its files is. */
export interface DoorStatus {
    ready: boolean;
    reading?: {
        done: number;
        total: number;
    } | null;
    runs?: number;
    note?: string;
}
/** A file an agent may use, as list_files gives it. */
export interface DoorFile {
    name: string;
    path: string;
    type?: string;
    size?: number;
    pages?: number;
    modified?: number;
    text?: boolean;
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
    /** The app's shell, the same hooks as Host.run and Host.catalog: with it the door has `investigate {goal, target?,
     *  depth?}`, the tool planner (investigate.ts) over the app's own commands. Looks and traffic run (traffic within
     *  the app's allowance: its refusal is passed on); each act waits for the person's yes on this PC (`confirm`, with
     *  the exact command line), and in Look none runs. */
    shell?: Shell;
    /** The person's yes for a tool that acts (shown by the app); no yes, nothing runs. Without it, acting is refused.
     *  `said`: what the call will do (the tool's describe, else its title and the files named). */
    confirm?: (tool: DoorTool, args: Record<string, unknown>, said: string, /** the whole line to show for the yes, in the door's words ("An AI agent asks to run this in PDFBrick's shell: config set theme dark") */ line: string) => Promise<boolean>;
    /** The app's own words for agents (what it is, which tool for what), after the door's own lines. Made on each
     *  initialize, with the level and the folders now. */
    instructions?: string | ((now: {
        level: 'look' | 'act';
        folders?: string[];
    }) => string);
    /** The ask tool's description, in the app's words (the door adds the line on data). */
    askDescription?: string;
    /** True only when the app answers on this PC with nothing sent anywhere: then "offline" is said to agents. */
    offline?: boolean;
    /** A status tool: ready, and how far the reading of the files is. */
    status?: () => Promise<DoorStatus>;
    /** A list_files tool: the files agents may use (kept to `folders` here too). */
    files?: (o: {
        words?: string;
        folder?: string;
        type?: string;
        limit: number;
    }) => Promise<DoorFile[]>;
    prompts?: DoorPrompt[];
    resources?: DoorResources;
    /** Sends a line to the agent unasked (a change of the tool list): with it, listChanged is said. */
    notify?: (line: string) => void;
    /** Calls a minute (60 unless said) and how long one may take (120 s unless said). */
    perMinute?: number;
    timeoutMs?: number;
    /** Told after each call, for the app's "last asked" line (the tool's name only, never what was asked). */
    heard?: (tool: string, ok: boolean) => void;
    now?: () => number;
    /** Where the person opens the door and allows acting, in the app's words ("Settings, General, AI assistants"). Default
     *  "Settings, Agentic AI". */
    where?: string;
    /** What the app answers from, for the agent ("the person's own files", the default; "this PC's network and its
     *  measurements"). */
    from?: string;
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
    /** Tells the agent the tool list changed (the level or the app's tools): through `notify`. */
    toolsChanged(): void;
}
/** What to put in each AI app's settings to reach the door: Claude Desktop, VS Code, Cursor and Claude Code (its
 *  command line, and its .mcp.json), with where it goes. */
export declare function setupSnippets(o: {
    name: string;
    command: string;
    args?: string[];
}): {
    app: string;
    file: string;
    json: string;
}[];
/** The `ask` tool's answer: the reply, then each source as file, page and the line it rests on. */
export declare function askResult(r: Reply): {
    text: string;
    data: unknown;
};
/** An app's sources kept to some folders, for an agent's question: the files listed, the workbooks and what may be
 *  read are only those inside them (by inFolders: any way of writing a path). An item with no path is not a file
 *  and cannot be shown to be inside, so it is left out. The rest of the sources as they are. */
export declare function keptToFolders<S extends {
    docs?: () => Promise<{
        path?: string;
    }[]>;
    books?: (text: string) => Promise<{
        path?: string;
    }[]>;
    read?: (path: string) => Promise<Uint8Array>;
}>(src: S, folders: readonly string[]): S;
export declare function createDoor(o: DoorOptions): Door;
