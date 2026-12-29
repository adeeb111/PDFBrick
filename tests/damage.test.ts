// R1 PB-R1-002 and PB-R1-006: a damaged PDF is never shown as if it were whole, and the reader's own error words never
// reach the person. Fixtures: a 10-page synthetic PDF, the same with 40 bytes changed (pdf-lib read 4 pages and said
// nothing; poppler reads 10), and the same cut in half (no reader opens it).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { checkPdf, bestReading } from '../src/core/damage';
import { friendly } from '../src/formats/open';

const fx = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/damaged/${n}`));

describe('damaged PDFs', () => {
  it('damaged means pages lost; whole, sloppy and encrypted files are not damaged', async () => {
    expect(await checkPdf(fx('01-multipage-bookmarks-links.pdf'))).toBe('ok');
    expect(await checkPdf(fx('13-bitflipped.pdf'))).toBe('damaged');
    expect(await checkPdf(fx('10-truncated.pdf'))).toBe('damaged');
    /* an unreadable object nothing uses: readable, Save still writes back to it */
    expect(await checkPdf(fx('stray-object.pdf'))).toBe('ok');
    /* encrypted (open password, and owner-only): the password step decides, never "damaged" */
    expect(await checkPdf(fx('08-password-open-qa1234.pdf'))).toBe('ok');
    expect(await checkPdf(fx('09-owner-locked-noprint.pdf'))).toBe('ok');
    expect(await checkPdf(fx('encrypted-objstm.pdf'))).toBe('ok');
    expect(await checkPdf(fx('owner-only-objstm.pdf'))).toBe('ok');
  });

  it('says how many pages the file claims, so missing pages are told', async () => {
    const best = await bestReading(fx('13-bitflipped.pdf'), async () => null);
    expect(best?.declared).toBe(10);
    expect(best!.pages).toBeLessThan(10);
    expect(best!.repaired).toBe(true);
  });

  it('takes the repaired copy when it keeps more pages', async () => {
    const whole = await PDFDocument.create();
    for (let i = 0; i < 10; i++) whole.addPage().drawRectangle({ width: 9, height: 9 });
    const mended = await whole.save();
    const best = await bestReading(fx('13-bitflipped.pdf'), async () => mended);
    expect(best).toMatchObject({ pages: 10, declared: 10, repaired: true });
  });

  it('nothing readable: no reading, so the open is refused with a plain sentence', async () => {
    expect(await bestReading(fx('10-truncated.pdf'), async () => null)).toBeNull();
    expect(friendly(new TypeError('Expected instance of t, but got instance of undefined'))).not.toMatch(/instance/);
  });
});

describe('opening a file cut short (PB-R1-006)', () => {
  it('the controller says it is damaged, never the reader library words', async () => {
    const { DocumentController } = await import('../src/core/controller');
    await expect(new DocumentController().open('cut.pdf', fx('10-truncated.pdf'))).rejects.toThrow('the PDF is damaged or cut short.');
  });
});

describe('a stated page count that is wrong (round 1, CODE-2)', () => {
  it('both readers find the same pages: not called damaged, opened under its own name', async () => {
    const { PDFName, PDFNumber, PDFDict } = await import('pdf-lib');
    const d = await PDFDocument.create(); d.addPage(); d.addPage();
    d.catalog.lookup(PDFName.of('Pages'), PDFDict).set(PDFName.of('Count'), PDFNumber.of(3));
    const bytes = await d.save({ useObjectStreams: false });
    const same = await PDFDocument.create(); same.addPage(); same.addPage();
    const best = await bestReading(bytes, async () => same.save());
    expect(best).toMatchObject({ pages: 2, declared: 3, repaired: false, countOnly: true });
  });
  it('when the repair cannot run, the safe path stays (a repaired copy, never the original)', async () => {
    const best = await bestReading(fx('13-bitflipped.pdf'), async () => null);
    expect(best!.countOnly).toBe(false);
  });
});

describe('a recounted or repaired copy is never saved over its original (round 2, CODE-1)', () => {
  it('the save target is recorded only for a file opened as itself', async () => {
    const src = (await import('node:fs')).readFileSync('src/app/actions.ts', 'utf8');
    expect(src).toContain('if (!unlocked && !repairedCopy && from && (f === given || guarded)');
    expect(src.split('\n').find(l => l.includes('if (best.countOnly)'))).toContain('repairedCopy = true;');
  });
});
