/* One Cancel for every tool. While a tool works (not while it waits for an answer in a window), the small progress panel
   shows after half a second, with Cancel. Cancel ends the tool at its next step: what it has made is let go, nothing is
   saved, opened or downloaded any more, and the document is as it was. A tool with a panel of its own (OCR, Split) keeps
   that one. */
import type { ToolContext } from '../tools/types';
import { progress, panelsOpen, Cancelled, type Progress } from './progress';
import { controller } from './state';

/** How long a cancelled tool has to end by itself before the window goes on without it. */
const LET_GO_MS = 700;
const IN_WINDOW = '.dialog-wrap, dialog[open], .studio:not([hidden]), [aria-modal="true"]:not([hidden])';

export interface ToolRun<C extends ToolContext> { ctx: C; /** true when it was cancelled */ run(work: () => Promise<unknown>): Promise<boolean> }

export function cancellable<C extends ToolContext>(ctx: C, label: string): ToolRun<C> {
  const stop = new AbortController(), kept: { doc: string; rev: number }[] = [];
  let pg: Progress | null = null, asking = 0, barred = false, at: [number | null, string | undefined] = [null, undefined];
  const halt = () => { if (stop.signal.aborted) { barred = true; throw new Cancelled(); } };
  const hide = () => { pg?.done(); pg = null; };
  /* shown only while the tool itself works: never over a window that waits for the person, or beside a panel of its own */
  const look = () => {
    if (stop.signal.aborted) return;
    if (asking || panelsOpen(pg) || document.querySelector(IN_WINDOW)) { hide(); return; }
    if (pg) return;
    pg = progress(label); pg.set(...at);
    pg.signal.addEventListener('abort', () => stop.abort(), { once: true });
  };
  /** The same object, but nothing more of it works once Cancel was pressed. */
  const shut = <T extends object>(x: T, own: Partial<Record<string, unknown>> = {}): T => new Proxy(x, {
    get(o, k) {
      if (typeof k === 'string' && k in own) return own[k];
      const v = Reflect.get(o, k, o) as unknown;
      return typeof v === 'function' ? (...a: unknown[]) => { halt(); return (v as (...a: unknown[]) => unknown).apply(o, a); } : v;
    },
  });
  /** A question to the person (or a file being saved where they say): the panel is away while it is open. */
  const wait = <A extends unknown[], R>(f: (...a: A) => Promise<R>) => async (...a: A): Promise<R> => { halt(); asking++; hide(); try { return await f.apply(ctx, a); } finally { asking--; } };
  const apply: typeof controller.apply = async (doc, op) => { halt(); const r = await ctx.controller.apply(doc, op, stop.signal); kept.push({ doc, rev: r.id }); return r; };
  const out = {
    ...ctx, renderer: shut(ctx.renderer), controller: shut(ctx.controller, { apply }), signal: stop.signal,
    step(share: number, text?: string) { at = [share, text]; pg?.set(share, text); },
    form: wait(ctx.form), pickFiles: wait(ctx.pickFiles), pickPdfs: wait(ctx.pickPdfs), askNumber: wait(ctx.askNumber), report: wait(ctx.report), saveFiles: wait(ctx.saveFiles),
    /* (Cancel while the result was already opening: it is closed again, and the file worked on is back in front) */
    async openAsNew(name: string, bytes: Uint8Array) {
      halt();
      const had = new Set(controller.list().map(d => d.id)), front = ctx.docId;
      await ctx.openAsNew(name, bytes);
      if (!stop.signal.aborted) return;
      const { closeDoc, switchDoc } = await import('./actions');
      for (const d of controller.list().filter(x => !had.has(x.id) && x.name === name)) await closeDoc(d.id, true);
      if (front && had.has(front) && controller.list().some(d => d.id === front)) switchDoc(front);
      halt();
    },
    download(name: string, bytes: Uint8Array, type?: string) { halt(); ctx.download(name, bytes, type); },
    toast(m: string, kind?: 'ok' | 'bad' | 'warn') { if (!stop.signal.aborted) ctx.toast(m, kind); },
  } as C;
  return {
    ctx: out,
    async run(work) {
      const beat = setInterval(look, 250);
      const going = Promise.resolve().then(work).then(() => null, e => ({ e }));
      const left = new Promise<'left'>(res => stop.signal.addEventListener('abort', () => setTimeout(() => res('left'), LET_GO_MS), { once: true }));
      try {
        const end = await Promise.race([going, left]);
        /* (it was done before Cancel could stop anything: then it is done) */
        if (!stop.signal.aborted || (end === null && !barred)) { if (end && end !== 'left') throw end.e; return false; }
        for (const k of kept.reverse()) if (controller.list().some(d => d.id === k.doc) && controller.current(k.doc).id === k.rev) controller.undo(k.doc);
        return true;
      } finally { clearInterval(beat); hide(); }
    },
  };
}
