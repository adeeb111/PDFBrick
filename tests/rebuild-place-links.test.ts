/* PDF to Word and PowerPoint keep a document's links to its own places (a contents page, "see chapter 2"): a GoTo
   action or a /Dest, by page or by name, becomes a link to a Word bookmark on the block it goes to, or a jump to the
   slide. Web links in a table's cells stay links too (T37-2). Read by the real page engine, as rebuild-real-pdf. */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
vi.mock('../src/engine/text-chars', async orig => {
  const m = await orig<typeof import('../src/engine/text-chars')>();
  const { readPage, useWasm } = await import('../src/engine/text-read');
  useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));
  return { ...m, charRunsOf: async (key: string, bytes: Uint8Array, page: number, stand?: boolean) => { const r = await readPage({ id: 1, key, bytes, page } as never); return r.page ? m.runsFrom(r.page, r.fonts, key, bytes, page, stand) : null; } };
});
import { PDFDocument, StandardFonts, PDFName, PDFString, type PDFPage } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { extract, placeOf, type Table, type Para } from '../src/rebuild/extract';
import { buildDocx } from '../src/rebuild/docx';
import { buildPptx } from '../src/rebuild/pptx';
import { toMarkdown } from '../src/rebuild/markdown';
import { unzipSync, strFromU8 } from 'fflate';

const R = nodeRenderer();
const read = async (bytes: Uint8Array) => extract(R, bytes, { pictures: false, pageImages: false });
const annot = (pdf: PDFDocument, p: PDFPage, rect: number[], more: Record<string, unknown>) => {
  const a = pdf.context.register(pdf.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: rect, Border: [0, 0, 0], ...more } as never));
  p.node.set(PDFName.of('Annots'), pdf.context.obj([a]));
};

/* a contents page whose entry links to the second chapter's heading, half way down page 2 under other text */
async function withContents(how: 'goto' | 'dest' | 'named') {
  const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), b = await pdf.embedFont(StandardFonts.HelveticaBold);
  const p1 = pdf.addPage([612, 792]), p2 = pdf.addPage([612, 792]);
  p1.drawText('Contents', { x: 72, y: 720, size: 20, font: b });
  p1.drawText('Chapter Two goes here', { x: 72, y: 680, size: 12, font: f });
  p2.drawText('The end of chapter one, a closing line of running text.', { x: 72, y: 720, size: 12, font: f });
  p2.drawText('Chapter Two', { x: 72, y: 500, size: 20, font: b });
  p2.drawText('The second chapter starts with this line.', { x: 72, y: 470, size: 12, font: f });
  const dest = pdf.context.obj([p2.ref, PDFName.of('XYZ'), 0, 525, null]);
  if (how === 'goto') annot(pdf, p1, [70, 676, 220, 694], { A: { S: 'GoTo', D: dest } });
  else if (how === 'dest') annot(pdf, p1, [70, 676, 220, 694], { Dest: dest });
  else {
    pdf.catalog.set(PDFName.of('Names'), pdf.context.obj({ Dests: { Names: [PDFString.of('chapter.2'), pdf.context.register(pdf.context.obj({ D: dest }))] } }));
    annot(pdf, p1, [70, 676, 220, 694], { A: { S: 'GoTo', D: PDFString.of('chapter.2') } });
  }
  return pdf.save();
}

const docXml = (b: Uint8Array) => strFromU8(unzipSync(b)['word/document.xml']);

describe('links to places in the document', () => {
  for (const how of ['goto', 'dest', 'named'] as const) it(`a contents entry (${how}) links to a bookmark on the heading it goes to in Word`, async () => {
    const d = await read(await withContents(how));
    const entry = (d.pages[0].blocks as Para[]).flatMap(p => p.spans).find(s => s.text.includes('Chapter Two'))!;
    expect(placeOf(entry.link)?.page).toBe(1);
    const xml = docXml(buildDocx(d, 'flow', 't'));
    const anchor = /<w:hyperlink w:anchor="([^"]+)"[^>]*>.*?Chapter Two goes here/.exec(xml)?.[1];
    expect(anchor).toBeTruthy();
    /* the bookmark is in the heading's paragraph, not the line above it on that page */
    const para = new RegExp(`<w:p>(?:(?!</w:p>).)*w:name="${anchor}"(?:(?!</w:p>).)*</w:p>`).exec(xml)?.[0] ?? '';
    expect(para).toContain('Chapter Two</w:t>');
    expect(para).not.toContain('closing line');
    /* the layout mode too */
    expect(docXml(buildDocx(d, 'layout', 't'))).toMatch(/<w:hyperlink w:anchor="_Link1"/);
    /* and Markdown, with no place to link to, keeps the words */
    expect(toMarkdown(d)).toContain('Chapter Two goes here');
    expect(toMarkdown(d)).not.toContain('](#p');
  });

  it('a contents entry jumps to the slide of its page in PowerPoint', async () => {
    const files = unzipSync(buildPptx(await read(await withContents('goto')), 'flow', 't'));
    const rels = strFromU8(files['ppt/slides/_rels/slide1.xml.rels']), slide = strFromU8(files['ppt/slides/slide1.xml']);
    const rid = /Id="([^"]+)" Type="[^"]+\/slide" Target="slide2\.xml"/.exec(rels)?.[1];
    expect(rid).toBeTruthy();
    expect(slide).toContain(`<a:hlinkClick r:id="${rid}" action="ppaction://hlinksldjump"/>`);
  });

  it('a web link in a table cell stays a link in Word and PowerPoint', async () => {
    const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), p = pdf.addPage([612, 792]);
    const rows = [['Name', 'Site', 'City'], ['Alpha', 'example.com', 'Ottawa'], ['Beta', 'plain words', 'Paris'], ['Gamma', 'more text', 'Rome']];
    rows.forEach((r, ri) => r.forEach((c, ci) => p.drawText(c, { x: 72 + ci * 150, y: 700 - ri * 20, size: 10, font: f })));
    annot(pdf, p, [220, 676, 300, 692], { A: { S: 'URI', URI: PDFString.of('https://example.com/') } });
    const d = await read(await pdf.save()), t = d.pages[0].blocks[0] as Table;
    expect(t.kind).toBe('table');
    expect(t.rows[1]).toEqual(['Alpha', 'example.com', 'Ottawa']);
    expect(t.links?.[1][1]).toEqual([{ text: 'example.com', link: 'https://example.com/' }]);
    const w = unzipSync(buildDocx(d, 'flow', 't'));
    expect(strFromU8(w['word/document.xml'])).toMatch(/<w:tc>(?:(?!<\/w:tc>).)*<w:hyperlink r:id="rIdLink1">(?:(?!<\/w:tc>).)*example\.com<\/w:t>/);
    expect(strFromU8(w['word/_rels/document.xml.rels'])).toContain('Target="https://example.com/" TargetMode="External"');
    const s = unzipSync(buildPptx(d, 'flow', 't'));
    expect(strFromU8(s['ppt/slides/_rels/slide1.xml.rels'])).toContain('Target="https://example.com/" TargetMode="External"');
    expect(strFromU8(s['ppt/slides/slide1.xml'])).toMatch(/<a:hlinkClick r:id="[^"]+"\/><\/a:rPr><a:t>example\.com<\/a:t>/);
  });
});
