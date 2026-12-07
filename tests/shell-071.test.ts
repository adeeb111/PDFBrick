// @vitest-environment happy-dom
// The app frame (0.7.1 production test, shell): stored settings, Recent, toasts, dialogs and files that cannot be read.
import { describe, it, expect, beforeEach, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });

const tick = (ms = 20) => new Promise(r => setTimeout(r, ms));

beforeEach(() => { localStorage.clear(); document.body.innerHTML = ''; });

describe('stored settings', () => {
  it('a choice made in this version survives the next start (PT-290)', async () => {
    const S = await import('../src/ui/settings');
    const p = S.loadPrefs();
    p.accent = 'blue'; p.theme = 'system'; S.savePrefs(p);
    const q = S.loadPrefs();
    expect([q.accent, q.theme]).toEqual(['blue', 'system']);
  });
  it('settings written by an older version still get the new defaults once', async () => {
    const S = await import('../src/ui/settings');
    localStorage.setItem('pdfbrick.prefs.v1', JSON.stringify({ accent: 'blue', theme: 'system' }));
    const q = S.loadPrefs();
    expect([q.accent, q.theme]).toEqual(['graphite', 'light']);
  });
  it('a damaged stored value gives way to its default (PT-294)', async () => {
    const S = await import('../src/ui/settings');
    const p = S.cleanPrefs({ textSize: 'huge', accent: null, density: {}, pageBackground: 'constructor', motion: 'fast', touch: [], view: 9, lang: 7, packDev: 'yes', viewPacks: { office: { packDev: 'on', packMaps: 3 }, bad: 'x' }, theme: 'dark' });
    expect(p.textSize).toBe(100);
    expect(p.accent).toBe('graphite');
    expect(p.density).toBe('comfortable');
    expect(p.pageBackground).toBe('grey');
    expect(p.motion).toBe('system');
    expect(p.touch).toBe('auto');
    expect(p.view).toBe('everyday');
    expect(p.lang).toBe('auto');
    expect(p.packDev).toBe('off');
    expect(p.viewPacks).toEqual({ office: { packDev: 'on' } });
    expect(p.theme).toBe('dark');
    expect(S.cleanPrefs([1, 2])).toEqual(S.DEFAULT_PREFS);
  });
});

describe('the Tools lists in storage', () => {
  it('a list of the wrong type is replaced by the default (PT-065)', async () => {
    localStorage.setItem('pdfbrick.ui.v1', JSON.stringify({ favourites: 'merge', recentTools: { a: 1 }, toolView: 5 }));
    vi.resetModules();
    const { state } = await import('../src/app/state');
    expect(state.favourites).toEqual(['compress', 'merge']);
    expect(state.recentTools).toEqual([]);
    expect(state.toolView).toBe('tiles');
  });
});

describe('Recent', () => {
  it('one file under several spellings of its path is one entry (PT-390)', async () => {
    const N = await import('../src/app/native');
    const B = '\\';
    N.rememberRecent([{ name: 'report.pdf', bytes: new Uint8Array(), path: `C:${B}Docs${B}report.pdf` }]);
    N.rememberRecent([{ name: 'REPORT.pdf', bytes: new Uint8Array(), path: `c:${B}docs${B}REPORT.pdf` }]);
    N.rememberRecent([{ name: 'report.pdf', bytes: new Uint8Array(), path: 'C:/Docs/report.pdf' }]);
    expect(N.recentFiles().map(r => r.path)).toEqual(['C:/Docs/report.pdf']);
  });
  it('the start screen Recent list opens a file and Clear empties it (PT-299)', async () => {
    const asked: string[] = [];
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = { invoke: async (cmd: string, a: Record<string, unknown>) => { asked.push(`${cmd} ${a?.path ?? ''}`); if (cmd === 'read_file') return new ArrayBuffer(0); return null; }, transformCallback: () => 1 };
    vi.doMock('../src/app/actions', () => ({ openFiles: vi.fn() }));
    localStorage.setItem('pdfbrick.recent.v1', JSON.stringify([{ name: 'report.pdf', path: 'C:\\Docs\\report.pdf', at: Date.now() }]));
    const { mountStart } = await import('../src/app/start');
    const el = document.createElement('div'); document.body.append(el);
    mountStart(el);
    el.querySelector<HTMLElement>('.ritem')!.click(); await vi.waitFor(() => expect(asked).toContain('read_file C:\\Docs\\report.pdf'), { timeout: 5000 });
    expect(asked).toContain('read_file C:\\Docs\\report.pdf');
    el.querySelector<HTMLElement>('[data-clear]')!.click(); await tick();
    expect(JSON.parse(localStorage.getItem('pdfbrick.recent.v1')!)).toEqual([]);
    expect(el.querySelectorAll('.ritem').length).toBe(0);
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    vi.doUnmock('../src/app/actions');
  });
});

describe('opening files', () => {
  it('one unreadable file in a drop does not stop the others (PT-066)', async () => {
    const { readFiles } = await import('../src/app/dom');
    const ok = (n: string) => new File([new Uint8Array([37, 80, 68, 70])], n);
    const bad = ok('offline.pdf'); Object.defineProperty(bad, 'arrayBuffer', { value: () => Promise.reject(new DOMException('gone', 'NotReadableError')) });
    const out = await readFiles([ok('one.pdf'), bad, ok('three.pdf')]);
    expect(out.map(f => f.name)).toEqual(['one.pdf', 'three.pdf']);
    expect(document.querySelector('.toast')?.textContent).toContain('offline.pdf could not be read');
  });
});

describe('toasts', () => {
  it('a few at most, a repeat refreshes the one shown, and each can be closed (PT-385, PT-386)', async () => {
    const { toast } = await import('../src/app/dom');
    for (let i = 0; i < 8; i++) toast(`Saved report-${i}.pdf`);
    toast('Saved report-7.pdf'); toast('Saved report-7.pdf');
    const live = () => document.querySelectorAll('.toast:not(.leaving)');
    expect(live().length).toBe(4);
    expect([...live()].filter(x => x.textContent === 'Saved report-7.pdf').length).toBe(1);
    (live()[0].querySelector('.toast-x') as HTMLElement).click();
    expect(live().length).toBe(3);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(live().length).toBe(2);
  });
});

describe('dialogs', () => {
  it('focus goes into a question and back to the opener after (PT-388, PT-389, PT-438)', async () => {
    const { ask, askForm } = await import('../src/app/form');
    const opener = document.createElement('button'); opener.textContent = 'Add watermark'; document.body.append(opener); opener.focus();
    const q = ask('Close report.pdf? It has unsaved changes.', 'Close');
    await tick();
    expect(document.activeElement?.classList.contains('primary')).toBe(true);
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(await q).toBe(false);
    expect(document.activeElement).toBe(opener);
    const f = askForm('Watermark', [{ k: 'text', id: 't', label: 'Text' }]);
    await tick();
    expect(document.activeElement?.id).toBe('fld-t');
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await f;
    expect(document.activeElement).toBe(opener);
  });
  it('a count field takes whole numbers only (PT-402)', async () => {
    const { askForm } = await import('../src/app/form');
    void askForm('Split PDF', [{ k: 'number', id: 'every', label: 'Pages per file', value: 1, min: 1, max: 5 }, { k: 'number', id: 'mm', label: 'Margin', value: 2, unit: 'mm' }]);
    expect(document.querySelector<HTMLInputElement>('#fld-every')!.step).toBe('1');
    expect(document.querySelector<HTMLInputElement>('#fld-mm')!.step).toBe('any');
  });
  it('a long question keeps its first sentence as the title (PT-405)', async () => {
    const { ask } = await import('../src/app/form');
    const name = `${'Quarterly results '.repeat(5)}.pdf`;
    void ask(`${name} has unsaved changes. Close it anyway?`);
    await tick();
    expect(document.querySelector('.dialog h2')!.textContent).toBe(`${name} has unsaved changes.`);
    expect(document.querySelector('.dialog .hint')!.textContent).toBe('Close it anyway?');
  });
});

describe('graphite replaces brick as the accent (UI redesign)', () => {
  it('a stored brick accent becomes graphite, the new default', async () => {
    const S = await import('../src/ui/settings');
    expect(S.cleanPrefs({ accent: 'brick' }).accent).toBe('graphite');
    expect(S.ACCENTS.map(a => a.v)).not.toContain('brick');
  });
});
