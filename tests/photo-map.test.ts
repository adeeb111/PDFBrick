import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { readPhotoExif } from '../src/formats/exif';
import { photoMapClip, placeOf } from '../src/formats/photo-map';

const jpeg = new Uint8Array(readFileSync('tests/fixtures/photos/sydney.jpg'));
const tiffOf = (b: Uint8Array) => { for (let i = 0; i < b.length - 6; i++) if (String.fromCharCode(...b.subarray(i, i + 6)) === 'Exif\0\0') return b.subarray(i + 6); throw new Error('no exif'); };
const cat = (...parts: (Uint8Array | string)[]) => { const bs = parts.map(p => (typeof p === 'string' ? new TextEncoder().encode(p) : p)); const o = new Uint8Array(bs.reduce((n, b) => n + b.length, 0)); let k = 0; for (const b of bs) { o.set(b, k); k += b.length; } return o; };

/** A little-endian TIFF whose first IFD is a GPS IFD (as in a Canon CR3 CMT4 box). */
function gpsTiff(lat: number, lon: number): Uint8Array {
  const rats = (x: number) => [Math.floor(x), 1, Math.floor((x % 1) * 60), 1, Math.round((((x % 1) * 60) % 1) * 60 * 100), 100];
  const b = new ArrayBuffer(200), v = new DataView(b);
  v.setUint16(0, 0x4949, true); v.setUint16(2, 42, true); v.setUint32(4, 8, true);
  v.setUint16(8, 4, true);
  const ent = (i: number, tag: number, type: number, count: number, val: number) => { const o = 10 + i * 12; v.setUint16(o, tag, true); v.setUint16(o + 2, type, true); v.setUint32(o + 4, count, true); v.setUint32(o + 8, val, true); };
  ent(0, 1, 2, 2, 0x4e); ent(1, 2, 5, 3, 100); ent(2, 3, 2, 2, 0x57); ent(3, 4, 5, 3, 124);
  rats(lat).forEach((n, i) => v.setUint32(100 + i * 4, n, true)); rats(lon).forEach((n, i) => v.setUint32(124 + i * 4, n, true));
  return new Uint8Array(b);
}

describe('photos on a map', () => {
  it('reads the place and time from a JPEG', () => {
    const e = readPhotoExif(jpeg);
    expect(placeOf(e.Place)).toEqual([expect.closeTo(-33.8568, 3), expect.closeTo(151.2153, 3)]);
    expect(e.Taken).toBe('2026-07-01 09:12:05');
  });
  it('finds the EXIF inside HEIC-style and CR3-style files', () => {
    const heic = cat('\0\0\0\x18ftypheic', new Uint8Array(300), '\0\0\0\x06Exif\0\0', tiffOf(jpeg));
    expect(placeOf(readPhotoExif(heic).Place)?.[0]).toBeCloseTo(-33.8568, 3);
    const cr3 = cat('\0\0\0\x18ftypcrx ', new Uint8Array(40), '\0\0\0\0CMT1', tiffOf(jpeg), '\0\0\0\0CMT4', gpsTiff(45.4236, 75.7009));
    const e = readPhotoExif(cr3), at = placeOf(e.Place)!;
    expect(at[0]).toBeCloseTo(45.4236, 3); expect(at[1]).toBeCloseTo(-75.7009, 3);
  });
  it('treats 0, 0 and nonsense as no place', () => {
    expect(placeOf('0.000000, 0.000000')).toBeNull();
    expect(placeOf('95, 10')).toBeNull();
    expect(placeOf(undefined)).toBeNull();
  });
  it('draws the photos in the order taken, apart from each other', () => {
    const spots = [
      { name: 'b.jpg', lat: 45.425, lon: -75.699, taken: '2026-07-01 09:40:30', thumb: 'data:image/jpeg;base64,AA', tw: 192, th: 144 },
      { name: 'a.jpg', lat: 45.4236, lon: -75.7009, taken: '2026-07-01 09:12:05', thumb: 'data:image/jpeg;base64,AA', tw: 192, th: 144 },
      { name: 'c.jpg', lat: 45.42501, lon: -75.69901, taken: '2026-07-01 09:41:00' },
    ];
    const { clip, note } = photoMapClip('Walk', spots, ['x.jpg']);
    const p = (clip as { page: { pics: { x: number; y: number; w: number; h: number }[]; texts: { text: string }[]; boxes: { icon?: string }[] } }).page;
    expect(p.pics).toHaveLength(2);
    expect(p.boxes.some(b => b.icon === 'camera')).toBe(true);           /* no picture: a camera mark */
    expect(p.texts.map(t => t.text)).toContain('1 · 09:12');
    expect(note).toMatch(/3 photos placed; 1 had no place/);
    const [a, b] = p.pics;
    expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
  });

  it('keeps the timed photos in time order when one has no time', () => {
    const spots = [
      { name: 'late.jpg', lat: 45.43, lon: -75.69, taken: '2026-07-01 14:00:00' },
      { name: 'none.jpg', lat: 45.42, lon: -75.70 },
      { name: 'early.jpg', lat: 45.41, lon: -75.71, taken: '2026-07-01 09:00:00' },
    ];
    const p = (photoMapClip('Day', spots, []).clip as { page: { texts: { text: string }[]; ink: { pts: number[][] }[]; boxes: { x: number; y: number; w: number }[] } }).page;
    const labels = p.texts.map(t => t.text);
    expect(labels).toContain('1 · 09:00');
    expect(labels).toContain('2 · 14:00');
    expect(labels).toContain('none.jpg');                        /* placed, not numbered */
    const route = p.ink[0].pts, dots = p.boxes.filter(b => b.w === 6);
    expect(route).toHaveLength(2);                               /* the line joins the timed photos only */
    expect(route[0][1]).toBeGreaterThan(route[1][1]);            /* 09:00 (further south) first */
    expect(dots).toHaveLength(3);
  });
  it('keeps photos either side of the date line together', () => {
    const spots = [
      { name: 'e.jpg', lat: -17.8, lon: 179.9, taken: '2026-07-01 09:00:00' },
      { name: 'w.jpg', lat: -17.8, lon: -179.9, taken: '2026-07-01 10:00:00' },
    ];
    const { clip } = photoMapClip('Fiji', spots, []);
    const p = (clip as { page: { texts: { text: string }[] } }).page;
    const sub = p.texts[p.texts.length - 1].text;
    expect(sub).toMatch(/2\d\.\d+ km from first to last|21\.\d km/);   /* about 21 km, not 38,000 */
    expect(sub).not.toMatch(/\d{4,} km/);
  });

  it('reads a PNG chunk by chunk', () => {
    const tiff = tiffOf(jpeg);
    const chunk = (type: string, data: Uint8Array) => { const o = new Uint8Array(12 + data.length), v = new DataView(o.buffer); v.setUint32(0, data.length); o.set(new TextEncoder().encode(type), 4); o.set(data, 8); return o; };
    const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ihdr = chunk('IHDR', new Uint8Array(13)), end = chunk('IEND', new Uint8Array(0));
    const lat = (b: Uint8Array) => placeOf(readPhotoExif(b).Place)?.[0];
    expect(lat(cat(sig, ihdr, chunk('eXIf', tiff), end))).toBeCloseTo(-33.8568, 3);
    // a comment that says eXIf before the real chunk
    expect(lat(cat(sig, ihdr, chunk('tEXt', new TextEncoder().encode('Comment\0see the eXIf chunk')), chunk('eXIf', tiff), end))).toBeCloseTo(-33.8568, 3);
    // the chunk after more than a megabyte of picture data
    expect(lat(cat(sig, ihdr, chunk('IDAT', new Uint8Array(1_200_000)), chunk('eXIf', tiff), end))).toBeCloseTo(-33.8568, 3);
    // cut short: no place, no error
    expect(readPhotoExif(cat(sig, ihdr, chunk('IDAT', new Uint8Array(100))).subarray(0, 40))).toEqual({});
  });
});
