// @vitest-environment happy-dom
// 0.7.1 PT fixes in PDF to Word / PowerPoint / Excel, Tables to Excel, Write's Save as Excel and Paper to Data.
import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { toLines, findTables, toParas, type RDoc, type Para } from '../src/rebuild/extract';
import { buildXlsx, numberOf, tableRows, csvCell } from '../src/rebuild/xlsx';
import { buildDocx } from '../src/rebuild/docx';
import { buildPptx } from '../src/rebuild/pptx';
import { readPaper, paperBook, readNumber, type OcrWord } from '../src/paper/table';
import { key } from '../src/office/sheet-io';
import { show, literal } from '../src/office/formula';

const run = (text: string, x: number, y: number, size = 10) => ({ text, rect: { origin: { x, y }, size: { width: text.length * size * 0.5, height: size } }, fontSize: size, font: { name: 'Helvetica', weight: 400, italic: false }, color: { red: 0, green: 0, blue: 0 } });
const span = (text: string, o: Partial<Para['spans'][0]> = {}) => ({ text, size: 11, bold: false, italic: false, color: '000000', font: 'Arial', ...o });
const para = (spans: Para['spans'], o: Partial<Para> = {}): Para => ({ kind: 'para', x: 72, y: 72, w: 300, h: 14, spans, size: 11, align: 'left', heading: 0, list: false, ...o });
const sheet1 = (rows: string[][]) => strFromU8(unzipSync(buildXlsx([{ name: 'S', rows }], 'T'))['xl/worksheets/sheet1.xml']);

describe('numbers in Excel from PDF tables', () => {
  it('PT-013 digit strings over 15 digits stay text', () => {
    expect(numberOf('12345678901234567890')).toBeNull();
    expect(sheet1([['Account'], ['12345678901234567890']])).toContain('<t xml:space="preserve">12345678901234567890</t>');
  });
  it('PT-214 currency, bracketed negatives and decimal commas become numbers', () => {
    expect(numberOf('$1,234.50')).toEqual({ n: 1234.5, s: 3 });
    expect(numberOf('(250.00)')?.n).toBe(-250);
    expect(numberOf('1 234,56')?.n).toBe(1234.56);
    expect(numberOf('12%')).toEqual({ n: 0.12, s: 2 });
    expect(numberOf('00042')).toBeNull();
    expect(sheet1([['Amount'], ['$1,234.50']])).toContain('<c r="A2" s="3"><v>1234.5</v></c>');
  });
});

describe('Tables to Excel as CSV', () => {
  it('PT-037 formula text is guarded the way Sheets guards it; numbers are not', () => {
    expect(csvCell('=SUM(A1:A9)')).toBe("'=SUM(A1:A9)");
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell('=HYPERLINK("x","y")')).toBe(`"'=HYPERLINK(""x"",""y"")"`);
    expect(csvCell('-250.00')).toBe('-250.00');
    expect(csvCell('plain')).toBe('plain');
  });
});

describe('PDF to Word and PowerPoint', () => {
  it('PT-212 a word broken at a line end with PDFium\'s hyphen joins up', () => {
    const lines = toLines([run('A short exam￾', 72, 100), run('ple of each kind.', 72, 112)] as never);
    const p = toParas(lines, 595, 10);
    expect(p[0].spans.map(s => s.text).join('')).toBe('A short example of each kind.');
  });
  it('PT-213 a cell wrapped onto a second line stays in its cell', () => {
    const rows: [number, string, number][][] = [
      [[72, 'Code', 0], [150, 'Description', 0], [400, 'Amount', 0]],
      [[72, '00041', 0], [150, 'Office rent for the', 0], [400, '1,200.00', 0]],
      [[150, 'wider region', 0]],
      [[72, '00042', 0], [150, 'Refund', 0], [400, '(250.00)', 0]],
      [[72, '00043', 0], [150, 'Supplies', 0], [400, '80.00', 0]],
    ];
    const runs = rows.flatMap((r, i) => r.map(([x, t]) => run(t, x, 100 + i * 14)));
    const { tables } = findTables(toLines(runs as never));
    expect(tables).toHaveLength(1);
    expect(tables[0].rows).toEqual([['Code', 'Description', 'Amount'], ['00041', 'Office rent for the wider region', '1,200.00'], ['00042', 'Refund', '(250.00)'], ['00043', 'Supplies', '80.00']]);
  });
  const doc = (pages: RDoc['pages']): RDoc => ({ pages, bodySize: 11 });
  it('PT-215 PowerPoint text sizes stay within 1 pt to 4000 pt', () => {
    const z = unzipSync(buildPptx(doc([{ w: 595, h: 842, blocks: [para([span('Fine print', { size: 0.5 })])] }]), 'flow', 'T'));
    expect(strFromU8(z['ppt/slides/slide1.xml'])).toContain('sz="100"');
  });
  it('PT-216 Word paragraph properties in schema order (alignment last)', () => {
    for (const mode of ['flow', 'layout'] as const) {
      const x = strFromU8(unzipSync(buildDocx(doc([{ w: 595, h: 842, blocks: [para([span('Title')], { align: 'center' })] }]), mode, 'T'))['word/document.xml']);
      expect(x).toMatch(/<w:spacing [^>]*\/><w:jc w:val="center"\/><\/w:pPr>/);
    }
  });
  it('PT-465 links on the page stay links', () => {
    const d = doc([{ w: 595, h: 842, blocks: [para([span('Visit '), span('the project site', { link: 'https://example.com/' })])] }]);
    const z = unzipSync(buildDocx(d, 'flow', 'T'));
    expect(strFromU8(z['word/document.xml'])).toMatch(/<w:hyperlink r:id="rIdLink1">.*the project site/);
    expect(strFromU8(z['word/_rels/document.xml.rels'])).toContain('Target="https://example.com/" TargetMode="External"');
    const p = unzipSync(buildPptx(d, 'flow', 'T'));
    expect(strFromU8(p['ppt/slides/slide1.xml'])).toMatch(/<a:hlinkClick r:id="rIdH\d+"\/><\/a:rPr><a:t>the project site/);
  });
  it('PT-466 a landscape page in the editable Word file is a landscape section', () => {
    const x = strFromU8(unzipSync(buildDocx(doc([{ w: 595, h: 842, blocks: [para([span('one')])] }, { w: 842, h: 595, blocks: [para([span('two')])] }]), 'flow', 'T'))['word/document.xml']);
    const sizes = [...x.matchAll(/<w:pgSz w:w="(\d+)" w:h="(\d+)"/g)].map(m => [Number(m[1]), Number(m[2])]);
    expect(sizes).toEqual([[11900, 16840], [16840, 11900]]);
  });
});

describe('Write, Save as Excel', () => {
  it('PT-217 spanned cells keep the columns they cover', () => {
    const t = new DOMParser().parseFromString('<table><tr><td rowspan="2">Region</td><td colspan="2">2024</td><td rowspan="2">Total</td></tr><tr><td>H1</td><td>H2</td></tr><tr><td>North</td><td>5</td><td>6</td><td>11</td></tr></table>', 'text/html').querySelector('table')!;
    expect(tableRows(t)).toEqual([['Region', '2024', '', 'Total'], ['', 'H1', 'H2', ''], ['North', '5', '6', '11']]);
  });
});

describe('Paper to Data', () => {
  const line = (y: number, cells: [number, string][]): OcrWord[] => cells.flatMap(([x, text]) => text.split(' ').map((s, i, all) => ({ s, x: x + all.slice(0, i).join(' ').length * 6 + (i ? 6 : 0), y, w: s.length * 6, h: 12, c: 95 })));
  it('PT-014 long digit runs, grouped IDs and two numbers side by side are not read as one number', () => {
    expect(readNumber('12345678901234567890')).toBeNull();
    expect(readNumber('4111 1111 1111 1111')).toBeNull();
    expect(readNumber('3 12.50')).toBeNull();
    expect(readNumber('1 234,56')?.v).toBe(1234.56);
  });
  it('PT-218, PT-219, PT-220 phone numbers stay one cell, whole numbers show as printed, leading zeros kept', () => {
    const t = readPaper([
      ...line(100, [[40, 'Customer'], [200, 'Phone'], [330, 'Since'], [400, 'Zip'], [470, 'Orders'], [540, 'Code']]),
      ...line(120, [[40, 'Example Company'], [200, '613 555 0199'], [330, '2019'], [400, '90210'], [470, '3'], [540, '0199']]),
      ...line(140, [[40, 'Second Shop'], [200, '613 555 0142'], [330, '2021'], [400, '10001'], [470, '12'], [540, '0142']]),
      ...line(160, [[40, 'Third Store'], [200, '416 555 0100'], [330, '2023'], [400, '60601'], [470, '7'], [540, '0100']]),
    ]);
    expect(t.rows[1]).toEqual(['Example Company', '613 555 0199', '2019', '90210', '3', '0199']);
    const s = paperBook([{ page: 0, t }])[0];
    const shown = t.rows[1].map((_, c) => { const st = s.styles.get(key(1, c)); const raw = s.cells.get(key(1, c)) ?? ''; return st?.fmt === 'text' ? raw : show(literal(raw), st?.fmt, st?.cur); });
    expect(shown).toEqual(['Example Company', '613 555 0199', '2019', '90210', '3', '0199']);
  });
});
