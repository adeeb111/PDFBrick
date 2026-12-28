// @vitest-environment happy-dom
// Office round trips: what PDFBrick writes to Word, Excel and PowerPoint reads back the same. Anything that does not
// survive must be a known, stated loss, never a silent one.
import { describe, it, expect } from 'vitest';
import { htmlToDocx, docxToHtml } from '../src/office/docx-io';
import { slidesToPptx, pptxToSlides } from '../src/office/pptx-io';
import { newSheet, key, readXlsx, writeXlsx } from '../src/office/sheet-io';
import { emptyPage } from '../src/draw/model';
import { unzipSync } from 'fflate';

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
    a.cells.set(key(4, 0), '00123');                                       /* text that looks like a number */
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

describe('PowerPoint lines and ink', () => {
  it('connectors come back as lines with their arrow, and ink as ink', () => {
    const s = emptyPage();
    s.boxes.push({ id: 'DB:a', text: 'A', shape: 'box', x: 100, y: 100, w: 80, h: 40 }, { id: 'DB:b', text: 'B', shape: 'box', x: 400, y: 100, w: 80, h: 40 });
    s.links.push({ id: 'DL:1', a: 'DB:a', b: 'DB:b', arrow: 'to' });
    s.ink.push({ id: 'K:1', col: '#C0392B', kind: 'pen', pts: [[10, 300, 2], [60, 320, 2], [120, 310, 2]] });
    const back = pptxToSlides(slidesToPptx([s], { w: 960, h: 540 }, 'Deck')).slides[0];
    const arrows = back.ink.filter(k => k.kind === 'arrow'), pens = back.ink.filter(k => k.kind === 'pen' && k.col.toUpperCase() === '#C0392B');
    expect(arrows.length).toBeGreaterThanOrEqual(1);
    expect(pens.length).toBe(1);
    expect(pens[0].col.toUpperCase()).toBe('#C0392B');
    expect(pens[0].pts.length).toBe(3);
    expect(pens[0].pts[1][0]).toBeCloseTo(60, 0);
  });
});

describe('Word links', () => {
  it('a web link survives a round trip', () => {
    const d = textOf(docxToHtml(htmlToDocx('<p>See <a href="https://example.org/a?b=1&amp;c=2">the site</a> now</p>', { w: 595, h: 842, margin: 72 }, 'Doc')).html);
    const a = d.querySelector('a');
    expect(a?.getAttribute('href')).toBe('https://example.org/a?b=1&c=2');
    expect(a?.textContent).toBe('the site');
  });
});

describe('Word lists and merged rows', () => {
  it('each numbered list restarts, and a cell spanning rows keeps the columns in place', async () => {
    const { unzipSync, strFromU8 } = await import('fflate');
    const b = htmlToDocx('<ol><li>x</li></ol><p>gap</p><ol start="5"><li>y</li></ol><table><tr><td rowspan="2">A</td><td>B</td></tr><tr><td>C</td></tr></table>', { w: 595, h: 842, margin: 72 }, 'D');
    const z = unzipSync(b), d = strFromU8(z['word/document.xml']), n = strFromU8(z['word/numbering.xml']);
    const ids = [...d.matchAll(/<w:numId w:val="(\d+)"/g)].map(m => m[1]);
    expect(new Set(ids).size).toBe(2);
    expect(n).toContain('<w:startOverride w:val="5"/>');
    expect((d.match(/<w:vMerge\/>/g) ?? []).length).toBe(1);
    expect(d).toContain('<w:vMerge w:val="restart"/>');
  });
});

describe('Word merged rows back in', () => {
  it('a cell merged down comes back with its rowspan', () => {
    const d = textOf(docxToHtml(htmlToDocx('<table><tr><td rowspan="2">A</td><td>B</td></tr><tr><td>C</td></tr></table>', { w: 595, h: 842, margin: 72 }, 'D')).html);
    expect(d.querySelector('td')?.getAttribute('rowspan')).toBe('2');
    expect(d.querySelectorAll('tr')[1].querySelectorAll('td').length).toBe(1);
  });
});

describe('PowerPoint tables in text frames', () => {
  it('a table in a frame goes out as a real table with its cell formatting', () => {
    const s = emptyPage();
    s.frames.push({ id: 'TF:1', x: 60, y: 80, w: 400, h: 100, html: '<p>Before</p><table><tr><th>Name</th><td style="color:#c0392b;background-color:#eef1f5;width:25%">Red</td></tr><tr><td colspan="2" style="text-align:center">Wide</td></tr></table>' });
    const bytes = slidesToPptx([s], { w: 960, h: 540 }, 'Deck');
    const xml = new TextDecoder().decode(unzipSync(bytes)['ppt/slides/slide1.xml']);
    expect(xml).toContain('<a:tbl>');
    expect(xml).toContain('Before');
    expect(xml).not.toMatch(/Name {3}Red/);
    expect(xml).toMatch(/<a:rPr[^>]* b="1"[^>]*>(<[^>]+>)*<a:t>Name/);
    expect(xml).toContain('val="C0392B"');
    expect(xml).toContain('val="EEF1F5"');
    expect(xml).toContain('gridSpan="2"');
    expect(xml).toContain('algn="ctr"');
    const back = pptxToSlides(bytes).slides[0];
    expect(back.frames.some(f => f.html.includes('<table') && f.html.includes('Wide'))).toBe(true);
  });
});

describe('Excel workbook details', () => {
  it('keeps hidden sheets, frozen rows and columns, and defined names through a save and reopen', () => {
    const a = newSheet('Data'), b = newSheet('Lists');
    a.cells.set(key(0, 0), '5'); a.freeze = true; a.split = { rows: 2, cols: 1 };
    b.hidden = true;
    a.names = { RATE: '0.2', ITEMS: 'Lists!$A$1:$A$9' }; b.names = { RATE: '0.2', ITEMS: 'Lists!$A$1:$A$9' };
    const back = readXlsx(writeXlsx([a, b], 'T'));
    expect(back[1].hidden).toBe(true);
    expect(back[0].hidden).toBeFalsy();
    expect(back[0].freeze).toBe(true);
    expect(back[0].split).toEqual({ rows: 2, cols: 1 });
    expect(back[0].names).toEqual({ RATE: '0.2', ITEMS: 'Lists!$A$1:$A$9' });
    expect(back[1].names?.RATE).toBe('0.2');
  });
});

describe('PowerPoint pictures of other kinds', () => {
  it('carries GIF pictures along and counts EMF ones it cannot show; a turned picture is noted', async () => {
    const { zipSync, strFromU8, strToU8 } = await import('fflate');
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const s = emptyPage(); s.pics.push({ id: 'DP:1', x: 10, y: 10, w: 100, h: 50, src: png }, { id: 'DP:2', x: 200, y: 10, w: 100, h: 50, src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMQUDD4DwACBAFgjby7cQAAAABJRU5ErkJggg==' /* (another picture: the same one is kept once) */ });
    const z = unzipSync(slidesToPptx([s], { w: 960, h: 540 }, 'Deck'));
    const rels = Object.keys(z).find(k => /slides\/_rels\/slide1\.xml\.rels$/.test(k))!;
    const media = Object.keys(z).filter(k => /ppt\/media\//.test(k)).sort();
    let r = strFromU8(z[rels]);
    const gif = media[0].replace(/\.\w+$/, '.gif'), emf = media[1].replace(/\.\w+$/, '.emf');
    z[gif] = z[media[0]]; z[emf] = z[media[1]]; delete z[media[0]]; delete z[media[1]];
    r = r.replace(media[0].split('/').pop()!, gif.split('/').pop()!).replace(media[1].split('/').pop()!, emf.split('/').pop()!);
    z[rels] = strToU8(r);
    const slide = Object.keys(z).find(k => /ppt\/slides\/slide1\.xml$/.test(k))!;
    z[slide] = strToU8(strFromU8(z[slide]).replace('<a:xfrm>', '<a:xfrm rot="5400000">'));
    const back = pptxToSlides(zipSync(z));
    expect(back.slides[0].pics.length).toBe(1);
    expect(back.slides[0].pics[0].src).toMatch(/^data:image\/gif;base64,/);
    expect(back.unreadable).toBe(1);
    expect([...back.turns.values()]).toEqual([90]);
  });
});

describe('Word tabs and small capitals', () => {
  it('a tab stays a tab and small capitals stay small capitals, both ways', () => {
    const docx = htmlToDocx('<p>Name\tValue <span style="font-variant-caps:small-caps">Example Company</span></p>', { w: 595, h: 842, margin: 72 }, 'T');
    const xml = new TextDecoder().decode(unzipSync(docx)['word/document.xml']);
    expect(xml).toContain('<w:tab/>');
    expect(xml).toContain('<w:smallCaps/>');
    const back = docxToHtml(docx).html;
    expect(back).toContain('\t');
    expect(back).toMatch(/font-variant-caps:\s*small-caps/);
  });
});
