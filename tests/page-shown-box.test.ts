// @vitest-environment happy-dom
/* A page shows as its crop box; pdf-lib's getSize, getWidth, getHeight and setSize work on the media box. On a cropped
   page the two differ: a blank page added beside it, a form field placed on it, a document page resized, a slide
   scaled, and a first page's lines measured each came out the hidden media area's size (T49-3, T50-1, T50-3, T50-4,
   T50-5). The helpers in core/page-size.ts are what each now uses, and the last test keeps the media-box calls out. */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { insertPageLike, setShownSize, fitShownTo, showsAt } from '../src/core/page-size';
import { readPage, useWasm } from '../src/engine/text-read';
import { applyEdits, fieldsOf, load } from '../src/forms/model';

vi.mock('../src/app/state', () => ({ renderer: {} }));
vi.mock('../src/engine/text-chars', async orig => {
  const m = await orig<typeof import('../src/engine/text-chars')>();
  return { ...m, charRunsOf: async (key: string, bytes: Uint8Array, page: number, stand?: boolean) => { const r = await readPage({ id: 1, key, bytes, page } as never); return r.page ? m.runsFrom(r.page, r.fonts, key, bytes, page, stand) : null; } };
});
useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));

const box = (b: { x: number; y: number; width: number; height: number }) => [b.x, b.y, b.width, b.height].map(v => Math.round(v * 100) / 100);

describe('the page as it shows (its crop box)', () => {
  it('a blank drawing page or a new slide is as big as the cropped page beside it (T49-3)', async () => {
    const d = await PDFDocument.create();
    d.addPage([612, 792]).setCropBox(72, 72, 468, 648);
    const added = insertPageLike(d, 1, d.getPage(0));
    expect(box(added.getCropBox())).toEqual([0, 0, 468, 648]);
    /* (as it is read back: the page as PDFium shows it) */
    const r = await readPage({ id: 1, key: 't49-3', bytes: await d.save(), page: 1 } as never);
    expect([r.page!.w, r.page!.h]).toEqual([468, 648]);
  });

  it('a form field is placed on the page as it shows, and read back from there (T50-1)', async () => {
    const d = await PDFDocument.create();
    d.addPage([612, 792]).setCropBox(72, 72, 468, 648);
    const out = await applyEdits(await d.save(), { add: [{ name: 'Name', kind: 'text', page: 0, x: 10, y: 20, w: 100, h: 20 }], remove: [], change: [], rules: {}, readerTotals: false });
    const doc = await load(out), w = doc.getForm().getTextField('Name').acroField.getWidgets()[0].getRectangle();
    /* 10 in from the shown left edge (72), 20 down from the shown top (72 + 648): its middle (the border adds a
       little round it) */
    expect(w.x + w.width / 2).toBeCloseTo(72 + 10 + 50, 0);
    expect(w.y + w.height / 2).toBeCloseTo(72 + 648 - 20 - 10, 0);
    const f = fieldsOf(doc)[0];
    expect(f.x + f.w / 2).toBeCloseTo(60, 0);
    expect(f.y + f.h / 2).toBeCloseTo(30, 0);
  });

  it('a document page made another size shows at that size, cropped or not (T50-3)', async () => {
    const d = await PDFDocument.create(), p = d.addPage([612, 792]);
    p.setCropBox(72, 72, 468, 648); p.setTrimBox(72, 72, 468, 648);
    expect(showsAt(p, 595, 842)).toBe(false);
    setShownSize(p, 595, 842);
    expect(showsAt(p, 595, 842)).toBe(true);
    const r = await readPage({ id: 1, key: 't50-3', bytes: await d.save(), page: 0 } as never);
    expect([r.page!.w, r.page!.h]).toEqual([595, 842]);
    expect(p.node.get((await import('pdf-lib')).PDFName.of('TrimBox'))).toBeUndefined();
  });

  it('a slide made another size scales what it shows by the factor its drawings are scaled by (T50-4)', async () => {
    const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), p = d.addPage([612, 792]);
    p.setCropBox(72, 72, 468, 648);
    /* a word 10 points in from the shown corner */
    p.drawText('Corner', { x: 82, y: 82, size: 12, font: f });
    const k = fitShownTo(p, 720, 540);
    expect(k).toBeCloseTo(540 / 648, 6);
    const r = await readPage({ id: 1, key: 't50-4', bytes: await d.save(), page: 0 } as never), c = r.page!.chars[0];
    expect([r.page!.w, r.page!.h]).toEqual([720, 540]);
    /* where a drawing 10 points in from the corner lands: the shown page centred, then 10 * k in */
    expect(c.ox).toBeCloseTo((720 - 468 * k) / 2 + 10 * k, 1);
    expect(c.oy).toBeCloseTo((540 - 648 * k) / 2 + 10 * k, 1);
  });

  it('Research measures the first page\'s lines down the page as it shows (T50-5)', async () => {
    /* a tall media box cropped to its lower half: the title at the top of what shows */
    const d = await PDFDocument.create(), b = await d.embedFont(StandardFonts.HelveticaBold), f = await d.embedFont(StandardFonts.Helvetica), p = d.addPage([612, 1584]);
    p.setCropBox(0, 0, 612, 792);
    p.drawText('Rivers of the North', { x: 72, y: 740, size: 24, font: b });
    p.drawText('Body text near the bottom of the page', { x: 72, y: 72, size: 10, font: f });
    const { firstPageLines } = await import('../src/research/add');
    const lines = await firstPageLines(await d.save(), 't50-5', 1584);
    expect(lines[0].text).toBe('Rivers of the North');
    expect(lines[0].y).toBeLessThan(0.1);
    expect(lines[1].y).toBeGreaterThan(0.85);
  });

  it('no page is sized with pdf-lib\'s media-box calls', () => {
    const files: string[] = [];
    const walk = (dir: string) => { for (const n of readdirSync(dir)) { const p = join(dir, n); if (statSync(p).isDirectory()) walk(p); else if (/\.ts$/.test(n) && !n.endsWith('.d.ts')) files.push(p); } };
    walk('src');
    /* (a border's width, and a page made here at a picture's size, are not a page's shown size) */
    const fine = [/getBorderStyle\(\)\?\.getWidth\(\)/, /pg\.drawImage\(im, \{ x: 0, y: 0, width: pg\.getWidth\(\), height: pg\.getHeight\(\) \}\)/];
    const bad = files.flatMap(p => readFileSync(p, 'utf8').split('\n').map((l, i) => ({ p, i, l: fine.reduce((s, re) => s.replace(re, ''), l) })))
      .filter(x => /\.(getSize|getWidth|getHeight|setSize)\(/.test(x.l)).map(x => `${x.p}:${x.i + 1}`);
    expect(bad).toEqual([]);
  });
});
