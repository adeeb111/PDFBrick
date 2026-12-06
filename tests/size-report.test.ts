/* Inspect ▸ Size (src/inspect/size.ts): a file's bytes by kind add up to its size, attached files and earlier saves
   are found, and the biggest pictures come first. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { PDFDocument } from 'pdf-lib';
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
