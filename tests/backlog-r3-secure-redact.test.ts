// Backlog round 3 (secure group): Redact's last step, a page turned into a picture of itself (T16-1).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PDFDocument, PDFName, PDFString, PDFArray, PDFDict, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { pageToPicture } from '../src/secure/redact';
import { collectGarbage } from '../src/core/gc';

const jpg = new Uint8Array(readFileSync(join(__dirname, 'fixtures', 'photo.jpg')));

/** Every stream of a saved file that can be unpacked, as text. */
async function streams(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes), out: string[] = [];
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    if (o instanceof PDFRawStream) try { out.push(new TextDecoder('latin1').decode(decodePDFRawStream(o).decode())); } catch { /* a picture */ }
  }
  return out;
}

describe('Redact: a page made a picture leaves nothing of the old page in the file (T16-1)', () => {
  it('a bookmark, a link and a tagged structure that point at the page now open the picture', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context;
    const p1 = doc.addPage([300, 400]), p2 = doc.addPage([300, 400]);
    p2.node.set(PDFName.of('Contents'), ctx.register(ctx.stream('BT /F1 12 Tf 10 10 Td (SECRETWORD-REDACTME) Tj ET')));
    p2.setRotation({ type: 'degrees', angle: 90 } as never);
    doc.catalog.set(PDFName.of('Outlines'), ctx.register(ctx.obj({ Type: 'Outlines', First: ctx.register(ctx.obj({ Title: PDFString.of('Two'), Dest: [p2.ref, 'Fit'] })) })));
    p1.node.set(PDFName.of('Annots'), ctx.obj([ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10], Dest: [p2.ref, 'Fit'] }))]));
    doc.catalog.set(PDFName.of('StructTreeRoot'), ctx.register(ctx.obj({ Type: 'StructTreeRoot', K: [ctx.obj({ Type: 'StructElem', S: 'P', Pg: p2.ref, K: 0 })] })));
    const before = await doc.save();
    const d = await PDFDocument.load(before);
    await pageToPicture(d, 1, jpg);
    collectGarbage(d);
    const out = await d.save();
    expect((await streams(out)).some(s => s.includes('SECRETWORD'))).toBe(false);
    const back = await PDFDocument.load(out);
    expect(back.getPageCount()).toBe(2);
    const page2 = back.getPage(1);
    expect(page2.getRotation().angle).toBe(0);
    expect([Math.round(page2.getWidth()), Math.round(page2.getHeight())]).toEqual([400, 300]);
    const first = (back.catalog.lookup(PDFName.of('Outlines')) as PDFDict).lookup(PDFName.of('First')) as PDFDict;
    expect((first.lookup(PDFName.of('Dest')) as PDFArray).get(0)).toBe(page2.ref);
    const xo = page2.node.Resources()?.lookup(PDFName.of('XObject'));
    expect(xo instanceof PDFDict && xo.keys().length).toBe(1);
  });
});

describe('Redact: a picture stored with a PNG-style predictor is not blacked out in its pixels (T101-1)', () => {
  it('it is left to the whole page being made a picture', async () => {
    const { blackOutImage } = await import('../src/secure/redact');
    const doc = await PDFDocument.create(), ctx = doc.context;
    /* 4 x 2 RGB, each row starting with its PNG filter byte */
    const rows = new Uint8Array([2, 255, 0, 0, 255, 0, 0, 255, 0, 0, 255, 0, 0, 2, 0, 0, 255, 0, 0, 255, 0, 0, 255, 0, 0, 255]);
    const img = ctx.flateStream(rows, { Type: 'XObject', Subtype: 'Image', Width: 4, Height: 2, BitsPerComponent: 8, ColorSpace: 'DeviceRGB', DecodeParms: { Predictor: 12, Colors: 3, Columns: 4 } });
    const ref = ctx.register(img);
    const g = globalThis as { OffscreenCanvas?: unknown };
    const was = g.OffscreenCanvas;
    g.OffscreenCanvas = class { constructor() { throw new Error('the pixels were read as plain'); } };
    try {
      await expect(blackOutImage(doc, ref, [100, 0, 0, 100, 0, 0], [{ x: 0, y: 0, w: 10, h: 10 }])).resolves.toBeNull();
    } finally { g.OffscreenCanvas = was; }
  });
});

describe('Redact: the check counts a wide letter standing past the mark (H2-14)', () => {
  it('a letter whose middle is outside the mark but half of it is under fails the check', async () => {
    const { redact } = await import('../src/secure/redact');
    const doc = await PDFDocument.create();
    doc.addPage([300, 300]);
    const bytes = await doc.save();
    /* PDFium stands aside, but reads one wide glyph at x 108..138 beside a mark at x 100..120: its middle (123) is
       outside the mark, 12 of its 30 (40%) under it */
    const glyph = { origin: { x: 108, y: 100 }, size: { width: 30, height: 20 } };
    const r = {
      withDoc: async (b: Uint8Array, fn: (e: unknown, d: unknown) => Promise<unknown>) => fn({
        getPageTextRuns: () => ({ toPromise: async () => ({ runs: [{ text: 'W', charIndex: 0, charCount: 1, rect: { origin: { x: 108, y: 100 }, size: { width: 30, height: 20 } } }] }) }),
        getPageGlyphs: () => ({ toPromise: async () => [glyph] }),
        redactTextInRects: () => ({ toPromise: async () => true }),
        saveAsCopy: () => ({ toPromise: async () => b.slice().buffer }),
      }, { pages: [{}] }),
    } as unknown as Parameters<typeof redact>[0];
    const res = await redact(r, bytes, new Map([[0, [{ x: 100, y: 95, w: 20, h: 30 }]]]), false);
    expect(res.passed).toBe(false);
  });
});
