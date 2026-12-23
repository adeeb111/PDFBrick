// @vitest-environment happy-dom
// The drawings, their undo steps, the file's versions and what is saved, together: whatever is done in whatever order, a
// file said to be saved holds what is on screen, Redo never takes the place of new work, and nothing lands on another page.
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
vi.mock('../src/app/form', async orig => ({ ...(await orig<object>()), ask: async () => true }));
import { PDFDocument, PDFName, PDFArray, PDFDict } from 'pdf-lib';
import { controller, decks } from '../src/app/state';
import { drawings } from '../src/draw/store';
import { reorder, rotate } from '../src/core/ops';
import { commitDrawings, movePages, stepBack } from '../src/draw/commit';
import { readDrawings, saveDrawingsOp, statesToKeep, STATES_MAX_CHARS } from '../src/draw/pdf';
import { emptyPage, type DPage } from '../src/draw/model';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const open = async (name: string, pages = 3) => { const d = await PDFDocument.create(); for (let i = 0; i < pages; i++) d.addPage([200 + i, 300]); return controller.open(name, await d.save()); };
const text = (id: string, i: number, w: string) => drawings.change(id, i, p => { p.texts.push({ id: `T:${w}`, x: 20, y: 60, text: w }); });
const pic = (id: string, w: string, href?: string) => drawings.change(id, 0, p => { p.pics.push({ id: w, x: 20, y: 20, w: 50, h: 40, src: PNG, ...(href ? { href } : {}) }); });
const show = (m: Map<number, DPage>) => [...m].sort((a, b) => a[0] - b[0]).flatMap(([i, p]) => [...p.texts.map(x => `${i}:${x.text}`), ...p.pics.map(x => `${i}:${x.id}`)]).join(' ');
const here = (id: string) => show(drawings.allPages(id)), inFile = async (id: string) => show(await readDrawings(controller.current(id).bytes));
const save = (id: string) => commitDrawings(id, 'editable', true);

describe('new work after Undo', () => {
  it('a picture added after undoing a saved one is what is saved, Redo pressed or not', async () => {
    for (const redo of [(id: string) => { stepBack(id, true); }, (id: string) => { controller.redo(id); }]) {
      const id = await open('p.pdf'); pic(id, 'old'); await save(id);
      stepBack(id, false); stepBack(id, false); pic(id, 'new'); redo(id);
      expect(here(id)).toBe('0:new'); expect(drawings.isDirty(id)).toBe(true);
      await save(id); expect(await inFile(id)).toBe('0:new');
    }
  });
  it('content added after undoing a flatten stays, and is unsaved', async () => {
    for (const redo of [(id: string) => { stepBack(id, true); }, (id: string) => { controller.redo(id); }]) {
      const id = await open('f.pdf'); text(id, 0, 'one'); await commitDrawings(id, 'flatten', true, true); controller.get(id).savedRevisionId = controller.current(id).id;
      controller.undo(id); text(id, 0, 'two'); redo(id);
      expect(here(id)).toBe('0:one 0:two'); expect(drawings.isDirty(id)).toBe(true);
    }
  });
  it('without new work, Redo of a flatten and of a save go on as before', async () => {
    const id = await open('g.pdf'); text(id, 0, 'one'); await save(id); text(id, 0, 'two'); await commitDrawings(id, 'flatten', true, true);
    controller.undo(id); expect(here(id)).toBe('0:one 0:two'); controller.redo(id); expect(here(id)).toBe(''); controller.undo(id); expect(here(id)).toBe('0:one 0:two');
  });
  it('a page change saved with nothing drawn is still a step of its own', async () => {
    const id = await open('n.pdf', 1), add = (at: number) => movePages(id, { kind: 'insert-blank', label: 'A', async run(b) { const d = await PDFDocument.load(b); d.insertPage(at, [200, 300]); return d.save(); } }, n => Array.from({ length: n }, (_, i) => (i >= at ? i + 1 : i)));
    const now = () => `${controller.current(id).pageCount} ${here(id)}`;
    await add(1); await add(2); await save(id); text(id, 2, 'x');
    const seen = [now()]; for (let i = 0; i < 3; i++) { stepBack(id, false); seen.push(now()); } expect(seen).toEqual(['3 2:x', '3 ', '2 ', '1 ']);
    for (const want of ['2 ', '3 ', '3 2:x']) { stepBack(id, true); expect(now()).toBe(want); }
  });
});

describe('any order of typing, saving, flattening, page changes, Undo and Redo', () => {
  let seed = 1, n = 0; const R = (k: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % k; };
  /* each page has a width of its own, and each text says the width of the page it was typed on */
  const widths = async (id: string) => (await PDFDocument.load(controller.current(id).bytes, { updateMetadata: false })).getPages().map(p => Math.round(p.getWidth()));
  for (const reading of [false, true]) it(`a saved file holds what is shown, and nothing is lost or misplaced${reading ? ', the reading view\'s Undo and Redo too' : ''}`, async () => {
    for (let run = 1; run <= 45; run++) {
      seed = run * 7919 + (reading ? 1 : 0); let W = 300; const id = await open(`r${run}`), log: string[] = [];
      const check = async () => {
        const w = await widths(id), wrong = [...drawings.allPages(id)].flatMap(([i, p]) => p.texts.filter(x => Number(x.text.split('_')[0]) !== w[i]).map(x => `${x.text}@${i}`));
        expect(wrong, log.join('; ')).toEqual([]);
        if (!drawings.isDirty(id)) expect(await inFile(id), `said to be saved: ${log.join('; ')}`).toBe(here(id));
      };
      for (let j = 0; j < 5 + R(8); j++) {
        const o = R(reading ? 13 : 11), w = await widths(id);
        if (o < 4) { const i = R(w.length), x = `${w[i]}_${++n}`; text(id, i, x); log.push(`type ${x}`); if (!R(3)) { const was = here(id); if (reading) controller.redo(id); else stepBack(id, true); log.push('redo at once'); expect(here(id), log.join('; ')).toBe(was); } }
        else if (o === 4 || o === 5) { await save(id); log.push('save'); }
        else if (o === 6) { const at = R(w.length + 1), width = ++W; await movePages(id, { kind: 'insert-blank', label: 'A', async run(b) { const d = await PDFDocument.load(b, { updateMetadata: false }); d.insertPage(at, [width, 300]); return d.save(); } }, c => Array.from({ length: c }, (_, i) => (i >= at ? i + 1 : i))); log.push(`page ${width}@${at}`); }
        else if (o === 7) { const ord = w.map((_, i) => i); ord.push(ord.shift()!); const op = reorder(ord, 'm'); await movePages(id, op, op.pageMap!); log.push('move'); }
        else if (o === 8) { stepBack(id, false); log.push('undo'); }
        else if (o === 9) { stepBack(id, true); log.push('redo'); }
        else if (o === 10) { if (R(2)) { await commitDrawings(id, 'flatten', true, true); log.push('flatten'); } else { await save(id); await controller.apply(id, rotate([R(w.length)], 180)); log.push('turn'); } }
        else if (o === 11) { controller.undo(id); log.push('read: undo'); }
        else { controller.redo(id); log.push('read: redo'); }
        await check();
      }
      const end = `${controller.current(id).pageCount} ${here(id)}`, whole = !drawings.canRedo(id) && !controller.canRedo(id);
      for (let i = 0; i < 40; i++) stepBack(id, false); await check();
      for (let i = 0; i < 40; i++) stepBack(id, true); await check();
      if (whole) expect(`${controller.current(id).pageCount} ${here(id)}`, log.join('; ')).toBe(end);
      controller.close(id); drawings.close(id);
    }
  }, 120000);
});

describe('what a save leaves in the file', () => {
  const links = async (b: Uint8Array) => { const d = await PDFDocument.load(b); return d.getPages().map(p => { const a = p.node.lookup(PDFName.of('Annots')); return a instanceof PDFArray ? a.asArray().filter(r => { const x = d.context.lookup(r); return x instanceof PDFDict && x.get(PDFName.of('Subtype'))?.toString() === '/Link'; }).length : 0; }); };
  it('no link is left of a linked picture taken away by Undo', async () => {
    const id = await open('l.pdf'); pic(id, 'P', 'https://example.org/'); await save(id); expect(await links(controller.current(id).bytes)).toEqual([1, 0, 0]);
    drawings.undo(id); expect(drawings.allPages(id).has(0)).toBe(false); await save(id); expect(await links(controller.current(id).bytes)).toEqual([0, 0, 0]);
  });
  it('a picture\'s link to a page follows it, and goes when the page goes', () => {
    drawings.change('L', 0, p => { p.pics.push({ id: 'a', x: 0, y: 0, w: 9, h: 9, src: PNG, href: '#page=3' }, { id: 'b', x: 0, y: 0, w: 9, h: 9, src: PNG, href: '#page=2' }, { id: 'c', x: 0, y: 0, w: 9, h: 9, src: PNG, href: 'https://example.org/' }); });
    drawings.remap('L', [1, -1, 0]); expect(drawings.page('L', 1).pics.map(c => c.href)).toEqual(['#page=1', undefined, 'https://example.org/']);
  });
  it('a captured drawing too large for the file does not take the others with it', async () => {
    const st = (sid: string, size: number) => ({ id: sid, at: 1, label: sid, pages: [[0, { ...emptyPage(), texts: [{ id: 't', text: 'x'.repeat(size), x: 1, y: 1 }] }]] as [number, DPage][] });
    const all = [st('a', 10), st('b', 20), st('big', STATES_MAX_CHARS + 5), st('c', 30)];
    expect(statesToKeep(all).map(s => s.id)).toEqual(['a', 'b', 'c']); expect(statesToKeep(all.slice(0, 3)).map(s => s.id)).toEqual(['a', 'b']);
    const d = await PDFDocument.create(); d.addPage(); expect((await saveDrawingsOp(new Map(), 'editable', undefined, all).run(await d.save(), new AbortController().signal)).byteLength).toBeLessThan(100000);
  });
  it('a new deck saved as PowerPoint is saved back into it, until its slides are flattened', async () => {
    const id = await open('deck.pdf'); decks.add(id); text(id, 0, 'Hi');
    const { rememberOrigin } = await import('../src/office/origin'), { canSaveBack } = await import('../src/office/saveas');
    rememberOrigin(id, { path: 'C:\\w\\deck.pptx', kind: 'pptx', shown: 'deck.pptx' });
    expect(await canSaveBack(id)).toBe(true);
    await commitDrawings(id, 'flatten', true, true); text(id, 0, 'mark'); expect(await canSaveBack(id)).toBe(false);
    drawings.undo(id); controller.undo(id); expect(await canSaveBack(id)).toBe(true);
  });
});
