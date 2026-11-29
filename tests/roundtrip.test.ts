// @vitest-environment happy-dom
// Office round trips: what PDFBrick writes to Word, Excel and PowerPoint reads back the same. Anything that does not
// survive must be a known, stated loss, never a silent one.
import { describe, it, expect } from 'vitest';
import { htmlToDocx, docxToHtml } from '../src/office/docx-io';
import { slidesToPptx, pptxToSlides } from '../src/office/pptx-io';
import { newSheet, key, readXlsx, writeXlsx } from '../src/office/sheet-io';
import { emptyPage } from '../src/draw/model';

const textOf = (html: string) => { const d = document.createElement('div'); d.innerHTML = html; return d; };

describe('Word round trip', () => {
  it('keeps headings, paragraphs, emphasis, lists and tables', () => {
    const html = '<h1 data-style="h1">Report</h1><p data-style="normal">Plain and <b>bold</b> and <i>italic</i> words.</p>'
      + '<ul><li>First</li><li>Second</li></ul><table><tbody><tr><td>Router</td><td>Port</td></tr><tr><td>PE1</td><td>1/1/1</td></tr></tbody></table><p>Café, 日本, ü.</p>';
    const back = textOf(docxToHtml(htmlToDocx(html, { w: 595, h: 842, margin: 72 }, 'Report')).html);
    expect(back.querySelector('h1')?.textContent).toBe('Report');
    expect(back.querySelector('b, strong, [style*="font-weight:700"], [style*="font-weight:bold"]')?.textContent).toBe('bold');
    expect(back.querySelector('i, em, [style*="font-style:italic"]')?.textContent).toBe('italic');
    expect([...back.querySelectorAll('li')].map(l => l.textContent)).toEqual(['First', 'Second']);
    expect([...back.querySelectorAll('td')].map(t => t.textContent)).toEqual(['Router', 'Port', 'PE1', '1/1/1']);
    expect(back.textContent).toContain('Café, 日本, ü.');
  });
  it('keeps the page size and margins', () => {
    const d = docxToHtml(htmlToDocx('<p>x</p>', { w: 612, h: 792, margin: 54 }, 'Letter'));
    expect(Math.round(d.page.w)).toBe(612); expect(Math.round(d.page.h)).toBe(792); expect(Math.round(d.page.margin)).toBe(54);
  });
});

describe('Excel round trip', () => {
  it('keeps text, numbers, formulas, styles, widths and several sheets', () => {
    const a = newSheet('Budget'), b = newSheet('Notes');
    a.cells.set(key(0, 0), 'Item'); a.cells.set(key(0, 1), 'Cost');
    a.cells.set(key(1, 0), 'Rent'); a.cells.set(key(1, 1), '1600');
    a.cells.set(key(2, 0), 'Food'); a.cells.set(key(2, 1), '450.5');
    a.cells.set(key(3, 1), '=SUM(B2:B3)');
    a.cells.set(key(4, 0), '00123');                                       // text that looks like a number
    a.styles.set(key(0, 0), { b: true, fill: '#EEF1F5' }); a.styles.set(key(1, 1), { fmt: 'currency', align: 'right' });
    a.colW.set(0, 180);
    b.cells.set(key(0, 0), 'Seen 28 Nov, ü');
    const back = readXlsx(writeXlsx([a, b], 'Budget', (s, r, c) => (s === a && r === 3 && c === 1 ? 2050.5 : undefined)));
    expect(back.map(s => s.name)).toEqual(['Budget', 'Notes']);
    const A = back[0];
    expect(['0,0', '1,1', '2,1', '3,1', '4,0'].map(k => A.cells.get(k))).toEqual(['Item', '1600', '450.5', '=SUM(B2:B3)', '00123']);
    expect(A.styles.get('0,0')).toMatchObject({ b: true, fill: '#EEF1F5' });
    expect(A.styles.get('1,1')).toMatchObject({ fmt: 'currency', align: 'right' });
    expect(Math.abs((A.colW.get(0) ?? 0) - 180)).toBeLessThan(8);
    expect(back[1].cells.get('0,0')).toBe('Seen 28 Nov, ü');
  });
});

describe('PowerPoint round trip', () => {
  it("keeps each slide's boxes and their words, in order", () => {
    const s1 = emptyPage(), s2 = emptyPage();
    s1.boxes.push({ id: 'DB:a', text: 'Welcome', shape: 'box', x: 480, y: 120, w: 400, h: 80 });
    s2.boxes.push({ id: 'DB:b', text: 'Core network', shape: 'box', x: 300, y: 270, w: 200, h: 60 }, { id: 'DB:c', text: 'Edge', shape: 'circle', x: 660, y: 270, w: 120, h: 120 });
    const back = pptxToSlides(slidesToPptx([s1, s2], { w: 960, h: 540 }, 'Deck'));
    expect(back.size).toEqual({ w: 960, h: 540 });
    expect(back.slides.length).toBe(2);
    const words = (p: typeof s1) => [...p.boxes.map(b => b.text), ...p.texts.map(t => t.text), ...p.frames.map(f => textOf(f.html).textContent ?? '')].filter(Boolean);
    expect(words(back.slides[0])).toContain('Welcome');
    expect(words(back.slides[1])).toEqual(expect.arrayContaining(['Core network', 'Edge']));
  });
});
