// @vitest-environment happy-dom
// A chart that came with an Excel file keeps the values of its last save inside it: shown here, it follows its cells.
import { describe, it, expect, vi } from 'vitest';
import { chartSpecFromXml, chartRefs } from '../src/office/chart';
import { newSheet } from '../src/office/sheet-io';
import { bookCalc } from '../src/office/book-calc';

/* the sheet window needs none of the PDF engine */
vi.mock('../src/app/state', () => ({ unsavedElsewhere: new Set(), studioUnsaved: { of: () => false }, state: { prefs: {} }, refresh: () => undefined }));
vi.mock('../src/project/project', () => ({ currentProject: () => null, keepWorkbook: () => undefined, noteShift: () => undefined, forgetShifts: () => undefined, usesOf: () => [] }));

const cache = (kind: string, f: string, v: (string | number)[]) => `<c:${kind}Ref><c:f>${f}</c:f><c:${kind}Cache><c:ptCount val="${v.length}"/>${v.map((x, i) => `<c:pt idx="${i}"><c:v>${x}</c:v></c:pt>`).join('')}</c:${kind}Cache></c:${kind}Ref>`;
const chart = (val: string) => `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart><c:plotArea><c:barChart><c:barDir val="col"/><c:ser><c:tx>${cache('str', 'S!$B$1', ['Qty'])}</c:tx><c:cat>${cache('str', 'S!$A$2:$A$4', ['a', 'b', 'c'])}</c:cat><c:val>${cache('num', val, [1, 2, 3])}</c:val></c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>`;

describe('a chart from the file', () => {
  it('shows the numbers its cells have now, without hidden rows, and its own when the cells cannot be told', async () => {
    const { artCells } = await import('../src/office/sheet');
    const s = newSheet('S'); [['', 'Qty'], ['a', '1'], ['b', '100'], ['c', '=B2+B3']].forEach((r, i) => r.forEach((v, j) => v && s.cells.set(`${i},${j}`, v)));
    const calc = bookCalc(() => [s]), read = (val: string) => chartSpecFromXml(chart(val), f => artCells([s], calc, f, 'S'))!.data;
    expect(read('S!$B$2:$B$4').series).toEqual([{ name: 'Qty', values: [1, 100, 101] }]);
    /* a range that runs on past the last number does not add empty bars */
    expect(read('S!$B$2:$B$40').series[0].values).toEqual([1, 100, 101]);
    s.cells.set('0,1', 'Pieces'); s.hiddenRows = [2]; calc.reset();
    expect(read('S!$B$2:$B$4')).toMatchObject({ labels: ['a', 'c'], series: [{ name: 'Pieces', values: [1, 101] }] });
    delete s.hiddenRows; s.cells.set('2,1', '=NOTHERE(1)'); calc.reset();
    expect(read('S!$B$2:$B$4').series[0].values).toEqual([1, 2, 3]);
    expect(read('[1]Other!$B$2:$B$4').series[0].values).toEqual([1, 2, 3]);
    /* and with no workbook round it (a slide, a document) it shows its own */
    expect(chartSpecFromXml(chart('S!$B$2:$B$4'))!.data.series[0].values).toEqual([1, 2, 3]);
    expect(chartRefs(chart("'A &amp; B'!$B$2:$B$4"))).toEqual(['S!$B$1', 'S!$A$2:$A$4', "'A & B'!$B$2:$B$4"]);
  }, 60_000);
});
