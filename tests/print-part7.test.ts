// @vitest-environment happy-dom
/* 1.1 Part 7: printed as Office prints it. What the files' print settings say is read (the layout itself is checked
   in the browser against LibreOffice: tester O's table in docs/1.1-PROGRESS.md). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { readXlsx, writeXlsx, printXml } from '../src/office/sheet-io';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { marginsOf } from '../src/office/flow';

const load = (f: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-corpus', f)));

describe('Excel print settings', () => {
  it('header, footer and the hidden sheet', () => {
    const b = readXlsx(load('print-xl-hf-hidden.xlsx'));
    const p = b.find(s => !s.hidden)!.print!;
    expect(p.head).toMatch(/&A|HDR/); expect(p.foot).toMatch(/&P/);
    expect(b.some(s => s.hidden)).toBe(true);
  });
  it('page breaks set by hand', () => {
    const p = readXlsx(load('print-xl-rowbreaks.xlsx'))[0].print!;
    expect(p.breaks).toEqual([10, 20]);
  });
  it('a print area of two ranges, and a column repeated on each page', () => {
    const p = readXlsx(load('print-xl-areas.xlsx'))[0].print!;
    expect(p.area).toBe('A1:B5'); expect(p.areas).toEqual(['D10:E15']); expect(p.titleCols).toEqual([0, 0]);
  });
  it('written back: all the ranges, the columns and rows, the header, footer and breaks', () => {
    const book = readXlsx(load('print-xl-areas.xlsx'));
    book[0].print = { ...book[0].print!, titles: [0, 0], head: '&CTitle', foot: '&RPage &P', breaks: [4] };
    const wb = strFromU8(safeUnzip(writeXlsx(book, 'x'))['xl/workbook.xml']);
    expect(wb).toMatch(/Print_Area[^>]*>[^<]*\$A\$1:\$B\$5,[^<]*\$D\$10:\$E\$15</);
    expect(wb).toMatch(/Print_Titles[^>]*>[^<]*\$A:\$A,[^<]*\$1:\$1</);
    const xml = printXml(book[0].print!);
    expect(xml).toContain('<oddHeader>&amp;CTitle</oddHeader>'); expect(xml).toContain('<rowBreaks count="1" manualBreakCount="1"><brk id="4"');
    const back = readXlsx(writeXlsx(book, 'x'))[0].print!;
    expect(back.areas).toEqual(['D10:E15']); expect(back.titleCols).toEqual([0, 0]); expect(back.head).toBe('&CTitle'); expect(back.breaks).toEqual([4]);
  });
});

describe('Word margins', () => {
  it('each side as the file sets it, and saved again the same', () => {
    const d = docxToHtml(load('print-margins.docx'));
    expect(d.page.margin).toBe(108);
    expect(d.page.sides).toEqual([144, 36, 36]);
    expect(marginsOf({ margin: 108, sides: d.page.sides })).toEqual({ l: 108, t: 144, r: 36, b: 36 });
    const out = strFromU8(safeUnzip(htmlToDocx(d.html, d.page, 'x'))['word/document.xml']);
    expect(out).toMatch(/<w:pgMar w:top="2880" w:right="720" w:bottom="720" w:left="2160"/);
  });
});

describe('Excel cell borders', () => {
  it('read from the file, written back, and kept through a save into the original', async () => {
    const o = load('merged-form.xlsx'), book = readXlsx(o);
    const withBd = [...book[0].styles.values()].filter(st => st.bd);
    expect(withBd.length).toBeGreaterThan(0);
    const back = readXlsx(writeXlsx(book, 'x'));
    expect([...back[0].styles.values()].filter(st => st.bd).length).toBe(withBd.length);
    /* a changed cell that had a border keeps it when saved into the original file */
    const { mergeXlsx } = await import('../src/office/package');
    const k = [...book[0].styles.entries()].find(([, st]) => st.bd)![0];
    book[0].cells.set(k, 'Changed');
    const merged = readXlsx(mergeXlsx(o, writeXlsx(book, 'x'), book));
    expect(merged[0].styles.get(k)?.bd).toEqual(book[0].styles.get(k)!.bd);
  });
});

describe('Excel charts and pictures drawn in the workbook', () => {
  it('read with where they sit, and drawn by the chart engine', async () => {
    const s = readXlsx(load('table-chart.xlsx')).find(x => x.art?.length)!;
    const a = s.art![0];
    expect(a.chart).toMatch(/chartSpace/);
    expect(a.to ?? a.w).toBeTruthy();
    const { chartFromXml } = await import('../src/office/chart');
    expect(chartFromXml(a.chart!, 400, 240)).toBeNull();
    expect(chartFromXml(a.chart!, 400, 240, f => (/B/.test(f) ? ['10', '20', '30'] : /A/.test(f) ? ['Jan', 'Feb', 'Mar'] : ['5', '6', '7']))).toMatch(/^<svg/);
  });
});
