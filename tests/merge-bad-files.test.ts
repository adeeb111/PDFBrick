// R1 round 1 (WEBTOOLS-1/2): a cut-short or password-protected file chosen for Merge is said to be so in plain words,
// never as the PDF library's internal error, and nothing is merged.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { merge } from '../src/core/ops';

const fx = (n: string) => ({ name: n, bytes: new Uint8Array(readFileSync(`tests/fixtures/damaged/${n}`)) });
const base = fx('01-multipage-bookmarks-links.pdf').bytes;

describe('merge with bad files', () => {
  it('a cut-short file is "could not be read"', async () => {
    await expect(merge([fx('10-truncated.pdf')]).run(base)).rejects.toThrow(/could not be read, so nothing was merged/);
  });
  it('a password-protected file says it has a password', async () => {
    await expect(merge([fx('08-password-open-qa1234.pdf')]).run(base)).rejects.toThrow(/has a password/);
  });
  it('a whole file still merges', async () => {
    const out = await merge([fx('01-multipage-bookmarks-links.pdf')]).run(base);
    const n = (await PDFDocument.load(base)).getPageCount();
    expect((await PDFDocument.load(out)).getPageCount()).toBe(2 * n);
  });
});
