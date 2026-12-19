import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { DocumentController, MemoryWriter, OperationError, type Operation } from '../src/core/controller';
import { rotate, deletePages, reorder, merge, splitEvery, reverse } from '../src/core/ops';

async function makePdf(n: number): Promise<Uint8Array> {
  const d = await PDFDocument.create();
  for (let i = 0; i < n; i++) d.addPage([200 + i, 300]);
  return d.save();
}
const widths = async (b: Uint8Array) => (await PDFDocument.load(b)).getPages().map(p => Math.round(p.getWidth()));

describe('DocumentController', () => {
  it('opens a PDF and rejects non-PDF input', async () => {
    const c = new DocumentController();
    const id = await c.open('a.pdf', await makePdf(3));
    expect(c.current(id).pageCount).toBe(3);
    await expect(c.open('bad.pdf', new TextEncoder().encode('not a pdf at all'))).rejects.toBeInstanceOf(OperationError);
  });

  it('commits operations as revisions with undo and redo', async () => {
    const c = new DocumentController();
    const id = await c.open('a.pdf', await makePdf(3));
    await c.apply(id, rotate([0], 90));
    await c.apply(id, deletePages([2]));
    expect(c.current(id).pageCount).toBe(2);
    c.undo(id);
    expect(c.current(id).pageCount).toBe(3);
    c.redo(id);
    expect(c.current(id).pageCount).toBe(2);
    c.undo(id); c.undo(id);
    expect(c.canUndo(id)).toBe(false);
    // a new change drops the redo branch
    await c.apply(id, reverse(3));
    expect(c.canRedo(id)).toBe(false);
    expect(await widths(c.current(id).bytes)).toEqual([202, 201, 200]);
  });

  it('leaves state untouched when an operation fails or returns garbage', async () => {
    const c = new DocumentController();
    const id = await c.open('a.pdf', await makePdf(2));
    const before = c.current(id).id;
    const garbage: Operation = { kind: 'x', label: 'Broken tool', run: async () => new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]) };
    await expect(c.apply(id, garbage)).rejects.toBeInstanceOf(OperationError);
    await expect(c.apply(id, deletePages([0, 1]))).rejects.toThrow(/at least one page/);
    expect(c.current(id).id).toBe(before);
  });

  it('never lets an operation mutate the committed bytes', async () => {
    const c = new DocumentController();
    const id = await c.open('a.pdf', await makePdf(1));
    const snapshot = c.current(id).bytes.slice();
    const vandal: Operation = { kind: 'v', label: 'Vandal', run: async b => { b.fill(0); return snapshot.slice(); } };
    await c.apply(id, vandal);
    c.undo(id);
    expect(c.current(id).bytes).toEqual(snapshot);
  });

  it('stops operations that run past the time limit', async () => {
    const c = new DocumentController({ maxRevisions: 30, maxRevisionBytes: 1e9, operationTimeoutMs: 50 });
    const id = await c.open('a.pdf', await makePdf(1));
    const slow: Operation = { kind: 's', label: 'Slow tool', run: () => new Promise(() => {}) };
    await expect(c.apply(id, slow)).rejects.toThrow(/abandoned; the file is unchanged/);
    // the document is free again at once: a hung change does not lock it
    expect(c.isBusy(id)).toBe(false);
    await expect(c.apply(id, rotate([0], 90))).resolves.toBeTruthy();
  });

  it('trims history even after undoing to the start (the redo branch)', async () => {
    const c = new DocumentController({ maxRevisions: 3, maxRevisionBytes: 1e9, operationTimeoutMs: 5000 });
    const id = await c.open('a.pdf', await makePdf(2));
    for (let i = 0; i < 3; i++) await c.apply(id, rotate([0], 90));
    while (c.undo(id)) { /* back to the start */ }
    (c as unknown as { limits: { maxRevisions: number } }).limits.maxRevisions = 2;
    await c.apply(id, rotate([0], 90));
    expect(c.get(id).revisions.length).toBeLessThanOrEqual(2);
    expect(c.get(id).revisions[0].label).toBe('Opened');
  });

  it('trims old revisions but keeps the original and the current one', async () => {
    const c = new DocumentController({ maxRevisions: 3, maxRevisionBytes: 1e9, operationTimeoutMs: 5000 });
    const id = await c.open('a.pdf', await makePdf(2));
    for (let i = 0; i < 5; i++) await c.apply(id, rotate([0], 90));
    const d = c.get(id);
    expect(d.revisions.length).toBe(3);
    expect(d.revisions[0].label).toBe('Opened');
    expect(d.cursor).toBe(2);
  });

  it('saves atomically and keeps the dirty flag right when the disk fails', async () => {
    const c = new DocumentController();
    const id = await c.open('a.pdf', await makePdf(2));
    await c.apply(id, rotate([1], 180));
    expect(c.isDirty(id)).toBe(true);
    const w = new MemoryWriter();
    w.failNext = true;
    await expect(c.save(id, w)).rejects.toThrow(/Disk is full/);
    expect(c.isDirty(id)).toBe(true);
    expect(w.files.size).toBe(0);
    await c.save(id, w);
    expect(c.isDirty(id)).toBe(false);
    expect(w.files.get('a.pdf')).toBeDefined();
  });

  it('restores any kept version (Time Machine)', async () => {
    const c = new DocumentController();
    const id = await c.open('a.pdf', await makePdf(3));
    const r1 = await c.apply(id, deletePages([0]));
    await c.apply(id, deletePages([0]));
    c.restore(id, r1.id);
    expect(c.current(id).pageCount).toBe(2);
  });
});

describe('a closed document', () => {
  it('holds none of its versions for a view that kept its record; work on a version already taken goes on', async () => {
    const c = new DocumentController(), id = await c.open('a.pdf', await makePdf(2));
    await c.apply(id, rotate([0], 90));
    const kept = c.get(id), taken = c.current(id), size = taken.bytes.length;
    c.close(id);
    expect(kept.revisions.length).toBe(2);
    for (const r of kept.revisions) { expect(r.pageCount).toBe(2); expect(() => r.bytes).toThrow(OperationError); }
    expect(taken.bytes.length).toBe(size);
  });
  it('closed while it is being saved: the whole file is written', async () => {
    const c = new DocumentController(), id = await c.open('a.pdf', await makePdf(2)), want = c.current(id).bytes, out: Uint8Array[] = [];
    let go!: () => void; const gate = new Promise<void>(r => { go = r; });
    const saving = c.save(id, { writeAtomic: async (_n, b, check) => { await gate; await check(b); out.push(b); } });
    c.close(id); go(); await saving;
    expect(out).toEqual([want]);
  });
});

describe('page operations', () => {
  it('merges, reorders and splits', async () => {
    const c = new DocumentController();
    const id = await c.open('a.pdf', await makePdf(2));
    await c.apply(id, merge([{ name: 'b.pdf', bytes: await makePdf(3) }]));
    expect(c.current(id).pageCount).toBe(5);
    await c.apply(id, reorder([4, 3, 2, 1, 0]));
    expect((await widths(c.current(id).bytes))[0]).toBe(202);
    const parts = await splitEvery(c.current(id).bytes, 2);
    expect(parts.length).toBe(3);
    await expect(c.apply(id, reorder([0, 0, 1, 2, 3]))).rejects.toThrow(/every page once/);
    await expect(c.apply(id, merge([{ name: 'junk.pdf', bytes: new Uint8Array(20) }]))).rejects.toThrow(/junk.pdf/);
  });

  it('rejects page numbers that do not exist', async () => {
    const c = new DocumentController();
    const id = await c.open('a.pdf', await makePdf(2));
    await expect(c.apply(id, rotate([5], 90))).rejects.toThrow(/Page 6 does not exist/);
  });
});
