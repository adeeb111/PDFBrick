// @vitest-environment happy-dom
// 0.7.1 production-grade test, PDF tools: what new files made from pages keep (bookmarks, form fields, labels, links),
// pages placed as they show (turned, cropped, with comments and answers), trimming pages that were cropped before,
// and tools that changed nothing not counting as a change.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFString, StandardFonts, degrees } from 'pdf-lib';
import { extract, splitEvery, merge, deletePages } from '../src/core/ops';
import { scaleTo, booklet, combineToOne, flattenForms, divide } from '../src/core/pages-more';
import { readOutline, writeOutline, readLabels, writeLabels } from '../src/core/carry';
import { cropTo, addToc, tocPages } from '../src/core/pages-tools';
import { accessibility } from '../src/inspect/a11y';
import { DocumentController } from '../src/core/controller';
import { whyNotOpened } from '../src/tools/organize/_shared';

beforeAll(async () => {
  const { setSubsetWasm } = await import('../src/text/embed');
  const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});

/** Pages with text, a bookmark on pages 1 and 3, page labels, a filled form field on page 2 and a link on page 1. */
async function rich(n = 4) {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < n; i++) d.addPage([600, 800]).drawText(`Page ${i + 1}`, { x: 50, y: 700, size: 14, font: f });
  writeOutline(d, [{ title: 'Start', page: 0, view: [], open: false, kids: [{ title: 'Inner', page: 1, view: [], open: false, kids: [] }] }, { title: 'Later', page: 2, view: [], open: false, kids: [] }]);
  writeLabels(d, Array.from({ length: n }, (_, i) => ({ style: 'r', prefix: '', n: i + 1 })));
  const tf = d.getForm().createTextField('Name');
  tf.addToPage(d.getPage(Math.min(1, n - 1)), { x: 50, y: 600, width: 200, height: 20 });
  tf.setText('Alice Example');
  const link = d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [50, 50, 150, 70], A: { S: 'URI', URI: PDFString.of('https://example.com') } } as never));
  d.getPage(0).node.set(PDFName.of('Annots'), d.context.obj([link]));
  return d.save();
}
const load = (b: Uint8Array) => PDFDocument.load(b, { updateMetadata: false });
const titles = (d: PDFDocument) => { const out: string[] = []; const walk = (l: ReturnType<typeof readOutline>) => l.forEach(m => { out.push(`${m.title}->${m.page}`); walk(m.kids); }); walk(readOutline(d)); return out; };

describe('new files from pages keep what belongs to them (PT-031, PT-328)', () => {
  it('extract keeps the bookmarks, labels and form field of the pages taken', async () => {
    const d = await load(await extract(await rich(), [1, 2]));
    expect(titles(d)).toEqual(['Inner->0', 'Later->1']);
    expect(readLabels(d)?.map(l => `${l.style}${l.n}`)).toEqual(['r2', 'r3']);
    expect(d.getForm().getTextField('Name').getText()).toBe('Alice Example');
  });
  it('a part without the field has no form, and no stray copy of the other pages', async () => {
    const [a] = await splitEvery(await rich(), 1);
    const d = await load(a);
    expect(d.getForm().getFields()).toHaveLength(0);
    expect(titles(d)).toEqual(['Start->0']);
    const pages = d.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFDict && o.get(PDFName.of('Type'))?.toString() === '/Page');
    expect(pages).toHaveLength(1);
  });
  it('merge adds the other file\'s bookmarks and fields, renaming a field of the same name', async () => {
    const c = new DocumentController(), id = await c.open('a.pdf', await rich());
    await c.apply(id, merge([{ name: 'b.pdf', bytes: await rich() }]));
    const d = await load(c.current(id).bytes);
    expect(titles(d)).toEqual(['Start->0', 'Inner->1', 'Later->2', 'Start->4', 'Inner->5', 'Later->6']);
    expect(d.getForm().getFields().map(f => f.getName())).toEqual(['Name', 'Name (2)']);
  });
  it('deleting a page drops its bookmark and moves the others', async () => {
    const c = new DocumentController(), id = await c.open('a.pdf', await rich());
    await c.apply(id, deletePages([0]));
    expect(titles(await load(c.current(id).bytes))).toEqual(['Inner->0', 'Later->1']);
  });
});

describe('pages placed as they show (PT-032, PT-321, PT-448)', () => {
  it('fit to paper keeps a turned page upright, its answers, links and bookmarks', async () => {
    const src = await load(await rich(2));
    src.getPage(0).setRotation(degrees(90));
    const d = await load(await scaleTo(await src.save(), 'a4'));
    const p0 = d.getPage(0);
    /* the 600 x 800 page turned shows landscape, so it is fitted to landscape A4: a portrait sheet turned the same way */
    expect(p0.getRotation().angle).toBe(90);
    expect(p0.getHeight()).toBeGreaterThan(p0.getWidth());
    expect(titles(d)).toEqual(['Start->0', 'Inner->1']);
    const annots = p0.node.lookup(PDFName.of('Annots'));
    expect(annots instanceof PDFArray && annots.size()).toBe(1);
    /* the form stays live, its answer kept */
    expect(d.getForm().getTextField('Name').getText()).toBe('Alice Example');
  });
  it('a cropped page is placed by its crop box', async () => {
    const src = await load(await rich(1));
    src.getPage(0).setCropBox(0, 400, 600, 400);
    const d = await load(await booklet(await src.save()));
    const boxes = d.context.enumerateIndirectObjects().map(([, o]) => (o as { dict?: PDFDict }).dict).filter(x => x?.get(PDFName.of('Subtype'))?.toString() === '/Form').map(x => x!.lookup(PDFName.of('BBox'))?.toString());
    expect(boxes).toContain('[ 0 400 600 800 ]');
  });
  it('all pages on one page shrinks many pages to fit instead of refusing', async () => {
    let scale = 1;
    const d = await load(await combineToOne(await rich(24), 12, k => { scale = k; }));
    expect(scale).toBeLessThan(1);
    expect(d.getPage(0).getHeight()).toBeLessThanOrEqual(14400);
  });
});

describe('cleaning up after a tool (PT-327, PT-350)', () => {
  it('flatten forms leaves no page pointing at deleted boxes, and no empty form', async () => {
    const d = await load((await flattenForms(await rich(2))).bytes);
    for (const p of d.getPages()) {
      const a = p.node.lookup(PDFName.of('Annots'));
      if (a instanceof PDFArray) for (const r of a.asArray()) expect(d.context.lookup(r)).toBeInstanceOf(PDFDict);
    }
    expect(d.catalog.get(PDFName.of('AcroForm'))).toBeUndefined();
  });
  it('divide copies shared fonts once', async () => {
    const b = await rich(6), out = await load(await divide(b, 2, 1));
    const fonts = out.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFDict && o.get(PDFName.of('Type'))?.toString() === '/Font');
    /* the pages' font once, and the form's own font (the form comes along since T14-2) */
    expect(fonts).toHaveLength(2);
  });
});

describe('trimming and contents (PT-322, PT-434)', () => {
  it('a crop box that does not start at 0,0 is trimmed in its own place', async () => {
    const src = await load(await rich(1));
    src.getPage(0).setCropBox(40, 100, 500, 600);
    /* ink found at 10,10 (shown, from the crop box's top-left), 300 x 200 */
    const d = await load((await cropTo(await src.save(), [{ x: 10, y: 10, w: 300, h: 200 }], 0)).bytes);
    const c = d.getPage(0).getCropBox();
    expect([c.x, c.y, c.width, c.height]).toEqual([50, 490, 300, 200]);
  });
  it('a second contents page replaces the first instead of listing it', async () => {
    const once = await addToc(await rich(3), [{ title: 'Intro', level: 0, page: 0 }]);
    expect(await tocPages(once)).toEqual([0]);
    const twice = await load(await addToc(once, [{ title: 'Intro', level: 0, page: 1 }]));
    expect(twice.getPageCount()).toBe(4);
  });
});

describe('checks and messages (PT-326, PT-427, PT-430, PT-431)', () => {
  it('tab order is only checked on pages with a link or field', async () => {
    const d = await PDFDocument.create();
    d.addPage().node.set(PDFName.of('Annots'), d.context.obj([]));
    const items = await accessibility(await d.save(), [500]);
    expect(items.find(i => i.check === 'Tab order')).toBeUndefined();
  });
  it('a change that changes nothing is not an undo step', async () => {
    const c = new DocumentController(), id = await c.open('a.pdf', await rich(1));
    const before = c.current(id);
    expect(await c.apply(id, { kind: 'none', label: 'Nothing', run: async b => b })).toBe(before);
    expect(c.canUndo(id)).toBe(false);
  });
  it('renderer errors are said in plain words', () => {
    expect(whyNotOpened(new Error('Task rejected: {"code":4,"message":"FPDF_LoadMemDocument failed"}')).password).toBe(true);
    expect(whyNotOpened(new Error('Task rejected: {"code":3,"message":"FPDF_LoadMemDocument failed"}')).why).toMatch(/too damaged/);
  });
});
