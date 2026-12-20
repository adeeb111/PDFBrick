// MindBot's worker: MindBot runs here, off the page, so answering never holds up editing. It is started the first
// time Ask needs it (client.ts), never before. It reads only through the bridge (bridge.ts), and keeps what it keeps
// in its own store on this PC (IndexedDB "pdfbrick-mindbot"), apart from the old engine's.
import { idbStore, forgetAndCheck } from './store';
import type { Ask, FromWorker, Remote, ToWorker } from './bridge';
import { READS, BOT_CALLS } from './bridge';

const post = (m: FromWorker, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);

/* the bridge: each read waits for the page's answer */
let next = 1;
const waiting = new Map<number, { ok(v: unknown): void; no(e: Error): void }>();
const remote = Object.fromEntries(READS.map(name => [name, (...args: unknown[]) => new Promise((ok, no) => {
  const id = next++; waiting.set(id, { ok, no });
  post({ type: 'call', id, name, args });
})])) as unknown as Remote;

let busy = false;
let started: Promise<{ engine: import('./engine').Engine; store: Awaited<ReturnType<typeof idbStore>> }> | undefined;
const start = () => (started ??= (async () => {
  const store = await idbStore();
  const { createEngine } = await import('./engine');
  return { engine: createEngine(remote, { store, busy: () => busy }), store };
})());

const heapMB = () => { const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory; return m ? Math.round(m.usedJSHeapSize / 1024 / 1024 * 10) / 10 : undefined; };

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === 'reply') { const w = waiting.get(m.id); waiting.delete(m.id); if (w) { if (m.ok) w.ok(m.value); else w.no(new Error(m.error ?? 'failed')); } return; }
  if (m.type === 'busy') { busy = m.busy; return; }
  try {
    if (m.type === 'ask') {
      const t0 = performance.now();
      const { engine } = await start();
      const { reply, why } = await engine.respond(m.ask as Ask);
      const { replyText } = await import('mindbot');
      post({ type: 'answered', id: m.id, reply: { ...reply, plain: safeText(replyText, reply) }, why, ms: Math.round(performance.now() - t0), heapMB: heapMB() });
    } else if (m.type === 'forget') {
      const { engine, store } = await start();
      const report = await forgetAndCheck(engine.bot, store, m.path, m.words);
      /* (read again only when nothing of the old version is left) */
      if (m.relearn && !report.left.length && !report.named.length) await engine.bot.relearn(m.path);
      post({ type: 'forgot', id: m.id, report: { ...report, relearned: !!m.relearn && !report.left.length && !report.named.length } });
    } else if (m.type === 'relearn') {
      const { engine } = await start();
      await engine.bot.relearn(m.path);
      post({ type: 'relearned', id: m.id });
    } else if (m.type === 'mind') {
      const { bot } = (await start()).engine;
      const [mind, machine, curriculum] = await Promise.all([bot.mind(), bot.machine().catch(() => null), bot.curriculum().catch(() => null)]);
      /* (plain data only: what the window draws crosses to the page) */
      const view = JSON.parse(JSON.stringify({ mind, mode: bot.mode(), memory: bot.memory(), machine, curriculum, sources: bot.sources() }));
      post({ type: 'mindView', id: m.id, view });
    } else if (m.type === 'change') {
      const { engine, store } = await start();
      const ok = await engine.bot.change(m.change);
      await store.flush();
      post({ type: 'changed', id: m.id, ok });
    } else if (m.type === 'study') {
      const { engine, store } = await start();
      const r = await engine.bot.study({ slices: 2 });
      await store.flush();
      post({ type: 'studied', id: m.id, slices: r.length });
    } else if (m.type === 'grammar') {
      /* (only the check's own parts load: no files, no memory, nothing learned from the text) */
      const r = await (await start()).engine.bot.grammar(m.text);
      post({ type: 'grammared', id: m.id, issues: r.issues.map(x => ({ at: x.at, len: x.len, kind: x.kind, said: x.said, fix: x.fix, why: x.why, sure: x.sure })), fixed: r.fixed });
    } else if (m.type === 'warm') {
      const t0 = performance.now();
      await (await start()).engine.bot.warm();
      post({ type: 'warmed', id: m.id, ms: Math.round(performance.now() - t0) });
    } else if (m.type === 'bot') {
      if (!(BOT_CALLS as readonly string[]).includes(m.method)) throw new Error(`Not allowed: ${m.method}`);
      const { engine, store } = await start();
      const value = await (engine.bot[m.method] as (...a: unknown[]) => unknown)(...m.args);
      /* (what changed is kept at once; plain data only crosses to the page) */
      if (m.method === 'change' || m.method === 'study') await store.flush();
      post({ type: 'botDone', id: m.id, value: value === undefined ? undefined : JSON.parse(JSON.stringify(value)) });
    } else if (m.type === 'measure') {
      const s = started ? await started : undefined;
      /* (fit: whether MindBot runs light on this PC, and why: MindBot 8f87aac) */
      const fit = s ? await s.engine.bot.fit().catch(() => undefined) : undefined;
      post({ type: 'measured', id: m.id, info: { heapMB: heapMB(), memory: s?.engine.bot.memory(), mode: s?.engine.bot.mode(), fit, keys: s?.store.entries().length ?? 0 } });
    }
  } catch (err) { post({ type: 'failed', id: (m as { id: number }).id, error: String((err as Error)?.message ?? err) }); }
};

const safeText = (f: (r: never) => string, r: unknown) => { try { return f(r as never); } catch { return ''; } };
