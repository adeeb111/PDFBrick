// Redact, hand-drawn marks: table cells' straight-edged clips across a mark keep the page as it is (no picture), and the
// words taken from under the marks are cleaned elsewhere only as whole words, with scripts left as written.
import { it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { redact, shownMatrix } from '../src/secure/redact';
import { vectorUnder } from '../src/secure/redact-vector';

type M = [number, number, number, number, number, number];
const inv = (m: M): M => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
const CELLS = 'q 50 620 100 15 re W n BT /F1 11 Tf 55 623 Td (SecretA) Tj ET Q q 150 620 100 15 re W n BT /F1 11 Tf 155 623 Td (SecretB) Tj ET Q q 50 605 100 15 re W n BT /F1 11 Tf 55 608 Td (RowTwo) Tj ET Q q 50 635 100 15 re W n BT /F1 11 Tf 55 638 Td (RowZero) Tj ET Q';

async function cells() {
  const doc = await PDFDocument.create(), page = doc.addPage([612, 792]), font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('Keep', { x: 40, y: 740, size: 12, font });
  const f = page.node.Resources()!.lookup(PDFName.of('Font')) as never as { set(k: PDFName, v: unknown): void; get(k: PDFName): unknown; keys(): PDFName[] };
  f.set(PDFName.of('F1'), f.get(f.keys()[0]));
  (page.node.Contents() as never as { push(r: unknown): void }).push(doc.context.register(doc.context.flateStream(CELLS)));
  return PDFDocument.load(await doc.save());
}

it('per-cell clips (re W n) crossing a hand mark taller than the row do not make the page a picture', async () => {
  const d = await cells(), p = d.getPage(0);
  for (const mark of [{ x: 52, y: 792 - 637, w: 150, h: 19 }, { x: 52, y: 792 - 634, w: 150, h: 12 }]) {
    const v = vectorUnder(d, p, [mark], inv(shownMatrix(p) as M));
    expect(v.stuck).toBe(false);
  }
}, 60_000);

it('a curved clip across a mark still makes the page a picture', async () => {
  const doc = await PDFDocument.create(); doc.addPage([612, 792]);
  const d = await PDFDocument.load(await doc.save()), p = d.getPage(0);
  (p.node.Contents() as never as { push(r: unknown): void } | undefined)?.push(d.context.register(d.context.flateStream('q 60 620 m 200 700 300 560 400 620 c h W n Q')));
  if (!p.node.Contents()) p.node.set(PDFName.of('Contents'), d.context.register(d.context.flateStream('q 60 620 m 200 700 300 560 400 620 c h W n Q')));
  const v = vectorUnder(d, p, [{ x: 150, y: 792 - 650, w: 100, h: 40 }], inv(shownMatrix(p) as M));
  expect(v.stuck).toBe(true);
}, 60_000);

it('a hand-marked word is cleaned elsewhere only as a whole word, and a script is left as written', async () => {
  const doc = await PDFDocument.create(), page = doc.addPage([612, 792]), font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('Keep ', { x: 40, y: 700, size: 12, font });
  const x0 = 40 + font.widthOfTextAtSize('Keep ', 12);
  page.drawText('var', { x: x0, y: 700, size: 12, font });
  doc.setTitle('Variance report'); doc.setSubject('the var column');
  doc.catalog.set(PDFName.of('OpenAction'), doc.context.obj({ S: 'JavaScript', JS: PDFString.of('var total = 1;') }));
  const mark = { x: x0 - 0.5, y: 792 - 700 - 11, w: font.widthOfTextAtSize('var', 12) + 1, h: 16 };
  const r = await redact(nodeRenderer(), await doc.save(), new Map([[0, [mark]]]), false, []);
  const o = await PDFDocument.load(r.out, { updateMetadata: false });
  expect(o.getTitle()).toBe('Variance report');
  expect(o.getSubject()).not.toMatch(/\bvar\b/);
  const js = (o.catalog.lookup(PDFName.of('OpenAction')) as never as { lookup(k: PDFName): { decodeText(): string } }).lookup(PDFName.of('JS')).decodeText();
  expect(js).toBe('var total = 1;');
}, 60_000);
