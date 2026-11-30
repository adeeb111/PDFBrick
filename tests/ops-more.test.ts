import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { reorder, deletePages, rotate, merge } from '../src/core/ops';

async function doc3() {
  const d = await PDFDocument.create();
  for (let i = 0; i < 3; i++) d.addPage([200 + i * 10, 300]);
  d.setTitle('Report');
  const form = d.getForm();
  const tf = form.createTextField('onPage2'); tf.addToPage(d.getPage(1), { x: 10, y: 10, width: 50, height: 20 });
  const keep = form.createTextField('onPage1'); keep.addToPage(d.getPage(0), { x: 10, y: 10, width: 50, height: 20 });
  return d.save();
}

describe('page operations keep the document', () => {
  it('reorder keeps the form and properties', async () => {
    const out = await PDFDocument.load(await reorder([2, 0, 1]).run(await doc3()));
    expect(out.getPage(0).getWidth()).toBe(220);
    expect(out.getTitle()).toBe('Report');
    expect(out.getForm().getFields().map(f => f.getName()).sort()).toEqual(['onPage1', 'onPage2']);
  });
  it('deleting a page takes its form fields with it', async () => {
    const out = await PDFDocument.load(await deletePages([1]).run(await doc3()));
    expect(out.getForm().getFields().map(f => f.getName())).toEqual(['onPage1']);
  });
  it('a page listed twice turns once; merging nothing is refused', async () => {
    const out = await PDFDocument.load(await rotate([0, 0], 90).run(await doc3()));
    expect(out.getPage(0).getRotation().angle).toBe(90);
    await expect(merge([]).run(await doc3())).rejects.toThrow();
  });
});
