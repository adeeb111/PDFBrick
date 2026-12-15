// @vitest-environment happy-dom
// R5C-02: in the desktop app F5 and Ctrl+R reloaded at once, and Sheets workbooks and Web Studio pages (no crash copy)
// were lost. With anything unsaved, a reload key now asks first; with nothing unsaved it reloads as before.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
const H = vi.hoisted(() => ({ asked: [] as string[], answer: true }));
vi.mock('../src/app/form', () => ({ ask: async (q: string) => { H.asked.push(q); return H.answer; } }));
import { guardReload, isReloadKey } from '../src/app/reload';

let names: string[] = [];
let reloads = 0;
guardReload(() => names, () => { reloads++; });

const press = (init: KeyboardEventInit) => { const e = new KeyboardEvent('keydown', { ...init, cancelable: true, bubbles: true }); dispatchEvent(e); return e; };
const settle = () => new Promise(r => setTimeout(r, 0));

describe('a reload key with unsaved work (R5C-02)', () => {
  beforeEach(() => { H.asked = []; H.answer = true; reloads = 0; names = []; });

  it('knows the reload keys', () => {
    expect(isReloadKey(new KeyboardEvent('keydown', { key: 'F5' }))).toBe(true);
    expect(isReloadKey(new KeyboardEvent('keydown', { key: 'F5', ctrlKey: true }))).toBe(true);
    expect(isReloadKey(new KeyboardEvent('keydown', { key: 'r', ctrlKey: true }))).toBe(true);
    expect(isReloadKey(new KeyboardEvent('keydown', { key: 'R', ctrlKey: true, shiftKey: true }))).toBe(true);
    expect(isReloadKey(new KeyboardEvent('keydown', { key: 'r' }))).toBe(false);
    expect(isReloadKey(new KeyboardEvent('keydown', { key: 'F5', altKey: true }))).toBe(false);
  });

  /* R5R-07: Ctrl+R on a layout without Latin letters gives that layout's letter as e.key, and the web view still reloads */
  it('knows Ctrl+R on an Arabic or Russian layout by the key\'s place, and not Ctrl+P on Dvorak', () => {
    expect(isReloadKey(new KeyboardEvent('keydown', { key: 'ق', code: 'KeyR', ctrlKey: true }))).toBe(true);
    expect(isReloadKey(new KeyboardEvent('keydown', { key: 'к', code: 'KeyR', ctrlKey: true }))).toBe(true);
    expect(isReloadKey(new KeyboardEvent('keydown', { key: 'К', code: 'KeyR', ctrlKey: true, shiftKey: true }))).toBe(true);
    expect(isReloadKey(new KeyboardEvent('keydown', { key: 'к', code: 'KeyR' }))).toBe(false);
    expect(isReloadKey(new KeyboardEvent('keydown', { key: 'p', code: 'KeyR', ctrlKey: true }))).toBe(false);
  });

  it('Ctrl+R on a Russian layout with a workbook unsaved asks', async () => {
    names = ['Book1.xlsx'];
    H.answer = false;
    const e = press({ key: 'к', code: 'KeyR', ctrlKey: true });
    expect(e.defaultPrevented).toBe(true);
    await settle();
    expect(H.asked).toHaveLength(1);
    expect(reloads).toBe(0);
  });

  it('with nothing unsaved, F5 is left to the web view', async () => {
    const e = press({ key: 'F5' });
    await settle();
    expect(e.defaultPrevented).toBe(false);
    expect(H.asked).toEqual([]);
  });

  it('with a workbook unsaved, F5 asks and stops the reload; Cancel keeps the work', async () => {
    names = ['Budget.xlsx'];
    H.answer = false;
    const e = press({ key: 'F5' });
    expect(e.defaultPrevented).toBe(true);
    await settle();
    expect(H.asked).toHaveLength(1);
    expect(H.asked[0]).toContain('Budget.xlsx');
    expect(reloads).toBe(0);
  });

  it('Reload in the question reloads', async () => {
    names = ['index.html', 'Report.pdf'];
    press({ key: 'r', ctrlKey: true });
    await settle();
    expect(H.asked[0]).toContain('index.html, Report.pdf');
    expect(reloads).toBe(1);
  });

  it('a second press while the question is open asks nothing more', async () => {
    names = ['a.xlsx'];
    H.answer = false;
    const e1 = press({ key: 'F5' }), e2 = press({ key: 'F5' });
    expect(e1.defaultPrevented && e2.defaultPrevented).toBe(true);
    await settle();
    expect(H.asked).toHaveLength(1);
  });

  it('a long list is cut to three names', async () => {
    names = ['a', 'b', 'c', 'd', 'e'];
    H.answer = false;
    press({ key: 'F5' });
    await settle();
    expect(H.asked[0]).toContain('a, b, c and 2 more');
  });

  it('a key a view already used is not taken for a reload', async () => {
    names = ['a.xlsx'];
    const e = new KeyboardEvent('keydown', { key: 'r', ctrlKey: true, cancelable: true, bubbles: true });
    e.preventDefault();
    dispatchEvent(e);
    await settle();
    expect(H.asked).toEqual([]);
  });

  it('the desktop shell guards reloads with the open files and the work kept elsewhere', () => {
    const src = readFileSync('src/app/shell.ts', 'utf8');
    const tauri = src.slice(src.indexOf("if (!n.isTauri()) { window.addEventListener('beforeunload'"));
    expect(tauri.slice(0, 600)).toMatch(/guardReload\(\(\) => \[\.\.\.unsaved\(\)\.map\(shownName\), \.\.\.elsewhere\(\)\]\)/);
  });
});
