// A file's reader run in a worker: the page stays responsive on a big file, a reader that loops on a broken one is
// stopped after a time limit, and the reader never touches the page. Where workers are not available (the tests),
// it runs in place.
import type { ReaderId, ReaderOut } from './readers';
import { t } from '../i18n/i18n';

export const READ_LIMIT_MS = 60_000;

/** The file being read now (set by the opener): its Cancel stops the worker. */
let current: AbortSignal | undefined;
export const readingWith = (s: AbortSignal | undefined) => { current = s; };
export const readingSignal = () => current;

export async function runReader<K extends ReaderId>(id: K, bytes: Uint8Array, name: string, limitMs = READ_LIMIT_MS): Promise<ReaderOut<K>> {
  if (typeof Worker === 'undefined') {
    const { READERS } = await import('./readers');
    return (await (READERS[id] as (b: Uint8Array, n: string) => unknown)(bytes, name)) as ReaderOut<K>;
  }
  let w: Worker;
  try { w = new Worker(new URL('./reader.worker.ts', import.meta.url), { type: 'module' }); }
  /* (never in place instead: there a file made to loop could not be stopped, PB-S16) */
  catch (e) { throw new Error(t("PDFBrick's file reader stopped before it could read the file ({why}). Try again; if it keeps happening, restart PDFBrick", { why: String((e as Error)?.message ?? e) })); }
  const signal = current;
  const { Cancelled } = await import('../core/cancelled');
  if (signal?.aborted) { w.terminate(); throw new Cancelled(); }
  return new Promise((resolve, reject) => {
    const stop = setTimeout(() => { w.terminate(); reject(new Error(t('reading it took longer than {n} seconds, so it was stopped (the file may be damaged)', { n: Math.round(limitMs / 1000) }))); }, limitMs);
    const onAbort = () => { clearTimeout(stop); w.terminate(); reject(new Cancelled()); };
    signal?.addEventListener('abort', onAbort, { once: true });
    w.onmessage = (e: MessageEvent<{ ok: boolean; out?: unknown; message?: string; plain?: boolean }>) => {
      clearTimeout(stop); w.terminate(); signal?.removeEventListener('abort', onAbort);
      if (e.data.ok) resolve(e.data.out as ReaderOut<K>);
      else reject(e.data.plain ? new RangeError(e.data.message) : new Error(e.data.message));
    };
    // the worker itself failing (it did not load, or it ran out of memory) is not the file's fault, and is said so
    w.onerror = ev => { signal?.removeEventListener('abort', onAbort); clearTimeout(stop); w.terminate(); ev.preventDefault(); reject(new Error(ev.message ? t("PDFBrick's file reader stopped before it could read the file ({why}). Try again; if it keeps happening, restart PDFBrick", { why: ev.message }) : t("PDFBrick's file reader stopped before it could read the file. Try again; if it keeps happening, restart PDFBrick"))); };
    // a copy goes to the worker: the page keeps its own bytes (for the passport and the picture previews)
    // (the copy is handed over, not cloned again)
    const copy = bytes.slice();
    w.postMessage({ id, bytes: copy, name }, [copy.buffer]);
  });
}
