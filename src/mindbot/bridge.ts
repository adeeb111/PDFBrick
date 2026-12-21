// The bridge between MindBot (in its worker) and PDFBrick (the page): what MindBot may ask PDFBrick for. Every call is
// a read. Nothing here changes, writes, redacts, exports or deletes a file, runs a command, moves the view or forgets
// what PDFBrick keeps: the page answers only the names in READS (client.ts), and a worker cannot call PDFBrick's
// backend at all (it has no invoke key).
import type { Doc } from 'mindbot';
import type { Context, Understood } from '../agent/understand';
import type { AskBook, BookReply } from '../agent/book-ask';
import type { Said } from '../agent/app-knows';
import type { Hidden } from '../agent/hidden';

export interface Remote {
  /** the indexed files a question may be about (folder search: search/folders.ts and find.ts), at most `files` */
  around(question: string, files?: number): Promise<{ docs: Doc[] }>;
  /** every indexed file Ask reads: only for a question about all of them (a sum of invoices) */
  all(): Promise<Doc[]>;
  /** how many files Ask reads (MindBot says "Searched N files", and tells "none fits" from "none indexed" without all()) */
  size(): Promise<number>;
  /** every file Ask may read as the facts saved when it was read, no words (a question about every file: MB-15) */
  facts(): Promise<Doc[]>;
  /** the files an answer about every file uses, with their words (only files Ask may read) */
  docs(paths: string[]): Promise<Doc[]>;
  /** a line of the Terminal that only reads (one that changes something is refused here: it is run only on the
   *  person's press of a `run:` offer, ask-shell.ts) */
  look(command: string): Promise<import('./ask-shell').ShellRun>;
  /** the Terminal's commands as data (Host.catalog) */
  catalog(): Promise<import('../terminal/terminal').CatalogEntry[]>;
  /** what a whole line needs, as the Terminal reads it */
  needsOf(command: string): Promise<'look' | 'act'>;
  /** the tools whose names fit some words (the search box's tool list) */
  tools(q: string): Promise<{ id: string; label: string; about: string }[]>;
  /** what PDFBrick knows besides your files (packs.ts) */
  packs(): Promise<Doc[]>;
  askApp(q: string): Promise<Said | null>;
  understand(text: string, ctx: Context): Promise<Understood>;
  propose(text: string, ctx: Context): Promise<Understood & { from: 'memory' | 'model' | 'rules' }>;
  books(text: string): Promise<AskBook[]>;
  askBooks(q: string, books: AskBook[], o: { now?: number }): Promise<BookReply | null>;
  /** an indexed file's bytes (only one Ask may read), or the open file's ("open:…") */
  read(path: string): Promise<Uint8Array>;
  pdfText(bytes: Uint8Array): Promise<string[]>;
  hiddenPages(bytes: Uint8Array, pages: number[]): Promise<[number, Hidden][]>;
  /** a named file's facts (pages, size, signed, a form…), each with the words that ask for it: only a file Ask reads */
  fileFacts(path: string): Promise<{ name: string; asked: RegExp; said: string }[] | null>;
  /** the open file's page text and outline */
  hereText(page: number): Promise<string>;
  hereOutline(): Promise<unknown>;
  /** Find in the open file: the hits the reading bar already found for this question (it is not run again) */
  findHere(q: string): Promise<{ k: number; page: number; before: string; match: string; after: string }[]>;
}

/** The only calls the page answers. */
export const READS: readonly (keyof Remote)[] = ['around', 'all', 'size', 'facts', 'docs', 'look', 'catalog', 'needsOf', 'tools', 'packs', 'askApp', 'understand', 'propose', 'books', 'askBooks', 'read', 'pdfText', 'hiddenPages', 'fileFacts', 'hereText', 'hereOutline', 'findHere'];

/** What the page sends with a question: data only (the old engine's Sources without its functions). */
export interface Ask {
  text: string;
  attached: { name: string; bytes: Uint8Array }[];
  kinds?: Record<string, number>;
  before?: string;
  prev?: string;
  lastKind?: string;
  passages?: number;
  length?: 'short' | 'normal' | 'long';
  last?: { step: string; [k: string]: unknown }[];
  /** how far the reading of your folders is (null when ready), as it was when the question was asked */
  preparing?: { done: number; total: number } | null;
  /** the open file, without its functions (its text and outline come through hereText and hereOutline) */
  here?: { name: string; rev: string; pages: number; current: number };
  now?: number;
  /** said as an order to do (Do mode, @Do): MindBot reads it as one and keeps nothing of it */
  doing?: boolean;
}

/** One mistake MindBot's grammar check found: where it is in the text, what to write instead (when there is one clear
 *  fix), why, and whether the fix is right whatever the sentence means. */
export interface GrammarIssue { at: number; len: number; kind: string; said: string; fix?: string; why: string; sure: boolean }
/* messages between the page and the worker */
export type ToWorker =
  | { type: 'ask'; id: number; ask: Ask }
  | { type: 'reply'; id: number; ok: boolean; value?: unknown; error?: string }
  | { type: 'busy'; busy: boolean }
  | { type: 'forget'; id: number; path: string; words: string[]; /** after the check, the file may be read again (its version without the words) */ relearn?: boolean }
  | { type: 'relearn'; id: number; path: string }
  | { type: 'measure'; id: number }
  /* MindBot's answering parts loaded before the first question (bot.warm), when Ask opens with MindBot chosen */
  | { type: 'warm'; id: number }
  /* MindBot's Memory, shown in Ask's Memory window (mind-ui.ts): read it, change one thing kept, study a little */
  | { type: 'mind'; id: number }
  | { type: 'change'; id: number; change: import('mindbot').MindChange }
  | { type: 'study'; id: number }
  /* (Check grammar with no model: MindBot's offline check of English, by rules) */
  | { type: 'grammar'; id: number; text: string }
  /* MindBot's own Memory and Academy tabs (mindbot/ui) in Ask: one of BOT_CALLS on the worker's MindBot */
  | { type: 'bot'; id: number; method: BotCall; args: unknown[] };
/** What Ask's Memory and Academy tabs may call on the worker's MindBot: reading what it keeps, changing one thing the
 *  person changed there, and studying when asked. Nothing that reads files or answers. */
export const BOT_CALLS = ['mind', 'change', 'curriculum', 'learned', 'lesson', 'studying', 'study', 'pauseStudy', 'resumeStudy', 'name'] as const;
export type BotCall = typeof BOT_CALLS[number];
export type FromWorker =
  | { type: 'answered'; id: number; reply: unknown; why: string[]; ms: number; heapMB?: number }
  | { type: 'call'; id: number; name: string; args: unknown[] }
  | { type: 'forgot'; id: number; report: unknown }
  | { type: 'relearned'; id: number }
  | { type: 'measured'; id: number; info: unknown }
  | { type: 'warmed'; id: number; ms: number }
  | { type: 'mindView'; id: number; view: MindView }
  | { type: 'changed'; id: number; ok: boolean }
  | { type: 'studied'; id: number; slices: number }
  | { type: 'grammared'; id: number; issues: GrammarIssue[]; fixed: string }
  | { type: 'botDone'; id: number; value: unknown }
  | { type: 'failed'; id: number; error: string };

/** What Ask's Memory window shows of MindBot: everything comes from MindBot itself. */
export interface MindView {
  mind: import('mindbot').Mind;
  mode: { mode: string; budgetMb: number };
  memory: { estimateMB: number; ceilingMB: number };
  machine: { os?: string; version?: string; cpus?: number; memTotal?: number; memFree?: number; rough?: boolean; pressure: 'ok' | 'tight' | 'critical' } | null;
  curriculum: { items: number; studied: number; due: number; words: number; next?: string | null; domains: Record<string, { total: number; mastered: number; level: number }>; claims: { pending: number; accepted: number; rejected: number } } | null;
  sources: { path: string; state: string; read?: string }[];
}
