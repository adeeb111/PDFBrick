/* A dot is a decimal sign where the column or the axis shows it, and a number written out reads back as itself (1.3). */
import { it, expect } from 'vitest';
import { clean, rawText, retype, tableFrom, type Base, type Field } from '../src/database/model';
import { csvOf } from '../src/database/csv';
import { readChart, type Shape, type Word } from '../src/inspect/chart-data';

const base = (grid: string[][]): Base => ({ v: 1, id: 'b', name: 'B', tables: [tableFrom('Fuel', grid)], updated: 0 } as unknown as Base);
const column = (b: Base, i = 0) => b.tables[0].rows.map(r => r.v[b.tables[0].fields[i].id]);

it('three decimals in euros keep their value through a CSV and a change of field type', () => {
  const b = base([['Price'], ['12.50 €']]), t = b.tables[0], f = t.fields[0];
  t.rows[0].v[f.id] = 1.659;
  expect([f.unit, rawText(f, 1.659), rawText(f, 12.5), rawText(f, 1234)]).toEqual(['EUR', '1.6590 EUR', '12.5 EUR', '1234 EUR']);
  expect(csvOf(t, b)).toContain('1.6590 EUR');
  const nf: Field = { ...f, type: 'number' }; retype(b, t, f, nf);
  expect(column(b)).toEqual([1.659]);
});
it('a column that writes decimals with a dot is read so all through', () => {
  expect(column(base([['Price'], ['0.899 €'], ['1.659 €'], ['1.712 €']]))).toEqual([0.899, 1.659, 1.712]);
  expect(column(base([['Price'], ['1.234 €'], ['2.500 €'], ['950 €']]))).toEqual([1234, 2500, 950]);
  expect(column(base([['Price'], ['1.234 €'], ['12,50 €']]))).toEqual([1234, 12.5]);
});
it('text made numbers, by tidying or by the field\'s type, is read as a column too', () => {
  const words = () => { const b = base([['Price'], ['a']]), t = b.tables[0], f = t.fields[0]; f.type = 'text'; t.rows = ['0.899 €', '1.659 €', 'see 1.659 €'].map((x, i) => ({ id: `r${i}`, v: { [f.id]: x } })); return { b, t, f }; };
  const one = words(); expect(column(clean(one.b, one.t.id, one.f.id, 'numbers').base)).toEqual([0.899, 1.659, 'see 1.659 €']);
  const two = words(); retype(two.b, two.t, two.f, { ...two.f, type: 'money' }); expect(column(two.b)).toEqual([0.899, 1.659, 'see 1.659 €']);
});
it('an axis from €0.500 to €1.500 is read in euros, one in thousands in thousands', () => {
  const word = (text: string, x: number, y: number, w = 20, h = 8): Word => ({ text, x, y, w, h });
  const bar = (x: number, h: number): Shape => ({ kind: 'box', color: '#4472c4', box: { x, y: 100, w: 30, h } });
  const read = (axis: string[]) => { const r = readChart([bar(100, 100), bar(160, 200), bar(220, 300)], [...axis.map((x, i) => word(x, 40, 96 + i * 100)), word('A', 105, 85), word('B', 165, 85), word('C', 225, 85)], { w: 612, h: 792 }); return r.ok ? r.series[0].values : r.why; };
  expect(read(['€0.000', '€0.500', '€1.000', '€1.500'])).toEqual([0.5, 1, 1.5]);
  expect(read(['€0', '€1.000', '€2.000', '€3.000'])).toEqual([1000, 2000, 3000]);
});
