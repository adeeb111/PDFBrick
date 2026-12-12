// @vitest-environment happy-dom
// A formula's text answer is written into the .xlsx with its control characters and carriage returns, as typed text is.
import { it, expect } from 'vitest';
import { strFromU8 } from 'fflate';
import { safeUnzip, parseSafeXml } from '../src/formats/zip';
import { readXlsx, writeXlsx, newSheet, key } from '../src/office/sheet-io';

it('a formula answer with a control character or a carriage return is written as Excel writes it', () => {
  const s = newSheet('S');
  s.cells.set(key(0, 0), '=A2');
  s.cells.set(key(2, 0), '=A4');
  const answers: Record<number, unknown> = { 0: 'ctl\u0001x', 2: 'line\r\nbreak _x0041_' };
  const bytes = writeXlsx([s], 't', (_s, r) => answers[r]), xml = strFromU8(safeUnzip(bytes)['xl/worksheets/sheet1.xml']);
  parseSafeXml(xml);
  expect(xml).toContain('<v>ctl_x0001_x</v>');
  expect(xml).toContain('<v>line_x000D_\nbreak _x005F_x0041_</v>');
});

it('a saved text answer shown as it was (a formula on another workbook) is read back with those characters', () => {
  const s = newSheet('S');
  s.cells.set(key(0, 0), '=[1]Rates!B2');
  const back = readXlsx(writeXlsx([s], 't', () => 'a\u0001b\r\nc _x0041_'))[0];
  expect(back.cells.get(key(0, 0))).toBe('a\u0001b\r\nc _x0041_');
});
