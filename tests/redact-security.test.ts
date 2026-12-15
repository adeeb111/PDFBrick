/* Redaction leaves nothing of what was under the marks: drawings under a mark are taken out, or the page is made a
   picture (S-01); the gap where letters went keeps only its whole width (S-02); a font only the removed words used goes
   (S-04); the words taken out are looked for in the rest of the saved file, for marks drawn by hand too (S-03). */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFName, PDFRawStream, PDFDict, PDFString, StandardFonts, decodePDFRawStream, moveTo, lineTo, closePath, fill, pushGraphicsState, popGraphicsState } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { redact } from '../src/secure/redact';
import { redactPageText } from '../src/secure/redact-text';
import { vectorUnder } from '../src/secure/redact-vector';

const dec = (o: unknown) => { try { return new TextDecoder('latin1').decode(decodePDFRawStream(o as PDFRawStream).decode()); } catch { return ''; } };
async function pageContent(bytes: Uint8Array, i = 0) {
  const d = await PDFDocument.load(bytes), c = d.getPage(i).node.Contents();
  const parts = c && 'asArray' in c ? (c as unknown as { asArray(): unknown[] }).asArray().map(r => d.context.lookup(r as never)) : [c];
  return parts.map(dec).join('\n');
}
/* the numbers of every TJ in a content, one list per TJ */
const tjNumbers = (src: string) => (src.match(/\[[^\]]*\]\s*TJ/g) ?? []).map(tj => tj.replace(/^\[|\]\s*TJ$/g, '').replace(/<[^>]*>|\((?:\\.|[^)])*\)/g, ' ').trim().split(/\s+/).filter(Boolean));

describe('the gap left by removed letters (S-02)', () => {
  it('is one number for a removed word, not one per letter', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([612, 792]), font = await doc.embedFont(StandardFonts.Helvetica);
    page.drawText('Name: Jane Roe after', { x: 40, y: 700, size: 12, font });
    const bytes = await doc.save();
    const x = 40 + font.widthOfTextAtSize('Name: ', 12) - 0.3, w = font.widthOfTextAtSize('Jane Roe', 12) + 0.6;
    const res = await redact(nodeRenderer(), bytes, new Map([[0, [{ x, y: 792 - 700 - 11, w, h: 16 }]]]), false, []);
    expect(res.passed).toBe(true);
    const nums = tjNumbers(await pageContent(res.out));
    expect(nums).toHaveLength(1);
    expect(nums[0]).toHaveLength(1);
  }, 120_000);

  it('is one number when each letter was drawn by its own operator, and the letters after stay where they were', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([400, 200]);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    page.drawText('x', { x: 1, y: 1, size: 1, font });
    const d = await PDFDocument.load(await doc.save()), pg = d.getPage(0);
    const f = (pg.node.Resources()!.lookup(PDFName.of('Font')) as unknown as { keys(): PDFName[] }).keys()[0].asString();
    const src = `BT ${f} 12 Tf 20 150 Td (Name: ) Tj (J) Tj (a) Tj (n) Tj (e) Tj ( after) Tj 0 -20 Td (Next) Tj ET`;
    pg.node.set(PDFName.of('Contents'), d.context.register(d.context.flateStream(src)));
    /* "Jane" starts after "Name: " (Helvetica's widths, at 12 points) */
    const x0 = 20 + font.widthOfTextAtSize('Name: ', 12), w = font.widthOfTextAtSize('Jane', 12);
    const res = redactPageText(d, pg, [{ x: x0 + 0.2, y: 145, w: w - 0.4, h: 15 }]);
    expect(res?.removed).toBe(4);
    const out = new TextDecoder('latin1').decode(res!.content), nums = tjNumbers(out).flat();
    expect(nums).toHaveLength(1);
    /* (the whole width of the word, written just before the letters kept after it on the line) */
    expect(Number(nums[0])).toBeCloseTo(-(500 + 556 + 556 + 556), 2);
    expect(out).toMatch(/\[-2168 <206166746572>\] TJ/);
    expect(out).toContain('0 -20 Td (Next) Tj');
  });
});

/* a page with a line of text at the top and the given drawing operators */
async function pageWithDrawing(src: string, extra?: (d: PDFDocument) => void) {
  const doc = await PDFDocument.create(), page = doc.addPage([612, 792]), font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('Keepsake text', { x: 40, y: 740, size: 12, font });
  const d = await PDFDocument.load(await doc.save()), pg = d.getPage(0);
  extra?.(d);
  const c = pg.node.Contents()!, old = 'asArray' in c ? (c as unknown as { asArray(): unknown[] }).asArray() : [c];
  pg.node.set(PDFName.of('Contents'), d.context.obj([...old, d.context.register(d.context.flateStream(src))] as never));
  return d.save();
}
const allStreams = async (bytes: Uint8Array) => { const d = await PDFDocument.load(bytes), out: string[] = []; for (const [, o] of d.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream) out.push(dec(o)); return out.join('\n'); };
/* the mark over PDF y 590..660, x 90..310 (shown space is y down) */
const MARK = new Map([[0, [{ x: 90, y: 132, w: 220, h: 70 }]]]);

describe('drawings under a mark (S-01)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('takes a shape lying under the mark out of the file, and the check passes', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([612, 792]), font = await doc.embedFont(StandardFonts.Helvetica);
    page.drawText('Keepsake text', { x: 40, y: 740, size: 12, font });
    page.pushOperators(pushGraphicsState(), moveTo(100, 600), lineTo(200, 650), lineTo(300, 600), closePath(), fill(), popGraphicsState());
    const bytes = await doc.save();
    expect(await pageContent(bytes)).toMatch(/100 600 m/);
    const res = await redact(nodeRenderer(), bytes, MARK, false, []);
    expect(res.passed).toBe(true);
    const all = await allStreams(res.out);
    expect(all).not.toMatch(/100 600 m|200 650 l/);
    expect(all).toMatch(/Keepsake|4b65657073616b65/i);
    /* (no page was made a picture) */
    expect(res.checks.flat().join(' ')).not.toMatch(/pictures/);
  }, 120_000);

  it('takes out only the parts of a shape under the mark: words turned into outlines, one glyph per part', async () => {
    /* three squares in one fill: one left of the mark, one under it, one right of it */
    const bytes = await pageWithDrawing('q 0 g 20 620 m 40 620 l 40 640 l 20 640 l h 150 620 m 170 620 l 170 640 l 150 640 l h 400 620 m 420 620 l 420 640 l 400 640 l h f Q');
    const res = await redact(nodeRenderer(), bytes, MARK, false, []);
    expect(res.passed).toBe(true);
    const all = await allStreams(res.out);
    expect(all).not.toMatch(/150 620 m|170 640 l/);
    expect(all).toMatch(/20 620 m/);
    expect(all).toMatch(/400 620 m/);
  }, 120_000);

  it('takes out a shading painted only inside the mark', async () => {
    const bytes = await pageWithDrawing('q 120 600 100 40 re W n /Sh0 sh Q', d => {
      const fn = d.context.obj({ FunctionType: 2, Domain: [0, 1], C0: [0], C1: [1], N: 1 });
      const sh = d.context.obj({ ShadingType: 2, ColorSpace: 'DeviceGray', Coords: [120, 600, 220, 600], Function: fn });
      d.getPage(0).node.Resources()!.set(PDFName.of('Shading'), d.context.obj({ Sh0: d.context.register(sh) }));
    });
    const res = await redact(nodeRenderer(), bytes, MARK, false, []);
    expect(res.passed).toBe(true);
    expect(await pageContent(res.out)).not.toMatch(/\/Sh0 sh/);
  }, 120_000);

  it('keeps what only runs across the mark (a page background, a table line), with nothing of it inside', async () => {
    const bytes = await pageWithDrawing('q 1 g 0 0 612 792 re f 0 G 10 625 m 600 625 l S Q');
    const res = await redact(nodeRenderer(), bytes, MARK, false, []);
    expect(res.passed).toBe(true);
    const c = await pageContent(res.out);
    expect(c).toMatch(/0 0 612 792 re/);
    expect(c).toMatch(/10 625 m/);
  }, 120_000);

  it('makes the page a picture when a shape runs past the mark\'s edge, and says so', async () => {
    const jpg = readFileSync('tests/fixtures/photo.jpg');
    class FakeImageData { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} }
    vi.stubGlobal('ImageData', FakeImageData);
    vi.stubGlobal('OffscreenCanvas', class { constructor(public width: number, public height: number) {} getContext() { return { putImageData() { /* drawn */ }, fillRect() { /* drawn */ }, fillStyle: '' }; } async convertToBlob() { return new Blob([jpg]); } });
    /* a signature's stroke: starting left of the mark and ending under it */
    const bytes = await pageWithDrawing('q 0 G 2 w 50 610 m 120 640 l 200 615 l S Q');
    const res = await redact(nodeRenderer(), bytes, MARK, false, []);
    expect(res.passed).toBe(true);
    expect(await allStreams(res.out)).not.toMatch(/120 640 l|200 615 l/);
    expect(res.checks.flat().join(' ')).toMatch(/1 \(drawings there could not be removed directly\)/);
  }, 120_000);

  it('is checked afterwards: a shape left under a mark, or one inside a reused part, fails', async () => {
    const left = await PDFDocument.load(await pageWithDrawing('q 0 g 150 620 m 170 620 l 170 640 l h f Q'));
    const toShown = [1, 0, 0, -1, 0, 792] as [number, number, number, number, number, number];
    expect(vectorUnder(left, left.getPage(0), MARK.get(0)!, toShown).removed).toBe(1);
    const formed = await PDFDocument.load(await pageWithDrawing('q /Fm0 Do Q', d => {
      const fm = d.context.flateStream('0 g 150 620 m 170 620 l 170 640 l h f', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 612, 792] });
      d.getPage(0).node.Resources()!.set(PDFName.of('XObject'), d.context.obj({ Fm0: d.context.register(fm) }));
    }));
    expect(vectorUnder(formed, formed.getPage(0), MARK.get(0)!, toShown).stuck).toBe(true);
    /* (the black box over a mark is not a drawing under it) */
    const boxed = await PDFDocument.load(await pageWithDrawing('q 0 g 90 590 220 70 re f Q'));
    const v = vectorUnder(boxed, boxed.getPage(0), MARK.get(0)!, toShown);
    expect(v.removed + (v.stuck ? 1 : 0)).toBe(0);
  });
});

describe('drawings under a mark the first round missed (S-01, recheck)', () => {
  const toShown = [1, 0, 0, -1, 0, 792] as [number, number, number, number, number, number];
  const shading = (d: PDFDocument) => {
    const fn = d.context.obj({ FunctionType: 2, Domain: [0, 1], C0: [1, 0, 0], C1: [0, 0, 1], N: 1 });
    return d.context.register(d.context.obj({ ShadingType: 2, ColorSpace: 'DeviceRGB', Coords: [100, 600, 300, 600], Function: fn }));
  };
  const onPage = (d: PDFDocument) => { d.getPage(0).node.Resources()!.set(PDFName.of('Shading'), d.context.obj({ Sh0: shading(d) })); };
  const stuck = async (bytes: Uint8Array) => { const d = await PDFDocument.load(bytes); return vectorUnder(d, d.getPage(0), MARK.get(0)!, toShown).stuck; };

  it('takes a clipping path inside the mark out of the file, with the shading it cut, and the check passes', async () => {
    const bytes = await pageWithDrawing('q 100 600 m 200 650 l 300 600 l h W n /Sh0 sh Q', onPage);
    const res = await redact(nodeRenderer(), bytes, MARK, false, []);
    expect(res.passed).toBe(true);
    const c = await pageContent(res.out);
    expect(c).not.toMatch(/100 600 m|200 650 l|\/Sh0 sh/);
    /* (the clip is left empty, so nothing it cut can show) */
    expect(c).toMatch(/0 0 0 0 re W n/);
  }, 120_000);

  it('makes the page a picture for a clipping path across the mark\'s edge, a curve bending under it, or a shading inside a reused part', async () => {
    const across = await pageWithDrawing('q 80 600 m 150 655 l 200 610 l 250 655 l 320 600 l h W n /Sh0 sh Q', onPage);
    /* (every point of the curve, ends and bends, outside the mark; the curve itself runs under it) */
    const curve = await pageWithDrawing('q 0 G 2 w 80 620 m 150 700 250 540 320 620 c S Q');
    const formed = await pageWithDrawing('q /Fm0 Do Q', d => {
      const fm = d.context.flateStream('q 100 600 m 200 650 l 300 600 l h W n /Sh0 sh Q', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 612, 792], Resources: { Shading: { Sh0: shading(d) } } });
      d.getPage(0).node.Resources()!.set(PDFName.of('XObject'), d.context.obj({ Fm0: d.context.register(fm) }));
    });
    /* (the same reading is the check after redacting: each of these, left in the file, fails it) */
    for (const b of [across, curve, formed]) expect(await stuck(b)).toBe(true);
    /* (a curve that bends away from the mark, and a straight line across it, stay) */
    expect(await stuck(await pageWithDrawing('q 0 G 2 w 80 700 m 150 760 250 760 320 700 c S 10 625 m 600 625 l S Q'))).toBe(false);
    const jpg = readFileSync('tests/fixtures/photo.jpg');
    class FakeImageData { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} }
    vi.stubGlobal('ImageData', FakeImageData);
    vi.stubGlobal('OffscreenCanvas', class { constructor(public width: number, public height: number) {} getContext() { return { putImageData() { /* drawn */ }, fillRect() { /* drawn */ }, fillStyle: '' }; } async convertToBlob() { return new Blob([jpg]); } });
    try {
      for (const b of [across, curve, formed]) {
        const res = await redact(nodeRenderer(), b, MARK, false, []);
        expect(res.passed).toBe(true);
        expect(await allStreams(res.out)).not.toMatch(/150 655 l|150 700 250 540|\/Sh0 sh/);
        expect(res.checks.flat().join(' ')).toMatch(/drawings there could not be removed directly/);
      }
    } finally { vi.unstubAllGlobals(); }
  }, 120_000);
});

describe('a font only the removed words were set in (S-04)', () => {
  it('leaves the file, with its letters and the list naming them; a font still used stays', async () => {
    const doc = await PDFDocument.create(); doc.registerFontkit(fontkit);
    const page = doc.addPage([612, 792]), hel = await doc.embedFont(StandardFonts.Helvetica);
    const secret = await doc.embedFont(readFileSync('public/fonts/NotoSans_400Regular.ttf'), { subset: true });
    page.drawText('Keep ', { x: 40, y: 700, size: 12, font: hel });
    const x0 = 40 + hel.widthOfTextAtSize('Keep ', 12);
    page.drawText('Zeltrax', { x: x0, y: 700, size: 12, font: secret });
    /* (Helvetica is used on a second page too, which is not marked) */
    doc.addPage([612, 792]).drawText('Other page', { x: 40, y: 700, size: 12, font: hel });
    const bytes = await doc.save();
    const res = await redact(nodeRenderer(), bytes, new Map([[0, [{ x: x0 - 0.5, y: 792 - 700 - 11, w: secret.widthOfTextAtSize('Zeltrax', 12) + 1, h: 16 }]]]), false, []);
    expect(res.passed).toBe(true);
    const back = await PDFDocument.load(res.out);
    let noto = 0, cmap = 0;
    for (const [, o] of back.context.enumerateIndirectObjects()) {
      if (o instanceof PDFDict && /NotoSans/.test(o.get(PDFName.of('BaseFont'))?.toString() ?? '')) noto++;
      if (o instanceof PDFRawStream && /beginbfchar|beginbfrange/.test(dec(o))) cmap++;
      if (o instanceof PDFRawStream && o.dict.get(PDFName.of('Length1'))) noto++;
    }
    expect(noto).toBe(0);
    expect(cmap).toBe(0);
    /* the kept words still draw in their font, on both pages */
    for (const i of [0, 1]) expect((back.getPage(i).node.Resources()!.lookup(PDFName.of('Font')) as PDFDict).values().map(v => (back.context.lookup(v as never) as PDFDict).get(PDFName.of('BaseFont'))?.toString())).toContain('/Helvetica');
    expect(await allStreams(res.out)).toMatch(/4b656570/i);
  }, 120_000);
});

describe('the words taken out, looked for in the rest of the file (S-03)', () => {
  /* "Keep Jane Roe" on page 1, the mark drawn by hand over "Jane Roe" */
  async function marked(more: (doc: PDFDocument, font: Awaited<ReturnType<PDFDocument['embedFont']>>) => void) {
    const doc = await PDFDocument.create(), page = doc.addPage([612, 792]), font = await doc.embedFont(StandardFonts.Helvetica);
    page.drawText('Keep ', { x: 40, y: 700, size: 12, font });
    const x0 = 40 + font.widthOfTextAtSize('Keep ', 12);
    page.drawText('Jane Roe', { x: x0, y: 700, size: 12, font });
    more(doc, font);
    const res = await redact(nodeRenderer(), await doc.save(), new Map([[0, [{ x: x0 - 0.5, y: 792 - 700 - 11, w: font.widthOfTextAtSize('Jane Roe', 12) + 1, h: 16 }]]]), false, []);
    return { res, text: res.checks.map(r => r.join(' | ')).join('\n') };
  }

  it('takes the words out of the properties, bookmarks and comments too, as Mark all does, says so, and passes', async () => {
    const { res, text } = await marked(doc => {
      doc.setTitle('Jane Roe'); doc.setSubject('About Jane Roe'); doc.setAuthor('Jane Roe'); doc.setProducer('Jane Roe Writer');
      const note = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [10, 10, 30, 30], Contents: PDFString.of('ask Jane Roe') }));
      doc.addPage([612, 792]).node.set(PDFName.of('Annots'), doc.context.obj([note]));
    });
    expect(res.passed).toBe(true);
    expect(text).toMatch(/document properties, comments \| Gone: replaced by a black bar/);
    const back = await PDFDocument.load(res.out, { updateMetadata: false });
    for (const v of [back.getTitle(), back.getSubject(), back.getAuthor(), back.getProducer()]) expect(v).not.toMatch(/Jane|Roe/);
  }, 120_000);

  it('does not fail on a word that is also one of the PDF\'s own names (Length, Filter, Subtype, Metadata)', async () => {
    for (const word of ['Length', 'Filter', 'Subtype', 'Metadata']) {
      const doc = await PDFDocument.create(), page = doc.addPage([612, 792]), font = await doc.embedFont(StandardFonts.Helvetica);
      page.drawText('Keep ', { x: 40, y: 700, size: 12, font });
      const x0 = 40 + font.widthOfTextAtSize('Keep ', 12);
      page.drawText(word, { x: x0, y: 700, size: 12, font });
      const x = '<?xpacket begin=""?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:MetadataDate="2026-12-12"><xmp:Subtype>a</xmp:Subtype></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>';
      doc.catalog.set(PDFName.of('Metadata'), doc.context.register(doc.context.stream(x, { Type: 'Metadata', Subtype: 'XML' })));
      const res = await redact(nodeRenderer(), await doc.save(), new Map([[0, [{ x: x0 - 0.5, y: 792 - 700 - 11, w: font.widthOfTextAtSize(word, 12) + 1, h: 16 }]]]), false, []);
      expect(res.checks.map(r => r.join(' | ')).join('\n')).not.toMatch(/FAILED/);
      expect(res.passed).toBe(true);
    }
  }, 120_000);

  it('fails when the words are still in the file where no one sees them', async () => {
    const { res, text } = await marked(doc => { doc.catalog.set(PDFName.of('PieceInfo'), doc.context.obj({ Note: PDFString.of('call Jane Roe') })); });
    expect(res.passed).toBe(false);
    expect(text).toMatch(/Rest of the file \| Jane Roe \| FAILED/);
  }, 120_000);

  it('says so, and passes, when the words are still shown on a page where they were not marked', async () => {
    const { res, text } = await marked((doc, font) => { doc.addPage([612, 792]).drawText('Jane Roe again', { x: 40, y: 700, size: 12, font }); });
    expect(res.passed).toBe(true);
    expect(text).toMatch(/Rest of the file \| Jane Roe \| Also on page 2, not marked/);
  }, 120_000);

  it('passes with nothing left anywhere', async () => {
    const { res, text } = await marked(doc => { doc.setTitle('Report'); });
    expect(res.passed).toBe(true);
    expect(text).not.toMatch(/Rest of the file|FAILED/);
  }, 120_000);
});

describe('what the redaction dialogs say (S-17)', () => {
  it('promises only what the check proves', () => {
    const src = readFileSync('src/workspaces/redact.ts', 'utf8');
    /* (PDFBrick writes the whole file again: there are no earlier versions in it; a failed check is not always text) */
    expect(src).not.toMatch(/earlier versions|like anyone receiving it would|found text that was not removed/);
    expect(src).toContain('found nothing left of what was removed');
  });
});
