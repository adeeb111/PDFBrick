import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { run } from '../src/tools/edit/crop';
import type { ToolContext } from '../src/tools/types';

describe('Crop by margins', () => {
  it('measures from the page as shown, so a cropped page is never un-cropped (T48-1)', async () => {
    const d = await PDFDocument.create();
    d.addPage([612, 792]).setCropBox(72, 72, 468, 648);
    let bytes = await d.save();
    const ctx = {
      docId: 'a', controller: { current: () => ({ bytes, pageCount: 1 }), apply: async (_id: string, op: { run: (b: Uint8Array) => Promise<Uint8Array> }) => { bytes = await op.run(bytes); } },
      form: async () => ({ mode: 'manual', top: 10, bottom: 10, left: 10, right: 10, pad: 4, pages: '' }), toast: () => undefined,
    } as unknown as ToolContext;
    await run(ctx);
    const cb = (await PDFDocument.load(bytes)).getPage(0).getCropBox(), mm = 72 / 25.4 * 10;
    expect(cb.x).toBeCloseTo(72 + mm, 3);
    expect(cb.width).toBeCloseTo(468 - 2 * mm, 3);
    expect(cb.y + cb.height).toBeCloseTo(720 - mm, 3);
  });
});
