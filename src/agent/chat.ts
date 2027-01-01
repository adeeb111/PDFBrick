// Ask PDFBrick: what a reply and a chat are, and the parts of answering that are PDFBrick's own (the open file as a
// document, text hidden on a page, waiting for a model). MindBot answers (src/mindbot); each answer names its file and
// page. A request to do something becomes a flow card: nothing runs until Run is pressed, and nothing leaves this
// computer unless a model outside it was chosen.
import { headingsApart, type Doc, type Passage } from './find';
import { aimedAtAI, hiddenPages } from './hidden';
import type { Knows } from './app-knows';
import type { AskBook, BookReply } from './book-ask';
import type { Meaning } from './meaning';
import { KEYS, store, clearPart } from './memory';
import { isPack } from './packs';
import type { Here } from './here';
import type { WorkStep } from '../workflow/steps';
import type { Kind } from '../bricks/types';

/** How far an answer rests on the files, and what was checked. */
type State = 'verified' | 'inferred' | 'closest' | 'contradictory';
interface Check { label: string; ok: boolean }
interface Side { label: string; total: number; currency: string; files: { path: string; name: string; where: string; page?: number; amount: string }[]; /** files left out: no total read, or (`other` of them) a total in another currency */ without: number; other?: number }
interface Comparison { left: Side; right: Side; changes: { name: string; delta: number }[]; currency: string }

export interface Cite { path: string; name: string; where: string; page?: number; /** the file's version when it was cited */ ver?: number; /** what the file is and holds ("Invoice · Acme Ltd · $3,100.00 · 4 Mar 2026") */ facts?: string; /** the line the answer came from, to mark when the file opens */ quote?: string; /** text a reader may not see on that page */ hidden?: 'invisible' | 'white' | 'aimed' | 'unseen' }

export type Reply = ({
  kind: 'answer'; text: string; cites: Cite[]; from: 'model' | 'files'; fixed: [string, string][]; note?: string; state?: State; checks?: Check[] }
  | { kind: 'compare'; cmp: Comparison }
  /** an explanation, one step at a time (steps.ts): `shown` steps are on screen, Next shows one more */
  | { kind: 'steps'; text: string; steps: string[]; shown: number; cites: Cite[] }
  | { kind: 'multi'; parts: { q: string; reply: Reply }[] }
  | { kind: 'none'; text: string; addFolders?: boolean; /** offer to choose a model */ pickModel?: boolean }
  | { kind: 'files'; text: string; files: Cite[]; /** how many fit, when more than are listed */ total?: number }
  | { kind: 'plan'; name: string; asked: string; steps: WorkStep[]; labels: string[]; files: Cite[]; attached: boolean; questions: string[]; notes: string[]; fixed: [string, string][]; /** steps this request did not ask for: from the plan before it, or a flow run earlier */ before?: string[]; /** a word that limits the request was not understood: what would run is a guess, so it has no Run */ blocked?: boolean }
  | { kind: 'calc'; formula: string; result: string }
  | BookReply
  | { kind: 'sum'; totals: [string, number][]; rows: (Cite & { amount: string })[]; without: Cite[]; /** the same invoice found again (another copy, or sent twice): counted once */ twice?: Cite[]; /** added up what is still owed (balance lines), not what was billed */ owed?: boolean; /** asked what is owed: files with no balance line, their total counted */ noBalance?: Cite[]; /** invoices whose lines do not add up (quantity × price, or the lines against the subtotal) */ mismatch?: (Cite & { why: string })[] }
  | { kind: 'taught'; term: string; means: string; ok: boolean }
  | { kind: 'went'; title: string; page: number }
  | { kind: 'summary'; title: string; lines: { text: string; page: number; /** words a reader cannot see on the page */ unseen?: boolean }[]; from: 'model' | 'files'; file: string; /** a file of your folders (not the open one), and where each line is in it */ path?: string; at?: string[] }
  | { kind: 'about'; model: boolean; meaning: boolean; /** the model chosen, and whether text sent to it leaves this PC */ name?: string; leaves?: boolean }
  | { kind: 'written'; action: string; label: string; text: string; short: boolean; replace: boolean; /** numbers that differ from the text it came from ("1,500 → 1,600") */ changed?: string;
      /** Check grammar with no model: what MindBot's offline check found, each with its fix and why */ fixes?: { said: string; fix?: string; why: string }[]; offline?: boolean }
  | { kind: 'hits'; query: string; hits: { k: number; page: number; before: string; match: string; after: string }[]; total: number; file: string; /** the tab they were found in */ tab?: string }
  | { kind: 'tools'; tools: { id: string; label: string; about: string }[] }
  | { kind: 'say'; text: string; /** what you told Ask, to take back with Undo: the card, and what it was before */ undo?: { q: string; prev?: { a: string; year?: number } } }
  | { kind: 'ranked'; op: import('./ontology').Op; basis?: 'paid' | 'billed'; /** files that do not say whether they were paid: left out of what was paid */ unknown?: Cite[]; least?: boolean; /** the plan, step by step, as it was carried out */ steps: string[]; rows: { label: string; value: number; currency: string; files: Cite[] }[] }
  | { kind: 'shell'; line: string; code: number; out: string; err: string }
  | { kind: 'noticed'; id: string; rule: import('./notice').Rule; text: string; cites: Cite[]; /** what you said of it: useful, not useful, or its kind muted */ done?: 'useful' | 'dull' | 'muted' }
  | { kind: 'tips' }
  | { kind: 'learned'; seen: number; names: { name: string; files: Cite[] }[]; repeated: { line: string; files: number }[] }
) & { /** a short line before the reply: a greeting back, or a kind word when the question sounds frustrated */ lead?: string; /** the folder where Ask's words wait to be translated (shown with a button to open it) */ langDir?: string; /** Ask's language from this reply on, when it switched ('' is English) */ language?: string };

export interface Msg { id: string; who: 'me' | 'pb'; at: number; /** its plan was turned down or changed by the next message: it cannot be run */ off?: boolean; text?: string; reply?: Reply; /** who answered, when not Ask (the MindBot pilot) */ by?: 'mindbot'; /** its plan was run or opened in Workflow Studio: the next request starts anew */ ran?: boolean; /** a short line under the reply */ hint?: string; files?: string[]; /** the model's reply to what was typed alone, with nothing from a file */ plain?: boolean; /** how the reply was worked out, step by step, and how long it took */ why?: string[]; ms?: number; /** the model that was chosen when it was answered, and whether text sent to it leaves this PC */ via?: { name: string; leaves: boolean }; /** a word this question may teach (asked again in other words): offered, kept only on Yes */ learned?: { term: string; means: string; kept?: boolean; declined?: boolean } }

export interface Sources {
  /** The indexed files (Your files ▸ Folders). */
  docs(): Promise<Doc[]>;
  /** Files given with this message, if any. */
  attached: { name: string; bytes: Uint8Array }[];
  kinds?: Partial<Record<Kind, number>>;
  /** A model may write answers and flows (both are checked): the one chosen in Settings ▸ Intelligence. */
  model: boolean;
  /** The model chosen, and whether text sent to it leaves this PC: said when asked "are you online?". */
  via?: { name: string; leaves: boolean };
  /** The last few messages of this chat, so a model follows the conversation ("and the one before that?"). */
  before?: string;
  /** The messages in `before` hold nothing from a file. */
  beforePlain?: boolean;
  /** Ask's languages folder: writes the English words to translate there, and reads the translations back. */
  languages?: (template: string) => Promise<{ dir: string; files: [string, string][] }>;
  /** Stops reading your folders and forgets what was read ("forget my files"); how many folders were let go. */
  forgetFiles?: () => Promise<number>;
  /** Looks for new or changed files in your folders now ("check my files"). */
  check?: () => void;
  /** How far the reading of your folders is, while it runs (null when the index is ready). */
  preparing?: () => { done: number; total: number } | null;
  /** Runs a line in the Terminal (its commands, files and limits): "$ grep -i total *" typed in Ask. */
  shell?: (line: string) => Promise<{ code: number; out: string; err: string }>;
  /** The question asked just before, for a follow-up ("and the deposit?", "what about last year?"). */
  prev?: string;
  /** the kind of Ask's reply before this message ("wow" after an answer is about the answer) */
  lastKind?: string;
  /** Passages a model is given for one answer (6 unless said), and how long its answers are. */
  passages?: number;
  length?: 'short' | 'normal' | 'long';
  /** `stop`: aborted when the answer is no longer wanted (the wait ran out): the request is stopped, not left running. */
  ask?: (system: string, user: string, schema: object | undefined, stop?: AbortSignal, /** nothing from a file is in it */ plain?: boolean) => Promise<string | null>;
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
  here?: Here & { current: number };
  /** Where the steps of working out the reply are written, to show as "how I got this". */
  why?: string[];
  /** false: answer the text as one question (a part of a longer one). */
  whole?: boolean;
  /** How long to wait for the model (ms); 180 s unless said, as long as the app waits for a model on this PC. */
  wait?: number;
  /** Find in the open file (the reading bar's search): its hits, marked on the pages. */
  findHere?: (q: string) => Promise<{ k: number; page: number; before: string; match: string; after: string }[]>;
  /** The tools whose names fit (the search box's tool list). */
  tools?: (q: string) => { id: string; label: string; about: string }[];
  now?: Date;
}

/** "forget my files" and "check my files": commands for PDFBrick, not questions, so the page does them itself before
 *  MindBot is asked (chat-ui.ts). Null for anything else. */
export async function filesCommand(t: string, src: Pick<Sources, 'forgetFiles' | 'check'>): Promise<Reply | null> {
  /* "forget my files", "stop reading my files": the folders let go, and what was read from them forgotten */
  if (src.forgetFiles && /^\s*(?:please\s+)?(?:forget|stop reading|don'?t read|stop indexing)\s+(?:all\s+)?(?:my|the)\s+(?:files|folders|documents|index)\s*[.!]?$/i.test(t)) {
    const n = await src.forgetFiles();
    return { kind: 'say', text: n ? `Done. I've stopped reading your folders and cleared the text I had read from them. What Ask learned in your chats stays until you remove it under Memory. Say "check my files" after adding a folder in Your files to start again.` : 'I was not reading any folders, so there is nothing to forget.' };
  }
  /* "check my files", "update the index": the folders looked at now for new or changed files */
  if (src.check && /^\s*(?:please\s+)?(?:check|update|refresh|re-?index|re-?scan|scan|read)\s+(?:my\s+|the\s+)?(?:files|folders|index|documents)(?:\s+again|\s+now)?\s*[.!?]?$/i.test(t)) {
    src.check();
    return { kind: 'say', text: 'Checking your folders for new or changed files. Unchanged ones are skipped, so it is quick. Ask away in the meantime.' };
  }
  return null;
}

/** Which passages come from text a reader may not see, or hold words aimed at AI tools; 'unread' where that could not be
 *  looked at now. */
export async function hiddenIn(ps: Passage[], read?: (path: string) => Promise<Uint8Array>, /** files given with the question, which have no path */ attached: { name: string; bytes: Uint8Array }[] = []): Promise<Map<Passage, Cite['hidden'] | 'unread'>> {
  const out = new Map<Passage, Cite['hidden'] | 'unread'>(), given = new Map<string, Uint8Array[]>();
  /* (two with the same name: which one a passage is from is not known, so both are looked at) */
  for (const f of attached) given.set(f.name, [...(given.get(f.name) ?? []), f.bytes]);
  for (const p of ps) if (aimedAtAI(p.text)) out.set(p, 'aimed');
  const byFile = new Map<string, Passage[]>();
  /* (an attached PDF is read from its own bytes, keyed by its name) */
  for (const p of ps) {
    const key = p.path ? (read && /\.pdf$/i.test(p.path) && !isPack(p.path) ? p.path : '') : /\.pdf$/i.test(p.name) && given.has(p.name) ? `\u0000${p.name}` : '';
    if (!out.has(p) && p.page && key) byFile.set(key, [...(byFile.get(key) ?? []), p]);
  }
  for (const [path, list] of byFile) {
    try {
      for (const bytes of path.startsWith('\u0000') ? given.get(path.slice(1))! : [await read!(path)]) {
        const hid = await hiddenPages(bytes, list.map(p => p.page!));
        for (const p of list) { const h = hid.get(p.page!); if (h && (h !== 'white' || !out.has(p))) out.set(p, h); }
      }
    } catch { /* a file that cannot be read again is not checked: a model is not sent what it said */ for (const p of list) out.set(p, 'unread'); }
  }
  return out;
}

/** The open file as a document to search: its pages, to the first 600. */
export async function openDoc(h: Here): Promise<Doc> {
  const units: Doc['units'] = [];
  for (let p = 0; p < Math.min(h.pages, 600); p++) { const text = headingsApart(await h.text(p).catch(() => '')); if (text) units.push({ where: `Page ${p + 1}`, page: p + 1, text }); }
  return { path: `open:${h.name}`, name: h.name, rev: h.rev, units };
}

/* (the same 180 s the app gives a model on this PC before it stops waiting, src-tauri/src/ai.rs: H1-11) */
export const MODEL_WAIT = 180_000;

/* a model given up on is told to stop as well, so it does not run on to the end holding the connection (H1-11b) */
export const waited = (src: Sources, late?: () => void): Sources['ask'] => {
  const ask = src.ask, wait = src.wait ?? MODEL_WAIT;
  return ask && ((a, b, c, d, e) => {
    const stop = new AbortController();
    if (d?.aborted) stop.abort(); else d?.addEventListener('abort', () => stop.abort(), { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tooLong = new Promise<null>(res => { timer = setTimeout(() => { late?.(); stop.abort(); res(null); }, wait); });
    return Promise.race([ask(a, b, c, stop.signal, e).finally(() => clearTimeout(timer)), tooLong]);
  });
};

// ---- the thread, kept on this computer (what files were attached is kept by name only)
export function thread(): Msg[] { try { const l = JSON.parse(localStorage.getItem(KEYS.thread) ?? '[]'); return Array.isArray(l) ? l : []; } catch { return []; } }

/** Kept under its budget (memory.ts): the oldest messages go first. */
export function keep(l: Msg[]) { store('thread', l.slice(-100)); }

export function clearThread() { clearPart('thread'); }
