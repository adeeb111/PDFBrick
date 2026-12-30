// @vitest-environment happy-dom
// The 1.4 hunt's findings about files made to be slow or huge, what a search and an answer cover, photos and printing.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { gzipSync, strToU8, zipSync } from 'fflate';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { dirs } from '../src/formats/tiff';
import { readTiffExif } from '../src/formats/exif';
import { readMesh } from '../src/formats/mesh';
import { readDxf } from '../src/formats/dxf';
import { parseXml } from '../src/formats/xmlite';
import { cleanPicture } from '../src/formats/photo-meta';
import { show } from '../src/formats/pixels';
import { gunzipUpTo } from '../src/formats/unzlib';
import { Calc } from '../src/office/formula';
import { checkArchive, unzipParts } from '../src/project/manifest';
import { cameFrom, type Doc, type Version } from '../src/together/model';
import { coverageOf, coverageLine, complete } from '../src/search/coverage';
import { checkPdf } from '../src/terminal/check';
import { preflight } from '../src/inspect/preflight';
import { aboutFront } from '../src/mindbot/remote';
import { makeOffice } from '../src/office/make-file';
import { sameAuthor } from '../src/research/add';
import { fitPaper } from '../src/print/native';
import { fromDesktop } from '../src/app/native';
import { Desk, type Machine } from '../src/counter/desk';
import { EMPTY, LIMITS } from '../src/counter/orders';
import { newShop } from '../src/counter/door';
import { makeKit } from '../kit/src/client';
import { nodeRenderer } from './helpers/node-pdfium';

const quick = <T>(f: () => T, ms = 5000): T => { const t = performance.now(), r = f(); expect(performance.now() - t).toBeLessThan(ms); return r; };
const le = (n: number, k: number) => Array.from({ length: k }, (_, i) => (n >>> (8 * i)) & 255);

describe('files made to be slow or huge', () => {
  it('a TIFF whose tags all point at one long list is not read for minutes', () => {
    const n = 4000, head = [0x49, 0x49, 42, 0, ...le(8, 4), ...le(n, 2)], tags = Array.from({ length: n }, (_, i) => [...le(i + 1, 2), ...le(3, 2), ...le(200_000, 4), ...le(0, 4)]).flat();
    const b = new Uint8Array(500_000); b.set([...head, ...tags]);
    const d = quick(() => dirs(b)); expect([...d[0].values()].reduce((a, v) => a + v.length, 0)).toBeLessThanOrEqual(4_000_000);
  });
  it('camera details that point back at themselves end', () => {
    const n = 2000, tags = Array.from({ length: n }, () => [...le(0x8769, 2), ...le(4, 2), ...le(1, 4), ...le(8, 4)]).flat();
    quick(() => readTiffExif(Uint8Array.from([0x49, 0x49, 42, 0, ...le(8, 4), ...le(n, 2), ...tags, 0, 0, 0, 0])));
  });
  it('a model whose parts name each other over and over is refused', () => {
    const nodes = Array.from({ length: 32 }, (_, i) => ({ children: [i + 1, i + 1] })), json = strToU8(JSON.stringify({ scenes: [{ nodes: [0] }], nodes: [...nodes, {}], meshes: [] }).padEnd(4000));
    const b = Uint8Array.from([0x67, 0x6c, 0x54, 0x46, ...le(2, 4), ...le(0, 4), ...le(json.length, 4), 0x4a, 0x53, 0x4f, 0x4e, ...json, ...le(4, 4), 0x42, 0x49, 0x4e, 0, 0, 0, 0, 0]);
    quick(() => expect(() => readMesh('a.glb', b)).toThrow(/too|large|triangles/i));
  });
  it('a drawing whose blocks place each other is refused, an ordinary one is read', () => {
    const line = '0\nLINE\n8\n0\n10\n0\n20\n0\n11\n5\n21\n5\n', ins = (n: string, k: number) => `0\nINSERT\n8\n0\n2\n${n}\n10\n0\n20\n0\n`.repeat(k), block = (n: string, body: string) => `0\nBLOCK\n8\n0\n2\n${n}\n10\n0\n20\n0\n${body}0\nENDBLK\n`;
    const file = (k: number) => `0\nSECTION\n2\nBLOCKS\n${block('A', line)}${block('B', ins('A', k))}${block('C', ins('B', k))}${block('D', ins('C', k))}0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${ins('D', k)}0\nENDSEC\n0\nEOF\n`;
    expect(readDxf(file(2)).counts).toBeTruthy(); quick(() => expect(() => readDxf(file(100))).toThrow(/more than 2 million/), 20_000);
  });
  it('a tag with one long word and no value is read at once, and values are read as before', () => {
    quick(() => parseXml(`<a ${'x'.repeat(300_000)}><b/></a>`)); expect(parseXml(`<a one="1" two = 'x y' n:three="&lt;"/>`).kids[0].attrs).toMatchObject({ one: '1', two: 'x y' });
  });
  it('a packed drawing stops at its limit', () => { expect(gunzipUpTo(gzipSync(new Uint8Array(5_000_000)), 1000)).toHaveLength(1000); expect(gunzipUpTo(gzipSync(strToU8('hello')), 1000)).toEqual(strToU8('hello')); });
  it('short formulas do not take all memory, and ordinary ones work', () => {
    const cells: Record<string, string> = { '0,0': '=REPT("ab",3)', '1,0': '=LEN(REPT("abcdefghij",1000000000))', '2,0': '=CONCAT("a","b")', '3,0': '=TEXTJOIN("-",TRUE,"a","","b")' };
    const c = new Calc({ raw: (_n: string, r: number, k: number) => cells[`${r},${k}`] ?? '', sheets: () => ['S'] } as never), at = (r: number) => String(c.value('S', r, 0));
    expect(at(0)).toBe('ababab'); quick(() => expect(at(1)).toBe('#VALUE!')); expect(at(2)).toBe('ab'); expect(at(3)).toBe('a-b');
  });
  it('a project with two parts of one name is refused, one without is not', () => {
    const z = zipSync({ 'project.json': strToU8('{}'), 'files/aa.txt': strToU8('one'), 'files/bb.txt': strToU8('two') }), twice = z.slice(), s = Buffer.from(twice.buffer);
    for (let i = s.indexOf('bb.txt'); i >= 0; i = s.indexOf('bb.txt', i + 1)) s.write('aa.txt', i);
    expect(checkArchive(z)).toBeNull(); expect(checkArchive(twice)).toMatch(/two parts with one name/); expect(unzipParts(twice, /txt$/).parts['files/aa.txt']).toBeUndefined();
  });
});

describe('a copy brought back while a newest version cannot be read', () => {
  it('is not said to come from a version it may not come from', async () => {
    const v = (id: string, from: string[], at: number): Version => ({ v: 1, id, doc: 'd', title: 'a.docx', at, who: 'A', file: `${id}.docx`, hash: '0'.repeat(64), size: 1, from, how: 'new' });
    const one = v('one', [], 1), two = v('two', ['one'], 2), three = v('three', ['one'], 3), d = { id: 'd', title: 'a.docx', versions: [one, two, three], ends: [two, three] } as unknown as Doc;
    const file = async (...l: string[]) => (await makeOffice('a.docx', { title: 'Plan', blocks: l.map(text => ({ kind: 'paragraph', text })) } as never)).bytes, now = async (...l: string[]) => ({ name: 'a.docx', bytes: await file(...l), who: 'B' });
    const words: Record<string, string[]> = { one: ['First.', 'Second.', 'Third.'], two: ['First.', 'Second, new.', 'Third.'] }, read = async (x: Version) => { if (!(x.id in words)) throw new Error('not here'); return file(...words[x.id]); };
    expect((await cameFrom(d, await now('First.', 'Second, new.', 'Third, new.'), read))?.id).toBe('one');
    words.three = ['First, new.', 'Second.', 'Third.']; expect((await cameFrom(d, await now('First.', 'Second, new.', 'Third, new.'), read))?.id).toBe('two');
    expect(await cameFrom(d, await now('x'), async () => { throw new Error('no'); })).toBeNull();
  });
});

describe('what a search says it covered', () => {
  const e = (path: string, o: object = {}) => ({ path, name: path, folder: '', modified: 1, size: 10, words: 5, pages: 1, id: 1, ...o }) as never;
  it('a picture, a very large file and a part of a long one are not "searched"', () => {
    const c = coverageOf([e('a.pdf'), e('b.jpg', { words: 0 }), e('c.docx', { words: 0, size: 30 << 20 }), e('d.pdf', { partly: true })]);
    expect(c).toMatchObject({ all: 4, searched: 2, named: 2, partly: 1 }); expect(complete(c)).toBe(false); expect(coverageLine(c)).toMatch(/2 pictures, books or very large files/); expect(coverageLine(c)).toMatch(/Only a part of 1 long file was read/);
    expect(complete(coverageOf([e('a.pdf'), e('d.pdf', { partly: true })]))).toBe(false); expect(complete(coverageOf([e('a.pdf')]))).toBe(true);
  });
  it('a question that takes in other files is not about the open one alone', () => {
    expect(aboutFront('what is the total of this invoice?')).toBe(true); for (const w of ['plus', 'along with', 'together with', 'and also']) expect(aboutFront(`the total of this invoice ${w} the March one`)).toBe(false);
  });
  it('one title in one year is one work only with one first author', () => {
    expect(sameAuthor('Lee, Ann and Roy, B', 'Ann Lee')).toBe(true); expect(sameAuthor('Müller, A', 'Muller, A')).toBe(true); expect(sameAuthor('Lee, Ann', 'Roy, Ben')).toBe(false); expect(sameAuthor('', 'Roy, Ben')).toBe(true);
  });
});

describe('checks of a PDF', () => {
  const pdf = async (f: (d: PDFDocument) => void) => { const d = await PDFDocument.create(); d.addPage(); f(d); return d.save({ updateFieldAppearances: false }); };
  const check = async (b: Uint8Array, k: string) => (await checkPdf(b, new Map([[k, []]]), nodeRenderer as never))[0];
  it('an unsigned signature field and an empty list are not filled; nor is a form only in XFA', async () => {
    const list = (pick: boolean) => pdf(d => { const f = d.getForm().createOptionList('Colour'); f.addOptions(['red', 'blue']); if (pick) f.select('red'); });
    expect((await check(await list(false), 'fields-filled')).ok).toBe(false); expect((await check(await list(true), 'fields-filled')).ok).toBe(true);
    const sig = await pdf(d => { const c = d.context, f = c.register(c.obj({ FT: 'Sig', T: PDFString.of('Sign here') })); d.catalog.set(PDFName.of('AcroForm'), c.obj({ Fields: [f] })); }); expect((await check(sig, 'fields-filled')).ok).toBe(false);
    const xfa = await pdf(d => { const c = d.context; d.catalog.set(PDFName.of('AcroForm'), c.obj({ Fields: [], XFA: c.register(c.stream('<xdp/>')) })); }); expect((await check(xfa, 'fields-filled')).ok).toBe(false);
  });
  it('a script in a link, in capitals in XFA, or run by a 3D scene is found', async () => {
    const link = await pdf(d => { const c = d.context; d.getPage(0).node.set(PDFName.of('Annots'), c.obj([{ Subtype: 'Link', Rect: [0, 0, 9, 9], A: { S: 'URI', URI: PDFString.of('JavaScript:alert(1)') } }])); });
    const scene = await pdf(d => { const c = d.context; c.register(c.stream('x', { Type: '3D', OnInstantiate: c.register(c.stream('y')) })); }), xfa = await pdf(d => { const c = d.context; d.catalog.set(PDFName.of('AcroForm'), c.obj({ Fields: [], XFA: c.register(c.stream('<xdp><SCRIPT>1</SCRIPT></xdp>')) })); });
    for (const b of [link, scene, xfa]) expect((await check(b, 'no-javascript')).ok).toBe(false); expect((await check(await pdf(() => {}), 'no-javascript')).ok).toBe(true);
    const inner = await pdf(d => { const c = d.context; d.getPage(0).node.set(PDFName.of('Annots'), c.obj([{ Subtype: 'Link', Rect: [0, 0, 9, 9], A: { S: 'JavaScript', JS: PDFString.of('1') } }])); });
    const says = async (b: Uint8Array) => (await preflight(b, 'archive')).checks.filter(x => x.level === 'fail').map(x => x.id).join(); expect(await says(inner)).not.toBe(await says(await pdf(() => {}))); expect(await says(xfa)).toMatch(/js|script|active/i);
  });
});

describe('photos', () => {
  const kit = makeKit(), file = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/photos/${n}`));
  it('a see-through picture made smaller stays as solid as it was', async () => {
    const p = { w: 64, h: 64, alpha: true, rows: (give: (y: number, r: Uint8Array) => void) => { const r = new Uint8Array(256); for (let i = 0; i < 64; i++) r.set([200, 100, 50, 255], i * 4); for (let y = 0; y < 64; y++) give(y, r); } };
    const s = await show(p, 1, 20); for (let i = 0; i < s.rgba.length; i += 4) expect([...s.rgba.slice(i, i + 4)]).toEqual([200, 100, 50, 255]);
  });
  it('a damaged GIF and JPEG do not keep what was written in them', () => {
    const gif = Uint8Array.from([...strToU8('GIF89a'), 1, 0, 1, 0, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 1, 0, 0, 0x99, ...strToU8('SecretMaker')]), g = cleanPicture(gif); expect(Buffer.from(g).includes('SecretMaker')).toBe(false); expect(g[g.length - 1]).toBe(0x3b);
    const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 13]), Buffer.from('SecretMaker'), Buffer.from('SecretMaker'), Buffer.from([0xff, 0xdb, 0, 3, 0, 0xff, 0xc0, 0, 11, 8, 0, 8, 0, 8, 1, 1, 0x11, 0, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 1, 2, 3, 0xff, 0xd9])]);
    const j = cleanPicture(new Uint8Array(jpg)); expect(Buffer.from(j).includes('SecretMaker')).toBe(false); expect([...j.slice(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xdb]);
  });
  it('without its worker the kit still stops a file in time, one after another', async () => {
    const heic = file('p3-turned.heic'), stop = new AbortController(), k = makeKit({ thread: () => { throw new Error('no worker'); }, alone: () => {} } as never);
    expect((await k.openPhoto(heic, 0, { as: 'rgba' })).ok).toBe(true); stop.abort(); const r = await k.openPhoto(heic, 0, { as: 'rgba', signal: stop.signal }); expect(r.ok).toBe(false); expect((await kit.openPhoto(heic, 0, { as: 'rgba' })).ok).toBe(true);
  });
});

describe('the rest', () => {
  it('a sheet is never made smaller to nothing or turned over', () => {
    const p = fitPaper([{ width: 600, height: 800 }], { papers: [{ name: 'Label', w: 100, h: 200 }], margin: 200 } as never); expect(p.smaller[0].k).toBeGreaterThan(0);
  });
  it('files of customers who have not ordered count against the shop\'s memory', async () => {
    const said: Record<string, unknown>[] = [], pc: Machine = { toPdf: async () => ({ pdf: new Uint8Array(100), pages: 1 }), print: async () => 'ok' } as never, d = new Desk(await newShop(), { ...EMPTY, bw: 2 } as never, [], pc, null, { change: () => {}, day: () => {} });
    const v = (pdf: unknown) => ({ pair: { note: (x: Record<string, unknown>) => said.push(x), send: async () => {}, state: 'open', stop: () => {} }, file: pdf && { name: 'a', pdf, pages: 1 }, orders: new Set(), busy: false, coming: 0, since: Date.now() }), D = d as unknown as { visitors: Set<unknown>; take(v: unknown, n: string, b: Blob): void };
    const full = v({ length: LIMITS.all }), next = v(null); D.visitors.add(full); D.visitors.add(next); D.take(next, 'b.pdf', new Blob(['x'])); expect(said).toEqual([{ k: 'bad', why: 'full' }]);
    D.visitors.delete(full); D.take(next, 'b.pdf', new Blob(['x'])); await vi.waitFor(() => expect(said).toHaveLength(2)); expect(said[1].k).not.toBe('bad');
  });
  it('what Rust says to a person is known to the app, so it can be translated', () => {
    const src = readFileSync('src/app/native.ts', 'utf8').replace(/\\'/g, "'"), rust = ['files', 'print', 'store', 'together', 'ai'].map(f => readFileSync(`src-tauri/src/${f}.rs`, 'utf8')).join('\n');
    for (const s of ['The file is read-only. Use Save as to keep your changes in a new file.', 'The folder is not answering.', 'That printer is not available. Check it is on and connected.', 'The model sent back something PDFBrick could not read.']) { expect(rust, s).toContain(s); expect(src, s).toContain(s); expect(fromDesktop(s)).toBe(s); }
  });
});
