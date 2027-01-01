// The page's side of MindBot, which answers in Ask. MindBot runs in its own worker, started the first time it is needed,
// and reads only what Ask may read, through the bridge (bridge.ts, remote.ts). Questions and answers are not logged.
import type { Reply, Sources } from '../agent/chat';
import { READS, type FromWorker, type MindView, type Remote, type ToWorker } from './bridge';
import { askFrom, remoteFrom } from './remote';

/** How long MindBot has for one question before its worker is stopped (it is started again for the next one). */
const WARM_WAIT = 60_000;

let worker: Worker | null = null;
let next = 1;
const pending = new Map<number, (m: FromWorker) => void>();
/* the reads of the question MindBot is answering now */
let reads: Remote | null = null;

function ensure(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'mindbot' });
  w.onmessage = (e: MessageEvent<FromWorker>) => void answer(w, e.data);
  w.onerror = () => stop('The MindBot worker failed.');
  worker = w;
  return w;
}

/** How long the page took over MindBot's last reads (in memory only, for measuring the pilot). */
export const timed: { name: string; ms: number }[] = [];
/** Answers MindBot's reads: only the names in READS, only for the question being answered. */
async function answer(w: Worker, m: FromWorker) {
  if (m.type !== 'call') { const f = pending.get(m.id); pending.delete(m.id); f?.(m); return; }
  const send = (r: ToWorker) => w.postMessage(r);
  if (!(READS as readonly string[]).includes(m.name) || !reads) { send({ type: 'reply', id: m.id, ok: false, error: `Not allowed: ${m.name}` }); return; }
  try {
    const t0 = performance.now();
    const value = await (reads[m.name as keyof Remote] as (...a: unknown[]) => Promise<unknown>)(...m.args);
    timed.push({ name: m.name, ms: Math.round(performance.now() - t0) }); if (timed.length > 200) timed.shift();
    send({ type: 'reply', id: m.id, ok: true, value });
  } catch (e) { send({ type: 'reply', id: m.id, ok: false, error: String((e as Error)?.message ?? e) }); }
}

function stop(why: string) {
  worker?.terminate(); worker = null; reads = null;
  for (const [id, f] of pending) f({ type: 'failed', id, error: why });
  pending.clear();
}

let line: Promise<unknown> = Promise.resolve();
/** One thing at a time: a file forgotten, or a memory changed, never while an answer is being made; and one that takes too
 *  long, which ends the worker, takes nothing else with it. The time counts from its turn. */
function inLine<T>(f: () => Promise<T>): Promise<T> { const p = line.then(f, f); line = p.catch(() => undefined); return p; }
const call = <T extends FromWorker>(m: ToWorker & { id: number }, wait = WARM_WAIT): Promise<T> => inLine(() => now<T>(m, wait));
function now<T extends FromWorker>(m: ToWorker & { id: number }, wait: number): Promise<T> {
  const w = ensure();
  /* (whether PDFBrick is reading your folders now: MindBot's study waits while it is) */
  void import('../search/folders').then(F => w.postMessage({ type: 'busy', busy: !!F.indexProgress() } satisfies ToWorker)).catch(() => undefined);
  return new Promise<T>(ok => {
    const timer = setTimeout(() => stop(`MindBot took more than ${wait / 1000} s.`), wait);
    pending.set(m.id, r => { clearTimeout(timer); ok(r as T); });
    w.postMessage(m);
  });
}

/** How long MindBot has to answer in the chat before the reply says it could not (a busy or slow PC gets time to spare). */
const ANSWER_WAIT = 30_000;
/** MindBot answers `text` in the chat, with the sources Ask's window gives. An error when it failed or took too long. */
export function answerWith(text: string, src: Sources, hits?: Map<string, { k: number; page: number; before: string; match: string; after: string }[]>): Promise<{ reply: Reply; why: string[]; ms: number; heapMB?: number } | { error: string }> {
  const run = async () => {
    reads = remoteFrom(src, { text, ...(hits ? { hits } : {}) });
    const r = await now<FromWorker>({ type: 'ask', id: next++, ask: askFrom(text, src) }, ANSWER_WAIT);
    reads = null;
    if (r.type !== 'answered') return { error: r.type === 'failed' ? r.error : 'unexpected' };
    const reply = r.reply as Reply;
    /* (a reply that switched Ask's language: the app's own words follow) */
    if (reply.language !== undefined) (await import('../agent/lang')).setLanguage(reply.language);
    if (reply.kind === 'say' || reply.kind === 'multi') void refreshTold();
    return { reply, why: r.why, ms: r.ms, heapMB: r.heapMB };
  };
  return inLine(run);
}

/** True when MindBot's worker has started or MindBot kept something on this PC before. */
async function mindbotHasData(): Promise<boolean> {
  if (worker) return true;
  try { return (await indexedDB.databases()).some(d => d.name === 'pdfbrick-mindbot'); } catch { return true; }
}

/** A file held after words were taken out of it (redact-hold.ts), and when the version without them is saved: MindBot
 *  forgets the file in every store, and what it still has is looked for. On save the file may be read again (its new
 *  version). Only when MindBot has anything kept: otherwise it is not started for this. */
export async function forgetRedacted(path: string, o: { saved: boolean; words?: string[] }) {
  if (!await mindbotHasData()) return null;
  const r = await call<FromWorker>({ type: 'forget', id: next++, path, words: o.words ?? [], relearn: o.saved });
  return r.type === 'forgot' ? r.report : { error: r.type === 'failed' ? r.error : 'unexpected' };
}

/** A hold let go without the version without the words saved (the file on disk is the original, by choice): MindBot
 *  may read it again, as the index does. */
export async function relearnFile(path: string) {
  if (!await mindbotHasData()) return;
  await call<FromWorker>({ type: 'relearn', id: next++, path });
}

/** MindBot's own view of its memory, and its worker's heap (for the trial's measurements). */
export async function measure() {
  if (!worker) return { started: false };
  const r = await call<FromWorker>({ type: 'measure', id: next++ }, 10_000);
  return r.type === 'measured' ? { started: true, ...(r.info as object) } : { started: true, error: r.type === 'failed' ? r.error : '' };
}

/** Starts MindBot's worker and loads its answering parts, so the first question is not the one that waits for them
 *  (Ask opened). Once a session. */
let warmed: Promise<number> | undefined;
export function warm(): Promise<number> {
  return warmed ??= call<FromWorker>({ type: 'warm', id: next++ }, WARM_WAIT).then(r => (r.type === 'warmed' ? r.ms : -1), () => -1);
}

/** MindBot's Memory for Ask's Memory window. Null when MindBot has never been used here (it is not started for this). */
export async function mindView(start = false): Promise<MindView | null> {
  if (!start && !await mindbotHasData()) return null;
  const r = await call<FromWorker>({ type: 'mind', id: next++ }, 20_000);
  return r.type === 'mindView' ? r.view : null;
}
/** Forgets or corrects one thing MindBot keeps (from the Memory window: the person asked). */
export async function changeMind(change: import('mindbot').MindChange): Promise<boolean> {
  const r = await call<FromWorker>({ type: 'change', id: next++, change }, 20_000);
  void refreshTold();
  return r.type === 'changed' && r.ok;
}
/** Takes back what one reply of MindBot kept. */
export async function undoReply(reply: Reply): Promise<boolean> {
  const r = await call<FromWorker>({ type: 'undo', id: next++, reply }, 20_000);
  void refreshTold();
  return r.type === 'undone' && r.ok;
}
async function told(due: boolean): Promise<string[]> {
  const r = await call<FromWorker>({ type: 'told', id: next++, due });
  if (r.type !== 'told') return [];
  if ((await import('../agent/told')).keepTold(r.told)) document.dispatchEvent(new Event('pdfbrick-told'));
  return r.due;
}
/** What you told Ask that the app says itself, copied again (../agent/told.ts). */
export const refreshTold = (): Promise<unknown> => told(false).catch(() => undefined);
/** The reminders due now, each given once. None when MindBot has never been used here (it is not started for this). */
export const dueNow = async (): Promise<string[]> => (await mindbotHasData() ? told(true) : []);
/** Check grammar with no model: MindBot's offline check of English spelling, grammar and punctuation, by rules. Each
 *  mistake with its fix and why, and the text with the sure fixes made; null when MindBot could not run. */
export async function grammar(text: string): Promise<{ issues: import('./bridge').GrammarIssue[]; fixed: string } | null> {
  const r = await call<FromWorker>({ type: 'grammar', id: next++, text }, 20_000);
  return r.type === 'grammared' ? { issues: r.issues, fixed: r.fixed } : null;
}
