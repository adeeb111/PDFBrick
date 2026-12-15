// @vitest-environment happy-dom
import { it, expect } from 'vitest';
import { strFromU8 } from 'fflate';
import { safeUnzip, parseSafeXml } from '../src/formats/zip';
import { readXlsx, writeXlsx, newSheet, key } from '../src/office/sheet-io';

it('a cell with a control character or a carriage return comes back from Excel as it was', () => {
  const s = newSheet('S');
  const vals = ['ctl\u0001x', 'line\r\nbreak', 'bell\u0007 and tab\t', '_x0041_ literal', 'plain'];
  vals.forEach((v, r) => s.cells.set(key(r, 0), v));
  const bytes = writeXlsx([s], 't'), xml = strFromU8(safeUnzip(bytes)['xl/worksheets/sheet1.xml']);
  parseSafeXml(xml);
  expect(xml).toContain('ctl_x0001_x');
  expect(xml).toContain('line_x000D_\nbreak');
  const back = readXlsx(bytes)[0];
  vals.forEach((v, r) => expect(back.cells.get(key(r, 0))).toBe(v));
});
