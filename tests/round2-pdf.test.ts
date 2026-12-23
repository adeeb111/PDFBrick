// Faults found by independent testers on 2026-12-22 in marking, page boxes, form answers and damaged pages.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFNumber, PDFRawStream, StandardFonts } from 'pdf-lib';
import { shownBoxes } from '../src/engine/pdfium';
import { cutPages } from '../src/core/damage';
import { STEPS } from '../src/workflow/steps';

const phone = async () => { const m = await import('../src/secure/mark-words') as unknown as Record<string, unknown>; const all = Object.values(m).find(v => Array.isArray(v) && (v as unknown[][]).some(x => x?.[0] === 'phone')) as string[][]; return new RegExp(all.find(x => x[0] === 'phone')![2], 'g'); };

describe('marks', () => {
  it('a phone number ends where its country ends it: the next column is not marked', async () => {
    const re = await phone(), of = (s: string) => s.match(re);
    expect(of('+44 20 7946 0958 1250 300')).toEqual(['+44 20 7946 0958']);
    expect(of('+33 6 12 34 56 78 990')).toEqual(['+33 6 12 34 56 78']);
    expect(of('0044 (0)20 7946 0958')).toEqual(['0044 (0)20 7946 0958']);
    expect(of('+49 30 901820 2026-12-22')).toEqual(['+49 30 901820']);
    expect(of('+12345678901234567')).toBeNull();
  });
  it('and a long row of digits is looked through at once', async () => {
    const re = await phone(), t = performance.now();
    ('+44 ' + '1'.repeat(400) + '_ +999 ' + '1 '.repeat(400) + 'a').match(re);
    expect(performance.now() - t).toBeLessThan(500);
  });
});

describe('a crop box that reaches past the page', () => {
  it('is cut to the media box, so marks stand on their words', () => {
    const box = (left: number, bottom: number, right: number, top: number) => ({ left, bottom, right, top });
    const doc = { pages: [{ boxes: { crop: box(-50, -20, 700, 900), media: box(0, 0, 612, 792) } }, { boxes: { crop: box(900, 900, 950, 950), media: box(0, 0, 612, 792) } }, { boxes: { crop: box(10, 20, 300, 400), media: box(0, 0, 612, 792) } }] };
    const got = shownBoxes(doc as never) as unknown as typeof doc;
    expect(got.pages.map(p => p.boxes.crop)).toEqual([box(0, 0, 612, 792), box(0, 0, 612, 792), box(10, 20, 300, 400)]);
  });
  it('is measured as shown when only landscape pages are turned', async () => {
    const d = await PDFDocument.create(), p = d.addPage([600, 800]); p.setCropBox(-600, 0, 1800, 800);
    const out = await PDFDocument.load(await STEPS.find(s => s.id === 'rotate')!.run!(await d.save(), { by: 90, which: 'landscape' }, {} as never) as Uint8Array);
    expect(out.getPage(0).getRotation().angle).toBe(0);
  });
});

describe('damaged pages', () => {
  it('names the page whose words are missing or cut short, and no other', async () => {
    const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
    for (let i = 0; i < 3; i++) d.addPage([300, 300]).drawText('Some words to read on this page '.repeat(4), { x: 5, y: 100, size: 8, font: f });
    const r = await PDFDocument.load(await d.save());
    r.getPage(0).node.set(PDFName.of('Contents'), r.context.obj([r.context.nextRef()]));
    const c = r.getPage(1).node.Contents()!, s = ('contents' in c ? c : r.context.lookup((c as unknown as { get(i: number): never }).get(0))) as PDFRawStream;
    const cut = PDFRawStream.of(s.dict.clone(r.context), s.contents.slice(0, Math.floor(s.contents.length / 2))); cut.dict.set(PDFName.of('Length'), PDFNumber.of(cut.contents.length));
    r.getPage(1).node.set(PDFName.of('Contents'), r.context.register(cut));
    expect(await cutPages(await r.save())).toEqual([1, 2]);
    expect(await cutPages(await d.save())).toEqual([]);
  });
});
