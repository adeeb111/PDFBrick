// @vitest-environment happy-dom
// Round 2 of the 1.1 hunt: charts and maps, Draw, pivot tables, Collect, the document check and references.
import { describe, it, expect, vi } from 'vitest';

vi.hoisted(() => { (globalThis as { Worker?: unknown }).Worker ??= class { postMessage() {} addEventListener() {} terminate() {} }; });
import { PDFDocument } from 'pdf-lib';
import { vizSvg, squarify } from '../src/viz/render';
import { inside } from '../src/viz/geo';
import { chartSvg } from '../src/office/chart';
import { numOf } from '../src/office/chart-from-file';
import { toCsv, toDoc, toSlide } from '../src/draw/sketch-out';
import type { Piece } from '../src/draw/sketch';
import { crosses, toPrims } from '../src/draw/display';
import { saveDrawingsOp } from '../src/draw/pdf';
import { emptyPage, type DBox, type DInk } from '../src/draw/model';
import { elbowRoute } from '../src/draw/geometry';
import { eraseStroke, scaleWords } from '../src/draw/features';
import { arrange } from '../src/office/slide-items';
import { setBoxWords } from '../src/office/smartart';
import { structured } from '../src/office/sheet-table';
import { pivotGrid, type Pivot } from '../src/office/sheet-pivot';
import { onPage } from '../src/capture/studio';
import { harvest, table } from '../src/inspect/collect';
import { consistency } from '../src/inspect/consistency';
import { parseBib, writeBib } from '../src/research/bibtex';

describe('charts and maps', () => {
  it('a chain of thousands of flows is drawn; a loop is still left out', async () => {
    const rows = Array.from({ length: 4000 }, (_, i) => [`s${i}`, `s${i + 1}`, '1']);
    const r = await vizSvg('sankey', [['From', 'To', 'Amount'], ...rows], { from: 0, to: 1, value: 2 }, '', 900, 400, {}); expect(r.svg).toContain('s0 → s1');
    const l = await vizSvg('sankey', [['From', 'To', 'Amount'], ['a', 'b', '1'], ['b', 'c', '1'], ['c', 'a', '1']], { from: 0, to: 1, value: 2 }, '', 900, 400, {}); expect(l.notes.join()).toMatch(/1 flow back/);
  });
  it('what is left out of a box plot or error bars is said', async () => {
    const rows = Array.from({ length: 70 }, (_, i) => [`g${i}`, String(i + 1), '1']);
    expect((await vizSvg('box', [['G', 'V', 'E'], ...rows], { group: 0, value: 1 }, '', 900, 400, {})).notes.join()).toContain('40 of 70');
    expect((await vizSvg('errorbar', [['G', 'V', 'E'], ...rows], { label: 0, value: 1, error: 2 }, '', 900, 400, {})).notes.join()).toContain('60 of 70');
  });
  it('a treemap with no room has no broken sizes', () => {
    for (const b of [{ x: 0, y: 0, w: 0, h: 50 }, { x: 0, y: 0, w: 50, h: 50 }]) for (const r of squarify([3, 2, 1, 0], b)) expect(Object.values(r).every(Number.isFinite)).toBe(true);
  });
  it('a label is inside its shape, also a crescent', () => {
    expect(inside([[0, 0], [10, 0], [10, 10], [0, 10]])).toEqual([5, 5]);
    /* a C, open on the right: the middle of its area is in the opening */
    const [x, y] = inside([[0, 0], [10, 0], [10, 2], [2, 2], [2, 8], [10, 8], [10, 10], [0, 10]]); expect(x < 2 || y < 2 || y > 8).toBe(true);
  });
  it('a pie of zeros says so; 1.23E-10 is a number', () => {
    expect(chartSvg('pie', { labels: ['a', 'b'], series: [{ name: 's', values: [0, 0] }] }, '', 400, 300)).toContain('No value above zero');
    expect([numOf('1.23E-10'), numOf('1.5E+15'), numOf('E5'), numOf('12%')]).toEqual([1.23e-10, 1.5e15, null, 12]);
  });
});

describe('Draw', () => {
  const grid = (rows: string[][], plain = false): Piece => ({ id: 't', kind: 'table', x: 0, y: 0, w: 200, h: 60, rows, ...(plain ? { plain } : {}), from: ['t'] });
  const box = (id: string, x: number, y: number): DBox => ({ id, shape: 'box', text: '', x, y, w: 60, h: 30 });
  it('a drawn table keeps its cells, and its first row as it was', () => {
    const tb = toSlide([grid([['a'], ['b', 'c']], true)], s => s).tables[0]; expect(tb.rows).toEqual([['a', ''], ['b', 'c']]); expect(tb.cols).toHaveLength(2); expect(tb.header).toBe(false);
    expect(toDoc([grid([['a'], ['b']], true)], s => s)).not.toContain('<th'); expect(toDoc([grid([['a'], ['b']])], s => s)).toContain('<th');
  });
  it('words that act as a formula stay words, numbers stay numbers', () => { expect(toCsv([grid([[' =2+2', '-5', '-x', '+3.2%']])])).toBe('"\' =2+2",-5,"\'-x",+3.2%\r\n'); });
  it('a damaged picture is left out of the saved page, and a full page is saved', async () => {
    const doc = await PDFDocument.create(); doc.addPage([600, 400]);
    const p = emptyPage(); p.pics.push({ id: 'P1', x: 0, y: 0, w: 10, h: 10, src: 'data:image/png;base64,@@@' });
    for (let i = 0; i < 15000; i++) p.boxes.push(box(`B${i}`, 50, 50));
    expect((await saveDrawingsOp(new Map([[0, p]]), 'flatten').run(await doc.save())).length).toBeGreaterThan(1000);
  }, 60000);
  it('a line sees a thin box in its way', () => { expect(crosses({ x: 0, y: 0 }, { x: 900, y: 0 }, { left: 401, right: 403, top: -5, bottom: 5 })).toBe(true); expect(crosses({ x: 0, y: 0 }, { x: 900, y: 0 }, { left: 401, right: 403, top: 1, bottom: 5 })).toBe(false); });
  it('a right-angle line between boxes on top of each other, and an eraser of no size', () => {
    const r = elbowRoute({ ...box('a', 50, 50), w: 0.1, h: 0.1 }, { ...box('b', 50, 50), w: 0.1, h: 0.1 }, {} as never, []); expect(Number.isFinite(r.mid.x)).toBe(true);
    expect(eraseStroke({ id: 'K', col: '#000000', kind: 'pen', pts: [[0, 0, 1], [100, 0, 1]] } as DInk, { x: 50, y: 0 }, 0)).toHaveLength(2);
  });
  it('a line break in a cell is a space', () => {
    const p = emptyPage(); p.tables.push({ id: 'T', x: 0, y: 0, cols: [200], rows: [['one\ntwo']], header: false });
    expect(toPrims(p, { notes: true, drawing: true }).some(q => q.t === 'text' && q.s === 'one two')).toBe(true);
  });
  it('a text box made larger has larger words', () => {
    const h = scaleWords('<p style="font-size:20px">a</p><p>b <span style="font-size:10px">c</span></p>', 2);
    expect(h).toMatch(/font-size: ?40px/); expect(h).toMatch(/font-size: ?22px/); expect(h).toMatch(/font-size: ?20px/);
  });
  it('screenshots all fit on the page they open on', () => {
    for (const n of [1, 2, 5, 12]) for (const r of onPage(Array.from({ length: n }, (_, i) => ({ w: 1920, h: i % 2 ? 1080 : 2400 })), 842, 595)) { expect(Math.abs(r.x) <= 421 && r.x + r.w <= 421 && r.y >= -297.5 && r.y + r.h <= 297.5).toBe(true); expect(r.w).toBeGreaterThan(20); }
  });
});

describe('slides and sheets', () => {
  it('a group with a locked item is not split by Align', () => {
    const p = emptyPage(); const at = (id: string, x: number, lock = false) => p.pics.push({ id, x, y: 0, w: 10, h: 10, src: '', ...(lock ? { lock } : {}) });
    at('a', 100); at('b', 200, true); at('c', 50); p.groups = [{ items: ['a', 'b'] }];
    arrange(p, ['a', 'c'], 'right', { w: 960, h: 540 }); expect(p.pics.find(x => x.id === 'a')!.x).toBe(100);
  });
  it('a size keeps its unit when words are made to fit', () => { expect(setBoxWords('<p style="font-size:12pt">Hi</p>', ['Much longer words than there were'])).toMatch(/font-size: ?\d+pt/); });
  it('a table named in another script, and one with no rows yet', () => {
    const cells: Record<string, string> = { '0,0': 'Amount' }, cell = (_s: string, r: number, c: number) => cells[`${r},${c}`] ?? '';
    const at = (ref: string) => [{ sheet: 'S', t: { name: '表1', ref } }] as never;
    expect(structured('SUM(表1[Amount])', at('A1:A3'), { sheet: 'S', r: 9, c: 5 }, cell)).toBe('SUM($A$2:$A$3)');
    expect(structured('SUM(表1[Amount])', at('A1:A1'), { sheet: 'S', r: 9, c: 5 }, cell)).toBe('SUM($A$2)');
  });
  it('a large source is worked out at once', () => {
    const src = [['K', 'C', 'V'], ...Array.from({ length: 30000 }, (_, i) => [`k${i % 1000}`, `c${i % 30}`, 1])];
    const g = pivotGrid({ name: 'P', ref: 'A1', rows: ['K'], cols: ['C'], values: [{ field: 'V', fn: 'sum', name: 'Sum' }] } as unknown as Pivot, src as never, { total: 'Total', blank: '(blank)' }) as unknown[][];
    expect(g).toHaveLength(1002); expect(g[1001].at(-1)).toBe(30000); expect(g[1].at(-1)).toBe(30);
  }, 8000);
});

describe('Collect, Check and references', () => {
  it('years down the side, and every list of a file', () => {
    const t = (rows: string[][]) => ({ rows, page: 1 });
    const h = harvest({ id: '1', name: 'a', paras: [], tables: [t([['Year', 'Country'], ['2020', 'Chad'], ['2021', 'Peru']]), t([['Year', 'Country'], ['2022', 'Mali'], ['2023', 'Laos']])] });
    expect(h.lists).toHaveLength(2); expect(table([h], h.lists[0].keys).map(r => [...r.values.values()].join())).toEqual(['2020,Chad', '2021,Peru', '2022,Mali', '2023,Laos']);
  });
  it('a sentence about a table is not its caption', () => {
    const page = (...x: string[]) => ({ paras: x.map(text => ({ text, heading: false })), tables: [] });
    expect(consistency([page('Table 1: Sales', 'Table 3 shows the totals.')]).findings).toMatchObject([{ id: 'label', label: 'Table 3' }]);
    expect(consistency([page('Table 1: Sales', 'Table 3 Totals by year', 'As Table 3 shows, they rose.')]).findings).toEqual([]);
  });
  it('a value never closed does not take the entries after it', () => {
    const b = parseBib('@article{a, title = {One {never closed,\n year = {2020}\n}\n@book{b, title = {Two}, year = 2021}\n@misc{c, title = "Three,\n year = 2022\n}');
    expect(b.map(e => e.key)).toEqual(['a', 'b', 'c']); expect(b[0].fields.year).toBe('2020'); expect(b[1].fields.title).toBe('Two');
  });
  it('a backslash is written so LaTeX reads it', () => { expect(writeBib([{ tag: 'x', kind: 'book', title: 'a\\b {c} & d', author: '' } as never])).toContain('a\\textbackslash{}b c \\& d'); });
});
