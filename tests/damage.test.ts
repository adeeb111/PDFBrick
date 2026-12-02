// R1 PB-R1-002 and PB-R1-006: a damaged PDF is never shown as if it were whole, and the reader's own error words never
// reach the person. Fixtures: a 10-page synthetic PDF, the same with 40 bytes changed (pdf-lib read 4 pages and said
// nothing; poppler reads 10), and the same cut in half (no reader opens it).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { readsCleanly, bestReading } from '../src/core/damage';
import { friendly } from '../src/formats/open';

const fx = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/damaged/${n}`));

describe('damaged PDFs', () => {
  it('a clean file reads cleanly; a damaged one does not', async () => {
    expect(await readsCleanly(fx('01-multipage-bookmarks-links.pdf'))).toBe(true);
    expect(await readsCleanly(fx('13-bitflipped.pdf'))).toBe(false);
    expect(await readsCleanly(fx('10-truncated.pdf'))).toBe(false);
  });

  it('says how many pages the file claims, so missing pages are told', async () => {
    const best = await bestReading(fx('13-bitflipped.pdf'), async () => null);
    expect(best?.declared).toBe(10);
    expect(best!.pages).toBeLessThan(10);
    expect(best!.repaired).toBe(false);
  });

  it('takes the repaired copy when it keeps more pages', async () => {
    const whole = await PDFDocument.create();
    for (let i = 0; i < 10; i++) whole.addPage();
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
