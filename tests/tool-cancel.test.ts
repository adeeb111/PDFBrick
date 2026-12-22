// @vitest-environment happy-dom
/* One Cancel for every tool (src/app/tool-run.ts): it ends at once, nothing is saved, and the document is as it was. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { PDFDocument } from 'pdf-lib';
import { controller, renderer } from '../src/app/state';
import { cancellable } from '../src/app/tool-run';
import { progress } from '../src/app/progress';
import type { ToolContext } from '../src/tools/types';

const made: string[] = [], said: string[] = [];
let docId = '';
const ctx = () => ({ controller, renderer, docId, async saveFiles(f: { name: string }[]) { made.push(...f.map(x => x.name)); }, download(n: string) { made.push(n); }, async openAsNew(n: string) { made.push(n); }, toast(m: string) { said.push(m); }, form: async () => ({ a: 1 }), pickFiles: async () => [], pickPdfs: async () => [], askNumber: async () => 1, report: async () => {} }) as unknown as ToolContext;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
/** Presses Cancel once the panel shows. */
const press = async () => { await expect.poll(() => document.querySelector('.pgpanel [data-cancel]'), { timeout: 3000 }).toBeTruthy(); document.querySelector<HTMLElement>('.pgpanel [data-cancel]')!.click(); return Date.now(); };

beforeEach(async () => { made.length = said.length = 0; document.body.innerHTML = ''; const d = await PDFDocument.create(); d.addPage(); docId = await controller.open('a.pdf', await d.save()); });

describe('Cancel for every tool', () => {
  it('a tool that makes a file: nothing is saved, and it stops working', async () => {
    const r = cancellable(ctx(), 'Pictures'); let steps = 0;
    const end = r.run(async () => { for (let i = 0; i < 500; i++) { await wait(20); r.ctx.controller.list(); steps++; } await r.ctx.saveFiles([{ name: 'x.zip', bytes: new Uint8Array() }], 'x.zip'); });
    const at = await press();
    expect(await end).toBe(true); expect(Date.now() - at).toBeLessThan(1000);
    const was = steps; await wait(100);
    expect(steps).toBe(was); expect(made).toEqual([]); expect(document.querySelector('.pgpanel')).toBeNull();
  });
  it('a change that goes on computing is abandoned: the document is free and as it was, also when a part of the work was in', async () => {
    const r = cancellable(ctx(), 'Change'), before = controller.current(docId).id;
    const end = r.run(async () => {
      await r.ctx.controller.apply(docId, { kind: 'x', label: 'one', run: async b => { const d = await PDFDocument.load(b); d.addPage(); return d.save(); } });
      expect(controller.current(docId).pageCount).toBe(2);
      await r.ctx.controller.apply(docId, { kind: 'x', label: 'two', run: async b => { await wait(5000); return b; } });
    });
    const at = await press();
    expect(await end).toBe(true); expect(Date.now() - at).toBeLessThan(1000);
    expect(controller.current(docId).id).toBe(before); expect(controller.isBusy(docId)).toBe(false);
  });
  it('a tool that never looks is left behind, and what it does later comes to nothing', async () => {
    const r = cancellable(ctx(), 'Deaf'); let late: unknown;
    const end = r.run(async () => { await wait(2600); try { await r.ctx.openAsNew('late.pdf', new Uint8Array()); } catch (e) { late = e; } r.ctx.toast('Made it'); });
    const at = await press();
    expect(await end).toBe(true); expect(Date.now() - at).toBeLessThan(1500);
    await wait(2600);
    expect(late).toBeTruthy(); expect(made).toEqual([]); expect(said).toEqual([]);
  }, 10_000);
  it('no panel while a window waits for the person, for a quick tool, or beside the tool\'s own', async () => {
    const r = cancellable(ctx(), 'Asks'), seen = () => document.querySelectorAll('.pgpanel').length;
    const wrap = document.createElement('div'); wrap.className = 'dialog-wrap'; document.body.append(wrap);
    await r.run(async () => {
      await wait(1000); expect(seen()).toBe(0);
      wrap.remove(); const own = progress('Own'); await wait(1000); expect(seen()).toBe(1); own.done();
    });
    expect(seen()).toBe(0);
  });
  it('pages removed or turned round: Cancel stops it, and they do not go later', async () => {
    const { applyPages } = await import('../src/tools/organize/_shared');
    const r = cancellable(ctx(), 'Remove pages'), before = controller.current(docId).id; let ran = false;
    const end = r.run(() => applyPages(r.ctx, docId, { kind: 'x', label: 'x', pageMap: n => [...Array(n).keys()], run: async b => { await wait(2500); const d = await PDFDocument.load(b); d.addPage(); ran = true; return d.save(); } }));
    await press();
    expect(await end).toBe(true); await expect.poll(() => ran, { timeout: 5000 }).toBe(true); await wait(500);
    expect(controller.current(docId).id).toBe(before);
  }, 10_000);
  it('cancelled while its pages are compared: nothing is said of pages kept', async () => {
    const { checkPairs, onUnchecked } = await import('../src/core/verify'), told: number[] = [];
    onUnchecked(n => told.push(n));
    const drawer = { withDoc: () => new Promise<never>(() => {}), pixels: async () => ({}) }, b = controller.current(docId).bytes;
    controller.useChangeCheck((x, y, n, pairs, stop) => checkPairs(drawer as never, x, y, n, pairs, undefined, stop));
    try {
      const r = cancellable(ctx(), 'Properties');
      const end = r.run(() => r.ctx.controller.apply(docId, { kind: 'metadata', label: 'x', run: async x => { const d = await PDFDocument.load(x); d.setTitle('new'); return d.save(); } }));
      await press();
      expect(await end).toBe(true); await wait(50);
      expect(told).toEqual([]); expect(controller.current(docId).bytes).toBe(b);
    } finally { controller.useChangeCheck(async () => null); }
  });
  it('an error of the tool is still its error', async () => {
    await expect(cancellable(ctx(), 'Bad').run(async () => { throw new Error('no good'); })).rejects.toThrow('no good');
  });
});
