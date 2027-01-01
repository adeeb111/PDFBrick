// @vitest-environment happy-dom
/* Word's own charts in a PDF made here: drawn from the numbers in the file. Opened in Write they stay as they were. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { docxToHtml, chartMark, type ChartsDrawn } from '../src/office/docx-io';

const file = new Uint8Array(readFileSync('tests/fixtures/office-r5/r5-features.docx'));
const PART = 'word/charts/chart1.xml';
const changed = (part: string, f: (x: string) => string) => { const z = unzipSync(file); z[part] = strToU8(f(strFromU8(z[part]))); return zipSync(z); };
const count = (): ChartsDrawn => ({ svgs: [], simpler: 0, missed: 0 });
const marks = (html: string) => html.split(chartMark(0)).length - 1;

describe("Word's charts in a PDF", () => {
  it('are drawn with their title, names and size', () => {
    const c = count(), { html } = docxToHtml(file, c), [svg] = c.svgs;
    expect([c.svgs.length, c.simpler, c.missed, marks(html)]).toEqual([1, 0, 0, 1]);
    for (const w of ['Sales chart', 'Q1', 'Q3']) expect(svg).toContain(w);
    expect(html).toContain('width:236px');
  });
  it('are not put into the page when the file is opened to be written in', () => { expect(marks(docxToHtml(file).html)).toBe(0); });
  it('a ring comes as a pie, and is counted as simpler', () => {
    const c = count(); docxToHtml(changed(PART, x => x.replace(/c:barChart/g, 'c:doughnutChart').replace('<c:barDir val="col"/><c:grouping val="clustered"/>', '')), c);
    expect([c.svgs.length, c.simpler, c.missed]).toEqual([1, 1, 0]);
  });
  it('one with no numbers in the file is counted as missed', () => {
    const c = count(), { html } = docxToHtml(changed(PART, x => x.replace(/<c:ser>[\s\S]*<\/c:ser>/, '')), c);
    expect([c.svgs.length, c.simpler, c.missed, marks(html)]).toEqual([0, 0, 1, 0]);
  });
  it('one in a choice of two with no picture beside it is drawn once', () => {
    const c = count(), { html } = docxToHtml(changed('word/document.xml', x => x.replace(/<w:drawing>(?:(?!<\/w:drawing>)[\s\S])*<c:chart\b(?:(?!<\/w:drawing>)[\s\S])*<\/w:drawing>/, d => `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="wps">${d}</mc:Choice><mc:Fallback/></mc:AlternateContent>`)), c);
    expect(c.svgs).toHaveLength(1); expect(marks(html)).toBe(1);
  });
});
