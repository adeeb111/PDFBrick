// Office round trips held for later in the 1.1 hunt, each with the case that showed it.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { mergeXlsx } from '../src/office/package';
import { readXlsx, writeXlsx } from '../src/office/sheet-io';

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
