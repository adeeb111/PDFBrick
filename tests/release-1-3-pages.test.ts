// @vitest-environment happy-dom
// Pages and their drawings, found in the check before 1.3: Undo of a page put in, the copy of a slide already saved,
// Draw while words are typed, crop, keywords and settings with an odd character.
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { PDFDocument } from 'pdf-lib';
import { controller } from '../src/app/state';
import { drawings } from '../src/draw/store';
import { commitDrawings, movePages, onlySavedSince, pagesAfter } from '../src/draw/commit';
import { readDrawings, withoutArt } from '../src/draw/pdf';
import { insertPageLike } from '../src/core/page-size';
import { duplicatePages } from '../src/core/carry';
import { withProperties } from '../src/tools/edit/metadata';
import { PAGE_SHAPE_TOOLS } from '../src/app/pageshape';
import { parseFlags } from '../src/terminal/unattended';
import type { Operation } from '../src/core/controller';

const open = async () => { const d = await PDFDocument.create(); for (let i = 0; i < 3; i++) d.addPage([200 + i, 300]); return controller.open('p.pdf', await d.save()); };
const ink = (id: string, page: number, name: string) => drawings.change(id, page, p => { p.ink.push({ id: `IK:${name}`, col: '#000000', kind: 'pen', pts: [[10, 10, 2], [50, 50, 2]] }); });
const at = (pages: Map<number, { ink: { id: string }[] }>) => Object.fromEntries([...pages].filter(([, p]) => p.ink.length).map(([i, p]) => [i, p.ink.map(x => x.id.slice(3)).join()]));
const here = (id: string) => at(drawings.allPages(id)), inFile = async (id: string) => at(await readDrawings(controller.current(id).bytes));
const edit = (label: string, fn: (d: PDFDocument) => unknown): Operation => ({ kind: 'insert-blank', label, async run(b) { const d = await PDFDocument.load(b, { updateMetadata: false }); await fn(d); return d.save(); } });

describe('a page put in between pages with drawings', () => {
  it('Undo puts every drawing back on its own page, Redo what was put on the new one', async () => {
    const id = await open(); for (const i of [0, 1, 2]) ink(id, i, `p${i + 1}`);
    expect(await commitDrawings(id, 'editable', true)).toBe(true);
    await movePages(id, edit('blank', d => insertPageLike(d, 1, d.getPage(0))), pagesAfter(1), undefined, () => ink(id, 1, 'new'));
    expect(here(id)).toEqual({ 0: 'p1', 1: 'new', 2: 'p2', 3: 'p3' });
    controller.undo(id);
    expect(here(id)).toEqual({ 0: 'p1', 1: 'p2', 2: 'p3' });
    controller.redo(id);
    expect(here(id)).toEqual({ 0: 'p1', 1: 'new', 2: 'p2', 3: 'p3' });
    controller.undo(id); ink(id, 0, 'more'); await commitDrawings(id, 'editable', true);
    expect(await inFile(id)).toEqual({ 0: 'p1,more', 1: 'p2', 2: 'p3' });
  });
  it('a copied page is copied without leaving its old drawing under the new one', async () => {
    const id = await open(); ink(id, 0, 'old'); await commitDrawings(id, 'editable', true);
    const d = await PDFDocument.load(controller.current(id).bytes), plain = (await PDFDocument.load(await withoutArt(controller.current(id).bytes))).getPage(0).node.Contents()!.toString();
    await duplicatePages(d, [0], 1);
    const bare = await PDFDocument.load(await withoutArt(await d.save()));
    expect([0, 1].map(i => String(bare.getPage(i).node.Contents()).split('R').length)).toEqual([0, 1].map(() => plain.split('R').length));
  });
});

it('a save is told from any other change, so the open editor stays as it is', async () => {
  const id = await open(), start = controller.current(id).id;
  expect(onlySavedSince(id, start)).toBe(false);
  ink(id, 0, 'a'); await commitDrawings(id, 'editable', true); ink(id, 0, 'b'); await commitDrawings(id, 'editable', true);
  expect(onlySavedSince(id, start)).toBe(true);
  await controller.apply(id, edit('x', d => { d.addPage([10, 10]); }));
  expect(onlySavedSince(id, start)).toBe(false);
  expect(onlySavedSince(id, null)).toBe(false);
});

it('Crop and Trim ask about drawings first, as Rotate does', () => {
  for (const x of ['rotate', 'crop', 'auto-crop']) expect(PAGE_SHAPE_TOOLS.has(x), x).toBe(true);
});

it('keywords keep their commas when only the title is changed', async () => {
  const d = await PDFDocument.create(); d.addPage(); d.setKeywords(['invoice, tax return, 2025']);
  const was = { title: '', author: '', subject: '', keywords: 'invoice, tax return, 2025', creator: '', producer: '' };
  const out = await PDFDocument.load(await withProperties(await d.save(), { ...was, title: 'New' }, was), { updateMetadata: false });
  expect([out.getTitle(), out.getKeywords()]).toEqual(['New', 'invoice, tax return, 2025']);
});

it('a setting with a line separator in it is still that setting', () => {
  const { flags, rest } = parseFlags(['--words=One\u2028Two', '--text=a\nb']);
  expect([flags.get('words'), flags.get('text'), rest]).toEqual(['One\u2028Two', 'a\nb', []]);
});
