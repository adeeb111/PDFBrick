/* Round-3 backlog, Inspect: totals checked section by section, Compare's diff limits, numbers read from text, the
   Accessibility check's wording, Collect's pairs and units, Compare's lines for odd files, and stream limits. */
import { describe, it, expect } from 'vitest';
import { consistency, type CheckPage } from '../src/inspect/consistency';

const page = (tables: string[][][]): CheckPage => ({ paras: [], tables });

describe('totals section by section (H9-12)', () => {
  it('a later whole-number section is not judged with an earlier section\'s rounding', () => {
    const t = [['A', '1k'], ['B', '2k'], ['Subtotal', '3k'], ['C', '10'], ['D', '20'], ['Subtotal', '31']];
    expect(consistency([page([t])]).findings).toMatchObject([{ id: 'total', level: 'bad', said: '31' }]);
  });
});

import { vi, afterEach } from 'vitest';
import { myers, alignPages, diffWords } from '../src/inspect/diff';

describe('Compare\'s memory (H9-26, T115-2, T115-1)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const counting = <T extends Int32ArrayConstructor | Float64ArrayConstructor>(name: 'Int32Array' | 'Float64Array', Orig: T) => {
    const seen = { n: 0 };
    vi.stubGlobal(name, class extends (Orig as unknown as Int32ArrayConstructor) { constructor(...a: unknown[]) { super(...(a as [number])); seen.n += this.length; } });
    return seen;
  };
  it('two long texts with little in common give up before keeping 100 MB of steps', () => {
    const a = Array.from({ length: 20000 }, (_, i) => `a${i}`), b = Array.from({ length: 20000 }, (_, i) => `b${i}`);
    const seen = counting('Int32Array', Int32Array);
    const parts = myers(a, b);
    expect(parts).toHaveLength(40000);
    expect(seen.n).toBeLessThan(12_000_000);
  });
  it('the walk back still finds the shortest edit', () => {
    expect(diffWords('the quick brown fox jumps'.split(' '), 'the slow brown fox leaps high'.split(' '))).toEqual([
      { k: 'same', s: 'the' }, { k: 'del', s: 'quick' }, { k: 'add', s: 'slow' }, { k: 'same', s: 'brown fox' }, { k: 'del', s: 'jumps' }, { k: 'add', s: 'leaps high' }]);
    const a = Array.from({ length: 300 }, (_, i) => `w${i % 17}`), b = a.filter((_, i) => i % 5).concat(['x', 'y']);
    const parts = myers(a, b);
    expect(parts.filter(p => p.k !== 'add').map(p => p.s)).toEqual(a);
    expect(parts.filter(p => p.k !== 'del').map(p => p.s)).toEqual(b);
    expect(parts.filter(p => p.k !== 'same')).toHaveLength(62);
  });
  it('pairing long documents keeps only the band of scores it tries', () => {
    const pages = (n: number, tag: string) => Array.from({ length: n }, (_, i) => [`${tag}`, `page${i}`, 'common', 'words', 'here']);
    const seen = counting('Float64Array', Float64Array);
    const pairs = alignPages(pages(2000, 'x'), pages(2000, 'x'));
    expect(pairs.slice(0, 3)).toEqual([[0, 0], [1, 1], [2, 2]]);
    expect(pairs).toHaveLength(2000);
    expect(seen.n).toBeLessThan(2001 * 100);
  });
});

import { matchTwin } from '../src/inspect/twin-match';
import { readNumber } from '../src/inspect/amount';
import { mentions } from '../src/inspect/simulate';
import { pairsIn, harvest } from '../src/inspect/collect';
import { meshLines, harLine } from '../src/inspect/canonical';
import { decodeWhole, decodeCapped } from '../src/inspect/stream';
import { compareReport } from '../src/inspect/cmp-report';
import { PDFDocument } from 'pdf-lib';
import { zlibSync } from 'fflate';

describe('side by side does not take 1.5 for 15 (H9-27)', () => {
  it('pairs the paragraph with the same number', () => {
    const b = (text: string) => ({ text, heading: false });
    expect(matchTwin([b('Cost 1.5 kg'), b('Next paragraph here')], [b('Cost 15 kg'), b('Coût 1,5 kg farine'), b('Next paragraph here')])).toEqual([[-1, 0], [0, 1], [1, 2]]);
  });
});

describe('numbers read from text (T133-1, T99-1, T51-1)', () => {
  it('a space-grouped amount with a decimal comma or dot', () => {
    expect(readNumber('1 234,567')).toMatchObject({ value: 1234.567, decimals: 3, comma: true });
    expect(readNumber('1 234.567')).toMatchObject({ value: 1234.567, comma: false });
    expect(readNumber('1 234 567')?.value).toBe(1234567);
  });
  it('a sub-one amount with a comma and three decimals is read as written with a comma', () => {
    expect(readNumber('0,234')).toMatchObject({ value: 0.234, decimals: 3, comma: true });
    expect(readNumber('1,234')).toMatchObject({ value: 1234, comma: false });
  });
  it('a minus after the number is a negative', () => {
    expect(readNumber('1,234-')?.value).toBe(-1234);
    expect(readNumber('1.234,56-')?.value).toBe(-1234.56);
    expect(readNumber('$50-')?.value).toBe(-50);
    expect(readNumber('-50-')).toBeNull();
    expect(readNumber('(50)-')).toBeNull();
  });
});

describe('Simulate: a changed total inside a longer number is not a mention (T133-3)', () => {
  it('only the whole number', () => {
    const pages = [{ paras: [{ text: 'The total due is 1,234.00 including tax' }] }, { paras: [{ text: 'Total due: 1,234 as agreed (1,234.00 before)' }] }];
    const found = mentions(pages, [{ r: 0, c: 0, was: '1,234', now: '2,000', why: 'total' }] as never);
    expect(found.map(f => f.page)).toEqual([2]);
  });
});

describe('Collect (T131-1, T135-1)', () => {
  it('a plain number and a percent are not the same value', () => {
    const h = harvest({ id: 'a', name: 'a.txt', paras: [{ text: 'Discount: 100', page: 1 }, { text: 'Discount: 100%', page: 1 }], tables: [] });
    const p = h.pairs.find(x => x.label === 'Discount')!;
    expect(p.others?.length).toBe(1);
  });
  it('finds pairs after text on the line that is no pair', () => {
    expect(pairsIn('Total 5, Invoice no: 12')).toEqual([{ label: 'Invoice no', value: '12' }]);
    expect(pairsIn('page 2 of 9, Total: 1,240')).toEqual([{ label: 'Total', value: '1,240' }]);
    expect(pairsIn('Invoice no: 12  Date: 3 May 2026')).toHaveLength(2);
    expect(pairsIn('We met on the day, and the result: good')).toEqual([]);
  });
});

describe('Compare lines for odd files (T131-2, T131-3)', () => {
  it('a model with no points and a request with no size', () => {
    expect(meshLines({ pos: new Float32Array(0), tri: new Uint32Array(0) })).toEqual(['triangles 0', 'no vertices']);
    expect(meshLines({ pos: new Float32Array([0, 0, 0, 1, 2, 3]), tri: new Uint32Array(0) })[1]).toBe('x 0.000 to 1.000');
    const e = { method: 'GET', host: 'a.com', path: '/x', status: 200, type: 'text/html' };
    expect(harLine({ ...e, size: -1 })).toBe('GET a.com/x → 200 text/html');
    expect(harLine({ ...e, size: 2048 })).toBe('GET a.com/x → 200 text/html 2.0 KB');
  });
});

describe('stream limits (T132-1, T136-1)', () => {
  const lzw = (bytes: number) => {
    /* LZW codes: clear (256), then 9-bit codes for one byte repeated, growing the table, early change 1 */
    const out: number[] = []; let acc = 0, bits = 0;
    const put = (c: number, w: number) => { acc = (acc << w) | c; bits += w; while (bits >= 8) { out.push((acc >> (bits - 8)) & 255); bits -= 8; } };
    let next = 258, w = 9, len = 0, run = 1;
    put(256, 9); put(65, 9); len = 1;
    while (len < bytes) {
      const code = run === 1 ? 65 : 258 + run - 2;
      put(code, w); len += run; run++; next++;
      if (next + 1 >= 1 << w) w++;
      if (w > 12) break;
    }
    put(257, w); if (bits) put(0, 8 - bits);
    return new Uint8Array(out);
  };
  it('a small LZW stream that unpacks past the cap is refused, not unpacked whole', async () => {
    const ctx = (await PDFDocument.create()).context, data = lzw(200000);
    const s = ctx.stream(data, { Filter: 'LZWDecode' });
    const all = decodeWhole(s);
    expect(all.length).toBeGreaterThan(100000);
    expect(() => decodeWhole(s, 50000)).toThrow();
    expect(decodeWhole(s, all.length).length).toBe(all.length);
  });
  it('a Flate stream that fills the cap exactly is read whole, not cut', async () => {
    const ctx = (await PDFDocument.create()).context, s = ctx.stream(zlibSync(new Uint8Array(1000).fill(7)), { Filter: 'FlateDecode' });
    expect(decodeCapped(s, 1000)).toMatchObject({ cut: false });
    expect(decodeCapped(s, 1000).bytes.length).toBe(1000);
    expect(decodeCapped(s, 999)).toMatchObject({ cut: true });
    expect(decodeWhole(s, 1000).length).toBe(1000);
  });
});

describe('a saved comparison says when it lists only the first changed lines (T2-8)', () => {
  it('names the first 5,000', () => {
    const a = Array.from({ length: 5200 }, (_, i) => `line ${i}`), b = a.map(l => `${l} x`);
    const html = compareReport([{ name: 'a', lines: a }, { name: 'b', lines: b }], 0, { ignoreSpace: false, ignoreCase: false } as never);
    expect(html).toMatch(/\(first 5,000\)/);
    const small = compareReport([{ name: 'a', lines: ['x'] }, { name: 'b', lines: ['y'] }], 0, { ignoreSpace: false, ignoreCase: false } as never);
    expect(small).not.toContain('(first');
  });
});

import { accessibility } from '../src/inspect/a11y';

describe('Accessibility: every page without text (T115-4, T2-7)', () => {
  it('says no page has text, not the opposite', async () => {
    const d = await PDFDocument.create(); d.addPage(); d.addPage();
    const items = await accessibility(await d.save(), [0, 1]);
    const real = items.find(i => i.check === 'Real text')!;
    expect(real.found.startsWith('No page has text')).toBe(true);
  });
});
