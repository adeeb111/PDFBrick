// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// a pretend disk with a watched folder C:/In and a results folder C:/Out, and the desktop app's commands on it
const files = new Map<string, { bytes: Uint8Array; modified: number; busy?: boolean }>(); /* key: full path */
const dirs = new Set<string>(['C:/In', 'C:/Out']);
let runs = 0, gone = false;
const forgot: string[] = [], tray: unknown[] = [];
let noTray = false;
const refused = new Set<string>();
const kids = (dir: string) => [...new Set([...files.keys(), ...dirs].filter(p => p.startsWith(`${dir}/`)).map(p => p.slice(dir.length + 1).split('/')[0]))].sort();
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string, a: Record<string, unknown> | Uint8Array, o?: { headers: Record<string, string> }) => {
    const x = a as Record<string, string | undefined>;
    if (cmd === 'list_watch_folder' && gone) throw new Error('the network is down');
    if (cmd === 'list_watch_folder') return kids(x.path!).filter(n => files.has(`${x.path}/${n}`)).map(n => { const f = files.get(`${x.path}/${n}`)!; return { name: n, size: f.bytes.length, modified: f.modified, busy: !!f.busy, refused: refused.has(n) }; });
    if (cmd === 'set_tray' || cmd === 'set_autostart') { if (noTray && (a as { on: boolean }).on) throw 'This desktop shows no tray icons, so PDFBrick cannot stay in the tray.'; tray.push([cmd, (a as { on: boolean }).on]); return null; }
    if (cmd === 'forget_watch_folder') { forgot.push(x.path!); return null; }
    if (cmd === 'brick_read') { const f = files.get(x.path!); if (!f) throw new Error('not there'); return f.bytes.slice().buffer; }
    if (cmd === 'brick_write') { files.set(decodeURIComponent(o!.headers['x-path']), { bytes: a as Uint8Array, modified: 1 }); return null; }
    if (cmd === 'brick_disk') {
      const p = x.path!;
      switch (x.opName) {
        case 'list': if (!dirs.has(p)) throw new Error('no such folder'); return kids(p);
        case 'entries': return kids(p).filter(n => files.has(`${p}/${n}`)).map(n => ({ name: n, size: files.get(`${p}/${n}`)!.bytes.length, modified: files.get(`${p}/${n}`)!.modified, busy: !!files.get(`${p}/${n}`)!.busy }));
        case 'files': return kids(p).filter(n => files.has(`${p}/${n}`));
        case 'exists': return files.has(p) || dirs.has(p);
        case 'isLink': return false;
        case 'mkdir': dirs.add(p); return true;
        case 'remove': if (files.has(p)) files.delete(p); else if (!kids(p).length) dirs.delete(p); else throw new Error('not empty'); return true;
        case 'rename': if (dirs.has(p) && !dirs.has(x.to!)) { for (const k of [...files.keys()]) if (k.startsWith(`${p}/`)) { files.set(x.to! + k.slice(p.length), files.get(k)!); files.delete(k); } dirs.delete(p); dirs.add(x.to!); return true; }
          if (!files.has(p) || files.has(x.to!)) throw new Error('cannot'); files.set(x.to!, files.get(p)!); files.delete(p); return true;
      }
    }
    throw new Error(cmd);
  },
}));
const flow = { id: 'F1', name: 'Stamp', steps: [{ step: 'test-pdf', params: {} }] };
vi.mock('../src/workflow/store', () => ({ loadFlows: () => [flow] }));
vi.mock('../src/app/state', () => ({ renderer: null }));
Object.defineProperty(navigator, 'userAgent', { value: 'Linux', configurable: true });
const plainNames = (dir: string) => kids(dir).filter(n => files.has(`${dir}/${n}`));

/** A run that has begun is done (its modules load in real time, which the pretend clock does not wait for). */
const soon = async (done: () => boolean) => { for (let i = 0; i < 100 && !done(); i++) { await vi.dynamicImportSettled(); await vi.advanceTimersByTimeAsync(20); } };

describe('Watched folders', () => {
  afterEach(() => { vi.useRealTimers(); });
  beforeEach(async () => {
    files.clear(); dirs.clear(); dirs.add('C:/In'); dirs.add('C:/Out'); runs = 0; localStorage.clear();
    (window as unknown as { __TAURI_INTERNALS__: object }).__TAURI_INTERNALS__ = {};
    const { brick, register } = await import('../src/bricks/registry');
    if (!brick('test-pdf')) register({ id: 'test-pdf', label: 'Make it a PDF', takes: ['pdf', 'image', 'text', 'word', 'sheet', 'slides', 'html', 'other'], mode: 'each', defaults: {}, fields: () => [],
      run: async (items, _p, c) => { runs++; if (items[0].name.includes('bad')) throw new Error('cannot read it'); return items.map(i => ({ ...i, id: c.id(), name: i.name.replace(/\.\w+$/, '.pdf'), read: async () => new Uint8Array([1, 2, 3]) })); } });
    gone = false; forgot.length = 0;
    /* (loaded now: the pretend clock does not wait for them) */
    await Promise.all([import('../src/bricks/folder'), import('../src/bricks/app-disk'), import('../src/bricks/studio-flow'), import('../src/bricks/probe'), import('../src/bricks/safe'), import('../src/bricks/sha256'), import('../src/workflow/runlog'), import('../src/app/dom'), import('../src/terminal/mounts')]);
    const W = await import('../src/workflow/watch'); W.removeWatch('F1'); W.stop();
  });

  it('the last watch takes the tray and the start at sign-in with it; another one asks again', async () => {
    const W = await import('../src/workflow/watch'); tray.length = 0;
    W.addWatch({ flowId: 'F1', inDir: 'C:/In', outDir: 'C:/Out' }); await W.setTray(true, true);
    W.addWatch({ flowId: 'F2', inDir: 'C:/In2', outDir: 'C:/Out2' });
    W.removeWatch('F2'); await new Promise(r => setTimeout(r, 30)); expect(W.trayOn()).toBe(true);
    W.removeWatch('F1'); await vi.waitFor(() => expect(W.trayAsked()).toBe(false));
    expect(tray).toEqual([['set_tray', true], ['set_autostart', true], ['set_tray', false], ['set_autostart', false]]);
    expect(W.trayOn()).toBe(false); W.stop();
  });
  it('a tray that does not come back is not said to be on', async () => {
    const W = await import('../src/workflow/watch'); noTray = true; tray.length = 0;
    try {
      localStorage.setItem('pdfbrick.tray', '1'); await W.wireTray().catch(() => {}); expect(W.trayOn()).toBe(false);
      await expect(W.setTray(true)).rejects.toThrow('no tray icons');
      noTray = false; await W.setTray(true); expect(W.trayOn()).toBe(true); await W.setTray(false);
    } finally { noTray = false; }
  });
  it('a file it may not read is said, and does not keep the folder busy', async () => {
    vi.useFakeTimers();
    const W = await import('../src/workflow/watch'); files.set('C:/In/theirs.txt', { bytes: new Uint8Array(3), modified: 5, busy: true }); refused.add('theirs.txt');
    W.addWatch({ flowId: 'F1', inDir: 'C:/In', outDir: 'C:/Out' });
    await soon(() => (W.watchState('F1')?.note ?? '') !== ''); for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(4000);
    expect(W.watchState('F1')).toMatchObject({ note: 'theirs.txt: PDFBrick is not allowed to read it', arriving: false }); refused.clear(); W.removeWatch('F1'); W.stop();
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
    await soon(() => plainNames('C:/In/Done').length === 1);
    expect(plainNames('C:/Out')).toEqual(['scan.pdf']);
    expect(plainNames('C:/In/Done')).toEqual(['scan.jpg']);
    files.set('C:/In/bad.txt', { bytes: new Uint8Array(5), modified: 1 });
    await vi.advanceTimersByTimeAsync(8200);
    await soon(() => plainNames('C:/In/Review').length === 2);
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
    const put = (p: string, b: Uint8Array | string) => files.set(p, { bytes: typeof b === 'string' ? new TextEncoder().encode(b) : b, modified: 1 });
    const { hash } = await import('../src/bricks/safe'), part = new Uint8Array([9]);
    put('C:/In/Processing/run-a/a.pdf', new Uint8Array(3)); put('C:/In/Processing/run-a/.out', 'C:/Out');
    put('C:/Out/.pdfbrick-run/run-a/0', part);
    put('C:/Out/.pdfbrick-run/run-a/COMMIT', JSON.stringify({ v: 2, flow: 'Old flow', inDir: 'C:/In', outputs: [{ name: 'a.pdf', size: 1, hash: await hash(part), from: ['a.pdf'] }], moves: [{ name: 'a.pdf', to: 'Done' }] }));
    put('C:/In/Processing/run-b/b.pdf', new Uint8Array(3)); put('C:/In/Processing/run-b/.out', 'C:/Out');
    // at first they are only noted (it may be a PC waking from sleep); two minutes later, still the same, they are settled
    vi.useFakeTimers({ toFake: ['Date'] });
    W.start();
    await vi.waitFor(() => expect(files.has('C:/In/Processing/run-b/.seen')).toBe(true));
    expect(plainNames('C:/In')).toEqual([]); expect(plainNames('C:/Out')).toEqual([]);
    W.stop();
    vi.setSystemTime(Date.now() + 120_000);
    W.start();
    await vi.waitFor(() => expect(plainNames('C:/In/Done')).toEqual(['a.pdf']));
    await vi.waitFor(() => expect(plainNames('C:/In')).toEqual(['b.pdf'])); /* back in the folder, to be run once */
    expect(plainNames('C:/Out')).toEqual(['a.pdf']);
    expect(runs).toBe(0);
    // what was finished is logged under the workflow that made it
    const { runLog } = await import('../src/workflow/runlog');
    await vi.waitFor(() => expect(runLog()[0]).toMatchObject({ flow: 'Old flow', file: 'a.pdf', outputs: ['a.pdf'], ok: true }));
    W.stop();
    vi.useRealTimers();
  });

  const watching = async (ms = 100) => { const W = await import('../src/workflow/watch'); W.addWatch({ flowId: 'F1', inDir: 'C:/In', outDir: 'C:/Out' }); await vi.dynamicImportSettled(); await vi.advanceTimersByTimeAsync(ms); return W; };
  it('a folder that cannot be read is said on its row, and runs again once it is back', async () => {
    vi.useFakeTimers();
    const W = await watching();
    gone = true; await vi.advanceTimersByTimeAsync(5000);
    expect(W.watchState('F1')!.problem).toMatch(/cannot be read now: the network is down/);
    gone = false; files.set('C:/In/a.jpg', { bytes: new Uint8Array(3), modified: 1 });
    await vi.advanceTimersByTimeAsync(60_000);
    await soon(() => W.watchState('F1')!.last?.done === 1);
    expect(W.watchState('F1')!.problem).toBe(''); expect(plainNames('C:/In/Done')).toEqual(['a.jpg']);
    expect(W.watchState('F1')!.last).toMatchObject({ done: 1, bad: 0 });
    vi.useRealTimers();
  });
  it('a run that cannot work is tried again after a pause that grows, and logged once', async () => {
    vi.useFakeTimers();
    const { runLog, clearRunLog } = await import('../src/workflow/runlog'); clearRunLog();
    const W = await watching();
    files.set('C:/In/Review', { bytes: new Uint8Array(1), modified: 1 }); files.set('C:/In/a.jpg', { bytes: new Uint8Array(3), modified: 1 });
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await soon(() => !!W.watchState('F1')!.problem);
    expect(W.watchState('F1')!.problem).toMatch(/Review is not a folder/);
    expect(runLog().length).toBe(1); expect(plainNames('C:/In')).toEqual(['Review', 'a.jpg']);
    vi.useRealTimers();
  });
  it('a file open in a tab here waits until it is closed', async () => {
    vi.useFakeTimers();
    const W = await watching(); let open = ['\\\\?\\C:\\In\\a.jpg'];
    W.useOpenFiles(() => open);
    files.set('C:/In/a.jpg', { bytes: new Uint8Array(3), modified: 1 });
    await vi.advanceTimersByTimeAsync(40_000);
    expect(plainNames('C:/In')).toEqual(['a.jpg']); expect(W.watchState('F1')!.note).toMatch(/a\.jpg: open in PDFBrick/);
    open = []; await vi.advanceTimersByTimeAsync(40_000);
    await soon(() => plainNames('C:/In/Done').length === 1);
    expect(plainNames('C:/In/Done')).toEqual(['a.jpg']);
    vi.useRealTimers();
  });
  it('on Linux a file open here through a link is known as the one in the folder', async () => {
    const W = await import('../src/workflow/watch'), { realPath } = await import('../src/core/paths'), g = globalThis as { __PDFBRICK_LINUX__?: boolean };
    g.__PDFBRICK_LINUX__ = true;
    try {
      W.useOpenFiles(() => ['/home/me/link/report.pdf']); realPath('/home/me/link/report.pdf', '/home/me/inbox/report.pdf');
      expect(W.heldHere('/home/me/inbox/report.pdf')).not.toBe(''); expect(W.heldHere('/home/me/inbox/other.pdf')).toBe('');
    } finally { delete g.__PDFBRICK_LINUX__; W.useOpenFiles(() => []); }
  });
  it('two workflows do not watch one folder; a watch that is stopped lets its folders go', async () => {
    const W = await import('../src/workflow/watch');
    W.addWatch({ flowId: 'F1', inDir: 'C:/In', outDir: 'C:/Out' });
    expect(() => W.addWatch({ flowId: 'F2', inDir: 'c:/in/', outDir: 'C:/Elsewhere' })).toThrow(/already watches/);
    W.removeWatch('F1');
    await vi.waitFor(() => expect(forgot.sort()).toEqual(['C:/In', 'C:/Out']));
    W.stop();
  });
  it('a run on a folder that is not watched is looked after if PDFBrick stops during it', async () => {
    const W = await import('../src/workflow/watch');
    let during = '';
    await W.oneRun({ inDir: 'C:/In', outDir: 'C:/Out' }, async () => { during = localStorage.getItem('pdfbrick.runs.open') ?? ''; });
    expect(JSON.parse(during)).toEqual([{ inDir: 'C:/In', outDir: 'C:/Out' }]); expect(localStorage.getItem('pdfbrick.runs.open')).toBeNull();
    expect(forgot).toEqual([]); await W.studioClosed(); expect(forgot.sort()).toEqual(['C:/In', 'C:/Out']);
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
    await soon(() => plainNames('C:/In/Done').length === 2);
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

  it('the run log keeps its newest lines, also when there is little room', async () => {
    const { runLog, logRun, clearRunLog, MAX } = await import('../src/workflow/runlog'); clearRunLog();
    const line = (i: number) => ({ at: i, flow: 'F', file: `${i}.pdf`, ok: true, result: '', outputs: [], ms: 1, source: 'watch' as const });
    logRun(...Array.from({ length: MAX + 5 }, (_, i) => line(i)));
    expect([runLog().length, runLog()[0].file]).toEqual([MAX, `${MAX + 4}.pdf`]);
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) { if (v.length > 20_000) throw new Error('full'); real.call(this, k, v); };
    try { dispatchEvent(new Event('pagehide')); } finally { Storage.prototype.setItem = real; }
    const kept = JSON.parse(localStorage.getItem('pdfbrick.runlog')!);
    expect(kept[0].file).toBe(`${MAX + 4}.pdf`); expect(kept.length).toBeGreaterThan(50);
    clearRunLog();
  });
  it('the run log saves as CSV', async () => {
    const { logRun, runLogCsv } = await import('../src/workflow/runlog');
    logRun({ at: Date.UTC(2026, 10, 29, 12), flow: 'Share "safely"', file: 'a.pdf', ok: true, result: 'Done', outputs: ['a.pdf'], ms: 1500, source: 'manual' });
    expect(runLogCsv().split('\r\n')[1]).toBe('"2026-11-29T12:00:00.000Z","Share ""safely""","a.pdf","Done","Done","a.pdf","1.5","By hand","","","",""');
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
    await vi.advanceTimersByTimeAsync(100);
    expect(W.watches()).toEqual([]);
    vi.useRealTimers();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Stopped watching C:/Gone: its workflow was deleted.'));
  });
});
