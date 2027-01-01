// MindBot's facts of each file (kind, dates, totals, parties, ids, status), saved beside the file when PDFBrick's index
// reads it, so a question about every file ("which invoices are unpaid?") is answered from them and only the files the
// answer uses are read (MindBot pilot MB-15; MindBot's docs/SDK.md, "An app with its own index"). The facts are made
// by MindBot's own savedFacts (mindbot/folder), in a worker, loaded only while files are read.
import type { Doc } from '../agent/find';
import type { Entry } from '../search/store';

/** What the saved facts were made by: a new MindBot that makes them another way changes this, and they are made again. */
export const FACTS_V = 'mb4';

type Given = Parameters<typeof import('mindbot/folder').savedFacts>[0];
/** How long one file may take: past it the file is left without facts, and docs() gives it whole if an answer needs it. */
const ONE_FILE = 20_000;
let worker: Worker | null = null, next = 1;
const waiting = new Map<number, { ok(x: unknown): void; no(e: Error): void }>();
function end(why: string) {
  worker?.terminate(); worker = null;
  for (const w of waiting.values()) w.no(new Error(why));
  waiting.clear();
}
let line: Promise<unknown> = Promise.resolve();
/** MindBot's facts of one file, made in a worker (facts-worker.ts), one file after another. */
function facts(doc: Given): Promise<unknown> {
  const run = () => new Promise<unknown>((ok, no) => {
    if (!worker) {
      worker = new Worker(new URL('./facts-worker.ts', import.meta.url), { type: 'module', name: 'mindbot-facts' });
      worker.onmessage = (e: MessageEvent<{ id: number; x?: unknown; error?: string }>) => { const w = waiting.get(e.data.id); waiting.delete(e.data.id); if (e.data.error) w?.no(new Error(e.data.error)); else w?.ok(e.data.x); };
      worker.onerror = () => end('The facts worker failed.');
    }
    const id = next++, timer = setTimeout(() => end('That file took too long.'), ONE_FILE);
    waiting.set(id, { ok: x => { clearTimeout(timer); ok(x); }, no: e => { clearTimeout(timer); no(e); } });
    worker.postMessage({ id, doc });
  });
  const p = line.then(run, run);
  line = p.catch(() => undefined);
  return p;
}
const make = async (e: Entry) => {
  const doc = { path: e.path, name: e.name, modified: e.modified, units: e.units } as Given;
  /* (without workers, as in the tests and the command line's own page, they are made here) */
  return { v: FACTS_V, x: typeof Worker === 'undefined' ? (await import('mindbot/folder')).savedFacts(doc) : await facts(doc) };
};

let hooked = false;
/** From now on, MindBot's facts are saved for every file the index reads (one reading serves Your files, Ask and
 *  MindBot alike). */
export async function saveFacts() {
  if (hooked) return;
  hooked = true;
  (await import('../search/folders')).summarizeWith('mb', make);
}

let filled: Promise<unknown> | null = null;
/** Every file Ask may read (`may`), as its saved facts with no words. Files read before the facts were saved get them
 *  in the background, their words read from disk a few at a time, once. */
export async function factsOf(may: Doc[]): Promise<Doc[]> {
  await saveFacts();
  const F = await import('../search/folders'), store = await import('../search/store');
  /* (files read before get their facts in the background; the question waits a moment at most, and a file with no
     facts yet is given whole by docs() if the answer needs it) */
  const { FILL_WAIT, gentle } = await import('../agent/ask-docs');
  filled ??= F.fillSums('mb', FACTS_V, make, gentle).catch(() => 0).finally(() => { filled = null; });
  await Promise.race([filled, new Promise(r => setTimeout(r, FILL_WAIT))]);
  const listed = await store.listed(), out: Doc[] = [];
  for (const d of may) {
    /* (a file open in a tab is not in the index: it comes with its words) */
    if (!d.lazy) { out.push(d); continue; }
    const x = listed.get(d.path)?.sum?.mb;
    /* (a file with no facts yet, such as one being read now, is given whole by docs() if the answer needs it) */
    if (x?.v === FACTS_V) out.push({ path: d.path, name: d.name, modified: d.modified, units: [], ...(x.x as object) } as Doc);
  }
  return out;
}

/** The files the answer uses, with their words: only those Ask may read (`may`). */
export async function docsOf(may: Doc[], paths: string[]): Promise<Doc[]> {
  const want = new Set(paths), F = await import('../search/folders');
  const pick = may.filter(d => want.has(d.path));
  const words = await F.filesWords(pick.filter(d => d.lazy).map(d => d.path));
  /* (one whose words are not there is left out: with none it would read as an empty file) */
  return pick.filter(d => !d.lazy || words.has(d.path)).map(d => (d.lazy ? { ...d, units: words.get(d.path)?.units ?? [], lazy: undefined } : d));
}
