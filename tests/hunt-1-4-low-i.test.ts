// @vitest-environment happy-dom
// The 1.4 hunt's small findings in PDFBrick's screens: Settings, messages, keys, the tray, Present and Screenshot Studio.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
const H = vi.hoisted(() => {
  (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; };
  return { calls: [] as [string, unknown][], refuse: '' };
});
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (c: string, a: unknown) => { H.calls.push([c, a]); if (H.refuse && c === 'set_autostart') throw H.refuse; return null; } }));
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => undefined }));
import { toast } from '../src/app/dom';
import { progress } from '../src/app/progress';
import { showResult } from '../src/ui/result';
import { wireKeys } from '../src/app/keys';
import { wireLayers } from '../src/app/layers';
import { FULL, setRights, forgetRights } from '../src/core/rights';
import { maybeShowNews, openNews, NEWS } from '../src/onboard/whatsnew';
import { welcomeHtml } from '../src/onboard/welcome';
import { CHANNEL } from '../src/workspaces/present';

const LONG = 60_000;
const key = (to: EventTarget, k: string, more: KeyboardEventInit = {}) => { const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }); to.dispatchEvent(e); return e; };
const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));
beforeEach(() => { document.body.innerHTML = ''; document.body.className = ''; document.documentElement.dir = 'ltr'; localStorage.clear(); H.calls.length = 0; H.refuse = ''; });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Settings', () => {
  const open = async () => { const S = await import('../src/workspaces/settings'), el = document.createElement('div'); document.body.append(el); S.mountSettings(el); return el; };
  const clear = async (el: HTMLElement, id: string) => {
    el.querySelector<HTMLElement>(`[data-clear="${id}"]`)!.click();
    await vi.waitFor(() => expect($('.dialog .primary')).toBeTruthy()); $('.dialog .primary').click();
    await vi.waitFor(() => expect($('.dialog .primary')).toBeNull());
  };
  it('Clear takes what each row says, with nothing left behind (H10-2, T15-1, T9-3)', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    const dropped: string[] = [];
    vi.stubGlobal('indexedDB', { deleteDatabase: (n: string) => { dropped.push(n); const r: Record<string, unknown> = {}; setTimeout(() => (r.onsuccess as () => void)()); return r; }, open: () => { const r: Record<string, unknown> = {}; setTimeout(() => (r.onerror as () => void)?.()); return r; } });
    const { sessionPasswords } = await import('../src/workflow/steps'); sessionPasswords.set('F1', 'pw');
    const keys = ['pdfbrick.files.custom', 'pdfbrick.files.starred', 'pdfbrick.workflows', 'pdfbrick.workflows.v', 'pdfbrick.workflows.damaged', 'pdfbrick.noteDraft.n1', 'pdfbrick.db.current', 'pdfbrick.publish.book', 'pdfbrick.dashboard', 'pdfbrick.counter', 'pdfbrick.counter.day', 'pdfbrick.author'];
    for (const k of keys) localStorage.setItem(k, '[]');
    const el = await open();
    for (const id of ['yourfiles', 'workflows', 'notebooks', 'databases', 'publish', 'dashboard', 'counter', 'author']) await clear(el, id);
    await vi.waitFor(() => expect(keys.filter(k => localStorage.getItem(k) !== null)).toEqual([]), 20_000);
    expect(sessionPasswords.size).toBe(0);
    expect(dropped).toEqual(expect.arrayContaining(['pdfbrick-notes', 'pdfbrick-db', 'pdfbrick-publish']));
    /* (notes being written are not taken from under the person) */
    dropped.length = 0; const n = document.createElement('div'); n.className = 'noteapp'; document.body.append(n);
    await clear(el, 'notebooks'); await vi.waitFor(() => expect(document.body.textContent).toContain('Notes is open')); expect(dropped).toEqual([]);
  }, LONG);
  it('a group of choices is one Tab stop, and the arrows choose (H10-9)', async () => {
    const el = await open(), group = () => el.querySelector('[data-key="density"]')!.closest('[role="radiogroup"]')!, all = () => [...group().querySelectorAll<HTMLElement>('[role="radio"]')];
    const at = () => all().findIndex(b => b.getAttribute('aria-checked') === 'true');
    expect(all().filter(b => b.tabIndex === 0)).toEqual([all()[at()]]);
    const was = at(), n = all().length; all()[was].focus(); key(document.activeElement!, 'ArrowRight');
    expect(at()).toBe((was + 1) % n); expect(document.activeElement).toBe(all()[at()]); expect(all()[at()].tabIndex).toBe(0);
    document.documentElement.dir = 'rtl'; key(document.activeElement!, 'ArrowRight'); expect(at()).toBe(was);
  }, LONG);
});

describe('What is new and the welcome', () => {
  const seen = () => localStorage.getItem('pdfbrick.seenVersion'), shown = () => !!$('.news-wrap');
  it('notes held back are shown later, once (H10-4)', () => {
    if (!NEWS[__APP_VERSION__]) NEWS[__APP_VERSION__] = NEWS['1.4.0'];
    localStorage.setItem('pdfbrick.seenVersion', '0.0.1');
    maybeShowNews(); expect(shown()).toBe(false); expect(seen()).toBe('0.0.1');
    localStorage.setItem('pdfbrick.welcomed', '1'); document.body.classList.add('solo');
    maybeShowNews(); expect(shown()).toBe(false); expect(seen()).toBe('0.0.1');
    document.body.classList.remove('solo'); maybeShowNews(); expect(shown()).toBe(true); expect(seen()).toBe(__APP_VERSION__);
    $('.news-wrap').remove(); maybeShowNews(); expect(shown()).toBe(false);
  });
  it('the notes take the focus and give it back (H10-11, by app/layers.ts)', async () => {
    const app = document.createElement('div'); app.innerHTML = '<button id="o">x</button>'; document.body.append(app); wireLayers(app);
    $('#o').focus(); openNews(); await tick();
    expect($('.news-wrap').contains(document.activeElement)).toBe(true);
    key(document.activeElement!, 'Escape'); await tick(); expect(document.activeElement).toBe($('#o'));
  });
  it('the welcome does not say hidden tabs are one click away (H10-5)', () => { expect(welcomeHtml()).toContain('turned on in Settings'); expect(welcomeHtml()).not.toContain('one click away'); });
});

describe('messages', () => {
  it('Stopping… stays, and the bar says how far it is (H10-6)', async () => {
    const p = progress('Compressing…'); p.set(0.4); await tick(550);
    const bar = $('.pgpanel [role="progressbar"]'); expect(bar.getAttribute('aria-valuenow')).toBe('40');
    $('.pgpanel [data-cancel]').click(); expect(p.signal.aborted).toBe(true); p.set(0.5, 'Page 5');
    expect($('.pg-text').textContent).toBe('Stopping…'); p.set(null); expect(bar.hasAttribute('aria-valuenow')).toBe(false); p.done();
  });
  it('a message the keyboard is in stays until it is left (H10-7)', () => {
    vi.useFakeTimers(); const other = document.createElement('button'); document.body.append(other);
    toast('One', 'ok', { label: 'Undo', run: () => undefined }); const undo = $('.toast-act'); undo.focus();
    for (const m of ['Two', 'Three', 'Four', 'Five', 'Six']) toast(m);
    vi.advanceTimersByTime(30_000); expect(undo.isConnected).toBe(true); expect(document.querySelectorAll('.toast').length).toBe(1);
    other.focus(); vi.advanceTimersByTime(10_000); expect(undo.isConnected).toBe(false);
    showResult('Done', []); $('.resultcard button').focus(); vi.advanceTimersByTime(30_000); expect($('.resultcard')).toBeTruthy();
    other.focus(); vi.advanceTimersByTime(5_000); expect($('.resultcard')).toBeNull();
  });
});

describe('keys', () => {
  it('Alt gives every button a letter, or two (H10-8)', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 10, height: 10, top: 1, bottom: 11, left: 1, right: 11, x: 1, y: 1 } as DOMRect);
    document.body.innerHTML = `<div class="app"><button id="bar">b</button><div class="ws">${Array.from({ length: 80 }, (_, i) => `<button id="b${i}">${i}</button>`).join('')}</div></div>`;
    wireKeys(); key(document.body, 'Alt'); document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt', bubbles: true }));
    const tips = [...document.querySelectorAll('.keytips span')].map(s => s.textContent!);
    expect(tips.length).toBe(81); expect(new Set(tips).size).toBe(81); expect(tips.some(a => tips.some(b => b !== a && b.startsWith(a)))).toBe(false);
    let hit = ''; document.body.addEventListener('click', e => { hit = (e.target as HTMLElement).id; });
    const last = tips.at(-1)!; expect(last.length).toBe(2); key(document.body, last[0].toLowerCase()); expect(hit).toBe(''); key(document.body, last[1].toLowerCase()); expect(hit).toBe('bar');
    expect($('.keytips')).toBeNull();
  });
  it('the start tiles follow the arrows from right to left too (H10-18)', async () => {
    const { mountStart } = await import('../src/app/start'); const el = document.createElement('div'); document.body.append(el); localStorage.setItem('pdfbrick.welcomed', '1'); mountStart(el);
    const tiles = [...el.querySelectorAll<HTMLElement>('.strow:not([hidden]) .stile')]; tiles[1].focus();
    key(tiles[1], 'ArrowRight'); expect(document.activeElement).toBe(tiles[2]);
    document.documentElement.dir = 'rtl'; key(tiles[2], 'ArrowRight'); expect(document.activeElement).toBe(tiles[1]);
  }, LONG);
});

describe('the window', () => {
  it('reads out only what is new in the status bar, and gives each kind of file its icon (H10-10, H10-20)', async () => {
    const S = await import('../src/app/shell');
    S.newInStatus(['Page 1 of 9', '100%', '', '', 'Saved']);
    expect(S.newInStatus(['Page 2 of 9', '100%', '', '', 'Saved'])).toBe('Page 2 of 9'); expect(S.newInStatus(['Page 2 of 9', '100%', '', '', 'Saved'])).toBe('');
    const k = (name: string) => S.kindOf({ id: 'x', name });
    expect(['a.pdf', 'Untitled', 'Offer 2.1', 'photo.png', 'notes.txt', 'job.brick', 'shop.db', 'x.sqlite', 'a.xlsx'].map(k)).toEqual(['pdf', 'pdf', 'pdf', 'app', 'app', 'brick', 'db', 'db', 'xls']);
  }, LONG);
  it('the tray speaks the language, and the start with Windows is set again at each start (H10-19, T10-1)', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {}); const W = await import('../src/workflow/watch');
    localStorage.setItem('pdfbrick.tray', '1'); localStorage.setItem('pdfbrick.tray.autostart', '1');
    await W.wireTray(); expect(H.calls).toContainEqual(['set_autostart', { on: true }]);
    const words = () => H.calls.filter(c => c[0] === 'set_tray').map(c => (c[1] as { words: string[] }).words);
    expect(words()[0]).toHaveLength(5); document.dispatchEvent(new Event('pdfbrick-lang')); await vi.waitFor(() => expect(words()).toHaveLength(2));
    H.refuse = 'PDFBrick is switched off in Windows Settings > Apps > Startup. Switch it on there.'; await W.wireTray();
    await vi.waitFor(() => expect(document.body.textContent).toContain('does not start by itself')); expect(localStorage.getItem('pdfbrick.tray.autostart')).toBe('0');
  }, LONG);
});

describe('presenting', () => {
  it('a new show in the audience window keeps it open (H10-13)', async () => {
    const line: { ch?: { onmessage: (e: unknown) => void } } = {};
    vi.stubGlobal('BroadcastChannel', class { onmessage = () => undefined; constructor(n: string) { if (n === CHANNEL) line.ch = this as never; } postMessage() {} close() {} });
    const close = vi.spyOn(window, 'close').mockImplementation(() => undefined); vi.useFakeTimers();
    (await import('../src/workspaces/audience')).mountAudience();
    line.ch!.onmessage({ data: { type: 'end' } }); vi.advanceTimersByTime(500); line.ch!.onmessage({ data: { type: 'frame', w: 10, h: 10 } }); vi.advanceTimersByTime(3000); expect(close).not.toHaveBeenCalled();
    line.ch!.onmessage({ data: { type: 'end' } }); vi.advanceTimersByTime(2000); expect(close).toHaveBeenCalledTimes(1);
  }, LONG);
  it('Space presses the button it is on, and long notes scroll (H10-12)', async () => {
    const { controller, renderer } = await import('../src/app/state'), { present } = await import('../src/workspaces/present'), { PDFDocument } = await import('pdf-lib');
    const pdf = await PDFDocument.create(); for (let i = 0; i < 3; i++) pdf.addPage();
    vi.spyOn(controller, 'current').mockReturnValue({ id: 'r', pageCount: 3, bytes: await pdf.save() } as never); vi.spyOn(renderer, 'sync').mockReturnValue(new Promise(() => undefined) as never); vi.stubGlobal('BroadcastChannel', class { postMessage() {} close() {} });
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    present({ docId: 'P', page: 0, notes: false, presenter: true });
    const end = $('[data-pv="end"]'), notes = $('.pv-notes');
    end.focus(); expect(key(end, ' ').defaultPrevented).toBe(false); expect(key(end, 'PageDown').defaultPrevented).toBe(true);
    expect(key(notes, 'ArrowDown').defaultPrevented).toBe(true);
    Object.defineProperty(notes, 'scrollHeight', { value: 900 }); Object.defineProperty(notes, 'clientHeight', { value: 100 });
    expect(key(notes, 'ArrowDown').defaultPrevented).toBe(false); expect(key(notes, ' ').defaultPrevented).toBe(true);
    $('[data-pv="black"]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); expect(document.activeElement).toBe($('.present'));
    await vi.waitFor(() => expect(opened).toHaveBeenCalled()); key(document.body, 'Escape');
  }, LONG);
});

describe('Screenshot Studio from the keyboard (H10-14)', () => {
  const ctx = new Proxy({}, { get: () => () => undefined }), fills: number[][] = [];
  const g = new Proxy({}, { get: (_, k) => (k === 'fillRect' ? (...a: number[]) => { fills.push(a); } : () => undefined), set: () => true });
  it('a black-out box is placed, moved and sized; a part of the screen is chosen', async () => {
    const cuts: number[][] = [];
    vi.stubGlobal('createImageBitmap', vi.fn(async (_: unknown, ...a: number[]) => { if (a.length) cuts.push(a); return { width: 800, height: 400, close() {} }; }));
    vi.stubGlobal('OffscreenCanvas', class { width: number; height: number; constructor(w: number, h: number) { this.width = w; this.height = h; } getContext() { return g; } });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ctx as never);
    vi.stubGlobal('navigator', { userAgent: 'x', mediaDevices: { getDisplayMedia: async () => ({ getTracks: () => [{ stop() {} }] }) } });
    vi.spyOn(HTMLMediaElement.prototype, 'srcObject', 'set').mockImplementation(() => undefined); vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => undefined);
    await (await import('../src/capture/studio')).openScreenshotStudio();
    $('[data-take]').click(); await vi.waitFor(() => expect($('.capregion')).toBeTruthy(), 3000);
    const pick = $('.capregion'); key(pick, 'ArrowRight'); key(pick, 'ArrowRight'); key(pick, 'ArrowDown', { shiftKey: true }); key(pick, 'Enter');
    await vi.waitFor(() => expect($('.captray [data-i]')).toBeTruthy());
    expect(cuts).toHaveLength(1); expect(cuts[0][2]).toBeLessThan(800);
    const black = $<HTMLInputElement>('[name="captool"][value="black"]'); black.checked = true; black.dispatchEvent(new Event('change', { bubbles: true }));
    const c = $('.capstage canvas'); expect(c.tabIndex).toBe(0); c.focus(); key(c, 'Enter'); expect(fills.at(-1)).toEqual([300, 150, 200, 100]);
    key(c, 'ArrowRight'); key(c, 'ArrowDown', { shiftKey: true }); await tick(60); expect(fills.at(-1)).toEqual([304, 150, 200, 104]);
  }, LONG);
});

describe('what a file’s rights allow', () => {
  it('the Simulator does not take a table out of a document that may not be copied (T9-2)', async () => {
    const { simulateTable, mountSimulator } = await import('../src/workspaces/simulate'), rows = [['Item', 'Price'], ['Pen', '2.00'], ['Ink', '3.00'], ['Total', '5.00']];
    const body = document.createElement('div'); document.body.append(body); setRights('given:T', { ...FULL, copy: false, source: 'password' } as never);
    simulateTable(rows, 'T'); await mountSimulator(body, () => true); body.querySelector<HTMLElement>('[data-sm="send"]')!.click(); await tick();
    expect($('.sendto')).toBeNull(); expect($('.toast.bad')).toBeTruthy();
    forgetRights('given:T'); body.querySelector<HTMLElement>('[data-sm="send"]')!.click(); await tick(); expect($('.sendto')).toBeTruthy();
  }, LONG);
  it('a file that may not be edited is still offered what only looks at it or sends it (T11-5)', async () => {
    const { controller } = await import('../src/app/state'), { drawings } = await import('../src/draw/store'), { emptyPage } = await import('../src/draw/model');
    await import('../src/onboard/next'); const { collect } = await import('../src/onboard/suggest');
    const page = { ...emptyPage(), boxes: [{ id: 'b' }] } as never;
    vi.spyOn(drawings, 'allPages').mockReturnValue(new Map([[0, page]])); vi.spyOn(drawings, 'page').mockReturnValue(page); vi.spyOn(controller, 'current').mockReturnValue({ id: 'r', pageCount: 1, bytes: new Uint8Array() } as never);
    const said = async (r: object) => { setRights('D', { ...FULL, source: 'password', ...r } as never); return (await collect({ workspace: 'home', docId: 'D', selection: null })).filter(s => s.id.startsWith('next:')).map(s => s.label); };
    expect(await said({ edit: false })).toEqual(['Save as a picture', 'Present it', 'Compare with another version', 'Send to…']);
    expect(await said({ edit: false, copy: false })).toEqual(['Present it', 'Compare with another version', 'Send to…']);
    expect(await said({})).toHaveLength(6); forgetRights('D');
  }, LONG);
});
