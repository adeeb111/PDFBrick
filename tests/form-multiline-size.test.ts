// A form's box of several lines set to "auto size" is drawn at most 12 pt when filled in, as other PDF programs draw
// it (pdf-lib's own auto size drew a two-line note 47 pt high, and took minutes over a long one), and the field keeps
// its auto size.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFStream, decodePDFRawStream, PDFRawStream } from 'pdf-lib';
import { fillForm } from '../src/core/pages-tools';

async function form() {
  const d = await PDFDocument.create(), p = d.addPage([612, 792]), fm = d.getForm();
  const n = fm.createTextField('notes'); n.enableMultiline(); n.addToPage(p, { x: 160, y: 440, width: 380, height: 110 });
  /* auto size, as forms made in other programs set it (pdf-lib itself writes the size it worked out) */
  n.acroField.setDefaultAppearance('0 0 0 rg /Helvetica 0 Tf');
  fm.createTextField('name').addToPage(p, { x: 160, y: 690, width: 300, height: 22 });
  return d.save({ updateFieldAppearances: false });
}
const drawn = async (bytes: Uint8Array, name: string) => {
  const d = await PDFDocument.load(bytes), f = d.getForm().getTextField(name), w = f.acroField.getWidgets()[0];
  const ap = d.context.lookup((d.context.lookup(w.dict.get(PDFName.of('AP'))) as never as { get(n: PDFName): never }).get(PDFName.of('N'))) as PDFStream;
  const text = new TextDecoder().decode(ap instanceof PDFRawStream ? decodePDFRawStream(ap).decode() : new Uint8Array());
  return { sizes: [...text.matchAll(/([\d.]+) Tf/g)].map(m => Number(m[1])), da: f.acroField.getDefaultAppearance() };
};

describe('filling a box of several lines', () => {
  it('auto size: drawn at 12 pt at most, and still auto size', async () => {
    const out = await fillForm(await form(), { notes: 'Line one\nLine two', name: 'Zoë' });
    const n = await drawn(out.bytes, 'notes');
    expect(n.sizes.length).toBeGreaterThan(0);
    expect(Math.max(...n.sizes)).toBeLessThanOrEqual(12);
    expect(n.da).toMatch(/\b0 Tf/);
  }, 60_000);
  it('auto size set on the box only: drawn at 12 pt at most, and the field gets no empty DA of its own', async () => {
    const d = await PDFDocument.load(await form()), n = d.getForm().getTextField('notes');
    n.acroField.dict.delete(PDFName.of('DA'));
    n.acroField.getWidgets()[0].setDefaultAppearance('0 0 0 rg /Helvetica 0 Tf');
    const out = await fillForm(await d.save({ updateFieldAppearances: false }), { notes: 'Line one\nLine two' });
    const r = await drawn(out.bytes, 'notes');
    expect(Math.max(...r.sizes)).toBeLessThanOrEqual(12);
    expect(r.da).toBeUndefined();
    const w = (await PDFDocument.load(out.bytes)).getForm().getTextField('notes').acroField.getWidgets()[0];
    expect(w.getDefaultAppearance()).toMatch(/\b0 Tf/);
  }, 60_000);
  it('a long note shrinks below 12 pt to fit', async () => {
    const out = await fillForm(await form(), { notes: 'word '.repeat(150) });
    const n = await drawn(out.bytes, 'notes');
    expect(Math.max(...n.sizes)).toBeLessThan(12);
  }, 60_000);
});
