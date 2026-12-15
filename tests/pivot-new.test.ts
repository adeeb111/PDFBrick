// @vitest-environment happy-dom
/* 1.1: a pivot table made in Sheets is saved as Excel's own (its definition and cache), in a new file and into the
   file it came from, and is read back as a pivot table. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { readXlsx, writeXlsx, newSheet, key } from '../src/office/sheet-io';
import { mergeXlsx } from '../src/office/package';
import { pivotXml, type Pivot } from '../src/office/sheet-pivot';

const data = () => {
  const s = newSheet('Sales');
  [['Region', 'Item', 'Amount'], ['East', 'Pen', '10'], ['West', 'Pad', '20'], ['East', 'Pad', '5'], ['North', 'Pen', '7']].forEach((row, r) => row.forEach((v, c) => s.cells.set(key(r, c), v)));
  return s;
};
const pivot = (): Pivot => ({ name: 'PivotTable1', ref: 'A3:B7', source: { sheet: 'Sales', ref: 'A1:C5' }, rows: ['Region'], cols: [], values: [{ field: 'Amount', fn: 'sum', name: 'Sum of Amount' }] });
const s = (b: Uint8Array, n: string) => { const p = safeUnzip(b)[n]; return p ? strFromU8(p) : ''; };

describe('a pivot table made here', () => {
  it('is written as Excel writes one', () => {
    const made = pivotXml(pivot(), [['Region', 'Item', 'Amount'], ['East', 'Pen', 10], ['West', 'Pad', 20], ['East', 'Pad', 5], ['North', 'Pen', 7]], 1)!;
    expect(made.cache).toMatch(/refreshOnLoad="1" saveData="0"/);
    expect(made.cache).toContain('<worksheetSource ref="A1:C5" sheet="Sales"/>');
    expect(made.cache).toContain('<sharedItems count="3"><s v="East"/><s v="North"/><s v="West"/></sharedItems>');
    expect(made.table).toContain('<rowFields count="1"><field x="0"/></rowFields>');
    expect(made.table).toContain('<rowItems count="4"><i><x/></i><i><x v="1"/></i><i><x v="2"/></i><i t="grand"><x/></i></rowItems>');
    expect(made.table).toContain('<dataField name="Sum of Amount" fld="2" baseField="0" baseItem="0"/>');
    const cnt = pivotXml({ ...pivot(), cols: ['Item'], values: [{ field: 'Amount', fn: 'count', name: 'Count of Amount' }] }, [['Region', 'Item', 'Amount'], ['East', 'Pen', 10], ['West', 'Pad', 20]], 2)!;
    expect(cnt.table).toContain('subtotal="count"'); expect(cnt.table).toContain('<colFields count="1"><field x="1"/></colFields>'); expect(cnt.table).toMatch(/firstDataRow="2"/);
  });
  it('a new workbook: saved with it, and read back', () => {
    const p = newSheet('Pivot1'); p.pivots = [pivot()];
    const b = writeXlsx([data(), p], 'x');
    expect(s(b, 'xl/workbook.xml')).toMatch(/<calcPr[^>]*\/><pivotCaches><pivotCache cacheId="1" r:id="rIdPc1"\/><\/pivotCaches><\/workbook>/);
    expect(s(b, '[Content_Types].xml')).toContain('pivotCacheDefinition+xml');
    const back = readXlsx(b)[1].pivots![0];
    expect(back.rows).toEqual(['Region']); expect(back.values[0].field).toBe('Amount'); expect(back.part).toBeTruthy();
  });
  it('saved into the file it came from: its parts, the sheet\'s and the workbook\'s links, no cache id taken twice', () => {
    const o = new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-corpus/pivot.xlsx')));
    const book = readXlsx(o), first = book[0];
    const p = newSheet('Pivot9'); p.pivots = [{ ...pivot(), name: 'PivotTable9', source: { sheet: first.name, ref: 'A1:C3' }, rows: [String(first.cells.get(key(0, 0)))], values: [{ field: String(first.cells.get(key(0, 2))), fn: 'sum', name: 'Sum' }] }];
    book.push(p);
    const merged = mergeXlsx(o, writeXlsx(book, 'x'), book);
    const wb = s(merged, 'xl/workbook.xml'), ids = [...wb.matchAll(/cacheId="(\d+)"/g)].map(m => m[1]);
    expect(new Set(ids).size).toBe(ids.length); expect(ids.length).toBe(readXlsx(o).flatMap(x => x.pivots ?? []).length + 1);
    const again = readXlsx(merged);
    expect(again.find(x => x.name === 'Pivot9')!.pivots![0].name).toBe('PivotTable9');
    /* every relationship points at a part that is there */
    const z = safeUnzip(merged);
    for (const n of Object.keys(z).filter(k => k.endsWith('.rels'))) for (const m of strFromU8(z[n]).matchAll(/Target="([^"]+)"[^>]*?(TargetMode="External")?\/>/g)) {
      if (m[2]) continue; const from = n === '_rels/.rels' ? '' : n.replace(/_rels\/([^/]+)\.rels$/, '$1'); const out = from.split('/').slice(0, -1); for (const q of m[1].split('/')) { if (q === '..') out.pop(); else if (q !== '.') out.push(q); }
      expect(z[m[1].startsWith('/') ? m[1].slice(1) : out.join('/')], `${n} → ${m[1]}`).toBeDefined();
    }
  });
});
