// The kit as a program sees it. Calls run in a worker the program gives (the app's own, or the one beside the kit's
// file: index.ts), at most `workers` at a time; a call past its time, or cancelled, ends its worker and nothing else.
import { FORMAT, type CallOptions, type DrawInput, type DrawOptions, type Op, type Ops, type Result } from './types';
import { no, OPS, work } from './work';

/** A worker, whichever kind: a browser's or Node's. */
export interface Thread { post(m: unknown): void; onMessage(f: (m: { id: number; r: unknown }) => void): void; onError(f: (e: unknown) => void): void; end(): void }
export interface KitSetup { /** makes a worker; without it the work is done where the caller is, and can only be stopped between steps */ thread?: () => Thread; workers?: number; /** ends a worker nobody has used for this long (ms) */ idleMs?: number; version?: string }

export const LIMITS = { timeoutMs: 30_000, maxBytes: 512 * 1024 * 1024 };
const WORN = { one: 20 * 1024 * 1024, all: 150 * 1024 * 1024 };
/** A call from the moment it is made: it is in line, or a worker has it (`free` lets that one go), or it is `over`. */
interface Job { op: Op; args: Ops[Op]['in']; over: boolean; free?: (keep: boolean) => void; done(r: Result<object>): void }
const isSignal = (s: unknown): s is AbortSignal => !!s && typeof (s as AbortSignal).addEventListener === 'function' && typeof (s as AbortSignal).removeEventListener === 'function';
const seconds = (ms: number) => (ms < 950 ? `${+(ms / 1000).toPrecision(1)} seconds` : ms < 1500 ? '1 second' : `${Math.round(ms / 1000)} seconds`);

export function makeKit(setup: KitSetup = {}) {
  const most = setup.workers ?? 2, used = new WeakMap<Thread, number>(), idle: { t: Thread; timer: ReturnType<typeof setTimeout> }[] = [], line: Job[] = []; let busy = 0, seq = 0;
  const next = () => {
    while (busy < most && line.length) {
      const w = line.shift()!; if (w.over) continue;
      const kept = idle.pop(); if (kept) clearTimeout(kept.timer);
      let t: Thread; try { t = kept?.t ?? setup.thread!(); } catch (e) { w.done(no('failed', `The kit's worker could not be started: ${String((e as Error)?.message ?? e)}`)); continue; }
      busy++; const id = ++seq;
      /* (PDFium's memory grows to the largest file read and never shrinks: a worker is ended after a large file, or many) */
      const size = (w.args as { bytes?: Uint8Array }).bytes?.length ?? 0, read = (used.get(t) ?? 0) + size, worn = size > WORN.one || read > WORN.all; used.set(t, read);
      w.free = keep => {
        w.free = undefined; busy--; t.onMessage(() => {}); t.onError(() => {});
        if (keep && !worn) { const slot = { t, timer: setTimeout(() => { const i = idle.indexOf(slot); if (i >= 0) { idle.splice(i, 1); t.end(); } }, setup.idleMs ?? 10_000) }; (slot.timer as { unref?(): void }).unref?.(); idle.push(slot); } else t.end();
      };
      t.onMessage(m => { if (m.id === id) w.done(m.r as Result<object>); });
      t.onError(e => w.done(no('failed', /memory/i.test(String((e as Error)?.message ?? (e as { code?: string })?.code ?? e)) ? 'It needs more memory than there is.' : 'The file stopped the reader.')));
      try { t.post({ id, op: w.op, args: w.args }); } catch (e) { w.done(no('bad-input', `That cannot be read: ${String((e as Error)?.message ?? e)}`)); }
    }
  };
  async function call<K extends Op>(op: K, args: Ops[K]['in'], o: CallOptions | null = {}, usual = LIMITS.timeoutMs): Promise<Result<Ops[K]['out']>> {
    const { signal, timeoutMs, maxBytes } = o ?? {}, a = args as { bytes?: unknown; name?: unknown; input?: unknown; quick?: boolean }, quick = !!a.quick;
    if (signal !== undefined && signal !== null && !isSignal(signal)) return no('bad-input', 'signal must be an AbortSignal.');
    for (const [k, v] of Object.entries({ timeoutMs, maxBytes })) if (v !== undefined && v !== null && !(typeof v === 'number' && v > 0)) return no('bad-input', `${k} must be a number above 0.`);
    if ('name' in a && typeof a.name !== 'string') return no('bad-input', 'The name must be a text.');
    const limit = Math.min(maxBytes ?? LIMITS.maxBytes, LIMITS.maxBytes), size = 'bytes' in a ? (a.bytes as Uint8Array | undefined)?.length : typeof a.input === 'string' ? a.input.length : 0;
    if ('bytes' in a) { if (!(a.bytes instanceof Uint8Array)) return no('bad-input', 'The file must be given as bytes (a Uint8Array).'); if (!size) return no('empty', 'The file is empty.'); }
    if (size! > limit && !quick) return no('too-large', `The ${'bytes' in a ? 'file' : 'text'} is larger than ${limit < 1048576 ? `${Math.max(1, Math.floor(limit / 1024))} KB` : `${Math.round(limit / 1048576)} MB`}.`);
    if (signal?.aborted) return no('cancelled', 'It was stopped.');
    /* (a quick look reads a few kilobytes: done here, as handing a large file over would take longer) */
    if (!setup.thread || quick) return work(op, args);
    /* the time and the stop count from here, also while it waits for a worker */
    return new Promise(give => {
      const ms = Math.min(timeoutMs ?? usual, 600_000), w: Job = { op, args, over: false, done: r => {
        if (w.over) return; w.over = true; clearTimeout(timer); signal?.removeEventListener('abort', stop);
        /* (a worker that ran out of memory, or was stopped, is not used again) */
        const code = r.ok ? '' : r.error.code; w.free?.(!['timeout', 'cancelled', 'failed', 'bad-input'].includes(code) || (code === 'bad-input' && op === 'draw')); give(r as Result<Ops[K]['out']>); next();
      } };
      const stop = () => w.done(no('cancelled', 'It was stopped.')), timer = setTimeout(() => w.done(no('timeout', `It took longer than ${seconds(ms)}, so it was stopped.`)), ms);
      signal?.addEventListener('abort', stop, { once: true }); line.push(w); next();
    });
  }
  return {
    /** What a file is, by its contents: its kind, plain name, pages and anything odd about it. `quick`: only the kind, and
     *  whether its name fits, at once and for a file of any size. */
    identify: (name: string, bytes: Uint8Array, o?: CallOptions & { quick?: boolean }) => call('identify', { name, bytes, ...(o?.quick ? { quick: true } : {}) }, o),
    /** The words of a file, part by part, and notes on what could not be read. */
    readText: (name: string, bytes: Uint8Array, o?: CallOptions & { maxPages?: number }) => call('readText', { name, bytes, maxPages: o?.maxPages }, o),
    /** One page (from 1) of a PDF, or a picture, as a PNG this many pixels wide. */
    renderPage: (bytes: Uint8Array, page: number, width: number, o?: CallOptions & { maxPixels?: number }) => call('renderPage', { bytes, page, width, maxPixels: o?.maxPixels }, o),
    /** A diagram as SVG, from Mermaid text or from boxes and links. */
    draw: (input: string | DrawInput, o?: DrawOptions & CallOptions) => { const { signal, timeoutMs, maxBytes, ...options } = o ?? {}; return call('draw', { input, options }, { signal, timeoutMs, maxBytes }); },
    /** What a photo says about itself: kind, date, camera, place, size. */
    photoInfo: (bytes: Uint8Array, o?: CallOptions) => call('photoInfo', { bytes }, o),
    /** Any photo as a picture that can be shown, the right way up and in screen colours. */
    openPhoto: (bytes: Uint8Array, maxWidth?: number, o?: CallOptions & { as?: 'png' | 'rgba' }) => call('openPhoto', { bytes, maxWidth, as: o?.as }, o),
    /** A PDF reader for a program that indexes documents: pages with their lines. Unlike the calls above it throws. */
    pdfReader: () => ({ read: async (bytes: Uint8Array, o?: CallOptions & { maxPages?: number; from?: number; ms?: number }) => { const r = await call('pdfLines', { bytes, maxPages: o?.maxPages, from: o?.from, ms: o?.ms }, o, 120_000); if (!r.ok) throw Object.assign(new Error(r.error.message), { code: r.error.code }); const { ok: _ok, ...out } = r; return out; } }),
    version: () => ({ v: FORMAT as 1, kit: setup.version ?? '0', functions: [...OPS.filter(f => f !== 'pdfLines'), 'pdfReader', 'version'] }),
    /** Ends the workers kept ready. */
    close: () => { for (const s of idle.splice(0)) { clearTimeout(s.timer); s.t.end(); } },
  };
}
export type Kit = ReturnType<typeof makeKit>;
