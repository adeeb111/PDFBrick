import { describe, it, expect } from 'vitest';
import { Calc, show } from '../src/office/formula';
import { newSheet, key, writeXlsx, readXlsx } from '../src/office/sheet-io';
import { unzipSync, strFromU8 } from 'fflate';

/* OFFICE-5: a leading apostrophe only marks text; it is neither shown nor saved */
describe('leading apostrophe', () => {
  const s = newSheet('S');
  const typed = ["'=not formula", "'-5", "'007", "'TRUE"];
  typed.forEach((v, i) => s.cells.set(key(i, 0), v));
  s.cells.set(key(4, 0), "'=text in a Text cell"); s.styles.set(key(4, 0), { fmt: 'text' });
  const calc = new Calc({ raw: (_s, r, c) => s.cells.get(key(r, c)) ?? '', sheets: () => ['S'], text: (_s, r, c) => s.styles.get(key(r, c))?.fmt === 'text' });
  it('is not shown, and the rest is text', () => {
    expect([0, 1, 2, 3, 4].map(r => calc.value('S', r, 0))).toEqual(['=not formula', '-5', '007', 'TRUE', '=text in a Text cell']);
    expect(show(calc.value('S', 1, 0))).toBe('-5');
  });
  it('is not saved, and the value is saved as text', () => {
    const bytes = writeXlsx([s], 't', (_s, r, c) => calc.value('S', r, c));
    const xml = strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']);
    expect(xml).not.toContain("'");
    for (const v of ['=not formula', '-5', '007', 'TRUE']) expect(xml).toContain(`t="inlineStr"><is><t xml:space="preserve">${v}</t>`);
    expect(xml).not.toContain('<f>');
    const back = readXlsx(bytes)[0];
    expect(back.styles.get(key(0, 0))?.fmt).toBe('text');
    expect(back.styles.get(key(1, 0))?.fmt).toBe('text');
  });
});
