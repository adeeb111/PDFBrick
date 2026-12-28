// The kit's shell (kit/src): limits, stopping, answers instead of crashes; that it has no window, and that the app uses
// every one of its functions (code nothing uses is not kept).
import { describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { makeKit, type Thread } from '../kit/src/client';

const files = (d: string): string[] => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? files(p) : /\.ts$/.test(n) && !n.endsWith('.d.ts') ? [p.replace(/\\/g, '/')] : []; });
const B = new Uint8Array([1, 2, 3]);
/** A worker that answers after `ms`, or never. */
const fake = (ms: number | null, log: string[] = []) => (): Thread => { let hear: (m: { id: number; r: unknown }) => void = () => {}, err: (e: unknown) => void = () => {}, ended = false; log.push('start');
  return { post: m => { const { id, op } = m as { id: number; op: string }; if (ms === -1) setTimeout(() => err(new Error('worker out of memory')), 1); else if (ms !== null) setTimeout(() => { if (!ended) hear({ id, r: { v: 1, ok: true, kind: op } }); }, ms); }, onMessage: f => { hear = f; }, onError: f => { err = f; }, end: () => { ended = true; log.push('end'); } }; };

describe('the shell', () => {
  it('refuses what is no file, an empty one and one too large, before any worker', async () => {
    const log: string[] = [], k = makeKit({ thread: fake(1, log) });
    expect(await k.identify('a', 'text' as never)).toMatchObject({ ok: false, error: { code: 'bad-input' } }); expect(await k.identify('a', new Uint8Array())).toMatchObject({ error: { code: 'empty' } });
    expect(await k.identify('a', B, { maxBytes: 2 })).toMatchObject({ error: { code: 'too-large' } }); expect(await k.identify('a', B, { signal: AbortSignal.abort() })).toMatchObject({ error: { code: 'cancelled' } }); expect(log).toEqual([]);
  });
  it('a call past its time or stopped ends its worker; the next one works, and a good worker is used again', async () => {
    const log: string[] = [], k = makeKit({ thread: fake(null, log) }), a = new AbortController();
    expect(await k.identify('a', B, { timeoutMs: 5 })).toMatchObject({ error: { code: 'timeout' } }); const p = k.identify('a', B, { signal: a.signal }); a.abort(); expect(await p).toMatchObject({ error: { code: 'cancelled' } }); expect(log).toEqual(['start', 'end', 'start', 'end']);
    const good: string[] = [], g = makeKit({ thread: fake(1, good) }); for (let i = 0; i < 5; i++) expect(await g.identify('a', B)).toMatchObject({ ok: true }); expect(good).toEqual(['start']); g.close(); expect(good).toEqual(['start', 'end']);
  });
  it('a worker that falls over is told, and never takes the others along; at most two run at once', async () => {
    const dead = makeKit({ thread: fake(-1) }); expect(await dead.identify('a', B)).toMatchObject({ ok: false, error: { code: 'failed', message: expect.stringContaining('memory') } });
    const none = makeKit({ thread: () => { throw new Error('no'); } }); expect(await none.identify('a', B)).toMatchObject({ error: { code: 'failed' } });
    const log: string[] = [], k = makeKit({ thread: fake(5, log) }); expect((await Promise.all(Array.from({ length: 9 }, () => k.identify('a', B)))).every(r => r.ok)).toBe(true); expect(log).toEqual(['start', 'start']); k.close();
  });
  it('time and stopping count from the call, also in line; a wrong signal, options or name is told, and nothing is held up by it', async () => {
    const k = makeKit({ thread: fake(null) }), t0 = Date.now(), all = await Promise.all(Array.from({ length: 6 }, () => k.identify('a', B, { timeoutMs: 40 }))); expect(all.every(r => !r.ok && r.error.code === 'timeout')).toBe(true); expect(Date.now() - t0).toBeLessThan(400);
    const a = new AbortController(), l = [k.identify('a', B, { timeoutMs: 300 }), k.identify('a', B, { timeoutMs: 300 })], last = k.identify('a', B, { signal: a.signal }), t1 = Date.now(); a.abort(); expect(await last).toMatchObject({ error: { code: 'cancelled' } }); expect(Date.now() - t1).toBeLessThan(100); await Promise.all(l);
    const g = makeKit({ thread: fake(1) }); for (const o of [{ signal: {} }, { signal: 1 }, { timeoutMs: NaN }, { timeoutMs: -1 }, { maxBytes: 'x' }]) expect(await g.draw('graph TD', o as never), JSON.stringify(o)).toMatchObject({ ok: false, error: { code: 'bad-input' } });
    expect(await g.draw('graph TD', null as never)).toMatchObject({ ok: true }); expect(await g.identify(3 as never, B)).toMatchObject({ error: { code: 'bad-input' } }); expect(await g.draw('x'.repeat(5000), { maxBytes: 2048 })).toMatchObject({ error: { code: 'too-large', message: 'The text is larger than 2 KB.' } });
    await expect(g.pdfReader().read(B, { maxBytes: 2 })).rejects.toMatchObject({ code: 'too-large' }); expect(await makeKit({ thread: fake(null) }).identify('a', B, { timeoutMs: 300 })).toMatchObject({ error: { message: 'It took longer than 0.3 seconds, so it was stopped.' } });
  });
  it('a worker that answered "failed" (its memory is full) is ended at once', async () => { const log: string[] = [], thread = (): Thread => { log.push('start'); let hear: (m: { id: number; r: unknown }) => void = () => {}; return { post: m => { setTimeout(() => hear({ id: (m as { id: number }).id, r: { v: 1, ok: false, error: { code: 'failed', message: 'x' } } }), 1); }, onMessage: f => { hear = f; }, onError: () => {}, end: () => { log.push('end'); } }; }; const k = makeKit({ thread }); await k.identify('a', B); expect(log).toEqual(['start', 'end']); });
  it('an idle worker is let go', async () => { vi.useFakeTimers(); try { const log: string[] = [], k = makeKit({ thread: fake(1, log), idleMs: 50 }), p = k.identify('a', B); await vi.advanceTimersByTimeAsync(2); await p; await vi.advanceTimersByTimeAsync(60); expect(log).toEqual(['start', 'end']); } finally { vi.useRealTimers(); } });
});

/** Everything the kit loads, followed from its two entries. */
function reached(): string[] {
  const seen = new Set<string>(), todo = ['kit/src/index.ts', 'kit/src/worker.ts'];
  while (todo.length) {
    const f = todo.pop()!; if (seen.has(f)) continue; seen.add(f);
    const src = readFileSync(f, 'utf8').replace(/^\s*import type [^;]+;/gm, '');
    for (const m of src.matchAll(/(?:from|import\()\s*'(\.[^'?]+)'/g)) { const p = join(f, '..', m[1]).replace(/\\/g, '/'), at = [`${p}.ts`, p, `${p}/index.ts`].find(x => { try { return statSync(x).isFile(); } catch { return false; } }); if (at?.endsWith('.ts')) todo.push(at); }
  }
  return [...seen];
}
describe('what it is made of', () => {
  it('no window, no Tauri, no language files, nothing of the PDF writer in the drawing', () => {
    const all = reached(); expect(all.length).toBeGreaterThan(10);
    const code = (f: string) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
    const bad = all.flatMap(f => { const s = code(f); return [/\bdocument\.(?:createElement|query|body|head|getElement|documentElement)/, /\bwindow\./, /\blocalStorage\b/, /@tauri-apps/, /\bXMLHttpRequest\b/].filter(r => r.test(s)).map(r => `${f}: ${r.source}`); }); expect(bad).toEqual([]);
    expect(all.filter(f => /i18n\/i18n\.ts$|app\/(?!kit)/.test(f))).toEqual([]);
  });
  it('the app uses every function of it', () => {
    const app = files('src').map(f => readFileSync(f, 'utf8')).join('\n');
    for (const f of Object.keys(makeKit()).filter(k => k !== 'close')) expect(new RegExp(`\\bkit\\.${f}\\(`).test(app), `kit.${f} is not used by the app`).toBe(true);
  });
});
