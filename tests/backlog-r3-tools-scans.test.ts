import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFRef, StandardFonts, PDFRawStream } from 'pdf-lib';
import { swapForPicture } from '../src/tools/optimize/clean-scans';
import { collectGarbage } from '../src/core/gc';
import { readOutline, writeOutline } from '../src/core/carry';
import { decodePDFRawStream } from 'pdf-lib';

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));

describe('Clean scans', () => {
  it('links and bookmarks to a cleaned page still open it, and its old text is gone (T16-4)', async () => {
    const d = await PDFDocument.create();
    const font = await d.embedFont(StandardFonts.Helvetica);
    const p0 = d.addPage([612, 792]), p1 = d.addPage([612, 792]);
    p0.drawText('Contents', { x: 50, y: 700, font, size: 12 });
    p1.drawText('OLDSECRETWORDS', { x: 50, y: 700, font, size: 12 });
    p0.node.set(PDFName.of('Annots'), d.context.obj([d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 50, 50], Dest: [p1.ref, 'Fit'] }))]));
    writeOutline(d, [{ title: 'Two', page: 1, view: [], open: false, kids: [] }]);
    await swapForPicture(d, 1, PNG);
    collectGarbage(d);
    const out = await PDFDocument.load(await d.save());
    expect(out.getPageCount()).toBe(2);
    const link = out.getPage(0).node.lookup(PDFName.of('Annots'), PDFArray).lookup(0, PDFDict);
    expect((link.lookup(PDFName.of('Dest'), PDFArray).get(0) as PDFRef).toString()).toBe(out.getPage(1).ref.toString());
    expect(readOutline(out).map(m => m.page)).toEqual([1]);
    const texts = out.context.enumerateIndirectObjects().map(([, o]) => o instanceof PDFRawStream ? new TextDecoder('latin1').decode(decodePDFRawStream(o).decode()) : '');
    expect(texts.some(s => s.includes('OLDSECRETWORDS') || /4f4c44534543524554/i.test(s))).toBe(false);
    expect(out.getPage(1).getSize()).toEqual({ width: 612, height: 792 });
  });
});

describe('Grayscale picture copy', () => {
  it('keeps the title, author, subject and keywords (T18-8)', async () => {
    const { carryOver } = await import('../src/tools/optimize/grayscale');
    const d = await PDFDocument.create(); d.addPage();
    d.setTitle('Plan'); d.setAuthor('Ops'); d.setSubject('Q3'); d.setKeywords(['roads']);
    const out = await PDFDocument.create(); out.addPage();
    await carryOver(await d.save(), out);
    expect([out.getTitle(), out.getAuthor(), out.getSubject(), out.getKeywords()]).toEqual(['Plan', 'Ops', 'Q3', 'roads']);
  });
});
