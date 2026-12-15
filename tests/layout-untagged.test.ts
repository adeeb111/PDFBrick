/* The layouts made again (booklet, pages per sheet, poster, one long page, fit to paper, a picture copy) place each
   page whole, where its tags cannot follow: they say so when the file was tagged, keep its language and XMP (with no
   PDF/UA claim, the new file not being tagged), and the picture copy and pages per sheet keep them too (T19-5). */
import { describe, it, expect, vi } from 'vitest';
import { PDFDocument, PDFName, PDFString, PDFRawStream, decodePDFRawStream } from 'pdf-lib';

vi.mock('../src/app/state', () => ({ state: { prefs: {} }, controller: {}, renderer: {} }));
const { untaggedNote } = await import('../src/tools/organize/_shared');
const { booklet } = await import('../src/core/pages-more');
const { carryOver } = await import('../src/tools/optimize/grayscale');

const XMP = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/" pdfuaid:part="1"><dc:title xmlns:dc="http://purl.org/dc/elements/1.1/"><rdf:Alt><rdf:li xml:lang="x-default">Guide</rdf:li></rdf:Alt></dc:title></rdf:Description></rdf:RDF></x:xmpmeta>';
async function file(tagged: boolean) {
  const d = await PDFDocument.create(); d.addPage([300, 400]); d.addPage([300, 400]);
  d.catalog.set(PDFName.of('Lang'), PDFString.of('en-CA'));
  d.catalog.set(PDFName.of('Metadata'), d.context.register(d.context.stream(XMP, { Type: 'Metadata', Subtype: 'XML' })));
  if (tagged) d.catalog.set(PDFName.of('StructTreeRoot'), d.context.register(d.context.obj({ Type: 'StructTreeRoot', K: [] })));
  return d.save();
}
const xmpOf = (d: PDFDocument) => new TextDecoder().decode(decodePDFRawStream(d.catalog.lookup(PDFName.of('Metadata')) as PDFRawStream).decode());

describe('layouts made again from a tagged file', () => {
  it('say the new file is not tagged, only when the original was', async () => {
    expect(await untaggedNote(await file(true))).toMatch(/tagged for screen readers/);
    expect(await untaggedNote(await file(false))).toBe('');
    expect(await carryOver(await file(false), await PDFDocument.create())).toBe(false);
  });

  it('keep the language and XMP, without claiming PDF/UA', async () => {
    const out = await PDFDocument.load(await booklet(await file(true), 'a4'));
    expect((out.catalog.lookup(PDFName.of('Lang')) as PDFString).decodeText()).toBe('en-CA');
    expect(xmpOf(out)).toContain('Guide');
    expect(xmpOf(out)).not.toContain('pdfuaid:part');
  });

  it('the picture copy keeps them too', async () => {
    const out = await PDFDocument.create(); out.addPage();
    expect(await carryOver(await file(true), out)).toBe(true); /* and says the file is tagged, so it is not read again for the note */
    expect((out.catalog.lookup(PDFName.of('Lang')) as PDFString).decodeText()).toBe('en-CA');
    expect(xmpOf(out)).toContain('Guide');
  });
});
