// @vitest-environment happy-dom
import { it, expect } from 'vitest';
import { buildXlsx, tableRows, cellTexts } from '../src/rebuild/xlsx';
import { readXlsx, key } from '../src/office/sheet-io';

it("a Write table saved as Excel keeps a cell's lines apart and leaves out words deleted with tracking on", () => {
  const html = '<table><tr><td><p>Line one</p><p>Line two</p></td><td>Kept <del data-rev="1">gone</del><ins data-rev="1">new</ins></td></tr>'
    + '<tr><td><ul><li>first</li><li>second</li></ul></td><td>a<br>b</td></tr></table>';
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  cellTexts(d.body);
  const rows = tableRows(d.querySelector('table')!);
  expect(rows).toEqual([['Line one\nLine two', 'Kept new'], ['first\nsecond', 'a\nb']]);
  const s = readXlsx(buildXlsx([{ name: 'Table 1', rows }], 't'))[0];
  expect(s.cells.get(key(0, 0))).toBe('Line one\nLine two');
  expect(s.cells.get(key(0, 1))).toBe('Kept new');
});
