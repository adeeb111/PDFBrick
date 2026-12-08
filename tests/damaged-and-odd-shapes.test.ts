// @vitest-environment happy-dom
// Damaged pictures, odd tables and crowded charts: one bad part never stops the whole document.
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { htmlToDocx } from '../src/office/docx-io';
import { groupParts } from '../src/office/pptx-io';
import { fromBase64, imageSize, x } from '../src/rebuild/ooxml';
import { captionTable, mergeCells, tableToText } from '../src/text/word';
import { offlineRtf } from '../src/tools/convert/office-to-pdf';
import { vizSvg } from '../src/viz/render';

describe('pictures', () => {
  it('a cut PNG and damaged base64 leave only that picture out of a Word file', () => {
    expect(imageSize(new Uint8Array([0x89, 0x50]))).toEqual({ w: 100, h: 100 });
    expect(fromBase64('%%%')).toBeNull();
    const doc = strFromU8(unzipSync(htmlToDocx('<p>Before</p><p><img src="data:image/png;base64,%%%"></p><p><img src="data:image/png;base64,iVBORw=="></p><p>After</p>', { w: 595, h: 842, margin: 72 }, 'T'))['word/document.xml']);
    expect(doc).toContain('Before'); expect(doc).toContain('After');
    expect(doc.match(/<w:drawing>/g)?.length).toBe(1);
    expect(doc).not.toContain('NaN');
  });
  it('half of a two-part letter is not written into an Office file; a whole one is', () => {
    expect(x('a\uD83Db\uDE00c\u{1F600}')).toBe('abc\u{1F600}');
  });
  it('shapes with no place of their own are not grouped', () => {
    expect(groupParts([{ item: 'a', xml: '<p:sp/>' }, { item: 'b', xml: '<p:sp/>' }], new Set(['a', 'b']))).toBeNull();
  });
});

describe('tables in Write', () => {
  const root = (html: string) => { document.body.innerHTML = `<div id="ed" contenteditable="true">${html}</div>`; return document.getElementById('ed')!; };
  const select = (a: Element, b: Element) => { const r = document.createRange(); r.setStart(a.firstChild!, 0); r.setEnd(b.firstChild!, 1); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); };
  const cell = (id: string) => document.getElementById(id)!;
  it('a column of cells merges as a block, not the cells beside it', () => {
    const ed = root('<table><tbody><tr><td>a</td><td id="b">b</td><td>c</td></tr><tr><td>d</td><td id="e">e</td><td>f</td></tr></tbody></table>');
    select(cell('b'), cell('e')); mergeCells();
    const rows = [...ed.querySelectorAll('tr')].map(r => [...r.cells].map(q => q.textContent));
    expect(rows).toEqual([['a', 'be', 'c'], ['d', 'f']]);
    expect([cell('b').getAttribute('rowspan'), (cell('b') as HTMLTableCellElement).colSpan]).toEqual(['2', 1]);
  });
  it('a table with merged cells becomes text with its columns in line', () => {
    const ed = root('<table><tbody><tr><td rowspan="2" id="a">a</td><td>b</td></tr><tr><td>d</td></tr><tr><td colspan="2">e</td></tr></tbody></table>');
    select(cell('a'), cell('a')); tableToText('|');
    expect([...ed.querySelectorAll('p')].map(p => p.textContent)).toEqual(['a|b', '|d', 'e|']);
  });
  it('a caption asked for inside a nested table names the table it is in', () => {
    const ed = root('<table><tbody><tr><td><table><tbody><tr><td id="in">x</td></tr></tbody></table></td></tr></tbody></table>');
    select(cell('in'), cell('in')); captionTable('Table', 'Sizes', ed);
    expect(ed.firstElementChild!.textContent).toBe('Table 1: Sizes');
  });
});

it('objects nested thousands deep in RTF are left out instead of stopping the conversion', () => {
  const n = 3000, rtf = `{\\rtf1 ${'{\\object\\objautlink{\\result '.repeat(n)}x${'}}'.repeat(n)} end}`;
  expect(new TextDecoder().decode(offlineRtf(new TextEncoder().encode(rtf)))).toContain('end}');
});

it('crowded and tiny charts have no negative sizes', async () => {
  const flow = [['From', 'To', 'Amount'], ...Array.from({ length: 120 }, (_, i) => ['Start', `Step ${i}`, String(i + 1)])];
  const s = (await vizSvg('sankey', flow, { from: 0, to: 1, value: 2 } as never, '', 400, 260, {})).svg;
  expect(s).toContain('<path'); expect(s).not.toMatch(/(?:width|height)="-|NaN/);
  const heat = [['R', 'C', 'V'], ...Array.from({ length: 60 }, (_, i) => [`r${i}`, `c${i % 3}`, String(i)])];
  expect((await vizSvg('heatmap', heat, { row: 0, col: 1, value: 2 } as never, '', 120, 90, {})).svg).not.toMatch(/(?:width|height|font-size)="-|NaN/);
});
