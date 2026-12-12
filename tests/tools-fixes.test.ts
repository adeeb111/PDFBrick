// Fixes from the 0.7.0 tools audit: PDF/A font and password checks, crop and picture watermarks on turned pages,
// picture formats and their dots per inch.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, degrees } from 'pdf-lib';
import { pdfaProblems, makePdfa } from '../src/tools/convert/pdfa';
import { sidesInPdf } from '../src/tools/edit/crop';
import { isPng, applyWatermark } from '../src/tools/edit/watermark';
import { dpiOf } from '../src/tools/convert/images-to-pdf';
import { scanPage } from '../src/core/content';

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));

describe('PDF/A', () => {
  it('names a CJK font that is not embedded (its CIDFont is an indirect object)', async () => {
    const d = await PDFDocument.create(), ctx = d.context, page = d.addPage();
    const fd = ctx.register(ctx.obj({ Type: 'FontDescriptor', FontName: PDFName.of('MSMincho') }));
    const cid = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: PDFName.of('MSMincho'), FontDescriptor: fd }));
    /* (in the page's resources: only fonts some content can draw with are checked, R5B-07) */
    page.node.setFontDictionary(PDFName.of('F1'), ctx.register(ctx.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: PDFName.of('MSMincho'), DescendantFonts: [cid] })));
    expect(pdfaProblems(d).join(' ')).toMatch(/Fonts not embedded: MSMincho/);
  });
  it('an encrypted file gets the plain message', async () => {
    const d = await PDFDocument.create(); d.addPage();
    d.context.trailerInfo.Encrypt = d.context.register(d.context.obj({ Filter: 'Standard', V: 2, R: 3 }));
    await expect(makePdfa(await d.save(), 'x')).rejects.toThrow(/Remove the password first/);
  });
});

describe('turned pages', () => {
  it('crop margins are given for the page as shown', () => {
    const s = { top: 1, right: 2, bottom: 3, left: 4 };
    expect(sidesInPdf(0, s)).toEqual(s);
    expect(sidesInPdf(90, s)).toEqual({ left: 1, top: 2, right: 3, bottom: 4 });
    expect(sidesInPdf(180, s)).toEqual({ bottom: 1, left: 2, top: 3, right: 4 });
    expect(sidesInPdf(270, s)).toEqual({ right: 1, bottom: 2, left: 3, top: 4 });
  });
  it('a picture watermark at the top of a turned page is at the top as shown', async () => {
    const d = await PDFDocument.create(); d.addPage([400, 200]).setRotation(degrees(90));
    const out = await PDFDocument.load(await applyWatermark(await d.save(), { layout: 'top', opacity: 50, size: 60 }, null, PNG, 'logo.png'));
    const box = scanPage(out, out.getPage(0)).images[0];
    /* shown 200 wide and 400 tall: half the width, centred, 30 points from the top */
    expect(box.x).toBeCloseTo(50, 1);
    expect(box.y).toBeCloseTo(30, 1);
    expect(box.w).toBeCloseTo(100, 1);
  });
});

describe('pictures', () => {
  it('the format comes from the bytes, not the name', () => {
    expect(isPng(new Uint8Array([0xff, 0xd8, 0xff]), 'photo.png')).toBe(false);
    expect(isPng(PNG, 'logo.jpg')).toBe(true);
  });
  it('reads dots per inch from EXIF', () => {
    /* JPEG start, then an APP1 EXIF block (little-endian TIFF) with XResolution 300/1 and ResolutionUnit inch */
    const tiff = [0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 2, 0,
      0x1a, 0x01, 5, 0, 1, 0, 0, 0, 38, 0, 0, 0,
      0x28, 0x01, 3, 0, 1, 0, 0, 0, 2, 0, 0, 0,
      0, 0, 0, 0, 44, 1, 0, 0, 1, 0, 0, 0];
    const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff], len = body.length + 2;
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 255, ...body, 0xff, 0xda, 0, 2]);
    expect(dpiOf(jpg)).toBe(300);
  });
});
