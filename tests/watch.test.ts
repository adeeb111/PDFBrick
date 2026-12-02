// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest';

// a pretend watched folder (with subfolders) and the desktop app's commands working on it
const disk = new Map<string, { bytes: Uint8Array; modified: number; busy?: boolean }>(); /* key: "sub/name" or "name" */
const out = new Map<string, Uint8Array>();
let runs = 0;
const at = (sub: string | undefined, name: string) => (sub ? `${sub}/${name}` : name);
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string, a: Record<string, unknown> | Uint8Array, o?: { headers: Record<string, string> }) => {
    const x = a as Record<string, string | undefined>;
    if (cmd === 'list_watch_folder') return [...disk].filter(([k]) => (x.sub ? k.startsWith(`${x.sub}/`) : !k.includes('/'))).map(([k, f]) => ({ name: k.split('/').pop(), size: f.bytes.length, modified: f.modified, busy: !!f.busy }));
    if (cmd === 'read_watch_file') return disk.get(at(x.sub, x.name!))!.bytes.buffer;
    if (cmd === 'write_watch_file') { const n = decodeURIComponent(o!.headers['x-name']); out.set(n, a as Uint8Array); return n; }
    if (cmd === 'file_away') { const f = disk.get(at(x.from, x.name!))!; disk.delete(at(x.from, x.name!)); disk.set(`${x.into}/${x.name}`, f); return x.name; }
    if (cmd === 'forget_watch_folder') return null;
    throw new Error(cmd);
  },
}));
const flow = { id: 'F1', name: 'Stamp', steps: [{ step: 'rotate', params: {} }] };
vi.mock('../src/workflow/studio', () => ({
  loadFlows: () => [flow],
  runSteps: async (_f: unknown, inputs: { name: string; bytes: Uint8Array }[]) => { runs++; return inputs[0].name.includes('bad') ? [] : inputs.map(i => ({ name: i.name.replace(/\.\w+$/, '.pdf'), bytes: new Uint8Array([1, 2, 3]) })); },
}));

describe('Watched folders', () => {
  beforeEach(async () => {
    disk.clear(); out.clear(); runs = 0; localStorage.clear();
    (window as unknown as { __TAURI_INTERNALS__: object }).__TAURI_INTERNALS__ = {};
    const W = await import('../src/workflow/watch'); W.removeWatch('F1'); W.stop();
  });

  it('waits until a file is finished, takes it into Processing, writes the result, files it in Done', async () => {
    vi.useFakeTimers();
    const W = await import('../src/workflow/watch');
    const { runLog } = await import('../src/workflow/runlog');
    W.addWatch({ flowId: 'F1', inDir: 'C:/In', outDir: 'C:/Out' });
    disk.set('scan.jpg', { bytes: new Uint8Array(10), modified: 1 });
    await vi.advanceTimersByTimeAsync(4100);
    disk.set('scan.jpg', { bytes: new Uint8Array(20), modified: 2 }); /* it grew */
    await vi.advanceTimersByTimeAsync(4100);
    disk.get('scan.jpg')!.busy = true; /* same size, but another program still has it open */
    await vi.advanceTimersByTimeAsync(4100);
    expect(out.size).toBe(0);
    disk.get('scan.jpg')!.busy = false;
    await vi.advanceTimersByTimeAsync(4100);
    expect([...out.keys()]).toEqual(['scan.pdf']);
    expect([...disk.keys()]).toEqual(['Done/scan.jpg']);
    disk.set('bad.txt', { bytes: new Uint8Array(5), modified: 1 });
    await vi.advanceTimersByTimeAsync(8200);
    expect(disk.has('Problems/bad.txt')).toBe(true);
    expect(runLog().map(e => [e.file, e.ok])).toEqual([['bad.txt', false], ['scan.jpg', true]]);
    vi.useRealTimers();
  });

  it('after a crash, a file whose results were written is only filed away, not run again', async () => {
    const W = await import('../src/workflow/watch');
    W.addWatch({ flowId: 'F1', inDir: 'C:/In', outDir: 'C:/Out' }); W.stop();
    disk.set('Processing/a.pdf', { bytes: new Uint8Array(3), modified: 1 });
    disk.set('Processing/b.pdf', { bytes: new Uint8Array(3), modified: 1 });
    localStorage.setItem('pdfbrick.watch.journal', JSON.stringify([{ inDir: 'C:/In', name: 'a.pdf', stage: 'written', outputs: ['a.pdf'] }, { inDir: 'C:/In', name: 'b.pdf', stage: 'processing', outputs: [] }]));
    W.start();
    await vi.waitFor(() => expect(disk.has('Done/a.pdf') && disk.has('Done/b.pdf')).toBe(true));
    expect(runs).toBe(1); /* only b ran again */
    expect(JSON.parse(localStorage.getItem('pdfbrick.watch.journal') || '[]')).toEqual([]);
  });

  it('writes the journal once when results are written and once at the end of the pass, not three times a file', async () => {
    vi.useFakeTimers();
    const W = await import('../src/workflow/watch');
    W.addWatch({ flowId: 'F1', inDir: 'C:/In', outDir: 'C:/Out' });
    await vi.advanceTimersByTimeAsync(100);
    disk.set('one.jpg', { bytes: new Uint8Array(10), modified: 1 });
    disk.set('two.jpg', { bytes: new Uint8Array(10), modified: 1 });
    await vi.advanceTimersByTimeAsync(4100);
    const seen: string[] = [], real = localStorage.setItem.bind(localStorage);
    const set = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => { if (k === 'pdfbrick.watch.journal') seen.push(v); real(k, v); });
    await vi.advanceTimersByTimeAsync(4100);
    set.mockRestore();
    expect([...out.keys()].sort()).toEqual(['one.pdf', 'two.pdf']);
    /* each file's "written" entry at once, then the emptied journal at the end of the pass */
    expect(seen.map(v => JSON.parse(v).map((s: { name: string; stage: string }) => `${s.name}:${s.stage}`))).toEqual([['one.jpg:written'], ['two.jpg:written'], []]);
    vi.useRealTimers();
  });

  it('refuses folders that would make files run in circles', async () => {
    const { loopProblem } = await import('../src/workflow/watch');
    expect(loopProblem({ flowId: 'A', inDir: 'C:/In', outDir: 'c:/in/' }, [])).toMatch(/is the folder being watched/);
    expect(loopProblem({ flowId: 'A', inDir: 'C:/In', outDir: 'C:/In/Out' }, [])).toMatch(/inside the folder being watched/);
    const b = { flowId: 'B', inDir: 'C:/Out', outDir: 'C:/Mid' }, c = { flowId: 'C', inDir: 'C:/Mid', outDir: 'C:/In' };
    expect(loopProblem({ flowId: 'A', inDir: 'C:/In', outDir: 'C:/Out' }, [b, c])).toMatch(/run in circles/);
    expect(loopProblem({ flowId: 'A', inDir: 'C:/In', outDir: 'C:/Out' }, [b])).toBe('');
  });

  it('the run log saves as CSV', async () => {
    const { logRun, runLogCsv } = await import('../src/workflow/runlog');
    logRun({ at: Date.UTC(2026, 10, 29, 12), flow: 'Share "safely"', file: 'a.pdf', ok: true, result: 'Done', outputs: ['a.pdf'], ms: 1500, source: 'manual' });
    expect(runLogCsv().split('\r\n')[1]).toBe('"2026-11-29T12:00:00.000Z","Share ""safely""","a.pdf","Done","Done","a.pdf","1.5","By hand"');
  });

  it('the run log is kept in memory and written once after a busy moment', async () => {
    vi.useFakeTimers();
    const { logRun, runLog, clearRunLog } = await import('../src/workflow/runlog');
    clearRunLog();
    for (let i = 0; i < 20; i++) logRun({ at: i, flow: 'F', file: `${i}.pdf`, ok: true, result: 'Done', outputs: [], ms: 1, source: 'watch' });
    expect(runLog().length).toBe(20);
    expect(localStorage.getItem('pdfbrick.runlog')).toBeNull();   /* nothing written yet */
    vi.advanceTimersByTime(2000);
    expect(JSON.parse(localStorage.getItem('pdfbrick.runlog')!).length).toBe(20);
    vi.useRealTimers();
  });

  it('a watch whose workflow was deleted stops, and says so, instead of leaving files no one runs', async () => {
    vi.useFakeTimers();
    const W = await import('../src/workflow/watch');
    W.addWatch({ flowId: 'gone', inDir: 'C:/Gone', outDir: 'C:/Out' });
    disk.set('scan 1.pdf', { bytes: new Uint8Array(3), modified: 1 });
    await vi.advanceTimersByTimeAsync(4100);
    expect(W.watches()).toEqual([]);
    vi.useRealTimers();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Stopped watching C:/Gone: its workflow was deleted.'));
  });
});
