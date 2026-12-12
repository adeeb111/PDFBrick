// @vitest-environment happy-dom
// Office round trips held for later in the 1.1 hunt, each with the case that showed it.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { mergeXlsx } from '../src/office/package';
import { readXlsx, writeXlsx } from '../src/office/sheet-io';
import { trackEdits, undoTracked } from '../src/office/track';

const load = (f: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-corpus', f)));
/** A package with some of its parts changed. */
const edit = (b: Uint8Array, ch: Record<string, (s: string) => string>) => { const z = { ...safeUnzip(b) }; for (const [k, f] of Object.entries(ch)) z[k] = strToU8(f(z[k] ? strFromU8(z[k]) : '')); return zipSync(z); };

describe('H3-24 table banding turned off', () => {
  it('is saved when the original table part has no showRowStripes', () => {
    const o = edit(load('orders-table.xlsx'), { 'xl/tables/table1.xml': x => x.replace(/\sshowRowStripes="1"/, '') });
    const book = readXlsx(o); book.forEach((b, i) => { b.from = i; });
    expect(book[0].tables![0].stripes).not.toBe(false);
    book[0].tables![0].stripes = false;
    const saved = mergeXlsx(o, writeXlsx(book, 'x'), book);
    expect(strFromU8(safeUnzip(saved)['xl/tables/table1.xml'])).toMatch(/<tableStyleInfo [^>]*showRowStripes="0"/);
    expect(readXlsx(saved)[0].tables![0].stripes).toBe(false);
  });
  it('is saved when the table part has no style info at all', () => {
    const o = edit(load('orders-table.xlsx'), { 'xl/tables/table1.xml': x => x.replace(/<tableStyleInfo\b[^>]*\/>/, '') });
    const book = readXlsx(o); book.forEach((b, i) => { b.from = i; });
    book[0].tables![0].stripes = false;
    const t = strFromU8(safeUnzip(mergeXlsx(o, writeXlsx(book, 'x'), book))['xl/tables/table1.xml']);
    expect(t).toMatch(/<tableStyleInfo showRowStripes="0"\/><\/table>$/);
  });
});

describe('H3-22 footer frames', () => {
  it('never lie over one another, however narrow the slide', async () => {
    const { footerFrames } = await import('../src/office/slide-tools');
    for (let w = 120; w <= 960; w += 10) {
      for (const [text, date, numbers] of [['Acme', 'May 2026', true], ['Acme', '', true], ['Acme', 'May 2026', false], ['', 'May 2026', true]] as const) {
        const fs = footerFrames(text, numbers, 3, { w, h: 300 }, undefined, date ? { auto: false, text: date } : undefined);
        fs.forEach((f, i) => {
          expect(f.w, `${w} ${f.id}`).toBeGreaterThan(0);
          expect(f.x + f.w, `${w} ${f.id}`).toBeLessThanOrEqual(i + 1 < fs.length ? fs[i + 1].x : w);
        });
      }
    }
  });
  it('keep their usual places on a usual slide', async () => {
    const { footerFrames } = await import('../src/office/slide-tools');
    expect(footerFrames('Acme', true, 1, { w: 720, h: 405 }, undefined, { auto: false, text: 'May' }).map(f => [f.x, f.w])).toEqual([[36, 432], [476, 140], [624, 60]]);
  });
});

describe('T90-4 a chart key at the right', () => {
  const data = (n: number) => ({ labels: ['a', 'b'], series: Array.from({ length: n }, (_, i) => ({ name: `S${i + 1}`, values: [1, 2] })) });
  const names = (svg: string) => [...svg.matchAll(/<text [^>]*>(S\d+|\+\d+ more)<\/text>/g)].map(m => m[1]);
  it('packs the names closer before leaving any out', async () => {
    const { chartSvg } = await import('../src/office/chart');
    expect(names(chartSvg('line', data(14), '', 400, 200, { legend: 'right' }))).toHaveLength(14);
  });
  it('says how many more there are when they still do not fit', async () => {
    const { chartSvg } = await import('../src/office/chart');
    const got = names(chartSvg('line', data(20), '', 400, 200, { legend: 'right' }));
    const shown = got.filter(n => n.startsWith('S')).length;
    expect(got.at(-1)).toBe(`+${20 - shown} more`);
    expect(shown).toBeGreaterThan(10);
  });
  it('keeps its usual look when the names fit', async () => {
    const { chartSvg } = await import('../src/office/chart');
    const svg = chartSvg('line', data(3), '', 400, 200, { legend: 'right' });
    expect(names(svg)).toEqual(['S1', 'S2', 'S3']);
    expect(svg).not.toContain('font-size="9"');
  });
});

describe('T89-2 holding Backspace while tracking changes', () => {
  /* Chromium's Selection.modify('extend', 'backward', 'character'), which happy-dom lacks: it widens the selection's
     own range (the one getRangeAt gave out), as the Selection API says */
  const modify = function (this: Selection, _alter: string, dir: string) {
    const r = this.getRangeAt(0), box = (r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer as Element)!.closest('.ork-frame')!;
    const texts: Text[] = []; const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) texts.push(n as Text);
    /* the character before the caret that is not already struck out */
    let node = r.startContainer as Text, at = r.startOffset;
    if (node.nodeType !== 3) { const before = texts.filter(t => (t.compareDocumentPosition(r.startContainer) & Node.DOCUMENT_POSITION_FOLLOWING) || r.startContainer.contains(t)); node = before.at(-1)!; at = node.data.length; }
    for (let i = texts.indexOf(node); i >= 0; i--) {
      const t = texts[i], end = i === texts.indexOf(node) ? at : t.data.length;
      if (end > 0 && !t.parentElement!.closest('del')) { if (dir === 'backward') r.setStart(t, end - 1); return; }
    }
  };
  it('is one step to undo, as it is with tracking off', () => {
    (Selection.prototype as unknown as { modify: unknown }).modify = modify;
    document.body.innerHTML = '<div id="root"><div class="ork-frame" contenteditable="true"><p>Hello there</p></div></div>';
    const root = document.getElementById('root')!, box = root.querySelector<HTMLElement>('.ork-frame')!;
    trackEdits(root, () => true);
    const t = box.querySelector('p')!.firstChild as Text, r = document.createRange(); r.setStart(t, 11); r.collapse(true);
    getSelection()!.removeAllRanges(); getSelection()!.addRange(r);
    for (let i = 0; i < 3; i++) {
      const at = getSelection()!.getRangeAt(0).startContainer;
      at.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }));
    }
    expect(box.querySelectorAll('del').length).toBeGreaterThan(0);
    expect([...box.querySelectorAll('del')].map(d => d.textContent).join('')).toBe('ere');
    expect(undoTracked(root)).toBe(true);
    expect(box.innerHTML).toBe('<p>Hello there</p>');
    expect(undoTracked(root)).toBe(false);
  });
});

describe('T89-5 a raised or lowered part after a formatted letter', () => {
  const omml = async (html: string) => { const { ommlOf } = await import('../src/office/omml'); const d = document.createElement('span'); d.innerHTML = html; return ommlOf(d); };
  const r = (s: string) => `<m:r><m:t xml:space="preserve">${s}</m:t></m:r>`;
  it('goes on that letter, not on an empty base', async () => {
    expect(await omml('<i>x</i><sup>2</sup>')).toBe(`<m:sSup><m:e>${r('x')}</m:e><m:sup>${r('2')}</m:sup></m:sSup>`);
    expect(await omml('a + <b>xy</b><sub>1</sub>')).toBe(`${r('a + ')}${r('x')}<m:sSub><m:e>${r('y')}</m:e><m:sub>${r('1')}</m:sub></m:sSub>`);
    expect(await omml('<i>(a+b)</i><sup>2</sup>')).toBe(`<m:sSup><m:e>${r('(a+b)')}</m:e><m:sup>${r('2')}</m:sup></m:sSup>`);
  });
  it('is as before when the base is plain text, or there is none', async () => {
    expect(await omml('x<sup>2</sup>')).toBe(`<m:sSup><m:e>${r('x')}</m:e><m:sup>${r('2')}</m:sup></m:sSup>`);
    expect(await omml('<sup>2</sup>')).toBe(`<m:sSup><m:e></m:e><m:sup>${r('2')}</m:sup></m:sSup>`);
    expect(await omml('<i>x</i> <sup>2</sup>')).toBe(`${r('x')}${r(' ')}<m:sSup><m:e></m:e><m:sup>${r('2')}</m:sup></m:sSup>`);
  });
});

describe('H3-8 sparkline group settings', () => {
  it('stay as the file had them when the sheet\'s sparklines are saved again', async () => {
    const { newSheet, key } = await import('../src/office/sheet-io');
    const { cleanSparks } = await import('../src/office/sheet-spark');
    const s = newSheet('Data'); ['1', '3', '', '5'].forEach((v, c) => s.cells.set(key(0, c), v)); s.sparks = [{ ref: 'E1', src: 'A1:D1', type: 'line' }];
    const group = '<x14:sparklineGroup manualMin="-2" lineWeight="2.25" displayEmptyCellsAs="span" markers="1" high="1" low="1" negative="1" minAxisType="custom"><x14:colorSeries rgb="FF376092"/><x14:colorNegative theme="5"/><x14:colorAxis rgb="FF000000"/><x14:colorMarkers rgb="FF00B050"/><x14:colorFirst rgb="FFD00000"/><x14:colorLast rgb="FFD00000"/><x14:colorHigh rgb="FF7030A0"/><x14:colorLow theme="4" tint="-0.25"/>';
    const o = edit(writeXlsx([s], 'x'), { 'xl/worksheets/sheet1.xml': x => x.replace(/<x14:sparklineGroup\b[\s\S]*?<x14:sparklines>/, `${group}<x14:sparklines>`) });
    const book = readXlsx(o); book.forEach((b, i) => { b.from = i; });
    book[0].sparks!.push({ ref: 'E2', src: 'A1:D1', type: 'line' });
    /* (and through the saved project too) */
    book[0].sparks = cleanSparks(JSON.parse(JSON.stringify(book[0].sparks)));
    const xml = strFromU8(safeUnzip(mergeXlsx(o, writeXlsx(book, 'x'), book))['xl/worksheets/sheet1.xml']);
    const kept = /<x14:sparklineGroup\b[^>]*>(?:(?!<\/x14:sparklineGroup>)[\s\S])*<xm:sqref>E1</.exec(xml)![0];
    for (const a of ['manualMin="-2"', 'lineWeight="2.25"', 'displayEmptyCellsAs="span"', 'markers="1"', 'high="1"', 'low="1"', 'negative="1"', 'minAxisType="custom"']) expect(kept).toContain(a);
    for (const c of ['<x14:colorNegative theme="5"/>', '<x14:colorMarkers rgb="FF00B050"/>', '<x14:colorHigh rgb="FF7030A0"/>', '<x14:colorLow theme="4" tint="-0.25"/>']) expect(kept).toContain(c);
    /* the one made here is a group of its own, with blanks as gaps */
    expect(xml).toMatch(/<x14:sparklineGroup displayEmptyCellsAs="gap">(?:(?!<\/x14:sparklineGroup>)[\s\S])*<xm:sqref>E2</);
  });
  it('take in only known settings with checked values', async () => {
    const { cleanSparks } = await import('../src/office/sheet-spark');
    const got = cleanSparks([{ ref: 'A1', src: 'B1:C1', type: 'line', look: { attrs: { markers: '1', onload: 'x', lineWeight: '1" bad="1' }, colors: { colorHigh: { rgb: 'FF00FF00', style: 'x' }, colorSeries: { rgb: 'FF000000' } } } }]);
    expect(got![0].look).toEqual({ attrs: { markers: '1' }, colors: { colorHigh: { rgb: 'FF00FF00' } } });
  });
});

describe('H3-10 a handout of a deck', () => {
  it("has the slide's tables and shapes' words, in the slide's order", async () => {
    const { handout } = await import('../src/office/convert-docs');
    const { emptyPage } = await import('../src/draw/model');
    const p = { ...emptyPage(), frames: [{ id: 'a', ph: 'title', x: 40, y: 20, w: 600, h: 60, html: '<p>Results</p>' }, { id: 'b', x: 40, y: 100, w: 600, h: 40, html: '<p>Intro</p>' }],
      tables: [{ id: 'T', x: 40, y: 300, cols: [100, 100], rows: [['Region', 'Sales'], ['North', '<12>']], header: true }],
      boxes: [{ id: 'B', text: 'Grow 10%\nNext year', shape: 'ellipse' as const, x: 200, y: 200, w: 120, h: 60 }, { id: 'H', text: 'hidden', shape: 'rect' as const, x: 0, y: 0, w: 10, h: 10, hide: true }] };
    const h = handout([p], 'Talk', { slide: n => `Slide ${n}`, notes: 'Notes:' });
    expect(h).toBe('<h1>Talk</h1><h2>Results</h2><p>Intro</p><p>Grow 10%</p><p>Next year</p><table><tr><th>Region</th><th>Sales</th></tr><tr><td>North</td><td>&lt;12&gt;</td></tr></table>');
  });
});

describe('H3-19 a run with Latin letters and another script', () => {
  it('shows the other script in its own bold, size and font', async () => {
    const { docx, SECT_A4 } = await import('./office-make');
    const { docxToHtml } = await import('../src/office/docx-io');
    const h = docxToHtml(docx(`<w:p><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:cs="Arial"/><w:bCs/><w:sz w:val="22"/><w:szCs w:val="32"/></w:rPr><w:t xml:space="preserve">Hello مرحبا بكم world</w:t></w:r></w:p>${SECT_A4}`)).html;
    expect(h).toMatch(/Hello <span style="font-family:'?Arial[^"]*;font-size:16px;font-weight:700">مرحبا بكم<\/span> world/);
    expect(h).toMatch(/<span style="font-family:'?Georgia[^"]*;font-size:11px">Hello /);
  });
  it('shows Chinese in its East Asian font', async () => {
    const { docx, SECT_A4 } = await import('./office-make');
    const { docxToHtml } = await import('../src/office/docx-io');
    const h = docxToHtml(docx(`<w:p><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:eastAsia="SimSun"/></w:rPr><w:t xml:space="preserve">Price 价格</w:t></w:r></w:p>${SECT_A4}`)).html;
    expect(h).toMatch(/Price <span style="font-family:'?SimSun[^"]*">价格<\/span>/);
  });
  it('leaves a run alone when the other script\'s formatting is the same', async () => {
    const { docx, SECT_A4 } = await import('./office-make');
    const { docxToHtml } = await import('../src/office/docx-io');
    const h = docxToHtml(docx(`<w:p><w:r><w:rPr><w:b/><w:bCs/></w:rPr><w:t xml:space="preserve">Hello مرحبا</w:t></w:r></w:p>${SECT_A4}`)).html;
    expect(h).toMatch(/font-weight:700">Hello مرحبا<\/span>/);
  });
});

describe('H3-5 the words in a PowerPoint shape', () => {
  const ellipse = '<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FFE699"/></a:solidFill>';
  const read = async (body: string) => {
    const { deck, shape, xfrm } = await import('./office-make');
    const { pptxToSlides } = await import('../src/office/pptx-io');
    return pptxToSlides(deck([shape(4, xfrm(100, 100, 200, 120), `<a:bodyPr/><a:lstStyle/>${body}`, undefined, ellipse)])).slides[0];
  };
  it('that differ from one another keep their looks, over the shape', async () => {
    const s = await read('<a:p><a:r><a:rPr lang="en-US" sz="1800" b="1"/><a:t>Big </a:t></a:r><a:r><a:rPr lang="en-US" sz="1200" i="1"><a:solidFill><a:srgbClr val="C00000"/></a:solidFill></a:rPr><a:t>small red</a:t></a:r></a:p>');
    expect(s.boxes).toHaveLength(1);
    expect(s.boxes[0].text).toBe('');
    expect(s.boxes[0].shape).toBe('circle');
    const f = s.frames.find(x => x.html.includes('small red'))!;
    expect(f.html).toMatch(/font-weight:700[^>]*>Big /);
    expect(f.html).toMatch(/font-style:italic;color:#C00000[^>]*>small red/);
  });
  it('with one look stay the shape\'s own words, in that size and weight', async () => {
    const s = await read('<a:p><a:r><a:rPr lang="en-US" sz="2000"/><a:t>Start</a:t></a:r></a:p>');
    expect(s.frames.filter(x => x.html.includes('Start'))).toHaveLength(0);
    expect(s.boxes[0]).toMatchObject({ text: 'Start', shape: 'circle', fs: 20, b: false });
  });
});

describe('H3-4 a Word text box\'s fill and outline', () => {
  const filled = async () => edit(load('text-box.docx'), { 'word/document.xml': x => x.replace('<wps:spPr/>', '<wps:spPr><a:solidFill><a:srgbClr val="FFE699"/></a:solidFill><a:ln w="19050"><a:solidFill><a:srgbClr val="C00000"/></a:solidFill></a:ln></wps:spPr>') });
  it('are shown as the file has them', async () => {
    const { docxToHtml } = await import('../src/office/docx-io');
    const box = /<div data-txbx="1" style="([^"]*)"/.exec(docxToHtml(await filled()).html)![1];
    expect(box).toMatch(/border(-top)?:\s*1\.5px solid (#C00000|rgb\(192, 0, 0\))/i);
    expect(box).toMatch(/background-color:\s*(#FFE699|rgb\(255, 230, 153\))/i);
  });
  it('a box with no outline and no fill shows none', async () => {
    const { docxToHtml } = await import('../src/office/docx-io');
    const o = edit(load('text-box.docx'), { 'word/document.xml': x => x.replace('<wps:spPr/>', '<wps:spPr><a:noFill/><a:ln><a:noFill/></a:ln></wps:spPr>') });
    const box = /<div data-txbx="1" style="([^"]*)"/.exec(docxToHtml(o).html)![1];
    expect(box).toMatch(/border(-top)?:\s*(none|medium none)/); expect(box).not.toContain('8E95A1'); expect(box).not.toContain('background');
  });
  it('are written back when the boxes cannot be paired with the original\'s (a second box added)', async () => {
    const { docxToHtml, htmlToDocx } = await import('../src/office/docx-io');
    const { mergeDocx } = await import('../src/office/package');
    const o = await filled(), d = docxToHtml(o);
    const html = d.html.replace(/(<div data-txbx="1"[\s\S]*?<\/div>)/, '$1<div data-txbx="1" style="border:none;background-color:#DDEBF7;padding:4px 6px"><p>A new box</p></div>');
    const doc = strFromU8(safeUnzip(mergeDocx(o, htmlToDocx(html, d.page, 'x')))['word/document.xml']);
    const spPr = [...doc.matchAll(/<wps:spPr>([\s\S]*?)<\/wps:spPr>/g)].map(m => m[1]);
    expect(spPr.some(x => /<a:solidFill><a:srgbClr val="FFE699"\/><\/a:solidFill><a:ln w="19050"><a:solidFill><a:srgbClr val="C00000"\/>/.test(x))).toBe(true);
    expect(spPr.some(x => /<a:solidFill><a:srgbClr val="DDEBF7"\/><\/a:solidFill><a:ln><a:noFill\/><\/a:ln>/.test(x))).toBe(true);
  });
  it('a box made here keeps the editor\'s light outline and no fill', async () => {
    const { htmlToDocx } = await import('../src/office/docx-io');
    const doc = strFromU8(safeUnzip(htmlToDocx('<div data-txbx="1" style="border:0.75px solid #8E95A1;padding:4px 6px"><p>Box</p></div>', { w: 595, h: 842, margin: 72 }, 'x'))['word/document.xml']);
    expect(doc).toContain('<a:noFill/><a:ln w="9525"><a:solidFill><a:srgbClr val="8E95A1"/></a:solidFill></a:ln>');
  });
});
