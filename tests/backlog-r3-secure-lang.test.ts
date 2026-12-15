import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFString, PDFBool } from 'pdf-lib';
import { extractFrom } from '../src/core/ops';
import { booklet, scaleTo, combineToOne, poster, collate, divide } from '../src/core/pages-more';

async function src() {
  const doc = await PDFDocument.create();
  doc.addPage([300, 400]); doc.addPage([300, 400]);
  doc.setTitle('Report');
  doc.catalog.set(PDFName.of('Lang'), PDFString.of('fr-CA'));
  doc.catalog.set(PDFName.of('ViewerPreferences'), doc.context.obj({ DisplayDocTitle: true, Direction: 'R2L', PrintPageRange: [1, 1] }));
  return doc;
}

describe('new files made from pages keep the language and window preferences (T18-2, T19-5 in part)', () => {
  it('extract, booklet, scale to paper, combine to one, poster, collate and divide', async () => {
    const bytes = await (await src()).save();
    const outs = [await extractFrom(await src(), [0]), await booklet(bytes), await scaleTo(bytes, 'a4'), await combineToOne(bytes), await poster(bytes, 0, 'a4', 1), await collate(bytes, bytes, false), await divide(bytes, 1, 2)];
    for (const o of outs) {
      const doc = await PDFDocument.load(o), vp = doc.catalog.lookup(PDFName.of('ViewerPreferences'), PDFDict);
      expect((doc.catalog.lookup(PDFName.of('Lang')) as PDFString).decodeText()).toBe('fr-CA');
      expect(vp.get(PDFName.of('DisplayDocTitle'))).toBe(PDFBool.True);
      expect(vp.get(PDFName.of('Direction'))?.toString()).toBe('/R2L');
      /* a print range names the source's page numbers, which do not hold in the new file */
      expect(vp.has(PDFName.of('PrintPageRange'))).toBe(false);
    }
  });
});
