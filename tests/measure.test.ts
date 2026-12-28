// Text widths without the PDF library (src/draw/measure.ts) are the PDF library's own, letter for letter.
import { expect, it } from 'vitest';
import { StandardFontEmbedder, StandardFonts } from 'pdf-lib';
import { textWidth, useMeasure } from '../src/draw/measure';

it('the widths are those the PDF is written with', () => {
  for (const bold of [false, true]) {
    const f = StandardFontEmbedder.for((bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica) as never); let n = 0;
    for (let c = 32; c < 0x2200; c++) { const s = String.fromCharCode(c); let w: number; try { w = f.widthOfTextAtSize(s, 1); } catch { continue; } n++; expect(textWidth(s, 1, bold), `U+${c.toString(16)}`).toBeCloseTo(w, 9); }
    expect(n).toBeGreaterThan(200);
  }
  expect(textWidth('漢', 10)).toBe(10); expect(textWidth('আ', 10)).toBe(6);
  useMeasure(t => t.length); expect(textWidth('abc', 99)).toBe(3); useMeasure(); expect(textWidth('a', 1, false)).toBeCloseTo(0.556, 9);
});
