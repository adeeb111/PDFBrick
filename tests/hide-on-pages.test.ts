/* Page pictures for an AI app while the person hides words from AI. */
import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { coverWords, greyPictures, otherWays } from '../src/office/hide-on-pages';
import type { Renderer } from '../src/engine/pdfium';

type Any = { [k: string]: (...a: unknown[]) => { toPromise(): Promise<never> } };
function renderer(): Renderer {
  const open = new Map<string, Uint8Array>(), r = nodeRenderer() as unknown as Renderer, on = <T>(k: string, f: (e: Any, d: { pages: unknown[] }) => Promise<T>) => r.withDoc(open.get(k)!, f as never) as Promise<T>;
  return Object.assign(r, { sync: async (k: string, _n: number, b: Uint8Array) => { open.set(k, b); }, close: async (k: string) => { open.delete(k); }, pageText: (k: string, i: number) => on<string>(k, (e, d) => e.extractText(d, [i]).toPromise()), search: (k: string, s: string) => on(k, async (e, d) => ((await e.searchAllPages(d, s, { flags: [] }).toPromise()) as { results: never[] }).results) }) as Renderer;
}
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
async function pdf(...pages: ((p: PDFPage, f: PDFFont, d: PDFDocument) => void | Promise<void>)[]) { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (const draw of pages) await draw(d.addPage([612, 792]), f, d); return d.save(); }
const say = (s: string) => (p: PDFPage, f: PDFFont) => p.drawText(s, { x: 50, y: 700, size: 12, font: f });

describe('page pictures while words are hidden from AI', () => {
  it('a word is covered where it stands, and only there', async () => {
    const r = await coverWords(await pdf(say('Pay Acme Ltd today'), say('Nothing here')), ['Acme'], true, renderer()), b = r.boxes.get(0)!;
    expect(b).toHaveLength(1); expect(b[0].x).toBeGreaterThan(68); expect(b[0].x + b[0].w).toBeLessThan(115); expect(b[0].y).toBeGreaterThan(75); expect(b[0].y + b[0].h).toBeLessThan(105); expect(r.boxes.has(1)).toBe(false); expect(r.never.size).toBe(0);
  });
  it('a word written another way is noticed, so that page is not shown', () => {
    expect(otherWays('Pay Acme Ltd', 'Acme')).toBe(false); expect(otherWays('Zoe\u0308 Smith', 'Zo\u00eb Smith')).toBe(true); expect(otherWays('Pay Ac\u00adme Ltd', 'Acme')).toBe(true); expect(otherWays('Northern-\nLights', 'Northern Lights')).toBe(true); expect(otherWays('final offer', 'Alo')).toBe(false);
  });
  it('a picture is a grey box, since nothing here can read what it shows', async () => {
    const r = await greyPictures(await pdf(async (p, _f, d) => p.drawImage(await d.embedPng(PNG), { x: 0, y: 0, width: 300, height: 300 }))), d = await PDFDocument.load(r.bytes), im = [...d.context.enumerateIndirectObjects()].map(x => x[1]).filter((o): o is PDFRawStream => o instanceof PDFRawStream && o.dict.lookup(PDFName.of('Subtype')) === PDFName.of('Image'));
    expect(r.n).toBeGreaterThan(0); expect(im.every(o => o.contents.length === 3)).toBe(true);
  });
  it('a scanned page of a PDF, and one with a picture written into the page itself, are not shown', async () => {
    const scan = await pdf(async (p, _f, d) => p.drawImage(await d.embedPng(PNG), { x: 0, y: 0, width: 612, height: 792 })); expect([...(await coverWords(scan, ['Acme'], false, renderer())).never]).toEqual([0]);
    const inline = await pdf((p, _f, d) => { p.node.set(PDFName.of('Contents'), d.context.register(d.context.stream('q 100 0 0 100 50 50 cm BI /W 1 /H 1 /CS /G /BPC 8 ID \u0001 EI Q'))); }); expect([...(await coverWords(inline, ['Acme'], true, renderer())).never]).toEqual([0]);
  });
});
