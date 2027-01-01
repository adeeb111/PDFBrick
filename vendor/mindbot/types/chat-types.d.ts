import type { Knows } from './app-knows';
import type { AskBook, BookReply } from './book-ask';
import type { State, Check } from './evidence';
import type { Meaning } from './meaning';
import type { Here } from './here';
import type { WorkStep, Kind, MeasuredFact, MeasuredLevel, Offer } from './host';
import type { Comparison } from './compare';
import type { Doc, Corpus } from './find';
export interface Cite {
    path: string;
    name: string;
    where: string; /** the number of the paper it is from, where the file holds several: what the judge holds against the number asked (brain/judge.ts) */
    no?: string; /** the file's opening lines (its title, number, sender): what each of its lines is about, for the checks on the reply */
    head?: string; /** the part of the file the line is in (its first 600 characters): what the answer rests on holds the names it holds, though the line itself doesn't name them */
    part?: string;
    page?: number; /** the file's version when it was cited */
    ver?: number; /** what the file is and holds ("Invoice · Acme Ltd · $3,100.00 · 4 Mar 2026") */
    facts?: string; /** the line the answer came from, to mark when the file opens */
    quote?: string; /** text a reader may not see on that page */
    hidden?: 'invisible' | 'white' | 'aimed';
}
export type Reply = ({
    kind: 'answer';
    text: string;
    cites: Cite[];
    from: 'model' | 'files';
    fixed: [string, string][];
    note?: string;
    state?: State;
    checks?: Check[];
    /** worked out in code from the files' facts, step by step (book/exec.ts): its numbers are checked by those steps, not by finding the question's words in a line */ worked?: string[];
    /** a question back (records.ts: which of several records is meant): not an answer, so no check of an answer applies to it */ asks?: true;
    /** how it is known (knowledge-first plan P3): read in a file, worked out across files, suspected (with its reasons and what would confirm it), or not known */ label?: 'known' | 'worked' | 'suspected' | 'unknown';
    /** the field asked, read from a record checked to be the one asked about (records.ts: who it is from, when, which field): the question's words for the record need not be in its line */ record?: true;
} | {
    kind: 'compare';
    cmp: Comparison;
}
/** an explanation, one step at a time (steps.ts): `shown` steps are on screen, Next shows one more */
 | {
    kind: 'steps';
    text: string;
    steps: string[];
    shown: number;
    cites: Cite[]; /** how far it can be trusted, as the answer it came from */
    state?: State;
} | {
    kind: 'multi';
    parts: {
        q: string;
        reply: Reply;
    }[];
} | {
    kind: 'none';
    text: string;
    addFolders?: boolean; /** nothing else can answer it (asked about files, none anywhere): no fallback is tried */
    final?: boolean; /** offer to choose a model */
    pickModel?: boolean;
    /** the files were not all searched, so the answer may be in them: still being read, too slow to load this time,
     *  or they could not be read. Not "no file fits": nothing is suggested to teach, and nothing says it isn't there */
    unread?: 'reading' | 'late' | 'broke';
} | {
    kind: 'files';
    text: string;
    files: Cite[]; /** how many fit, when more than are listed */
    total?: number;
} | {
    kind: 'plan';
    name: string;
    asked: string;
    steps: WorkStep[];
    labels: string[];
    files: Cite[];
    attached: boolean;
    questions: string[];
    notes: string[];
    fixed: [string, string][];
} | {
    kind: 'calc';
    formula: string;
    result: string; /** the money it is in, shown before the result ("$") */
    unit?: string; /** the unit it is in, shown after the result ("km") */
    in?: string; /** what the result rests on that is not exact */
    note?: string;
} | BookReply | {
    kind: 'sum'; /** said as a suspicion: what was billed, shown for what was paid */
    label?: 'suspected';
    totals: [string, number][];
    rows: (Cite & {
        amount: string;
    })[];
    without: Cite[]; /** the same invoice found again (another copy, or sent twice): counted once */
    twice?: Cite[]; /** added up what is still owed (balance lines), not what was billed */
    owed?: boolean; /** asked what is owed: files with no balance line, their total counted */
    noBalance?: Cite[]; /** invoices whose lines do not add up (quantity × price, or the lines against the subtotal) */
    mismatch?: (Cite & {
        why: string;
    })[];
} | {
    kind: 'taught';
    term: string;
    means: string;
    ok: boolean;
} | {
    kind: 'went';
    title: string;
    page: number;
} | {
    kind: 'summary';
    title: string;
    lines: {
        text: string;
        page: number;
    }[];
    from: 'model' | 'files';
    file: string; /** a file of your folders (not the open one), and where each line is in it */
    path?: string;
    at?: string[];
} | {
    kind: 'about';
    model: boolean;
    meaning: boolean; /** the model chosen, and whether text sent to it leaves this PC */
    name?: string;
    leaves?: boolean; /** what it is, in the host's words (Host.about), else MindBot's own: every screen can show it */
    text: string;
} | {
    kind: 'written';
    action: string;
    label: string;
    text: string;
    short: boolean;
    replace: boolean; /** numbers that differ from the text it came from ("1,500 → 1,600") */
    changed?: string;
} | {
    kind: 'hits';
    query: string;
    hits: {
        k: number;
        page: number;
        before: string;
        match: string;
        after: string;
    }[];
    total: number;
    file: string;
} | {
    kind: 'tools';
    tools: {
        id: string;
        label: string;
        about: string;
    }[];
} | {
    kind: 'say';
    text: string; /** what you told Ask, to take back with Undo: the card, and what it was before */
    undo?: {
        q: string; /** the chat it was said in */
        chat?: string;
        prev?: {
            a: string;
            year?: number;
        }; /** when the card this reply left was made (null: it took the card away), so Undo never takes back a newer change */
        at?: number | null;
    }; /** what this reply did, said where it is made: it listed what is kept, as asked, or carried out what the person set. Neither is a guess, a fact kept or an answer to weigh */
    did?: 'list' | 'order'; /** where it came from, when it is MindBot's built-in knowledge (a pack): shown with it */
    from?: string;
    /** looked up in the library: the articles gone through, the answer's own last, and how likely the answer is right (0 to 1) */ looked?: {
        articles: string[];
        sure: number;
    };
    /** read from this computer by the app just now (Host.measure): its private details are held like those of your
     *  files, said only when asked for that kind (or a kind the app says is not private, Host.notPrivate) */ measured?: true;
} | {
    kind: 'ranked'; /** set when the book's question names the ranking (search.ts, fail closed) */
    label?: 'worked' | 'suspected';
    op: import('./ontology').Op;
    basis?: 'paid' | 'billed'; /** files that do not say whether they were paid: left out of what was paid */
    unknown?: Cite[];
    least?: boolean; /** the plan, step by step, as it was carried out */
    steps: string[];
    rows: {
        label: string;
        value: number;
        currency: string;
        files: Cite[];
    }[];
} | {
    kind: 'shell';
    line: string;
    code: number;
    out: string;
    err: string;
} | {
    kind: 'noticed';
    id: string;
    rule: import('./notice').Rule;
    text: string;
    cites: Cite[]; /** what you said of it: useful, not useful, or its kind muted */
    done?: 'useful' | 'dull' | 'muted';
} | {
    kind: 'tips';
}
/** a change to one of the app's settings, by its shell's settings command (Host.run): shown as that command line, run
 *  only on the person's yes; the shell refuses a setting it keeps closed (one that opens an agent's door) */
 | {
    kind: 'setting';
    key: string;
    value: string;
    command: string;
    text: string;
} | {
    kind: 'learned';
    seen: number;
    names: {
        name: string;
        files: Cite[];
    }[];
    repeated: {
        line: string;
        files: number;
    }[];
}) & {
    language?: string;
    /** a short line before the reply: a greeting back, or a kind word when the question sounds frustrated */ lead?: string; /** the words asked about that none of the files has */
    lacks?: string[]; /** found, and not sure of it: the nearest line, said as a guess */
    guess?: true; /** two lines each say it, and not the same: both are shown */
    tied?: true; /** up to three short messages to send next with one tap (style.ts: nextSteps) */
    next?: string[]; /** the folder where Ask's words wait to be translated (shown with a button to open it) */
    langDir?: string; /** something the app can run next (Host.measure's offer): a button; the app runs it, and only when it is pressed */
    offer?: Offer;
    /** up to two next actions (Host.measure's offers; first is the main one): buttons, run only by the app when pressed */ offers?: Offer[];
    /** how bad a measured reply is: coloured on the lead and checked against fine words */ level?: MeasuredLevel;
    /** structured figures from Host.measure: shown as rows with small bars, never reworded or kept */ facts?: MeasuredFact[];
    /** files left out because MindBot could not tell whether they fit (unknown, or saying both ways): named, never counted */ unsure?: {
        files: Cite[];
        why: string;
    };
};
export interface Msg {
    id: string;
    who: 'me' | 'pb';
    at: number;
    text?: string;
    reply?: Reply;
    files?: string[]; /** how the reply was worked out, step by step, and how long it took */
    why?: string[];
    ms?: number; /** the model that was chosen when it was answered, and whether text sent to it leaves this PC */
    via?: {
        name: string;
        leaves: boolean;
    }; /** a word this question may teach (asked again in other words): offered, kept only on Yes */
    learned?: {
        term: string;
        means: string;
        kept?: boolean;
        declined?: boolean;
    };
}
export interface Sources {
    /** This message as it was meant, read once where its turn starts (typing.ts). */
    meant?: import('./typing').Meant;
    /** This message as it was typed, where every reader gets it in another form (canonical.ts): the memory of the talk hears it so, with its "now", "moved" and "is staying". */
    asTyped?: string;
    /** The problem this message tells of, for every step of its turn (measure-turn.ts): whether the app was asked to measure it, once. */
    /** what is said with this turn's reply, noted while the message was read; the judge says it, all at once (judge.ts aloud) */
    /** told once what the judge decided and why, for the replay of an answer (journey/RECORD.md, step `judged`); left out, nothing is made for it */ judged?: (j: import('./brain/judge').Judged) => void;
    spoken?: {
        typed: string; /** a hello or a thanks said back */
        front?: string; /** the language it is written in, not spoken yet */
        written?: {
            lead?: string;
            langDir?: string;
        }; /** asked to check again */
        again?: string; /** read the way the person confirmed one like it */
        confirmed?: string; /** only its first part was read */
        long?: true; /** the files were asked */
        looked?: true; /** what this turn kept, to take back with Undo; `has`: the reply carries one of its own */
        kept?: (has: boolean) => Promise<{
            q: string;
        } | null>;
    };
    trouble?: {
        asked?: true; /** nothing is known of it: said so, and never that it was taken in */
        unknown?: true;
    };
    /** Which conversation the message is in, for an app with several over one memory (a chat with each bot, a group): what one waits for or was last
     *  about never reaches another. None: the one conversation. */
    chat?: string;
    /** the sentences of this message an amount was kept from (src/amounts/), set by lanes/taught.ts */
    amounts?: string[];
    /** The folders whoever asks may use, and nothing of a file outside them, however it was kept (limit.ts). None said: all. */
    within?: readonly string[];
    /** Whether a source may not be used in this turn: forgotten (or its forget is still under way) in the MindBot's ledger, or outside `within`. Nothing
     *  learned from it answers, whichever store still holds it (index.ts sets it for each turn): who hands in what a file says asks this first. */
    refused?(path: string): boolean;
    /** The question pointed at the open file ("in this lease"): it is asked of that file and nothing else (in-view.ts). */
    pointedAt?: string;
    /** The open file, by name, when the others are asked for ("another lease with this tenant"). */
    apart?: string;
    /** The indexed files (Your files ▸ Folders). */
    docs(): Promise<Doc[]>;
    /** Every file, for what is asked about all of them (is there any file, which names the files hold, what was learned
     *  from them): with a folder index, docs() holds only the files near the message's words. Each file by its saved
     *  facts and the nearest whole, or every file whole with `whole`. Set by MindBot for each turn (chat.ts guarded);
     *  without an index it is docs(). */
    every?(o?: {
        whole?: boolean; /** each file by its saved facts only, none whole (names, kinds) */
        facts?: boolean;
    }): Promise<Doc[]>;
    /** The folder index on disk (folder-index.ts FolderIndex), beside or instead of docs(): a question loads only the
     *  files that may answer it (and every file only for a question about all of them, such as a sum of invoices),
     *  scored as if every file were loaded. */
    index?: {
        around(question: string, o?: {
            files?: number;
        }): Promise<{
            docs: Doc[];
            corpus: Corpus | null;
        }>;
        all(): Promise<Doc[]>;
        /** Every file as the facts saved when it was read (no text): a question about every file reads these, not every
         *  file. Without it, all() is read. */
        facts?(): Promise<Doc[]>;
        /** Files by path, loaded whole: the ones an answer about every file uses. */
        docs?(paths: string[]): Promise<Doc[]>;
        /** The files nearest to a question in meaning, given as the small meaning model's numbers (small-meaning.ts). */
        nearest?(q: Float32Array, n?: number): Promise<Doc[]>;
        /** How many files the index holds. Without it, all() is read once when a question finds nothing, to tell "none of
         *  your files fits" from "no folders are indexed". */
        size?(): number | Promise<number>;
        /** The files cut to keep the index in its space (their paths): an answer about every file is then not about every
         *  file, and says so. */
        cut?(): Promise<string[]>;
        /** The words of `words` that some indexed file has (a typed word that is a file's own is never "fixed"). */
        knows?(words: string[]): Promise<string[]>;
    };
    /** Files given with this message, if any. */
    attached: {
        name: string;
        bytes: Uint8Array;
    }[];
    kinds?: Partial<Record<Kind, number>>;
    /** A model may write answers and flows (both are checked): the one chosen in Settings ▸ Intelligence. */
    model: boolean;
    /** The model chosen, and whether text sent to it leaves this PC: said when asked "are you online?". */
    via?: {
        name: string;
        leaves: boolean;
    };
    /** The last few messages of this chat, so a model follows the conversation ("and the one before that?"). */
    before?: string;
    /** Ask's languages folder: writes the English words to translate there, and reads the translations back. */
    languages?: (template: string) => Promise<{
        dir: string;
        files: [string, string][];
    }>;
    /** Stops reading your folders and forgets what was read ("forget my files"); how many folders were let go. */
    forgetFiles?: () => Promise<number>;
    /** The folders being read, and how to let one go and forget what was read from it ("forget Downloads"). */
    folders?: () => string[];
    forgetFolder?: (folder: string) => Promise<number>;
    /** Looks for new or changed files in your folders now ("check my files"). */
    check?: () => void;
    /** How far the reading of your folders is, while it runs (null when the index is ready). */
    preparing?: () => {
        done: number;
        total: number;
    } | null;
    /** How long this turn waits for the files, in ms (chat.ts FILES_WAIT_MS unless set; createMindBot filesWaitMs sets
     *  it for every turn). Twice as long while preparing() says the files are still being read. */
    filesWaitMs?: number;
    /** The question asked just before, for a follow-up ("and the deposit?", "what about last year?"). */
    prev?: string;
    /** the kind of Ask's reply before this message ("wow" after an answer is about the answer) */
    lastKind?: string;
    /** Passages a model is given for one answer (6 unless said), and how long its answers are. */
    passages?: number;
    length?: 'short' | 'normal' | 'long';
    /** `stop`: aborted when the answer is no longer wanted (the wait ran out): the request is stopped, not left running. */
    ask?: (system: string, user: string, schema: object, stop?: AbortSignal) => Promise<string | null>;
    /** The steps of the last plan in this chat, for "also add page numbers". */
    last?: WorkStep[];
    /** The meaning model shipped with the app (null in the browser, or a build without it). */
    meaning?: Meaning | null;
    /** What PDFBrick knows besides your files: its own tools, how files work, Linux commands (packs.ts). */
    packs?: () => Promise<Doc[]>;
    /** PDFBrick's own documents and code, for questions about PDFBrick (app-knows.ts). */
    app?: () => Promise<Knows>;
    /** The workbooks a question may be about: the one open in Sheets, and indexed ones it names. */
    books?: (text: string) => Promise<AskBook[]>;
    /** A file's bytes, to look for text a reader cannot see before passages go to a model. */
    read?: (path: string) => Promise<Uint8Array>;
    /** The text of an attached PDF's pages. */
    pdfText?: (bytes: Uint8Array) => Promise<string[]>;
    /** The file open now, and the page being read (from 0): for "go to chapter 2", "summarize this chapter". */
    here?: Here & {
        current: number;
    };
    /** Where the steps of working out the reply are written, to show as "how I got this". */
    why?: string[];
    /** What the reading model pointed at in the files this turn, also where it was not sure enough to say it: a second reader that comes to the same makes it sure. */
    pointed?: string[];
    /** false: answer the text as one question (a part of a longer one). */
    whole?: boolean;
    /** Writes down how this message is answered, for an app that shows it (brain/record.ts); a new one for each message. It changes nothing of the answer. */
    record?: import('./brain/record').Recorder;
    /** The turn only looks: nothing it says is kept, changed or forgotten (a question from an AI agent). */
    looks?: boolean;
    /** Said as an order to do (the screen's Do mode, or @Do): read as one whatever its form, and nothing of it is kept. */
    doing?: boolean;
    /** How long to wait for the model (ms); 180 s unless said, as long as the app waits for a model on this PC. */
    wait?: number;
    /** Find in the open file (the reading bar's search): its hits, marked on the pages. */
    findHere?: (q: string) => Promise<{
        k: number;
        page: number;
        before: string;
        match: string;
        after: string;
    }[]>;
    /** The tools whose names fit (the search box's tool list). */
    tools?: (q: string) => {
        id: string;
        label: string;
        about: string;
    }[] | Promise<{
        id: string;
        label: string;
        about: string;
    }[]>;
    now?: Date;
}
