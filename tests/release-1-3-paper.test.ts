// What the release check of 1.3 found in Paper to Data and in reading PDFs as text: crooked receipts, currencies named in
// other places, amounts that could not be read, two columns that start or end at different heights.
import { describe, expect, it } from 'vitest';
import { paperBook, readNumber, readPaper, settle, type OcrWord, type PaperTable } from '../src/paper/table';
import { bookCalc } from '../src/office/book-calc';
import { toLines, type RPage } from '../src/rebuild/extract';
import { toPlainText } from '../src/rebuild/markdown';

const C2 = [10, 325], C3 = [10, 245, 325], C4 = [10, 185, 245, 325];
/* the words as the reader gives them, on a page turned by `deg` */
const words = (rows: string[][], xs = C2, deg = 0, pitch = 20): OcrWord[] => rows.flatMap((row, i) => row.flatMap((cell, j) => {
  let x = xs[j];
  return cell.split(' ').filter(Boolean).map(s => { const w = { s, x, y: 100 + i * pitch, w: s.length * 6, h: 10, c: 99 }; x += w.w + 4; w.y += Math.tan((deg * Math.PI) / 180) * (w.x + w.w / 2); return w; });
}));
const read = (rows: string[][], xs?: number[]) => readPaper(words(rows, xs));
const sums = (t: PaperTable) => { const b = paperBook([{ page: 0, t }]), calc = bookCalc(() => b), out: Record<string, unknown> = {}; for (const [k, v] of b[0].cells) { const [r, c] = k.split(',').map(Number); if (c === 0 && r > t.rows.length) out[v.replace(/ (amounts )?add up to$/, '')] = calc.value(b[0].name, r, t.receipt!.amountCol); } return out; };

describe('a crooked receipt', () => {
  const rows = [['Coffee', 'USD 4.50'], ['Sandwich', 'USD 9.25'], ['Water', 'EUR 2.00'], ['Magazine', 'EUR 6.40'], ['Cake', 'USD 5.25'], ['Total', 'USD 19.00']];
  it.each([14, 18, 24, 30])('keeps each amount with its item, lines %i points apart', pitch => {
    for (const deg of [-4, -3, -2, -1, -0.5, 0, 0.5, 1, 1.6, 2, 3, 4]) {
      const w = words(rows, C2, deg, pitch), t = readPaper(w);
      expect(t.rows, `${deg}`).toEqual(rows); expect(sums(t)).toEqual({ USD: 19, EUR: 8.4 });
      /* the place shown beside a value to check is where it is on the page */
      const last = w.at(-1)!; expect(t.boxes[5][1]!.y + t.boxes[5][1]!.h).toBeCloseTo(Math.max(last.y, w.at(-2)!.y) + 10, 5);
    }
  });
  it('a slope the picture showed is used', () => expect(readPaper(words(rows, C2, 3, 14), 3).rows).toEqual(rows));
});

describe('several currencies', () => {
  const mixed: Record<string, [string[][], number[] | undefined, Record<string, number>]> = {
    'codes that were not known': [[['Hotel', 'SEK', '80.00'], ['Dinner', 'NOK', '20.00'], ['Total', '', '100.00']], C3, { SEK: 80, NOK: 20 }],
    'the sign on the unit price': [[['Hotel', '2', '$40.00', '80.00'], ['Meals', '1', '€20.00', '20.00'], ['Total', '', '', '100.00']], C4, { $: 80, EUR: 20 }],
    'parts under headings': [[['Paid in USD'], ['Hotel', '80.00'], ['Paid in EUR'], ['Meals', '20.00'], ['Total', '100.00']], undefined, { USD: 80, EUR: 20 }],
    'at the start of the label': [[['USD Hotel', '80.00'], ['EUR Meals', '20.00'], ['Total', '100.00']], undefined, { USD: 80, EUR: 20 }],
    'in the middle': [[['Hotel USD 2 nights', '80.00'], ['Meals EUR lunch', '20.00'], ['Total', '100.00']], undefined, { USD: 80, EUR: 20 }],
    'in brackets, small, as a word': [[['Hotel [USD]', '80.00'], ['Meals eur', '20.00'], ['Bus in euros', '5.00'], ['Total', '105.00']], undefined, { USD: 80, EUR: 25 }],
    'two kinds of dollars': [[['Hotel', '$80.00'], ['Meals', 'CAD 20.00'], ['Total', '$100.00']], undefined, { $: 80, CAD: 20 }],
    'US$ and a bare $': [[['Hotel', 'US$80.00'], ['Meals', '$20.00'], ['Total', '$100.00']], undefined, { USD: 80, $: 20 }],
    'on the line under each amount': [[['Hotel', '80.00'], ['', 'USD'], ['Meals', '20.00'], ['', 'EUR'], ['Total', '100.00']], undefined, { USD: 80, EUR: 20 }],
    'a line that says none': [[['Bus', '5.00'], ['Hotel', 'USD 80.00'], ['Meals', 'EUR 20.00'], ['Total', 'USD 105.00']], undefined, { '—': 5, USD: 80, EUR: 20 }],
    'right at the amount': [[['Hotel', 'USD80.00'], ['Meals', '20.00EUR'], ['Total', 'USD100.00']], undefined, { USD: 80, EUR: 20 }],
    'no total line': [[['Coffee', 'USD 4.50'], ['Water', 'EUR 2.00'], ['Cake', 'USD 5.25']], undefined, { USD: 9.75, EUR: 2 }],
  };
  it.each(Object.entries(mixed))('%s: one sum for each, and a warning', (_n, [rows, xs, want]) => {
    const t = read(rows, xs); expect(sums(t)).toEqual(want); expect(t.flags.some(f => f.why.includes('cannot be added up'))).toBe(true);
  });
  it.each<[string, string[][]]>([
    ['a footnote', [['Hotel', '80.00'], ['Dinner *', '20.00'], ['Total USD', '100.00'], ['* charged in EUR']]],
    ['a note at the top', [['Amounts in USD, meals in EUR'], ['Hotel', '80.00'], ['Meals', '20.00'], ['Total', '100.00']]],
    ['two on one line', [['Hotel', '80.00'], ['Meals EUR/USD', '20.00'], ['Total', '100.00']]],
  ])('%s: nothing is added up where the paper does not say which is which', (_n, rows) => {
    const t = read(rows); expect(sums(t)).toEqual({}); expect(t.flags.map(f => f.why).join()).toMatch(/names .*(USD, EUR|EUR, USD)/);
  });
  it('one line alone in euros does not make the others euros', () => {
    const t = read([['Hotel', '80.00'], ['Meals', '€20.00'], ['Total', '100.00']]); expect(sums(t)).toEqual({}); expect(t.flags).toHaveLength(1);
    expect(sums(read([['Hotel', '€80.00'], ['Meals', '20.00'], ['Total', '100.00']]))).toMatchObject({ Items: 100 });
  });
  it('one currency still adds up', () => {
    const ok: [string[][], number[]?][] = [
      [[['Hotel', '80.00'], ['Meals', '20.00'], ['Total', '100.00']]], [[['Hotel', '$80.00'], ['Meals', '$20.00'], ['Total', 'USD 100.00']]],
      [[['Hotel', '$80.00'], ['Meals', '$20.00'], ['Total', '$100.00'], ['1 USD = 0.92 EUR']]], [[['Hotel', '80.00 kr'], ['Meals', '20.00 kr'], ['Total', '100.00 kr']]],
      [[['Tea', '2', '$40.00', '80.00'], ['Cake', '1', '$20.00', '20.00'], ['Total', '', '', '$100.00']], C4], [[['Hotel', 'Rs.80.00'], ['Meals', 'Rs.20.00'], ['Total', 'Rs.100.00']]],
      ...['Summe', 'Gesamtbetrag', 'Total général', 'Montant total', 'Net à payer', 'Importe total', 'Total a pagar', 'TOTAL AMOUNT PAID', 'Total in USD', 'Zu zahlen'].map(w => [[['Hotel', '80.00'], ['Meals', '20.00'], [w, '100.00']]] as [string[][]]),
    ];
    for (const [rows, xs] of ok) { const t = read(rows, xs); expect(t.flags, JSON.stringify(rows)).toEqual([]); expect(Object.values(sums(t))).toEqual([100, 0]); }
  });
});

describe('amounts that could not be read', () => {
  it('are named, not left out of a sum without a word', () => {
    const t = read([['Hotel', 'USD 80.00'], ['Bar', 'Usb 9.25'], ['Meals', 'EUR 20.00'], ['Total', 'USD 109.25']]);
    expect(t.flags.filter(f => f.r === 1).map(f => f.why)).toEqual([expect.stringContaining('"Usb 9.25"')]);
    settle(t, 1, 1, 'USD 9.25'); expect(t.flags.map(f => f.r)).toEqual([3]); expect(sums(t)).toEqual({ USD: 89.25, EUR: 20 });
  });
  it('an amount of whole euros too', () => expect(read([['Tea', '3.00'], ['Taxi', 'A£5.00'], ['Total', '8.00']]).flags.map(f => f.r)).toEqual([1, 2]));
  it('a currency that could not be read is named', () => {
    const t = read([['Hotel', 'USD', '80.00'], ['Bar', 'Usb', '9.25'], ['Total', 'USD', '89.25']], C3);
    expect(t.flags.find(f => f.r === 1)).toMatchObject({ c: 1, why: expect.stringContaining('Usb') });
    settle(t, 1, 1, 'USD'); expect(t.flags).toEqual([]); expect(Object.values(sums(t))).toEqual([89.25, 0]);
  });
  it('dates, times and part numbers are no amounts', () => {
    expect(read([['Date', '12/11/2025'], ['Table 4', '2 x 1.50'], ['Tea', '3.00'], ['Cake', '2.00'], ['Total', '6.00']]).flags.map(f => f.r)).toEqual([4]);
    for (const s of ['CAD123', 'SEKT 20', 'A4 20.00']) expect(readNumber(s), s).toBeNull();
    for (const [s, v, cur] of [['USD80.00', 80, 'USD'], ['80.00USD', 80, 'USD'], ['20.00 NOK', 20, 'NOK'], ['₩2,000', 2000, 'KRW'], ['R$ 20,00', 20, 'BRL'], ['20,00 zł', 20, 'PLN'], ['CA$5.00', 5, 'CAD']] as const) expect(readNumber(s), s).toMatchObject({ v, cur });
  });
});

describe('PDF text', () => {
  const run = (x: number, y: number, w: number, text: string, size = 10) => ({ text, rect: { origin: { x, y }, size: { width: w, height: size } }, fontSize: size, font: { name: 'Arial', familyName: 'Arial', weight: 400, italic: false }, color: { red: 0, green: 0, blue: 0 } });
  const order = (runs: unknown[]) => toLines(runs as never).map(l => l.runs.map(r => r.text).join(' '));
  const col = (n: string, x: number, from: number, to: number) => Array.from({ length: to - from }, (_, k) => run(x, 60 + (from + k) * 14, 230, `${n}${from + k}`));
  it('a column that starts higher or ends lower than the other keeps its lines', () => {
    for (const [l, r] of [[[1, 12], [0, 12]], [[0, 12], [2, 12]], [[0, 14], [0, 10]], [[0, 10], [0, 14]]]) {
      const L = col('L', 50, l[0], l[1]), R = col('R', 320, r[0], r[1]);
      expect(order([...L, ...R])).toEqual([...L, ...R].map(q => q.text));
    }
  });
  it('a heading over one column, and a page number, stay above and below', () => {
    const L = col('L', 50, 2, 12), R = col('R', 320, 2, 12);
    expect(order([run(320, 40, 150, 'Head', 16), ...L, ...R, run(330, 300, 20, '7')])).toEqual(['Head', ...L.map(q => q.text), ...R.map(q => q.text), '7']);
  });
  it('a table in Arabic is read from the right', () => {
    const page = { w: 1, h: 1, blocks: [{ kind: 'para', spans: [{ text: 'المبلغ الإجمالي' }] }, { kind: 'table', rows: [['4.50', '2', 'قهوة']] }] } as unknown as RPage;
    expect(toPlainText(page)).toBe('المبلغ الإجمالي\nقهوة 2 4.50');
  });
});
