/* The engineering audit of 15 December 2026: every page counts in the check before a change is kept (PB-A01), colours
   count (PB-A02), an Office file's parts hold together (PB-A03), and no release without the vulnerability check (PB-A07). */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PDFDocument, PDFName, StandardFonts, rgb } from 'pdf-lib';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { checkCandidate, checkPairs } from '../src/core/verify';
import { notProven } from '../src/core/same-page';
import { deletePages, reorder } from '../src/core/ops';
import { brokenPart } from '../src/office/check-package';

/* (the strict reader reads every part; the browser's own, which this test has none of, only agrees with it) */
vi.stubGlobal('DOMParser', class { parseFromString() { return { getElementsByTagName: () => [] }; } });

type Px = { data: Uint8ClampedArray; width: number; height: number };
const flat = (r: number, g: number, b: number, a = 255): Px => { const data = new Uint8ClampedArray(32 * 16 * 4); for (let i = 0; i < data.length; i += 4) data.set([r, g, b, a], i); return { data, width: 32, height: 16 }; };
const all = (n: number) => [...Array(n).keys()], keep = (n: number) => all(n).map(i => [i, i] as [number, number]);

describe('every page is checked (PB-A01)', () => {
  /* a file is [pages, shade of page 1, …]; it is no PDF, so nothing about its pages can be proven */
  const drawn: number[] = [];
  const fake = {
    async withDoc<T>(b: Uint8Array, fn: (e: never, d: { pages: unknown[] }) => Promise<T>): Promise<T> { return fn(b as never, { pages: Array(b[0]).fill(0) }); },
    async pixels(e: never, _d: never, i: number) { drawn.push(i); const v = (e as unknown as Uint8Array)[1 + i]; return flat(v, v, v); },
  } as never;
  const file = (n: number, changed = -1) => Uint8Array.from([n, ...all(n).map(i => (i === changed ? 200 : 9))]);
  it('damage on any one page of 100 is found', async () => {
    for (const bad of all(100)) {
      expect(await checkPairs(fake, file(100), file(100, bad), 100, keep(100))).toMatch(new RegExp(`page ${bad + 1} `));
      expect(await checkCandidate(fake, file(100), file(100, bad), 100, all(100))).toMatch(new RegExp(`page ${bad + 1} `));
    }
    expect(await checkPairs(fake, file(100), file(100), 100, keep(100))).toBeNull();
  });

  const book = async (n: number) => {
    const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
    for (const i of all(n)) d.addPage([300, 400]).drawText(`Page ${i + 1}`, { x: 20, y: 200, font: f, color: rgb(0.1, 0.2, 0.3) });
    return d.save();
  };
  const changed = async (b: Uint8Array, f: (d: PDFDocument) => void) => { const d = await PDFDocument.load(b); f(d); return d.save(); };
  it('pages written again as they were are proven the same; a page changed in any way is not', async () => {
    const b = await book(40);
    expect(await notProven(b, await changed(b, d => d.setTitle('New')), keep(40))).toEqual([]);
    for (const f of [
      (d: PDFDocument) => d.getPage(20).setCropBox(0, 0, 200, 200),
      (d: PDFDocument) => d.getPage(20).setRotation({ type: 'degrees', angle: 90 } as never),
      (d: PDFDocument) => d.getPage(20).node.set(PDFName.of('Contents'), d.context.register(d.context.stream('0 0 9 9 re f'))),
      (d: PDFDocument) => d.getPage(20).node.delete(PDFName.of('Contents')),
      (d: PDFDocument) => d.getPage(20).node.set(PDFName.of('Resources'), d.context.obj({})),
      (d: PDFDocument) => d.getPage(20).node.set(PDFName.of('Group'), d.context.obj({ S: 'Transparency', K: true })),
    ]) expect(await notProven(b, await changed(b, f), keep(40))).toEqual([[20, 20]]);
    /* what every page is drawn with: none is proven */
    expect((await notProven(b, await changed(b, d => d.catalog.set(PDFName.of('OCProperties'), d.context.obj({ D: {} }))), keep(40))).length).toBe(40);
    expect((await notProven(b, new Uint8Array([1, 2]), keep(40))).length).toBe(40);
  });
  it('pages moved and removed are compared with where they came from; a wrong one is seen', async () => {
    const b = await book(40), gone = deletePages([3, 7]), order = [...all(40)].reverse(), turned = reorder(order);
    for (const op of [gone, turned]) {
      const pairs = op.pageMap!(40).map((j, i) => [i, j] as [number, number]).filter(p => p[1] >= 0);
      expect(await notProven(b, await op.run(b.slice()), pairs)).toEqual([]);
      const off = pairs.map(([i, j], k) => [i, k === 10 ? pairs[11][1] : j] as [number, number]);
      expect(await notProven(b, await op.run(b.slice()), off)).toEqual([off[10]]);
    }
  });
  it('objects that point at each other in a ring end', async () => {
    const ring = (n: number) => async () => {
      const d = await PDFDocument.create(); for (let i = 0; i < 2; i++) d.addPage();
      const x = d.context.nextRef(), y = d.context.nextRef();
      d.context.assign(x, d.context.obj({ Y: y })); d.context.assign(y, d.context.obj({ X: x, N: n }));
      d.getPage(0).node.set(PDFName.of('Annots'), d.context.obj([x, y]));
      return d.save();
    };
    expect(await notProven(await ring(1)(), await ring(1)(), keep(2))).toEqual([]);
    expect(await notProven(await ring(1)(), await ring(2)(), keep(2))).toEqual([[0, 0]]);
  });
});

describe('colours count (PB-A02)', () => {
  const two = (a: Px, b: Px) => ({ withDoc: async (x: Uint8Array, f: (e: unknown, d: unknown) => unknown) => f(x, { pages: [0] }), pixels: async (e: Uint8Array) => (e[0] === 1 ? a : b) }) as never;
  const check = (a: Px, b: Px) => checkPairs(two(a, b), new Uint8Array([1]), new Uint8Array([2]), 1, [[0, 0]]);
  it('red and a green as dark as it are not alike; nor is a page that became see-through', async () => {
    expect(await check(flat(255, 0, 0), flat(0, 130, 0))).toMatch(/looking different/);
    expect(await check(flat(0, 0, 0), flat(0, 0, 200))).toMatch(/looking different/);
    expect(await check(flat(9, 9, 9), flat(9, 9, 9, 0))).toMatch(/looking different/);
    expect(await check(flat(100, 100, 100), flat(110, 95, 100))).toBeNull();
  });
});

describe('an Office file holds together (PB-A03)', () => {
  const dir = join(__dirname, 'fixtures/office-corpus'), load = (f: string) => new Uint8Array(readFileSync(join(dir, f)));
  const change = (f: string, how: (z: Record<string, Uint8Array>) => void) => { const z = unzipSync(load(f)); how(z); return zipSync(z); };
  const swap = (z: Record<string, Uint8Array>, part: string, a: string | RegExp, b: string) => { const was = strFromU8(z[part]), now = was.replace(a, b); expect(now).not.toBe(was); z[part] = strToU8(now); };
  it('files as Office, LibreOffice and others wrote them are sound', () => {
    for (const f of readdirSync(dir)) { const kind = /\.(docx|pptx|xlsx)$/.exec(f)?.[1]; if (kind) expect([f, brokenPart(load(f), kind as 'docx')]).toEqual([f, null]); }
  });
  it('well-formed XML that points at what is not there is named', () => {
    const sheet = change('two-sheets.xlsx', z => { delete z[Object.keys(z).find(n => /worksheets\/sheet2\.xml$/.test(n))!]; });
    expect(brokenPart(sheet, 'xlsx')).toMatch(/sheet2\.xml/);
    expect(brokenPart(change('budget.xlsx', z => swap(z, 'xl/worksheets/sheet1.xml', /<c r="([A-Z]+\d+)"( s="\d+")?/, '<c r="$1" s="9999"')), 'xlsx')).toMatch(/styles\.xml 9999/);
    expect(brokenPart(change('pictures.docx', z => { delete z[Object.keys(z).find(n => /media\//.test(n))!]; }), 'docx')).toMatch(/media\//);
    expect(brokenPart(change('pictures.docx', z => swap(z, 'word/document.xml', /r:embed="[^"]*"/, 'r:embed="rId999"')), 'docx')).toMatch(/document\.xml: rId999/);
    expect(brokenPart(change('comments.docx', z => swap(z, 'word/document.xml', /<w:commentReference w:id="\d+"/, '<w:commentReference w:id="777"')), 'docx')).toMatch(/comment 777/);
    expect(brokenPart(change('deck.pptx', z => { delete z['ppt/slides/_rels/slide1.xml.rels']; }), 'pptx')).toMatch(/slide1\.xml/);
    expect(brokenPart(change('letter.docx', z => { z['word/odd.zzz'] = strToU8('x'); }), 'docx')).toMatch(/Content_Types.*odd\.zzz/);
  });
  it('what was already loose in the file opened stops no save; anything new does', () => {
    const loose = change('pictures.docx', z => { z['word/odd.zzz'] = strToU8('x'); });
    expect(brokenPart(loose, 'docx')).toMatch(/odd\.zzz/);
    expect(brokenPart(loose, 'docx', loose)).toBeNull();
    const worse = (() => { const z = unzipSync(loose); delete z[Object.keys(z).find(n => /media\//.test(n))!]; return zipSync(z); })();
    expect(brokenPart(worse, 'docx', loose)).toMatch(/media\//);
  });
  it('text that only talks about XML is not taken for it', () => {
    expect(brokenPart(change('letter.docx', z => swap(z, 'word/document.xml', /(<w:t[^>]*>)/, '$1&lt;a r:id="rId999"&gt; ')), 'docx')).toBeNull();
  });
});

it('nothing is published or packed past the vulnerability check (PB-A07)', () => {
  const job = (file: string, name: string) => new RegExp(`\\n  ${name}:\\n([\\s\\S]*?)(?=\\n  [\\w-]+:\\n|$)`).exec(readFileSync(join(__dirname, '../.github/workflows', file), 'utf8').replace(/\r/g, '').replace(/^[\s\S]*\njobs:/, ''))![1];
  expect(job('windows.yml', 'release')).toMatch(/needs: \[build, audit\]/);
  expect(job('store.yml', 'msix')).toMatch(/needs: audit/);
  for (const f of ['windows.yml', 'store.yml']) { expect(job(f, 'audit')).toMatch(/npm audit/); expect(job(f, 'audit')).toMatch(/cargo audit/); }
});
