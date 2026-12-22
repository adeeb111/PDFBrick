/* Rebuild (PDF to Word, PowerPoint, Excel, Markdown) on real PDFs made here, read by the real page engine and letter by
   letter as the app reads them (text-chars.ts; the app reads in a worker, here in the test itself). */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
vi.mock('../src/engine/text-chars', async orig => {
  const m = await orig<typeof import('../src/engine/text-chars')>();
  const { readPage, useWasm } = await import('../src/engine/text-read');
  useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));
  return { ...m, charRunsOf: async (key: string, bytes: Uint8Array, page: number, stand?: boolean) => { const r = await readPage({ id: 1, key, bytes, page } as never); return r.page ? m.runsFrom(r.page, r.fonts, key, bytes, page, stand) : null; } };
});
import { PDFDocument, StandardFonts, degrees, PDFName, PDFString } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { extract, type Table, type Para } from '../src/rebuild/extract';
import { toMarkdown } from '../src/rebuild/markdown';
import { buildDocx } from '../src/rebuild/docx';
import { buildPptx } from '../src/rebuild/pptx';
import { unzipSync, strFromU8 } from 'fflate';

const R = nodeRenderer();
const read = async (bytes: Uint8Array) => extract(R, bytes, { pictures: false, pageImages: false });
async function grid(rows: string[][], dx: number) {
  const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), p = pdf.addPage([612, 792]);
  rows.forEach((r, ri) => r.forEach((c, ci) => p.drawText(c, { x: 72 + ci * dx, y: 700 - ri * 20, size: 10, font: f })));
  return pdf.save();
}

describe('Rebuild on real PDFs', () => {
  it('a table of four columns with longer cells is one table, not two columns of running text', async () => {
    const rows = [['Name', 'Department', 'City', 'Salary'], ...Array.from({ length: 8 }, (_, i) => [`Person Number ${i}`, `Engineering Dept ${i}`, 'Ottawa Ontario', `${50000 + i * 1000}`])];
    const d = await read(await grid(rows, 130));
    expect(d.pages[0].blocks.map(b => b.kind)).toEqual(['table']);
    expect((d.pages[0].blocks[0] as Table).rows).toEqual(rows);
  });

  it('two columns whose first lines differ by a fraction of a point read as one paragraph each', async () => {
    const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), b = await pdf.embedFont(StandardFonts.HelveticaBold), p = pdf.addPage([612, 792]);
    p.drawText('A Title Across The Page', { x: 72, y: 720, size: 20, font: b });
    for (let i = 0; i < 12; i++) {
      p.drawText(`Left column line ${i} with some running words here`, { x: 72, y: 680 - i * 14, size: 10, font: f });
      p.drawText(`Right column line ${i} with other words in it`, { x: 320, y: 680 - i * 14 - 0.3, size: 10, font: f });
    }
    const md = toMarkdown(await read(await pdf.save())).trim().split('\n\n');
    expect(md.length).toBe(3);
    expect(md[0]).toBe('# A Title Across The Page');
    expect(md[1]).toBe(Array.from({ length: 12 }, (_, i) => `Left column line ${i} with some running words here`).join(' '));
    expect(md[2]).toBe(Array.from({ length: 12 }, (_, i) => `Right column line ${i} with other words in it`).join(' '));
  });

  it('a landscape page made by turning a portrait one reads its lines in order, where they show', async () => {
    const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), p = pdf.addPage([612, 792]);
    /* (drawn turned a quarter, so that with /Rotate 90 the words stand upright) */
    p.drawText('First line of a turned page', { x: 100, y: 72, size: 12, font: f, rotate: degrees(90) });
    p.drawText('Second line of a turned page', { x: 120, y: 72, size: 12, font: f, rotate: degrees(90) });
    p.drawText('Bottom right', { x: 540, y: 650, size: 12, font: f, rotate: degrees(90) });
    p.setRotation(degrees(90));
    const d = await read(await pdf.save()), [a, b] = d.pages[0].blocks as Para[];
    expect([d.pages[0].w, d.pages[0].h]).toEqual([792, 612]);
    expect(a.spans.map(s => s.text).join('')).toBe('First line of a turned page Second line of a turned page');
    expect(a.x).toBeLessThan(100);
    expect(a.y).toBeLessThan(120);
    expect(b.spans.map(s => s.text).join('')).toBe('Bottom right');
    expect(b.x).toBeGreaterThan(600);
    expect(b.y).toBeGreaterThan(500);
  });

  it('an upside-down scan turned the right way up (/Rotate 180) reads its lines in order, where they show', async () => {
    const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), p = pdf.addPage([612, 792]);
    p.drawText('First line here', { x: 540, y: 100, size: 12, font: f, rotate: degrees(180) });
    p.drawText('Second line here', { x: 540, y: 120, size: 12, font: f, rotate: degrees(180) });
    p.setRotation(degrees(180));
    const b = (await read(await pdf.save())).pages[0].blocks as Para[];
    expect(b.map(q => q.spans.map(s => s.text).join(''))).toEqual(['First line here', 'Second line here']);
    expect(Math.round(b[0].x)).toBe(73);
    expect(b[0].y).toBeLessThan(100);
  });

  it.each([0, 90, 180, 270].flatMap(lie => [0, 90, 180, 270].map(rot => [lie, rot])))('words drawn turned by %i on a page with /Rotate %i (a scan on its side that OCR read) are read in order', async (lie, rot) => {
    const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), p = pdf.addPage([612, 792]), a = lie * Math.PI / 180;
    /* (a word at a time, as OCR writes them, from the top left as the words read) */
    const put = (s: string, x: number, y: number) => { for (const w of s.split(' ')) { const u = x - 200, v = -y; p.drawText(w, { x: 306 + u * Math.cos(a) - v * Math.sin(a), y: 396 + u * Math.sin(a) + v * Math.cos(a), size: 12, font: f, rotate: degrees(lie) }); x += f.widthOfTextAtSize(`${w} `, 12); } };
    put('The first paragraph explains the terms', 60, -100); put('Goods were received in good order', 60, -60); put('Payment is expected within thirty days', 60, -20);
    /* (the words of a line are not equally high: OCR writes "by" larger and lower than "the") */
    const line = ['Signed', 'by', 'the', 'warehouse', 'manager']; line.forEach((w, i) => { const s = /[gy]/.test(w) ? 15 : 10, u = 60 + i * 62 - 200, v = -40 - (s === 15 ? 1.2 : 0); p.drawText(w, { x: 306 + u * Math.cos(a) - v * Math.sin(a), y: 396 + u * Math.sin(a) + v * Math.cos(a), size: s, font: f, rotate: degrees(lie) }); });
    p.setRotation(degrees(rot));
    const d = await read(await pdf.save());
    expect(toMarkdown(d).trim().split('\n\n')).toEqual(['The first paragraph explains the terms', 'Goods were received in good order', 'Payment is expected within thirty days', 'Signed by the warehouse manager']);
    /* (a page as wide as its words read; one that was only turned in a viewer keeps the size it shows at) */
    if (lie) expect([d.pages[0].w, d.pages[0].h]).toEqual(lie % 180 ? [792, 612] : [612, 792]);
  });

  /* a web link over a stretch of a page, in the file's own space (bottom-left origin, unturned, the MediaBox's) */
  const link = (pdf: PDFDocument, p: ReturnType<PDFDocument['addPage']>, rect: number[], url: string) => {
    const a = pdf.context.register(pdf.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: rect, Border: [0, 0, 0], A: { S: 'URI', URI: PDFString.of(url) } }));
    p.node.set(PDFName.of('Annots'), pdf.context.obj([a]));
  };
  const linked = (d: Awaited<ReturnType<typeof read>>) => (d.pages[0].blocks as Para[]).flatMap(b => b.spans.filter(s => s.link).map(s => `${s.text.trim()} -> ${s.link}`));

  it('a web link on a turned page is on the words under it', async () => {
    const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), p = pdf.addPage([612, 792]);
    p.drawText('Visit the website for more', { x: 100, y: 72, size: 12, font: f, rotate: degrees(90) });
    p.drawText('A plain line with no link', { x: 300, y: 72, size: 12, font: f, rotate: degrees(90) });
    link(pdf, p, [86, 68, 103, 240], 'https://example.com/a');
    p.setRotation(degrees(90));
    expect(linked(await read(await pdf.save()))).toEqual(['Visit the website for more -> https://example.com/a']);
    /* (turned the other way, /Rotate 270, and upside down, /Rotate 180) */
    const q = await PDFDocument.create(), g = await q.embedFont(StandardFonts.Helvetica), p3 = q.addPage([612, 792]);
    p3.drawText('Visit the website for more', { x: 500, y: 720, size: 12, font: g, rotate: degrees(270) });
    p3.drawText('A plain line with no link', { x: 300, y: 720, size: 12, font: g, rotate: degrees(270) });
    link(q, p3, [497, 540, 515, 724], 'https://example.com/c');
    p3.setRotation(degrees(270));
    expect(linked(await read(await q.save()))).toEqual(['Visit the website for more -> https://example.com/c']);
    const u = await PDFDocument.create(), h = await u.embedFont(StandardFonts.Helvetica), p2 = u.addPage([612, 792]);
    p2.drawText('Visit the website for more', { x: 540, y: 100, size: 12, font: h, rotate: degrees(180) });
    p2.drawText('A plain line with no link', { x: 540, y: 300, size: 12, font: h, rotate: degrees(180) });
    link(u, p2, [380, 86, 542, 103], 'https://example.com/d');
    p2.setRotation(degrees(180));
    expect(linked(await read(await u.save()))).toEqual(['Visit the website for more -> https://example.com/d']);
  });

  it('a web link on a page whose CropBox does not start at 0,0 is on the words under it', async () => {
    const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), p = pdf.addPage([612, 792]);
    p.drawText('Linked words here', { x: 100, y: 600, size: 12, font: f });
    p.drawText('Other words lower down', { x: 100, y: 540, size: 12, font: f });
    link(pdf, p, [98, 596, 210, 612], 'https://example.com/b');
    p.setCropBox(50, 50, 512, 692);
    expect(linked(await read(await pdf.save()))).toEqual(['Linked words here -> https://example.com/b']);
  });

  it('a page turned in a viewer (its words upright unturned) still reads its lines in order', async () => {
    const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), p = pdf.addPage([612, 792]);
    p.drawText('First line', { x: 72, y: 700, size: 12, font: f });
    p.drawText('Second line', { x: 72, y: 685, size: 12, font: f });
    p.setRotation(degrees(90));
    const d = await read(await pdf.save());
    expect((d.pages[0].blocks as Para[]).map(b => b.spans.map(s => s.text).join(''))).toEqual(['First line Second line']);
  });
});

describe('a very long document', () => {
  it('makes a workbook of 130,000 rows and a Word file of 130,000 paragraphs', async () => {
    const { buildXlsx } = await import('../src/rebuild/xlsx');
    const rows = Array.from({ length: 130_000 }, (_, i) => [String(i + 1), `line ${i}`]);
    const sheet = strFromU8(unzipSync(buildXlsx([{ name: 'Text', rows }], 't'))['xl/worksheets/sheet1.xml']);
    expect(sheet).toContain('<col min="2" max="2" width="13" customWidth="1"/>');
    const para = (i: number) => ({ kind: 'para', x: 72, y: i, w: 100, h: 10, size: 10, align: 'left', heading: 0, list: false, spans: [{ text: `p${i}`, size: 10, bold: false, italic: false, color: '000000', font: 'Arial' }] });
    const d = { bodySize: 10, pages: Array.from({ length: 2600 }, (_, k) => ({ w: 612, h: 792, blocks: Array.from({ length: 50 }, (_, i) => para(k * 50 + i)) })) };
    expect(buildDocx(d as never, 'flow', 't').length).toBeGreaterThan(1000);
  }, 60_000);
});

describe('a table over a page break', () => {
  const table = (y: number, h: number, rows: string[][]) => ({ kind: 'table' as const, x: 50, y, w: 200, h, size: 10, cols: [100, 100, 100], rows });
  const page = (...blocks: unknown[]) => ({ w: 600, h: 800, blocks }) as never;
  it('its heading row, written again under a row of group headings that is not, stands once', async () => {
    const { joinTables } = await import('../src/rebuild/join');
    const [p] = joinTables([page(table(500, 280, [['', 'Sales', ''], ['Region', 'Q1', 'Q2'], ['North', '1', '2']])), page(table(40, 100, [['Region', 'Q1', 'Q2'], ['South', '3', '4']]))]) as unknown as { blocks: { rows: string[][] }[] }[];
    expect(p.blocks[0].rows).toEqual([['', 'Sales', ''], ['Region', 'Q1', 'Q2'], ['North', '1', '2'], ['South', '3', '4']]);
    /* (a row of figures like one near the top is data) */
    const [q] = joinTables([page(table(500, 280, [['Region', 'Q1', 'Q2'], ['North', '1', '2']])), page(table(40, 100, [['North', '1', '2']]))]) as unknown as { blocks: { rows: string[][] }[] }[];
    expect(q.blocks[0].rows).toEqual([['Region', 'Q1', 'Q2'], ['North', '1', '2'], ['North', '1', '2']]);
  });
});

describe('Bengali and Arabic in a PDF made by Text to PDF', () => {
  it('reads back without spaces inside the words (its grey page number "1 / 1" is not a font of spaces alone)', async () => {
    const { setSubsetWasm } = await import('../src/text/embed');
    const w = readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
    setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
    globalThis.fetch = (async (u: string) => new Response(readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
    const { textToPdf } = await import('../src/workflow/inputs');
    const d = await read(await textToPdf('mixed.txt', 'আমার সোনার বাংলা\n\nمرحبا بالعالم 2024 سنة'));
    const md = toMarkdown(d);
    expect(md).toContain('আমার সোনার বাংলা');
    expect(md).toContain('مرحبا بالعالم 2024 سنة');
    /* (the Arabic paragraph reads right to left in Word and PowerPoint, from the right; the Bengali one does not) */
    for (const mode of ['flow', 'layout'] as const) {
      const doc = strFromU8(unzipSync(buildDocx(d, mode, 't'))['word/document.xml']), paras = doc.split('<w:p>').slice(1);
      const ar = paras.find(p => p.includes('مرحبا'))!, bn = paras.find(p => p.includes('আমার'))!;
      expect(ar).toMatch(/<w:bidi\/>/);
      expect(ar).not.toMatch(/<w:jc /);
      expect(ar).toMatch(/<w:rtl\/><\/w:rPr><w:t xml:space="preserve">مرحبا/);
      expect(bn).not.toMatch(/<w:bidi\/>|<w:rtl\/>/);
    }
    const slide = strFromU8(unzipSync(buildPptx(d, 'flow', 't'))['ppt/slides/slide1.xml']);
    expect(slide.split('<p:sp>').find(p => p.includes('مرحبا'))).toMatch(/<a:pPr algn="r" rtl="1">/);
  });
});

describe('a bank statement', () => {
  /* amounts set to the right, of many lengths, under a heading of another length again, with no column lines */
  const statement = async () => {
    const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), p = pdf.addPage([612, 792]);
    const rows = [['Date', 'Description', 'Debit', 'Credit', 'Balance'], ...Array.from({ length: 16 }, (_, i) => [`2024-01-${10 + i}`, 'Rent', i % 4 === 3 ? '' : i % 2 ? '801.99' : '2,893.93', i % 4 === 3 ? '1,707.75' : '', `(${42205 + i * 7}.53)`])];
    const ends = [0, 0, 410, 475, 549];
    rows.forEach((r, ri) => r.forEach((c, ci) => { if (c) p.drawText(c, { x: ends[ci] ? ends[ci] - f.widthOfTextAtSize(c, 9) : [62, 188][ci], y: 700 - ri * 18, size: 9, font: f }); }));
    return { rows, d: await read(await pdf.save()) };
  };
  it('has the columns it shows, and none that is empty', async () => {
    const { rows, d } = await statement(), t = d.pages[0].blocks.find(b => b.kind === 'table') as Table;
    expect(t.rows).toEqual(rows);
  });
  it('gives its last column room for the longest amount in Word', async () => {
    const { d } = await statement(), t = d.pages[0].blocks.find(b => b.kind === 'table') as Table;
    const doc = strFromU8(unzipSync(buildDocx(d, 'flow', 't'))['word/document.xml']), last = Number(/<w:gridCol w:w="(\d+)"\/><\/w:tblGrid>/.exec(doc)![1]) / 20;
    expect(last - 4).toBeGreaterThanOrEqual(t.cols[t.cols.length - 1]);
  });
});
