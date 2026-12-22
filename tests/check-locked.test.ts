// @vitest-environment happy-dom
/* A locked file is not said to have no scripts, no names, every font or every field filled: nobody could look. */
import { it, expect } from 'vitest';
import { PDFDocument, PDFName } from 'pdf-lib';
import { checkPdf } from '../src/terminal/check';

const want = new Map(['fonts-embedded', 'no-javascript', 'no-metadata', 'fields-filled'].map(k => [k, ['']]));
async function file(locked: boolean) {
  const d = await PDFDocument.create({ updateMetadata: false }); d.addPage();
  if (locked) d.context.trailerInfo.Encrypt = d.context.register(d.context.obj({ Filter: PDFName.of('Standard'), V: 4, R: 4 }));
  return d.save({ useObjectStreams: false });
}
it('a locked file passes none of them, and says why', async () => {
  const r = await checkPdf(await file(true), want, null as never);
  expect(r.map(x => x.ok)).toEqual([false, false, false, false]);
  expect(r.every(x => x.detail.includes('locked with a password'))).toBe(true);
});
it('an open one is looked at', async () => { expect((await checkPdf(await file(false), want, null as never)).map(x => x.ok)).toEqual([true, true, true, true]); });
