// Review S-11, S-12 and R-A01: the PDF/A copy's XMP matches the document's properties, comments and links are set to
// print, and a flattened drawing adds no font the file does not embed.
import { it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream, PDFArray, PDFDict, PDFNumber, rgb } from 'pdf-lib';
import { makePdfa } from '../src/tools/convert/pdfa';
import { emptyPage, type DPage } from '../src/draw/model';
import { saveDrawingsOp } from '../src/draw/pdf';

const signal = () => new AbortController().signal;
const annotsOf = (d: PDFDocument, i: number) => { const a = d.getPage(i).node.lookup(PDFName.of('Annots')); return a instanceof PDFArray ? a.asArray().map(r => d.context.lookup(r)).filter((x): x is PDFDict => x instanceof PDFDict) : []; };
const flag = (a: PDFDict) => (a.lookup(PDFName.of('F')) as PDFNumber | undefined)?.asNumber() ?? 0;

it('S-11 author, subject and keywords are written in the XMP too, with no control characters', async () => {
  const doc = await PDFDocument.create(); doc.addPage([300, 300]).drawRectangle({ x: 10, y: 10, width: 50, height: 50, color: rgb(0, 0, 1) });
  doc.setTitle('T\u0001itle & <co>'); doc.setAuthor('Alice'); doc.setSubject('S'); doc.setKeywords(['k']);
  const { out } = await makePdfa(await doc.save(), 'x');
  const back = await PDFDocument.load(out, { updateMetadata: false });
  const xmp = new TextDecoder().decode((back.context.lookup(back.catalog.get(PDFName.of('Metadata'))) as PDFRawStream).getContents());
  expect(xmp).toContain('<dc:creator><rdf:Seq><rdf:li>Alice</rdf:li></rdf:Seq></dc:creator>');
  expect(xmp).toContain('<dc:description><rdf:Alt><rdf:li xml:lang="x-default">S</rdf:li></rdf:Alt></dc:description>');
  expect(xmp).toContain('<pdf:Keywords>k</pdf:Keywords>');
  expect(xmp).toContain('Title &amp; &lt;co&gt;');
  expect(/[\u0000-\u0008]/.test(xmp)).toBe(false);
  expect(back.getTitle()).toBe('Title & <co>');
}, 60_000);

it('S-11 a document with no author or subject gets none in the XMP', async () => {
  const doc = await PDFDocument.create(); doc.addPage([300, 300]);
  const { out } = await makePdfa(await doc.save(), 'x');
  const back = await PDFDocument.load(out, { updateMetadata: false });
  const xmp = new TextDecoder().decode((back.context.lookup(back.catalog.get(PDFName.of('Metadata'))) as PDFRawStream).getContents());
  expect(xmp).not.toContain('dc:creator');
  expect(xmp).not.toContain('pdf:Keywords');
}, 60_000);

it('S-12 a go-to-page box PDFBrick makes prints, and the PDF/A copy sets other links to print', async () => {
  const doc = await PDFDocument.create(); doc.addPage([300, 300]); doc.addPage([300, 300]);
  const pg: DPage = { ...emptyPage(), boxes: [{ id: 'L', text: '', shape: 'box', x: 100, y: 100, w: 80, h: 40, go: 2 } as never] };
  const b1 = await saveDrawingsOp(new Map([[0, pg]]), 'flatten').run(await doc.save(), signal());
  const links = annotsOf(await PDFDocument.load(b1), 0);
  expect(links.length).toBe(1);
  expect(flag(links[0])).toBe(4);
  const r1 = await makePdfa(b1, 'x');
  expect(r1.problems.some(p => /hidden|print/i.test(p))).toBe(false);

  /* a link from another app with no flag, one hidden, and a pop-up */
  const o = await PDFDocument.create(), page = o.addPage([300, 300]);
  const mk = (extra: Record<string, unknown>) => o.context.register(o.context.obj({ Type: 'Annot', Rect: [0, 0, 10, 10], ...extra }));
  page.node.set(PDFName.of('Annots'), o.context.obj([mk({ Subtype: 'Link' }), mk({ Subtype: 'Link', F: 2 }), mk({ Subtype: 'Popup' })]));
  const r2 = await makePdfa(await o.save(), 'x');
  expect(r2.printed).toBe(1);
  const got = annotsOf(await PDFDocument.load(r2.out), 0);
  expect(got.map(flag)).toEqual([4, 2, 0]);
  /* (the hidden one is left hidden, and still reported) */
  expect(r2.problems.some(p => /hidden|print/i.test(p))).toBe(true);
}, 60_000);

it('R-A01 a flattened drawing with no words adds no standard font; one with words adds only the one it uses', async () => {
  const doc = await PDFDocument.create(); doc.addPage([300, 300]); doc.addPage([300, 300]);
  const empty: DPage = { ...emptyPage(), boxes: [{ id: 'A', text: '', shape: 'box', x: 100, y: 100, w: 80, h: 40 } as never] };
  const b1 = await saveDrawingsOp(new Map([[0, empty]]), 'flatten').run(await doc.save(), signal());
  const { problems } = await makePdfa(b1, 'x');
  expect(problems.filter(p => /Fonts not embedded/.test(p))).toEqual([]);
  const words: DPage = { ...emptyPage(), boxes: [{ id: 'B', text: 'Hello', shape: 'box', x: 100, y: 100, w: 80, h: 40 } as never] };
  const b2 = await saveDrawingsOp(new Map([[1, words]]), 'flatten').run(await doc.save(), signal());
  const fonts = (await makePdfa(b2, 'x')).problems.find(p => /Fonts not embedded/.test(p)) ?? '';
  expect(fonts).toMatch(/Helvetica/);
  expect(fonts).not.toMatch(/Courier/);
}, 60_000);
