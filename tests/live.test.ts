// @vitest-environment happy-dom
// Live items wait for a yes: keeping a changed workbook counts what would change and leaves the documents alone.
import { describe, it, expect, vi } from 'vitest';
// the PDF engine starts a worker when the app state loads; a stand-in is enough here
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
// the project's questions are asked in PDFBrick's own window (ask()); the tests answer them here
const answer = vi.hoisted(() => ({ fn: (_q: string): boolean => false }));
vi.mock('../src/app/form', async orig => ({ ...(await orig<typeof import('../src/app/form')>()), ask: async (q: string) => answer.fn(q) }));
import { drawings } from '../src/draw/store';
import { controller } from '../src/app/state';
import { keepWorkbook, liveState, liveWhere, pendingLive, refreshLive, closeProject } from '../src/project/project';
import { newSheet, key } from '../src/office/sheet-io';

describe('Live items', () => {
  it('asks before updating, reports state, and updates on yes', async () => {
    await closeProject(false);
    const s = newSheet('Data'); s.cells.set(key(0, 0), '42');
    await keepWorkbook({ id: 'W1', name: 'Budget', book: [s] });
    const docId = 'D1';
    (controller as unknown as { list: () => { id: string }[] }).list = () => [{ id: docId }];
    const ref = { book: 'W1', sheet: 'Data', sheetId: s.id, range: { r: 0, c: 0, r2: 0, c2: 0 } };
    drawings.change(docId, 0, p => { p.texts.push({ id: 'T1', text: '42', x: 0, y: 0, live: ref }); });
    expect(liveWhere(ref)).toBe('Budget › Data › A1');
    // Brick Graph: from the workbook, what uses it
    const { usesOf } = await import('../src/project/project');
    (controller as unknown as { list: () => { id: string; name: string }[] }).list = () => [{ id: docId, name: 'Report.pdf' }];
    expect(usesOf('W1')).toEqual([{ docId, doc: 'Report.pdf', page: 0, what: 'Value 42', where: 'Budget › Data › A1' }]);
    expect(usesOf('nothing')).toEqual([]);
    expect(await liveState(drawings.page(docId, 0).texts[0])).toBe('fresh');
    const s2 = newSheet('Renamed'); s2.id = s.id; s2.cells.set(key(0, 0), '400');
    expect(await keepWorkbook({ id: 'W1', name: 'Budget', book: [s2] })).toBe(1);
    expect(pendingLive()).toEqual({ book: 'Budget', n: 1 });
    expect(drawings.page(docId, 0).texts[0].text).toBe('42');
    expect(await liveState(drawings.page(docId, 0).texts[0])).toBe('changed');
    expect(await refreshLive()).toBe(1);
    expect(drawings.page(docId, 0).texts[0].text).toBe('400');
    expect(pendingLive()).toBeNull();
    // the sheet gone: broken, and the last value kept
    await keepWorkbook({ id: 'W1', name: 'Budget', book: [newSheet('Other')] });
    expect(await liveState(drawings.page(docId, 0).texts[0])).toBe('broken');
    expect(drawings.page(docId, 0).texts[0].text).toBe('400');
  });
});

describe('Live items find their sheet by its lasting id', () => {
  it('does not follow a deleted sheet to a new one with the same name', async () => {
    const { findSheet } = await import('../src/project/project');
    const a = newSheet('Data'), b = newSheet('Data');
    const ref = { book: 'W', sheet: 'Data', sheetId: a.id, range: { r: 0, c: 0, r2: 0, c2: 0 } };
    expect(findSheet({ id: 'W', name: 'B', book: [a] }, ref)).toBe(a);
    // Data deleted, a new Data made: a different sheet, so the link is broken
    expect(findSheet({ id: 'W', name: 'B', book: [b] }, ref)).toBeUndefined();
    // items from before ids, and workbooks without ids, still go by name
    expect(findSheet({ id: 'W', name: 'B', book: [b] }, { ...ref, sheetId: undefined })).toBe(b);
    const old = { ...newSheet('Data'), id: undefined };
    expect(findSheet({ id: 'W', name: 'B', book: [old] }, ref)).toBe(old);
  });
});

describe('Opening a damaged project', () => {
  it('changes nothing when the person cancels, and opens the readable rest when they agree', async () => {
    const { zipSync, strToU8 } = await import('fflate');
    const { openProject, currentProject, keepWorkbook: keep, closeProject: close } = await import('../src/project/project');
    const { bookToJson } = await import('../src/office/sheet-io');
    await close(false); await keep({ id: 'CUR', name: 'Current', book: [newSheet('A')] });
    const manifest = { app: 'PDFBrick', kind: 'project', v: 1, name: 'Lab', docs: [{ file: 'docs/1.pdf', name: 'fake.pdf' }], books: [{ id: 'W2', name: 'Costs', file: 'books/W2.json' }], story: '' };
    const brick = zipSync({ 'manifest.json': strToU8(JSON.stringify(manifest)), 'docs/1.pdf': strToU8('not a pdf at all'), 'books/W2.json': strToU8(JSON.stringify(bookToJson([newSheet('Costs')]))) });
    const asked: string[] = [];
    answer.fn = q => { asked.push(q); return false; };
    await openProject({ name: 'Lab.brick', bytes: brick });
    expect(asked[0]).toMatch(/fake\.pdf \(damaged\)/);
    expect(currentProject()?.name).toBe('Current');
    answer.fn = () => true;
    await openProject({ name: 'Lab.brick', bytes: brick });
    expect(currentProject()?.name).toBe('Lab');
    expect(currentProject()?.books.map(b => b.name)).toEqual(['Costs']);
  });

  it('reads each document before opening: one that only starts like a PDF is listed as damaged', async () => {
    const { zipSync, strToU8 } = await import('fflate');
    const { openProject, currentProject, keepWorkbook: keep, closeProject: close } = await import('../src/project/project');
    const { bookToJson } = await import('../src/office/sheet-io');
    await close(false); await keep({ id: 'CUR', name: 'Current', book: [newSheet('A')] });
    const manifest = { app: 'PDFBrick', kind: 'project', v: 1, name: 'Lab', docs: [{ file: 'docs/1.pdf', name: 'cut.pdf' }], books: [{ id: 'W2', name: 'Costs', file: 'books/W2.json' }], story: '' };
    const brick = zipSync({ 'manifest.json': strToU8(JSON.stringify(manifest)), 'docs/1.pdf': strToU8('%PDF-1.7\n1 0 obj << /Type /Catalog'), 'books/W2.json': strToU8(JSON.stringify(bookToJson([newSheet('Costs')]))) });
    const asked: string[] = [];
    answer.fn = q => { asked.push(q); return false; };
    await openProject({ name: 'Lab.brick', bytes: brick });
    expect(asked[0]).toMatch(/cut\.pdf \(damaged\)/);
    expect(currentProject()?.name).toBe('Current');
  });
  it('leaves a page alone when its live items already match (no undo step, not unsaved); closing clears the banner', async () => {
    await closeProject(false);
    const s = newSheet('Data'); s.cells.set(key(0, 0), '7');
    await keepWorkbook({ id: 'W9', name: 'Calm', book: [s] });
    const docId = 'D9';
    (controller as unknown as { list: () => { id: string }[] }).list = () => [{ id: docId }];
    const ref = { book: 'W9', sheet: 'Data', sheetId: s.id, range: { r: 0, c: 0, r2: 0, c2: 0 } };
    drawings.load(docId, new Map([[0, { boxes: [], texts: [{ id: 'T9', text: '7', x: 0, y: 0, live: ref }], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] }]]));
    expect(drawings.canUndo(docId)).toBe(false);
    expect(drawings.isDirty(docId)).toBe(false);
    expect(await refreshLive()).toBe(0);
    expect(drawings.isDirty(docId)).toBe(false);
    expect(drawings.canUndo(docId)).toBe(false);
    // a workbook change makes the banner wait; closing the project takes it away
    const s2 = newSheet('Data'); s2.id = s.id; s2.cells.set(key(0, 0), '8');
    expect(await keepWorkbook({ id: 'W9', name: 'Calm', book: [s2] })).toBe(1);
    expect(pendingLive()).not.toBeNull();
    await closeProject(false);
    expect(pendingLive()).toBeNull();
  });
});


describe('Project guards', () => {
  it('treats only the untouched starting story as blank', async () => {
    const { isBlankStory, newStory, newScene } = await import('../src/story/model');
    expect(isBlankStory(null)).toBe(true);
    expect(isBlankStory(newStory())).toBe(true);
    expect(isBlankStory({ ...newStory(), title: 'Wedding 2026' })).toBe(false);
    expect(isBlankStory({ ...newStory(), scenes: [newScene('text', { caption: 'Wedding 2026' })] })).toBe(false);
  });
});

describe('Paper reading', () => {
  it('flags 1.234, which may use a dot for thousands', async () => {
    const { readNumber } = await import('../src/paper/table');
    expect(readNumber('1.234')).toMatchObject({ v: 1.234, dotThousands: true });
    expect(readNumber('12.50')?.dotThousands).toBeUndefined();
  });
});

describe('Live items follow inserted and deleted rows', () => {
  it('moves, shrinks and breaks ranges', async () => {
    const { shiftRange } = await import('../src/project/project');
    const g = { r: 2, c: 0, r2: 5, c2: 1 };
    expect(shiftRange(g, { sheet: 'A', row: true, at: 0, d: 1 })).toEqual({ r: 3, c: 0, r2: 6, c2: 1 });
    expect(shiftRange(g, { sheet: 'A', row: true, at: 3, d: -1 })).toEqual({ r: 2, c: 0, r2: 4, c2: 1 });
    expect(shiftRange({ r: 4, c: 1, r2: 4, c2: 1 }, { sheet: 'A', row: true, at: 4, d: -1 })).toBeNull();
    expect(shiftRange(g, { sheet: 'A', row: false, at: 0, d: 1 })).toEqual({ r: 2, c: 1, r2: 5, c2: 2 });
  });
});
