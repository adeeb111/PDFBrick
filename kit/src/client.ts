// The kit as a program sees it. Calls run in a worker the program gives (the app's own, or the one beside the kit's
// file: index.ts), at most `workers` at a time; a call past its time, or cancelled, ends its worker and nothing else.
import { FORMAT, type CallOptions, type DrawInput, type DrawOptions, type Op, type Ops, type Result } from './types';
import { no, OPS, work } from './work';
import { lettersOf } from './letters';
import { photoHead, photoKind } from '../../src/formats/photo-kind';

/** A worker, whichever kind: a browser's or Node's. */
export interface Thread { post(m: unknown): void; onMessage(f: (m: { id: number; r: unknown }) => void): void; onError(f: (e: unknown) => void): void; end(): void }
export interface KitSetup { /** makes a worker; without it the work is done where the caller is, and can only be stopped between steps */ thread?: () => Thread; workers?: number; /** ends a worker nobody has used for this long (ms) */ idleMs?: number; version?: string;
  /** told once when the workers cannot be started at all; the work is then done where the caller is. Without it such calls fail */ alone?: (why: string) => void }

export const LIMITS = { timeoutMs: 30_000, maxBytes: 512 * 1024 * 1024 };
const WORN = { one: 20 * 1024 * 1024, all: 150 * 1024 * 1024 };
/** A call from the moment it is made: it is in line, or a worker has it (`free` lets that one go), or it is `over`. */
interface Job { op: Op; args?: Ops[Op]['in']; /** when its time is up */ until: number; /** it did not begin at once */ waited?: boolean; /** it takes hundreds of megabytes: only one of these runs at a time */ large: boolean; over: boolean; /** its time, in words */ said: string; free?: (keep: boolean) => void; done(r: Result<object>): void }
const isSignal = (s: unknown): s is AbortSignal => !!s && typeof (s as AbortSignal).addEventListener === 'function' && typeof (s as AbortSignal).removeEventListener === 'function';
const seconds = (ms: number) => (ms < 950 ? `${+(ms / 1000).toPrecision(1)} seconds` : ms < 1500 ? '1 second' : `${Math.round(ms / 1000)} seconds`);

/** Pixels of a picture from which on a call takes hundreds of megabytes, and its worker is ended after it. */
const LARGE = 20_000_000;
function isLarge(op: Op, args: Ops[Op]['in']): boolean {
  if (op !== 'openPhoto' && op !== 'renderPage') return false;
  const { bytes, width = 0 } = args as { bytes: Uint8Array; width?: number };
  try {
    const kind = photoKind(bytes); if (!kind) return width * width * 1.4 > LARGE;
    /* (a RAW file would have to be searched for its preview) */
    if (kind === 'raw') return bytes.length > WORN.one; const h = photoHead(bytes, kind); return h.w * h.h > LARGE;
  } catch { return false; }
}

export function makeKit(setup: KitSetup = {}) {
  /* (without its worker the kit has one reader, which reads one file at a time; a call past its time, or stopped, has its
     answer then, though what it began can only end by itself) */
  let own: Promise<unknown> = Promise.resolve();
  const here = <K extends Op>(op: K, args: Ops[K]['in'], ms: number, said: string, signal?: AbortSignal | null) => new Promise<Result<Ops[K]['out']>>(give => {
    let over = false; const end = (r: Result<Ops[K]['out']>) => { if (over) return; over = true; clearTimeout(timer); signal?.removeEventListener('abort', stop); give(r); };
    const stop = () => end(no('cancelled', 'It was stopped.')), timer = setTimeout(() => end(no('timeout', `It took longer than ${said}, so it was stopped.`)), ms);
    signal?.addEventListener('abort', stop, { once: true }); own = own.then(() => (over ? undefined : work(op, args).then(end)));
  });
  const most = setup.workers ?? 2, used = new WeakMap<Thread, number>(), up = new WeakSet<Thread>(), idle: { t: Thread; timer: ReturnType<typeof setTimeout> }[] = [], line = new Set<Job>(), running = new Set<Job>(); let busy = 0, seq = 0, going = false, alone = false;
  const late = (w: Job) => no('timeout', `It took longer than ${w.said}, so it was stopped.`);
  /** The next call in line that may run now. */
  const first = (): Job | undefined => { const big = [...running].some(w => w.large); for (const w of line) if (!(big && w.large)) return w; return undefined; };
  /* (a call that ends at once asks for the next one: that is left to the loop already going, or thousands of them in line
     would be one inside the other) */
  const next = () => { if (going) return; going = true; try { for (let w; busy < most && (w = first());) start(w); } finally { going = false; } };
  const start = (w: Job) => {
    line.delete(w); if (w.over) return; if (w.waited && Date.now() >= w.until) { w.done(late(w)); return; }
    const kept = idle.pop(), args = w.args!; if (kept) clearTimeout(kept.timer);
    /* (the reader itself cannot be started: that is not the file's fault) */
    const lost = (e: unknown) => { const why = String((e as Error)?.message ?? e); if (!setup.alone) { w.done(no('failed', 'The part that reads files could not be started.')); return; } if (!alone) { alone = true; setup.alone(why); } w.free?.(false); void here(w.op, args, Math.max(1, w.until - Date.now()), w.said).then(r => w.done(r)); };
    let t: Thread; try { t = kept?.t ?? setup.thread!(); } catch (e) { lost(e); return; }
    busy++; running.add(w); const id = ++seq;
    /* (PDFium's memory grows to the largest file read and never shrinks: a worker is ended after a large file, a large
       picture, or many) */
    const size = (args as { bytes?: Uint8Array }).bytes?.length ?? 0, read = (used.get(t) ?? 0) + size; let worn = w.large || size > WORN.one || read > WORN.all; used.set(t, read);
    w.free = keep => {
      w.free = undefined; busy--; running.delete(w); t.onMessage(() => {}); t.onError(() => {});
      if (keep && !worn && !alone) {
        const out = () => { const i = idle.indexOf(slot); if (i >= 0) { idle.splice(i, 1); clearTimeout(slot.timer); t.end(); } }, slot = { t, timer: setTimeout(out, setup.idleMs ?? 10_000) };
        /* (one that dies while it waits is not used again) */
        (slot.timer as { unref?(): void }).unref?.(); t.onError(out); idle.push(slot);
      } else t.end();
    };
    t.onMessage(m => { if (m.id === 0) { up.add(t); return; } if (m.id !== id) return; up.add(t); const r = m.r as Result<{ width?: number; height?: number }>; if (r.ok && (r.width ?? 0) * (r.height ?? 0) > LARGE && w.op !== 'draw' && w.op !== 'photoInfo') worn = true; w.done(r); });
    t.onError(e => { const why = String((e as Error)?.message ?? (e as { code?: string })?.code ?? e); if (/memory/i.test(why)) w.done(no('failed', 'It needs more memory than there is.')); else if (setup.alone && !up.has(t)) lost(e); else w.done(no('failed', 'The file stopped the reader.')); });
    try { t.post({ id, op: w.op, args }); } catch { w.done(no('bad-input', 'That cannot be read: only plain data can be given.')); }
  };
  async function call<K extends Op>(op: K, args: Ops[K]['in'], o: CallOptions | null = {}, usual = LIMITS.timeoutMs): Promise<Result<Ops[K]['out']>> {
    const { signal, timeoutMs, maxBytes } = o ?? {}, a = args as { bytes?: unknown; name?: unknown; input?: unknown; quick?: boolean }, quick = !!a.quick;
    if (signal !== undefined && signal !== null && !isSignal(signal)) return no('bad-input', 'signal must be an AbortSignal.');
    const pages = (args as { maxPages?: unknown }).maxPages; if (pages !== undefined && pages !== null && !(typeof pages === 'number' && pages >= 0)) return no('bad-input', 'maxPages must be a number, 0 or more.');
    const { from, ms } = args as { from?: unknown; ms?: unknown }; if (from !== undefined && from !== null && !(typeof from === 'number' && from >= 1)) return no('bad-input', 'from must be a page number, 1 or more.');
    if (ms !== undefined && ms !== null && !(typeof ms === 'number' && ms >= 0)) return no('bad-input', 'ms must be a number, 0 or more.');
    for (const [k, v] of Object.entries({ timeoutMs, maxBytes })) if (v !== undefined && v !== null && !(typeof v === 'number' && v > 0)) return no('bad-input', `${k} must be a number above 0.`);
    if ('name' in a && typeof a.name !== 'string') return no('bad-input', 'The name must be a text.');
    const limit = Math.min(maxBytes ?? LIMITS.maxBytes, LIMITS.maxBytes), size = 'bytes' in a ? (a.bytes as Uint8Array | undefined)?.length : typeof a.input === 'string' ? a.input.length : a.input && typeof a.input === 'object' ? lettersOf(a.input as DrawInput, limit) : 0;
    if ('bytes' in a) { if (!(a.bytes instanceof Uint8Array)) return no('bad-input', 'The file must be given as bytes (a Uint8Array).'); if ((a.bytes.buffer as ArrayBuffer & { detached?: boolean }).detached) return no('bad-input', 'The bytes are no longer there: they were handed over to another thread.'); if (!size) return no('empty', 'The file is empty.'); }
    if (size! > limit && !(quick && !maxBytes)) return no('too-large', `The ${'bytes' in a ? 'file' : 'text'} is larger than ${limit < 1024 ? `${limit} bytes` : limit < 1048576 ? `${Math.floor(limit / 1024)} KB` : `${Math.round(limit / 1048576)} MB`}.`);
    if (signal?.aborted) return no('cancelled', 'It was stopped.');
    /* (a quick look reads a few kilobytes: done here, as handing a large file over would take longer) */
    if (!setup.thread || quick) return work(op, args);
    if (alone) { const ms = Math.min(timeoutMs ?? usual, 600_000); return here(op, args, ms, seconds(ms), signal); }
    /* the time and the stop count from here, also while it waits for a worker */
    return new Promise(give => {
      const ms = Math.min(timeoutMs ?? usual, 600_000), w: Job = { op, args, until: Date.now() + ms, large: isLarge(op, args), said: seconds(ms), over: false, done: r => {
        if (w.over) return; w.over = true; w.args = undefined; line.delete(w); clearTimeout(timer); signal?.removeEventListener('abort', stop);
        /* (a worker that ran out of memory, or was stopped, is not used again) */
        const code = r.ok ? '' : r.error.code; w.free?.(!['timeout', 'cancelled', 'failed', 'bad-input'].includes(code) || (code === 'bad-input' && op === 'draw')); give(r as Result<Ops[K]['out']>); next();
      } };
      const stop = () => w.done(no('cancelled', 'It was stopped.')), timer = setTimeout(() => w.done(late(w)), ms);
      signal?.addEventListener('abort', stop, { once: true }); line.add(w); next(); w.waited = true;
    });
  }
  /* (a file's bytes are not copied when a call waits in line: they must stay as they are until it has answered) */
  return {
    /** What a file is, by its contents: its kind, plain name, pages and anything odd about it. `quick`: only the kind, and
     *  whether its name fits, at once, where the caller is, and for a file of any size (timeoutMs does not count then). */
    identify: (name: string, bytes: Uint8Array, o?: CallOptions & { quick?: boolean }) => call('identify', { name, bytes, ...(o?.quick ? { quick: true } : {}) }, o),
    /** The words of a file, part by part, and notes on what could not be read. `maxPages`: of a PDF or a presentation;
     *  other files are read whole. */
    readText: (name: string, bytes: Uint8Array, o?: CallOptions & { maxPages?: number }) => call('readText', { name, bytes, maxPages: o?.maxPages }, o),
    /** One page (from 1) of a PDF, or a picture, as a PNG this many pixels wide. */
    renderPage: (bytes: Uint8Array, page: number, width: number, o?: CallOptions & { maxPixels?: number }) => call('renderPage', { bytes, page, width, maxPixels: o?.maxPixels }, o),
    /** A diagram as SVG, from Mermaid text or from boxes and links. */
    draw: (input: string | DrawInput, o?: DrawOptions & CallOptions) => { const { signal, timeoutMs, maxBytes, ...options } = o ?? {}; return call('draw', { input, options }, { signal, timeoutMs, maxBytes }); },
    /** What a photo says about itself: kind, date, camera, place, size. */
    photoInfo: (bytes: Uint8Array, o?: CallOptions) => call('photoInfo', { bytes }, o),
    /** Any photo as a picture that can be shown, the right way up and in screen colours. */
    openPhoto: (bytes: Uint8Array, maxWidth?: number, o?: CallOptions & { as?: 'png' | 'rgba'; ownColours?: boolean }) => call('openPhoto', { bytes, maxWidth, as: o?.as, ...(o?.ownColours ? { ownColours: true } : {}) }, o),
    /** A PDF reader for a program that indexes documents: pages with their lines. Unlike the calls above it throws. */
    pdfReader: () => ({ read: async (bytes: Uint8Array, o?: CallOptions & { maxPages?: number; from?: number; ms?: number }) => { const r = await call('pdfLines', { bytes, maxPages: o?.maxPages, from: o?.from, ms: o?.ms }, o, 120_000); if (!r.ok) throw Object.assign(new Error(r.error.message), { code: r.error.code }); const { ok: _ok, ...out } = r; return out; } }),
    version: () => ({ v: FORMAT as 1, kit: setup.version ?? '0', functions: [...OPS.filter(f => f !== 'pdfLines'), 'pdfReader', 'version', 'close'] }),
    /** Ends every worker: calls still running or in line answer 'cancelled'. A call made later starts a new one. */
    close: () => { going = true; for (const w of [...line, ...running]) w.done(no('cancelled', 'It was stopped.')); going = false; for (const s of idle.splice(0)) { clearTimeout(s.timer); s.t.end(); } },
  };
}
export type Kit = ReturnType<typeof makeKit>;
