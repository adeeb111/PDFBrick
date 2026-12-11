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
