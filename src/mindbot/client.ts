// The page's side of the MindBot trial. Ask keeps its own engine and its own screen: with "Compare with MindBot" on
// (Ask's settings, off unless turned on), each question is also put to MindBot after Ask has answered, and both
// answers are kept side by side on this PC (IndexedDB "pdfbrick-mindbot-trial"). MindBot's answer is never shown and
// never acted on. MindBot's worker is started the first time it is needed, not before.
import type { Reply, Sources } from '../agent/chat';
import { READS, type FromWorker, type MindView, type Remote, type ToWorker } from './bridge';
import { askFrom, remoteFrom } from './remote';

/** How long MindBot has for one question before its worker is stopped (it is started again for the next one). */
export const SHADOW_WAIT = 60_000;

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

function call<T extends FromWorker>(m: ToWorker & { id: number }, wait = SHADOW_WAIT): Promise<T> {
  const w = ensure();
  /* (whether PDFBrick is reading your folders now: MindBot's study waits while it is) */
  void import('../search/folders').then(F => w.postMessage({ type: 'busy', busy: !!F.indexProgress() } satisfies ToWorker)).catch(() => undefined);
  return new Promise<T>(ok => {
    const timer = setTimeout(() => stop(`MindBot took more than ${wait / 1000} s.`), wait);
    pending.set(m.id, r => { clearTimeout(timer); ok(r as T); });
    w.postMessage(m);
  });
}

/** One line of the comparison log. */
export interface ShadowEntry { at: number; q: string; old: { kind: string; text: string; ms: number }; mb: { kind: string; text: string; ms: number; why: string[]; heapMB?: number; error?: string } }

const plainOf = (r: Reply): string => {
  const x = r as Reply & { text?: string; cmp?: unknown };
  return x.text ?? (r.kind === 'multi' ? r.parts.map(p => `${p.q}: ${plainOf(p.reply)}`).join('\n') : r.kind === 'calc' ? `${r.formula} = ${r.result}` : JSON.stringify(r).slice(0, 600));
};

let line: Promise<unknown> = Promise.resolve();
/** After Ask answered `text` (its reply `old`, in `ms`): MindBot is asked the same, with the same sources, and both
 *  are logged. `hits`: what Find in the open file found this turn, so MindBot does not run Find again. */
export function shadow(text: string, src: Sources, old: Reply, ms: number, hits?: Map<string, { k: number; page: number; before: string; match: string; after: string }[]>): Promise<ShadowEntry> {
  const run = async (): Promise<ShadowEntry> => {
    reads = remoteFrom(src, { hits: hits ?? new Map() });
    const t0 = performance.now();
    const r = await call<FromWorker>({ type: 'ask', id: next++, ask: askFrom(text, src) });
    reads = null;
    const mb = r.type === 'answered'
      ? { kind: (r.reply as Reply).kind, text: (r.reply as { plain?: string }).plain || plainOf(r.reply as Reply), ms: r.ms, why: r.why, heapMB: r.heapMB }
      : { kind: 'error', text: '', ms: Math.round(performance.now() - t0), why: [], error: r.type === 'failed' ? r.error : 'unexpected' };
    const entry: ShadowEntry = { at: Date.now(), q: text, old: { kind: old.kind, text: plainOf(old), ms }, mb };
    await logEntry(entry).catch(() => undefined);
    return entry;
  };
  const p = line.then(run, run);
  line = p.catch(() => undefined);
  return p;
}

/** How long MindBot has to answer in the chat before Ask answers instead (a busy or slow PC gets time to spare). */
export const ANSWER_WAIT = 30_000;
/** MindBot answers `text` in the chat (Ask's settings ▸ Answer with ▸ MindBot), with the same sources Ask would have.
 *  Null when it failed or took too long: the chat then asks Ask. Logged like a comparison, with no answer from Ask. */
export function answerWith(text: string, src: Sources, hits?: Map<string, { k: number; page: number; before: string; match: string; after: string }[]>): Promise<{ reply: Reply; why: string[]; ms: number; heapMB?: number } | { error: string }> {
  const run = async () => {
    reads = remoteFrom(src, { hits: hits ?? new Map() });
    const t0 = performance.now();
    const r = await call<FromWorker>({ type: 'ask', id: next++, ask: askFrom(text, src) }, ANSWER_WAIT);
    reads = null;
    if (r.type !== 'answered') return { error: r.type === 'failed' ? r.error : 'unexpected' };
    const reply = r.reply as Reply;
    await logEntry({ at: Date.now(), q: text, old: { kind: '', text: '', ms: 0 }, mb: { kind: reply.kind, text: plainOf(reply), ms: Math.round(performance.now() - t0), why: r.why, heapMB: r.heapMB } }).catch(() => undefined);
    return { reply, why: r.why, ms: r.ms, heapMB: r.heapMB };
  };
  const p = line.then(run, run);
  line = p.catch(() => undefined);
  return p;
}

/* the comparison log, on this PC */
const LOG_DB = 'pdfbrick-mindbot-trial';
function logDb(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open(LOG_DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('shadow', { autoIncrement: true });
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
}
async function logEntry(e: ShadowEntry) {
  const db = await logDb();
  await new Promise<void>(ok => { const tx = db.transaction('shadow', 'readwrite'); tx.objectStore('shadow').add(e); tx.oncomplete = () => ok(); tx.onerror = () => ok(); });
  db.close();
}
/** Everything logged, oldest first. */
export async function shadowLog(): Promise<ShadowEntry[]> {
  const db = await logDb();
  const all = await new Promise<ShadowEntry[]>((ok, no) => { const r = db.transaction('shadow').objectStore('shadow').getAll(); r.onsuccess = () => ok(r.result as ShadowEntry[]); r.onerror = () => no(r.error); });
  db.close();
  return all;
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
 *  may read it again, as the index and the old engine do. */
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
 *  (Ask opened with MindBot chosen). Once a session. */
let warmed: Promise<number> | undefined;
export function warm(): Promise<number> {
  return warmed ??= call<FromWorker>({ type: 'warm', id: next++ }, SHADOW_WAIT).then(r => (r.type === 'warmed' ? r.ms : -1), () => -1);
}
/** Whether "Compare with MindBot" is on. */
export const comparing = async () => (await import('../agent/ask-settings')).askSettings().compare;

/** MindBot's Memory for Ask's Memory window. Null when MindBot has never been used here (it is not started for this). */
export async function mindView(start = false): Promise<MindView | null> {
  if (!start && !await mindbotHasData()) return null;
  const r = await call<FromWorker>({ type: 'mind', id: next++ }, 20_000);
  return r.type === 'mindView' ? r.view : null;
}
/** Forgets or corrects one thing MindBot keeps (from the Memory window: the person asked). */
export async function changeMind(change: import('mindbot').MindChange): Promise<boolean> {
  const r = await call<FromWorker>({ type: 'change', id: next++, change }, 20_000);
  return r.type === 'changed' && r.ok;
}
/** "Study a little now": two slices of MindBot's curriculum, in its worker (it never studies on its own here). */
export async function studyNow(): Promise<number> {
  const r = await call<FromWorker>({ type: 'study', id: next++ }, SHADOW_WAIT);
  return r.type === 'studied' ? r.slices : 0;
}
