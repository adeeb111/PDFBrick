// @vitest-environment happy-dom
// Numbers read the same way everywhere: a file's thousands and decimals, totals that are no records, dates of a column.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strFromU8, strToU8, unzipSync } from 'fflate';
vi.mock('../src/app/state', () => ({ unsavedElsewhere: new Set(), studioUnsaved: { of: () => false }, state: { prefs: {} }, refresh: () => undefined }));
vi.mock('../src/project/project', () => ({ currentProject: () => null, keepWorkbook: () => undefined, noteShift: () => undefined, forgetShifts: () => undefined, usesOf: () => [] }));
const { readTable, settled, guessSeparator } = await import('../src/office/delimited');
const { tableSheet, newSheet, key, readXlsx, writeXlsx } = await import('../src/office/sheet-io');
const { bookCalc, shownText } = await import('../src/office/book-calc');
const { asWritten, csvFileBytes, csvShape } = await import('../src/office/sheet-csv');
const { analyse } = await import('../src/office/dashboard-data');
const { literal, typedHere } = await import('../src/office/formula');
const { joinColumns, splitColumn } = await import('../src/office/sheet-clean');
const { openSheet, sheetInFront, fitNumber } = await import('../src/office/sheet');
const { buildXlsx, unclearAmount } = await import('../src/rebuild/xlsx');
const { readPaper } = await import('../src/paper/table');
const { tileSvg } = await import('../src/viz/dashboard');
const { vizSvg } = await import('../src/viz/render');
const M = await import('../src/database/model');

const open = (text: string, name = 'a.csv') => { const tb = readTable(strToU8(text), name), s = tableSheet(tb, 'S'), c = bookCalc(() => [s]); return { tb, s, c, col: (k: number) => tb.rows.slice(1).map((_, r) => c.value('S', r + 1, k)) }; };
/* the same file as Database reads it */
const inBase = (text: string, k: number) => { const t = M.tableFrom('t', settled(readTable(strToU8(text), 'a.csv').rows)); return t.rows.map(r => r.v[t.fields[k].id]); };
const cells = (...tables: string[][][]) => { const z = unzipSync(buildXlsx(tables.map((rows, i) => ({ name: `T${i}`, rows })), 'x')); return tables.map((_, i) => Object.fromEntries([...strFromU8(z[`xl/worksheets/sheet${i + 1}.xml`]).matchAll(/r="([A-Z]\d+)"[^>]*><v>([^<]*)/g)].map(m => [m[1], Number(m[2])]))); };
const EITHER = 'may be a thousand and more or a decimal';
afterEach(() => { document.querySelectorAll('.sheetapp, .dialog-wrap, .menu').forEach(e => e.remove()); });

describe('a dashboard', () => {
  const sub = [['Region', 'Amount'], ['N', '10'], ['N', '20'], ['Subtotal N', '30'], ['S', '5'], ['S', '6'], ['Subtotal S', '11'], ['Grand total', '41']];
  const made = (g: string[][]) => { const d = analyse(g, false); if ('error' in d) throw new Error(d.error); return d; };
  const tile = (grid: string[][], value = 1) => tileSvg({ id: 'T', kind: 'number', fields: { value }, title: 'x', src: 'f:a', srcName: 'a', grid }, 400, 150);
  it('leaves out subtotals and totals, and says so', async () => {
    const d = made(sub); expect([d.kpis[0].value, d.rows, d.said]).toEqual([41, 4, ['3 total rows are not counted.']]);
    expect(d.top.map(x => x.label)).not.toContain('Grand total');
    const s = await tile(sub); expect(s.svg).toContain('>41<'); expect(s.notes).toEqual(['3 total rows are not counted.']);
    const p = await vizSvg('pie', sub, { label: 0, value: 1 }, '', 400, 300); expect(p.svg).not.toContain('Grand total'); expect(p.notes).toHaveLength(1);
  });
  it('does so with a note under the total, or one row to a group', () => {
    expect(made([['R', 'Amount'], ['N', '10'], ['S', '20'], ['E', '30'], ['Total', '60'], ['', ''], ['Prepared by office', '']]).kpis.slice(0, 2).map(k => k.value)).toEqual([60, 3]);
    expect(made([['R', 'Amount'], ['N', '10'], ['Subtotal N', '10'], ['S', '5'], ['Subtotal S', '5'], ['Total', '15']]).kpis[0].value).toBe(15);
  });
  it('keeps a Total that adds up to nothing, and a category called so', () => {
    const d = made([['R', 'Amount'], ['N', '10'], ['S', '20'], ['Total', '99']]); expect([d.kpis[0].value, d.said?.join()]).toEqual([129, 'The row Total adds up to nothing here, so it is counted.']);
    expect(made([['R', 'Amount'], ['Total Sales', '10'], ['Total Costs', '20'], ['Other', '7']])).toMatchObject({ rows: 3 });
  });
  it('knows the subtotals Excel writes, in other languages too', () => {
    const north = [['Region', 'Amount'], ['North', '10'], ['North', '20'], ['North Total', '30'], ['South', '5'], ['South', '6'], ['South Total', '11'], ['Grand Total', '41']];
    expect([made(north).kpis[0].value, made(north).said]).toEqual([41, ['3 total rows are not counted.']]);
    expect(made([['R', 'Betrag'], ['a', '10'], ['b', '20'], ['Zwischensumme', '30'], ['c', '5'], ['Gesamtsumme', '35']]).kpis[0].value).toBe(35);
    expect(made([['R', 'Betrag'], ['Nord', '10'], ['Nord', '20'], ['Nord Ergebnis', '30'], ['Süd', '5'], ['Süd Ergebnis', '5'], ['Gesamtergebnis', '35']]).kpis[0].value).toBe(35);
    expect(made([['R', 'Importe'], ['a', '10'], ['b', '20'], ['Suma total', '30']]).kpis[0].value).toBe(30); expect(made([['R', 'Montant'], ['a', '10'], ['b', '20'], ['Total général', '30']]).said).toEqual(['The total row at the end is not counted.']);
    expect(made([['R', 'Amount'], ['Sales total', '10'], ['Cost total', '3'], ['x', '7']]).rows).toBe(3);
  });
  it('names a row such as Total care that only happens to add up', () => {
    expect(made([['Plan', 'Amount'], ['Basic', '10'], ['Plus', '20'], ['Total care', '30'], ['Home', '7']]).said).toEqual(['The row Total care is taken for a total, so it is not counted.']);
  });
  it('names a value it could not read', async () => {
    const g = [['Item', 'Amount'], ['x', '10'], ['y', '20'], ['w', '1.5k'], ['z', '30'], ['q', '50']], d = made(g);
    expect([d.kpis[0].value, d.said?.join(), d.top.length]).toEqual([110, '1 value could not be read, so it is not counted: 1.5k.', 4]);
    expect((await tile(g)).notes.join()).toContain('1.5k');
  });
  it('adds up the amount, not the quantity, and no unit prices', () => {
    const d = made([['Item', 'Qty', 'Unit price', 'Amount'], ['a', '2', '3', '6'], ['b', '4', '5', '20']]);
    expect(d.amount).toBe('Amount'); expect(d.kpis.map(k => k.label).join()).not.toMatch(/unit price/i);
  });
});

describe('Tables to Excel', () => {
  const fuel = [['Item', 'Litre', 'Paid', 'Big'], ['a', '1,659 €', '4,98 €', '1.250 €'], ['b', '1,729 €', '12,50 €', '2.500 €']];
  it('goes by the table itself before the rest of the document', () => {
    const [a] = cells(fuel, [['Part', 'Weight'], ['x', '1.5'], ['y', '2.25']]); expect([a.B2, a.D2]).toEqual([1.659, 1250]);
    const [one] = cells([['Page 1'], ...fuel, [], ['Page 2'], ['x', '1.5'], ['y', '2.25']]); expect([one.B3, one.D3, one.B7]).toEqual([1.659, 1250, 1.5]);
  });
  it('keeps prices with thousandths', () => {
    expect(cells([['Date', 'Litres', 'Price', 'Total'], ['2 May', '40.00', '€1.659', '€66.36']])[0].C2).toBe(1.659);
    expect(cells([['Site', 'Per litre'], ['North', '£1.429']])[0].B2).toBe(1.429);
    expect(cells([['Part', 'Qty', 'Unit', 'Total'], ['a', '400', '$1.125', '$450']])[0].C2).toBe(1.125);
    expect(cells([['Part', 'Qty', 'Unit', 'Total'], ['a', '400', '€1.125', '€450']])[0].C2).toBe(1.125);
    expect(cells([['Part', 'Qty', 'Unit', 'Total'], ['a', '4', '€1.125', '€4500']])[0].C2).toBe(1125);
  });
  it('names an amount nothing tells how to read', () => {
    const said = (...rows: string[][]) => unclearAmount([{ rows }]);
    expect(said(['A', 'P'], ['a', '1.250 €'], ['b', '300 €'])).toBe('1.250 €'); expect(said(['A', 'P'], ['a', '$1.250'])).toBe('$1.250');
    expect(cells([['A', 'P'], ['a', '€1.125']], [['B', 'Q'], ['b', '€45.10']])[0].B2).toBe(1.125); expect(cells([['A', 'P', 'T'], ['a', '€1.125', '€2,000']])[0].B2).toBe(1.125);
    expect(cells([['A', 'R', 'P'], ['a', '1,2', '$1,234']])[0].C2).toBe(1234); expect(cells([['A', 'X', 'Y'], ['a', '10,20', '1.5'], ['b', '30,40', '2.5']])[0].C2).toBe(1.5);
    expect(said(['A', 'P'], ['a', '1.250 €'], ['b', '3,50 €'])).toBeUndefined(); expect(said(['A', 'P'], ['a', '1,250'], ['b', '$3,500'])).toBeUndefined();
  });
  it('reads a column of days, or of amounts, one way', () => {
    const [d] = cells([['Datum', 'P'], ['02.10', '5'], ['12.11', '6']]); expect([d.A2, d.A3]).toEqual([undefined, undefined]);
    const [p] = cells([['Item', 'P'], ['x', '2.10'], ['y', '12.11']]); expect([p.B2, p.B3]).toEqual([2.1, 12.11]);
    const [c] = cells([['D', 'P'], ['02.10', '1.234,50'], ['12.11', '300,00']]); expect([c.A2, c.A3]).toEqual([undefined, undefined]);
  });
});

describe('a CSV', () => {
  it('with ; and only 2.000 is in thousands, and says that it may not be', () => {
    const f = 'Client;Montant\nA;2.000\nB;3.500\nC;12.750\n', x = open(f); expect(x.col(1)).toEqual([2000, 3500, 12750]); expect(x.tb.notes.join()).toContain(`2.000 ${EITHER}`);
    expect(inBase(f, 1)).toEqual([2000, 3500, 12750]);
    expect(open('a;Preis\nx;2.000\ny;500\n').col(1)).toEqual([2000, 500]);
  });
  it('keeps what it said before where the column or the file shows a decimal point', () => {
    expect(open('a;b\nx;2.000\ny;1.5\n').col(1)).toEqual([2, 1.5]); expect(open('a;b;c\nx;2.000;0.5\ny;3.250;1.25\n')).toMatchObject({ tb: { notes: [] } });
    const c = open('a,b\nx,2.000\ny,3.500\n'); expect(c.col(1)).toEqual([2, 3.5]); expect(c.tb.notes.join()).toContain(EITHER);
    expect(open('a;b\nx;1,234\ny;2,500\n').col(1)).toEqual([1.234, 2.5]);
  });
  it('is read alike by Sheets and Database', () => {
    for (const f of ['a,b\nx,"1.234 €"\ny,"2.500 €"\n', 'a,b\nx,€1.659\ny,€1.729\n', 'a,b,c\nx,1.659 €,€66.36\ny,1.729 €,€54.46\n', 'a;b\nx;1.250 EUR\ny;12,50 EUR\n']) expect(inBase(f, 1), f).toEqual(open(f).col(1));
    expect(open('a,b,c\nx,1.659 €,€66.36\n').col(1)).toEqual([1.659]); expect(open('a,b\nx,"1.234 €"\n').col(1)).toEqual([1234]);
  });
  it('reads a currency in letters as it reads a sign, and gives it back as it was', () => {
    const f = 'Artikel;Preis\r\nTisch;1.250 EUR\r\nSchrank;2.500 EUR\r\nLampe;899 EUR\r\nStuhl;12,50 EUR\r\nUhr;CHF 5,25', x = open(f);
    expect(x.col(1)).toEqual([1250, 2500, 899, 12.5, 5.25]); expect(shownText(x.c, x.s, 5, 1)).toMatch(/^CHF\s5\.25$/);
    const back = x.tb.rows.map((r, i) => r.map((_, k) => { const v = x.c.value('S', i, k); return asWritten(x.s, i, k, v) ?? String(v); }));
    expect(strFromU8(csvFileBytes(back, csvShape(strToU8(f), 'a.csv')))).toBe(f);
    expect(open('a,b\nx,"1,250.00 EUR"\ny,1250 EUR\nz,CHF 5.00\n').col(1)).toEqual([1250, 1250, 5]);
  });
  it('takes 1,250 € as a thousand beside 1,250.50 €', () => {
    expect(open('Item;Price;Ref\nA;1,250 €;1,2\nB;1,250.50 €;3\n').col(1)).toEqual([1250, 1250.5]);
    expect(open('a;b;c\nx;1,250 €;1,2\n').tb.notes.join()).toContain(EITHER); expect(open('a;b;c\nx;12,000 ¥;1,5\n').col(1)).toEqual([12000]);
  });
  it('goes back in its own separator, decimal mark and encoding', () => {
    const win = Uint8Array.from('Nom;Prix\r\nRené;1.250,50\r\n', c => c.charCodeAt(0)), back = (rows: string[][]) => csvFileBytes(rows, csvShape(win, 'a.csv'));
    expect(back([['Nom', 'Prix'], ['René', '1250.5']])).toEqual(Uint8Array.from('Nom;Prix\r\nRené;1250,5', c => c.charCodeAt(0))); expect([...back([['Nom'], ['Жан']])].slice(0, 3)).toEqual([0xef, 0xbb, 0xbf]);
    expect(strFromU8(csvFileBytes([['a', 'b'], ['x', '14.5']], csvShape(strToU8('a\tb\nx\t1,5\n'), 'a.tsv')))).toContain('14,5');
  });
  it('reads a column of dates one way', () => {
    const here = M.localOrder(), f = here === 'mdy' ? ['05/02/2026', '13/02/2026', '07/02/2026'] : ['02/05/2026', '02/13/2026', '02/07/2026'], x = open(`Ref,Date\n${f.map((d, i) => `${i},${d}`).join('\n')}\n`);
    expect([1, 2, 3].map(r => shownText(x.c, x.s, r, 1))).toEqual(['2026-02-05', '2026-02-13', '2026-02-07']); expect(asWritten(x.s, 1, 1, x.c.value('S', 1, 1))).toBe(f[0]);
    const doubt = open('Ref,Date\n1,05/02/2026\n2,07/02/2026\n'); expect(doubt.tb.rows[1][1]).toBe('05/02/2026');
  });
  it('may be split by |, or say its separator in its first line', () => {
    expect(open('a|b\nx|1\ny|2\n').col(1)).toEqual([1, 2]); expect(guessSeparator('a,b|c\n1,2\n3,4\n')).toBe(',');
    const f = 'sep=;\r\na;b\r\nx;1,5', x = open(f); expect(x.tb.rows).toEqual([['a', 'b'], ['x', '1.5']]); expect(strFromU8(csvFileBytes(x.tb.rows, csvShape(strToU8(f), 'a.csv')))).toBe(f);
  });
});

describe('Sheets', () => {
  it('takes the sign after an amount, a space before %, and + in front', () => {
    expect(['5€', '1,250 €', '5 %', '1.234 €', '1.234 $', '-5 €'].map(literal)).toEqual([5, 1250, 0.05, 1234, '1.234 $', -5]);
    expect(['+5', '+49 170 1234567', '+491701234567'].map(v => typedHere(v, 'en'))).toEqual(['5', '+49 170 1234567', '+491701234567']);
  });
  it('5 typed in a cell formatted as a percentage is 5%', () => {
    const s = newSheet('S'); for (const r of [0, 1]) s.styles.set(key(r, 0), { fmt: 'percent' });
    openSheet(undefined, { id: 'W1', name: 'Book', book: [s] }, {});
    const bar = document.querySelector<HTMLTextAreaElement>('.sheetapp .finput')!;
    const type = (v: string) => { bar.value = v; bar.dispatchEvent(new Event('input', { bubbles: true })); bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); };
    type('5'); expect(sheetInFront()!.sheets[0].cells.get('0,0')).toBe('5%');
  });
  const press = (el: Element, k: string, o = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
  const into = (v: string) => { const bar = document.querySelector<HTMLTextAreaElement>('.sheetapp .finput')!; bar.value = v; bar.dispatchEvent(new Event('input', { bubbles: true })); press(bar, 'Enter'); };
  const paste = (v: string) => { const e = new Event('paste', { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown }; e.clipboardData = { getData: (k: string) => (k === 'text/plain' ? v : '') }; document.querySelector('.sheetapp .grid')!.dispatchEvent(e); };
  it('150% is shown and changed as 150%', () => {
    const s = newSheet('S'); s.cells.set('0,0', '1.5'); s.cells.set('1,0', '0.07'); for (const r of [0, 1, 2]) s.styles.set(key(r, 0), { fmt: 'percent' });
    openSheet(undefined, { id: 'W2', name: 'Book', book: [s] }, {});
    const bar = document.querySelector<HTMLTextAreaElement>('.sheetapp .finput')!, c = () => sheetInFront()!.sheets[0].cells; expect(bar.value).toBe('150%');
    into('150%'); expect(c().get('0,0')).toBe('1.5'); expect(bar.value).toBe('7%'); into('8%'); expect(c().get('1,0')).toBe('8%');
    paste('5'); expect(c().get('2,0')).toBe('5%');
  });
  it('reads what is typed in a CSV as the file writes it', () => {
    openSheet({ name: 'a.csv', bytes: strToU8('Code;Betrag\n0007;1.250,50\n0008;12,00\n') }, undefined, {});
    const grid = document.querySelector('.sheetapp .grid')!, b = () => sheetInFront()!.sheets[0]; press(grid, 'ArrowDown'); press(grid, 'ArrowDown'); press(grid, 'ArrowDown');
    into('0009'); expect([b().cells.get('3,0'), b().styles.get('3,0')?.fmt]).toEqual(['0009', 'text']); into('14,50'); expect(b().cells.get('4,0')).toBe('14.50'); into('1.250'); expect(b().cells.get('5,0')).toBe('1250');
  });
  it('puts a table with the values as they show on the clipboard', () => {
    const s = newSheet('S'); s.cells.set('0,0', '22.7715'); s.styles.set('0,0', { fmt: 'currency', cur: 'EUR' }); openSheet(undefined, { id: 'W3', name: 'Book', book: [s] }, {});
    const got: Record<string, string> = {}, e = new Event('copy', { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown }; e.clipboardData = { setData: (k: string, v: string) => { got[k] = v; } };
    document.querySelector('.sheetapp .grid')!.dispatchEvent(e); expect(got['text/plain'].trim()).toBe('22.7715'); expect(got['text/html']).toMatch(/^<table data-cells="\w+"><tr><td>€22\.77<\/td><\/tr><\/table>$/);
  });
  it('rounds a number to its cell, and shows #### only where that does not fit', () => {
    expect([fitNumber(40832.300123, '40832.300123', 8), fitNumber(11329.3666, '11329.3666', 5), fitNumber(123456, '123456', 4), fitNumber(0.000012, '0.000012', 5), fitNumber(12, '12', 5)]).toEqual(['40832.3', '11329', '####', '1E-05', '12']);
  });
  it('keeps where the text stands in its cell when the cell is made italic', () => {
    const s = newSheet('S'); s.cells.set('0,0', 'x'); s.styles.set('0,0', { i: true, va: 'center' }); expect(readXlsx(writeXlsx([s], 'x'))[0].styles.get('0,0')).toMatchObject({ i: true, va: 'center' });
  });
  it('joins and splits long numbers with all their digits', () => {
    const s = newSheet('S'); s.cells.set('0,0', '1234567890123456789 x'); expect(splitColumn(s, 0, 0, 0, ' ')).toBe(1);
    expect(s.styles.get('0,0')?.fmt).toBe('text'); const c = bookCalc(() => [s]);
    joinColumns(s, { r1: 0, c1: 0, r2: 0, c2: 1 }, ' ', (r, k) => shownText(c, s, r, k)); expect(s.cells.get('0,0')).toBe('1234567890123456789 x');
  });
});

describe('Paper to Data', () => {
  const nums = (rows: string[][]) => readPaper(rows.flatMap((row, i) => row.flatMap((s, j) => (s ? [{ s, x: [10, 200, 400][j], y: 100 + i * 20, w: s.length * 6, h: 10, c: 99 }] : [])))).nums;
  it('takes 2.10 for a day only under a heading that says dates, and 02.10 for one anywhere', () => {
    for (const h of ['Wert', 'Data']) expect(nums([['Posten', h], ['Tee', '2.10'], ['Brot', '3.05'], ['Milch', '1.12']]).slice(1).map(r => r[1]), h).toEqual([2.1, 3.05, 1.12]);
    expect(nums([['Tea', '01.10'], ['Cake', '02.05'], ['Milk', '03.12']]).map(r => r[1])).toEqual([null, null, null]);
    expect(nums([['Date', 'Amount'], ['02.10', '15.00'], ['03.10', '20.00']]).slice(1).map(r => r[0])).toEqual([null, null]);
  });
});
