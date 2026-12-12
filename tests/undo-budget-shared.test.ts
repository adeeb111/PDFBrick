// R5C-07: the all-documents undo budget was enforced only on the document being changed, so the tab in front lost its
// undo steps while idle tabs kept theirs. Over the shared budget, the oldest steps of any open document go first.
import { it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { DocumentController } from '../src/core/controller';
import { rotate } from '../src/core/ops';

async function pdf(kb: number) {
  const d = await PDFDocument.create();
  d.addPage([300, 300]);
  let s = 7;
  await d.attach(new Uint8Array(kb * 1024).map(() => (s = (s * 1103515245 + 12345) & 0x7fffffff) >> 16 & 255), 'pad.bin', { mimeType: 'application/octet-stream' });
  return d.save({ useObjectStreams: false });
}

it('work in the tab in front keeps its undo steps; idle tabs give up their oldest', async () => {
  const one = (await pdf(45)).byteLength;
  /* the all-documents budget fits about 14 versions; each document alone could keep 30 */
  const c = new DocumentController({ maxRevisions: 30, maxRevisionBytes: 1e9, maxTotalBytes: one * 14, operationTimeoutMs: 60_000 });
  const a = await c.open('a.pdf', await pdf(45)), b = await c.open('b.pdf', await pdf(45)), f = await c.open('front.pdf', await pdf(45));
  for (let i = 0; i < 5; i++) { await c.apply(a, rotate([0], 90)); await c.apply(b, rotate([0], 90)); }
  const firstStepA = c.get(a).revisions[1].id, originalA = c.get(a).revisions[0].id;
  for (let i = 0; i < 3; i++) await c.apply(f, rotate([0], 90));
  /* three changes in front: all three undo steps are still there */
  expect(c.get(f).revisions.length).toBe(4);
  expect(c.canUndo(f)).toBe(true);
  /* the idle tabs gave up their oldest step, and keep their original and their current version */
  expect(c.get(a).revisions.length + c.get(b).revisions.length).toBe(10);
  expect(c.get(a).revisions.some(r => r.id === firstStepA)).toBe(false);
  expect(c.get(a).revisions[0].id).toBe(originalA);
  expect(c.get(a).cursor).toBe(c.get(a).revisions.length - 1);
  expect(c.memoryUsed()).toBeLessThanOrEqual(one * 14 * 1.01);
}, 60_000);
