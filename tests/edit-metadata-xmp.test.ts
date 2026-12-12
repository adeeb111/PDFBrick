// Edit metadata: the XMP metadata keeps its own copy of the title, author and the rest. A name cleared from the
// properties must not stay there.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { withProperties, xmpWith } from '../src/tools/edit/metadata';

const XMP = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" pdf:Producer="Writer by Alice Example">
<pdfaid:part>2</pdfaid:part><dc:title><rdf:Alt><rdf:li xml:lang="x-default">Pay review</rdf:li></rdf:Alt></dc:title>
<dc:creator><rdf:Seq><rdf:li>Alice Example</rdf:li></rdf:Seq></dc:creator><pdf:Keywords>salary, Alice Example</pdf:Keywords>
<dc:subject><rdf:Bag><rdf:li>salary</rdf:li><rdf:li>Alice Example</rdf:li></rdf:Bag></dc:subject></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;

async function sample() {
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.addPage();
  doc.setTitle('Pay review'); doc.setAuthor('Alice Example'); doc.setKeywords(['salary', 'Alice Example']); doc.setProducer('Writer by Alice Example');
  doc.catalog.set(PDFName.of('Metadata'), doc.context.register(doc.context.flateStream(new TextEncoder().encode(XMP), { Type: 'Metadata', Subtype: 'XML' })));
  return doc.save();
}
const was = { title: 'Pay review', author: 'Alice Example', subject: '', keywords: 'salary, Alice Example', creator: '', producer: 'Writer by Alice Example' };

describe('Edit metadata and the XMP metadata', () => {
  it('a cleared author and changed keywords and producer leave no trace of the old values in the file', async () => {
    const out = await withProperties(await sample(), { ...was, author: '', keywords: 'salary', producer: 'PDFBrick' }, was);
    const doc = await PDFDocument.load(out);
    expect(doc.getAuthor() ?? '').toBe('');
    const xmp = new TextDecoder().decode(decodePDFRawStream(doc.context.lookup(doc.catalog.get(PDFName.of('Metadata'))!) as PDFRawStream).decode());
    expect(xmp).not.toMatch(/Alice/);
    expect(xmp).toMatch(/<pdf:Keywords>salary<\/pdf:Keywords>/);
    expect(xmp).toMatch(/pdf:Producer="PDFBrick"/);
    /* what was not changed stays, PDF/A's identification too */
    expect(xmp).toMatch(/Pay review/); expect(xmp).toMatch(/<pdfaid:part>2<\/pdfaid:part>/);
    /* nowhere in the file: no unused copy of the old metadata is written */
    for (const [, o] of doc.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream) expect(new TextDecoder('latin1').decode(decodePDFRawStream(o).decode())).not.toMatch(/Alice/);
  });
  it('a new title is written in the XMP title; a property the XMP does not have is not added', () => {
    const x = xmpWith('<rdf:Description><dc:title><rdf:Alt><rdf:li xml:lang="x-default">Old</rdf:li></rdf:Alt></dc:title></rdf:Description>', { title: 'New & <better>', subject: 'About' });
    expect(x).toBe('<rdf:Description><dc:title><rdf:Alt><rdf:li xml:lang="x-default">New &amp; &lt;better&gt;</rdf:li></rdf:Alt></dc:title></rdf:Description>');
  });
});
