// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest';

// a pretend disk with a watched folder C:/In and a results folder C:/Out, and the desktop app's commands on it
const files = new Map<string, { bytes: Uint8Array; modified: number; busy?: boolean }>(); /* key: full path */
const dirs = new Set<string>(['C:/In', 'C:/Out']);
let runs = 0;
const kids = (dir: string) => [...new Set([...files.keys(), ...dirs].filter(p => p.startsWith(`${dir}/`)).map(p => p.slice(dir.length + 1).split('/')[0]))].sort();
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string, a: Record<string, unknown> | Uint8Array, o?: { headers: Record<string, string> }) => {
    const x = a as Record<string, string | undefined>;
    if (cmd === 'list_watch_folder') return kids(x.path!).filter(n => files.has(`${x.path}/${n}`)).map(n => { const f = files.get(`${x.path}/${n}`)!; return { name: n, size: f.bytes.length, modified: f.modified, busy: !!f.busy }; });
    if (cmd === 'forget_watch_folder') return null;
    if (cmd === 'brick_read') return files.get(x.path!)!.bytes.buffer;
    if (cmd === 'brick_write') { files.set(decodeURIComponent(o!.headers['x-path']), { bytes: a as Uint8Array, modified: 1 }); return null; }
    if (cmd === 'brick_disk') {
      const p = x.path!;
      switch (x.opName) {
        case 'list': return kids(p);
        case 'files': return kids(p).filter(n => files.has(`${p}/${n}`));
        case 'exists': return files.has(p) || dirs.has(p);
        case 'isLink': return false;
        case 'mkdir': dirs.add(p); return true;
        case 'remove': if (files.has(p)) files.delete(p); else if (!kids(p).length) dirs.delete(p); else throw new Error('not empty'); return true;
        case 'rename': {
          const to = x.to!;
          if (files.has(to) || dirs.has(to)) throw new Error('cannot');
          if (files.has(p)) { files.set(to, files.get(p)!); files.delete(p); return true; }
          /* a folder: it and everything in it (as the real disks do, in one step) */
          if (!dirs.has(p)) throw new Error('cannot');
          for (const [k, v] of [...files]) if (k.startsWith(`${p}/`)) { files.set(to + k.slice(p.length), v); files.delete(k); }
          for (const k of [...dirs]) if (k === p || k.startsWith(`${p}/`)) { dirs.add(to + k.slice(p.length)); dirs.delete(k); }
          return true;
        }
      }
    }
    throw new Error(cmd);
  },
}));
const flow = { id: 'F1', name: 'Stamp', steps: [{ step: 'test-pdf', params: {} }] };
vi.mock('../src/workflow/studio', () => ({ loadFlows: () => [flow] }));
vi.mock('../src/app/state', () => ({ renderer: null }));
Object.defineProperty(navigator, 'userAgent', { value: 'Linux', configurable: true });
const plainNames = (dir: string) => kids(dir).filter(n => files.has(`${dir}/${n}`));

describe('Watched folders', () => {
  beforeEach(async () => {
    files.clear(); dirs.clear(); dirs.add('C:/In'); dirs.add('C:/Out'); runs = 0; localStorage.clear();
    (window as unknown as { __TAURI_INTERNALS__: object }).__TAURI_INTERNALS__ = {};
    const { register } = await import('../src/bricks/registry');
    register({ id: 'test-pdf', label: 'Make it a PDF', takes: ['pdf', 'image', 'text', 'word', 'sheet', 'slides', 'html', 'other'], mode: 'each', defaults: {}, fields: () => [],
      run: async (items, _p, c) => { runs++; if (items[0].name.includes('bad')) throw new Error('cannot read it'); return items.map(i => ({ ...i, id: c.id(), name: i.name.replace(/\.\w+$/, '.pdf'), read: async () => new Uint8Array([1, 2, 3]) })); } });
    const W = await import('../src/workflow/watch'); W.removeWatch('F1'); W.stop();
  });

  it('waits until a file is finished, takes it, writes the result, files it in Done (or Review with the reason)', async () => {
    vi.useFakeTimers();
    const W = await import('../src/workflow/watch');
    const { runLog } = await import('../src/workflow/runlog');
    W.addWatch({ flowId: 'F1', inDir: 'C:/In', outDir: 'C:/Out' });
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(100);
    files.set('C:/In/scan.jpg', { bytes: new Uint8Array(10), modified: 1 });
    await vi.advanceTimersByTimeAsync(4100);
    files.set('C:/In/scan.jpg', { bytes: new Uint8Array(20), modified: 2 }); /* it grew */
    await vi.advanceTimersByTimeAsync(4100);
    files.get('C:/In/scan.jpg')!.busy = true; /* same size, but another program still has it open */
    await vi.advanceTimersByTimeAsync(4100);
    expect(plainNames('C:/Out')).toEqual([]);
    files.get('C:/In/scan.jpg')!.busy = false;
    await vi.advanceTimersByTimeAsync(4100);
    expect(plainNames('C:/Out')).toEqual(['scan.pdf']);
    expect(plainNames('C:/In/Done')).toEqual(['scan.jpg']);
    files.set('C:/In/bad.txt', { bytes: new Uint8Array(5), modified: 1 });
    await vi.advanceTimersByTimeAsync(8200);
    expect(plainNames('C:/In/Review')).toEqual(['bad.txt', 'bad.txt.reason.txt']);
    expect(new TextDecoder().decode(files.get('C:/In/Review/bad.txt.reason.txt')!.bytes)).toMatch(/cannot read it/);
    expect(runLog().map(e => [e.file, e.ok])).toEqual([['bad.txt', false], ['scan.jpg', true]]);
    vi.useRealTimers();
  });

  it('after a crash: a run that committed is finished, one that had not is taken back and run once', async () => {
    const W = await import('../src/workflow/watch');
    W.addWatch({ flowId: 'F1', inDir: 'C:/In', outDir: 'C:/Out' }); W.stop();
    // run A wrote its marker (a.pdf done) but stopped before the renames; run B had only taken b.pdf
    for (const d of ['C:/In/Processing', 'C:/In/Processing/run-a', 'C:/In/Processing/run-b', 'C:/Out/.pdfbrick-run', 'C:/Out/.pdfbrick-run/run-a']) dirs.add(d);
    files.set('C:/In/Processing/run-a/a.pdf', { bytes: new Uint8Array(3), modified: 1 });
    files.set('C:/Out/.pdfbrick-run/run-a/0', { bytes: new Uint8Array([9]), modified: 1 });
    files.set('C:/Out/.pdfbrick-run/run-a/COMMIT', { bytes: new TextEncoder().encode(JSON.stringify({ outputs: ['a.pdf'], moves: [{ from: 'C:/In/Processing/run-a/a.pdf', dir: 'C:/In/Done' }] })), modified: 1 });
    files.set('C:/In/Processing/run-b/b.pdf', { bytes: new Uint8Array(3), modified: 1 });
    vi.useFakeTimers({ toFake: ['Date'] });
    W.start();
    await vi.waitFor(() => expect(plainNames('C:/In/Done')).toEqual(['a.pdf']));
    expect(plainNames('C:/Out')).toEqual(['a.pdf']);
    // run B is only noted as stale (it may be a PC waking from sleep); a minute later, still stale, it is taken back
    expect(plainNames('C:/In')).toEqual([]);
    W.stop();
    vi.setSystemTime(Date.now() + 120_000);
    W.start();
    await vi.waitFor(() => expect(plainNames('C:/In')).toEqual(['b.pdf'])); /* back in the folder, to be run once */
    expect(runs).toBe(0);
    W.stop();
    vi.useRealTimers();
  });

  it('files that stop changing together run as one batch (so Combine into gets them all)', async () => {
    vi.useFakeTimers();
    const W = await import('../src/workflow/watch');
    W.addWatch({ flowId: 'F1', inDir: 'C:/In', outDir: 'C:/Out' });
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(100);
    files.set('C:/In/one.jpg', { bytes: new Uint8Array(10), modified: 1 });
    files.set('C:/In/two.jpg', { bytes: new Uint8Array(10), modified: 1 });
    await vi.advanceTimersByTimeAsync(8200);
    expect(plainNames('C:/Out')).toEqual(['one.pdf', 'two.pdf']);
    expect(plainNames('C:/In/Done')).toEqual(['one.jpg', 'two.jpg']);
    expect(kids('C:/In')).toEqual(['Done']);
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
    dirs.add('C:/Gone'); files.set('C:/Gone/scan 1.pdf', { bytes: new Uint8Array(3), modified: 1 });
    await vi.advanceTimersByTimeAsync(4100);
    expect(W.watches()).toEqual([]);
    vi.useRealTimers();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Stopped watching C:/Gone: its workflow was deleted.'));
  });
});
