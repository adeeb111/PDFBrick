// @vitest-environment happy-dom
// Sheets, Database, dashboards and Word: cut cells take their notes and links along, 0,125 is no 125, a total row is
// not one more record, text in JSON stays text, List Number 2 stays set in, and euro amounts of a CSV are numbers.
import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { key, readXlsx, tableSheet, writeXlsx, type Move, type Sheet } from '../src/office/sheet-io';
import { mergeXlsx } from '../src/office/package';
import { brokenPart } from '../src/office/check-package';
import { readTable } from '../src/office/delimited';
import { asWritten, csvFileBytes, csvShape } from '../src/office/sheet-csv';
import { literal, numberIn } from '../src/office/formula';
import { amount } from '../src/database/model';
import { analyse } from '../src/office/dashboard-data';
import { jsonRows, jsonSheet, jsonText } from '../src/office/json-table';
import { bookCalc } from '../src/office/book-calc';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';

const ledger = new Uint8Array(readFileSync('tests/fixtures/v121/xl-ledger.xlsx'));
const parts = (b: Uint8Array, re: RegExp) => { const z = unzipSync(b); return Object.keys(z).filter(n => re.test(n)).map(n => strFromU8(z[n])).join(''); };
/* where the notes, their boxes (row, column) and the links are */
const places = (b: Uint8Array) => ({
  notes: [...parts(b, /comments[^/]*\.xml$/).matchAll(/<comment\b[^>]*\bref="([^"]*)"/g)].map(m => m[1]).sort(),
  boxes: [...parts(b, /\.vml$/).matchAll(/<x:Row>\s*(\d+)[\s\S]*?<x:Column>\s*(\d+)/g)].map(m => `${m[1]},${m[2]}`).sort(),
  links: [...parts(b, /sheet1\.xml$/).matchAll(/<hyperlink\b[^>]*\bref="([^"]*)"/g)].map(m => m[1]).sort(),
});
const saved = (moves: Move[]) => { const book = readXlsx(ledger); book[0].moves = moves; const out = mergeXlsx(ledger, writeXlsx(book, 'T'), book); expect(brokenPart(out, 'xlsx', ledger)).toBeNull(); return places(out); };
const Clip = class extends Event { clipboardData: unknown; constructor(n: string, o: EventInit & { clipboardData?: unknown }) { super(n, { bubbles: true, cancelable: true, ...o }); this.clipboardData = o.clipboardData; } };

it('Sheets: cut and paste takes the notes and links of the file along, and Undo brings them back', async () => {
  vi.stubGlobal('ClipboardEvent', Clip);
  const { openSheet, sheetInFront } = await import('../src/office/sheet');
  openSheet({ name: 'ledger.xlsx', bytes: ledger });
  const grid = document.querySelector<HTMLElement>('.sheetapp .grid')!, kd = (k: string, o = {}) => grid.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
  const kinds = new Map<string, string>(), clipboardData = { setData: (t: string, v: string) => { kinds.set(t, v); }, getData: (t: string) => kinds.get(t) ?? '' };
  const now = () => { const book = structuredClone(sheetInFront()!.sheets) as Sheet[]; return places(mergeXlsx(ledger, writeXlsx(book, 'T'), book)); }, was = places(ledger);
  expect(was).toEqual({ notes: ['B2', 'B3', 'B4'], boxes: ['1,1', '2,1', '3,1'], links: ['B2', 'B3', 'B4'] });
  kd('ArrowRight'); kd('ArrowDown'); grid.dispatchEvent(new Clip('cut', { clipboardData }));
  for (let i = 0; i < 6; i++) kd('ArrowDown'); kd('ArrowRight'); kd('ArrowRight'); grid.dispatchEvent(new Clip('paste', { clipboardData }));
  expect(now()).toEqual({ notes: ['B3', 'B4', 'D8'], boxes: ['2,1', '3,1', '7,3'], links: ['B3', 'B4', 'D8'] });
  kd('z', { ctrlKey: true }); expect(now()).toEqual({ ...was });
  /* the cut taken back too, then pasted: the cells are where they were, and so are their notes */
  kd('z', { ctrlKey: true }); expect(now()).toEqual(was);
  grid.dispatchEvent(new Clip('paste', { clipboardData })); expect(now().notes).toEqual(was.notes);
  document.querySelectorAll('.sheetapp, .dialog-wrap, .menu').forEach(e => e.remove()); vi.unstubAllGlobals();
});
it('Excel files: a moved block replaces the notes it lands on, with rows put in before and after', () => {
  const cut = (r: number, dr: number, dc = 0) => ({ cut: { r1: r, c1: 1, r2: r, c2: 1 }, dr, dc });
  expect(saved([cut(1, 1)])).toEqual({ notes: ['B3', 'B4'], boxes: ['2,1', '3,1'], links: ['B3', 'B4'] });
  expect(saved([{ row: true, at: 0, d: 1 }, cut(2, 10, 3), { row: true, at: 0, d: 1 }]).notes).toEqual(['B5', 'B6', 'E14']);
  /* a block pasted over part of itself */
  expect(saved([{ cut: { r1: 1, c1: 1, r2: 3, c2: 1 }, dr: 1, dc: 0 }]).links).toEqual(['B3', 'B4', 'B5']);
});
it('0,125 is a decimal, never the thousands of 125', () => {
  expect(['0,125', '-0,125', '1,250', '1,250.5', '10,125', '0,5', '0'].map(s => amount(s)?.v)).toEqual([0.125, -0.125, 1250, 1250.5, 10125, 0.5, 0]);
  expect(['0,125', '1,250', '0'].map(literal)).toEqual(['0,125', 1250, 0]);
  expect([numberIn('0,125'), numberIn('0,125,000'), numberIn('1,250')]).toEqual([0.125, null, 1250]);
  expect(readTable(strToU8('a\tb\n0,125\t2\n'), 'a.tsv').rows[1]).toEqual(['0.125', '2']);
});
it('Dashboards: the total row at the end is not one more record', async () => {
  const rows = [['Region', 'Amount', 'Qty'], ['North', '100', '1'], ['South', '250.50', '2'], ['North', '49.50', '3']], sum = (g: string[][]) => { const d = analyse(g, false); if ('error' in d) throw new Error(d.error); return [d.rows, d.kpis[0].value, !!d.noTotal]; };
  expect(sum(rows)).toEqual([3, 400, false]);
  for (const l of ['Total', 'TOTAL:', 'Grand total', 'Suma', 'المجموع', 'মোট', '合计']) expect(sum([...rows, [l, '400', '6']]), l).toEqual([3, 400, true]);
  /* a record whose name begins so, or numbers that are not the sum */
  for (const r of [['Total Sales', '90', '6'], ['Total', '400', '7'], ['West', '400', '6']]) expect(sum([...rows, r])[2], r.join()).toBe(false);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  const { tileSvg } = await import('../src/viz/dashboard');
  const s = await tileSvg({ id: 'T', kind: 'number', fields: { value: 1 }, title: 'x', src: 'f:a', srcName: 'a', grid: [...rows, ['Total', '400', '6']] }, 400, 150);
  expect(s.svg).toContain('>400<'); expect(s.notes).toEqual(['The total row at the end is not counted.']);
  vi.unstubAllGlobals();
});
it('JSON: text stays text and a number stays a number', () => {
  const read = (j: string) => { const rows = jsonRows(j), s = jsonSheet(rows, 'J', [...jsonText]), c = bookCalc(() => [s]); return rows.slice(1).map((r, i) => r.map((_v, k) => c.value(s.name, i + 1, k))); };
  expect(read('[{"a":"12E4","b":"00123","c":"1.50","d":12.5,"e":120000,"f":"2024-01-31","g":"true","h":true,"i":"\\u0001x","j":["1","2"],"k":["12E4"]}]')).toEqual([['12E4', '00123', '1.50', 12.5, 120000, 45322, 'true', true, '\u0001x', '1, 2', '12E4']]);
  expect(read('[["n"],["12E4"],[7]]')).toEqual([['12E4'], [7]]);
  expect(read(`{"a":1,"o":{"p":"5"}}`)).toEqual([["a", 1], ["o.p", "5"]]);
});
it('Word: List Number 2 and List Bullet 3 stay set in, also after a save', () => {
  const z = unzipSync(htmlToDocx('<p>x</p>', { w: 595, h: 842, margin: 72 }, 'T'));
  const style = (id: string, name: string, num: number) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:pPr>${num ? `<w:numPr><w:numId w:val="${num}"/></w:numPr>` : ''}</w:pPr></w:style>`;
  const abs = (i: number, fmt: string, left: number) => `<w:abstractNum w:abstractNumId="${i}"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${fmt === 'bullet' ? '•' : '%1.'}"/><w:pPr><w:ind w:left="${left}" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>`;
  z['word/numbering.xml'] = strToU8(`<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${abs(1, 'decimal', 360)}${abs(2, 'decimal', 720)}${[1, 2].map(n => `<w:num w:numId="${n}"><w:abstractNumId w:val="${n}"/></w:num>`).join('')}</w:numbering>`);
  z['word/styles.xml'] = strToU8(strFromU8(z['word/styles.xml']).replace('</w:styles>', `${style('ListNumber', 'List Number', 1)}${style('ListNumber2', 'List Number 2', 2)}${style('ListBullet3', 'List Bullet 3', 0)}</w:styles>`));
  const p = (s: string, w: string) => `<w:p><w:pPr><w:pStyle w:val="${s}"/></w:pPr><w:r><w:t>${w}</w:t></w:r></w:p>`;
  z['word/document.xml'] = strToU8(strFromU8(z['word/document.xml']).replace(/<w:body>[\s\S]*?(?=<w:sectPr)/, `<w:body>${p('ListNumber', 'one')}${p('ListNumber2', 'in a')}${p('ListNumber2', 'in b')}${p('ListNumber', 'two')}${p('Normal', 'then')}${p('ListBullet3', 'dot')}`));
  const depth = (b: Uint8Array) => { const d = document.createElement('div'); d.innerHTML = docxToHtml(b).html; const at = (w: string) => { const li = [...d.querySelectorAll('li')].reverse().find(l => l.textContent!.trim() === w || l.firstChild?.textContent?.trim() === w)!; let n = 0; for (let e: Element | null = li; e; e = e.parentElement) if (/^[OU]L$/.test(e.tagName)) n++; return `${li.parentElement!.tagName}${n}`; }; return ['one', 'in a', 'in b', 'two', 'dot'].map(at); };
  const file = zipSync(z), want = ['OL1', 'OL2', 'OL2', 'OL1', 'UL3'];
  expect(depth(file)).toEqual(want);
  expect(docxToHtml(file).html.match(/start="/g)).toBeNull();
  expect(depth(htmlToDocx(docxToHtml(file).html, { w: 595, h: 842, margin: 72 }, 'T'))).toEqual(want);
});
it('CSV: amounts with their sign are numbers, look the same and are written back the same', () => {
  const text = 'a;b;c;d;e;f\r\n€ 1.250,00;1.250,00 €;-€5,50;+5;+49 170 1234567;€ 1,250', f = strToU8(text), s = tableSheet(readTable(f, 'a.csv'), 'a'), c = bookCalc(() => [s]);
  const v = [0, 1, 2, 3, 4, 5].map(k => c.value('a', 1, k));
  expect(v).toEqual([1250, 1250, -5.5, '+5', '+49 170 1234567', 1250]);
  expect(s.styles.get(key(1, 0))).toEqual({ fmt: 'currency', cur: 'EUR' });
  const back = [0, 1].map(r => [0, 1, 2, 3, 4, 5].map(k => { const x = c.value('a', r, k); return asWritten(s, r, k, x) ?? String(x); }));
  expect(new TextDecoder().decode(csvFileBytes(back, csvShape(f, 'a.csv')))).toBe(text);
  const us = tableSheet(readTable(strToU8('a,b\n"$1,250.00",x'), 'a.csv'), 'a'), u = bookCalc(() => [us]).value('a', 1, 0);
  expect([u, asWritten(us, 1, 0, u)]).toEqual([1250, '$1,250.00']);
  /* restyled in another currency: no longer as it was written */
  s.styles.set(key(1, 0), { fmt: 'currency', cur: 'GBP' }); expect(asWritten(s, 1, 0, 1250)).toBeUndefined();
  expect(['€1,5', '€ 0.250,00', '1250,00', '1.250,00'].map(literal)).toEqual(['€1,5', '€ 0.250,00', '1250,00', '1.250,00']);
});
