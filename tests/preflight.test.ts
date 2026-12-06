/* Preflight (src/inspect/preflight.ts): pictures' resolution as placed, colours, thin lines, fonts and the archive
   checks, on a page made for it. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { preflight } from '../src/inspect/preflight';

async function sample() {
  const doc = await PDFDocument.create(), p = doc.addPage([595, 842]), font = await doc.embedFont(StandardFonts.Helvetica);
  const img = await doc.embedJpg(new Uint8Array(readFileSync('tests/fixtures/photo.jpg')));
  /* 64 px over 400 pt: about 12 dpi; the same picture small, 64 px over 10 pt (too small to judge) */
  p.drawImage(img, { x: 50, y: 400, width: 400, height: 300 });
  p.drawText('Hello', { x: 50, y: 800, size: 12, font, color: rgb(1, 0, 0) });
  p.drawLine({ start: { x: 50, y: 100 }, end: { x: 500, y: 100 }, thickness: 0.1 });
  return doc.save();
}
const level = (r: Awaited<ReturnType<typeof preflight>>, id: string) => r.checks.find(c => c.id === id)?.level;

describe('preflight', () => {
  it('print: low-resolution picture, RGB, hairline; a standard font is fine', async () => {
    const r = await preflight(await sample(), 'print');
    expect(level(r, 'lowres')).toBe('fail');
    expect(r.checks.find(c => c.id === 'lowres')!.pages).toEqual([1]);
    expect(level(r, 'rgb')).toBe('warn');
    expect(level(r, 'thin')).toBe('warn');
    expect(level(r, 'fonts')).toBe('ok');
  });
  it('archive: the standard font must be in the file, colour profile and PDF/A mark missing', async () => {
    const r = await preflight(await sample(), 'archive');
    expect(level(r, 'fonts')).toBe('fail');
    expect(level(r, 'intent')).toBe('fail');
    expect(level(r, 'pdfaid')).toBe('warn');
    expect(r.checks[0].level).toBe('fail');
  });
  it('a corpus file from Chrome prints without font problems', async () => {
    const r = await preflight(new Uint8Array(readFileSync('tests/corpus/chrome/guj.pdf')), 'print');
    expect(level(r, 'fonts')).toBe('ok');
  });
});

describe('preflight on real-world files (tester round)', () => {
  const run = (f: string, p: 'print' | 'archive') => preflight(new Uint8Array(readFileSync(f)), p);
  it('no hairline or font alarm on LibreOffice and PDFBrick OCR files', async () => {
    expect(level(await run('tests/corpus/libreoffice/kat.pdf', 'print'), 'thin')).toBe('ok');
    expect(level(await run('tests/corpus/ocr/pan-ocr.pdf', 'archive'), 'fonts')).toBe('ok');
  });
  it('real hairlines (0 w, scaled thin) are found', async () => {
    const r = await run('tests/fixtures/inspect/print_mix.pdf', 'print');
    expect(r.checks.find(c => c.id === 'thin')!.pages).toEqual(expect.arrayContaining([2, 4]));
  });
  it('an encrypted file is said not checked, not fine', async () => {
    const r = await run('tests/fixtures/inspect/enc.pdf', 'print');
    expect(level(r, 'unread')).toBe('warn');
    expect(level(r, 'thin')).toBeUndefined();
  });
  it('compressed XMP and JavaScript in object streams are read', async () => {
    expect(level(await run('tests/fixtures/inspect/xmpz.pdf', 'archive'), 'pdfaid')).toBe('ok');
    expect(level(await run('tests/fixtures/inspect/js_objstm.pdf', 'print'), 'scripts')).toBe('fail');
  });
});
