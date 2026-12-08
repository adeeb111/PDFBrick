// Redact and attached files: they are not changed, so one that still holds the words fails the check, and one that cannot be read to tell is named
// in the check. And the answer of a tick box or option, which is a name, goes with the other words.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFString } from 'pdf-lib';
import { zipSync, strToU8 } from 'fflate';
import { inAttached, foundElsewhere, blankElsewhere, leftElsewhere } from '../src/secure/find-elsewhere';
import { redact } from '../src/secure/redact';
import type { Renderer } from '../src/engine/pdfium';

const docx = (w: string) => zipSync({ '[Content_Types].xml': strToU8('<Types/>'), 'word/document.xml': strToU8(`<w:document><w:p><w:r><w:t>${w}</w:t></w:r></w:p></w:document>`), 'word/media/image1.png': Uint8Array.of(0x89, 0x50, 0, 1) });
const utf16 = (s: string) => Uint8Array.from([0xff, 0xfe, ...[...s].flatMap(c => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]);
async function withFiles(files: Record<string, Uint8Array>) {
  const doc = await PDFDocument.create(); doc.addPage([600, 800]);
  for (const [n, b] of Object.entries(files)) await doc.attach(b, n);
  return doc.save();
}
const load = (b: Uint8Array) => PDFDocument.load(b, { updateMetadata: false });

describe('words in attached files', () => {
  it('found in text, UTF-16 and Office files, also split over runs; a PDF or picture is said to be unread', async () => {
    const d = await load(await withFiles({
      'a.txt': strToU8('about Jane Roe'), 'b.txt': utf16('Jane Roe'), 'c.docx': docx('Jane</w:t></w:r><w:r><w:t> Roe'), 'd.docx': docx('nobody'),
      'e.pdf': strToU8('%PDF-1.7 ...'), 'f.png': Uint8Array.of(0x89, 0x50, 0, 0, 1), 'g.txt': strToU8('fine'),
    }));
    const r = inAttached(d, ['jane roe']);
    expect(r.holding.sort()).toEqual(['a.txt', 'b.txt', 'c.docx']); expect(r.unread.sort()).toEqual(['e.pdf', 'f.png']);
    expect(inAttached(d, [])).toEqual({ holding: [], unread: [] });
  });
  it('the warning before redacting sees inside a Word file', async () => { expect(await foundElsewhere(await withFiles({ 'c.docx': docx('Jane Roe') }), 'Jane Roe')).toContain('attached files'); });
  it('the check after redacting names it', async () => {
    const fake = { withDoc: async (b: Uint8Array, fn: (e: unknown, d: unknown) => Promise<unknown>) => fn({ getPageTextRuns: () => ({ toPromise: async () => ({ runs: [] }) }), redactTextInRects: () => ({ toPromise: async () => true }), saveAsCopy: () => ({ toPromise: async () => b.slice().buffer }) }, { pages: [{ index: 0 }] }) } as unknown as Renderer;
    const go = async (files: Record<string, Uint8Array>) => redact(fake, await withFiles(files), new Map([[0, [{ x: 10, y: 10, w: 20, h: 20 }]]]), false, ['jane roe']);
    const a = await go({ 'c.docx': docx('Jane Roe') });
    expect(a.attached).toBe('holding'); expect(a.passed).toBe(false); expect(a.checks.some(r => r[1] === 'c.docx' && /STILL THERE/.test(r[2]))).toBe(true);
    expect(await go({ 'x.txt': strToU8('fine') })).toMatchObject({ attached: undefined, passed: true });
    expect(await go({ 'x.pdf': strToU8('%PDF-') })).toMatchObject({ attached: 'unread', passed: true });
  });
});

describe('a button\'s answer', () => {
  it('is renamed in the field, its box and what it draws', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context; doc.addPage();
    const on = PDFName.of('Jane Roe'), look = ctx.register(ctx.flateStream('q Q'));
    const f = ctx.obj({ FT: 'Btn', T: PDFString.of('who'), Subtype: 'Widget', AP: { N: {} } }) as PDFDict;
    f.set(PDFName.of('V'), on); f.set(PDFName.of('AS'), on); f.lookup(PDFName.of('AP'), PDFDict).lookup(PDFName.of('N'), PDFDict).set(on, look); ctx.register(f);
    expect(leftElsewhere(doc, ['jane roe'])).toBe(true);
    expect(blankElsewhere(doc, ['jane roe'])).toBe(1);
    expect(leftElsewhere(doc, ['jane roe'])).toBe(false);
    expect(f.toString()).not.toMatch(/Jane/); expect(f.get(PDFName.of('V'))).toBe(f.get(PDFName.of('AS')));
  });
});
