/* Fixes from the 1.1 bug hunt in the core: page checks, merging from the Terminal, stamps, captured drawings. */
import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { checkPairs, checkCandidate } from '../src/core/verify';
import { stamp } from '../src/core/pages-tools';
import { drawings } from '../src/draw/store';

/* a file is [pages, shade of page 1, shade of page 2…]; an empty one does not open */
const px = (v: number) => ({ data: new Uint8ClampedArray(16).fill(v), width: 2, height: 2 });
const fake = {
  async withDoc<T>(b: Uint8Array, fn: (e: never, d: { pages: unknown[] }) => Promise<T>): Promise<T> { if (!b.length) throw new Error('bad'); return fn(b as never, { pages: Array(b[0]).fill(0) }); },
  async pixels(e: never, _d: never, i: number) { return px((e as unknown as Uint8Array)[1 + i]); },
} as never;
const file = (n: number, changed = -1) => Uint8Array.from([n, ...Array.from({ length: n }, (_, i) => (i === changed ? 200 : 9))]);

describe('page checks', () => {
  it('look at the last page of a long file too', async () => {
    const all = [...Array(100).keys()];
    expect(await checkPairs(fake, file(100), file(100), 100, all.map(i => [i, i]))).toBeNull();
    expect(await checkPairs(fake, file(100), file(100, 99), 100, all.map(i => [i, i]))).toMatch(/page 100/);
    expect(await checkCandidate(fake, file(100), file(100, 99), 100, all)).toMatch(/page 100/);
  });
  it('a result that cannot be drawn is refused, unless the file before it could not be drawn either', async () => {
    const none = new Uint8Array();
    expect(await checkPairs(fake, file(2), none, 2, [[0, 0]])).toMatch(/did not open/);
    expect(await checkPairs(fake, none, none, 2, [[0, 0]])).toBeNull();
    expect(await checkPairs(fake, none, file(2), 2, [[0, 0]])).toBeNull();
  });
});

describe('stamps', () => {
  it('a long word is made smaller, so its frame stays on the page', async () => {
    const doc = await PDFDocument.create(); doc.addPage([595, 842]);
    const { PDFArray, PDFRawStream, decodePDFRawStream, PDFName } = await import('pdf-lib');
    const out = await PDFDocument.load(await stamp(await doc.save(), { word: 'W'.repeat(60), color: '#C4320A', pages: [0], spot: 'tr' }));
    const c = out.getPage(0).node.lookup(PDFName.of('Contents'));
    const parts = c instanceof PDFArray ? c.asArray().map(r => out.context.lookup(r)) : [c];
    const text = parts.map(p => (p instanceof PDFRawStream ? new TextDecoder('latin1').decode(decodePDFRawStream(p).decode()) : '')).join('\n');
    const at = /1 0 0 1 (-?[\d.]+) (-?[\d.]+) cm/.exec(text);
    expect(at).not.toBeNull();
    expect(Number(at![1])).toBeGreaterThanOrEqual(0);
  });
});

describe('captured drawings', () => {
  it('two made at the same moment are two', () => {
    drawings.capture('hunt-doc', 'one'); drawings.capture('hunt-doc', 'two');
    const ids = drawings.states('hunt-doc').map(s => s.id);
    expect(new Set(ids).size).toBe(2);
  });
});

describe('page labels kept in parts', () => {
  it('follow their pages when the order changes, and are read', async () => {
    const { PDFName } = await import('pdf-lib');
    const { reverse } = await import('../src/core/ops'), { readLabels } = await import('../src/core/carry');
    const doc = await PDFDocument.create(); for (let i = 0; i < 4; i++) doc.addPage([200 + i, 300]);
    const c = doc.context;
    const part = (from: number, S: string) => c.register(c.obj({ Nums: [from, c.obj({ S: PDFName.of(S) })], Limits: [from, from] } as never));
    doc.catalog.set(PDFName.of('PageLabels'), c.obj({ Kids: [part(0, 'r'), part(2, 'D')] } as never));
    const out = await PDFDocument.load(await reverse(4).run(await doc.save()));
    expect(readLabels(out)!.map(l => `${l.style}${l.n}`)).toEqual(['D2', 'D1', 'r2', 'r1']);
  });
});
