// @vitest-environment happy-dom
// Drawings made after pages were moved or flattened stay through Undo and Redo of the save that put them in.
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
vi.mock('../src/app/form', async orig => ({ ...(await orig<object>()), ask: async () => true }));
import { PDFDocument } from 'pdf-lib';
import { controller } from '../src/app/state';
import { drawings } from '../src/draw/store';
import { reorder, rotate } from '../src/core/ops';
import { commitDrawings, movePages } from '../src/draw/commit';
import { readDrawings } from '../src/draw/pdf';

const open = async (name: string) => { const d = await PDFDocument.create(); for (let i = 0; i < 3; i++) d.addPage([200 + i, 300]); return controller.open(name, await d.save()); };
const text = (id: string, page: number, words: string) => drawings.change(id, page, p => { p.texts.push({ id: words, text: words, x: 20, y: 20 }); });
const words = (pages: Map<number, { texts: { text: string }[] }>) => [...pages.values()].flatMap(p => p.texts.map(x => x.text)).sort();
const here = (id: string) => words(drawings.allPages(id)), inFile = async (id: string) => words(await readDrawings(controller.current(id).bytes));
const swap = async (id: string) => { const op = reorder([1, 0, 2]); await movePages(id, op, op.pageMap!); };

describe('Undo and Redo after pages moved', () => {
  it('keeps the text put in since, and the next save still has it', async () => {
    const id = await open('a.pdf');
    text(id, 0, 'one'); await commitDrawings(id, 'editable', true);
    await swap(id); text(id, 2, 'IMPORTANT'); await commitDrawings(id, 'editable', true);
    controller.undo(id);
    expect(here(id)).toEqual(['IMPORTANT', 'one']); expect(drawings.isDirty(id)).toBe(true);
    controller.redo(id);
    expect(here(id)).toEqual(['IMPORTANT', 'one']);
    text(id, 1, 'later'); await commitDrawings(id, 'editable', true);
    expect(await inFile(id)).toEqual(['IMPORTANT', 'later', 'one']);
  });
  it('brings back each save\'s own text, two saves and another change on', async () => {
    const id = await open('b.pdf');
    text(id, 0, 'one'); await commitDrawings(id, 'editable', true);
    await swap(id); text(id, 2, 'first'); await commitDrawings(id, 'editable', true);
    await controller.apply(id, rotate([0], 90)); text(id, 2, 'second'); await commitDrawings(id, 'editable', true);
    for (let i = 0; i < 4; i++) controller.undo(id);
    for (let i = 0; i < 4; i++) controller.redo(id);
    expect(here(id)).toEqual(['first', 'one', 'second']); expect(drawings.isDirty(id)).toBe(false);
  });
  it('gives back what was drawn after the move when a flatten is undone', async () => {
    const id = await open('c.pdf');
    text(id, 0, 'one'); await swap(id); text(id, 2, 'IMPORTANT');
    await commitDrawings(id, 'flatten', true, true); expect(here(id)).toEqual([]);
    controller.undo(id);
    expect(here(id)).toEqual(['IMPORTANT', 'one']);
  });
});

describe('Undo and Redo after a flatten', () => {
  it('keeps the text put in since', async () => {
    const id = await open('d.pdf');
    text(id, 0, 'flat'); await commitDrawings(id, 'flatten', true, true);
    text(id, 1, 'IMPORTANT'); await commitDrawings(id, 'editable', true);
    controller.undo(id); controller.redo(id);
    expect(here(id)).toEqual(['IMPORTANT']);
    text(id, 2, 'later'); await commitDrawings(id, 'editable', true);
    expect(await inFile(id)).toEqual(['IMPORTANT', 'later']);
  });
});
