// A PDF page's text as runs built letter by letter (text.worker.ts), for editing a PDF's text and for turning a PDF
// into Word or PowerPoint. Against the page engine's own runs: the spaces PDFium makes up inside a joined script's
// words (Bangla, Hindi, Thai…) are left out, a piece the file draws twice (Chrome's /ActualText) once, the true size
// (Chrome draws at three quarters), boxes to a fraction of a point, and each run's font by its own weight and name.
import type { FontRef, PageChars } from './text-read';
import { byFonts, doubtful, forgetGlyphs, runsFrom, type PageRuns } from './char-runs';
import '../text/app-fonts';
export * from './char-runs';


let worker: Worker | null = null, seq = 0, idle: ReturnType<typeof setTimeout> | undefined;
/* the reader holds its own PDFium (4.6 MB of code, and a heap that never shrinks after a large file): stopped after a
   minute with nothing to read, and started again by the next page that asks */
const IDLE_MS = 60_000;
/* how long one page may take before it is read the engine's way instead (generous, for a slow PC that is busy) */
const PAGE_MS = 60_000;
function rest() { clearTimeout(idle); idle = setTimeout(() => { if (!waiting.size) stop(); }, IDLE_MS); }
const waiting = new Map<number, (r: { page?: PageChars; fonts?: FontRef[]; error?: string }) => void>();
/* the reader is stopped, and started afresh for the next page; what waited for it is read the engine's way */
function stop() { for (const f of [...waiting.values()]) f({ error: 'stopped' }); waiting.clear(); worker?.terminate(); worker = null; }
function ask(key: string, page: number, bytes?: Uint8Array): Promise<{ page?: PageChars; fonts?: FontRef[]; error?: string }> {
  if (!worker) {
    worker = new Worker(new URL('./text.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = e => { const f = waiting.get(e.data.id); waiting.delete(e.data.id); f?.(e.data); if (!waiting.size) rest(); };
    worker.onerror = worker.onmessageerror = stop;
  }
  clearTimeout(idle);
  const id = ++seq, copy = bytes?.slice();
  return new Promise(res => {
    /* (a page that takes too long is read the engine's way) */
    /* (and the reader stopped: it would go on with that page, and every other would wait for it) */
    const timer = setTimeout(() => { if (waiting.delete(id)) { res({ error: 'too long' }); stop(); } }, PAGE_MS);
    waiting.set(id, r => { clearTimeout(timer); res(r); });
    worker!.postMessage({ id, key, page, bytes: copy }, copy ? [copy.buffer] : []);
  });
}

/** Lets go of a file the reader holds open (its key, or the start of its keys). */
export function closeChars(key: string) { worker?.postMessage({ id: 0, key, page: 0, close: true }); forgetGlyphs(key); }

/** The runs of one page of a file (by a key naming that file's revision), or null when they cannot be read this way
 *  (the page engine's own runs are used then). */
export async function charRunsOf(key: string, bytes: Uint8Array, page: number, /** lying text is read standing (see standing) */ stand = false): Promise<PageRuns | null> {
  if (typeof Worker === 'undefined') return null;
  try {
    let r = await ask(key, page);
    if (r.error === 'need the file') r = await ask(key, page, bytes);
    if (r.error || !r.page) return null;
    return await runsFrom(r.page, r.fonts ?? [], key, bytes, page, stand);
  } catch { return null; }
}

/** A page's letters as the file names them and, where it names them wrongly, as its fonts name them (Font Doctor). */
export async function pageLetters(key: string, bytes: Uint8Array, page: number): Promise<{ read: NonNullable<PageChars>; fonts: FontRef[]; fixed: NonNullable<PageChars> | null } | null> {
  if (typeof Worker === 'undefined') return null;
  let r = await ask(key, page);
  if (r.error === 'need the file') r = await ask(key, page, bytes);
  if (r.error || !r.page) return null;
  const fixed = doubtful(r.page) ? await byFonts(key, bytes, page, r.page).catch(() => null) : null;
  return { read: r.page, fonts: r.fonts ?? [], fixed };
}

