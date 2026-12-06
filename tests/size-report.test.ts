/* Inspect ▸ Size (src/inspect/size.ts): a file's bytes by kind add up to its size, attached files and earlier saves
   are found, and the biggest pictures come first. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { PDFDocument, PDFName } from 'pdf-lib';
import { sizeOfFile } from '../src/inspect/size';

const sum = (p: Record<string, number>) => Object.values(p).reduce((a, b) => a + b, 0);

describe('file size report', () => {
  it('pictures, attachments and the parts add up', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage();
    const png = new Uint8Array(readFileSync('tests/fixtures/photo.jpg'));
    const img = await doc.embedJpg(png); page.drawImage(img, { x: 10, y: 10, width: 100, height: 80 });
    await doc.attach(crypto.getRandomValues(new Uint8Array(5000)), 'data.bin', { mimeType: 'application/octet-stream' });
    const bytes = await doc.save(), r = await sizeOfFile(bytes);
    expect(sum(r.parts)).toBe(bytes.length);
    expect(r.pictures.length).toBe(1);
    expect(r.parts.pictures).toBeGreaterThanOrEqual(png.length);
    expect(r.attachments.map(a => a.name)).toEqual(['data.bin']);
    expect(r.parts.attachments).toBeGreaterThan(1000);
  });
  it('an earlier save still in the file is counted', async () => {
    const r = await sizeOfFile(new Uint8Array(readFileSync('tests/fixtures/inspect/incr.pdf')));
    expect(r.parts.earlier).toBeGreaterThan(0);
    expect(sum(r.parts)).toBe(r.total);
  });
});

describe('what the Size buttons promise', () => {
  it('a form’s XFA parts are not attached files (W06)', async () => {
    const doc = await PDFDocument.create(); doc.addPage();
    const xfa = doc.context.register(doc.context.stream('<xdp/>'.repeat(500), { Type: 'EmbeddedFile' }));
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [], XFA: [xfa] }));
    const r = await sizeOfFile(await doc.save());
    expect(r.parts.attachments).toBe(0);
    expect(r.attachments).toEqual([]);
  });
  it('a picture Compress leaves alone promises nothing (W05)', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage();
    const pic = (Filter: string, n: number) => doc.context.register(doc.context.stream(new Uint8Array(n).fill(65), { Type: 'XObject', Subtype: 'Image', Width: 2000, Height: 3000, BitsPerComponent: 8, ColorSpace: 'DeviceRGB', Filter }));
    page.node.setXObject(PDFName.of('A'), pic('JPXDecode', 900_000));
    page.node.setXObject(PDFName.of('B'), pic('DCTDecode', 3_000_000));
    page.node.setXObject(PDFName.of('C'), pic('DCTDecode', 400_000));
    const r = await sizeOfFile(await doc.save()), saves = (b: number) => r.pictures.find(p => Math.abs(p.bytes - b) < 1000)!.saves;
    expect(saves(900_000)).toBe(0);
    expect(saves(400_000)).toBe(0);
    expect(saves(3_000_000)).toBeGreaterThan(1_500_000);
    expect(saves(3_000_000)).toBeLessThan(3_000_000);
  });
});
