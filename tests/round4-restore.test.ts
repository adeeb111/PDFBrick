// @vitest-environment happy-dom
// Work that came back wrong or not at all (black-box round 4): a changed workbook had no crash copy, a Word file or a
// deck restored in the browser was saved as a PDF, and a table copied from Sheets went into Slides as lines of text.
import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
type Entry = import('../src/core/recovery').RecoveryEntry;
const H = vi.hoisted(() => ({ store: new Map<string, unknown>(), puts: 0, desk: false, writes: [] as { path: string; stamp?: string }[], got: [] as string[], said: [] as string[], full: false }));
const store = H.store as Map<string, Entry>;
vi.mock('../src/core/recovery', () => ({
  MAX_RECOVERY_BYTES: 200 * 1024 * 1024,
  recovery: {
    put: async (e: Entry) => { H.puts++; if (H.full) return false; H.store.set(e.key, { ...e }); return true; },
    remove: async (k: string) => { H.store.delete(k); },
    list: async () => [...(H.store as Map<string, Entry>).values()].map(e => ({ key: e.key, name: e.name, at: e.at, size: e.bytes.byteLength, ...(e.path ? { path: e.path } : {}) })),
    get: async (k: string) => H.store.get(k) ?? null, clear: async () => { H.store.clear(); }, erase: async (k: string) => { H.store.delete(k); },
  },
}));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: (m: string) => { H.said.push(m); }, download: (name: string) => { H.got.push(name); } }));
vi.mock('../src/draw/commit', () => ({ flattenOnSave: new Map(), wasFlattened: () => false, commitDrawings: async () => true }));
vi.mock('../src/app/native', async orig => ({
  ...(await orig<typeof import('../src/app/native')>()),
  isTauri: () => H.desk, allowAgain: async () => (H.desk ? 'now' : null), fileKey: async () => null, fileOwner: async () => null, claimFile: async () => false,
  saveToPath: async (path: string, _b: Uint8Array, _o?: boolean, stamp?: string) => { H.writes.push({ path, stamp }); return 'S2'; },
}));
/* (no text measuring here: every paragraph is a line of 12, drawn only when it has words) */
vi.mock('../src/text/layout', async orig => ({ ...(await orig<typeof import('../src/text/layout')>()),
  layoutPages: async (pages: Map<number, { frames: { id: string; x: number; y: number; html: string }[] }>) => ({ fonts: new Map(), frames: new Map([...pages.values()].flatMap(p => p.frames.map(f => [f.id, [...new DOMParser().parseFromString(`<body>${f.html}</body>`, 'text/html').body.children].flatMap((b, i) => (b.textContent ? [{ t: 'run', id: f.id, x: f.x, y: f.y + 12 * (i + 1), s: b.textContent, size: 10, color: '#000000', font: 'x' }] : []))] as const))) }) }));
import { state, controller, renderer, shownName } from '../src/app/state';
import { drawings } from '../src/draw/store';
import { wireController, restoreRecovered, saveActive, dropCopies, clearCrashCopies } from '../src/app/actions';
import { openSheet, sheetInFront, unsavedSheets } from '../src/office/sheet';
import { writeXlsx, newSheet } from '../src/office/sheet-io';
import { newDocument, newPresentation } from '../src/office/newfile';
import { sanitizeHtml } from '../src/text/sanitize';

/* (no page pictures here: every page is white) */
renderer.withDoc = (async (_b: Uint8Array, fn: (e: unknown, d: unknown) => unknown) => fn({}, { pages: [{ size: { width: 960, height: 540 } }] })) as never;
renderer.pixels = (async () => ({ width: 1, height: 1, data: new Uint8ClampedArray([255, 255, 255, 255]) })) as never;
wireController();
const wait = (ms = 0) => new Promise(r => setTimeout(r, ms));
const last = () => [...document.querySelectorAll<HTMLElement>('.sheetapp')].at(-1)!;
const type = (v: string) => { const bar = last().querySelector<HTMLTextAreaElement>('.finput')!; bar.focus(); bar.value = v; bar.dispatchEvent(new Event('input')); bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); };
const books = () => [...store.values()].filter(e => (e as { book?: unknown }).book);
/** As after a crash: the windows are gone, their copies stay under another session's name, and are offered. */
const crash = async () => {
  const kept = [...store.values()].map(e => ({ ...e, key: e.key.replace(/^[^:]*/, 'before') }));
  document.querySelectorAll('.sheetapp').forEach(e => e.remove()); store.clear();
  for (const e of kept) store.set(e.key, e);
  state.recoveryOffer = kept.map(e => ({ key: e.key, name: e.name, at: e.at, size: 1, ...(e.path ? { path: e.path } : {}) }));
};
/* the page going away: what waits for its copy is copied now */
const flushBooks = () => window.dispatchEvent(new Event('pagehide'));
const plan = () => { const s = newSheet('Plan'); s.cells.set('0,0', 'Item'); s.cells.set('1,1', '=1+2'); return s; };

describe('a changed workbook has a crash copy', () => {
  beforeEach(() => { document.querySelectorAll('.sheetapp, .dialog-wrap, .menu').forEach(e => e.remove()); store.clear(); H.puts = 0; H.desk = false; H.writes.length = 0; H.full = false; });

  it('after a pause, only when changed, and not again for the same work', async () => {
    vi.useFakeTimers();
    try {
      openSheet(undefined, { id: 'Wa', name: 'Budget', book: [plan()] });
      await vi.advanceTimersByTimeAsync(30_000);
      expect(H.puts).toBe(0);
      type('One'); await vi.advanceTimersByTimeAsync(1000); type('Two'); await vi.advanceTimersByTimeAsync(2000);
      expect(H.puts).toBe(0);
      await vi.advanceTimersByTimeAsync(1100);
      expect(H.puts).toBe(1);
      expect(books().map(e => e.name)).toEqual(['Budget']);
      last().querySelector<HTMLElement>('.grid')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      await vi.advanceTimersByTimeAsync(30_000);
      expect(H.puts).toBe(1);
      /* undone back to the workbook as it opened: nothing is unsaved, so nothing is offered */
      last().querySelector<HTMLElement>('[data-c="undo"]')!.click(); last().querySelector<HTMLElement>('[data-c="undo"]')!.click();
      await vi.advanceTimersByTimeAsync(0);
      expect(unsavedSheets()).toEqual([]);
      expect(books()).toEqual([]);
    } finally { vi.useRealTimers(); }
  }, 60_000);

  it('Restore opens it in Sheets under its name, unsaved, and Save goes back into its file with the old stamp', async () => {
    H.desk = true;
    const bytes = writeXlsx([plan()], 'Costs');
    openSheet({ name: 'Costs.xlsx', bytes }, undefined, { repack: true, origin: { path: 'C:\\work\\Costs.xlsx', stamp: 'S1', kind: 'xlsx', shown: 'Costs.xlsx' } });
    type('Changed'); flushBooks(); await wait();
    expect(books().map(e => [e.name, e.path, e.stamp])).toEqual([['Costs.xlsx', 'C:\\work\\Costs.xlsx', 'S1']]);
    await crash(); await restoreRecovered();
    const b = sheetInFront()!;
    expect(b.name).toBe('Costs');
    expect([b.sheets[0].name, b.sheets[0].cells.get('0,0'), b.sheets[0].cells.get('1,1')]).toEqual(['Plan', 'Changed', '=1+2']);
    expect(unsavedSheets()).toEqual(['Costs']);
    /* the old copy stays until this window has its own */
    expect([...store.keys()].some(k => k.startsWith('before:'))).toBe(true);
    flushBooks(); await wait(5);
    expect(books()).toHaveLength(1);
    expect([...store.keys()].some(k => k.startsWith('before:'))).toBe(false);
    last().querySelector<HTMLElement>('[data-c="save"]')!.click();
    for (let i = 0; i < 100 && (!H.writes.length || books().length); i++) await wait(20);
    expect(H.writes).toEqual([{ path: 'C:\\work\\Costs.xlsx', stamp: 'S1' }]);
    expect(books()).toEqual([]);
    expect(unsavedSheets()).toEqual([]);
  }, 60_000);

  it('goes when the window is closed without saving; clearing the copies leaves the ones in use', async () => {
    openSheet(undefined, { id: 'Wb', name: 'List', book: [plan()] });
    type('x'); flushBooks(); await wait();
    await clearCrashCopies();
    expect(books()).toHaveLength(1);
    last().querySelector<HTMLElement>('[data-c="close"]')!.click(); await wait(20);
    [...document.querySelectorAll<HTMLElement>('.dialog-wrap button')].find(b => /^Don/.test(b.textContent!.trim()))!.click(); await wait(20);
    expect(document.querySelector('.sheetapp')).toBeNull();
    expect(books()).toEqual([]);
  }, 60_000);
});

describe('restored in the browser, a file is saved as what it was', () => {
  beforeEach(() => { store.clear(); H.got.length = 0; H.desk = false; state.recoveryOffer = []; });
  for (const [what, make, want] of [['deck', () => newPresentation(undefined, undefined, 'Plan.pdf'), 'Plan.pptx'], ['Write document', () => newDocument('a4', '<p>One</p>', 'Letter.pdf'), 'Letter.docx']] as const) it(`a ${what}`, async () => {
    vi.useFakeTimers();
    try {
      await make(); const id = state.activeDoc!, name = shownName(controller.get(id));
      drawings.change(id, 0, p => { p.frames[0].html = '<p>More</p>'; });
      await vi.advanceTimersByTimeAsync(3500);
      const e = [...store.values()].find(x => x.key.endsWith(`:${id}`))!;
      store.clear(); store.set('before:1', { ...e, key: 'before:1' }); state.recoveryOffer = [{ key: 'before:1', name: e.name, at: e.at }];
      vi.useRealTimers();
      await restoreRecovered();
      expect(state.activeDoc).not.toBe(id);
      expect(shownName(controller.get(state.activeDoc!))).toBe(name);
      expect(await saveActive(), H.said.join('\n')).toBe(true);
      expect(H.got).toEqual([want]);
    } finally { vi.useRealTimers(); }
  }, 60_000);
});

describe('a table pasted from Sheets, Excel or a web page', () => {
  const EXCEL = '<style>.x{color:red}</style><table width=640 style="width:480pt"><colgroup><col width=640 style="width:480pt"></colgroup><tr height=20><td height=20 style="font-size:11pt;white-space:nowrap" onclick="go()">Item</td><td><script>go()</script></td></tr><tr><td><img src="https://example.com/x.png">Tea</td><td align=right>1,200.50</td></tr></table>';
  it('is a table on its own, with nothing active in it', async () => {
    const { pastedTables, sizeTable } = await import('../src/text/paste-table');
    const { html, only } = pastedTables(sanitizeHtml(EXCEL));
    expect([...only!.rows].map(r => [...r.cells].map(c => c.textContent))).toEqual([['Item', ''], ['Tea', '1,200.50']]);
    expect(html).not.toMatch(/script|onclick|example\.com|nowrap/i);
    expect(only!.rows[0].cells[1].innerHTML).toBe('<br>');
    sizeTable(only!, 14);
    expect(only!.outerHTML).not.toMatch(/480pt|11pt|<col/);
    expect(only!.rows[0].cells[0].style.fontSize).toBe('14px');
    expect(pastedTables('<p>Before</p><table><tr><td>a</td></tr></table>').only).toBeNull();
    expect(pastedTables('<p>No table</p>')).toEqual({ html: '<p>No table</p>', only: null });
  });
  it('goes in the empty box, or under the text, and stays on the slide', async () => {
    const { tablePlace } = await import('../src/text/paste-table'), body = { x: 50, y: 130, w: 860, h: 340 };
    expect(tablePlace(3, 2, 960, 540, { ...body, empty: true })).toEqual({ x: 50, y: 130, w: 860, size: 18 });
    expect(tablePlace(3, 2, 960, 540, { ...body, h: 60, empty: false }).y).toBe(202);
    const many = tablePlace(25, 4, 960, 540, { ...body, empty: false });
    expect(many.y + 25 * (many.size * 1.2 + 5)).toBeLessThanOrEqual(540);
  });
});

it('closing PDFBrick without saving leaves no copy of a workbook', async () => {
  document.querySelectorAll('.sheetapp').forEach(e => e.remove()); store.clear();
  openSheet(undefined, { id: 'Wc', name: 'Last', book: [plan()] });
  type('x'); flushBooks(); await wait();
  expect(books()).toHaveLength(1);
  await dropCopies([], true); flushBooks(); await wait();
  expect(books()).toEqual([]);
}, 60_000);

it('a header that begins with an empty line pushes the text down by that line too', async () => {
  const { hfInset } = await import('../src/office/flow'), M = { t: 40, b: 40, l: 40, r: 40 };
  const need = async (html: string) => (await hfInset({ header: { html }, top: 20 } as never, 400, M as never, new Map())).t;
  const three = '<p>One</p><p>Two</p><p>Three</p>', plain = await need(three);
  expect(plain).toBeGreaterThan(0);
  expect(await need(`<p></p>${three}`)).toBeCloseTo(plain + 12);
});
