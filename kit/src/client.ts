// The kit as a program sees it. Calls run in a worker the program gives (the app's own, or the one beside the kit's
// file: index.ts), at most `workers` at a time; a call past its time, or cancelled, ends its worker and nothing else.
import { FORMAT, type CallOptions, type DrawInput, type DrawOptions, type Op, type Ops, type Result } from './types';
import { no, OPS, work } from './work';

/** A worker, whichever kind: a browser's or Node's. */
export interface Thread { post(m: unknown): void; onMessage(f: (m: { id: number; r: unknown }) => void): void; onError(f: (e: unknown) => void): void; end(): void }
export interface KitSetup { /** makes a worker; without it the work is done where the caller is, and can only be stopped between steps */ thread?: () => Thread; workers?: number; /** ends a worker nobody has used for this long (ms) */ idleMs?: number; version?: string }

export const LIMITS = { timeoutMs: 30_000, maxBytes: 512 * 1024 * 1024 };
const WORN = { one: 20 * 1024 * 1024, all: 150 * 1024 * 1024 };
type Waiting = { op: Op; args: Ops[Op]['in']; ms: number; signal?: AbortSignal; done(r: Result<object>): void };

export function makeKit(setup: KitSetup = {}) {
  const most = setup.workers ?? 2, used = new WeakMap<Thread, number>(), idle: { t: Thread; timer: ReturnType<typeof setTimeout> }[] = [], line: Waiting[] = []; let busy = 0, seq = 0;
  const next = () => {
    if (busy >= most || !line.length) return;
    const w = line.shift()!; if (w.signal?.aborted) { w.done(no('cancelled', 'It was stopped.')); return next(); }
    busy++; const kept = idle.pop(); if (kept) clearTimeout(kept.timer);
    let t: Thread; try { t = kept?.t ?? setup.thread!(); } catch (e) { busy--; w.done(no('failed', `The kit's worker could not be started: ${String((e as Error)?.message ?? e)}`)); return next(); }
    const id = ++seq; let over = false;
    /* (PDFium's memory grows to the largest file read and never shrinks: a worker is ended after a large file, or many) */
    const size = (w.args as { bytes?: Uint8Array }).bytes?.length ?? 0, read = (used.get(t) ?? 0) + size, worn = size > WORN.one || read > WORN.all; used.set(t, read);
    const finish = (r: Result<object>, keep: boolean) => {
      if (over) return; over = true; clearTimeout(timer); w.signal?.removeEventListener('abort', stop); busy--;
      if (keep && !worn) { t.onMessage(() => {}); t.onError(() => {}); const slot = { t, timer: setTimeout(() => { const i = idle.indexOf(slot); if (i >= 0) { idle.splice(i, 1); t.end(); } }, setup.idleMs ?? 10_000) }; (slot.timer as { unref?(): void }).unref?.(); idle.push(slot); } else t.end();
      w.done(r); next();
    };
    const stop = () => finish(no('cancelled', 'It was stopped.'), false), timer = setTimeout(() => finish(no('timeout', `It took longer than ${Math.max(1, Math.round(w.ms / 1000))} seconds, so it was stopped.`), false), w.ms);
    w.signal?.addEventListener('abort', stop, { once: true });
    t.onMessage(m => { if (m.id === id) finish(m.r as Result<object>, true); });
    t.onError(e => finish(no('failed', /memory/i.test(String((e as Error)?.message ?? (e as { code?: string })?.code ?? e)) ? 'It needs more memory than there is.' : 'The file stopped the reader.'), false));
    try { t.post({ id, op: w.op, args: w.args }); } catch (e) { finish(no('bad-input', `That cannot be read: ${String((e as Error)?.message ?? e)}`), false); }
  };
  async function call<K extends Op>(op: K, args: Ops[K]['in'], o: CallOptions = {}): Promise<Result<Ops[K]['out']>> {
    const bytes = (args as { bytes?: unknown }).bytes, most_ = Math.min(o.maxBytes ?? LIMITS.maxBytes, LIMITS.maxBytes), quick = !!(args as { quick?: boolean }).quick;
    if ('bytes' in args) {
      if (!(bytes instanceof Uint8Array)) return no('bad-input', 'The file must be given as bytes (a Uint8Array).');
      if (!bytes.length) return no('empty', 'The file is empty.');
      if (bytes.length > most_ && !quick) return no('too-large', `The file is larger than ${Math.round(most_ / 1048576) || '<1'} MB.`);
    }
    if (o.signal?.aborted) return no('cancelled', 'It was stopped.');
    /* (a quick look reads a few kilobytes: done here, as handing a large file over would take longer) */
    if (!setup.thread || quick) return work(op, args);
    return new Promise(done => { line.push({ op, args, ms: Math.max(1, Math.min(o.timeoutMs ?? LIMITS.timeoutMs, 600_000)), signal: o.signal, done: done as Waiting['done'] }); next(); });
  }
  return {
    /** What a file is, by its contents: its kind, plain name, pages and anything odd about it. `quick`: only the kind, and
     *  whether its name fits, at once and for a file of any size. */
    identify: (name: string, bytes: Uint8Array, o: CallOptions & { quick?: boolean } = {}) => call('identify', { name, bytes, ...(o.quick ? { quick: true } : {}) }, o),
    /** The words of a file, part by part, and notes on what could not be read. */
    readText: (name: string, bytes: Uint8Array, o: CallOptions & { maxPages?: number } = {}) => call('readText', { name, bytes, maxPages: o.maxPages }, o),
    /** One page (from 1) of a PDF, or a picture, as a PNG this many pixels wide. */
    renderPage: (bytes: Uint8Array, page: number, width: number, o: CallOptions & { maxPixels?: number } = {}) => call('renderPage', { bytes, page, width, maxPixels: o.maxPixels }, o),
    /** A diagram as SVG, from Mermaid text or from boxes and links. */
    draw: (input: string | DrawInput, o: DrawOptions & CallOptions = {}) => { const { signal, timeoutMs, maxBytes, ...options } = o; return call('draw', { input, options }, { signal, timeoutMs, maxBytes }); },
    /** What a photo says about itself: kind, date, camera, place, size. */
    photoInfo: (bytes: Uint8Array, o?: CallOptions) => call('photoInfo', { bytes }, o),
    /** Any photo as a picture that can be shown, the right way up and in screen colours. */
    openPhoto: (bytes: Uint8Array, maxWidth?: number, o: CallOptions & { as?: 'png' | 'rgba' } = {}) => call('openPhoto', { bytes, maxWidth, as: o.as }, o),
    /** A PDF reader for a program that indexes documents: pages with their lines. Unlike the calls above it throws. */
    pdfReader: () => ({ read: async (bytes: Uint8Array, o: { maxPages: number; signal?: AbortSignal; from?: number; ms?: number }) => { const r = await call('pdfLines', { bytes, maxPages: o.maxPages, from: o.from, ms: o.ms }, { signal: o.signal, timeoutMs: 120_000 }); if (!r.ok) throw Object.assign(new Error(r.error.message), { code: r.error.code }); const { v: _v, ok: _ok, ...out } = r; return out; } }),
    version: () => ({ v: FORMAT as 1, kit: setup.version ?? '0', functions: [...OPS.filter(f => f !== 'pdfLines'), 'pdfReader', 'version'] }),
    /** Ends the workers kept ready. */
    close: () => { for (const s of idle.splice(0)) { clearTimeout(s.timer); s.t.end(); } },
  };
}
export type Kit = ReturnType<typeof makeKit>;
