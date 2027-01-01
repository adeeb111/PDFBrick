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
  /** the open file's page text and outline */
  hereText(page: number): Promise<string>;
  hereOutline(): Promise<unknown>;
  /** Find in the open file: the hits the reading bar already found for this question (it is not run again) */
  findHere(q: string): Promise<{ k: number; page: number; before: string; match: string; after: string }[]>;
  /** the translations in Ask's languages folder. Nothing of MindBot's goes there: the file to translate holds the app's
   *  own lines, and the app writes it */
  languages(): Promise<{ dir: string; files: [string, string][] }>;
}

/** The only calls the page answers. */
export const READS: readonly (keyof Remote)[] = ['around', 'all', 'size', 'facts', 'docs', 'tools', 'packs', 'askApp', 'understand', 'propose', 'books', 'askBooks', 'read', 'pdfText', 'hiddenPages', 'hereText', 'hereOutline', 'findHere', 'languages'];

/** What the page sends with a question: data only (chat.ts Sources without its functions). */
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
  /** there is a languages folder (the desktop app) */
  languages?: boolean;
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
  /* MindBot's Memory, shown in Ask's Memory window (mind-ui.ts): read it, change one thing kept */
  | { type: 'mind'; id: number }
  | { type: 'change'; id: number; change: import('mindbot').MindChange }
  /* (Check grammar with no model: MindBot's offline check of English, by rules) */
  | { type: 'grammar'; id: number; text: string }
  /* what the app says itself (../agent/told.ts); `due`: and the reminders due now, each given once */
  | { type: 'told'; id: number; due: boolean }
  /* takes back what one reply kept (its Undo) */
  | { type: 'undo'; id: number; reply: unknown };
export type FromWorker =
  | { type: 'answered'; id: number; reply: unknown; why: string[]; ms: number; heapMB?: number }
  | { type: 'call'; id: number; name: string; args: unknown[] }
  | { type: 'forgot'; id: number; report: unknown }
  | { type: 'relearned'; id: number }
  | { type: 'measured'; id: number; info: unknown }
  | { type: 'warmed'; id: number; ms: number }
  | { type: 'mindView'; id: number; view: MindView }
  | { type: 'changed'; id: number; ok: boolean }
  | { type: 'grammared'; id: number; issues: GrammarIssue[]; fixed: string }
  | { type: 'told'; id: number; told: import('../agent/told').Told; due: string[] }
  | { type: 'undone'; id: number; ok: boolean }
  | { type: 'failed'; id: number; error: string };

/** What Ask's Memory window shows of MindBot: everything comes from MindBot itself. */
export interface MindView {
  mind: import('mindbot').Mind;
  mode: { mode: string; budgetMb: number };
  memory: { estimateMB: number; ceilingMB: number };
  machine: { os?: string; version?: string; cpus?: number; memTotal?: number; memFree?: number; rough?: boolean; pressure: 'ok' | 'tight' | 'critical' } | null;
  sources: { path: string; state: string; read?: string }[];
}
