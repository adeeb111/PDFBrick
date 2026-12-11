// Backlog round 3 (secure group): decoding that must not leave text half read: a font map giving half a surrogate
// pair (T109-4), and a signature's name read from a file that cannot be parsed (T101-4).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument, PDFName, PDFDict, StandardFonts } from 'pdf-lib';

describe('a font map that gives half a surrogate pair (T109-4)', () => {
  it('the letter reads as the replacement character, not a lone surrogate', async () => {
    const { readPage, useWasm } = await import('../src/engine/text-read');
    useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));
    const d = await PDFDocument.create(), p = d.addPage([300, 300]), f = await d.embedFont(StandardFonts.Helvetica);
    p.drawText('AB', { x: 20, y: 200, size: 24, font: f });
    const cmap = '/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /X def 1 begincodespacerange <00> <FF> endcodespacerange 1 beginbfchar <41> <D800> endbfchar endcmap CMapName currentdict /CMap defineresource pop end end';
    const d2 = await PDFDocument.load(await d.save()), fonts = d2.getPage(0).node.Resources()!.lookup(PDFName.of('Font'), PDFDict);
    const font = fonts.lookup(fonts.keys()[0], PDFDict);
    font.set(PDFName.of('ToUnicode'), d2.context.register(d2.context.stream(cmap)));
    const r = await readPage({ id: 1, key: 'surrogate', bytes: await d2.save(), page: 0 });
    const us = r.page!.chars.map(c => c.u);
    expect(us.some(u => u >= 0xd800 && u <= 0xdfff)).toBe(false);
  });
});

describe('a signature read from a file that cannot be parsed (T101-4)', () => {
  it('its name keeps no escapes as typed', async () => {
    const { checkSignatures } = await import('../src/secure/sign-pdf');
    const pad = (n: number) => String(n).padStart(8, '0');
    const head = 'not a pdf\n<< /Type /Sig /Name (Signed\\nby\\040Adeeb\\(Jr\\)) /Reason (OK\\tFine) /Contents ';
    const hex = '<00>';
    const build = (r1: number, r2: number, r3: number) => `${head}${hex} /ByteRange [0 ${pad(r1)} ${pad(r2)} ${pad(r3)}] >>\n`;
    const r1 = head.length, r2 = r1 + hex.length, total = build(0, 0, 0).length;
    const text = build(r1, r2, total - r2);
    const out = await checkSignatures(Uint8Array.from(text, c => c.charCodeAt(0)));
    expect(out.length).toBe(1);
    expect(out[0].name).toBe('Signed\nby Adeeb(Jr)');
    expect(out[0].reason).toBe('OK\tFine');
  });
});
