/* Redaction leaves nothing of what was under the marks: the gap where letters went keeps only its whole width (S-02). */
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream, StandardFonts, decodePDFRawStream } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { redact } from '../src/secure/redact';
import { redactPageText } from '../src/secure/redact-text';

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
