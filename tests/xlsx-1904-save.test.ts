import { it, expect } from 'vitest';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { readXlsx, writeXlsx, newSheet, key } from '../src/office/sheet-io';
import { mergeXlsx } from '../src/office/package';

const edit = (b: Uint8Array, ch: Record<string, (s: string) => string>) => { const z = safeUnzip(b); for (const [k, f] of Object.entries(ch)) z[k] = strToU8(f(strFromU8(z[k]))); return zipSync(z); };

/** A workbook in the 1904 date system (an old Mac one) with 2024-01-01 in A1 and A2. */
function mac() {
  const s = newSheet('S');
  for (const r of [0, 1]) { s.cells.set(key(r, 0), '45292'); s.styles.set(key(r, 0), { fmt: 'date' }); }
  s.cells.set(key(0, 1), '5000');
  return edit(writeXlsx([s], 't'), { 'xl/workbook.xml': w => w.replace(/<workbook\b([^>]*)>/, '<workbook$1><workbookPr date1904="1"/>'), 'xl/worksheets/sheet1.xml': x => x.replace(/<v>45292<\/v>/g, `<v>${45292 - 1462}</v>`) });
}

it('a date changed or added in a 1904 workbook is saved back on the same day', () => {
  const o = mac(), b = readXlsx(o);
  expect(b[0].cells.get(key(0, 0))).toBe('45292');
  b[0].cells.set(key(1, 0), '45293');
  b[0].cells.set(key(2, 0), '45294'); b[0].styles.set(key(2, 0), { fmt: 'date' });
  b[0].cells.set(key(0, 1), '6000');
  const m = mergeXlsx(o, writeXlsx(b, 't'), b);
  expect(strFromU8(safeUnzip(m)['xl/workbook.xml'])).toMatch(/date1904="1"/);
  const back = readXlsx(m)[0];
  expect(back.cells.get(key(0, 0))).toBe('45292');
  expect(back.cells.get(key(1, 0))).toBe('45293');
  expect(back.cells.get(key(2, 0))).toBe('45294');
  /* a number that is no date is not moved */
  expect(back.cells.get(key(0, 1))).toBe('6000');
});

it('a new sheet added to a 1904 workbook keeps its dates too', () => {
  const o = mac(), b = readXlsx(o), s = newSheet('New');
  s.cells.set(key(0, 0), '45300'); s.styles.set(key(0, 0), { fmt: 'date' });
  b.push(s);
  const back = readXlsx(mergeXlsx(o, writeXlsx(b, 't'), b));
  expect(back[1].cells.get(key(0, 0))).toBe('45300');
});
