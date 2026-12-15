/* Redaction and line replacement take out only the glyphs under the marks, leaving the rest of the page's content as
   it was; glyphs are named from fonts when a file cannot name them. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { redactPageText } from '../src/secure/redact-text';
import { pageGlyphs, lettersOfFont } from '../src/text/glyph-map';

async function twoLines() {
  const doc = await PDFDocument.create(); doc.registerFontkit(fontkit);
  const font = await doc.embedFont(readFileSync('public/fonts/NotoSans_400Regular.ttf'), { subset: false });
  const page = doc.addPage([400, 200]);
  page.drawText('Hello secret world', { x: 20, y: 150, size: 12, font });
  page.drawText('Second line stays', { x: 20, y: 120, size: 12, font });
  return PDFDocument.load(await doc.save());
}

describe('taking out only the glyphs under the marks', () => {
  it('removes the marked word and keeps every other glyph where it was', async () => {
    const doc = await twoLines(), page = doc.getPage(0), before = pageGlyphs(doc, 0);
    expect(before).toHaveLength(35);
    /* "secret" starts after "Hello " */
    const start = before[6].x, end = before[12].x;
    const res = redactPageText(doc, page, [{ x: start - 0.5, y: 145, w: end - start, h: 15 }]);
    expect(res?.removed).toBe(6);
    page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(res!.content)));
    const again = await PDFDocument.load(await doc.save()), after = pageGlyphs(again, 0);
    expect(after).toHaveLength(29);
    /* (the glyphs left are at the same places as before) */
    const kept = before.filter((_, k) => k < 6 || k >= 12);
    after.forEach((g, k) => { expect(g.x).toBeCloseTo(kept[k].x, 3); expect(g.y).toBeCloseTo(kept[k].y, 3); });
  });
  it('leaves a page with no glyph under the marks as it was', async () => {
    const doc = await twoLines();
    expect(redactPageText(doc, doc.getPage(0), [{ x: 300, y: 10, w: 20, h: 10 }])?.removed).toBe(0);
  });
});

describe('naming glyphs from fonts', () => {
  it('names a Tamil vowel sign\'s variant shapes by their glyph names', () => {
    const m = lettersOfFont(readFileSync('public/fonts/NotoSansTamil_400Regular.ttf'));
    const values = new Set(m.values());
    expect(values.has('ி')).toBe(true);
    expect([...m.values()].filter(v => v === 'ி').length).toBeGreaterThan(1);
  });
  it('names a Bengali conjunct through the font\'s substitutions', () => {
    const m = lettersOfFont(readFileSync('public/fonts/NotoSansBengali_400Regular.ttf'));
    expect([...m.values()]).toContain('ক্ষ');
  });
});

/* a page with the given content, in a font whose name on the page is returned */
async function pageWith(content: (f: string) => string) {
  const doc = await PDFDocument.create(); doc.registerFontkit(fontkit);
  const font = await doc.embedFont(readFileSync('public/fonts/NotoSans_400Regular.ttf'), { subset: false });
  const page = doc.addPage([400, 200]);
  page.drawText('x', { x: 1, y: 1, size: 1, font });
  const d = await PDFDocument.load(await doc.save()), pg = d.getPage(0);
  const fname = (pg.node.Resources()!.lookup(PDFName.of('Font')) as unknown as { keys(): PDFName[] }).keys()[0].asString().slice(1);
  const hexOf = (t: string) => `<${[...t].map(ch => (font as unknown as { embedder: { font: { glyphForCodePoint(c: number): { id: number } } } }).embedder.font.glyphForCodePoint(ch.codePointAt(0)!).id.toString(16).padStart(4, '0')).join('')}>`;
  pg.node.set(PDFName.of('Contents'), d.context.register(d.context.stream(content(fname).replace(/H\((.*?)\)/g, (_, t) => hexOf(t)))));
  return { doc: d, page: pg };
}

describe('redaction leaves no words behind', () => {
  it('empties a span\'s ActualText with brackets inside it, and keeps the content valid', async () => {
    const { doc, page } = await pageWith(f => `BT /${f} 12 Tf 20 150 Td /Span <</ActualText (my (very) secret)>> BDC H(secret) Tj EMC ET`);
    const res = redactPageText(doc, page, [{ x: 10, y: 140, w: 200, h: 30 }])!;
    const text = new TextDecoder('latin1').decode(res.content);
    expect(res.removed).toBe(6);
    expect(text).not.toMatch(/secret/);
    expect(text).toMatch(/\/ActualText \(\)>>/);
  });
  it('empties a named property list\'s words in a copy of its own', async () => {
    const { doc, page } = await pageWith(f => `BT /${f} 12 Tf 20 150 Td /Span /P0 BDC H(secret) Tj EMC ET`);
    const res = page.node.Resources()!;
    res.set(PDFName.of('Properties'), doc.context.obj({ P0: { ActualText: PDFString.of('secret') } }));
    redactPageText(doc, page, [{ x: 10, y: 140, w: 200, h: 30 }]);
    const props = page.node.Resources()!.lookup(PDFName.of('Properties')) as unknown as { lookup(n: PDFName): { lookup(n: PDFName): PDFString } };
    expect(props.lookup(PDFName.of('P0')).lookup(PDFName.of('ActualText')).asString()).toBe('');
  });
  it('leaves to PDFium a page whose form shows text with a quote operator', async () => {
    const { doc, page } = await pageWith(() => '/Fm0 Do');
    const form = doc.context.stream('BT 10 TL (secret) \' ET', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 400, 200] });
    page.node.Resources()!.set(PDFName.of('XObject'), doc.context.obj({ Fm0: doc.context.register(form) }));
    expect(redactPageText(doc, page, [{ x: 0, y: 0, w: 400, h: 200 }])).toBeNull();
  });
});
