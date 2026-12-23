// @vitest-environment happy-dom
// How the app reads amounts, as one table: every case that was once read wrong, with its right value. A rule may be
// changed only while all of these stay green. "said": the reading is a guess, and it is named.
import { describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync } from 'fflate';
import { readTable, settled } from '../src/office/delimited';
import { tableSheet } from '../src/office/sheet-io';
import { bookCalc } from '../src/office/book-calc';
import { buildXlsx, unclearAmount } from '../src/rebuild/xlsx';
import { readPaper } from '../src/paper/table';
import * as M from '../src/database/model';

type V = number | string | null;
/* a file (; or , or a tab between fields; / between lines), then its values below the headings; read by Sheets and by
   Database alike */
const FILES: [name: string, file: string, values: V[][], said?: string][] = [
  /* thousands: the file, the column or its sign shows it */
  ['bare thousands under Montant', 'Client;Montant/A;2.000/B;3.500/C;12.750', [['A', 2000], ['B', 3500], ['C', 12750]], '2.000'],
  ['500 beside them', 'Client;Montant/A;2.000/B;500', [['A', 2000], ['B', 500]], '2.000'],
  ['a decimal comma elsewhere', 'x;p;m/A;1.250;1,5/B;2.500;2,5', [['A', 1250, 1.5], ['B', 2500, 2.5]]],
  ['a decimal comma elsewhere, |', 'x|p|m/A|1.250|1,5/B|2.500|2,5', [['A', 1250, 1.5], ['B', 2500, 2.5]]],
  ['1.234 € alone', 'x,p/A,1.234 €/B,2.500 €', [['A', 1234], ['B', 2500]], '1.234 €'],
  ['1.234 € alone, ;', 'x;p/A;1.234 €/B;2.500 €', [['A', 1234], ['B', 2500]], '1.234 €'],
  ['EUR in letters', 'x;p/A;1.250 EUR/B;2.500 EUR/C;899 EUR/D;12,50 EUR', [['A', 1250], ['B', 2500], ['C', 899], ['D', 12.5]]],
  ['EUR grouped with commas', 'x,p/A,"1,250.00 EUR"/B,1250 EUR', [['A', 1250], ['B', 1250]]],
  ['1,250 € beside 1,250.50 €', 'x;p;r/A;1,250 €;1,2/B;1,250.50 €;3', [['A', 1250, 1.2], ['B', 1250.5, 3]], '1,250 €'],
  ['€ 1,250 beside 12,50 €', 'x;p/A;12,50 €/B;€ 1,250', [['A', 12.5], ['B', 1250]], '€ 1,250'],
  ['Swiss', "x;p/A;CHF 1'250.00/B;1'250.50 CHF/C;CHF -5.00", [['A', 1250], ['B', 1250.5], ['C', -5]]],
  ['minus and brackets', 'x;p/A;(1.250 €)/B;(12,50 €)/C;-1.250 €', [['A', -1250], ['B', -12.5], ['C', -1250]], '(1.250 €)'],
  /* decimals: thousandths of a price, or no sign and no heading of money */
  ['1,659 € beside 12,50 €', 'x;p/A;1,659 €/B;12,50 €', [['A', 1.659], ['B', 12.5]]],
  ['€1.659 beside €66.36', 'x,l,t/A,€1.659,€66.36/B,€1.729,€54.46', [['A', 1.659, 66.36], ['B', 1.729, 54.46]]],
  ['€1.659 alone', 'x,l/A,€1.659/B,€1.729', [['A', 1.659], ['B', 1.729]], '€1.659'],
  ['$1.250', 'x,l/A,$1.250/B,$2.419', [['A', 1.25], ['B', 2.419]], '$1.250'],
  ['1.250 USD beside 12.50 USD', 'x,p/A,1.250 USD/B,"1,250 USD"/C,12.50 USD', [['A', 1.25], ['B', 1250], ['C', 12.5]]],
  ['a decimal point in the column', 'x;p/A;2.000/B;1.5', [['A', 2], ['B', 1.5]]],
  ['a comma file', 'x,p/A,2.000/B,3.500', [['A', 2], ['B', 3.5]], '2.000'],
  ['1,234 in a ; file', 'x;p/A;1,234/B;2,500', [['A', 1.234], ['B', 2.5]]],
  ['0.125', 'x;p/A;0.125/B;2.250', [['A', 0.125], ['B', 2.25]]],
  ['coordinates', 'x;lat;lon/A;45.421;-75.697/B;43.653;-79.383', [['A', 45.421, -75.697], ['B', 43.653, -79.383]], '45.421'],
  ['coordinates without their minus', 'x;a;b/A;45.421;75.697/B;43.653;79.383', [['A', 45.421, 75.697], ['B', 43.653, 79.383]], '45.421'],
  ['weights with a plain 5', 'x;Weight/A;2.375/B;5/C;1.120', [['A', 2.375], ['B', 5], ['C', 1.12]], '2.375'],
  ['weights that end in 0', 'x;Gewicht/A;2.500/B;1.250', [['A', 2.5], ['B', 1.25]], '2.500'],
  ['a heading of money and weight', 'x;Total kg/A;2.500/B;1.250', [['A', 2.5], ['B', 1.25]], '2.500'],
  ['seconds', 'x;s/A;12.345/B;11.980/C;9', [['A', 12.345], ['B', 11.98], ['C', 9]], '12.345'],
  ['money with a plain 5', 'x;Preis/A;4.250/B;5', [['A', 4.25], ['B', 5]], '4.250'],
  ['nothing tells', 'x;y/A;2.000/B;500', [['A', 2], ['B', 500]], '2.000'],
  /* currencies without cents */
  ['JPY', 'x;p;m/A;12,000 JPY;1,5/B;JPY 3,500;2', [['A', 12000, 1.5], ['B', 3500, 2]]],
  ['¥', 'x;p;m/A;12,000 ¥;1,5/B;3,500 ¥;2', [['A', 12000, 1.5], ['B', 3500, 2]]],
  ['KRW with a point', 'x,p,m/A,12.000 KRW,1.5/B,3.500 KRW,2.5', [['A', 12000, 1.5], ['B', 3500, 2.5]]],
  /* another currency's amounts say little */
  ['1.250 € beside dollars', 'x,p,q/A,1.250 €,$12.50/B,2.500 €,$13.50', [['A', 1.25, 12.5], ['B', 2.5, 13.5]], '1.250 €'],
  ['1.250 EUR beside USD', 'x,p,q/A,1.250 EUR,12.50 USD/B,2.500 EUR,13.50 USD', [['A', 1.25, 12.5], ['B', 2.5, 13.5]], '1.250 EUR'],
  ['1.250 € beside dollars, ;', 'x;p;q/A;1.250 €;$12.50/B;2.500 €;$13.50', [['A', 1.25, 12.5], ['B', 2.5, 13.5]], '1.250 €'],
  /* days */
  ['days under Buchung', 'Buchung;Betrag/02.10;25,00/03.10;30,00', [['02.10', 25], ['03.10', 30]]],
  ['days under Tag', 'Tag;Betrag/02.10;25/12.11;30', [['02.10', 25], ['12.11', 30]]],
  ['2.10 and 3.05', 'x;Wert/A;2.10/B;3.05', [['A', 2.1], ['B', 3.05]]],
  ['12.05 and 10.10', 'x;Wert/A;12.05/B;10.10', [['A', 12.05], ['B', 10.1]]],
];
/* the tables of a PDF (| between cells, / between lines), then the values of the first one's cells */
const PDFS: [name: string, tables: string[], values: Record<string, number | undefined>, said?: string][] = [
  ['the invoice', ['Menge|Preis|Summe/2|1.250 €|2.500 €/3|1.500 €|4.500 €/1|2.300 €|2.300 €/|MwSt|1.767,00 €'], { B2: 1250, C2: 2500, B3: 1500, C3: 4500, B4: 2300, C4: 2300, C5: 1767 }],
  ['the invoice without its comma', ['Menge|Preis|Summe/2|1.250 €|2.500 €/3|1.500 €|4.500 €/1|2.300 €|2.300 €'], { B2: 1250, C2: 2500, B3: 1500, C3: 4500, B4: 2300, C4: 2300 }, '1.250 €'],
  ['one of each', ['N|P|S/1|1.250 €|1.250 €/1|3.400 €|3.400 €'], { B2: 1250, C2: 1250, B3: 3400, C3: 3400 }, '1.250 €'],
  ['brackets and a minus after the euro', ['N|P/1|12.500 €/2|(8.250 €)/3|4.250 €/4|1.250 €-'], { B2: 12500, B3: -8250, B4: 4250, B5: -1250 }, '12.500 €'],
  ['one of each, a comma beside', ['N|P|S|V/1|1.250 €|1.250 €|4,90 €/1|2.300 €|2.300 €|4,90 €'], { B2: 1250, C2: 1250, D2: 4.9, B3: 2300 }],
  ['a sum line', ['N|P|S/1|1.250 €|1.250 €/2|2.300 €|4.600 €/Summe||5.850 €'], { B2: 1250, C2: 1250, B3: 2300, C3: 4600, C4: 5850 }, '1.250 €'],
  ['dollars the same way', ['N|P|S/2|$1.250|$2.500'], { B2: 1.25, C2: 2.5 }, '$1.250'],
  ['a price per litre, by its total', ['D|Litres|Price|Total/2 May|40.00|€1.659|€66.36'], { C2: 1.659, D2: 66.36 }],
  ['$1.125 by its total', ['P|Q|U|T/a|400|$1.125|$450'], { C2: 1.125, D2: 450 }],
  ['€1.125 by its total', ['P|Q|U|T/a|400|€1.125|€450'], { C2: 1.125 }],
  ['€1.125 by its total, thousands', ['P|Q|U|T/a|4|€1.125|€4500'], { C2: 1125 }],
  ['fuel, and weights elsewhere', ['I|L|P|B/a|1,659 €|4,98 €|1.250 €/b|1,729 €|12,50 €|2.500 €', 'Part|W/x|1.5/y|2.25'], { B2: 1.659, C2: 4.98, D2: 1250, B3: 1.729 }],
  ['a version beside the price', ['V|P/2.15|1.250 €'], { A2: 2.15, B2: 1250 }, '1.250 €'],
  ['1.30 € beside it', ['A|P|Q/a|1.250 €|1.30 €'], { B2: 1.25, C2: 1.3 }],
  ['£1.429', ['S|P/N|£1.429'], { B2: 1.429 }, '£1.429'],
  ['€1.659 alone', ['S|P/N|€1.659'], { B2: 1.659 }, '€1.659'],
  ['$1.250 alone', ['S|P/N|$1.250'], { B2: 1.25 }, '$1.250'],
  ['1.250 € alone', ['S|P/N|1.250 €/M|300 €'], { B2: 1250, B3: 300 }, '1.250 €'],
  ['€1.125 beside €45.10 elsewhere', ['S|P/N|€1.125', 'S|P/N|€45.10'], { B2: 1.125 }],
  ['1.250 € beside dollars', ['S|P|Q/N|1.250 €|$12.50'], { B2: 1.25, C2: 12.5 }, '1.250 €'],
  ['1.250 € and dollars elsewhere', ['S|P/N|1.250 €', 'S|P/N|$12.50'], { B2: 1.25 }, '1.250 €'],
  ['a list 1,2 beside $1,234', ['A|R|P/a|1,2|$1,234'], { C2: 1234 }],
  ['a list beside 1.5', ['A|X|Y/a|10,20|1.5/b|30,40|2.5'], { C2: 1.5, C3: 2.5 }],
  ['1,250 alone', ['A|P/a|1,250/b|$3,500'], { B2: 1250, B3: 3500 }],
  ['a bare 1.250', ['A|P/a|1.250/b|2.375'], { B2: 1.25, B3: 2.375 }, '1.250'],
  ['yen beside a decimal comma', ['A|P|Q/a|12,000 ¥|1,5/b|3.500 ¥|2,5'], { B2: 12000, C2: 1.5, B3: 3500 }],
  ['days under Buchung', ["Buchung|Betrag/02.10|1'234.50/03.10|25.00/12.11|30.00"], { A2: undefined, A3: undefined, A4: undefined, B2: 1234.5, B3: 25 }],
  ['days under Tag', ['Tag|Betrag/02.10|25.00/12.11|30.00'], { A2: undefined, A3: undefined, B2: 25 }],
  ['amounts 2.10 and 3.05', ['I|P/x|2.10/y|3.05'], { B2: 2.1, B3: 3.05 }],
  ['amounts 12.05 and 10.10', ['I|P/x|12.05/y|10.10'], { B2: 12.05, B3: 10.1 }],
];
/* words on paper; "said": the cell is marked for the person to check */
const PAPERS: [name: string, table: string, values: (number | null)[][], said?: string][] = [
  ['days under Buchung', 'Buchung|Betrag/02.10|25.00/03.10|30.00', [[null, 25], [null, 30]]],
  ['days without a heading word', 'Tag|Betrag/02.10|25.00/12.11|30.00', [[null, 25], [null, 30]]],
  ['2.10 under Wert', 'Posten|Wert/Tee|2.10/Brot|3.05', [[null, 2.1], [null, 3.05]]],
  ['12.05 and 10.10', 'Item|Price/Tea|12.05/Cake|10.10', [[null, 12.05], [null, 10.1]]],
  ['1.250 €', 'Teil|Preis/a|1.250 €/b|300 €', [[null, 1250], [null, 300]], '1.250 €'],
  ['1.659 € beside 66.36 €', 'Teil|Preis/a|1.659 €/b|66.36 €', [[null, 1.659], [null, 66.36]], '1.659 €'],
  ['a bare 1.250', 'Part|Weight/a|1.250/b|2.375', [[null, 1.25], [null, 2.375]], '1.250'],
];

const grid = (s: string) => s.split('/').map(r => r.split('|'));
const NOTE = / may be a thousand and more or a decimal/;
describe('amounts are read one way', () => {
  it.each(FILES)('file: %s', (_n, file, values, said) => {
    const tb = readTable(strToU8(file.replace(/\//g, '\n')), 'a.csv'), s = tableSheet(tb, 'S'), c = bookCalc(() => [s]);
    expect(values.map((r, i) => r.map((_, k) => c.value('S', i + 1, k)))).toEqual(values);
    expect(tb.notes.find(n => NOTE.test(n))?.split(NOTE)[0]).toBe(said);
    const base = M.tableFrom('t', settled(readTable(strToU8(file.replace(/\//g, '\n')), 'a.csv').rows));
    expect(base.rows.map(r => base.fields.map(f => r.v[f.id]))).toEqual(values);
  });
  it.each(PDFS)('PDF: %s', (_n, tables, values, said) => {
    const sheets = tables.map((t, i) => ({ name: `T${i}`, rows: grid(t) })), xml = strFromU8(unzipSync(buildXlsx(sheets, 'x'))['xl/worksheets/sheet1.xml']);
    const got = Object.fromEntries([...xml.matchAll(/r="([A-Z]\d+)"[^>]*><v>([^<]*)/g)].map(m => [m[1], Number(m[2])]));
    expect(Object.fromEntries(Object.keys(values).map(k => [k, got[k]]))).toEqual(values);
    expect(unclearAmount(sheets)).toBe(said);
  });
  it.each(PAPERS)('paper: %s', (_n, table, values, said) => {
    const rows = grid(table), p = readPaper(rows.flatMap((row, i) => row.flatMap((s, j) => (s ? [{ s, x: [10, 200, 400][j], y: 100 + i * 20, w: s.length * 6, h: 10, c: 99 }] : []))));
    expect(p.nums.slice(1)).toEqual(values);
    if (said) expect(p.flags.map(f => p.rows[f.r][f.c])).toContain(said);
  });
});
