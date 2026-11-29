// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest';

// a pretend folder on disk, and the desktop app's commands working on it
const disk = new Map<string, { bytes: Uint8Array; modified: number }>();
const out = new Map<string, Uint8Array>();
const moved: string[] = [];
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string, a: Record<string, unknown> | Uint8Array, o?: { headers: Record<string, string> }) => {
    if (cmd === 'list_watch_folder') return [...disk].map(([name, f]) => ({ name, size: f.bytes.length, modified: f.modified }));
    if (cmd === 'read_watch_file') return disk.get((a as { name: string }).name)!.bytes.buffer;
    if (cmd === 'write_watch_file') { const n = decodeURIComponent(o!.headers['x-name']); out.set(n, a as Uint8Array); return n; }
    if (cmd === 'file_away') { const { name, into } = a as { name: string; into: string }; disk.delete(name); moved.push(`${into}/${name}`); return null; }
    throw new Error(cmd);
  },
}));
const flow = { id: 'F1', name: 'Stamp', steps: [{ step: 'rotate', params: {} }] };
vi.mock('../src/workflow/studio', () => ({
  loadFlows: () => [flow],
  runSteps: async (_f: unknown, inputs: { name: string; bytes: Uint8Array }[]) => inputs[0].name.includes('bad') ? [] : inputs.map(i => ({ name: i.name.replace(/\.\w+$/, '.pdf'), bytes: new Uint8Array([1, 2, 3]) })),
}));

describe('Watched folders', () => {
  beforeEach(() => { disk.clear(); out.clear(); moved.length = 0; localStorage.clear(); (window as unknown as { __TAURI_INTERNALS__: object }).__TAURI_INTERNALS__ = {}; });

  it('waits until a file stops changing, runs it once, writes the result and files the original away', async () => {
    vi.useFakeTimers();
    const W = await import('../src/workflow/watch');
    const { runLog } = await import('../src/workflow/runlog');
    W.addWatch({ flowId: 'F1', inDir: 'C:/In', outDir: 'C:/Out' });
    disk.set('scan.jpg', { bytes: new Uint8Array(10), modified: 1 });
    await vi.advanceTimersByTimeAsync(4100);
    expect(out.size).toBe(0); // seen once: maybe still copying
    disk.set('scan.jpg', { bytes: new Uint8Array(20), modified: 2 }); // it grew
    await vi.advanceTimersByTimeAsync(4100);
    expect(out.size).toBe(0);
    await vi.advanceTimersByTimeAsync(4100); // unchanged now
    expect([...out.keys()]).toEqual(['scan.pdf']);
    expect(moved).toEqual(['Done/scan.jpg']);
    disk.set('bad.txt', { bytes: new Uint8Array(5), modified: 1 });
    await vi.advanceTimersByTimeAsync(8200);
    expect(moved).toContain('Problems/bad.txt');
    const log = runLog();
    expect(log.map(e => [e.file, e.ok, e.source])).toEqual([['bad.txt', false, 'watch'], ['scan.jpg', true, 'watch']]);
    W.removeWatch('F1');
    vi.useRealTimers();
  });

  it('the run log saves as CSV', async () => {
    const { logRun, runLogCsv } = await import('../src/workflow/runlog');
    logRun({ at: Date.UTC(2026, 10, 29, 12), flow: 'Share "safely"', file: 'a.pdf', ok: true, result: 'Done', outputs: ['a.pdf'], ms: 1500, source: 'manual' });
    expect(runLogCsv().split('\r\n')[1]).toBe('"2026-11-29T12:00:00.000Z","Share ""safely""","a.pdf","Done","Done","a.pdf","1.5","By hand"');
  });
});
