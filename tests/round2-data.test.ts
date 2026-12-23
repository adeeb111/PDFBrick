// @vitest-environment happy-dom
// Numbers that came out wrong without a word (check of 1.3, second round): whole amounts read a thousand times too small
// or too large, currencies lost on the way, and what a filtered list, a pivot table and the Simulator showed.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { unzipSync, strFromU8, strToU8 } from 'fflate';
vi.mock('../src/app/state', () => ({ unsavedElsewhere: new Set(), studioUnsaved: { of: () => false }, state: { prefs: {} }, refresh: () => undefined }));
vi.mock('../src/project/project', () => ({ currentProject: () => null, keepWorkbook: () => undefined, noteShift: () => undefined, forgetShifts: () => undefined, usesOf: () => [] }));
const { openSheet, sheetInFront } = await import('../src/office/sheet');
const { newSheet, tableSheet, readXlsx, writeXlsx, shiftRefs, key: at } = await import('../src/office/sheet-io');
const { literal, typedHere, dataText } = await import('../src/office/formula');
const { readTable } = await import('../src/office/delimited');
const { asWritten } = await import('../src/office/sheet-csv');
const { bookCalc, gridsOf, rowsToCombine, combinedSheet, shownText } = await import('../src/office/book-calc');
const { combineTables } = await import('../src/office/sheet-clean');
const { pivotGrid } = await import('../src/office/sheet-pivot');
const { buildXlsx } = await import('../src/rebuild/xlsx');
const { analyse: read4 } = await import('../src/office/dashboard-data');
const analyse = (rows: string[][]) => { const d = read4(rows); if ('error' in d) throw new Error(d.error); return d; };
const M = await import('../src/database/model');
const { csvOf } = await import('../src/database/csv');
const S = await import('../src/inspect/simulate');
const { vizSvg } = await import('../src/viz/render');
const { readPaper, paperBook } = await import('../src/paper/table');
type Sh = ReturnType<typeof newSheet>;
const sheet = (name: string, rows: string[][], more: Partial<Sh> = {}) => { const s = newSheet(name); rows.forEach((r, i) => r.forEach((v, j) => { if (v) s.cells.set(at(i, j), v); })); return Object.assign(s, more); };
const open = (...book: Sh[]) => {
  openSheet(undefined, { id: 'W1', name: 'Book', book }, {});
  const el = document.querySelector<HTMLElement>('.sheetapp')!, grid = el.querySelector<HTMLElement>('.grid')!;
  Object.defineProperty(grid, 'clientWidth', { value: 900 }); Object.defineProperty(grid, 'clientHeight', { value: 500 });
  const key = (k: string, more = {}) => grid.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }));
  const clip = (type: string, data = new DataTransfer()) => { grid.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { clipboardData: data })); return data; };
  return { el, key, clip, now: () => sheetInFront()!.sheets };
};
afterEach(() => { document.querySelectorAll('.sheetapp, .dialog-wrap, .menu').forEach(e => e.remove()); });

describe('Tables to Excel', () => {
  const column = (rows: string[][], c = rows[0].length - 1) => { const s = readXlsx(buildXlsx([{ name: 'T', rows }], 'x'))[0]; return rows.slice(1).map((_, r) => literal(s.cells.get(at(r + 1, c)) ?? '')); };
  it('reads whole amounts with their sign as whole', () => {
    expect(column([['Item', 'Price'], ['a', '1.250 €'], ['b', '12.500 €'], ['c', '300 €'], ['d', '-2.000 €']])).toEqual([1250, 12500, 300, -2000]);
    /* (in dollars one point is a decimal unless something near shows a decimal comma) */
    expect(column([['Item', 'Price'], ['a', '$1.250'], ['b', '$300']])).toEqual([1.25, 300]);
  });
  it('goes by the amounts of the column, whatever is beside it', () => {
    expect(column([['Item', 'Version', 'Price'], ['a', '2.15', '1.234,50'], ['b', '3.5', '2.000'], ['c', '1.75', '300,00']])).toEqual([1234.5, 2000, 300]);
    expect(column([['Item', 'Version', 'Price'], ['a', '2.15', '1.234,50'], ['b', '3.5', '2.000']], 1)).toEqual([2.15, 3.5]);
    expect(column([['Item', 'Version', 'Price'], ['a', '2.15', '1.250 €'], ['b', '3.5', '900 €']])).toEqual([1250, 900]);
  });
  it('keeps the decimal point of a document that has one', () => {
    expect(column([['Fuel', 'Price'], ['a', '$1.250'], ['b', '$1.3'], ['c', '$1.419']])).toEqual([1.25, 1.3, 1.419]);
    expect(column([['Fuel', 'Total', 'Price'], ['a', '$45.10', '$1.250'], ['b', '$1,020.00', '$1.419']])).toEqual([1.25, 1.419]);
    expect(column([['Fuel', 'Price'], ['a', '1.250 €'], ['b', '1.30 €']])).toEqual([1.25, 1.3]);
  });
});

describe('amounts in a CSV', () => {
  const de = 'Shop,Sales,Rate\nA,"1.234,56 €",0.5\nB,"1.234 €",1.25\nC,"12,50 €",2\nD,"2.000 €",3\n';
  it('in quotes with a decimal comma are read whole everywhere', () => {
    const file = readTable(strToU8(de), 'a.csv'), s = tableSheet(file, 'S'), c = bookCalc(() => [s]);
    expect(c.evaluate('S', '=SUM(B2:B5)', 99, 9)).toBeCloseTo(4481.06, 6); expect(c.evaluate('S', '=SUM(C2:C5)', 99, 9)).toBe(6.75);
    const grid = gridsOf([s], { rows: 99, cols: 9 }, dataText)[0].rows;
    expect(analyse(grid.map(r => r.slice(0, 2))).kpis[0].value).toBeCloseTo(4481.06, 6);
    expect(asWritten(s, 2, 1, c.value('S', 2, 1))).toBe('1.234 €');
    const t = M.tableFrom('t', file.rows); expect(t.rows.map(r => r.v[t.fields[1].id])).toEqual([1234.56, 1234, 12.5, 2000]);
    const front = tableSheet(readTable(strToU8('Shop,Sales\nA,"€1.234,56"\nB,€1.234\n'), 'a.csv'), 'S'); expect(bookCalc(() => [front]).evaluate('S', '=SUM(B2:B3)', 99, 9)).toBeCloseTo(2468.56, 6);
  });
  it('are left alone where the file uses the decimal point, and a list 1,2 is no number', () => {
    const us = 'a,b,c\nx,"$1,234.50","1,2"\ny,$1.250,"3,4"\n', got = readTable(strToU8(us), 'a.csv');
    expect(got.rows.slice(1).map(r => r.slice(1))).toEqual([['$1,234.50', '1,2'], ['$1.250', '3,4']]); expect(got.notes).toEqual([]);
  });
  it('that could be either are said', () => {
    const got = readTable(strToU8('a,b\nx,€1.659\ny,€1.729\n'), 'a.csv');
    expect(got.rows[1][1]).toBe('€1.659'); expect(got.notes.join()).toContain('€1.659 may be a thousand and more or a decimal');
  });
  it('with three decimals in a ; file are not a thousand times more', () => {
    const file = readTable(strToU8('Item;Price\nDiesel;1,659 €\nWash;12,50 €\n'), 'a.csv'), s = tableSheet(file, 'S'), c = bookCalc(() => [s]);
    expect([c.value('S', 1, 1), c.value('S', 2, 1)]).toEqual([1.659, 12.5]); expect(asWritten(s, 1, 1, 1.659)).toBe('1,659 €');
    const t = M.tableFrom('t', file.rows); expect(t.rows.map(r => r.v[t.fields[1].id])).toEqual([1.659, 12.5]);
    const front = readTable(strToU8('Item;Price\nDiesel;1,659 €\nWash;12,50 €\nDesk;€ 1,250\n'), 'a.csv'), f = tableSheet(front, 'S'), fc = bookCalc(() => [f]);
    expect([1, 2, 3].map(r => fc.value('S', r, 1))).toEqual([1.659, 12.5, 1250]); expect(front.notes.join()).toContain('€ 1,250 may be');
    const all = readTable(strToU8('Item;Price;Share\nDiesel;1,659 €;12,5%\nPetrol;1,729 €;7,5%\n'), 'a.csv').rows, u = M.tableFrom('t', all); expect(u.rows.map(r => r.v[u.fields[1].id])).toEqual([1.659, 1.729]);
  });
});

describe('Combine files', () => {
  it('works out formulas with the whole workbook, and keeps codes and currencies', () => {
    const x = sheet('Jan', [['Id', 'Amount'], ['00789', '=Rates!A1*2'], ['0010', '7'], ['4111111111111113', '=1/0']]), rates = sheet('Rates', [['21']]);
    for (const r of [1, 2, 3]) x.styles.set(at(r, 0), { fmt: 'text' });
    x.styles.set('2,1', { fmt: 'currency', cur: 'GBP' });
    const csv = (n: string, s: string) => ({ name: n, rows: readTable(strToU8(s), n).rows });
    const { rows, odd } = combineTables([csv('a.csv', 'Id,Amount\n00123,€10.00\n4111111111111112,€5.50\n'), csv('b.csv', 'Id,Amount\n00456,$20.00\n'), { name: 'c.xlsx', rows: rowsToCombine([x, rates], true).rows }], true, 'File');
    const s = combinedSheet(rows, 'Combined'), c = bookCalc(() => [s]), shown = rows.map((_, r) => [0, 1, 2].map(k => shownText(c, s, r, k)));
    expect(odd).toEqual([]);
    expect(shown).toEqual([['Id', 'Amount', 'File'], ['00123', '€10.00', 'a.csv'], ['4111111111111112', '€5.50', 'a.csv'], ['00456', '$20.00', 'b.csv'], ['00789', '42', 'c.xlsx'], ['0010', '£7.00', 'c.xlsx'], ['4111111111111113', '#DIV/0!', 'c.xlsx']]);
    expect(combinedSheet([['=1+1', "'tis", '-x']], 'T').styles.get('0,0')).toEqual({ fmt: 'text' });
  });
});

describe('Excel’s currencies written in letters', () => {
  const codes: [string, string][] = [['#,##0.00 [$€-407]', 'EUR'], ['#,##0.00 [$kr-41D]', 'SEK'], ['#,##0.00 [$kr-414]', 'NOK'], ['#,##0.00\\ "zł"', 'PLN'], ['[$R$-416] #,##0.00', 'BRL'], ['"R$" #,##0.00', 'BRL'], ['[$₪-40D] #,##0.00', 'ILS'], ['#,##0.00 [$Kč-405]', 'CZK'], ['[$$-409]#,##0.00', '']];
  it('are known, so a dashboard adds up each on its own', () => {
    const made = writeXlsx([sheet('S', [['Shop', 'Amount'], ...codes.map((_, i) => [`s${i}`, String(100 * (i + 1))])], { styles: new Map(codes.map(([c], i) => [at(i + 1, 1), { fmt: 'currency' as const, xl: { code: c, fmt: 'currency' as const } }])) })], 'x');
    const [s] = readXlsx(made); expect(codes.map((_, i) => s.styles.get(at(i + 1, 1))?.cur ?? '')).toEqual(codes.map(c => c[1]));
    const grid = gridsOf([s], { rows: 99, cols: 9 }, dataText)[0].rows.slice(0, 3), d = analyse(grid);
    expect(d.kpis.slice(0, 2).map(k => k.value)).toEqual([100, 200]); expect(M.tableFrom('t', grid).fields[1].type).toBe('text');
  });
});

describe('a receipt', () => {
  const read = (rows: string[][]) => readPaper(rows.flatMap((row, i) => row.flatMap((cell, j) => { let x = [10, 325][j]; return cell.split(' ').filter(Boolean).map(s => { const w = { s, x, y: 100 + i * 20, w: s.length * 6, h: 10, c: 99 }; x += w.w + 4; return w; }); })));
  const added = (rows: string[][]) => { const t = read(rows); return [t.receipt?.unsure, t.receipt?.mixed, t.receipt?.sum, t.flags.length]; };
  it('is added up when a note says what the shop takes, or one amount alone has a $', () => {
    expect(added([['Tea', '4.00'], ['Cake', '6.00'], ['Total', '10.00'], ['We accept USD and CAD']])).toEqual([undefined, undefined, 10, 0]);
    expect(added([['Tea', '4.00'], ['Bag', '$0.50'], ['Total', '4.50']])).toEqual([undefined, undefined, 4.5, 0]);
    expect(added([['Tea', '4.00'], ['Bag', '$0.50'], ['Total', '9.50']])[3]).toBe(1);
  });
  it('is not where the amounts may be in several', () => {
    expect(added([['Hotel', '80.00'], ['Dinner *', '20.00'], ['Total USD', '100.00'], ['* charged in EUR']])[0]).toBe(true);
    expect(added([['Hotel', '80.00'], ['Meals', '€20.00'], ['Total', '100.00'], ['We accept USD and CAD']])[0]).toBe(true);
    expect(read([['Tea', 'USD 4.00'], ['Cake', 'EUR 6.00'], ['Total', '10.00'], ['We accept USD and EUR']]).receipt?.mixed).toHaveLength(2);
  });
  it('a date 02.10 stays a date, and 850.00 DR is said', () => {
    const t = read([['Datum', 'Betrag'], ['02.10', '850,00'], ['15.10', '75,50']]), b = paperBook([{ page: 0, t }]), c = bookCalc(() => b);
    expect([1, 2].map(r => shownText(c, b[0], r, 0))).toEqual(['02.10', '15.10']); expect(c.value(b[0].name, 1, 1)).toBe(850);
    expect(read([['Date', 'Amount'], ['Rent', '850.00 DR'], ['Pay', '20.00']]).flags.map(f => f.why).join()).toContain('"850.00 DR"');
    expect(read([['In', 'Out'], ['9.30', '17.00'], ['08.15', '16.45']]).nums[1][0]).toBe(9.3);
  });
});

describe('the Simulator', () => {
  it('takes the way a total adds up that comes closest', () => {
    const rows = [['Item', 'Amount'], ['Desk', '100'], ['Subtotal', '100'], ['Discount', '2'], ['Total', '98']];
    expect(S.simulate(rows, new Map([['1,1', '200']]), S.model(rows)).rows[4][1]).toBe('198');
    expect(S.asFormulas(rows)[4][1]).not.toBe('=B3');
  });
  it('keeps codes, percentages, currencies and labels in Sheets, and says that tax stays', () => {
    const rows = [['Code', 'Item', 'Share', 'Amount'], ['00123', 'Desk', '40%', '$200.00'], ['00456', 'Lamp', '60%', '$150.00'], ['', 'HST 13%', '', '$45.50'], ['', 'Total', '100%', '$395.50']], m = S.model(rows), f = S.asFormulas(rows, m);
    expect(f[1]).toEqual(["'00123", 'Desk', '40%', '200']); expect(f[3][1]).toBe('HST 13%'); expect(literal(f[1][0])).toBe('00123');
    expect([S.lookOf(rows, m, 1, 3), S.lookOf(rows, m, 4, 2), S.lookOf(rows, m, 3, 1)]).toEqual([{ fmt: 'currency' }, { fmt: 'percent' }, undefined]);
    expect([S.hasTaxLine(rows, m), S.hasTaxLine(rows.filter((_, i) => i !== 3), S.model(rows.filter((_, i) => i !== 3))), S.isNumber('HST 13%'), S.isNumber('SEK 100')]).toEqual([true, false, false, true]);
  });
});

describe('Sheets', () => {
  const dates = () => sheet('Data', [['Date', 'Shop', 'Amount'], ['2026-01-31', 'N', '100'], ['2026-02-01', 'S', '-50.5'], ['2026-02-28', 'N', '25']]);
  it('an address pasted in German or French stays one', () => { for (const l of ['de', 'fr']) expect(['192.168.100.200', '1.234.567', '1.234.567.890'].map(v => typedHere(v, l))).toEqual(['192.168.100.200', '1234567', '1234567890']); });
  it('a pivot table by date shows dates, and can keep one of them', async () => {
    const src = [['Date', 'Amount'], [46053, 100], [46054, -50.5]] as (string | number)[][];
    const p = { name: 'P', ref: 'A3:B7', source: { sheet: 'Data', ref: 'A1:C4' }, rows: ['Date'], cols: [], values: [{ field: 'Amount', fn: 'sum' as const, name: 'Sum' }] };
    expect(pivotGrid({ ...p, filters: [{ field: 'Date', vals: ['2026-02-01'] }] }, src, { total: 'T', blank: '-' })).toEqual([['Row Labels', 'Sum'], [46054, -50.5], ['T', -50.5]].map((r, i) => (i ? r : ['Date', 'Sum'])));
    const ps = sheet('Pivot', [], { pivots: [p] }), { el, now } = open(ps, dates());
    el.querySelector<HTMLElement>('[data-c="data"]')!.click(); await vi.waitFor(() => { const b = document.querySelector<HTMLElement>('[role=menuitem][data-k="pivot"]'); if (!b) throw new Error('no menu yet'); b.click(); });
    await vi.waitFor(() => expect(now()[0].cells.get('3,0')).toBe('46053'));
    const c = bookCalc(now); expect([3, 4, 5, 6].map(r => [shownText(c, now()[0], r, 0), shownText(c, now()[0], r, 1)])).toEqual([['2026-01-31', '100'], ['2026-02-01', '-50.5'], ['2026-02-28', '25'], ['Grand Total', '74.5']]);
  });
  it('copies only the rows a filter shows, and a formula still reads its own row', () => {
    const s = sheet('L', [['Shop', 'Amount', 'Twice'], ['N', '1', '=B2*2'], ['S', '2', '=B3*2'], ['N', '3', '=B4*2']], { filter: { ref: 'A1:C4', cols: [{ c: 0, vals: ['N'] }] } as unknown as Sh['filter'], hiddenRows: [2] });
    const { key, clip, now } = open(s); key('Home', { ctrlKey: true }); key('End', { ctrlKey: true, shiftKey: true });
    const data = clip('copy'); expect(data.getData('text/plain')).toBe('Shop\tAmount\tTwice\r\nN\t1\t2\r\nN\t3\t6');
    key('Home', { ctrlKey: true }); for (let i = 0; i < 6; i++) key('ArrowDown'); clip('paste', data);
    const row = [...now()[0].cells].filter(([, v]) => v === 'Shop').map(([k]) => Number(k.split(',')[0])).at(-1)!;
    expect([1, 2].map(i => now()[0].cells.get(at(row + i, 2)))).toEqual([`=B${row + 2}*2`, `=B${row + 3}*2`]);
  });
  it('one copied cell fills the cells selected', () => {
    const { key, clip, now } = open(sheet('L', [['1', '10'], ['2', '20'], ['3', '30']]));
    key('Home', { ctrlKey: true }); key('ArrowRight'); key('ArrowRight'); now()[0].cells.set('0,2', '=A1+B1');
    const data = clip('copy'); key('ArrowDown'); key('ArrowDown', { shiftKey: true }); clip('paste', data);
    expect([0, 1, 2].map(r => now()[0].cells.get(at(r, 2)))).toEqual(['=A1+B1', '=A2+B2', '=A3+B3']);
  });
  it('many rows taken out or put in at once are as one after the other', () => {
    const o = { target: 'S', home: 'S', row: true, sheets: ['S'] }, gone = [2, 3, 7];
    for (const f of ['=A1', '=A3', '=A5+A9', '=SUM(A1:A20)', '=SUM(A3:A8)', '=SUM(A3:A4)', '=SUM(A8:A3)', '=SUM(A4:A6)', '=S!$A$10', '=SUM(A:A)', '=SUM(4:9)', '=T!A9']) {
      expect(shiftRefs(f, { ...o, at: 2, d: -1, many: { n: 3, gone } }), f).toBe([...gone].reverse().reduce((x, n) => (x.includes('#REF!') ? x : shiftRefs(x, { ...o, at: n, d: -1 })), f));
      expect(shiftRefs(f, { ...o, at: 4, d: 1, many: { n: 3 } }), f).toBe([4, 4, 4].reduce((x, n) => shiftRefs(x, { ...o, at: n, d: 1 }), f));
    }
  });
  it('2,000 rows of 20,000 go in seconds, with formulas right', () => {
    const s = newSheet('L'); for (let r = 0; r < 20_000; r++) { s.cells.set(at(r, 0), String(r + 1)); s.cells.set(at(r, 1), `=A${r + 1}*2`); }
    s.cells.set('0,2', '=SUM(A1:A20000)');
    const { el, key, now } = open(s); key('Home', { ctrlKey: true }); key('ArrowDown'); for (let i = 0; i < 1999; i++) key('ArrowDown', { shiftKey: true });
    const t = performance.now(); el.querySelector<HTMLElement>('[data-c="rowdel"]')!.click(); const took = performance.now() - t;
    process.stdout.write(`2,000 of 20,000 rows deleted in ${Math.round(took)} ms\n`);
    const c = now()[0].cells; expect([c.get('0,0'), c.get('1,0'), c.get('1,1'), c.get('0,2'), c.get('17999,1'), c.size]).toEqual(['1', '2002', '=A2*2', '=SUM(A1:A18000)', '=A18000*2', 36_001]);
    expect(took).toBeLessThan(10_000);
  }, 60_000);
});

describe('Database and pictures', () => {
  const t = () => M.tableFrom('Deals', [['Item', 'Price', 'Discount'], ['A', '€1,234.56', '5%'], ['B', '(€12.50)', '12.5%']]);
  it('an amount keeps its currency, and 5% stays 5%, in Sheets and Excel', () => {
    const cells = M.cellsOf(t()); expect(cells[1].slice(1)).toEqual([{ text: '1234.56', look: { fmt: 'currency', cur: 'EUR' } }, { text: '0.05', look: { fmt: 'percent' } }]);
    const s = tableSheet(readTable(strToU8(csvOf(t())), 'd.csv'), 'S'), c = bookCalc(() => [s]);
    expect(c.evaluate('S', '=SUM(B2:B3)', 99, 9)).toBeCloseTo(1222.06, 6); expect(asWritten(s, 1, 1, 1234.56)).toBe('1234.56 EUR'); expect(shownText(c, s, 2, 1)).toBe('-€12.50');
    expect(strFromU8(unzipSync(writeXlsx([s], 'x'))['xl/styles.xml'])).toContain('[$EUR]');
  });
  it('a treemap says what it leaves out', async () => {
    const d = await vizSvg('treemap', [['Item', 'Amount'], ['A', '100'], ['B', '-60'], ['C', '']], { label: 0, value: 1 }, 'T', 600, 400, {});
    expect(d.notes.join()).toContain('1 row left out');
  });
});
