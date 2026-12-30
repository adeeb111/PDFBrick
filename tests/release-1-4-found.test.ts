// @vitest-environment happy-dom
// What the testers found on 2026-12-29: codes and dates in a saved workbook, bold on slides, a database cell left with
// Tab or by pressing a button, and copying from Edit where the author does not allow it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import type { Base } from '../src/database/model';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const H = vi.hoisted(() => ({ bases: [] as Base[] }));
vi.mock('../src/database/store', async o => ({ ...(await o<typeof import('../src/database/store')>()),
  readBases: async () => H.bases, bases: async () => H.bases, readBase: async (id: string) => H.bases.find(b => b.id === id) ?? null, saveBase: async () => 'ok', onSaved: () => {}, mirror: async () => {} }));
import { isBold } from '../src/office/bold';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { slidesToPptx } from '../src/office/pptx-io';
import { emptyPage, type DPage } from '../src/draw/model';
import { key, newSheet, readXlsx } from '../src/office/sheet-io';
import { bookCalc } from '../src/office/book-calc';
import { workbookFile } from '../src/office/write-file';
import { mountDatabase } from '../src/workspaces/database';
import { guardCopying } from '../src/app/copy-guard';
import { state } from '../src/app/state';
import { forgetRights, setRights, rightsOf } from '../src/core/rights';

const tick = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
afterEach(() => { document.body.innerHTML = ''; });

describe('a saved workbook', () => {
  const book = () => { const s = newSheet('S'); s.cells.set(key(0, 0), '2026-01-31'); s.cells.set(key(1, 0), '=A1+1'); s.cells.set(key(2, 0), '=2+3'); return [s]; };
  it('keeps a date worked out by a formula a date, and a number a number', () => {
    const b = book(), back = readXlsx(workbookFile(b, bookCalc(() => b), 'x'));
    expect([back[0].styles.get(key(1, 0))?.fmt, back[0].styles.get(key(2, 0))?.fmt]).toEqual(['date', undefined]);
    expect(b[0].styles.size).toBe(0);
  });
  it('does so when saved back into its file', () => {
    const b = book(); b[0].cells.delete(key(1, 0)); const file = workbookFile(b, bookCalc(() => b), 'x'), again = readXlsx(file);
    again[0].cells.set(key(1, 0), '=A1+1'); again[0].cells.set(key(2, 0), '=A1+2');
    const back = readXlsx(workbookFile(again, bookCalc(() => again), 'x', file));
    expect([back[0].styles.get(key(1, 0))?.fmt, back[0].styles.get(key(2, 0))?.fmt]).toEqual(['date', 'date']);
    expect(strFromU8(unzipSync(file)['xl/workbook.xml'])).toContain('S');
  });
});

it('bold is read as a word and as a number', () => {
  expect(['bold', 'bolder', '700', '600', '400', 'normal', ''].map(isBold)).toEqual([true, true, true, true, false, false, false]);
});

describe('a database cell', () => {
  const start = async () => {
    const now = Date.now();
    H.bases = [{ id: 'b1', name: 'Tasks', created: now, updated: now, tables: [{ id: 't1', name: 'Tasks', views: [{ id: 'v1', name: 'Grid', kind: 'grid' }],
      fields: [{ id: 'fA', name: 'Name', type: 'text' }, { id: 'fB', name: 'Place', type: 'text' }], rows: [{ id: 'r1', v: { fA: 'one', fB: 'here' } }, { id: 'r2', v: { fA: 'two', fB: 'there' } }] }] } as Base];
    const root = document.createElement('div'); document.body.append(root); await mountDatabase(root); await tick();
    const cell = (r: string, f: string) => root.querySelector<HTMLElement>(`[data-row="${r}"] [data-cell="${f}"]`)!; return { root, cell };
  };
  it('left with Tab is kept, and the next one opens', async () => {
    const { cell } = await start(); cell('r1', 'fB').click(); await tick();
    const i = cell('r1', 'fB').querySelector('input')!; i.value = 'moved'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })); await tick();
    expect(cell('r1', 'fB').textContent).toContain('moved'); expect(cell('r2', 'fA').querySelector('input')?.value).toBe('two');
  });
  it('left by pressing another cell is kept, and the press still does its work', async () => {
    const { cell } = await start(); cell('r1', 'fA').click(); await tick();
    const i = cell('r1', 'fA').querySelector('input')!, to = cell('r2', 'fB'); i.value = 'first';
    to.dispatchEvent(new Event('pointerdown', { bubbles: true })); i.dispatchEvent(new Event('blur')); expect(to.isConnected).toBe(true);
    to.dispatchEvent(new Event('pointerup', { bubbles: true })); to.click(); await tick();
    expect(cell('r1', 'fA').textContent).toContain('first'); expect(cell('r2', 'fB').querySelector('input')?.value).toBe('there');
  });
});

it('nothing of a PDF that forbids copying is copied or cut out of Edit; a dialog’s own words are', () => {
  guardCopying(); state.activeDoc = 'd1'; state.atStart = false; setRights('d1', { ...rightsOf('d1'), copy: false, source: 'pdf' });
  document.body.innerHTML = '<main class="viewer editstage"><p contenteditable="true">secret</p></main><div class="dialog"><p>own</p></div>';
  const stopped = (sel: string, k: string) => { const e = new Event(k, { bubbles: true, cancelable: true }); document.querySelector(sel)!.dispatchEvent(e); return e.defaultPrevented; };
  expect([stopped('.editstage p', 'copy'), stopped('.editstage p', 'cut'), stopped('.dialog p', 'copy')]).toEqual([true, true, false]);
  setRights('d1', { ...rightsOf('d1'), copy: true }); expect(stopped('.editstage p', 'copy')).toBe(false);
  forgetRights('d1'); state.activeDoc = null;
});

it('words made bold on a slide are bold in the PowerPoint file', () => {
  const p = { ...emptyPage(), frames: [{ id: 'f1', x: 10, y: 10, w: 300, h: 80, html: '<p>plain <span style="font-weight: bold;">strong</span></p>' }] } as DPage;
  const xml = strFromU8(unzipSync(slidesToPptx([p], { w: 720, h: 405 }, 'T'))['ppt/slides/slide1.xml']);
  expect(xml).toMatch(/<a:rPr[^>]*\bb="1"[^>]*>(?:(?!<\/a:r>).)*strong/); expect(xml).not.toMatch(/<a:rPr[^>]*\bb="1"[^>]*>(?:(?!<\/a:r>).)*plain/);
});

it('a new Arabic paragraph in an opened Word file runs from the right', () => {
  const page = { w: 595, h: 842, margin: 72 }, file = htmlToDocx('<p>First</p><p>Last</p>', page, 'x'), html = docxToHtml(file).html;
  const at = /<p([^>]*data-ox="[^"]*"[^>]*)>First<\/p>/.exec(html)!; expect(at).toBeTruthy();
  const out = strFromU8(unzipSync(htmlToDocx(html.replace(at[0], `${at[0]}<p${at[1]}>مرحبا بكم</p>`), page, 'x', { keep: true }))['word/document.xml']);
  const para = /<w:p\b(?:(?!<\/w:p>).)*مرحبا/s.exec(out)![0]; expect(para.slice(para.lastIndexOf('<w:p>'))).toContain('<w:bidi/>');
});
