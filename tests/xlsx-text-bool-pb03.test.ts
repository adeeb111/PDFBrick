// Review PB-03: TRUE and FALSE typed into a cell formatted as Text are saved as text, and come back as text; elsewhere
// they are Excel booleans as before.
import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { readXlsx, writeXlsx, newSheet, key } from '../src/office/sheet-io';

describe('TRUE / FALSE in a Text cell (PB-03)', () => {
  it('is written as text, and reads back as the same text', () => {
    const s = newSheet('Sheet1');
    s.cells.set(key(0, 0), 'TRUE'); s.styles.set(key(0, 0), { fmt: 'text' });
    s.cells.set(key(1, 0), 'FALSE');
    const bytes = writeXlsx([s], 'T');
    const xml = strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']);
    expect(xml).toMatch(/<c r="A1"[^>]*t="inlineStr"><is><t[^>]*>TRUE<\/t>/);
    expect(xml).toMatch(/<c r="A2"[^>]*t="b"><v>0<\/v>/);
    const back = readXlsx(bytes)[0];
    expect(back.cells.get(key(0, 0))).toBe('TRUE');
  });
});
