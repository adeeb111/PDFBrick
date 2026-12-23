// @vitest-environment happy-dom
/* Small Word, Excel and PowerPoint files of 97 to 2003 made here, each with one thing that was once read wrongly. */
import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { fromOld } from '../src/office/old-office';

const cat = (...l: Uint8Array[]) => { const o = new Uint8Array(l.reduce((n, b) => n + b.length, 0)); let p = 0; for (const b of l) { o.set(b, p); p += b.length; } return o; };
const u8 = (...n: number[]) => new Uint8Array(n), u16 = (...n: number[]) => cat(...n.map(x => u8(x & 255, (x >> 8) & 255))), u32 = (...n: number[]) => cat(...n.map(x => u8(x & 255, (x >>> 8) & 255, (x >>> 16) & 255, x >>> 24)));
const chars = (s: string) => new Uint8Array([...s].map(c => c.charCodeAt(0))), uni = (s: string) => u16(...[...s].map(c => c.charCodeAt(0)));

/** A compound file with these streams in its root (each filled up to 4096 bytes or more, so all stand in whole sectors). */
function compound(streams: [string, Uint8Array][]): Uint8Array {
  const S = 512, fat: number[] = [0xfffffffd], body: Uint8Array[] = [], dir: Uint8Array[] = [], pad = (b: Uint8Array, n: number) => cat(b, new Uint8Array(Math.max(0, n - b.length)));
  const entry = (name: string, type: number, right: number, child: number, start: number, size: number) => cat(pad(uni(name), 64), u16(name.length * 2 + 2), u8(type, 1), u32(0xffffffff, right, child), new Uint8Array(36), u32(start, size, 0));
  const add = (b: Uint8Array) => { const at = fat.length, n = Math.ceil(b.length / S); for (let i = 0; i < n; i++) fat.push(i === n - 1 ? 0xfffffffe : at + i + 1); body.push(pad(b, n * S)); return at; };
  streams.forEach(([name, b], i) => { const full = pad(b, 4096); dir.push(entry(name, 2, i + 1 < streams.length ? i + 2 : 0xffffffff, 0xffffffff, add(full), full.length)); });
  const d = add(cat(entry('Root Entry', 5, 0xffffffff, 1, 0xfffffffe, 0), ...dir));
  if (fat.length > 128) throw new Error('too large for one sector table');
  const head = pad(cat(u8(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1), new Uint8Array(16), u16(0x3e, 3, 0xfffe, 9, 6), new Uint8Array(10), u32(1, d, 0, 4096, 0xfffffffe, 0, 0xfffffffe, 0, 0)), 512).slice(); head.fill(255, 80);
  return cat(head, u32(...fat, ...Array(128 - fat.length).fill(0xffffffff)), ...body);
}
const read = async (name: string, b: Uint8Array) => { const r = await fromOld(name, b), z = unzipSync(r.bytes); return { left: r.left, names: Object.keys(z), part: (n: string) => (z[n] ? strFromU8(z[n]) : '') }; };

describe('an .xls made here', () => {
  const rec = (id: number, ...b: Uint8Array[]) => { const d = cat(...b); return cat(u16(id, d.length), d); }, bof = (k: number) => rec(0x809, u16(0x600, k, 0, 0), u32(0, 0)), end = rec(0x0a);
  const num = (r: number, c: number, xf: number, n: number) => rec(0x203, u16(r, c, xf), new Uint8Array(new Float64Array([n]).buffer));
  const form = (r: number, c: number, n: number, ...rgce: number[]) => rec(0x06, u16(r, c, 0), new Uint8Array(new Float64Array([n]).buffer), u16(0), u32(0), u16(rgce.length), u8(...rgce));
  const xf = (fmt: number, pattern: number, cols: number) => rec(0xe0, u16(0, fmt, 1), u8(0, 0, 0, 0), u32(0, (pattern << 26) >>> 0), u16(cols));
  type Sheet = { name: string; hide?: number; kind?: number; recs?: Uint8Array[] };
  const book = (sheets: Sheet[], globals: Uint8Array[] = [], stream = 'Workbook') => {
    const make = (at: number[]) => cat(bof(5), ...globals, ...sheets.map((s, i) => rec(0x85, u32(at[i]), u8(s.hide ?? 0, s.kind ?? 0, s.name.length, 0), chars(s.name))), end), size = make(sheets.map(() => 0)).length, at: number[] = []; let o = size;
    const own = sheets.map(s => { const b = cat(bof(0x10), ...(s.recs ?? []), end); at.push(o); o += b.length; return b; }); return compound([[stream, cat(make(at), ...own)]]);
  };
  const sheet = (z: Awaited<ReturnType<typeof read>>, n = 1) => z.part(`xl/worksheets/sheet${n}.xml`);

  it('in a stream called Book, as some programs write it, is read when it is of 97 or later', async () => { expect(sheet(await read('a.xls', book([{ name: 'A', recs: [num(0, 0, 0, 7)] }], [], 'Book')))).toContain('<v>7</v>'); });
  it('white cells stay white, and a number format the file does not have is no format', async () => { const s = (await read('a.xls', book([{ name: 'A', recs: [num(0, 0, 1, 7)] }], [xf(0, 0, 0), xf(0xffff, 1, 65 | (64 << 7))]))).part('xl/styles.xml'); expect(s).toContain('<patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/>'); expect(s).not.toContain('65535'); });
  it('a name of one sheet alone is written with its sheet', async () => {
    const lbl = rec(0x18, u16(0), u8(0, 4), u16(11, 0, 2), u8(0, 0, 0, 0), u8(0), chars('Rate'), u8(0x3b), u16(0, 0, 0, 0, 0)), z = await read('a.xls', book([{ name: 'Uses', recs: [form(0, 0, 5, 0x59, 0, 0, 1, 0, 0, 0)] }, { name: 'Defines' }], [rec(0x1ae, u16(2, 0x401)), rec(0x17, u16(1, 0, 1, 1)), lbl])); expect(sheet(z)).toContain('<f>Defines!Rate</f>'); });
  it('two shared formulas whose places overlap keep to their own cells', async () => {
    const own = (n: number) => rec(0x4bc, u16(0, 3), u8(0, 1), u8(0, 2), u16(3), u8(0x1e, n, 0)), exp = (r: number, c: number, r0: number, c0: number) => form(r, c, 1, 1, r0, 0, c0, 0);
    const s = sheet(await read('a.xls', book([{ name: 'A', recs: [exp(0, 0, 0, 0), own(11), exp(1, 1, 1, 1), own(22), exp(2, 1, 1, 1)] }]))); expect([...s.matchAll(/<f>(\d+)<\/f>/g)].map(m => m[1])).toEqual(['11', '22', '22']); });
  it('the header, the paper and the look of a whole column stay', async () => {
    const s = sheet(await read('a.xls', book([{ name: 'A', recs: [rec(0x14, u16(5), u8(0), chars('&CTop')), rec(0xa1, u16(9, 100, 1, 1, 1, 0), new Uint8Array(20)), rec(0x7d, u16(1, 1, 2560, 1, 0, 0)), rec(0x225, u16(2, 255)), num(0, 0, 0, 1)] }], [xf(0, 0, 0), xf(0, 1, 10)])));
    expect(s).toContain('<oddHeader>&amp;CTop</oddHeader>'); expect(s).toContain('paperSize="9" orientation="landscape"'); expect(s).toMatch(/<col min="2" max="2"[^>]* style="1"/); expect(s).toContain('zeroHeight="1"'); });
  it('always has a sheet that shows, names Excel takes, and no cell past the last column', async () => {
    const z = await read('a.xls', book([{ name: 'Chart', kind: 2 }, { name: 'a [long] name that goes past the thirty-one letters', hide: 1, recs: [num(0, 5000, 0, 1), num(0, 0, 0, 2)] }])), w = z.part('xl/workbook.xml'); expect(w).not.toContain('hidden'); expect(/<sheet name="([^"]*)"/.exec(w)![1]).toMatch(/^[^[\]]{1,31}$/); expect(sheet(z).match(/<c /g)).toHaveLength(1); });
  it('a list in a formula that says it is huge and is not there is left at its value at once', async () => {
    const many = Array.from({ length: 3000 }, (_, i) => rec(0x06, u16(i, 0, 0), new Uint8Array(new Float64Array([3]).buffer), u16(0), u32(0), u16(8), u8(0x20, 0, 0, 0, 0, 0, 0, 0), u8(255, 255, 255))), t = Date.now(), z = await read('a.xls', book([{ name: 'A', recs: many.slice(0, 1200) }])); expect(Date.now() - t).toBeLessThan(8000); expect(z.left.join()).toContain('1200 formulas'); });
});

describe('a .doc made here', () => {
  /** A document of one paragraph look (`pap`) for all, one letter look for each run, and pieces that a quick save may have changed. */
  const doc = (text: string, o: { runs?: [number, number[]][]; pap?: (s: string, i: number) => number[]; prc?: number[]; prm?: number; facing?: boolean; sect?: number[]; heads?: string[] } = {}) => {
    const hd = (o.heads ?? []).join(''), all = `${text}${hd}${hd ? '\r' : ''}`, w = new Uint8Array(6144), v = new DataView(w.buffer), T: Uint8Array[] = []; let at = 0; const B = 2048;
    const put = (i: number, b: Uint8Array) => { v.setUint32(0x9a + i * 8, at, true); v.setUint32(0x9e + i * 8, b.length, true); T.push(b); at += b.length; };
    v.setUint16(0, 0xa5ec, true); v.setUint16(2, 0xc1, true); v.setUint32(0x4c, text.length, true); v.setUint32(0x54, all.length - text.length, true); w.set(chars(all), B);
    const page = (a: number, marks: number[], looks: Uint8Array[], step: number) => { w.set(u32(...marks.map(m => B + m)), a); let q = 510; looks.forEach((b, i) => { q = (q - b.length) & ~1; w.set(b, a + q); w[a + marks.length * 4 + i * step] = q / 2; }); w[a + 511] = looks.length; };
    const ends = [0]; [...all].forEach((c, i) => { if (/[\r\x07\f]/.test(c)) ends.push(i + 1); }); page(1024, ends, ends.slice(1).map((e, i) => { const g = o.pap?.(all.slice(ends[i], e), i) ?? []; const b = u8(0, 0, ...g); return b.length % 2 ? cat(u8((b.length + 1) / 2), b) : cat(u8(0, b.length / 2), b); }), 13);
    const runs = o.runs ?? [[all.length, []]], cut = [0]; for (const [n] of runs) cut.push(cut[cut.length - 1] + n); if (cut[cut.length - 1] < all.length) { cut.push(all.length); runs.push([0, []]); } page(1536, cut, runs.map(r => u8(r[1].length, ...r[1])), 1);
    put(12, u32(B, B + all.length, 3)); put(13, u32(B, B + all.length, 2)); put(33, cat(...(o.prc ? [u8(1), u16(o.prc.length), u8(...o.prc)] : []), u8(2), u32(16), u32(0, all.length), u16(0), u32((0x40000000 | (B * 2)) >>> 0), u16(o.prm ?? 0)));
    put(31, u8(o.facing ? 1 : 0, 0)); if (o.sect) { w.set(cat(u16(o.sect.length), u8(...o.sect)), 5000); put(6, cat(u32(0, text.length), u16(0), u32(5000, 0), u16(0))); } if (o.heads) { let n = 0; put(11, u32(...Array(6).fill(0), ...o.heads.map(h => { const k = n; n += h.length; return k; }), n, n + 1)); }
    put(15, cat(u16(1, 0), u8(39 + 14), new Uint8Array(39), uni('Symbol\0'))); return compound([['WordDocument', w], ['0Table', cat(...T)]]);
  };
  const body = async (b: Uint8Array) => (await read('a.doc', b)).part('word/document.xml');

  it('a sign of a symbol font is that sign, not a bracket', async () => { const x = await body(doc('160(C\r', { runs: [[3, []], [1, [0x55, 0x08, 1, 0x09, 0x6a, 0, 0, 0xb0, 0xf0]], [2, []]] })); expect(x).toContain('<w:sym w:font="Symbol" w:char="F0B0"/>'); expect(x).not.toContain('('); });
  it('what a quick save changed is there: a list of changes, and a single one', async () => { expect(await body(doc('Bold\r', { prc: [0x35, 0x08, 1], prm: 1 }))).toMatch(/<w:b\/>.*Bold/); expect(await body(doc('Middle\r', { prm: (0x05 << 1) | (1 << 8) }))).toContain('<w:jc w:val="center"/>'); });
  it('words put in by one person and taken out by another are both', async () => { const x = await body(doc('gone\r', { runs: [[4, [0x01, 0x08, 1, 0x00, 0x08, 1]], [1, []]] })); expect(x).toMatch(/<w:ins [^>]*><w:del [^>]*><w:r><w:delText/); });
  it('a paragraph put in is a tracked change, and an empty line keeps its height', async () => { const x = await body(doc('a\r\r', { runs: [[1, []], [1, [0x01, 0x08, 1]], [1, [0x43, 0x4a, 0x60, 0]]] })); expect(x).toMatch(/<w:pPr><w:rPr><w:ins [^>]*\/><\/w:rPr><\/w:pPr>/); expect(x).toContain('<w:pPr><w:rPr><w:sz w:val="96"/></w:rPr></w:pPr>'); });
  it('cells of a row that never ends keep their words', async () => { const x = await body(doc('cell\x07after\r', { pap: s => (s.startsWith('cell') ? [0x16, 0x24, 1] : []) })); expect(x).toContain('cell'); expect(x).toContain('after'); });
  it('even pages have their own header', async () => { const z = await read('a.doc', doc('text\r', { facing: true, sect: [0x11, 0x30, 1, 0x1c, 0x50, 5, 0], heads: ['Even\r\r', 'Odd\r\r', '', '', '', ''] })); expect(z.part('word/document.xml')).toMatch(/<w:headerReference w:type="even"[^>]*\/><w:headerReference w:type="default"/); expect(z.part('word/header1.xml')).toContain('Even'); expect(z.part('word/settings.xml')).toContain('evenAndOddHeaders'); expect(z.part('word/document.xml')).toContain('<w:pgNumType w:start="5"/>'); });
});

describe('a .ppt made here', () => {
  const rec = (vi: number, type: number, ...b: Uint8Array[]) => { const d = cat(...b); return cat(u16(vi, type), u32(d.length), d); }, box = (type: number, ...b: Uint8Array[]) => rec(15, type, ...b);
  it('has its slide numbers and footers, not stars, and Greek letters of the Symbol font', async () => {
    const shape = (place: number | null, ...text: Uint8Array[]) => box(0xf004, rec((202 << 4) | 2, 0xf00a, u32(1, 0)), rec(0, 0xf010, u16(10, 10, 2000, 400)), ...(place ? [box(0xf011, rec(0, 0x0bc3, u32(0), u8(place, 0, 0, 0)))] : []), box(0xf00d, ...text)), words = (s: string, ...more: Uint8Array[]) => [rec(0, 0x0f9f, u32(4)), rec(0, 0x0fa8, chars(s)), ...more];
    const drawing = (...l: Uint8Array[]) => box(0x040c, box(0xf002, box(0xf003, box(0xf004, rec(2, 0xf00a, u32(0, 5))), ...l))), foot = (inst: number, on: number, s: string) => rec((inst << 4) | 15, 0x0fd9, rec(0, 0x0fda, u16(0, on)), rec(2 << 4, 0x0fba, uni(s)));
    const greek = rec(0, 0x0fa1, u32(2), u16(0), u32(0), u32(2, 0x10000), u16(0));
    const usual = (align: number) => rec(4 << 4, 0x0fa3, u16(1), u32(0x800), u16(align), u32(0)), master = box(0x03f8, usual(2), drawing(shape(8, ...words('Page *', rec(0, 0x0fd8, u32(5)))), shape(9, ...words('*', rec(0, 0x0ffa, u32(0)))))), slide = box(0x03ee, rec(2, 0x03ef, u32(16), new Uint8Array(8), u32(0x80000000, 0), u16(7, 0)), drawing(shape(null, ...words('g', greek))));
    const list = (inst: number, ref: number, id: number) => rec((inst << 4) | 15, 0x0ff0, rec(0, 0x03f3, u32(ref, 0, 0, id, 0))), size = rec(1, 0x03e9, u32(5760, 4320, 4320, 5760, 1, 1, 0, 0), u16(4, 0), u8(0, 0, 0, 0));
    const docu = box(0x03e8, size, box(0x03f2, usual(1), box(0x07d5, rec(0, 0x0fb7, cat(uni('Symbol'), new Uint8Array(56))))), foot(3, 8 | 32, 'Our footer'), list(1, 2, 0x80000000), list(0, 3, 256));
    const at = [0, docu.length, docu.length + master.length], dirAt = at[2] + slide.length, dir = rec(0, 0x1772, u32((3 << 20) | 1, ...at)), edit = rec(0, 0x0ff5, u32(0, 0, 0, dirAt, 1, 3, 0));
    const z = await read('a.ppt', compound([['PowerPoint Document', cat(docu, master, slide, dir, edit)], ['Current User', cat(new Uint8Array(8), u32(20, 0xe391c05f, dirAt + dir.length))]])), s = z.part('ppt/slides/slide1.xml');
    expect(s).toContain('Page 4'); expect(s).toContain('Our footer'); expect(s).toContain('\u03b3'); expect(s).not.toContain('*');
    /* (a text box stands as the presentation says, in the middle; not as the master says, to the right) */
    expect(s).toContain('algn="ctr"'); expect(s).not.toContain('algn="r"');
  });
  it('a picture on every slide is in the new file once', async () => {
    const { slidesToPptx } = await import('../src/office/pptx-io'), { emptyPage } = await import('../src/draw/model'), src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const pages = [1, 2, 3].map(i => { const p = emptyPage(); p.pics.push({ id: `DP:${i}`, x: 0, y: 0, w: 10, h: 10, src }); return p; }); expect(Object.keys(unzipSync(slidesToPptx(pages, { w: 720, h: 540 }, 'x'))).filter(n => n.startsWith('ppt/media/'))).toHaveLength(1);
  });
});
