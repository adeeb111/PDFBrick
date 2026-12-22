import { describe, it, expect, vi, afterEach } from 'vitest';
import { PDFDocument, PDFName, PDFNumber } from 'pdf-lib';
import { show, dataText } from '../src/office/formula';
import { bookCalc, gridsOf, shownText } from '../src/office/book-calc';
import { newSheet, type Sheet } from '../src/office/sheet-io';
import { formulaOf, calculate } from '../src/agent/calc';
import { appFromCells } from '../src/apps/from-sheet';
import { compute, evaluate as evalApp, parse as parseApp } from '../src/apps/runtime.js';
import { fieldData } from '../src/viz/data';
import { vizSvg, short } from '../src/viz/render';
import { guessType } from '../src/database/model';
import { chartSvg, type ChartData } from '../src/office/chart';
import { layoutSheets, LABELS } from '../src/app/print-layout';
import { stoicLine } from '../src/agent/stoic';
import { pivotGrid } from '../src/office/sheet-pivot';
import { analyse } from '../src/office/dashboard-data';
import { cfLooks, readRules, rulesXml, cleanRule, type CfRule } from '../src/office/sheet-cf';
import { parseXml } from '../src/formats/xmlite';
import { parse, evaluate } from '../src/forms/expr';
import { run as crop } from '../src/tools/edit/crop';
import { setLang } from '../src/i18n/i18n';

/** A sheet from rows of what is typed in. */
const sheetOf = (rows: string[][], name = 'S'): Sheet => { const s = newSheet(name); rows.forEach((r, i) => r.forEach((v, j) => { if (v) s.cells.set(`${i},${j}`, v); })); return s; };

describe('dates and times', () => {
  it('24 steps of an hour end on the next day', () => {
    const s = sheetOf([['2026-01-01 00:00'], ...Array.from({ length: 48 }, (_, i) => [`=A${i + 1}+1/24`])]);
    for (let r = 0; r <= 48; r++) s.styles.set(`${r},0`, { fmt: 'date' });
    const calc = bookCalc(() => [s]);
    expect([23, 24, 25, 48].map(r => shownText(calc, s, r, 0))).toEqual(['2026-01-01 23:00', '2026-01-02', '2026-01-02 01:00', '2026-01-03']);
    expect(show(46023.99999, 'date')).toBe('2026-01-01 23:59:59');
    expect(show(2_958_465.9999999, 'date')).toBe('#####');
  });
});

describe('sums in the chat', () => {
  const ask = (q: string) => { const f = formulaOf(q); return f && calculate(f); };
  it('reads mixed fractions and grouped numbers, and nothing else side by side', () => {
    expect(ask('2 1/2 + 1')).toBe('3.5');
    expect(ask('what is 2 1/2 * 4')).toBe('10');
    expect(ask('10 - 1 3/4')).toBe('8.25');
    expect(ask('100 000 / 4')).toBe('25000');
    expect(ask('1 234 567 + 1')).toBe('1234568');
    expect(ask('10 / 4 * 2')).toBe('5');
    expect(ask('12 3 + 4')).toBeNull();
  });
});

describe('an app from cells', () => {
  const run = (rows: string[][]) => {
    let n = 0;
    const { app, unknown } = appFromCells({ raw: (r, c) => rows[r]?.[c] ?? '', range: { r1: 0, c1: 0, r2: rows.length - 1, c2: rows[0].length - 1 }, title: 'T' }, () => `b${n++}`);
    return { unknown, shown: Object.values(compute(app, {}, {}).shown) };
  };
  const items = (f: string, gap = '4') => [['Item', 'Qty', 'Price'], ['a', '2', '10'], ['b', '3', '20'], ['c', gap, '30'], ['Total', f, '']];
  it('SUMPRODUCT multiplies row by row', () => {
    expect(run(items('=SUMPRODUCT(B2:B4,C2:C4)'))).toEqual({ unknown: [], shown: [200] });
    expect(run(items('=ROUND(SUMPRODUCT(B2:B4, C2:C4)*1.1, 2)', '')).shown).toEqual([88]);
    expect(run(items('=SUMPRODUCT(B2:B4)')).shown).toEqual([9]);
  });
  it('a sum over whole ranges it cannot write out is said, never a wrong number', () => {
    for (const f of ['=SUMPRODUCT(B2:B4,C2:C3)', '=SUMPRODUCT((B2:B4>2)*C2:C4)', '=SUM(B2:B4*C2:C4)']) expect(run(items(f))).toEqual({ unknown: [f], shown: ['#ERR'] });
    expect(run(items('=SUM(B2:B4)*2+MAX(C2:C4)')).shown).toEqual([48]);
  });
});

const texts = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(m => m[1]);
describe('charts from chosen columns', () => {
  const grid = [['Year', 'Sales', 'Cost'], ['2023', '10', '4'], ['2024', '20', '5'], ['2025', '30', '6'], ['', '', '']];
  it('a column of years is the labels, not a series, and its first row the names', async () => {
    expect(fieldData('bar', grid, { label: 0, values: [1] })).toEqual({ labels: ['2023', '2024', '2025'], series: [{ name: 'Sales', values: [10, 20, 30] }] });
    expect(fieldData('pie', grid, { label: 0, value: 2 }).series).toEqual([{ name: 'Cost', values: [4, 5, 6] }]);
    expect(fieldData('scatter', grid, { x: 1, values: [2] }).series.map(s => s.values)).toEqual([[10, 20, 30], [4, 5, 6]]);
    expect(fieldData('histogram', grid, { value: 1 }).series[0].values).toEqual([10, 20, 30]);
    const { svg } = await vizSvg('bar', grid, { label: 0, values: [1] }, '', 500, 300);
    expect(texts(svg)).toEqual(expect.arrayContaining(['2023', '2024', '2025', '30']));
    expect(texts(svg)).not.toContain('2.5k');
  });
  it('small numbers keep digits that count', () => {
    expect([0.004, 0.0123, 0.25, 1.234, 0, 12500].map(short)).toEqual(['0.004', '0.012', '0.25', '1.23', '0', '12.5k']);
  });
});

describe('numbers handed to Database and Visualization Studio', () => {
  afterEach(() => setLang('en'));
  const s = sheetOf([['Item', 'Cost', 'Rate', 'Day'], ['a', '=1/8', '=1/800', '=DATE(2026,1,5)'], ['b', '1234.5', '0.5', '2026-02-01']]);
  for (const r of [1, 2]) { s.styles.set(`${r},1`, { fmt: 'currency' }); s.styles.set(`${r},2`, { fmt: 'percent' }); s.styles.set(`${r},3`, { fmt: 'date' }); }
  it('all the decimals, the same in every language, and the columns keep their kinds', async () => {
    for (const l of ['en', 'fr', 'ar', 'bn'] as const) {
      await setLang(l);
      expect(gridsOf([s], undefined, dataText)[0].rows).toEqual([['Item', 'Cost', 'Rate', 'Day'], ['a', '$0.125', '0.125%', '2026-01-05'], ['b', '$1,234.50', '50%', '2026-02-01']]);
    }
    expect(guessType(['$0.125', '$1,234.50'])).toBe('money');
    expect(guessType([dataText(1 / 3, 'currency'), '$2.00'])).toBe('money');
    expect([dataText(0.1 + 0.2, 'number'), dataText(-5, 'currency'), dataText('x', 'currency')]).toEqual(['0.30', '-$5.00', 'x']);
  });
  it('what people read (Collect) is as it was', () => { expect(gridsOf([s])[0].rows[1]).toEqual(['a', '$0.13', '0.13%', '2026-01-05']); });
});

describe('print', () => {
  it('every label sheet fits its paper', () => {
    const P = { letter: [612, 792], a4: [595.28, 841.89] } as Record<string, number[]>;
    for (const [k, l] of Object.entries(LABELS)) {
      expect(l.left + (l.cols - 1) * l.dx + l.w, k).toBeLessThanOrEqual(P[l.paper][0] + 0.5);
      expect(l.top + (l.rows - 1) * l.dy + l.h, k).toBeLessThanOrEqual(P[l.paper][1] + 0.5);
    }
  });
  it('the name badges sit 2.5 in apart, the same room at top and bottom', () => {
    const l = Object.values(LABELS).find(x => x.name.startsWith('Name badge'))!; expect(l.dy).toBe(180);
    expect(Math.abs(l.top - (792 - l.top - 3 * l.dy - l.h))).toBeLessThan(0.1);
  });
  it('a contact sheet holds what its name says', () => {
    const sizes = Array.from({ length: 17 }, () => ({ w: 612, h: 792 }));
    expect(layoutSheets(sizes, sizes.map((_, i) => i), { handling: 'photo', photo: 'contact', paper: 'letter' } as never).map(s => s.cells.length)).toEqual([16, 1]);
  });
});

describe('today', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  it('is the day here, not in London', async () => {
    const { todayHere } = await import('../src/core/today');
    const evening = { getFullYear: () => 2026, getMonth: () => 2, getDate: () => 10, toISOString: () => '2026-03-11T01:30:00.000Z' } as Date;
    expect(todayHere(evening)).toBe('2026-03-10');
    const kept: Record<string, string> = {}; vi.stubGlobal('localStorage', { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => { kept[k] = v; } });
    expect(stoicLine('stress', evening)).toBeTruthy(); expect(Object.values(kept)[0]).toContain('2026-03-10');
  });
});

describe('charts stacked in Excel', () => {
  const d: ChartData = { labels: ['a', 'b'], series: [{ name: 'x', values: [30, 10] }, { name: 'y', values: [70, 30] }] };
  const ticksOf = (svg: string) => texts(svg).filter(x => /^[\d.]+%?$/.test(x)).map(parseFloat);
  it('shares end at 100%', () => { for (const k of ['stacked', 'hbar', 'area', 'line'] as const) { const x = chartSvg(k, d, '', 400, 300, { stack: 'share' }); expect(Math.max(...ticksOf(x)), k).toBe(100); expect(x).toContain('100%'); } });
  it('bars, areas and lines go on top of one another', () => { for (const k of ['hbar', 'area', 'line'] as const) { expect(Math.max(...ticksOf(chartSvg(k, d, '', 400, 300, { stack: 'sum' }))), k).toBe(100); expect(Math.max(...ticksOf(chartSvg(k, d, '', 400, 300))), k).toBe(80); } });
});

describe('pivot tables, dashboards and rules', () => {
  it('two items that never meet leave the cell empty', () => {
    const src = [['R', 'C', 'V'], ['r1', 'c1', 5], ['r2', 'c2', 7]];
    for (const fn of ['sum', 'average', 'count', 'max'] as const) {
      const g = pivotGrid({ name: 'P', ref: 'A3', rows: ['R'], cols: ['C'], values: [{ field: 'V', fn, name: 'v' }] }, src, { total: 'T', blank: 'b' }) as unknown[][];
      expect([g[1][2], g[2][1]], fn).toEqual([null, null]); expect(g[3][3], fn).not.toBeNull();
    }
  });
  it('an average is of the numbers there are; rows without a date or a category are said', () => {
    const d = analyse([['Item', 'Qty'], ['a', '10'], ['b', '20'], ['c', '30'], ['d', 'n/a']], false);
    expect('kpis' in d && d.kpis[2].value).toBe(20);
    const e = analyse([['Date', 'City', 'Qty'], ['2026-02-01', 'X', '10'], ['', 'X', '20'], ['2026-03-01', '', '30'], ['2026-03-02', 'Y', '5'], ['2026-03-03', 'Y', '1']], false);
    if (!('kpis' in e)) throw new Error(e.error);
    expect(e.noDate ?? 0).toBe(1);
    expect(e.byCat).toMatchObject({ labels: ['X', '(blank)', 'Y'], values: [30, 30, 6] });
  });
  const look = (rules: CfRule[], vs: number[]) => cfLooks(rules, vs.map((_, i) => `${i},0`), r => vs[r], f => Number(f));
  it('rules compare to 15 digits', () => {
    const r = (op: CfRule['op']): CfRule[] => [{ ref: 'A1', type: 'cellIs', op, f: ['0.3'], look: { b: true } }];
    expect((['equal', 'greaterThanOrEqual', 'lessThanOrEqual', 'greaterThan', 'notEqual'] as const).map(op => look(r(op), [0.1 + 0.2]).size)).toEqual([1, 1, 1, 0, 0]);
  });
  const xml = (inner: string) => readRules(parseXml(`<worksheet><conditionalFormatting sqref="A1:A3">${inner}</conditionalFormatting></worksheet>`).kids[0], [], () => 'FF0000');
  it('a data bar keeps ends of its own, drawn and saved', () => {
    const { rules, other } = xml('<cfRule type="dataBar" priority="1"><dataBar><cfvo type="num" val="0"/><cfvo type="num" val="100"/><color rgb="FFFF0000"/></dataBar></cfRule>');
    expect(other).toBe(0);
    expect([...look(rules, [20, 50, 120]).values()].map(x => x.bar)).toEqual([0.2, 0.5, 1]);
    expect(rulesXml(rules, [])).toContain('<cfvo type="num" val="0"/><cfvo type="num" val="100"/>');
    expect(cleanRule(JSON.parse(JSON.stringify(rules[0])))).toEqual(rules[0]);
  });
  it('a rule it cannot work out is counted, not drawn as another one', () => {
    expect(xml('<cfRule type="aboveAverage" priority="1" stdDev="1"/>')).toEqual({ rules: [], other: 1 });
    expect(xml('<cfRule type="colorScale" priority="1"><colorScale><cfvo type="formula" val="$C$1"/><cfvo type="max"/><color rgb="FFFF0000"/><color rgb="FF00FF00"/></colorScale></cfRule>')).toEqual({ rules: [], other: 1 });
  });
});

describe('formulas in forms and apps', () => {
  const form = (f: string) => evaluate(parse(f), () => '');
  it('forms work out as Excel does', () => {
    expect(['2^3^2', '-2^2', 'PRODUCT(5, x)', 'PRODUCT(x)', '0.1+0.2=0.3', '0.1+0.2>0.3', '0.1+0.2<=0.3'].map(form)).toEqual([64, 4, 5, 0, 1, 0, 1]);
  });
  it('apps compare to 15 digits', () => {
    expect(['0.1+0.2=0.3', '0.1+0.2>0.3', '0.1+0.2<=0.3', '0.1+0.2<>0.3', '1<2'].map(f => evalApp(parseApp(f), {}))).toEqual([true, false, true, false, true]);
  });
  it('an acre is the international one', () => { expect(calculate(formulaOf('1 acre in m2')!)).toMatch(/^4[, ]?046\.856/); });
});

describe('crop', () => {
  it('margins are millimetres on a page that counts in bigger units too', async () => {
    for (const unit of [1, 2]) {
      const d = await PDFDocument.create(), p = d.addPage([612, 792]); p.node.set(PDFName.of('UserUnit'), PDFNumber.of(unit));
      let bytes = await d.save(); const rev = () => ({ bytes, pageCount: 1 });
      await crop({ controller: { current: rev, get: rev, activeId: 'a', apply: async (_: unknown, o: { run: (b: Uint8Array) => Promise<Uint8Array> }) => { bytes = await o.run(bytes); } }, activeDoc: 'a', docId: 'a', active: () => 'a', form: async () => ({ mode: 'manual', top: 10, bottom: 20, left: 5, right: 15, pages: '', pad: 0 }), toast: () => {} } as never);
      const b = (await PDFDocument.load(bytes)).getPage(0).getCropBox();
      expect((792 - b.height) * unit * 25.4 / 72).toBeCloseTo(30, 3); expect((612 - b.width) * unit * 25.4 / 72).toBeCloseTo(20, 3);
    }
  });
});

describe('amounts in other currencies', () => {
  it('reach Database and Studio with their own sign, not $', async () => {
    const { dataText } = await import('../src/office/formula'), { gridsOf } = await import('../src/office/book-calc'), { num } = await import('../src/viz/data');
    expect(['EUR', 'GBP', undefined, 'SEK'].map(c => dataText(1250.5, 'currency', c))).toEqual(['€1,250.50', '£1,250.50', '$1,250.50', 'SEK 1,250.50']);
    for (const c of ['EUR', 'SEK', 'CHF', 'JPY']) expect(num(dataText(-0.125, 'currency', c))).toBe(-0.125);
    const sheet = { name: 'S', cells: new Map<string, unknown>([['0,0', 'Price'], ['1,0', '12.5']]), styles: new Map([['1,0', { fmt: 'currency', cur: 'EUR' }]]), widths: new Map() };
    expect(gridsOf([sheet as never], undefined, dataText)[0].rows).toEqual([['Price'], ['€12.50']]);
  });
});
