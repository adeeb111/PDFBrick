// Photos that are damaged, turned, or say more of their maker than anybody should pass on: what the kit tells of them,
// and what a drawing lets out. (Found on the Linux beta; the pictures are drawn, not photographs.)
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { PDFDocument, PDFDict, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { encode } from 'jpeg-js';
import { makeKit, type Thread } from '../kit/src/client';
import { work } from '../kit/src/work';
import { cleanPicture, jpegOrientation, mendJpeg } from '../src/formats/photo-meta';
import { readPhotoExif } from '../src/formats/exif';
import { readTiff, tiffPages } from '../src/formats/tiff';
import { jpegsIn } from '../src/formats/raw';
import { readHeif } from '../src/formats/heif';
import { pngChunk, pngFile, pngOf, pngOfRows, readPng } from '../src/formats/png';
import { emptyPage } from '../src/draw/model';
import { saveDrawingsOp } from '../src/draw/pdf';
import { exportDrawio, exportSvg } from '../src/draw/features';
import { writeVsdx } from '../src/draw/visio-out';
import { photoSaid } from '../src/core/photo';
import { dpiOf, embedPicture } from '../src/tools/convert/images-to-pdf';

const kit = makeKit(), b64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0)), join = (...p: (Uint8Array | number[])[]) => Uint8Array.from(p.flatMap(x => [...x])), chars = (s: string) => [...s].map(c => c.charCodeAt(0));
const open = async (b: Uint8Array, w?: number) => { const r = await kit.openPhoto(b, w, { as: 'rgba' }); if (!r.ok) throw new Error(r.error.message); return { ...r, at: (x: number, y: number) => [...r.rgba!.slice((y * r.width + x) * 4, (y * r.width + x) * 4 + 3)] }; };
const near = (got: number[], want: number[], by = 25) => want.forEach((v, i) => expect(Math.abs(got[i] - v), `${got} is not ${want}`).toBeLessThanOrEqual(by));
/* 64 x 48, four fields of colour, progressive, with a mark after every second block */
const PROG = b64('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wgARCAAwAEADAREAAhEBAxEB/8QAGAABAAMBAAAAAAAAAAAAAAAAAAIFBgf/xAAWAQEBAQAAAAAAAAAAAAAAAAAABQb/3QAEAAL/2gAMAwEAAhADEAAAAaiJuR//0KiJuR//0YQseP/ShCx4/9Ooibkf/9Soibkf/9WELHj/1oQseP/XqIm5H//QqIm5H//RhCx4/9KELHj/08xtpw//1Mxtpw//1eog/9bqIP/XzG2nD//QzG2nD//R6iD/0uog/9PMbacP/9TMbacP/9XqIP/W6iD/xAAUEAEAAAAAAAAAAAAAAAAAAAAQ/9oACAEBAAEFAj//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//xAAUEQEAAAAAAAAAAAAAAAAAAAAQ/9oACAEDAQE/AT//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//xAAUEQEAAAAAAAAAAAAAAAAAAAAQ/9oACAECAQE/AT//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//xAAUEAEAAAAAAAAAAAAAAAAAAAAQ/9oACAEBAAY/Aj//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//xAAUEAEAAAAAAAAAAAAAAAAAAAAQ/9oACAEBAAE/IT//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//2gAMAwEAAgADAAAAELf/0Lf/0QP/0gP/07f/1Lf/1QP/1gP/17f/0Lf/0QP/0gP/00v/1Ev/1ZP/1pP/10v/0Ev/0ZP/0pP/00v/1Ev/1ZP/1pP/xAAUEQEAAAAAAAAAAAAAAAAAAAAQ/9oACAEDAQE/ED//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//xAAUEQEAAAAAAAAAAAAAAAAAAAAQ/9oACAECAQE/ED//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//xAAUEAEAAAAAAAAAAAAAAAAAAAAQ/9oACAEBAAE/ED//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//2Q=='), APNG = b64('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAACGFjVEwAAAADAAAAAM7tusAAAAAaZmNUTAAAAAAAAAAEAAAABAAAAAAAAAAAAAAAAQAAZkfFsAAAABFJREFUeF5j/M+AAExIbDwcADPRAQfFxN8hAAAAGmZjVEwAAAABAAAABAAAAAQAAAAAAAAAAAAAAAEAAP00L2QAAAAXZmRBVAAAAAJ4XmNkaGCAAyYEkwEPBwAaBACIsiWkpgAAABpmY1RMAAAAAwAAAAQAAAAEAAAAAAAAAAAAAAABAAAQovyNAAAAGWZkQVQAAAAEeF5jZGD4zwADTHAWAwMeDgAx0wEHo8d43AAAAABJRU5ErkJggg==');
const marks = (b: Uint8Array) => { const out: number[] = []; for (let i = b.findIndex((x, k) => x === 0xff && b[k + 1] === 0xda); i + 1 < b.length; i++) if (b[i] === 0xff && b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7) out.push(i); return out; };
/** Camera details: a maker, a way up, a place. */
const exif = (turn: number, dms = [43, 7, 24], ref = 'N', space = 1) => {
  const n2 = (n: number) => [n >> 8, n & 255], n4 = (n: number) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255], tag = (t: number, type: number, count: number, v: number[]) => [...n2(t), ...n2(type), ...n4(count), ...v], rat = (l: number[]) => l.flatMap(v => [...n4(v), ...n4(1)]);
  /* main: 8 to 62; details: 62 to 80; places: 80 to 134; then the texts and numbers */
  return Uint8Array.from([0x4d, 0x4d, 0, 42, ...n4(8), ...n2(4), ...tag(0x10f, 2, 12, n4(134)), ...tag(0x112, 3, 1, [0, turn, 0, 0]), ...tag(0x8769, 4, 1, n4(62)), ...tag(0x8825, 4, 1, n4(80)), ...n4(0), ...n2(1), ...tag(0xa001, 3, 1, [0, space, 0, 0]), ...n4(0),
    ...n2(4), ...tag(1, 2, 2, [ref.charCodeAt(0), 0, 0, 0]), ...tag(2, 5, 3, n4(146)), ...tag(3, 2, 2, [0x57, 0, 0, 0]), ...tag(4, 5, 3, n4(170)), ...n4(0), ...chars('SecretMaker\0'), ...rat(dms), ...rat([79, 23, 0])]);
};
const withExif = (j: Uint8Array, e: Uint8Array) => join(j.subarray(0, 2), [0xff, 0xe1, (e.length + 8) >> 8, (e.length + 8) & 255], chars('Exif\0\0'), e, j.subarray(2));
/* 32 x 16: red on the left, blue on the right */
const plain = () => { const d = new Uint8Array(32 * 16 * 4); for (let i = 0; i < d.length; i += 4) d.set(i / 4 % 32 < 16 ? [220, 30, 30, 255] : [30, 30, 220, 255], i); return Uint8Array.from(encode({ data: d, width: 32, height: 16 }, 95).data); };
const uri = (b: Uint8Array, kind = 'jpeg') => `data:image/${kind};base64,${btoa(String.fromCharCode(...b))}`, says = (b: Uint8Array, w: string) => new TextDecoder('latin1').decode(b).includes(w);

describe('what a photo says of its maker stays out of what a drawing gives', () => {
  const photo = withExif(plain(), exif(6)), page = () => ({ ...emptyPage(), pics: [{ id: 'DP:1', x: 100, y: 100, w: 80, h: 160, src: uri(photo) }] }), show = { notes: true, drawing: true };
  it('the photo here does say it', () => { expect(readPhotoExif(photo)).toMatchObject({ 'Camera make': 'SecretMaker', Orientation: '6' }); expect(readPhotoExif(photo).Place).toMatch(/^43\.12333/); });
  it('not in the PDF, neither in its picture nor in the drawing kept in it; and there it stands upright', async () => {
    const doc = await PDFDocument.create(); doc.addPage([600, 800]); const out = await saveDrawingsOp(new Map([[0, page()]]), 'editable').run(await doc.save({ useObjectStreams: false })), got = await PDFDocument.load(out); let pics = 0;
    for (const [, o] of got.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream) {
      const raw = o.getContents(), text = new TextDecoder('latin1').decode(o.dict.get(PDFName.of('Subtype')) === PDFName.of('Image') ? raw : decodePDFRawStream(o).decode()); if (o.dict.get(PDFName.of('Subtype')) === PDFName.of('Image')) pics++;
      expect(text).not.toContain('SecretMaker'); for (const m of text.matchAll(/base64,([A-Za-z0-9+/=]+)/g)) { expect(says(b64(m[1]), 'SecretMaker')).toBe(false); expect(jpegOrientation(b64(m[1]))).toBe(6); }
    }
    expect(pics).toBe(1);
    const { shown } = await drawn(out); near(shown(140, 120), [220, 30, 30], 40); near(shown(140, 240), [30, 30, 220], 40);
  });
  it('nor in draw.io, SVG and Visio', async () => {
    for (const s of [exportDrawio(page(), show), exportSvg(page(), show)!]) for (const m of s.matchAll(/data:image\/jpeg(?:;base64)?,([A-Za-z0-9+/=]+)/g)) expect(says(b64(m[1]), 'SecretMaker')).toBe(false);
    expect(says(await writeVsdx(page(), show, { w: 600, h: 800 }, 'x'), 'SecretMaker')).toBe(false);
  });
  it('a PNG and a WebP keep the one fact of which way up they are; a GIF loses its comment and still plays', async () => {
    const png = await pngOf(Uint8Array.of(255, 0, 0, 255, 0, 0, 255, 255), 2, 1), p = join(png.slice(0, 33), pngChunk('eXIf', exif(6)), png.slice(33)), c = cleanPicture(p); expect(says(c, 'SecretMaker')).toBe(false); expect(readPhotoExif(c)).toEqual({ Orientation: '6' }); expect(readPng(c).hurt).toBe(false);
    const gif = b64('R0lGODlhBAACAIEAAP8AAAD/AAAA/wkJCSH5BAEAAAIALAAAAAAEAAIAAAgJAAEEECCQYICAADs='), said = join(gif.slice(0, 25), [0x21, 0xfe, 5], chars('43.12'), [0], gif.slice(25)); expect(cleanPicture(said)).toEqual(gif); expect((await open(cleanPicture(said))).width).toBe(4);
  });
});
/** The page as PDFium draws it, by points from its top left. */
async function drawn(pdf: Uint8Array) { const r = await kit.renderPage(pdf, 1, 600); if (!r.ok) throw new Error(r.error.message); const p = readPng(r.png), px = new Uint8Array(p.w * p.h * 4); await p.rows((y, row) => px.set(row.subarray(0, p.w * 4), y * p.w * 4)); return { shown: (x: number, y: number) => [...px.slice((y * p.w + x) * 4, (y * p.w + x) * 4 + 3)] }; }

describe('damage is told, and what can be shown is', () => {
  it('a progressive JPEG with a piece missing, one twice, or cut in half is not a black picture', async () => {
    const m = marks(PROG), whole = await open(PROG); expect(whole.notes).toEqual([]); expect(mendJpeg(PROG)).toBeNull(); near(whole.at(10, 10), [200, 60, 40]);
    for (const bad of [join(PROG.slice(0, m[2]), PROG.slice(m[4])), join(PROG.slice(0, m[4]), PROG.slice(m[2]))]) { const p = await open(bad); expect(p.notes.join()).toMatch(/damaged/); near(p.at(4, 40), [50, 70, 200], 60); near(p.at(60, 44), [230, 230, 230], 60); expect(await kit.photoInfo(bad)).toMatchObject({ warnings: [expect.stringMatching(/damaged/)] }); }
    const half = await open(PROG.slice(0, Math.floor(PROG.length * 0.7))); expect(half.notes.join()).toMatch(/cut short/); expect(half.at(10, 10).some(v => v > 30)).toBe(true);
  });
  it('whole or cut short is told by the picture\'s own end, not by what is behind or inside it', async () => {
    const j = plain(), info = async (b: Uint8Array) => { const i = await kit.photoInfo(b); return i.ok ? i.warnings.join() : i.error.message; };
    expect(await info(join(j, new Uint8Array(3000)))).toBe(''); expect(await info(withExif(j.slice(0, -40), join(exif(1), plain())))).toMatch(/cut short/);
    const png = await pngOf(new Uint8Array(400).fill(9), 10, 10); expect(await info(join(png, new Uint8Array(2000)))).toBe(''); expect(await info(join(png.slice(0, -12), chars('IEND')))).toMatch(/cut short/);
  });
  it('a PNG with a wrong check or a colour its list does not have, and an animated one', async () => {
    const png = pngFile(Uint8Array.of(0, 5, 0), 2, 1, 8, 0), bad = png.slice(); bad[29] ^= 1; expect((await open(bad)).notes.join()).toMatch(/damaged/); expect((await open(png)).notes).toEqual([]);
    const list = png.slice(); list[25] = 3; const p = join(list.slice(0, 29), [0, 0, 0, 0], pngChunk('PLTE', Uint8Array.of(1, 2, 3)), png.slice(33)); expect((await open(p)).notes.join()).toMatch(/damaged/);
    expect((await open(APNG)).notes).toEqual(['It is an animated picture: this is its first one.']); expect(await kit.photoInfo(APNG)).toMatchObject({ warnings: [expect.stringMatching(/animated/)] });
  });
  it('a file cut off in its header still says what it is; a GIF whose picture lies outside is damaged', async () => {
    for (const [b, kind] of [[chars('GIF89a'), 'gif'], [chars('8BPS'), 'psd'], [[0x49, 0x49, 42, 0], 'tiff'], [[0, 0, 0, 24, ...chars('ftypheic')], 'heic']] as [number[], string][]) expect(await kit.photoInfo(Uint8Array.from(b))).toMatchObject({ ok: true, kind, width: 0 });
    const gif = b64('R0lGODlhBAACAIEAAP8AAAD/AAAA/wkJCSH5BAEAAAIALAAAAAAEAAIAAAgJAAEEECCQYICAADs='), at = gif.indexOf(0x2c); gif.set([255, 255, 255, 255], at + 1); expect(await kit.openPhoto(gif)).toMatchObject({ ok: false, error: { code: 'damaged' } }); expect(await kit.photoInfo(gif)).toMatchObject({ warnings: [expect.stringMatching(/damaged/)] });
  });
  it('the app tells it in a sentence', () => { expect(photoSaid(['The file is cut short: a part of the picture is missing.'])).toBe('Part of the picture is missing: its file is cut short.'); expect(photoSaid(['It has 3 pages: this is the first.'])).toMatch(/3 pages/); expect(photoSaid(['It is the preview the camera kept in the RAW photo.'])).toBe(''); });
});

describe('TIFF', () => {
  const tiff = (tags: [number, number, number[]][], data: number[], more = new Uint8Array()) => { const at = 8 + 2 + tags.length * 12 + 4; let end = at; const extra: number[] = [], b: number[] = [0x49, 0x49, 42, 0, 8, 0, 0, 0, tags.length, 0], n4 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24], size = tags.reduce((n, [, t, v]) => n + (v.length * (t === 3 ? 2 : 4) > 4 ? v.length * (t === 3 ? 2 : 4) : 0), 0);
    for (const [tag, type, v] of tags) { const vals = tag === 273 ? [at + size] : v, raw = vals.flatMap(x => (type === 3 ? [x & 255, x >> 8] : n4(x))); b.push(tag & 255, tag >> 8, type, 0, ...n4(vals.length)); if (raw.length > 4) { b.push(...n4(end)); extra.push(...raw); end += raw.length; } else b.push(...raw, ...Array<number>(4 - raw.length).fill(0)); } return join(b, [0, 0, 0, 0], extra, data, more); };
  const base = (w: number, bits: number[], kind: number, spp: number, n: number): [number, number, number[]][] => [[256, 3, [w]], [257, 3, [1]], [258, 3, bits], [259, 3, [1]], [262, 3, [kind]], [273, 4, [0]], [277, 3, [spp]], [278, 3, [1]], [279, 4, [n]]];
  const row = async (b: Uint8Array) => { const r = readTiff(b, async () => new Uint8Array()); if (typeof r === 'string') return r; const out: number[] = []; await r.rows((_, x) => out.push(...x)); return out; };
  it('colours of 1 and 4 bits a channel go from black to white, ink too', async () => {
    expect(await row(tiff(base(2, [4, 4, 4], 2, 3, 3), [0xff, 0xff, 0xff]))).toEqual([255, 255, 255, 255, 255, 255, 255, 255]); expect(await row(tiff(base(1, [1, 1, 1], 2, 3, 1), [0xe0]))).toEqual([255, 255, 255, 255]);
    expect(await row(tiff(base(2, [4, 4, 4, 4], 5, 4, 4), [0, 0, 0xff, 0xff]))).toEqual([255, 255, 255, 255, 0, 0, 0, 255]);
  });
  it('numbers with a sign, and channels of different sizes', async () => {
    expect((await row(tiff([...base(3, [16], 1, 1, 6), [339, 3, [2]]], [0, 0x80, 0, 0, 0xff, 0x7f])) as number[]).filter((_, i) => i % 4 === 0)).toEqual([0, 128, 255]); expect(await row(tiff(base(2, [8, 8, 4], 2, 3, 5), [255, 255, 255, 255, 255]))).toMatch(/not read here/);
  });
  it('how many pages, when there are thousands; how large it is on paper', () => {
    const n = 1500, b = new Uint8Array(8 + n * 18), v = new DataView(b.buffer); b.set([0x49, 0x49, 42, 0]); v.setUint32(4, 8, true); for (let i = 0; i < n; i++) { const at = 8 + i * 18; v.setUint16(at, 1, true); v.setUint16(at + 2, 256, true); v.setUint16(at + 4, 3, true); v.setUint32(at + 6, 1, true); v.setUint32(at + 14, i + 1 < n ? at + 18 : 0, true); } expect(tiffPages(b)).toBe(n);
    const t = tiff([...base(1, [8], 1, 1, 1), [282, 5 as number, [300, 1]], [296, 3, [2]]], [0]); const k = 10 + 9 * 12; t.set([1, 0, 0, 0], k + 4); expect(dpiOf(t)).toBe(300);
  });
});

describe('what it says is true', () => {
  it('a place that cannot be, or that does not say which half of the world, is none; other nonsense goes too', () => {
    const e = (x: Uint8Array) => readPhotoExif(withExif(plain(), x)); expect(e(exif(9)).Orientation).toBeUndefined(); expect(e(exif(1, [43, 90, 90])).Place).toBeUndefined(); expect(e(exif(1, [43, 7, 24], 'X')).Place).toBeUndefined(); expect(e(exif(1, [43, 7, 24], 's')).Place).toMatch(/^-43/);
  });
  it('Adobe RGB named only by the camera: on the screen, and in a PDF', async () => {
    const d = new Uint8Array(16 * 16 * 4); for (let i = 0; i < d.length; i += 4) d.set([200, 60, 40, 255], i); const j = Uint8Array.from(encode({ data: d, width: 16, height: 16 }, 98).data), b = withExif(j, exif(1, [43, 7, 24], 'N', 2)); near((await open(j)).at(8, 8), [200, 60, 40], 4); near((await open(b)).at(8, 8), [231, 57, 34], 5);
    const doc = await PDFDocument.create(), p = await embedPicture(doc, 'a.jpg', b), x = doc.context.lookup(p.img.ref) as PDFRawStream; expect(String((x.dict as PDFDict).get(PDFName.of('ColorSpace')))).toContain('CalRGB');
  });
  it('a crop after a turn is of the picture as it is stored', () => {
    const n = (x: number, k: number) => Array.from({ length: k }, (_, i) => Math.floor(x / 256 ** (k - 1 - i)) & 255), box = (t: string, ...x: number[][]): number[] => { const all = x.flat(); return [...n(all.length + 8, 4), ...chars(t), ...all]; }, full = (t: string, v: number, ...x: number[][]) => box(t, [v, 0, 0, 0], ...x), s = (x: number) => n(x < 0 ? x + 2 ** 32 : x, 4);
    /* 64 x 48 turned a quarter to the left is 48 x 64; its top left 24 x 32 is the top right quarter as stored */
    const make = (order: number[]) => readHeif(Uint8Array.from([...box('ftyp', chars('avif'), n(0, 4), chars('avif')), ...full('meta', 0, full('pitm', 0, n(1, 2)), full('iinf', 0, n(1, 2), full('infe', 2, n(1, 2), [0, 0], chars('av01'), [0])), box('iprp', box('ipco', full('ispe', 0, n(64, 4), n(48, 4)), box('irot', [1]), box('clap', n(24, 4), n(1, 4), n(32, 4), n(1, 4), s(-12), n(1, 4), s(-16), n(1, 4))), full('ipma', 0, n(1, 4), n(1, 2), [order.length, ...order])))]))!;
    expect(make([1, 2, 3])).toMatchObject({ w: 24, h: 32, turn: 8, crop: { x: 32, y: 0, w: 32, h: 24 } }); expect(make([1, 2])).toMatchObject({ w: 48, h: 64, turn: 8 });
  });
  it('a RAW file whose directory names a large preview is not searched for others', () => {
    const big = Uint8Array.from(encode({ data: new Uint8Array(1500 * 1100 * 4).fill(120), width: 1500, height: 1100 }, 40).data), small = plain(), head = new Uint8Array(64), v = new DataView(head.buffer); head.set([0x49, 0x49, 42, 0]); v.setUint32(4, 8, true); v.setUint16(8, 2, true);
    [[513, 64], [514, big.length]].forEach(([t, x], k) => { v.setUint16(10 + k * 12, t, true); v.setUint16(12 + k * 12, 4, true); v.setUint32(14 + k * 12, 1, true); v.setUint32(18 + k * 12, x, true); }); expect(jpegsIn(join(head, big, new Uint8Array(3000), small))).toHaveLength(1);
  });
});

describe('asked for wrongly, or for more than there is', () => {
  it('a photo that holds the letters of a PDF is a photo; a PDF with a long start is a PDF', async () => {
    const png = await pngOf(new Uint8Array(1600).fill(200), 20, 20), b = join(png.slice(0, 33), pngChunk('tEXt', Uint8Array.from(chars('Comment\0%PDF-1.7'))), png.slice(33)); expect(await kit.renderPage(b, 1, 10)).toMatchObject({ ok: true, width: 10 });
    const d = await PDFDocument.create(); d.addPage([100, 100]); expect(await kit.renderPage(join(new Uint8Array(1018).fill(32), await d.save()), 1, 50)).toMatchObject({ ok: true, width: 50 });
  });
  it('maxPixels holds for a page and a photo, and is a number; the width it has is told when it is less', async () => {
    const d = await PDFDocument.create(); d.addPage([595, 842]); const pdf = await d.save(), png = await pngOf(new Uint8Array(400 * 200 * 4).fill(90), 400, 200);
    for (const b of [pdf, png]) { for (const maxPixels of [10, 1000, 7777]) { const r = await kit.renderPage(b, 1, 300, { maxPixels }); expect(r.ok && r.width * r.height).toBeLessThanOrEqual(maxPixels); expect(r.ok && r.notes.join()).toMatch(/pixels wide, not 300/); } for (const maxPixels of [-1, 0, NaN]) expect(await kit.renderPage(b, 1, 300, { maxPixels })).toMatchObject({ error: { code: 'bad-input' } }); }
    expect(await kit.renderPage(png, 1, 900)).toMatchObject({ width: 400, notes: ['It is 400 pixels wide, not 900: the photo has no more.'] }); expect(await kit.renderPage(new Uint8Array([...png.slice(0, 60)]), 2, 10)).toMatchObject({ error: { code: 'bad-input' } });
    for (const [w, as] of [[0.5, 'png'], ['100', 'png'], [NaN, 'png'], [10, 'jpg']]) expect(await kit.openPhoto(png, w as number, { as: as as 'png' })).toMatchObject({ error: { code: 'bad-input' } });
  });
  it('a picture written row by row is the same picture', async () => { const px = Uint8Array.from({ length: 50 * 30 * 4 }, (_, i) => (i * 37) & 255), again: number[] = []; void readPng(await pngOfRows({ w: 50, h: 30, alpha: true, rows: g => { for (let y = 0; y < 30; y++) g(y, px.slice(y * 200, y * 200 + 200)); } })).rows((_, r) => again.push(...r)); expect(again).toEqual([...px]); });
  it('one stored in passes, made small, is read only as far as needed', async () => { const w = 64, rows: number[] = []; for (const [x0, y0, dx, dy] of [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]) for (let y = y0; y < w; y += dy) { rows.push(0); for (let x = x0; x < w; x += dx) rows.push(x * 4); } const b = pngFile(Uint8Array.from(rows), w, w, 8, 0); b[28] = 1; const p = join(b.slice(0, 8), pngChunk('IHDR', b.slice(16, 29)), b.slice(33)), s = await open(p, 8); expect([s.width, s.height, s.fullWidth, s.notes]).toEqual([8, 8, 64, []]); for (let x = 0; x < 8; x++) near(s.at(x, 3), [x * 32 + 14], 16); expect((await open(p)).at(63, 63)[0]).toBe(252); });
});

describe('the shell under strain', () => {
  type M = { id: number; op: string };
  const fake = (o: { answer?: (m: M) => object | null; up?: boolean } = {}) => { const all: { err: (e: unknown) => void; hear: (m: { id: number; r: unknown }) => void; ended: boolean; got: M[] }[] = []; return { all, thread: (): Thread => { const me = { err: (_: unknown) => {}, hear: (_: { id: number; r: unknown }) => {}, ended: false, got: [] as M[] }; all.push(me); return { post: m => { me.got.push(m as M); const r = (o.answer ?? (() => ({ ok: true })))(m as M); if (r) setTimeout(() => me.hear({ id: (m as M).id, r }), 1); }, onMessage: f => { me.hear = f; }, onError: f => { me.err = f; }, end: () => { me.ended = true; } }; } }; };
  const B = Uint8Array.of(1, 2, 3);
  it('thousands of calls that fail at once are all answered', async () => { let n = 0; const k = makeKit({ thread: () => { if (n++ > 1) throw new Error('no'); let go: (e: unknown) => void = () => {}; return { post: () => { setTimeout(() => go({}), 5); }, onMessage: () => {}, onError: f => { go = f; }, end() {} }; } }); const r = await Promise.all(Array.from({ length: 20_000 }, () => k.identify('a', B, { timeoutMs: 5000 }))); expect(r.every(x => !x.ok && x.error.code === 'failed')).toBe(true); });
  it('a worker that dies while it waits is not used again', async () => { const f = fake(), k = makeKit({ thread: f.thread }); await k.identify('a', B); f.all[0].err(new Error('ended')); expect(await k.identify('a', B, { timeoutMs: 500 })).toMatchObject({ ok: true }); expect(f.all).toHaveLength(2); k.close(); });
  it('one large picture at a time, and its worker is ended after it; small calls go by', async () => {
    const f = fake({ answer: () => null }), big = pngFile(new Uint8Array(1), 8000, 6000, 8, 2), k = makeKit({ thread: f.thread }), a = k.openPhoto(big), b = k.openPhoto(big), c = k.identify('a', B);
    expect(f.all.map(x => x.got[0].op)).toEqual(['openPhoto', 'identify']); f.all[1].hear({ id: f.all[1].got[0].id, r: { ok: true } }); await c; expect(f.all.length).toBe(2); f.all[0].hear({ id: f.all[0].got[0].id, r: { ok: true } }); await a; expect(f.all[0].ended).toBe(true); const w = f.all.find(x => !x.ended && x.got.at(-1)!.op === 'openPhoto')!; w.hear({ id: w.got.at(-1)!.id, r: { ok: true } }); expect(await b).toMatchObject({ ok: true }); k.close();
  });
  it('close ends what runs and what waits; a call given up lets its bytes go', async () => { const f = fake({ answer: () => null }), k = makeKit({ thread: f.thread }), l = Array.from({ length: 5 }, () => k.identify('a', B)); k.close(); expect((await Promise.all(l)).every(r => !r.ok && r.error.code === 'cancelled')).toBe(true); expect(f.all).toHaveLength(2); expect(f.all.every(x => x.ended)).toBe(true); expect(k.version().functions).toContain('close'); });
  it('workers that cannot start: the work is done all the same, where there is somebody to tell', async () => {
    const told: string[] = [], thread = (): Thread => { let e: (x: unknown) => void = () => {}; return { post: () => { setTimeout(() => e(new Error('not found')), 1); }, onMessage: () => {}, onError: f => { e = f; }, end() {} }; }, k = makeKit({ thread, alone: w => told.push(w) }); expect(await k.draw('graph TD\n a-->b')).toMatchObject({ ok: true }); expect(await k.draw('graph TD\n a-->b')).toMatchObject({ ok: true }); expect(told).toEqual(['not found']);
    expect(await makeKit({ thread }).draw('graph TD\n a-->b')).toMatchObject({ ok: false, error: { code: 'failed' } });
  });
  it('limits count for boxes and links too, and are told as they are', async () => {
    const boxes = [{ id: 'a', label: 'x'.repeat(5000) }]; expect(await kit.draw({ boxes }, { maxBytes: 10 })).toMatchObject({ error: { code: 'too-large', message: 'The text is larger than 10 bytes.' } }); expect(await kit.draw({ boxes: Array.from({ length: 200_000 }, (_, i) => ({ id: `n${i}`, label: '' })) }, { maxBoxes: 1 })).toMatchObject({ error: { code: 'too-large' } });
    for (const maxPages of [NaN, -1, '1']) expect(await kit.readText('a.txt', strToU8('words'), { maxPages: maxPages as number })).toMatchObject({ error: { code: 'bad-input' } }); expect(await kit.identify('a.txt', strToU8('words'), { quick: true, maxBytes: 2 })).toMatchObject({ error: { code: 'too-large' } });
    const gone = new Uint8Array(4); structuredClone(gone, { transfer: [gone.buffer] }); expect(await kit.identify('a', gone)).toMatchObject({ error: { code: 'bad-input' } });
  });
  it('ten thousand groups inside each other are not ten thousand frames', async () => {
    const n = 10_000, r = await work('draw', { input: `flowchart TD\n${Array.from({ length: n }, (_, i) => `subgraph s${i}`).join('\n')}\nA[deep]\n${'end\n'.repeat(n)}B-->A`, options: {} }); expect(r.ok && r.width).toBeLessThan(3000); expect(r.ok && r.notes.join()).toMatch(/Only 12 of 10000 groups/); expect(r.ok && r.parts.filter(p => p.kind === 'link')).toHaveLength(1);
  }, 30_000);
});

describe('words', () => {
  const W = (body: string, more: Record<string, string> = {}) => zipSync({ '[Content_Types].xml': strToU8('<Types/>'), 'word/document.xml': strToU8(`<w:document xmlns:w="w"><w:body>${body}</w:body></w:document>`), ...Object.fromEntries(Object.entries(more).map(([k, v]) => [k, strToU8(v)])) }), p = (s: string, pr = '') => `<w:p><w:r>${pr}<w:t>${s}</w:t></w:r></w:p>`;
  const X = (sheet: string, shared = '', state = '') => zipSync({ 'xl/workbook.xml': strToU8(`<workbook xmlns:r="r"><sheets><sheet name="S" ${state} sheetId="1" r:id="r1"/></sheets></workbook>`), 'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="r1" Type="x/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'), 'xl/worksheets/sheet1.xml': strToU8(`<worksheet><sheetData>${sheet}</sheetData></worksheet>`), 'xl/sharedStrings.xml': strToU8(`<sst>${shared}</sst>`) });
  const read = async (n: string, b: Uint8Array) => { const r = await kit.readText(n, b); if (!r.ok) throw new Error(r.error.message); return r; };
  it('what stands in a comment of the file\'s code is no word of it', async () => {
    expect((await read('a.docx', W(`${p('REAL')}<!-- ${p('FAKE')} --><?pi ${p('FAKE')}?>${p('AFTER')}`))).parts.map(x => x.text)).toEqual(['REAL', 'AFTER']); expect((await read('a.xlsx', X('<row r="1"><c r="A1" t="s"><v>0</v></c></row>', '<!-- <si><t>FAKE</t></si> --><si><t>TRUE CELL</t></si>'))).parts.map(x => x.text)).toEqual(['TRUE CELL']);
  });
  it('one paragraph of millions of letters is cut at the limit, and told', async () => { const r = await read('a.docx', W(p('x'.repeat(3_000_000)))); expect(r.parts[0].text).toHaveLength(2_000_000); expect(r.notes.join()).toMatch(/very long/); });
  it('cells that are never closed cost no more than others', async () => { const t = Date.now(); await read('a.xlsx', X('<c>'.repeat(300_000))); expect(Date.now() - t).toBeLessThan(8000); });
  it('the kit has every font that the reader may ask it for', async () => {
    await import('../kit/src/fonts'); const { fontFiles } = await import('../src/text/font-files'), names = [...readFileSync('src/text/glyph-map.ts', 'utf8').matchAll(/\], ?\[|'(Noto\w+_(?:400Regular|700Bold))'/g)].map(m => m[1]).filter(Boolean); expect(names.length).toBeGreaterThan(30); for (const n of names) expect((await fontFiles.own(n))?.length ?? 0, n).toBeGreaterThan(10_000);
  });
  it('hidden words, and a hidden sheet, are told', async () => {
    expect((await read('a.docx', W(p('A') + p('B', '<w:rPr><w:vanish/></w:rPr>')))).notes.join()).toMatch(/hidden words/); expect((await read('a.docx', W(p('A') + p('B', '<w:rPr><w:vanish w:val="0"/></w:rPr>')))).notes.join()).not.toMatch(/hidden/);
    expect((await read('a.xlsx', X('<row r="1"><c r="A1"><v>7</v></c></row>', '', 'state="veryHidden"'))).notes.join()).toMatch(/hidden sheets/);
  });
  it('a ZIP whose own comment looks like its end, and one of 21,000 parts, are what they are', async () => {
    const z = W(p('A')), c = join(chars('hello PK\x05\x06'), new Uint8Array(18)), b = join(z, c); new DataView(b.buffer).setUint16(z.length - 2, c.length, true); expect(await kit.identify('a.docx', b)).toMatchObject({ kind: 'docx', warnings: [] });
    const many: Record<string, Uint8Array> = {}; for (let i = 0; i < 21_000; i++) many[`x/${i}`] = new Uint8Array(); many['word/document.xml'] = strToU8('<w:document/>'); expect(await kit.identify('a.docx', zipSync(many, { level: 0 }))).toMatchObject({ kind: 'docx' });
  }, 30_000);
  it('what it is, whether the name fits and what is warned of say the same', async () => {
    const zip = zipSync({ 'a.txt': strToU8('x') }), pdf = await PDFDocument.create().then(d => { d.addPage(); return d.save(); }); expect(await kit.identify('x.docx', zip)).toMatchObject({ kind: 'zip', fits: false, warnings: [expect.any(String)] }); expect(await kit.identify('a.xml', pdf)).toMatchObject({ kind: 'pdf', fits: false, opensAs: 'pdf', warnings: [expect.any(String)] });
    expect(await kit.identify('a.pdf', join(new Uint8Array(500).fill(32), pdf))).toMatchObject({ kind: 'pdf', fits: true, warnings: [] }); expect(await kit.identify('a.jpg', plain())).toMatchObject({ kind: 'jpeg', fits: true, opensAs: 'jpeg' });
  });
});
