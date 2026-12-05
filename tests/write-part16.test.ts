// @vitest-environment happy-dom
// Write Part 16: table tools (borders by side, split cells and tables, a heading row repeated on each page, rows made
// the same height, AutoFit, sorting rows, text to a table and back, captions), Word's file keeping them, and find
// with whole words and wildcards, and the word count.
import { describe, it, expect, beforeEach } from 'vitest';
import * as W from '../src/text/word';
import { findPattern, wordCount } from '../src/text/replace';
import { paginate } from '../src/office/flow';
import { htmlToDocx, docxToHtml } from '../src/office/docx-io';
import { unzipSync, strFromU8 } from 'fflate';
import type { Prim } from '../src/draw/display';

let box: HTMLElement;
const put = (html: string) => { box.innerHTML = html; };
const caret = (el: Node, start = true) => { const r = document.createRange(); r.selectNodeContents(el); r.collapse(start); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); };
const table = (rows: string[][], attrs = '') => `<table data-style="grid" data-header="1" ${attrs} style="border-collapse:collapse;width:100%"><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table><p><br></p>`;

beforeEach(() => { document.body.innerHTML = '<div class="ork-frame" contenteditable="true"></div>'; box = document.querySelector('.ork-frame')!; });

describe('table tools', () => {
  it('borders by side for the selected cells', () => {
    put(table([['a', 'b'], ['c', 'd']]));
    const cells = box.querySelectorAll('td');
    const r = document.createRange(); r.setStart(cells[0], 0); r.setEnd(cells[3], 0); getSelection()!.removeAllRanges(); getSelection()!.addRange(r);
    W.cellBorders('none');
    expect([...cells].every(c => c.dataset.bd === 'top:none;right:none;bottom:none;left:none')).toBe(true);
    W.cellBorders('outside', '#FF0000');
    expect(cells[0].dataset.bd).toBe('top:#FF0000;right:none;bottom:none;left:#FF0000');
    expect(cells[3].dataset.bd).toBe('top:none;right:#FF0000;bottom:#FF0000;left:none');
    W.styleTable(box.querySelector('table')!);
    expect(cells[0].style.borderTop).toContain('solid');
    expect(cells[0].style.borderRight).toContain('none');
  });
  it('split a merged cell back, and a plain one in two', () => {
    put(table([['a', 'b'], ['c', 'd']]));
    const first = box.querySelector('td')!; first.colSpan = 2; first.rowSpan = 2;
    box.querySelectorAll('tr')[0].cells[1].remove(); box.querySelectorAll('tr')[1].innerHTML = '';
    caret(first); W.splitCell();
    expect([...box.querySelectorAll('tr')].map(tr => tr.cells.length)).toEqual([2, 2]);
    caret(box.querySelector('td')!); W.splitCell();
    expect([...box.querySelectorAll('tr')].map(tr => [...tr.cells].reduce((a, c) => a + c.colSpan, 0))).toEqual([3, 3]);
  });
  it('split the table above the caret\'s row', () => {
    put(table([['h'], ['1'], ['2']]));
    caret(box.querySelectorAll('td')[0]); expect(W.splitTable()).toBe(false);
    caret(box.querySelectorAll('td')[2]); W.splitTable();
    expect([...box.querySelectorAll('table')].map(t => t.rows.length)).toEqual([2, 1]);
  });
  it('sort rows under the heading by the caret\'s column', () => {
    put(table([['Name', 'n'], ['b', '10'], ['a', '9'], ['c', '100']]));
    caret(box.querySelectorAll('td')[1]); W.sortTable(false);
    expect([...box.querySelectorAll('tr')].map(tr => tr.cells[1].textContent)).toEqual(['n', '9', '10', '100']);
    W.sortTable(true);
    expect([...box.querySelectorAll('tr')].map(tr => tr.cells[0].textContent)).toEqual(['Name', 'c', 'b', 'a']);
  });
  it('text to a table and back', () => {
    put('<p>a\tb</p><p>c\td</p>'); box.focus();
    const r = document.createRange(); r.setStart(box.firstChild!, 0); r.setEnd(box.lastChild!, 1); getSelection()!.removeAllRanges(); getSelection()!.addRange(r);
    expect(W.textToTable('\t')).toBe(true);
    expect([...box.querySelectorAll('td')].map(c => c.textContent)).toEqual(['a', 'b', 'c', 'd']);
    caret(box.querySelector('td')!); W.tableToText(', ');
    expect([...box.querySelectorAll('p')].map(p => p.textContent)).toEqual(['a, b', 'c, d']);
  });
  it('a caption numbered among the tables, AutoFit and repeat', () => {
    put(table([['a']]) + table([['b']]));
    caret(box.querySelectorAll('td')[1]); W.captionTable('Table', 'Totals', box);
    expect(box.querySelector('p[data-caption]')!.textContent).toBe('Table 2: Totals');
    W.autoFit('contents'); expect(box.querySelectorAll('table')[1].dataset.fit).toBe('contents');
    W.repeatHeader(true); expect(box.querySelectorAll('table')[1].dataset.repeat).toBe('1');
  });
});

describe('a heading row repeated on each page', () => {
  it('pagination puts a copy of the row at the top of the next page and moves the rest down under it', () => {
    const run = (y: number, s: string): Prim => ({ t: 'run', id: 'F', x: 10, y, s, size: 10, color: '#000', font: 'F' } as Prim);
    /* a table from y=0 to 400, its heading 20 high, rows every 20; pages 100 high */
    const prims: Prim[] = [{ t: 'rect', id: '__rep:20', x: 0, y: 0, w: 300, h: 400, r: 0, stroke: '#000', fill: '#000', sw: 0 } as Prim];
    for (let k = 0; k < 20; k++) prims.push(run(k * 20 + 15, k ? `row${k}` : 'HEAD'));
    const pages = paginate(prims, 0, 100);
    expect(pages.length).toBeGreaterThan(4);
    for (const pg of pages.slice(1)) {
      const runs = pg.filter(p => p.t === 'run') as { s: string; y: number }[];
      expect(runs.find(r => r.s === 'HEAD')?.y).toBeCloseTo(15);
      expect(runs.every(r => r.s === 'HEAD' || r.y >= 20)).toBe(true);
    }
    const all = pages.flatMap(pg => (pg.filter(p => p.t === 'run') as { s: string }[]).map(r => r.s)).filter(s => s !== 'HEAD');
    expect(all).toEqual(Array.from({ length: 19 }, (_, k) => `row${k + 1}`));
  });
});

describe('Word files', () => {
  const page = { w: 595.28, h: 841.89, margin: 72 };
  it('keep cell sides, the repeated heading row, row heights and AutoFit to contents', async () => {
    const html = `<table data-style="grid" data-repeat="1" data-fit="contents" style="border-collapse:collapse"><tbody><tr style="height:40px"><td data-bd="top:none;right:#FF0000;bottom:none;left:none" style="border:0.75px solid #000;border-top:none;border-right:0.75px solid #FF0000;border-bottom:none;border-left:none">a</td></tr><tr><td>b</td></tr></tbody></table>`;
    const bytes = await htmlToDocx(html, page, 'T');
    const xml = strFromU8(unzipSync(bytes)['word/document.xml']);
    expect(xml).toContain('<w:tblHeader/>');
    expect(xml).toContain('<w:trHeight w:val="600"/>');
    expect(xml).toContain('<w:right w:val="single" w:sz="4" w:color="FF0000"/>');
    expect(xml).toContain('<w:top w:val="nil"/>');
    expect(xml).toContain('<w:tblLayout w:type="autofit"/>');
    const back = docxToHtml(bytes).html;
    expect(back).toContain('data-repeat="1"');
    expect(back).toContain('height:40px');
    expect(back).toContain('data-bd="top:none;right:#FF0000;bottom:none;left:none"');
  });
});

describe('find and count', () => {
  it('whole words and wildcards', () => {
    expect('cat concat Cat'.match(findPattern('cat', { whole: true })!)).toEqual(['cat', 'Cat']);
    expect('cat concat Cat'.match(findPattern('cat', { whole: true, matchCase: true })!)).toEqual(['cat']);
    expect('colour color'.match(findPattern('col?r', { wild: true })!)).toEqual(['color']);
    expect('a1b a22b'.match(findPattern('a*b', { wild: true })!)).toEqual(['a1b', 'a22b']);
    expect('1+1=2'.match(findPattern('1+1')!)).toEqual(['1+1']);
  });
  it('words in any script, characters and paragraphs', () => {
    put('<p>Hello world, again.</p><p>你好世界</p><p><br></p>');
    expect(wordCount(box)).toEqual({ words: 7, chars: [...'Helloworld,again.你好世界'].length, paras: 2 });
  });
});
