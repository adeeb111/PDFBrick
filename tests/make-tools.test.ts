// @vitest-environment happy-dom
// Make: lines into a table, a table's numbers, a deck from headings (shared by Write, Slides and Notes).
import { describe, it, expect } from 'vitest';
import { linesToRows, rowsToTable, cellNumber, deckFromHtml } from '../src/text/make';

describe('Make', () => {
  it('lines into rows: tabs when there are any, else commas; cells escaped in the table', () => {
    expect(linesToRows(['a, b', 'c,d'])).toEqual([['a', 'b'], ['c', 'd']]);
    expect(linesToRows(['a, 1\tb', 'c\td'])).toEqual([['a, 1', 'b'], ['c', 'd']]);
    const html = rowsToTable([['<x>', 'b'], ['c']]);
    expect(html).toContain('&lt;x&gt;'); expect((html.match(/<td>/g) ?? []).length).toBe(4);
  });
  it('numbers as people write them; a decimal comma is not a number (never 15 for 1,5)', () => {
    expect(cellNumber('1,200')).toBe(1200); expect(cellNumber('$5')).toBe(5); expect(cellNumber('−3')).toBe(-3); expect(cellNumber('12%')).toBe(12);
    expect(cellNumber('1,5')).toBeNull(); expect(cellNumber('')).toBeNull(); expect(cellNumber('abc')).toBeNull();
  });
  it('a deck: a slide for each heading; the text before the first heading on the first slide, which then has its title at the top', () => {
    const pages = deckFromHtml('<p>Intro</p><h1>First</h1><p>Under first</p><h2>Second</h2><ul><li>a</li></ul><p><del data-rev="1">gone</del><ins data-rev="1">kept</ins></p>');
    expect(pages).toHaveLength(2);
    const [t0, b0] = pages[0].frames;
    expect(b0.html).toContain('Intro'); expect(b0.html).toContain('Under first');
    expect(t0.y + t0.h).toBeLessThanOrEqual(b0.y);
    expect(pages[1].frames[1].html).toContain('kept'); expect(pages[1].frames[1].html).not.toContain('gone');
  });
  it('a title slide with nothing under it keeps its title in the middle; no headings, no deck', () => {
    const pages = deckFromHtml('<h1>Only</h1><h2>Next</h2><p>x</p>');
    expect(pages[0].frames).toHaveLength(1); expect(pages[0].frames[0].y).toBeGreaterThan(100);
    expect(deckFromHtml('<p>no headings</p>')).toEqual([]);
  });
  it('titles and text are kept as text, never markup that runs', () => {
    const pages = deckFromHtml('<h1>&lt;img src=x onerror=alert(1)&gt;</h1><p><img src="x" onerror="alert(1)"><a href="javascript:alert(1)">x</a></p>');
    const all = pages[0].frames.map(f => f.html).join('');
    expect(all).not.toMatch(/<[a-z][^>]*\son\w+=|href="javascript:/i); expect(all).toContain('&lt;img');
  });
});
