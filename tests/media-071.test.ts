// @vitest-environment happy-dom
// Fixes from the 0.7.1 media test: Scan Studio (page corners, pages scanned twice, QR separator sheets, the Document
// look), and the photo, map and QR tools.
import { describe, it, expect } from 'vitest';
import qrcode from 'qrcode-generator';
import { pageCorners, fingerprint, same } from '../src/scan/detect';
import { qrModules } from '../src/print/doctor';
import { applyLook } from '../src/phone/scan';
import { paperLevel, stretch } from '../src/tools/optimize/clean-scans';
import fs from 'node:fs';
import { PDFDocument, PDFName, PDFRawStream, PDFArray } from 'pdf-lib';
import { stripJpegMeta, jpegOrientation, orientMatrix, iccProfile } from '../src/formats/photo-meta';
import { readExif, takenUtc } from '../src/formats/exif';
import { photoMapClip } from '../src/formats/photo-map';
import * as P from '../src/formats/parse';
import { embedPicture, addPicturePage, animatedPng } from '../src/tools/convert/images-to-pdf';
import { secureClean, CLEAN_DEFAULTS } from '../src/secure/clean';
import { jsonSheet } from '../src/office/json-table';
import { qrFor, drawQrModules } from '../src/tools/edit/qr-code';
import { within } from '../src/capture/studio';

/** A white RGBA picture with helpers to paint on it. */
function canvas(w: number, h: number, bg = 255) {
  const data = new Uint8ClampedArray(w * h * 4).fill(bg);
  const set = (x: number, y: number, v: number) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const i = (y * w + x) * 4; data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255; };
  const rect = (x: number, y: number, rw: number, rh: number, v = 0) => { for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) set(i, j, v); };
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { data, width: w, height: h, set, rect };
}

describe('Scan Studio: page corners', () => {
  it('finds the four corners of a page turned anywhere from 0 to 45 degrees', () => {
    for (let deg = 0; deg <= 45; deg += 3) {
      const W = 360, c = canvas(W, W, 60), a = (deg * Math.PI) / 180, pw = 150, ph = 200, cx = 180, cy = 180;
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = dx * Math.cos(a) + dy * Math.sin(a), v = -dx * Math.sin(a) + dy * Math.cos(a);
        if (Math.abs(u) <= pw / 2 && Math.abs(v) <= ph / 2) c.set(x, y, 245);
      }
      const truth = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => { const u = (sx * pw) / 2, v = (sy * ph) / 2; return { x: cx + u * Math.cos(a) - v * Math.sin(a), y: cy + u * Math.sin(a) + v * Math.cos(a) }; });
      const q = pageCorners(c.data, W, W)!;
      expect(q, `${deg} degrees`).not.toBeNull();
      // every true corner has a found corner close to it, and the found corners are four different points
      for (const t of truth) expect(Math.min(...q.map(p => Math.hypot(p.x - t.x, p.y - t.y))), `${deg} degrees`).toBeLessThan(4);
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(Math.hypot(q[i].x - q[j].x, q[i].y - q[j].y)).toBeGreaterThan(100);
    }
  });
});

describe('Scan Studio: pages scanned twice', () => {
  const page = (lineY: number, shift = 0, paper = 250) => { const c = canvas(600, 800, paper); for (let k = 0; k < 12; k++) c.rect(60 + shift + k * 40, lineY + shift, 30, 14, 20); return c; };
  it('two mostly white pages with their one line in different places are different pages', () => {
    expect(same(fingerprint(page(60)), fingerprint(page(400)))).toBe(false);
  });
  it('the same page scanned twice, a little shifted and lit differently, is still the same page', () => {
    expect(same(fingerprint(page(60)), fingerprint(page(60, 4, 235)))).toBe(true);
  });
});

/** A QR code drawn at m pixels a module with its four-module quiet zone, at x, y. */
function drawQr(c: ReturnType<typeof canvas>, text: string, x: number, y: number, m: number) {
  const qr = qrcode(0, 'M'); qr.addData(text, 'Byte'); qr.make();
  const n = qr.getModuleCount();
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) c.rect(x + (k + 4) * m, y + (r + 4) * m, m, m);
  return n;
}
/** A ticked box: a square outline with a filled square inside (the same 1:1:3:1:1 look as a QR finder mark). */
const tick = (c: ReturnType<typeof canvas>, x: number, y: number, m: number) => { c.rect(x, y, 7 * m, 7 * m); c.rect(x + m, y + m, 5 * m, 5 * m, 255); c.rect(x + 2 * m, y + 2 * m, 3 * m, 3 * m); };

describe('Scan Studio: QR separator sheets', () => {
  it('finds a real QR code, upright and turned a quarter', () => {
    for (const m of [4, 7]) {
      const c = canvas(900, 1000); drawQr(c, 'Separator sheet 12', 100, 100, m);
      expect(qrModules(c.data, c.width, c.height).length).toBe(1);
    }
    const c = canvas(600, 600); const n = drawQr(c, 'x', 50, 50, 6), t = canvas(600, 600);
    for (let y = 0; y < 600; y++) for (let x = 0; x < 600; x++) { const i = (y * 600 + x) * 4; t.set(599 - y, x, c.data[i]); }
    expect(n).toBeGreaterThan(0);
    expect(qrModules(t.data, 600, 600).length).toBe(1);
  });
  it('three ticked boxes on a form are not a QR code, in a column or set out like one', () => {
    const col = canvas(1000, 1300); for (let k = 0; k < 3; k++) tick(col, 100, 200 + k * 150, 6);
    expect(qrModules(col.data, col.width, col.height)).toEqual([]);
    // the worst case: three boxes exactly where a version 2 code's marks would be (22 modules apart, at a right angle)
    const l = canvas(800, 800), m = 6, d = 22 * m;
    tick(l, 100, 100, m); tick(l, 100 + d, 100, m); tick(l, 100, 100 + d, m);
    expect(qrModules(l.data, l.width, l.height)).toEqual([]);
  });
});

describe('Clean up scans: whitening', () => {
  it('keeps a red stamp and a blue band red and blue, and whitens the shaded paper', () => {
    // 200 dpi page, paper 230 darkening to 200 at the right (a shadow), a 250 x 200 red stamp, a 500 x 30 blue band
    const W = 1200, H = 1600, rgb = new Uint8ClampedArray(W * H * 4), gr = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = 230 - (30 * x) / W, i = (y * W + x) * 4;
      let c = [p, p, p];
      if (x >= 300 && x < 550 && y >= 300 && y < 500) c = [200, 30, 30];
      if (x >= 300 && x < 800 && y >= 800 && y < 830) c = [40, 60, 200];
      rgb.set([c[0], c[1], c[2], 255], i);
      gr[y * W + x] = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    }
    const paper = paperLevel(gr, W, H, 200), at = (x: number, y: number) => { const k = y * W + x, p = paper(k); return [0, 1, 2].map(c => stretch(rgb[k * 4 + c] / p)); };
    const stamp = at(420, 400), band = at(550, 815);
    expect(stamp[0] - stamp[1]).toBeGreaterThan(120);
    expect(band[2] - band[0]).toBeGreaterThan(100);
    expect(at(1100, 1200).every(v => v > 245)).toBe(true);
    expect(at(50, 50).every(v => v > 245)).toBe(true);
  });
});

/** A little TIFF block: IFD0 with Orientation and a Camera model text (little endian). */
function exifBlock(orient: number, model: string) {
  const s = new TextEncoder().encode(`${model}\0`), t = new Uint8Array(64 + s.length), v = new DataView(t.buffer);
  t.set([0x49, 0x49]); v.setUint16(2, 42, true); v.setUint32(4, 8, true);
  v.setUint16(8, 2, true);
  v.setUint16(10, 0x0110, true); v.setUint16(12, 2, true); v.setUint32(14, s.length, true); v.setUint32(18, 64, true);
  v.setUint16(22, 0x0112, true); v.setUint16(24, 3, true); v.setUint32(26, 1, true); v.setUint16(30, orient, true);
  t.set(s, 64);
  return t;
}
/** photo.jpg (64 x 48) with segments put in after its first one. */
function jpegWith(...segs: [number, Uint8Array][]) {
  const base = new Uint8Array(fs.readFileSync('tests/fixtures/photo.jpg')), len = 2 + 2 + ((base[4] << 8) | base[5]);
  const parts: Uint8Array[] = [base.subarray(0, len)];
  for (const [m, d] of segs) { const h = new Uint8Array(4); h.set([0xff, m, (d.length + 2) >> 8, (d.length + 2) & 255]); parts.push(h, d); }
  parts.push(base.subarray(len));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const withHeader = (head: string, d: Uint8Array) => { const h = new TextEncoder().encode(head), o = new Uint8Array(h.length + d.length); o.set(h); o.set(d, h.length); return o; };
const has = (b: Uint8Array, word: string) => Buffer.from(b).includes(word);

describe('Photos in PDFs: camera details, orientation, colour profile', () => {
  const photo = (o: number) => jpegWith([0xe1, withHeader('Exif\0\0', exifBlock(o, 'SERIAL-0042'))]);
  it('a JPEG loses its camera details but not its picture', () => {
    const b = photo(6), s = stripJpegMeta(b);
    expect(readExif(b)['Camera model']).toBe('SERIAL-0042');
    expect(has(s, 'SERIAL-0042')).toBe(false);
    expect(readExif(s)).toEqual({});
    const sos = (x: Uint8Array) => Buffer.from(x).indexOf(Buffer.from([0xff, 0xda]));
    expect(Buffer.from(s.subarray(sos(s))).equals(Buffer.from(b.subarray(sos(b))))).toBe(true);
    expect(stripJpegMeta(s)).toBe(s);
  });
  it('a photo held upright (orientation 6) makes an upright page, its picture turned', async () => {
    expect(jpegOrientation(photo(6))).toBe(6);
    const doc = await PDFDocument.create(), pic = await embedPicture(doc, 'p.jpg', photo(6));
    expect([pic.w, pic.h]).toEqual([48, 64]);
    addPicturePage(doc, pic, 0);
    const page = doc.getPage(0), { width, height } = page.getSize();
    expect(width).toBeLessThan(height);
    const ops = (doc.context.lookup((page.node.Contents() as PDFArray).get(0)) as unknown as { getContentsString(): string }).getContentsString();
    expect(ops).toMatch(/0 -48 36 0 0 48 cm/);
    // and A4 with "Turn to fit each picture" stays portrait for it
    addPicturePage(doc, pic, 0, 'a4', 'auto');
    expect(doc.getPage(1).getSize().width).toBeCloseTo(595.28);
  });
  it('the orientation matrices put every corner of the picture where it is shown', () => {
    // stored corner (u, v) -> where it should land, for a 2 x 1 box at 0, 0; stored top-left is u 0, v 1
    const at = (o: number, u: number, v: number) => { const m = orientMatrix(o, 0, 0, 2, 1); return [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]]; };
    expect(at(1, 0, 1)).toEqual([0, 1]);
    expect(at(3, 0, 1)).toEqual([2, 0]);
    expect(at(6, 0, 1)).toEqual([2, 1]);
    expect(at(8, 0, 1)).toEqual([0, 0]);
    expect(at(2, 0, 1)).toEqual([2, 1]);
  });
  it('Secure Export takes the camera details out of photos in the PDF', async () => {
    const doc = await PDFDocument.create(), img = await doc.embedJpg(photo(1));
    doc.addPage([64, 48]).drawImage(img, { x: 0, y: 0, width: 64, height: 48 });
    const before = await doc.save({ useObjectStreams: false });
    expect(has(before, 'SERIAL-0042')).toBe(true);
    const { out, removed } = await secureClean(before, CLEAN_DEFAULTS);
    expect(has(out, 'SERIAL-0042')).toBe(false);
    expect(removed.join(' ')).toMatch(/Camera details in 1 photo/);
    expect((await PDFDocument.load(out)).getPageCount()).toBe(1);
  });
  it('a JPEG colour profile goes into the PDF as an ICCBased colour space', async () => {
    const icc = new Uint8Array(200); icc.set(new TextEncoder().encode('RGB '), 16);
    const doc = await PDFDocument.create(), pic = await embedPicture(doc, 'p.jpg', jpegWith([0xe2, withHeader('ICC_PROFILE\0', new Uint8Array([1, 1, ...icc]))]));
    const x = doc.context.lookup(pic.img.ref) as PDFRawStream, cs = x.dict.get(PDFName.of('ColorSpace'));
    expect(cs?.toString()).toMatch(/^\[ \/ICCBased \d+ 0 R \]$/);
    expect(iccProfile(jpegWith([0xe2, withHeader('ICC_PROFILE\0', new Uint8Array([1, 1, ...icc]))]))?.n).toBe(3);
  });
  it('an animated PNG is told apart (it goes through the browser, as its first frame)', () => {
    const sig = [137, 80, 78, 71, 13, 10, 26, 10], chunk = (t: string, n: number) => [0, 0, 0, n, ...[...t].map(c => c.charCodeAt(0)), ...new Array(n + 4).fill(0)];
    expect(animatedPng(Uint8Array.from([...sig, ...chunk('IHDR', 13), ...chunk('acTL', 8), ...chunk('IDAT', 2)]))).toBe(true);
    expect(animatedPng(Uint8Array.from([...sig, ...chunk('IHDR', 13), ...chunk('IDAT', 2)]))).toBe(false);
  });
});

describe('Add QR code', () => {
  const grid = (q: ReturnType<typeof qrFor>) => { const n = q.getModuleCount(); let s = ''; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) s += q.isDark(r, c) ? 1 : 0; return s; };
  it('non-Latin text goes in as UTF-8, not one byte a character', () => {
    expect(grid(qrFor('日本'))).not.toBe(grid(qrFor('å,')));
    expect(qrcode.stringToBytes('café')).toEqual([0x63, 0x61, 0x66, 0xc3, 0xa9]);
  });
  it('a long text is one path of a few kilobytes, not megabytes', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage(), qr = qrFor('x'.repeat(2273));
    drawQrModules(page, qr, 10, 10, 0.9);
    const ops = (doc.context.lookup((page.node.Contents() as PDFArray).get(0)) as unknown as { getContentsString(): string }).getContentsString();
    expect(ops.length).toBeLessThan(400_000);
    expect(ops.match(/\bf\b/g)?.length).toBe(1);
  });
});

describe('Screenshot Studio: the part to keep', () => {
  it('a drag that starts in the band beside the picture keeps only what is inside the drag', () => {
    expect(within(-100, 50, 500, 500, 1600, 1200)).toEqual({ x: 0, y: 50, w: 400, h: 500 });
    expect(within(1400, 1000, 500, 500, 1600, 1200)).toEqual({ x: 1400, y: 1000, w: 200, h: 200 });
    expect(within(-600, 0, 500, 500, 1600, 1200)).toBeNull();
  });
});

/** A TIFF block (little endian) from IFD0 entries and, when given, GPS entries: [tag, type, values or text]. Types:
 *  2 text, 3 short, 5 rational ([numerator, denominator] pairs). */
type Ent = [number, number, string | number[] | [number, number][]];
function tiffOf(ifd0: Ent[], gps: Ent[] = []) {
  const t = new Uint8Array(2048), v = new DataView(t.buffer); let heap = 1024;
  t.set([0x49, 0x49]); v.setUint16(2, 42, true); v.setUint32(4, 8, true);
  const write = (at: number, ents: Ent[]) => {
    v.setUint16(at, ents.length, true);
    ents.sort((a, b) => a[0] - b[0]).forEach(([tag, type, val], k) => {
      const e = at + 2 + 12 * k; v.setUint16(e, tag, true); v.setUint16(e + 2, type, true);
      if (type === 2) { const s = new TextEncoder().encode(`${val}\0`); v.setUint32(e + 4, s.length, true); if (s.length <= 4) t.set(s, e + 8); else { v.setUint32(e + 8, heap, true); t.set(s, heap); heap += s.length + 1; } }
      else if (type === 3 || type === 4) { const a = val as number[]; v.setUint32(e + 4, a.length, true); if (type === 3) v.setUint16(e + 8, a[0], true); else v.setUint32(e + 8, a[0], true); }
      else { const a = val as [number, number][]; v.setUint32(e + 4, a.length, true); v.setUint32(e + 8, heap, true); for (const [n, d] of a) { v.setUint32(heap, n, true); v.setUint32(heap + 4, d, true); heap += 8; } }
    });
  };
  write(8, gps.length ? [...ifd0, [0x8825, 4, [600]]] : ifd0);
  if (gps.length) write(600, gps);
  return t.subarray(0, heap);
}
const exifJpeg = (ifd0: Ent[], gps: Ent[] = []) => jpegWith([0xe1, withHeader('Exif\0\0', tiffOf(ifd0, gps))]);

describe('Photo details and Photos on a map: what a photo says', () => {
  it('exposure times: fractions where cameras show them, decimals otherwise', () => {
    const exp = (n: number, d: number) => readExif(exifJpeg([[0x829a, 5, [[n, d]]]])).Exposure;
    expect(exp(8, 10)).toBe('0.8 s');
    expect(exp(6, 10)).toBe('0.6 s');
    expect(exp(1, 2)).toBe('1/2 s');
    expect(exp(1, 3)).toBe('1/3 s');
    expect(exp(1, 250)).toBe('1/250 s');
    expect(exp(13, 10)).toBe('1.3 s');
  });
  it('a date of zeros or spaces is no date, so the GPS time is used', () => {
    const gps: Ent[] = [[7, 5, [[14, 1], [5, 1], [9, 1]]], [29, 2, '2026:06:01']];
    for (const d of ['0000:00:00 00:00:00', '    :  :     :  :  ']) {
      const e = readExif(exifJpeg([[0x9003, 2, d]], gps));
      expect(e.Taken).toBeUndefined();
      expect(takenUtc(e)).toBe(Date.UTC(2026, 5, 1, 14, 5, 9));
    }
  });
  it('photos from two time zones are put in the order they were taken', () => {
    const a = readExif(exifJpeg([[0x9003, 2, '2026:06:01 10:00:00'], [0x9011, 2, '+09:00']]));
    const b = readExif(exifJpeg([[0x9003, 2, '2026:06:01 03:00:00'], [0x9011, 2, '-04:00']]));
    expect(a['Time offset']).toBe('+09:00');
    expect(takenUtc(a)).toBe(Date.UTC(2026, 5, 1, 1));
    expect(takenUtc(b)).toBe(Date.UTC(2026, 5, 1, 7));
    const { clip } = photoMapClip('t', [{ name: 'b', lat: 45, lon: -75, taken: b.Taken, utc: takenUtc(b) }, { name: 'a', lat: 45.1, lon: -75.1, taken: a.Taken, utc: takenUtc(a) }], []);
    const labels = (clip as unknown as { page: { texts: { text: string }[] } }).page.texts.map(t => t.text);
    expect(labels).toContain('1 · 10:00');
    expect(labels).toContain('2 · 03:00');
  });
  it('a fill byte before a marker does not hide the details', () => {
    const b = exifJpeg([[0x010f, 2, 'Example Company']]), at = 2, f = new Uint8Array(b.length + 1);
    f.set(b.subarray(0, at)); f[at] = 0xff; f.set(b.subarray(at), at + 1);
    expect(readExif(f)['Camera make']).toBe('Example Company');
  });
});

describe('Maps: GPX, KML and GeoJSON', () => {
  it('a GPX point without lat is not a place, and an empty height is no height', () => {
    const s = P.gpx('<gpx><trk><trkseg><trkpt lat="45.4" lon="-75.7"><ele>500</ele></trkpt><trkpt lon="-75.71"/><trkpt lat="45.41" lon="-75.72"><ele></ele></trkpt><trkpt lat="45.42" lon="-75.73"><ele>510</ele></trkpt></trkseg></trk></gpx>');
    expect(s[0].pts.length).toBe(3);
    expect(s[0].pts.every(p => p[1] > 45)).toBe(true);
    expect(P.badPoints).toBe(1);
    expect(s[0].pts[1][2]).toBeUndefined();
    expect(P.measure(s[0].pts).up).toBe(10);
  });
  it('KML "lon, lat" with a space after the comma is one place', () => {
    const s = P.kml('<kml><Placemark><LineString><coordinates>-75.70, 45.40 -75.71, 45.41</coordinates></LineString></Placemark></kml>');
    expect(s[0].pts).toEqual([[-75.7, 45.4, undefined], [-75.71, 45.41, undefined]]);
    expect(P.badPoints).toBe(0);
  });
  it('KML gx:Track is read as a route', () => {
    const s = P.kml('<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><Document><Placemark><name>Walk</name><gx:Track><when>2026-06-01T10:00:00Z</when><gx:coord>-75.70 45.40 70</gx:coord><gx:coord>-75.71 45.41 72</gx:coord><gx:coord>-75.72 45.42 75</gx:coord></gx:Track></Placemark></Document></kml>');
    expect(s).toHaveLength(1);
    expect(s[0].kind).toBe('line');
    expect(s[0].pts).toEqual([[-75.7, 45.4, 70], [-75.71, 45.41, 72], [-75.72, 45.42, 75]]);
  });
  it('a GeoJSON feature that cannot be read is skipped and counted; the rest is drawn', () => {
    const good = { type: 'Feature', properties: { name: 'Good' }, geometry: { type: 'Point', coordinates: [-75.7, 45.4] } };
    for (const bad of [{ type: 'Point', coordinates: null }, { type: 'LineString', coordinates: null }, { type: 'GeometryCollection' }]) {
      const s = P.geojson(JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: bad }, good] }));
      expect(s.map(x => x.name)).toEqual(['Good']);
      expect(P.badShapes, JSON.stringify(bad)).toBe(1);
    }
    expect(P.geojson('{"type":"FeatureCollection"}')).toEqual([]);
  });
  it('the size line measures the span as drawn, and says the longer side', () => {
    expect(P.extentNote(-170, 170, 0, 0)).toBe(`about ${Math.round(340 * 111.32)} km across`);
    expect(P.extentNote(-75.7, -75.7, 45, 45.45)).toBe('about 50 km tall');
    expect(P.extentNote(0, 0, 0, 0)).toBe('');
  });
});

describe('Photo details', () => {
  it('text from a photo that starts with = stays text, never a formula or link', () => {
    const s = jsonSheet([['File', 'Camera model', 'Software'], ['a.jpg', '=2+3', '=HYPERLINK("https://example.com/x","Click")']], 'Photo details');
    expect(s.styles.get('1,1')?.fmt).toBe('text');
    expect(s.styles.get('1,2')?.fmt).toBe('text');
  });
});

describe('Scan Studio: Document look', () => {
  it('keeps a large black area black, not just its rim', () => {
    const c = canvas(1200, 1700); c.rect(200, 300, 800, 160); c.rect(400, 800, 300, 300);
    applyLook(c as unknown as ImageData, 'bw');
    const at = (x: number, y: number) => c.data[(y * 1200 + x) * 4];
    expect(at(600, 380)).toBe(0);
    expect(at(550, 950)).toBe(0);
    expect(at(100, 100)).toBe(255);
  });
});
