/* Preflight follows what a page's form fields and comments show too (their look prints with the page): a font only a
   filled-in field uses must be in the file for PDF/A, and a button's picture is judged at the size it is shown. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { PDFDocument, PDFName, PDFNumber } from 'pdf-lib';
import { preflight } from '../src/inspect/preflight';

const level = (r: Awaited<ReturnType<typeof preflight>>, id: string) => r.checks.find(c => c.id === id);

describe('preflight: form fields and comments', () => {
  it('a font used only by a filled-in field is a missing font for archiving', async () => {
    const doc = await PDFDocument.create(), p = doc.addPage();
    const f = doc.getForm().createTextField('name'); f.setText('Hello there'); f.addToPage(p, { x: 50, y: 600, width: 200, height: 20 });
    const r = await preflight(await doc.save(), 'archive');
    expect(level(r, 'fonts')?.level).toBe('fail');
    expect(r.fonts).toEqual(['Helvetica']);
  });

  it('a hidden field is not drawn, so its font does not count', async () => {
    const doc = await PDFDocument.create(), p = doc.addPage();
    const f = doc.getForm().createTextField('name'); f.setText('Hello'); f.addToPage(p, { x: 50, y: 600, width: 200, height: 20 });
    f.acroField.getWidgets()[0].dict.set(PDFName.of('F'), PDFNumber.of(2));
    const r = await preflight(await doc.save(), 'archive');
    expect(level(r, 'fonts')?.level).toBe('ok');
  });

  it('a button’s picture is judged at the size the button shows it', async () => {
    const doc = await PDFDocument.create(), p = doc.addPage();
    const img = await doc.embedJpg(new Uint8Array(readFileSync('tests/fixtures/photo.jpg')));
    /* 64 px over 400 pt: about 12 dpi */
    const b = doc.getForm().createButton('logo'); b.addToPage('', p, { x: 50, y: 300, width: 400, height: 300 }); b.setImage(img);
    const r = await preflight(await doc.save(), 'print');
    expect(level(r, 'lowres')?.level).toBe('fail');
    expect(level(r, 'lowres')?.pages).toEqual([1]);
    expect(level(r, 'lowres')?.worst).toBeLessThan(20);
  });
});
