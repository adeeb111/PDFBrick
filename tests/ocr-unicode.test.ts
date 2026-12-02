import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFRawStream, decodePDFRawStream, PDFArray } from 'pdf-lib';
import { Stamper } from '../src/tools/_text';
import { OCR_LANGS, langOf, langName } from '../src/tools/optimize/ocr-langs';

describe('OCR languages', () => {
  it('lists 21 language models with their files', async () => {
    const fs = await import('node:fs');
    expect(OCR_LANGS).toHaveLength(21);
    for (const [code] of OCR_LANGS) expect(fs.existsSync(`public/ocr/${code}.traineddata.gz`)).toBe(true);
    expect(langOf({ lang: 'jpn', lang2: 'eng' })).toBe('jpn+eng');
    expect(langOf({ lang: 'eng', lang2: 'eng' })).toBe('eng');
    expect(langName('chi_sim+eng')).toBe('Chinese (Simplified) and English');
  });
  it('writes invisible words in scripts with no font through the Unicode font', async () => {
    const doc = await PDFDocument.create(); const page = doc.addPage([300, 300]);
    const st = new Stamper(doc);
    await st.invisible(page, [{ s: '日本語', x: 10, y: 10, w: 60, h: 20 }]);
    await st.finish();
    const out = new TextDecoder('latin1').decode(await doc.save({ useObjectStreams: false }));
    expect(out).toContain('/PDFBrickUnicode');
    const d2 = await PDFDocument.load(await doc.save());
    const c = d2.getPage(0).node.Contents()!;
    const parts = c instanceof PDFArray ? c.asArray().map(r => d2.context.lookup(r)) : [c];
    const text = parts.map(s => (s instanceof PDFRawStream ? new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()) : '')).join('\n');
    expect(text).toMatch(/<65e5672c8a9e>\s*Tj/i);
  });
  it('writes Arabic and Indic words by their letters, right-to-left ones in the order they are seen (PT-270)', async () => {
    const doc = await PDFDocument.create(); const page = doc.addPage([300, 300]);
    const st = new Stamper(doc);
    await st.invisible(page, [{ s: 'ذهب', x: 10, y: 10, w: 60, h: 20 }, { s: 'विशाल', x: 10, y: 40, w: 60, h: 20 }]);
    await st.finish();
    const d2 = await PDFDocument.load(await doc.save());
    const c = d2.getPage(0).node.Contents()!;
    const parts = c instanceof PDFArray ? c.asArray().map(r => d2.context.lookup(r)) : [c];
    const text = parts.map(s => (s instanceof PDFRawStream ? new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()) : '')).join('\n');
    expect(text).toMatch(/<062806470630>\s*Tj/i);
    expect(text).toMatch(/<0935093f0936093e0932>\s*Tj/i);
  });
});
