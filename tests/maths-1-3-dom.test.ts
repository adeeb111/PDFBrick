// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ unsavedElsewhere: new Set(), studioUnsaved: { of: () => false }, state: { prefs: {} }, refresh: () => undefined }));
vi.mock('../src/project/project', () => ({ currentProject: () => null, keepWorkbook: () => undefined, noteShift: () => undefined, forgetShifts: () => undefined, usesOf: () => [] }));
import { openSheet, artCells } from '../src/office/sheet';
import { newSheet } from '../src/office/sheet-io';
import { bookCalc } from '../src/office/book-calc';
import { chartSpecFromXml, chartFromXml } from '../src/office/chart';

/** What the bar under the grid says of A1 and the n cells under it. */
const status = (cells: Record<string, string>, more: object, n: number) => {
  const s = newSheet('Sheet1'); for (const [k, v] of Object.entries(cells)) s.cells.set(k, v); Object.assign(s, more);
  openSheet(undefined, { id: `W${n}${Math.random()}`, name: 'Book', book: [s] } as never);
  const el = [...document.querySelectorAll<HTMLElement>('.sheetapp')].at(-1)!, grid = el.querySelector<HTMLElement>('.grid')!;
  Object.defineProperty(grid, 'clientWidth', { value: 900 }); Object.defineProperty(grid, 'clientHeight', { value: 500 });
  const press = (k: string, shiftKey = false) => grid.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true }));
  press('ArrowRight'); press('ArrowLeft'); for (let i = 0; i < n; i++) press('ArrowDown', true);
  const out = el.querySelector('.sstat')!.textContent; el.remove(); return out;
};
describe('the bar under the grid', () => {
  it('counts what a formula spills', () => { expect(status({ '0,0': '=SEQUENCE(5)' }, {}, 4)).toBe('Count 5 · Sum 15 · Average 3'); });
  it('leaves out rows a filter or a person hid', () => {
    const v = { '0,0': 'v', '1,0': '10', '2,0': '20', '3,0': '30', '4,0': '40' };
    expect(status(v, { filter: { ref: 'A1:A5', cols: [{ c: 0, vals: ['10', '40'] }] }, hiddenRows: [2, 3] }, 2)).toBe('Count 3 · Sum 50 · Average 25');
    expect(status(v, {}, 4)).toBe('Count 5 · Sum 100 · Average 25');
  });
});

const C = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
const num = (tag: string, vs: number[], f = '', code = 'General') => `<c:${tag}><c:numRef>${f ? `<c:f>${f}</c:f>` : ''}<c:numCache><c:formatCode>${code}</c:formatCode><c:ptCount val="${vs.length}"/>${vs.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numCache></c:numRef></c:${tag}>`;
const chart = (kind: string, head: string, sers: string[]) => `<c:chartSpace xmlns:c="${C}"><c:chart><c:plotArea><c:${kind}>${head}${sers.map((s, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${s}</c:ser>`).join('')}</c:${kind}></c:plotArea></c:chart></c:chartSpace>`;
describe('charts of an Office file', () => {
  const cat = num('cat', [46023, 46054], '', 'yyyy\\-mm\\-dd');
  it('dates along the bottom read as dates in slides and documents', () => {
    expect(chartSpecFromXml(chart('lineChart', '<c:grouping val="standard"/>', [cat + num('val', [1, 2])]))!.data.labels).toEqual(['2026-01-01', '2026-02-01']);
    expect(chartSpecFromXml(chart('lineChart', '<c:grouping val="standard"/>', [num('cat', [2024, 2025]) + num('val', [1, 2])]))!.data.labels).toEqual(['2024', '2025']);
  });
  it('and in a workbook, as the cells show them; the values stay numbers', () => {
    const s = newSheet('S'); ['=DATE(2026,1,1)', '=DATE(2026,2,1)'].forEach((v, i) => { s.cells.set(`${i},0`, v); s.styles.set(`${i},0`, { fmt: 'date' }); s.cells.set(`${i},1`, `${i + 1}.125`); s.styles.set(`${i},1`, { fmt: 'currency' }); });
    const calc = bookCalc(() => [s]), x = chart('lineChart', '<c:grouping val="standard"/>', [num('cat', [46023, 46054], 'S!$A$1:$A$2') + num('val', [1, 2], 'S!$B$1:$B$2')]);
    expect(chartSpecFromXml(x, (f, names) => artCells([s], calc, f, 'S', names))!.data).toMatchObject({ labels: ['2026-01-01', '2026-02-01'], series: [{ values: [1.125, 2.125] }] });
  });
  it('stacked and 100% kinds are read as such and marked as kinds not written here', () => {
    const two = [cat + num('val', [30, 10]), cat + num('val', [70, 30])];
    const read = (kind: string, head: string) => { const s = chartSpecFromXml(chart(kind, head, two))!; return [s.type, s.opts?.stack, s.was]; };
    expect(read('barChart', '<c:barDir val="col"/><c:grouping val="percentStacked"/>')).toEqual(['stacked', 'share', 'other']);
    expect(read('barChart', '<c:barDir val="bar"/><c:grouping val="stacked"/>')).toEqual(['hbar', 'sum', 'other']);
    expect(read('areaChart', '<c:grouping val="stacked"/>')).toEqual(['area', 'sum', 'other']);
    expect(read('lineChart', '<c:grouping val="percentStacked"/>')).toEqual(['line', 'share', 'other']);
    expect(read('barChart', '<c:barDir val="col"/><c:grouping val="stacked"/>')).toEqual(['stacked', undefined, undefined]);
    expect(read('barChart', '<c:barDir val="col"/><c:grouping val="clustered"/>')).toEqual(['bar', undefined, undefined]);
    expect(chartFromXml(chart('barChart', '<c:barDir val="col"/><c:grouping val="percentStacked"/>', two), 400, 300)).toContain('>100%<');
  });
});
