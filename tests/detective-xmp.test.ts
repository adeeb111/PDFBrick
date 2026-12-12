/* PDF Detective reads the XMP metadata unpacked: most makers compress it, and the producer and edit history in it
   were then never seen. */
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName } from 'pdf-lib';
import { investigate } from '../src/inspect/detective';

const none = { toPromise: async () => [] };
const renderer = { withDoc: async (_b: unknown, fn: (e: unknown, d: unknown) => unknown) => fn({ getDocumentJavaScriptActions: () => none, getAttachments: () => none }, {}) } as never;

describe('Detective: packed XMP metadata', () => {
  it('finds the second producer and the edit history in compressed XMP', async () => {
    const doc = await PDFDocument.create(); doc.addPage(); doc.setProducer('Word');
    const xmp = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><pdf:Producer>Other Tool 2.0</pdf:Producer><stEvt:softwareAgent>Photoshop</stEvt:softwareAgent></x:xmpmeta>';
    doc.catalog.set(PDFName.of('Metadata'), doc.context.register(doc.context.flateStream(xmp, { Type: 'Metadata', Subtype: 'XML' })));
    const ov = (await investigate(await doc.save(), renderer)).find(s => s.id === 'overview')!.findings.map(f => f.title);
    expect(ov).toContain('Two different producers recorded');
    expect(ov.some(x => x.startsWith('Edit history in metadata'))).toBe(true);
  });
});
