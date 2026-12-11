// @vitest-environment happy-dom
import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8 } from 'fflate';
import { analyse } from '../src/office/dashboard-data';
import { chartData } from '../src/office/chart';
import { pptxToSlides } from '../src/office/pptx-io';
import { htmlToDocx } from '../src/office/docx-io';
import { latexToOmml } from '../src/office/latex-math';
import { safeUnzip } from '../src/formats/zip';
import { Calc } from '../src/office/formula';
import { deck, xfrm } from './office-make';

/* T115-3: month 13 is not a month */
it('a dashboard does not chart month 13', () => {
  const grid = [['Date', 'Amount'], ...Array.from({ length: 10 }, (_, i) => [`2026-${i < 9 ? '0' + (i + 1) : 13}-01`, String(i + 1)])];
  const d = analyse(grid, false);
  expect(JSON.stringify(d)).not.toContain('undefined');
});

/* T117-3: a blank header names the series */
it('a blank header cell gets a series name', () => {
  const d = chartData([['', 'Sales', ''], ['a', '1', '2']], s => (s.trim() && !isNaN(+s) ? +s : null));
  expect(d.series.map(s => s.name)).not.toContain('');
});

/* T118-3: one bad crop edge counts as 0 */
it('a picture with one malformed crop edge keeps its other edges', () => {
  const d = pptxToSlides(deck([`<p:pic><p:nvPicPr><p:cNvPr id="3" name="Pic"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdImg"/><a:srcRect l="abc" t="50000"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(100, 100, 100, 200)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`]));
  expect(d.crops.get(d.slides[0].pics[0].id)).toEqual([0, 0.5, 0, 0]);
});

/* T118-4: a see-through colour goes to Word as it looks on white */
it('a half-transparent red is written as light red', () => {
  const b = htmlToDocx('<p><span style="color: rgba(255, 0, 0, 0.5)">x</span></p>', { w: 595, h: 842, margin: 72 }, 'x');
  const x = strFromU8(safeUnzip(b)['word/document.xml']);
  expect(x).toContain('w:val="FF8080"');
});

/* T89-4 T100-1: \text with no closing brace, and with an escaped brace */
it('\\text keeps its last letter and its escaped characters', () => {
  expect(latexToOmml('\\text{abc')).toContain('abc');
  const o = latexToOmml('\\text{a\\}b\\%c}')!;
  expect(o).toContain('a}b%c');
});

/* T51-8: a /31 has 2 addresses and a /32 one */
it('the IP plan counts /31 and /32 as RFC 3021 does', () => {
  const src = readFileSync('src/office/templates-views.ts', 'utf8');
  const f = /`(=IF\(B\$\{row\}="","",[^`]*2\^\(32-B\$\{row\}\)[^`]*)`/.exec(src)![1];
  for (const [bits, want] of [[24, 254], [31, 2], [32, 1]]) {
    const cells: Record<string, string> = { '0,1': String(bits), '0,5': f.replace(/\$\{row\}/g, '1') };
    const c = new Calc({ raw: (_n: string, r: number, col: number) => cells[`${r},${col}`] ?? '', sheets: () => ['S'] } as never);
    expect(c.value('S', 0, 5)).toBe(want);
  }
});

/* T88-5: a footnote mark inside inline code stays code */
import { footnotes } from '../src/office/markdown';
it('footnote marks in inline code are left alone', () => {
  const out = footnotes('Run `x[^1]` to see it.[^1]\n\n[^1]: the note');
  expect(out).toContain('`x[^1]`');
  expect(out).toContain('it.<sup>1</sup>');
});

/* H3-20: a picture whose part is missing is counted */
import { unzipSync, zipSync } from 'fflate';
it('a picture whose file part is missing is counted as not shown', () => {
  const z = unzipSync(deck([`<p:pic><p:nvPicPr><p:cNvPr id="3" name="Pic"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdImg"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(100, 100, 100, 200)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`]));
  for (const k of Object.keys(z)) if (k.startsWith('ppt/media/')) delete z[k];
  expect(pptxToSlides(zipSync(z)).unreadable).toBe(1);
});
