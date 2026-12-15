// Redact and pictures: a mark lands on the same part of a picture however it is turned on the page; a damaged picture
// does not stop the redaction; a picture inside a reused drawing is changed for the marked page only.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFRef, PDFRawStream } from 'pdf-lib';
import { scanPage } from '../src/core/content';
import { markInPicture, ownWithin, plainJpeg } from '../src/secure/redact';
import { blankElsewhere, leftElsewhere } from '../src/secure/find-elsewhere';

const N = (s: string) => PDFName.of(s);
async function page(draw: string, dict: Record<string, unknown> = { Width: 100, Height: 50 }) {
  const doc = await PDFDocument.create(), p = doc.addPage([200, 200]), ctx = doc.context;
  const im = ctx.register(ctx.flateStream(new Uint8Array(1), { Type: 'XObject', Subtype: 'Image', ...dict } as never));
  p.node.set(N('Resources'), ctx.obj({ XObject: { Im1: im } }));
  p.node.set(N('Contents'), ctx.register(ctx.flateStream(draw)));
  return { doc, p, im };
}
/** the box of pixels a mark covers */
const px = (pts: { x: number; y: number }[]) => [Math.min(...pts.map(p => p.x)), Math.min(...pts.map(p => p.y)), Math.max(...pts.map(p => p.x)), Math.max(...pts.map(p => p.y))].map(v => Math.round(v) + 0);

describe('a mark in a picture', () => {
  /* the mark covers the top left quarter of the picture as it is seen */
  it.each([
    ['upright', '100 0 0 50 0 150 cm', { x: 0, y: 0, w: 50, h: 25 }, [0, 0, 50, 25]],
    ['turned a quarter to the left', '0 100 -50 0 50 100 cm', { x: 0, y: 0, w: 25, h: 50 }, [50, 0, 100, 25]],
    ['turned a quarter to the right', '0 -100 50 0 0 200 cm', { x: 0, y: 0, w: 25, h: 50 }, [0, 25, 50, 50]],
    ['upside down', '-100 0 0 -50 100 200 cm', { x: 0, y: 0, w: 50, h: 25 }, [50, 25, 100, 50]],
    ['mirrored', '-100 0 0 50 100 150 cm', { x: 0, y: 0, w: 50, h: 25 }, [50, 0, 100, 25]],
  ])('%s', async (_n, cm, mark, want) => {
    const { doc, p } = await page(`q ${cm} /Im1 Do Q`), [im] = scanPage(doc, p).images;
    expect(px(markInPicture(im.m, mark, 100, 50)!)).toEqual(want);
  });
  it('a picture with no area is not guessed at', () => { expect(markInPicture([0, 0, 0, 0, 5, 5], { x: 0, y: 0, w: 1, h: 1 }, 10, 10)).toBeNull(); });
  it('a damaged description does not stop the scan', async () => { const { doc, p } = await page('q 10 0 0 10 0 0 cm /Im1 Do Q', { Width: 'x' }); expect(scanPage(doc, p).images[0].pxW).toBe(0); });
});

it('a photo loses the notes that turn it, and tells its own size', () => {
  const b = Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0, 4, 9, 9, 0xff, 0xdb, 0, 3, 7, 0xff, 0xc0, 0, 11, 8, 1, 0, 2, 0, 1, 1, 0x11, 0, 0xff, 0xd9]);
  const j = plainJpeg(b)!;
  expect([j.w, j.h]).toEqual([512, 256]); expect([...j.bytes]).toEqual([...b.slice(0, 2), ...b.slice(8)]); expect(plainJpeg(Uint8Array.of(1, 2))).toBeNull();
});

it('a picture inside a letterhead is the marked page\'s own', async () => {
  const doc = await PDFDocument.create(), ctx = doc.context, a = doc.addPage([200, 200]), b = doc.addPage([200, 200]);
  const inner = ctx.register(ctx.flateStream(new Uint8Array(1), { Subtype: 'Image', Width: 1, Height: 1 } as never)), other = ctx.register(ctx.flateStream(new Uint8Array(1), { Subtype: 'Image', Width: 2, Height: 2 } as never));
  const raw = (s: string, d: object) => ctx.register(PDFRawStream.of(ctx.obj(d as never) as unknown as PDFDict, new TextEncoder().encode(s)));
  const form = raw('q 50 0 0 50 0 0 cm /Im1 Do Q', { Subtype: 'Form', Resources: { XObject: { Im1: inner } } });
  for (const p of [a, b]) { p.node.set(N('Resources'), ctx.obj({ XObject: { Fm: form, Im1: other } })); p.node.set(N('Contents'), raw('/Fm Do', {})); }
  const [im] = scanPage(doc, a).images; expect(im.within).toEqual(['Fm']);
  const owned = new Set<never>(), copies = new Set<PDFRef>(), xo = ownWithin(doc, a, im.within, owned, copies)!;
  expect(xo.get(N('Im1'))).toBe(inner); xo.set(N('Im1'), other);
  expect(ownWithin(doc, a, im.within, owned, copies)).toBe(xo);
  expect(scanPage(doc, a).images[0].ref).toBe(other); expect(scanPage(doc, b).images[0].ref).toBe(inner);
});

it('a name in a list of choices goes with the answer', async () => {
  const doc = await PDFDocument.create(), ctx = doc.context; doc.addPage();
  const f = ctx.obj({ FT: 'Ch', T: 'who', V: 'Jane', Opt: ['Jane', 'Other'] }) as unknown as PDFDict; ctx.register(f);
  expect(blankElsewhere(doc, ['jane'])).toBeGreaterThan(0); expect(leftElsewhere(doc, ['jane'])).toBe(false);
  expect(f.toString()).not.toMatch(/Jane/); expect(f.toString()).toMatch(/Other/);
});
