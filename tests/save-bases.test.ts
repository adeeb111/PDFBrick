// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { basesOf, rememberBases } from '../src/office/origin';
import { htmlToDocx } from '../src/office/docx-io';

// Saving into a Word file needs its paragraph styles as read (docxToHtml's bases). They are kept from when the file
// was opened, so the first save does not read the whole file again for them.
describe('A Word original\'s paragraph styles', () => {
  it('are those kept when it was opened, without reading the file again', async () => {
    /* (not a Word file: read again, it would give nothing) */
    const bytes = new Uint8Array([1, 2, 3]), kept = { 'heading1|': 'font-size:16pt' };
    rememberBases(bytes, kept);
    expect(await basesOf(bytes)).toBe(kept);
  });
  it('are read from the file when none were kept', async () => {
    expect(await basesOf(new Uint8Array([1, 2, 3]))).toBeUndefined();
    const docx = htmlToDocx('<h1>Title</h1><p>Body</p>', { w: 612, h: 792, margin: 72 }, 'x');
    expect(await basesOf(docx)).toEqual((await import('../src/office/docx-io')).docxToHtml(docx).bases);
  });
});
