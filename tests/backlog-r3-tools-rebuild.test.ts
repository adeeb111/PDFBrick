/* Round-3 backlog, Rebuild (PDF to Word, PowerPoint, Excel and Markdown): tables over three pages in columns, numbers
   that stay text in Excel, Markdown lists and links, tiny type in Word, and a page border beside a table. */
import { describe, it, expect } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { joinTables } from '../src/rebuild/join';
import { numberOf, buildXlsx } from '../src/rebuild/xlsx';
import { toMarkdown } from '../src/rebuild/markdown';
import { buildDocx } from '../src/rebuild/docx';
import { toLines, findTables, type RPage, type Table, type Para, type Span } from '../src/rebuild/extract';
import { readNumber } from '../src/paper/table';

describe('a table over three pages in a page of columns (H3-25)', () => {
  const table = (rows: string[][]): Table => ({ kind: 'table', x: 50, y: 50, w: 200, h: 740, cols: [100, 100], rows, size: 10 });
  const para = (text: string): Para => ({ kind: 'para', x: 320, y: 50, w: 200, h: 20, spans: [{ text, size: 10, bold: false, italic: false, color: '000000', font: 'Arial' }], size: 10, align: 'left', heading: 0, list: false });
  const page = (...blocks: RPage['blocks']): RPage => ({ w: 595, h: 842, blocks });
  it('is one table when the middle page has text beside it', () => {
    const j = joinTables([page(table([['Name', 'Sum'], ['a', '1']])), page(table([['b', '2']]), para('beside')), page(table([['c', '3']]))]);
    expect((j[0].blocks[0] as Table).rows).toEqual([['Name', 'Sum'], ['a', '1'], ['b', '2'], ['c', '3']]);
    expect(j.map(p => p.blocks.length)).toEqual([1, 1, 0]);
  });
});

describe('numbers in Tables to Excel (T123-1, T123-2, T42-4, T46-4)', () => {
  it('reads a percent with a space before the sign', () => {
    expect(numberOf('12 %')).toEqual({ n: 0.12, s: 2 });
    expect(numberOf('(12.5 %)')?.n).toBeCloseTo(-0.125);
    expect(numberOf('12,5 %')?.n).toBeCloseTo(0.125);
  });
  it('reads rupees, with their own number format', () => {
    const r = numberOf('₹1,234.56');
    expect(r?.n).toBe(1234.56);
    const styles = strFromU8(unzipSync(buildXlsx([{ name: 'a', rows: [['x'], ['₹12.50']] }], 't'))['xl/styles.xml']);
    expect(styles).toContain('&quot;₹&quot;#,##0.00');
    expect(styles).toContain(`numFmtId="${164 + (r!.s! - 3)}"`);
    expect(numberOf('$1,234')).toEqual({ n: 1234, s: 3 });
  });
  it('reads Indian grouping', () => {
    expect(numberOf('1,23,456.78')?.n).toBe(123456.78);
    expect(numberOf('12,34,567')?.n).toBe(1234567);
    expect(numberOf('₹1,23,456.78')?.n).toBe(123456.78);
    expect(numberOf('1,23,45')).toBeNull();
  });
  it('reads thousands grouped with an apostrophe', () => {
    expect(numberOf("1'234.56")?.n).toBe(1234.56);
    expect(numberOf("1'234,56")?.n).toBe(1234.56);
    expect(numberOf('1’234’567')?.n).toBe(1234567);
    expect(readNumber("1'234.56")?.v).toBe(1234.56);
    expect(readNumber("12'34")).toBeNull();
  });
});

describe('Markdown (T123-3, T123-4, T37-3)', () => {
  const span = (text: string, more: Partial<Span> = {}): Span => ({ text, size: 10, bold: false, italic: false, color: '000000', font: 'Arial', ...more });
  const doc = (spans: Span[], list = false) => ({ bodySize: 10, pages: [{ w: 595, h: 842, blocks: [{ kind: 'para', x: 50, y: 50, w: 400, h: 12, spans, size: 10, align: 'left', heading: 0, list } as Para] }] });
  it('a bold list item keeps its number or bullet', () => {
    expect(toMarkdown(doc([span('1. First', { bold: true })], true)).trim()).toBe('1. **First**');
    expect(toMarkdown(doc([span('• Item', { bold: true })], true)).trim()).toBe('- **Item**');
    expect(toMarkdown(doc([span('1.', { bold: true }), span(' First')], true)).trim()).toBe('1. First');
  });
  it('two bold spans keep the space between them', () => {
    expect(toMarkdown(doc([span('1. ', { bold: true }), span('Item', { bold: true, size: 12 })])).trim()).toBe('**1.** **Item**');
  });
  it('a web link stays a link', () => {
    expect(toMarkdown(doc([span('See '), span('the site', { link: 'https://example.com/a (b)' })])).trim()).toBe('See [the site](https://example.com/a%20%28b%29)');
  });
});

describe('tiny type in Word (T123-5)', () => {
  it('a run under a quarter point is written one half point, not zero', () => {
    const d = { bodySize: 10, pages: [{ w: 595, h: 842, blocks: [{ kind: 'para', x: 50, y: 50, w: 400, h: 12, spans: [{ text: 'fine', size: 0.2, bold: false, italic: false, color: '000000', font: 'Arial' }], size: 0.2, align: 'left', heading: 0, list: false } as Para] }] };
    const xml = strFromU8(unzipSync(buildDocx(d, 'flow', 't'))['word/document.xml']);
    expect(xml).not.toContain('w:val="0"/>');
    expect(xml).toContain('<w:sz w:val="1"/>');
  });
});

describe('a page border beside a table (T122-1)', () => {
  const run = (text: string, x: number, y: number) => ({ text, rect: { origin: { x, y }, size: { width: text.length * 6, height: 10 } }, fontSize: 10, font: { name: 'Helvetica', weight: 400, italic: false }, color: { red: 0, green: 0, blue: 0 } });
  const runs = () => { const r = []; for (let i = 0; i < 6; i++) r.push(run(`Item${i}`, 72, 100 + i * 20), run(`${i}`, 240, 100 + i * 20)); return toLines(r as never); };
  it('does not stretch the table to the border', () => {
    const plain = findTables(runs(), []).tables[0];
    const bordered = findTables(runs(), [{ x: 560, top: 20, bottom: 820 }]).tables[0];
    expect(bordered.w).toBe(plain.w);
  });
  it('still takes the table\'s own right rule', () => {
    const t = findTables(runs(), [{ x: 400, top: 95, bottom: 215 }]).tables[0];
    expect(t.x + t.w).toBe(400);
    findTables([], []);
  });
});
