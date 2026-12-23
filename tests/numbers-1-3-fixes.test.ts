// @vitest-environment happy-dom
// 0,125 is a decimal for every number reader (1,250 stays 1250), ISO dates in JSON are dates, and cells cut to another
// sheet say when their notes and links stay behind.
import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { readNumber } from '../src/agent/facts';
import { formulaOf } from '../src/agent/calc';
import { cellNumber } from '../src/text/make';
import { readNumber as paperNumber } from '../src/paper/table';
import { quantities } from '../src/research/analyze';
import { readCamt } from '../src/formats/cheap';
import { numberOf } from '../src/rebuild/xlsx';
import { parseNum } from '../src/forms/expr';
import { jsonRows, jsonSheet, jsonText } from '../src/office/json-table';
import { bookCalc } from '../src/office/book-calc';
import { newSheet, readXlsx, writeXlsx } from '../src/office/sheet-io';
import { notesIn } from '../src/office/package';

const camt = (a: string) => readCamt(readFileSync('tests/fixtures/medium/statement.camt', 'utf8').replace(/(<Ntry>[\s\S]*?<Amt[^>]*>)[^<]*/, `$1${a}`)).rows[1].find(v => /^-?\d+\.?\d*$/.test(v.replace('-', '')) && Math.abs(Number(v)) === (a === '0,125' ? 0.125 : 1250));
it.each<[string, (s: string) => unknown]>([
  ['Ask, facts', readNumber], ['chart tables', s => cellNumber(s)], ['Paper to Data', s => paperNumber(s)?.v], ['Research', s => quantities(`${s} kg`)[0]?.value],
  ['Ask, sums', s => Number(/=?\(?(-?[\d.]+)/.exec(formulaOf(`${s} + 0`) ?? '')?.[1])], ['bank statements', s => Math.abs(Number(camt(s)))], ['PDF to Excel', s => numberOf(s)?.n], ['forms', parseNum],
])('%s: 0,125 is not 125', (_n, read) => { expect([read('0,125'), read('1,250')]).toEqual([0.125, 1250]); });

it('JSON: an ISO date, with or without a time, is a date and keeps its text', () => {
  const dates = ['2024-01-31', '2024-01-31T12:00', '2024-01-31T12:00:00Z', '2024-01-31T12:00:00.000Z'], text = ['2024-13-01', '2024-13-01T10:00:00Z', '2024-1-5', '1/2/2024', '2024-01', '2024-01-31 Z', '2024-01-31T12:00:00+02:00', '20240131', '12E4', 'A 2024-01-31'];
  const rows = jsonRows(JSON.stringify([...dates, ...text].map(d => ({ d })))), s = jsonSheet(rows, 'J', [...jsonText]), c = bookCalc(() => [s]);
  expect(dates.map((_d, i) => c.value('J', i + 1, 0))).toEqual([45322, 45322.5, 45322.5, 45322.5]);
  expect(dates.map((_d, i) => c.fmtAt('J', i + 1, 0, s.styles.get(`${i + 1},0`)?.fmt))).toEqual(dates.map(() => 'date'));
  expect(text.map((_d, i) => c.value('J', i + 1 + dates.length, 0))).toEqual(text);
  expect([...dates, ...text].map((_d, i) => s.cells.get(`${i + 1},0`))).toEqual([...dates, ...text]);
  const back = readXlsx(writeXlsx([s], 'T'))[0], b = bookCalc(() => [back]);
  expect([b.value('J', 1, 0), b.value('J', 3, 0), b.value('J', 9, 0)]).toEqual([45322, 45322.5, '2024-01']);
});
it('Sheets: cells with notes cut to another sheet say that the notes stay', async () => {
  const ledger = new Uint8Array(readFileSync('tests/fixtures/v121/xl-ledger.xlsx')), book = readXlsx(ledger), s = book[0], box = (r: number, c: number) => ({ r1: r, r2: r, c1: c, c2: c });
  expect([notesIn(ledger, book, s, box(1, 1)), notesIn(ledger, book, s, box(1, 0))]).toEqual([true, false]);
  s.moves = [{ row: true, at: 0, d: 1 }]; expect([notesIn(ledger, book, s, box(1, 1)), notesIn(ledger, book, s, box(4, 1))]).toEqual([false, true]);
  const Clip = class extends Event { clipboardData: unknown; constructor(n: string, o: EventInit & { clipboardData?: unknown }) { super(n, { bubbles: true, cancelable: true, ...o }); this.clipboardData = o.clipboardData; } };
  vi.stubGlobal('ClipboardEvent', Clip);
  const { openSheet, sheetInFront } = await import('../src/office/sheet'), { mergeXlsx } = await import('../src/office/package');
  const two = readXlsx(ledger); two.push(newSheet('Other')); const bytes = mergeXlsx(ledger, writeXlsx(two, 'T'), two);
  const paste = (right: boolean) => {
    document.querySelectorAll('.sheetapp').forEach(e => e.remove()); openSheet({ name: 'l.xlsx', bytes }, undefined, { repack: true });
    const app = document.querySelector<HTMLElement>('.sheetapp')!, grid = app.querySelector<HTMLElement>('.grid')!, kd = (k: string) => grid.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    const kinds = new Map<string, string>(), clipboardData = { setData: (t: string, v: string) => { kinds.set(t, v); }, getData: (t: string) => kinds.get(t) ?? '' };
    if (right) kd('ArrowRight'); kd('ArrowDown'); grid.dispatchEvent(new Clip('cut', { clipboardData }));
    const tab = [...app.querySelectorAll<HTMLElement>('button, [role=tab]')].find(b => b.textContent?.trim() === 'Other')!; tab.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(sheetInFront()!.at).toBe(1); document.querySelectorAll('.toast').forEach(e => e.remove());
    grid.dispatchEvent(new Clip('paste', { clipboardData })); expect(sheetInFront()!.sheets[1].cells.size).toBe(1);
    return /notes and links of these cells stay/.test(document.body.textContent ?? '');
  };
  expect([paste(false), paste(true)]).toEqual([false, true]);
  document.querySelectorAll('.sheetapp').forEach(e => e.remove()); vi.unstubAllGlobals();
});
