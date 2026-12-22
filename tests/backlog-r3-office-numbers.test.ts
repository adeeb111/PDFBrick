// Round 3 (office): numbers as people write them, in charts, the dashboard, Sheets, CSV files, forms, Database
// Studio, App Builder and Research.
import { describe, it, expect } from 'vitest';
import { chartNum, numberIn, literal, typedHere } from '../src/office/formula';
import { newSheet, key, chartXml } from '../src/office/sheet-io';
import { analyse } from '../src/office/dashboard-data';
import { decimalCommas } from '../src/office/delimited';
import { parseNum, toNum, parse, calculate } from '../src/forms/expr';
import { readNumber } from '../src/apps/runtime.js';
import { appFromCells } from '../src/apps/from-sheet';
import { quantities } from '../src/research/analyze';

describe('charts (H3-1, T52-3)', () => {
  it('read a decimal comma, a trailing minus, brackets and apostrophes', () => {
    expect(['1,5', '1.234,56', '1 234,56 €', '1,234.56-', '(1,234.56)', "1'234.56", '1,23,456.78', '12%', '1,234', '1.5'].map(chartNum))
      .toEqual([1.5, 1234.56, 1234.56, -1234.56, -1234.56, 1234.56, 123456.78, 0.12, 1234, 1.5]);
    expect(['03.04.2026', '2026-03-14', 'abc', '1-2', '5 apples'].map(chartNum)).toEqual([null, null, null, null, null]);
    expect([numberIn('1,234', true), numberIn('1.234', true)]).toEqual([1.234, 1234]);
  });
  it('write those values into a saved chart, and do not take them for headings', () => {
    const s = newSheet('S');
    [['Month', 'Net'], ['Jan', '1,5'], ['Feb', '1,234.56-'], ['Mar', '(10)']].forEach((r, i) => r.forEach((v, c) => s.cells.set(key(i, c), v)));
    s.charts = [{ id: 'C', type: 'bar', title: '', range: { r: 0, c: 0, r2: 3, c2: 1 }, x: 0, y: 0, w: 400, h: 260, opts: {} }];
    const xml = chartXml(s, s.charts[0]);
    expect([...xml.matchAll(/<c:v>([^<]*)<\/c:v>/g)].map(m => m[1])).toEqual(expect.arrayContaining(['1.5', '-1234.56', '-10']));
  });
});

describe('dashboard (H3-9, T51-7)', () => {
  const grid = (vals: string[]) => [['Item', 'Amount'], ...vals.map((v, i) => [`Item ${i % 2}`, v])];
  it('reads numbers shown with a decimal comma', () => {
    const d = analyse(grid(['1 234,5 €', '10,5 €', '2,25 €']), true);
    expect('error' in d ? d.error : d.kpis[0].value).toBe(1247.25);
  });
  it('reads accounting negatives with the minus after them', () => {
    const d = analyse(grid(['1,234-', '100', '200']), false);
    expect('error' in d ? d.error : d.kpis[0].value).toBe(-934);
  });
});

describe('Sheets (T51-4) and CSV files (T45-2)', () => {
  it('takes a trailing minus as a negative number', () => {
    expect(['1234-', '1,234.50-', '$5-', '.5-'].map(literal)).toEqual([-1234, -1234.5, -5, -0.5]);
    expect(literal('a-')).toBe('a-');
    expect(typedHere('1.234,56-', 'fr-FR')).toBe('1234.56-');
  });
  it('reads 1.000 as a thousand beside numbers with a decimal comma, not as 1', () => {
    expect(decimalCommas([['Betrag', 'Menge'], ['1.234,56', '12.500'], ['1.000', '-2.500.000'], ['7', '3']])).toEqual([['Betrag', 'Menge'], ['1234.56', '12500'], ['1000', '-2500000'], ['7', '3']]);
    /* a column with a decimal point of its own keeps it, and so does a file with no decimal comma */
    expect(decimalCommas([['1,5', '1.250', '0.125'], ['2,5', '3.5', '1.125']])).toEqual([['1.5', '1.250', '0.125'], ['2.5', '3.5', '1.125']]);
    expect(decimalCommas([['1.000', 'x']])).toEqual([['1.000', 'x']]);
    expect(decimalCommas([['1,5', '192.168.100.200'], ['2,5', '10.0.0.1']])).toEqual([['1.5', '192.168.100.200'], ['2.5', '10.0.0.1']]);
  });
  it('reads space-grouped decimal commas and South Asian grouping in ; files', () => {
    expect(decimalCommas([['1 234,56', '1 234 567,89', '1,23,456.78', '12,34,567', 'x']])).toEqual([['1234.56', '1234567.89', '123456.78', '1234567', 'x']]);
  });
});

describe('form answers and formulas (H3-13, T47-1, T51-2, T3-22, H3-26, T3-24)', () => {
  it('reads apostrophes, South Asian grouping and a trailing minus', () => {
    expect(["1'234.56", "1'234,56", '1,23,456', '1,23,456.78', '1.234-', '1,234.56-'].map(parseNum)).toEqual([1234.56, 1234.56, 123456, 123456.78, -1.234, -1234.56]);
    expect(toNum('abc')).toBe(0);
  });
  it('takes a $ before a number in a formula', () => {
    expect(calculate({ T: 'Qty * $1.13' }, { Qty: '2' }).values.T).toBe('2.26');
    expect(() => parse('Qty * $')).toThrow();
  });
  it('leaves text out of an average, a minimum and a maximum', () => {
    expect(calculate({ A: 'AVG(10, "x")', B: 'MIN(5, "x")', C: 'MAX(-5, "x")', D: 'AVG(X, Y)' }, { X: '4', Y: '' }).values).toMatchObject({ A: '10', B: '5', C: '-5', D: '4' });
  });
  it('reports every field of a loop and each one that uses it', () => {
    const r = calculate({ A: 'B + 1', B: 'A + 1', Total: 'A * 1.13' }, {});
    expect(Object.keys(r.errors).sort()).toEqual(['A', 'B', 'Total']);
    expect(r.values.Total ?? '').toBe('');
  });
});

describe('App Builder (T54-1, T6-1, T51-9)', () => {
  it('reads a trailing minus', () => {
    expect(['1,234.56-', '1234-', '1,23,456.78-'].map(x => readNumber(x, false))).toEqual([-1234.56, -1234, -123456.78]);
  });
  it('makes number inputs from decimal-comma, bracketed and trailing-minus cells', () => {
    const cells: Record<string, string> = { '0,0': 'Price', '0,1': '1,5', '1,0': 'Loss', '1,1': '1,234-', '2,0': 'Debt', '2,1': '(5)' };
    let n = 0;
    const { app } = appFromCells({ raw: (r, c) => cells[`${r},${c}`] ?? '', range: { r1: 0, c1: 0, r2: 2, c2: 1 }, title: 'T' }, () => `b${n++}`);
    expect(app.blocks.filter(b => b.kind === 'number').map(b => Number(b.value))).toEqual([1.5, -1234, -5]);
  });
});

describe('Research quantities (T4-11, T46-3, T51-6, T133-2)', () => {
  const q = (s: string) => quantities(s).map(x => [x.value, x.unit]);
  it('reads decimal commas and every way of grouping', () => {
    expect(q('latency 1,5 ms')).toEqual([[1.5, 'ms']]);
    expect(q('latency 1,23,456 ms and 1 234 ms and 1\'234 ms')).toEqual([[123456, 'ms'], [1234, 'ms'], [1234, 'ms']]);
    expect(q('1,234 ms, then 2.5 m')).toEqual([[1234, 'ms'], [2.5, 'm']]);
  });
  it('keeps the sign', () => {
    expect(q('from -10 °C to 10 °C, −5 dBm, 5-10 ms')).toEqual([[-10, '°C'], [10, '°C'], [-5, 'dBm'], [10, 'ms']]);
  });
  it('reads a currency after the number', () => {
    expect(q('costs were 1,200 EUR in 2020 and 900 EUR in 2021, or €1,200 and 900 €, £5')).toEqual([[1200, 'EUR'], [900, 'EUR'], [1200, 'EUR'], [900, 'EUR'], [5, 'GBP']]);
  });
});
