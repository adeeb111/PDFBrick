// Photos in the kit (kit/src/photo.ts): every kind opened by its contents, the right way up and in screen colours, with
// the colours checked by numbers (worked out with LittleCMS). The HEIC and AVIF files are four drawn fields of colour
// (tests/fixtures/photos/make.py); the rest is made here.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { encode } from 'jpeg-js';
import { zlibSync } from 'fflate';
import { makeKit } from '../kit/src/client';
import { fromIcc, fromNclx } from '../src/formats/colour';
import { photoHead, photoKind } from '../src/formats/photo-kind';
import { show, type Pixels } from '../src/formats/pixels';
import { pngFile, pngOf, readPng } from '../src/formats/png';
import { readPhotoExif } from '../src/formats/exif';
import { jpegsIn } from '../src/formats/raw';

const kit = makeKit(), file = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/${n}`)), b64 = (s: string) => new Uint8Array(Buffer.from(s, 'base64'));
type Rgb = [number, number, number];
const open = async (b: Uint8Array, maxWidth?: number) => { const r = await kit.openPhoto(b, maxWidth, { as: 'rgba' }); if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`); return { ...r, at: (x: number, y: number) => [...r.rgba!.slice((y * r.width + x) * 4, (y * r.width + x) * 4 + 4)] }; };
const near = (got: number[], want: number[], by: number) => { for (let i = 0; i < want.length; i++) expect(Math.abs(got[i] - want[i]), `${got} is not ${want}`).toBeLessThanOrEqual(by); };
const one = (c: ReturnType<typeof fromIcc>, rgb: Rgb) => { const p = new Uint8Array([...rgb, 255]); if (c !== 'unread') c?.toScreen(p); return [...p.slice(0, 3)]; };
/** A profile of three curves and a matrix, or of one grey curve. */
function profile(space: 'RGB ' | 'GRAY', gamma: number, xyz: number[][]): Uint8Array {
  const tags: [string, number[]][] = space === 'GRAY' ? [['kTRC', [gamma]]] : [['rXYZ', xyz[0]], ['gXYZ', xyz[1]], ['bXYZ', xyz[2]], ['rTRC', [gamma]], ['gTRC', [gamma]], ['bTRC', [gamma]]], out = new Uint8Array(132 + 32 * tags.length), v = new DataView(out.buffer), put = (i: number, s: string) => { for (let k = 0; k < 4; k++) out[i + k] = s.charCodeAt(k); };
  put(16, space); put(20, 'XYZ '); v.setUint32(128, tags.length);
  tags.forEach(([name, d], k) => { const at = 132 + 12 * tags.length + 20 * k; put(132 + 12 * k, name); v.setUint32(136 + 12 * k, at); v.setUint32(140 + 12 * k, 20); put(at, d.length > 1 ? 'XYZ ' : 'curv'); if (d.length > 1) d.forEach((x, i) => v.setInt32(at + 8 + 4 * i, Math.round(x * 65536))); else { v.setUint32(at + 8, 1); v.setUint16(at + 12, Math.round(d[0] * 256)); } });
  return out;
}

describe('colours', () => {
  it('Display P3, Adobe RGB and a grey curve become what LittleCMS makes of them; white stays white, greys stay grey', () => {
    const p3 = fromIcc(photoHead(file('photos/p3-turned.heic'), 'heic').icc!), adobe = fromIcc(profile('RGB ', 2.19921875, [[0.60974, 0.31111, 0.01947], [0.20528, 0.62567, 0.06087], [0.14919, 0.06322, 0.74457]])), grey = fromIcc(profile('GRAY', 1.8, []));
    for (const [from, to] of [[[200, 60, 40], [217, 42, 23]], [[40, 180, 60], [0, 183, 30]], [[50, 70, 200], [44, 71, 208]], [[180, 120, 100], [190, 117, 96]], [[128, 128, 128], [128, 128, 128]], [[255, 255, 255], [255, 255, 255]]] as [Rgb, Rgb][]) near(one(p3, from), to, 1);
    for (const [from, to] of [[[200, 60, 40], [231, 57, 34]], [[40, 180, 60], [0, 181, 42]], [[150, 130, 90], [159, 131, 87]], [[120, 120, 120], [121, 121, 121]]] as [Rgb, Rgb][]) near(one(adobe, from), to, 1);
    for (const [from, to] of [[40, 53], [128, 146], [220, 227]]) near(one(grey, [from, from, from]), [to, to, to], 1);
  });
  it('the same given by numbers; sRGB is left exactly as it is; HDR white stays white; a table profile says it is not read', () => {
    near(one(fromNclx(12, 13), [200, 60, 40]), [217, 42, 23], 1); expect(fromNclx(1, 13)).toBeNull(); expect(fromNclx(1, 1)).toBeNull();
    /* (PQ: ordinary white, 203 cd/m², is code 0.58) */
    const pq = fromNclx(9, 16)!, white = one(pq, [148, 148, 148]), most = one(pq, [255, 255, 255]); expect(white[0]).toBeGreaterThan(225); expect(most).toEqual([255, 255, 255]); expect(one(pq, [0, 0, 0])).toEqual([0, 0, 0]);
    const table = profile('RGB ', 2.2, [[1, 1, 1], [1, 1, 1], [1, 1, 1]]); expect(fromIcc(table)).toBe('unread'); expect(fromIcc(new Uint8Array(200))).toBe('unread');
  });
});

describe('making smaller', () => {
  const of = (w: number, h: number, px: number[][], alpha = false): Pixels => ({ w, h, alpha, rows: give => { for (let y = 0; y < h; y++) give(y, Uint8Array.from(px.slice(y * w, (y + 1) * w).flat())); } });
  const W = [255, 255, 255, 255], K = [0, 0, 0, 255];
  it('averages every pixel, also when the sizes do not divide', async () => {
    expect([...(await show(of(4, 2, [W, K, W, K, K, W, K, W]), 1, 2)).rgba]).toEqual([128, 128, 128, 255, 128, 128, 128, 255]);
    const s = await show(of(3, 1, [W, K, K]), 1, 2); expect([s.w, s.h]).toEqual([2, 1]); near([...s.rgba], [170, 170, 170, 255, 0, 0, 0, 255], 1);
    const flat = await show(of(101, 67, Array.from({ length: 101 * 67 }, () => [10, 200, 90, 255])), 6, 13); expect([flat.w, flat.h]).toEqual([13, 20]); for (let i = 0; i < flat.rgba.length; i += 4) expect([...flat.rgba.slice(i, i + 4)]).toEqual([10, 200, 90, 255]);
  });
  it('what cannot be seen does not tint its neighbours', async () => { expect([...(await show(of(2, 1, [[255, 0, 0, 255], [0, 255, 0, 0]], true), 1, 1)).rgba]).toEqual([255, 0, 0, 128]); });
});

describe('HEIC and AVIF', () => {
  it('an iPhone kind of HEIC: turned once, by the file and not again by the camera, and its P3 colours on the screen', async () => {
    const b = file('photos/p3-turned.heic'), before = b.slice(), i = await kit.photoInfo(b), p = await open(b);
    expect(i).toMatchObject({ ok: true, kind: 'heic', label: 'iPhone photo (HEIC)', width: 48, height: 64, orientation: 6, size: b.length, warnings: [] }); expect([p.width, p.height, p.fullWidth, p.fullHeight]).toEqual([48, 64, 48, 64]);
    /* stored: red, green above blue, grey; shown a quarter to the right */
    near(p.at(12, 16), [44, 71, 208, 255], 6); near(p.at(36, 16), [217, 42, 23, 255], 6); near(p.at(12, 48), [128, 128, 128, 255], 4); near(p.at(36, 48), [0, 183, 30, 255], 8);
    expect(b).toEqual(before); expect(b.buffer.byteLength).toBe(before.length);
  });
  it('10 bits a colour; smaller, and as a PNG', async () => {
    const b = file('photos/ten-bit.heic'), p = await open(b, 32); expect([p.width, p.height, p.fullWidth]).toEqual([32, 24, 64]); near(p.at(8, 6), [200, 60, 40, 255], 6); near(p.at(24, 18), [128, 128, 128, 255], 3);
    const r = await kit.openPhoto(b, 32); expect(r.ok && r.rgba).toBeUndefined(); expect(r.ok && photoKind(r.png!)).toBe('png');
  });
  it('AVIF', async () => { const p = await open(file('photos/p3.avif')); expect([p.kind, p.width, p.height]).toEqual(['avif', 64, 48]); near(p.at(16, 12), [217, 42, 23, 255], 6); near(p.at(48, 36), [128, 128, 128, 255], 4); });
});

it('a photo stored in tiles that says its colours and its turn only in the boxes: the first tile\'s colours count', () => {
  const n = (x: number, k: number) => Array.from({ length: k }, (_, i) => Math.floor(x / 256 ** (k - 1 - i)) & 255), box = (t: string, ...d: number[][]): number[] => { const all = d.flat(); return [...n(all.length + 8, 4), ...[...t].map(c => c.charCodeAt(0)), ...all]; }, full = (t: string, v: number, ...d: number[][]) => box(t, [v, 0, 0, 0], ...d);
  const infe = (id: number, kind: string) => full('infe', 2, n(id, 2), [0, 0], [...kind].map(c => c.charCodeAt(0)), [0]), nclx = (primaries: number) => box('colr', [...'nclx'].map(c => c.charCodeAt(0)), n(primaries, 2), n(13, 2), n(6, 2), [128]);
  /* item 1 is a small copy in other colours, 2 the tile, 3 the photo */
  const make = (own: number[]) => Uint8Array.from([...box('ftyp', [...'heic'].map(c => c.charCodeAt(0)), n(0, 4), [...'mif1heic'].map(c => c.charCodeAt(0))), ...full('meta', 0, full('pitm', 0, n(3, 2)), full('iinf', 0, n(3, 2), infe(1, 'hvc1'), infe(2, 'hvc1'), infe(3, 'grid')), full('iref', 0, box('dimg', n(3, 2), n(1, 2), n(2, 2))),
    box('iprp', box('ipco', full('ispe', 0, n(4032, 4), n(3024, 4)), nclx(9), nclx(12), box('irot', [3])), full('ipma', 0, n(3, 4), n(1, 2), [1, 2], n(2, 2), [1, 3], n(3, 2), [own.length, ...own])))]);
  expect(photoHead(make([1, 4]), 'heic')).toMatchObject({ w: 3024, h: 4032, heif: { codec: 'grid', turn: 6, nclx: { primaries: 12, transfer: 13 } } }); expect(photoHead(make([1, 2]), 'heic').heif).toMatchObject({ turn: 1, nclx: { primaries: 9 } });
});
const tiff = (o: number) => Uint8Array.from([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]);
const chars = (s: string) => [...s].map(c => c.charCodeAt(0)), join = (...p: (Uint8Array | number[])[]) => Uint8Array.from(p.flatMap(x => [...x]));
describe('the other kinds', () => {
  it('a JPEG the right way up for each of the eight ways cameras write', async () => {
    /* the top left corner red, the top right green, the bottom left blue, as shown */
    const w = 32, h = 16, corner = { 1: [0, 0], 2: [1, 0], 3: [1, 1], 4: [0, 1], 5: [0, 0], 6: [0, 1], 7: [1, 1], 8: [1, 0] } as Record<number, number[]>;
    for (let o = 1; o <= 8; o++) {
      const [cx, cy] = corner[o], d = new Uint8Array(w * h * 4).fill(255); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((x >= 16 ? 1 : 0) === cx && (y >= 8 ? 1 : 0) === cy) d.set([250, 0, 0], (y * w + x) * 4);
      const j = encode({ data: d, width: w, height: h }, 95).data, exif = join(chars('Exif'), [0, 0], tiff(o)), b = join(j.subarray(0, 2), [0xff, 0xe1, 0, exif.length + 2], exif, j.subarray(2)), p = await open(b), side = o > 4;
      expect([p.width, p.height], String(o)).toEqual(side ? [16, 32] : [32, 16]); near(p.at(1, 1), [250, 0, 0, 255], 12); near(p.at(p.width - 2, 1), [255, 255, 255, 255], 6); near(p.at(1, p.height - 2), [255, 255, 255, 255], 6);
      expect(await kit.photoInfo(b)).toMatchObject({ orientation: o, width: p.width, height: p.height });
    }
  });
  it('a printer\'s JPEG (CMYK) is not shown inside out', async () => { const p = await open(b64('/9j/7gAOQWRvYmUAZAAAAAAA/9sAQwADAgIDAgIDAwMDBAMDBAUIBQUEBAUKBwcGCAwKDAwLCgsLDQ4SEA0OEQ4LCxAWEBETFBUVFQwPFxgWFBgSFBUU/8AAFAgAEAAQBEMRAE0RAFkRAEsRAP/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/aAA4EQwBNAFkASwAAPwD9U6/Kqvyqr9U6K/qor+qiiiv5V6/lXoor+qiv6qKK/9k=')); near(p.at(2, 8), [237, 28, 36, 255], 25); near(p.at(13, 8), [255, 255, 255, 255], 3); });
  it('a WebP with its transparency, turned as its EXIF says, with and without a mark before it', async () => {
    const plain = b64('UklGRiAAAABXRUJQVlA4TBMAAAAvAkAAEA8Q+z//D/yPCnMQ0f8QAA=='), p = await open(plain); expect([p.width, p.height]).toEqual([3, 2]); expect([p.at(0, 0), p.at(2, 1)]).toEqual([[255, 0, 0, 255], [0, 0, 255, 128]]);
    const le = (n: number) => [n & 255, (n >> 8) & 255, 0, 0];
    for (const head of [[], [...chars('Exif'), 0, 0]]) { const e = [...head, ...tiff(6)], body = [...chars('WEBPVP8X'), ...le(10), 0x18, 0, 0, 0, 2, 0, 0, 1, 0, 0, ...plain.slice(12), ...chars('EXIF'), ...le(e.length), ...e], b = join(chars('RIFF'), le(body.length), body), q = await open(b); expect([q.width, q.height]).toEqual([2, 3]); expect([q.at(1, 0), q.at(0, 2)]).toEqual([[255, 0, 0, 255], [0, 0, 255, 128]]); expect(readPhotoExif(b).Orientation).toBe('6'); }
  });
  it('a GIF with its see-through colour', async () => { const p = await open(b64('R0lGODlhBAACAIEAAP8AAAD/AAAA/wkJCSH5BAEAAAIALAAAAAAEAAIAAAgJAAEEECCQYICAADs=')); expect([p.width, p.height]).toEqual([4, 2]); expect([p.at(0, 0), p.at(1, 0), p.at(2, 0), p.at(3, 1)]).toEqual([[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 0, 0], [0, 255, 0, 255]]); });
  it('a TIFF packed with LZW, and one of 16 bits upside down', async () => {
    const p = await open(b64('SUkqAOQAAACAAAAgIBgQCgYDggEgoFgwGg4HhAIhIJhQKhYLhgMhoNhwOh4PiAQiIRiQSiYTigUioViwWi4XjAYjIZjQajYbjgcjodjwej4fkAgkIhkQikYjkgkkolkwmk4nlAolIplQqlYrlgslotlwul4vmAwmIxmQymYzmg0mo1mw2m43nA4nI5nQ6nY7ng8no9nw+n4/oBAoJBoRCoZDohEopFoxGo5HpBIpJJpRKpZLphMppNpxOp5PqBQqJRqRSqZTqhUqpVqxWq5XrBYrJZrRarZbrhcrpdrxer5fwEAACgAAAQMAAQAAAAgAAAABAQMAAQAAAAgAAAACAQMAAwAAAGIBAAADAQMAAQAAAAUAAAAGAQMAAQAAAAIAAAARAQQAAQAAAAgAAAAVAQMAAQAAAAMAAAAWAQMAAQAAAAgAAAAXAQQAAQAAANsAAAAcAQMAAQAAAAEAAAAAAAAACAAIAAgA'));
    for (let i = 0; i < 64; i++) expect(p.at(i % 8, i >> 3)).toEqual([i * 3, i * 3 + 1, i * 3 + 2, 255]);
    const tags = [[256, 2], [257, 1], [258, 16], [259, 1], [262, 1], [273, 8], [274, 3], [277, 1], [278, 1], [279, 4]], b = new Uint8Array(12 + 2 + tags.length * 12 + 4), v = new DataView(b.buffer); b.set([0x49, 0x49, 42, 0]); v.setUint32(4, 12, true); v.setUint16(8, 0x8080, true); v.setUint16(10, 0xffff, true); v.setUint16(12, tags.length, true);
    tags.forEach(([t, x], k) => { v.setUint16(14 + k * 12, t, true); v.setUint16(16 + k * 12, 3, true); v.setUint32(18 + k * 12, 1, true); v.setUint16(22 + k * 12, x, true); }); const q = await open(b); expect([q.kind, q.at(0, 0), q.at(1, 0)]).toEqual(['tiff', [255, 255, 255, 255], [128, 128, 128, 255]]);
  });
  it('a PNG of 16 bits, one with transparency written and read again, and one stored in seven passes', async () => {
    const p = await open(pngFile(Uint8Array.of(0, 0x12, 0x34, 0xff, 0xff, 0, 0), 1, 1, 16, 2)); expect(p.at(0, 0)).toEqual([0x12, 255, 0, 255]);
    const px = Uint8Array.from({ length: 5 * 3 * 4 }, (_, i) => (i * 37) & 255), again: number[] = []; void readPng(await pngOf(px, 5, 3)).rows((_, r) => again.push(...r)); expect(again).toEqual([...px]);
    /* 2 × 2: pass 1 has one pixel, pass 6 the one beside it, pass 7 the row below */
    const laced = pngFile(new Uint8Array(1), 2, 2, 8, 0), rows = zlibSync(Uint8Array.of(0, 10, 0, 20, 0, 30, 40)), data = join(laced.slice(0, 28), [1], laced.slice(29, 33), [0, 0, 0, rows.length], chars('IDAT'), rows, [0, 0, 0, 0], laced.slice(-12)), q = await open(data); expect([q.at(0, 0)[0], q.at(1, 0)[0], q.at(0, 1)[0], q.at(1, 1)[0]]).toEqual([10, 20, 30, 40]);
  });
  it('a PNG is turned as its EXIF says, on the screen and on the page of a PDF', async () => {
    const { toEmbeddable } = await import('../src/tools/convert/images-to-pdf'), png = await pngOf(Uint8Array.of(255, 0, 0, 255, 0, 0, 255, 255), 2, 1), t = tiff(6), b = join(png.slice(0, 33), [0, 0, 0, t.length], chars('eXIf'), t, [0, 0, 0, 0], png.slice(33)), p = await open(b);
    expect([p.width, p.height, p.at(0, 0), p.at(0, 1)]).toEqual([1, 2, [255, 0, 0, 255], [0, 0, 255, 255]]); expect(await toEmbeddable('a.png', b)).toEqual({ kind: 'png', bytes: b, turn: 6 });
  });
  it('Photoshop and camera RAW: the flat picture, the preview; the sensor\'s own lossless JPEG is no preview', async () => {
    const i = await kit.photoInfo(file('medium/poster.psd')); expect(i).toMatchObject({ kind: 'psd' }); expect(i.ok && Object.keys(i.details)).toEqual(['Colour', 'Depth', 'Layers']); expect((await open(file('medium/poster.psd'))).width).toBe(i.ok && i.width);
    const nef = file('medium/photo.nef'), r = await kit.photoInfo(nef), p = await open(nef, 100); expect(r).toMatchObject({ kind: 'raw' }); expect(p.width).toBe(100); expect(p.notes[0]).toMatch(/preview/);
    const j = encode({ data: new Uint8Array(64 * 64 * 4).fill(90), width: 64, height: 64 }, 90).data, lossless = Uint8Array.from(j); for (let k = 2; k < lossless.length; k++) if (lossless[k] === 0xff && lossless[k + 1] === 0xc0) { lossless[k + 1] = 0xc3; break; } expect(jpegsIn(lossless)).toEqual([]); expect(jpegsIn(Uint8Array.from(j))).toHaveLength(1);
  });
});

describe('what a photo says', () => {
  it('its kind, date, camera, place and size', async () => { const b = file('photos/sydney.jpg'), i = await kit.photoInfo(b), e = readPhotoExif(b); expect(i).toMatchObject({ ok: true, kind: 'jpeg', date: e.Taken, size: b.length }); expect(i.ok && i.place!.lat).toBeCloseTo(-33.8568, 3); expect(i.ok && i.details.Place).toBe(e.Place); });
  it('by what is in it: a HEIC is one whatever it is called, and what is no photo says so', async () => { expect(photoKind(file('photos/p3-turned.heic'))).toBe('heic'); expect(photoKind(new TextEncoder().encode('hello there, no photo'))).toBeNull(); expect(await kit.openPhoto(new Uint8Array(40))).toMatchObject({ ok: false, error: { code: 'unsupported' } }); });
});

describe('limits and damage', () => {
  it('more than 120 million pixels is refused before anything is decoded', async () => { const b = pngFile(new Uint8Array(1), 20_000, 6_001, 8, 2); expect(await kit.openPhoto(b, 10)).toMatchObject({ ok: false, error: { code: 'too-large', message: expect.stringContaining('120 million') } }); expect(await kit.photoInfo(b)).toMatchObject({ ok: true, width: 20_000, warnings: [expect.stringContaining('120 million')] }); });
  it('a JPEG damaged inside is shown after the damage too, and says so', async () => {
    /* (red above, blue below, with a mark after every second block) */
    const b = Uint8Array.from(atob('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCABAAEADAREAAhEBAxEB/8QAFgABAQEAAAAAAAAAAAAAAAAAAAUG/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABcBAQEBAQAAAAAAAAAAAAAAAAAGBAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/90ABAAC/9oADAMBAAIRAxEAPwCc5ipAf//QnOYqQH//0ZzmKkB//9Kc5ipAf//TnOYqQH//1JzmKkB//9Wc5ipAf//WnOYqQH//15zmKkB//9Cc5ipAf//RnOYqQH//0pzmKkB//9Oc5ipAf//UnOYqQH//1ZzmKkB//9ac5ipAf//XzaqYwH//0M2qmMB//9HNqpjAf//SzaqYwH//082qmMB//9TNqpjAf//VzaqYwH//1s2qmMB//9fNqpjAf//QzaqYwH//0c2qmMB//9LNqpjAf//TzaqYwH//1M2qmMB//9XNqpjAf//WzaqYwH//2Q=='), c => c.charCodeAt(0)), whole = await open(b), { mendJpeg } = await import('../src/formats/photo-meta'); expect(whole.notes).toEqual([]); expect(mendJpeg(b)).toBeNull();
    const cut = b.findIndex((x, i) => x === 0xff && b[i + 1] === 0xd3), to = b.findIndex((x, i) => i > cut && x === 0xff && b[i + 1] === 0xd5), p = await open(join(b.slice(0, cut), b.slice(to)));
    expect(p.notes[0]).toMatch(/damaged/); expect(p.at(4, 4)[0]).toBeGreaterThan(150); expect(p.at(50, 60)[2]).toBeGreaterThan(150);
    const end = await open(join(b.slice(0, cut), [0xff, 0xd9], b.slice(cut))); expect(end.notes[0]).toMatch(/damaged/); expect(end.at(50, 60)[2]).toBeGreaterThan(150);
    const { toEmbeddable } = await import('../src/tools/convert/images-to-pdf'); expect((await toEmbeddable('a.jpg', join(b.slice(0, cut), b.slice(to)))).bytes.filter((x, i, a) => x === 0xff && a[i + 1] === 0xd3)).toHaveLength(4);
  });
  it('a page picture says what is wrong with a photo, and names a document it cannot draw', async () => {
    const whole = pngFile(new Uint8Array(3 * 40 * 40 + 40), 40, 40, 8, 2), good = await kit.renderPage(whole, 1, 20); expect(good).toMatchObject({ ok: true, notes: [] });
    const jpg = Uint8Array.from(file('photos/cut.jpg')), r = await kit.renderPage(jpg, 1, 20); expect(r.ok && r.notes[0]).toMatch(/cut short|damaged/);
    const { zipSync, strToU8 } = await import('fflate'), word = zipSync({ '[Content_Types].xml': strToU8('<Types/>'), 'word/document.xml': strToU8('<w:document/>') });
    const w = await kit.renderPage(word, 1, 100); expect(!w.ok && w.error).toMatchObject({ code: 'unsupported', message: expect.stringMatching(/Word.*only a PDF or a picture can be drawn/) });
    const x = await kit.renderPage(new Uint8Array(400).fill(7), 1, 100); expect(!x.ok && x.error.message).not.toMatch(/readText/);
  });
  it('an AVIF put together more loosely than the decoder wants opens all the same', async () => {
    const b = Uint8Array.from(file('photos/p3.avif')), full = await open(b), at = (t: string) => { const i = b.findIndex((_, k) => String.fromCharCode(...b.subarray(k, k + 4)) === t); expect(i).toBeGreaterThan(0); return i; };
    b.set(chars('free'), at('pixi')); const p = await open(b); expect([p.width, p.height, p.at(5, 5)]).toEqual([full.width, full.height, full.at(5, 5)]);
  });
  it('a photo cut short is shown as far as it goes, and says so', async () => { const j = encode({ data: new Uint8Array(400 * 400 * 4).map((_, i) => (i * 7919) & 255), width: 400, height: 400 }, 80).data, p = await open(Uint8Array.from(j).slice(0, j.length >> 1), 50); expect(p.notes.join()).toMatch(/cut short/); expect((await open(Uint8Array.from(j), 50)).notes).toEqual([]); });
  it('a file cut short or garbled gives an answer, never a crash', async () => {
    const all = ['photos/p3-turned.heic', 'photos/p3.avif', 'photos/sydney.jpg', 'medium/poster.psd'].map(file) as Uint8Array[]; all.push(await pngOf(new Uint8Array(400).fill(7), 10, 10));
    for (const b of all) for (let k = 1; k < 12; k++) {
      const cut = await kit.openPhoto(b.slice(0, Math.floor(b.length * k / 12)), 20); if (!cut.ok) expect(cut.error.message.length).toBeGreaterThan(10);
      const bad = b.slice(); for (let i = k * 7; i < bad.length; i += 97) bad[i] ^= 0x55; for (const r of [await kit.openPhoto(bad, 20), await kit.photoInfo(bad)]) expect(typeof r.ok).toBe('boolean');
    }
  }, 60_000);
});
