// @vitest-environment happy-dom
// Small findings in the file formats, photos, drawing, packets, text, the web part and the kit.
import { expect, it, vi } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { encode } from 'jpeg-js';
import { makeKit } from '../kit/src/client';
import { tidyAvif } from '../kit/src/avif-tidy';
import { heifRows } from '../kit/src/photo-heif';
import { cleanPicture, iccProfile, iccTorn, stripJpegMeta } from '../src/formats/photo-meta';
import { pngChunk, pngOf } from '../src/formats/png';
import { fromIcc } from '../src/formats/colour';
import { readGif } from '../src/formats/gif';
import { readTiff } from '../src/formats/tiff';
import { dicomPixels, readDicom } from '../src/formats/dicom';
import { readCbz } from '../src/formats/cbz';
import { notebookToHtml } from '../src/formats/notebook';
import { icsRows } from '../src/formats/parse';
import { readPhotoExif } from '../src/formats/exif';
import { parseMermaid } from '../src/draw/mermaid';
import { elbowRoute } from '../src/draw/geometry';
import { bbOf } from '../src/draw/base';
import { compileFilter } from '../src/packets/dfilter';
import { readCapture } from '../src/packets/capture';
import { agrees } from '../src/web/charset';
import { forPage, seenThrough } from '../src/core/photo';

const kit = makeKit(), chars = (s: string) => [...s].map(c => c.charCodeAt(0)), join = (...p: (Uint8Array | number[])[]) => Uint8Array.from(p.flatMap(x => [...x]));
const has = (b: Uint8Array, w: string) => new TextDecoder('latin1').decode(b).includes(w), b64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const n2 = (n: number) => [n >> 8, n & 255], n4 = (n: number) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255], l2 = (n: number) => [n & 255, n >> 8], l4 = (n: number) => n4(n).reverse();
const GIF = b64('R0lGODlhBAACAIEAAP8AAAD/AAAA/wkJCSH5BAEAAAIALAAAAAAEAAIAAAgJAAEEECCQYICAADs='), jpeg = () => Uint8Array.from(encode({ data: new Uint8Array(16 * 16 * 4).fill(90), width: 16, height: 16 }, 90).data);

it('H4-22: a clean picture keeps no part that may say anything, and all that it is shown by', async () => {
  const png = await pngOf(Uint8Array.of(255, 0, 0, 255), 1, 1), colours = pngChunk('gAMA', Uint8Array.of(0, 0, 0xb1, 0x8f)), size = pngChunk('pHYs', Uint8Array.of(0, 0, 11, 19, 0, 0, 11, 19, 1));
  expect(cleanPicture(join(png.slice(0, 33), colours, size, pngChunk('plCe', strToU8('Secret street')), png.slice(33)))).toEqual(join(png.slice(0, 33), colours, size, png.slice(33)));
  const how = [0x21, 0xf9, 4, 1, 0, 0, 0, 0], words = [0x21, 0x01, 12, ...Array<number>(12).fill(0), 6, ...chars('Secret'), 0];
  expect(cleanPicture(join(GIF.slice(0, 25), how, words, GIF.slice(25)))).toEqual(GIF);
  const j = jpeg(); expect(has(j, 'JFIF')).toBe(true); expect(stripJpegMeta(j)).toBe(j);
  /* one with a small copy in its first part */
  const own = join([0xff, 0xe0, 0, 28], chars('JFIF\0'), [1, 1, 0, 0, 72, 0, 72, 2, 2], strToU8('SmallCopyOfX')), rest = j.slice(4 + ((j[4] << 8) | j[5]));
  const out = stripJpegMeta(join([0xff, 0xd8], own, rest)); expect(has(out, 'SmallCopy')).toBe(false); expect([...out.slice(2, 20)]).toEqual([0xff, 0xe0, 0, 16, ...chars('JFIF\0'), 1, 1, 0, 0, 72, 0, 72, 0, 0]); expect(out.slice(20)).toEqual(rest);
});
it('H4-23: a JPEG whose header cannot be followed still loses its camera details', () => {
  const j = jpeg(), bad = join([0xff, 0xd8, 0xff, 0xe1, 0, 18], chars('Exif\0\0SecretXYZ'), [0], [0xff, 0xe5, 0xff, 0xff], j.slice(2)); expect(has(bad, 'Secret')).toBe(true); expect(has(stripJpegMeta(bad), 'Secret')).toBe(false);
});
it('H5-6: a few & signs cannot make millions of links; ordinary ones work', () => {
  const ids = (c: string, n: number) => Array.from({ length: n }, (_, i) => c + i).join(' & ');
  expect(() => parseMermaid(`graph TD\n${ids('a', 1000)} --> ${ids('b', 1000)}`)).toThrow(/20000 links/); expect(parseMermaid(`graph TD\n${ids('a', 30)} --> ${ids('b', 30)} --> c`).edges).toHaveLength(930);
});
it('H6-5: a HEIC decoded smaller than it says is white where nothing came, and told', () => {
  const read = (width: number, height: number) => { const rows: number[][] = [], hurt = heifRows({ data: Uint8Array.from({ length: 12 }, (_, i) => i + 1), stride: 6, width, height }, 2, 2, 3, (_y, r) => { rows.push([...r]); }); return [hurt, ...rows]; };
  expect(read(2, 2)).toEqual([false, [1, 2, 3, 255, 4, 5, 6, 255], [7, 8, 9, 255, 10, 11, 12, 255]]); expect(read(1, 1)).toEqual([true, [1, 2, 3, 255, 255, 255, 255, 255], Array(8).fill(255)]);
});
it('H6-9: an animated WebP whose first picture lies beside its canvas gives the empty canvas and a note', async () => {
  const plain = b64('UklGRiAAAABXRUJQVlA4TBMAAAAvAkAAEA8Q+z//D/yPCnMQ0f8QAA=='), u3 = (n: number) => l4(n).slice(0, 3);
  const make = (x: number) => { const frame = [...u3(x), ...u3(0), ...u3(2), ...u3(1), ...u3(100), 0, ...plain.slice(12)], body = [...chars('WEBPVP8X'), ...l4(10), 0x12, 0, 0, 0, ...u3(2), ...u3(1), ...chars('ANIM'), ...l4(6), 0, 0, 0, 0, 0, 0, ...chars('ANMF'), ...l4(frame.length), ...frame]; return join(chars('RIFF'), l4(body.length), body); };
  const at = await kit.openPhoto(make(0), 0, { as: 'rgba' }), off = await kit.openPhoto(make(4), 0, { as: 'rgba' });
  expect(at.ok && [...at.rgba!.slice(0, 4), at.notes.length]).toEqual([255, 0, 0, 255, 0]); expect(off.ok && [off.width, off.height, off.rgba!.some(Boolean), off.notes.join()]).toEqual([3, 2, false, expect.stringMatching(/damaged/)]);
});
it('H6-10: an AVIF with more properties on a picture than can be counted is not put in order wrongly', () => {
  const box = (t: string, ...d: number[][]) => { const all = d.flat(); return [...n4(all.length + 8), ...chars(t), ...all]; }, range = (from: number, n: number) => Array.from({ length: n }, (_, i) => n2(from + i)).flat();
  const make = (n: number) => Uint8Array.from([...box('ftyp', chars('avif'), n4(0)), ...box('meta', n4(0), box('iprp', box('ipco', ...Array.from({ length: 400 }, () => box('free'))), box('ipma', [0, 0, 0, 1], n4(1), n2(1), [n], range(1, n)), box('ipma', [0, 0, 0, 1], n4(1), n2(1), [n], range(201, n))))]);
  expect(tidyAvif(make(200))).toBeNull(); expect(tidyAvif(make(100))).not.toBeNull();
});
it('H6-12: a colour profile that would turn the photo black, or whose parts do not make one, is not used', () => {
  const profile = (a: number) => { const tags = ['rXYZ', 'gXYZ', 'bXYZ', 'rTRC', 'gTRC', 'bTRC'], out = new Uint8Array(132 + 12 * 6 + 24 * 6), v = new DataView(out.buffer), xyz = [[0.60974, 0.31111, 0.01947], [0.20528, 0.62567, 0.06087], [0.14919, 0.06322, 0.74457]]; out.set(chars('RGB XYZ '), 16); v.setUint32(128, 6);
    tags.forEach((t, k) => { const at = 204 + 24 * k; out.set(chars(t), 132 + 12 * k); v.setUint32(136 + 12 * k, at); if (k < 3) xyz[k].forEach((x, i) => v.setInt32(at + 8 + 4 * i, Math.round(x * 65536))); else { out.set(chars('para'), at); v.setUint16(at + 8, 1); [2.2, a, 0].forEach((x, i) => v.setInt32(at + 12 + 4 * i, Math.round(x * 65536))); } }); return out; };
  expect(fromIcc(profile(0))).toBe('unread'); const c = fromIcc(profile(1)), px = Uint8Array.of(255, 255, 255, 255, 0, 0, 0, 255); if (c && c !== 'unread') c.toScreen(px); expect([...px]).toEqual([255, 255, 255, 255, 0, 0, 0, 255]);
  const whole = profile(1), third = (k: number) => whole.slice(k * 116, (k + 1) * 116), j = jpeg(), withParts = (...l: [number, number][]) => join(j.slice(0, 2), ...l.map(([k, of]) => join([0xff, 0xe2, 0, 132], chars('ICC_PROFILE\0'), [k, of], third(k - 1))), j.slice(2));
  const good = withParts([2, 3], [1, 3], [3, 3]); expect(iccProfile(good)?.data).toEqual(whole); expect(iccTorn(good)).toBe(false); expect(iccTorn(j)).toBe(false);
  for (const bad of [withParts([1, 3], [1, 3], [3, 3]), withParts([1, 3], [2, 3])]) { expect(iccProfile(bad)).toBeNull(); expect(iccTorn(bad)).toBe(true); }
});
it('H6-15: a damaged picture is put right for a page also when nobody asked to be told', async () => {
  const asked = vi.spyOn((await import('../src/core/kit')).kit, 'photoInfo').mockResolvedValue({ v: 1, ok: true, warnings: [] } as never), f = new Blob([jpeg() as BlobPart]);
  expect(await forPage(f)).toBe(f); expect(asked).toHaveBeenCalledTimes(1); asked.mockRestore();
});
it('H6-16: a small hole in a large picture is seen', () => {
  const canvas = (hole: number) => ({ width: 1000, height: 1000, getContext: () => ({ getImageData: (_x: number, y: number, w: number, h: number) => { const d = new Uint8ClampedArray(w * h * 4).fill(255), i = hole - y * w; if (i >= 0 && i < w * h) d[i * 4 + 3] = 0; return { data: d }; } }) }) as unknown as HTMLCanvasElement;
  expect(seenThrough(canvas(999_999))).toBe(true); expect(seenThrough(canvas(-1))).toBe(false);
});
it('H6-18: a PDF reader told to begin nowhere, or to stop at no time, says so', async () => {
  for (const o of [{ from: -5 }, { from: NaN }, { ms: NaN }]) await expect(kit.pdfReader().read(Uint8Array.of(1), o)).rejects.toMatchObject({ code: 'bad-input' });
});
it('T14-9: a word like @charset in a comment or in quotes stays in a saved sheet', () => {
  for (const s of ['.x::after{content:\'@charset "x";\'} /* café */', '/* @charset "x"; */ .y{content:"café"}']) expect(agrees(s, 'a.css')).toBe(`@charset "utf-8";\n${s}`);
  expect(agrees('/* a */ @charset "latin1";\n.y{content:"é"}', 'a.css')).toBe('@charset "utf-8";\n/* a */ .y{content:"é"}');
});
it('T14-10: an address that is none is said, not taken for no such packets', () => {
  for (const q of ['ip.addr == 999.1.1.1', 'ip.src != 10.0.0', 'ipv6.addr == 1:2:3', 'ipv6.addr == 1::2::3', 'eth.addr == zz:zz:zz:zz:zz:zz', 'ip.addr in {10.0.0.1 10.0.0.300}']) expect(compileFilter(q), q).toEqual({ error: expect.stringMatching(/ is not an? /) });
  for (const q of ['ip.addr == 10.0.0.1', 'ip.addr == 10.0.0.0/8', 'ipv6.addr == ::1', 'ipv6.addr == ::ffff:192.0.2.1', 'eth.src == AA:bb:cc:00:11:22', 'ip.addr contains 10.']) expect(typeof compileFilter(q), q).toBe('function');
});
it('T14-12: a line between a side and a top, both pinned, goes round a box in its way', () => {
  const box = (x: number, y: number, w = 40, h = 40) => ({ id: `${x}`, x, y, w, h, shape: 'box', label: '' }) as never, bb = (left: number, right: number, top: number, bottom: number) => ({ left, right, top, bottom }) as ReturnType<typeof bbOf>;
  const one = elbowRoute(box(80, 0), box(300, 120), { ja: { u: 1, v: 0 }, jb: { u: 0, v: -1 } }, [bb(150, 250, -20, 20)]); expect(one.pts).toEqual([{ x: 100, y: 0 }, { x: 124, y: 0 }, { x: 124, y: 44 }, { x: 300, y: 44 }, { x: 300, y: 100 }]);
  const two = elbowRoute(box(0, 80), box(220, 300), { ja: { u: 0, v: 1 }, jb: { u: -1, v: 0 } }, [bb(-20, 20, 180, 220)]); expect(two.pts).toEqual([{ x: 0, y: 100 }, { x: 0, y: 156 }, { x: 176, y: 156 }, { x: 176, y: 300 }, { x: 200, y: 300 }]);
  expect(elbowRoute(box(80, 0), box(300, 120), { ja: { u: 1, v: 0 }, jb: { u: 0, v: -1 } }, []).pts).toEqual([{ x: 100, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 100 }]);
});
it('T3-7: a capture of nothing but interfaces is not kept without end', () => {
  const head = [0x0a, 0x0d, 0x0d, 0x0a, ...l4(28), 0x4d, 0x3c, 0x2b, 0x1a, ...l2(1), ...l2(0), ...Array<number>(8).fill(255), ...l4(28)], one = [...l4(1), ...l4(20), ...l2(1), 0, 0, ...l4(0), ...l4(20)], b = new Uint8Array(head.length + 20 * 100_005); b.set(head); for (let i = 0; i < 100_005; i++) b.set(one, head.length + i * 20);
  const c = readCapture('a.pcapng', b); expect(c.ifaces).toHaveLength(100_000); expect(c.damaged).toMatch(/more than 100000 interfaces/);
});
it('T5-8: a DICOM picture in a list of colours or in YBR shows its own colours; one that cannot be read says so', () => {
  const el = (g: number, e: number, vr: string, body: number[]) => [...l2(g), ...l2(e), ...chars(vr), ...(vr === 'OW' || vr === 'OB' ? [0, 0, ...l4(body.length)] : l2(body.length)), ...body], pad = (s: string) => chars(s.length % 2 ? `${s} ` : s);
  const make = (kind: string, spp: number, px: number[], ...more: number[][]) => readDicom(Uint8Array.from([...Array<number>(128).fill(0), ...chars('DICM'), ...el(2, 0x10, 'UI', [...chars('1.2.840.10008.1.2.1'), 0]), ...el(0x28, 2, 'US', l2(spp)), ...el(0x28, 4, 'CS', pad(kind)), ...el(0x28, 0x10, 'US', l2(1)), ...el(0x28, 0x11, 'US', l2(2)), ...el(0x28, 0x100, 'US', l2(8)), ...more.flat(), ...el(0x7fe0, 0x10, 'OB', px)]));
  const list = [1, 2, 3].flatMap(c => el(0x28, 0x1100 + c, 'US', [...l2(2), ...l2(5), ...l2(16)])), of = (c: number, v: number[]) => el(0x28, 0x1200 + c, 'OW', v.flatMap(x => l2(x * 257)));
  expect([...dicomPixels(make('PALETTE COLOR', 1, [5, 6], list, of(1, [200, 10]), of(2, [100, 20]), of(3, [50, 30])).image!)]).toEqual([200, 100, 50, 255, 10, 20, 30, 255]);
  expect([...dicomPixels(make('YBR_FULL', 3, [76, 85, 255, 128, 128, 128]).image!)]).toEqual([254, 0, 0, 255, 128, 128, 128, 255]);
  expect([...dicomPixels(make('RGB', 3, [1, 2, 3, 4, 5, 6]).image!)]).toEqual([1, 2, 3, 255, 4, 5, 6, 255]);
  for (const d of [make('PALETTE COLOR', 1, [5, 6]), make('MONOCHROME2', 2, [1, 2, 3, 4]), make('MONOCHROME2', 0, [1, 2]), make('YBR_FULL_422', 3, [1, 2, 3, 4, 5, 6])]) { expect(d.image).toBeNull(); expect(d.why).toMatch(/form this does not read/); }
  expect(make('MONOCHROME2', 1, [1, 2]).image).toMatchObject({ w: 2, h: 1 });
});
it('T5-9: a comic with two pages of one name says that one is not shown', () => {
  const z = zipSync({ '1.jpg': Uint8Array.of(1), '2.jpg': Uint8Array.of(2), 'x.txt': Uint8Array.of(3) }), twice = z.slice(); for (let i = 0; i + 5 < twice.length; i++) if (twice[i] === 0x32 && String.fromCharCode(...twice.slice(i + 1, i + 5)) === '.jpg') twice[i] = 0x31;
  expect(readCbz(z).skipped).toEqual(['x.txt']); const c = readCbz(twice); expect(c.pages.map(p => [p.name, ...p.bytes])).toEqual([['1.jpg', 2]]); expect(c.skipped.sort()).toEqual(['1.jpg', 'x.txt']);
});
it('T5-10: a GIF with colours its list does not have is told, and they are see-through', () => {
  const rows: number[] = [], odd = join(GIF.slice(0, 10), [(GIF[10] & 0xf8) | 0], GIF.slice(11, 19), GIF.slice(25)), read = (b: Uint8Array) => { rows.length = 0; const p = readGif(b); void p.rows((_y, r) => { rows.push(...r); }); return [p.hurt, p.alpha]; };
  expect(read(GIF)).toEqual([false, true]); expect(rows.slice(28)).toEqual([0, 255, 0, 255]);
  /* (index 2 is the see-through one; without that said, it is past a list of two) */
  expect(read(join(odd.slice(0, 19), odd.slice(27)))).toEqual([true, true]); expect(rows.slice(8, 12)).toEqual([0, 0, 0, 0]);
});
it('T5-11: a notebook that writes of picture marks keeps its words', async () => {
  const pic = 'data:image/png;base64,iVBORw0KGgo=', nb = (source: string) => notebookToHtml(JSON.stringify({ cells: [{ cell_type: 'markdown', source }] }), 'a');
  const bare = await nb('The word PDFBRICKIMG0 here'); expect(bare.html).toContain('PDFBRICKIMG0'); expect(bare.pictures).toBe(0);
  const both = await nb(`![x](${pic})\n\nThe word PDFBRICKIMG0 here`); expect(both.pictures).toBe(1); expect(both.html.split(pic)).toHaveLength(2); expect(both.html).toContain('PDFBRICKIMG0 here');
});
it('T6-3: an event that lasts across a clock change ends at that zone\'s own time', () => {
  const end = (start: string, d: string, zone = 'America/Toronto') => icsRows(`BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART;TZID=${zone}:${start}\nDURATION:${d}\nEND:VEVENT\nEND:VCALENDAR`)[1][1];
  expect(end('20260308T003000', 'PT2H')).toBe('2026-03-08 03:30 America/Toronto'); expect(end('20261101T003000', 'PT2H')).toBe('2026-11-01 01:30 America/Toronto');
  expect(end('20260307T120000', 'P1D')).toBe('2026-03-08 12:00 America/Toronto'); expect(end('20260601T100000', 'PT90M')).toBe('2026-06-01 11:30 America/Toronto'); expect(end('20260308T003000', 'PT2H', 'Office time')).toBe('2026-03-08 02:30 Office time');
});
it('T6-6: a GPS time that cannot be is not given', () => {
  const gps = (day: string, hms: number[]) => { const tag = (t: number, type: number, n: number, v: number[]) => [...n2(t), ...n2(type), ...n4(n), ...v];
    return readPhotoExif(Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, ...n2(8 + 91), ...chars('Exif\0\0'), 0x4d, 0x4d, 0, 42, ...n4(8), ...n2(1), ...tag(0x8825, 4, 1, n4(26)), ...n4(0), ...n2(2), ...tag(7, 5, 3, n4(56)), ...tag(29, 2, 11, n4(80)), ...n4(0), ...hms.flatMap(x => [...n4(x), ...n4(1)]), ...chars(`${day}\0`)]))['GPS time']; };
  expect(gps('2026:02:28', [23, 1, 2])).toBe('2026-02-28 23:01:02 UTC'); expect(gps('2026:02:30', [23, 1, 2])).toBeUndefined(); expect(gps('2026:02:28', [25, 61, 61])).toBeUndefined();
});
it('T8-6: a TIFF of one point that says it has billions of values is refused at once', () => {
  const make = (spp: number) => { const tags = [[256, 1], [257, 1], [258, 8], [259, 1], [262, 2], [273, 8], [277, spp], [279, 3]]; return Uint8Array.from([0x49, 0x49, 42, 0, ...l4(12), 7, 8, 9, 0, ...l2(tags.length), ...tags.flatMap(([t, v]) => [...l2(t), ...l2(4), ...l4(1), ...l4(v)]), ...l4(0)]); };
  expect(readTiff(make(3), async () => new Uint8Array())).toMatchObject({ w: 1, h: 1 }); for (const n of [200_000_000, 2 ** 31 - 1]) expect(() => readTiff(make(n), async () => new Uint8Array())).toThrow(/damaged/);
});
