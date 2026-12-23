// @vitest-environment happy-dom
/* What stands in a file is never read as a pattern when the file is put together again: in a JavaScript replacement $&,
   $', $` and $$ mean something. "the $'s here" in a cell took everything after it out of the sheet. */
import { describe, it, expect } from 'vitest';
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { mergeDocx, mergeXlsx } from '../src/office/package';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { newSheet, readXlsx, writeXlsx } from '../src/office/sheet-io';
import { changeOffice, readOffice } from '../src/office/changes';
import { makeOffice } from '../src/office/make-file';

const ODD = ["the $'s here", 'R$&D', 'a$$b', 'x$`y', '$1 and $2'];

describe('a dollar sign in the contents', () => {
  it('Excel: cells, formulas, sheet names and number formats come back as they were', () => {
    const s = newSheet("Sales$"), two = newSheet('Two');
    [...ODD, '=TEXT(5,"[$$-409]#,##0.00")', '=A$1&B$2', "='Sales$'!A1", '9.5'].forEach((v, i) => s.cells.set(`${i},0`, v));
    s.styles.set('8,0', { fmt: 'currency', cur: 'USD' }); two.cells.set('0,0', "='Sales$'!A9");
    const orig = writeXlsx([s, two], 'x'), first = readXlsx(orig).map(b => [...b.cells]);
    for (const put of ['new', '=A$1&"$&"']) {
      const book = readXlsx(orig); book.forEach((b, i) => { b.from = i; });
      book[0].cells.set('20,0', put); book[0].cells.set('21,0', '3'); book[0].styles.set('21,0', { fmt: 'currency', cur: 'EUR' });
      const saved = mergeXlsx(orig, writeXlsx(book, 'x'), book), back = readXlsx(saved);
      first.forEach((cells, i) => { for (const [k, v] of cells) expect(back[i].cells.get(k), k).toBe(v); });
      expect(back[0].cells.get('20,0')).toBe(put);
      const codes = (b: Uint8Array) => strFromU8(safeUnzip(b)['xl/styles.xml']).match(/formatCode="[^"]*"/g) ?? [];
      for (const c of codes(orig)) expect(codes(saved)).toContain(c);
    }
  });
  it('Word: the text comes back as it was', () => {
    const page = { w: 612, h: 792, margin: 72 }, orig = htmlToDocx(ODD.map(x => `<p>${x.replace(/&/g, () => '&amp;')}</p>`).join(''), page, 'x');
    const d = docxToHtml(orig), back = docxToHtml(mergeDocx(orig, htmlToDocx(d.html.replace('</p>', () => ' more</p>'), d.page, 'x')));
    const el = document.createElement('div'); el.innerHTML = back.html;
    expect([...el.querySelectorAll('p')].map(p => p.textContent)).toEqual([`${ODD[0]} more`, ...ODD.slice(1)]);
  });
  it('PowerPoint: titles, lines and notes come back as they were', async () => {
    const f = { name: 'x.pptx', bytes: (await makeOffice('x.pptx', { title: 'x', look: 'Plain', slides: ODD.map(t => ({ layout: 'points', title: t, lines: ODD, notes: t })) })).bytes };
    const before = JSON.stringify((await readOffice(f) as { content: unknown[] }).content.slice(1));
    expect(before).toContain('R$&D');
    const r = await changeOffice(f, [{ do: 'set_notes', slide: 1, text: "the $'s here" }]);
    expect(JSON.stringify((await readOffice({ name: 'y.pptx', bytes: r.bytes! }) as { content: unknown[] }).content.slice(1))).toBe(before);
  });
});
