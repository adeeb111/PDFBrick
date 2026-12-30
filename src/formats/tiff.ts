// TIFF without a browser: what its directories say (camera RAW files are built the same way), and its first page as
// pixels: grey, colour, palette, ink (CMYK) and black and white, 1 to 16 bits, in strips or tiles, plain or packed
// (LZW, Deflate, PackBits). Fax and JPEG parts are given to `part`, the PDF reader's own decoders (kit/src/photo.ts).
import { unzlibUpTo } from './unzlib';
import type { Pixels } from './pixels';

/** One directory: its tags' numbers. */
export type Dir = Map<number, number[]>;
export const isTiff = (b: Uint8Array) => (b[0] === 0x49 && b[1] === 0x49 && b[3] === 0) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0);
/** Its directories: the pages, and with `deep` also those inside them (RAW files keep the sensor's picture there). */
export function dirs(b: Uint8Array, deep = false): Dir[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), le = b[0] === 0x49, out: Dir[] = [], seen = new Set<number>(), size = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8, 4];
  /* (many tags may point at one long list: this many values are read in all) */
  let left = 4_000_000;
  const read = (at: number, chain: boolean) => {
    while (at > 0 && at + 2 <= b.length && !seen.has(at) && out.length < 500) {
      seen.add(at); const n = v.getUint16(at, le), d: Dir = new Map(); if (at + 2 + n * 12 > b.length) return;
      out.push(d);
      for (let k = 0; k < n; k++) {
        const e = at + 2 + 12 * k, type = v.getUint16(e + 2, le), count = v.getUint32(e + 4, le), s = size[type]; if (!s) continue;
        const from = s * count > 4 ? v.getUint32(e + 8, le) : e + 8; if (from + s * count > b.length) continue;
        /* (long lists only for what the pixels need: where the parts are, the palette, the shared JPEG tables) */
        const tag = v.getUint16(e, le), vals: number[] = []; const most = Math.min(count, 200_000, left); left -= most; for (let i = 0; i < most; i++) { const o = from + i * s; vals.push(type === 3 ? v.getUint16(o, le) : type === 4 || type === 13 ? v.getUint32(o, le) : type === 5 ? v.getUint32(o, le) / (v.getUint32(o + 4, le) || 1) : b[o]); }
        d.set(tag, vals);
      }
      if (deep) for (const sub of d.get(330) ?? []) read(sub, false);
      if (!chain) return; at = at + 6 + n * 12 <= b.length ? v.getUint32(at + 2 + n * 12, le) : 0;
    }
  };
  if (isTiff(b) && b.length >= 8) read(v.getUint32(4, le), true);
  return out;
}

/** How many pages it has, also one with thousands (`dirs` reads at most 500). */
export function tiffPages(b: Uint8Array): number {
  if (!isTiff(b) || b.length < 8) return 0;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), le = b[0] === 0x49, seen = new Set<number>();
  for (let at = v.getUint32(4, le); at > 0 && at + 2 <= b.length && !seen.has(at) && seen.size < 1_000_000;) { const end = at + 2 + v.getUint16(at, le) * 12; if (end > b.length) break; seen.add(at); at = end + 4 <= b.length ? v.getUint32(end, le) : 0; }
  return seen.size;
}
/** The bytes of one tag of the first page, however many they are. */
function tagBytes(b: Uint8Array, tag: number): Uint8Array | undefined {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), le = b[0] === 0x49, at = v.getUint32(4, le);
  for (let k = 0, n = v.getUint16(at, le); k < n; k++) { const e = at + 2 + 12 * k; if (v.getUint16(e, le) !== tag) continue; const len = v.getUint32(e + 4, le), from = v.getUint32(e + 8, le); return from + len <= b.length ? b.subarray(from, from + len) : undefined; }
  return undefined;
}
export interface Part { how: 'fax' | 'jpeg'; data: Uint8Array; w: number; h: number; /** fax: its coding (2, 3 or 4) and options */ fax?: [number, number]; /** jpeg: its colours are already red, green and blue */ rgb?: boolean }
/** The first page; or, as a sentence, why it cannot be shown. `part` gives a fax or JPEG part as RGBA. */
export function readTiff(b: Uint8Array, part: (p: Part) => Promise<Uint8Array>): (Pixels & { pages: number; icc?: Uint8Array }) | string {
  const all = dirs(b), d = all[0]; if (!d && (b[2] === 43 || b[3] === 43)) return 'It is a very large kind of TIFF (BigTIFF), which is not read here.';
  if (!d) throw new Error('the picture is damaged');
  const one = (tag: number, or: number) => d.get(tag)?.[0] ?? or, w = one(256, 0), h = one(257, 0), bits = one(258, 1), kind = one(262, 1), packed = one(259, 1), spp = one(277, 1), apart = one(284, 1) === 2, ahead = one(317, 1), le = b[0] === 0x49;
  if (!w || !h) throw new Error('the picture is damaged');
  const signed = one(339, 1) === 2;
  if (!(kind <= 3 || kind === 5 || (kind === 6 && packed === 7)) || ![1, 2, 4, 8, 16].includes(bits) || one(339, 1) === 3 || ![1, 2, 3, 4, 5, 7, 8, 32773, 32946].includes(packed) || ahead > 2 || (signed && (kind > 1 || bits < 8)) || new Set(d.get(258)?.slice(0, spp)).size > 1) return 'It is a kind of TIFF that is not read here.';
  const need = kind === 2 ? 3 : kind === 5 ? 4 : 1; if (packed !== 7 && spp < need) throw new Error('the picture is damaged');
  const tiled = d.has(322), sw = tiled ? one(322, w) : w, sh = Math.min(tiled ? one(323, h) : one(278, h), tiled ? 65536 : h), at = d.get(tiled ? 324 : 273) ?? [], sizes = d.get(tiled ? 325 : 279) ?? [], palette = d.get(320), icc = d.has(34675) ? tagBytes(b, 34675) : undefined, tables = d.get(347);
  if (!sw || !sh || !at.length || sw * sh > 200_000_000) throw new Error('the picture is damaged');
  /* (how many values a pixel has is only the file's word: a part of more than 1 GB is no picture that is read here) */
  if (packed !== 7 && (spp > 4096 || Math.ceil(sw * spp * bits / 8) * sh > 1_000_000_000)) throw new Error('the picture is damaged');
  const across = Math.ceil(w / sw), down = Math.ceil(h / sh), max = (1 << Math.min(bits, 8)) - 1, extra = d.get(338)?.[0] ?? 0, seen = packed !== 7 && spp > need && kind !== 3 && (extra === 1 || extra === 2);
  const planes = apart ? spp : 1, each = apart ? 1 : spp, rowBytes = Math.ceil(sw * each * bits / 8);
  const bytesOf = (i: number) => { const o = at[i], n = sizes[i] ?? b.length - o; if (o === undefined || o >= b.length) throw new Error('the picture is cut short'); const raw = b.subarray(o, o + n); return one(266, 1) === 2 ? raw.map(x => { x = ((x & 0xf0) >> 4) | ((x & 15) << 4); x = ((x & 0xcc) >> 2) | ((x & 0x33) << 2); return ((x & 0xaa) >> 1) | ((x & 0x55) << 1); }) : raw; };
  const unpack = (i: number, rows: number): Uint8Array => {
    const raw = bytesOf(i), size = rowBytes * rows, out = packed === 1 ? ahead === 2 ? raw.slice(0, size) : raw.subarray(0, size) : packed === 5 ? lzw(raw, size) : packed === 32773 ? bits8(raw, size) : unzlibUpTo(raw, size);
    /* (a part cut short leaves the rest black, as other viewers do) */
    if (out.length < size) px.hurt = true;
    const full = out.length < size ? (() => { const x = new Uint8Array(size); x.set(out); return x; })() : out;
    if (ahead === 2) for (let y = 0; y < rows; y++) { const r = y * rowBytes; if (bits === 8) for (let k = r + each; k < r + rowBytes; k++) full[k] += full[k - each]; else if (bits === 16) for (let k = r + each * 2; k + 1 < r + rowBytes; k += 2) { const lo = le ? 0 : 1, hi = 1 - lo, p = k - each * 2, sum = full[k + lo] + (full[k + hi] << 8) + full[p + lo] + (full[p + hi] << 8); full[k + lo] = sum & 255; full[k + hi] = (sum >> 8) & 255; } }
    return full;
  };
  const px: Pixels & { pages: number; icc?: Uint8Array } = { w, h, pages: tiffPages(b), alpha: seen, ...(icc && icc.length > 128 ? { icc } : {}), async rows(give) {
    const coded = packed === 7 || (packed <= 4 && packed >= 2), hi = bits === 16 && le ? 1 : 0, scale = bits < 8 && kind !== 3 ? 255 / max : 1, wide = bits === 16 ? 2 : 1;
    /* (a picture in one strip: only what is unpacked is held, not its rows again as RGBA) */
    const band = new Uint8Array(w * (coded ? Math.min(sh, h) : 1) * 4);
    for (let ty = 0; ty < down; ty++) {
      const rows = Math.min(sh, h - ty * sh), stored = tiled ? sh : rows, held: Uint8Array[][] = [];
      for (let tx = 0; tx < across; tx++) {
        const i = ty * across + tx, x0 = tx * sw, n = Math.min(sw, w - x0);
        if (!coded) { held.push(Array.from({ length: planes }, (_, p) => unpack(p * across * down + i, stored))); continue; }
        const raw = bytesOf(i), got = await part(packed === 7 ? { how: 'jpeg', data: tables ? joined(Uint8Array.from(tables), raw) : raw, w: sw, h: stored, rgb: kind === 2 } : { how: 'fax', data: raw, w: sw, h: stored, fax: [packed, one(packed === 3 ? 292 : 293, 0)] });
        for (let y = 0; y < rows; y++) band.set(got.subarray(y * sw * 4, (y * sw + n) * 4), (y * w + x0) * 4);
        if (packed !== 7 && kind === 1) for (let y = 0; y < rows; y++) for (let k = (y * w + x0) * 4, e = k + n * 4; k < e; k++) if ((k & 3) !== 3) band[k] = 255 - band[k];
      }
      if (coded) { for (let y = 0; y < rows; y++) give(ty * sh + y, band.subarray(y * w * 4, (y + 1) * w * 4)); continue; }
      for (let y = 0; y < rows; y++) {
        for (let tx = 0; tx < across; tx++) {
          const parts = held[tx], x0 = tx * sw, n = Math.min(sw, w - x0), at = y * rowBytes;
          const val = (x: number, c: number) => { const p = parts[apart ? c : 0], k = x * each + (apart ? 0 : c); return bits >= 8 ? p[at + k * wide + hi] : ((p[at + ((k * bits) >> 3)] >> (8 - bits - ((k * bits) & 7))) & max) * scale; };
          for (let x = 0, o = x0 * 4; x < n; x++, o += 4) {
            let r = val(x, 0), g = r, c = r; if (signed) r = (r + 128) & 255;
            if (kind === 3) { const m = 1 << bits; c = (palette?.[r + 2 * m] ?? 0) >> 8; g = (palette?.[r + m] ?? 0) >> 8; r = (palette?.[r] ?? 0) >> 8; }
            else if (kind === 2) { g = val(x, 1); c = val(x, 2); }
            else if (kind === 5) { const k = 255 - val(x, 3); g = (255 - val(x, 1)) * k / 255; c = (255 - val(x, 2)) * k / 255; r = (255 - r) * k / 255; }
            else r = g = c = kind === 0 ? 255 - r : r;
            const a = seen ? val(x, need) : 255; if (seen && extra === 1 && a) { r = Math.min(255, r * 255 / a); g = Math.min(255, g * 255 / a); c = Math.min(255, c * 255 / a); }
            band[o] = r + 0.5; band[o + 1] = g + 0.5; band[o + 2] = c + 0.5; band[o + 3] = a;
          }
        }
        give(ty * sh + y, band);
      }
    }
  } };
  return px;
}
/** JPEG parts share their tables: put before the part's own data. */
const joined = (tables: Uint8Array, raw: Uint8Array) => { const head = tables.subarray(0, tables.length - 2), out = new Uint8Array(head.length + raw.length - 2); out.set(head); out.set(raw.subarray(2), head.length); return out; };

function bits8(b: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size); let o = 0;
  for (let i = 0; i < b.length && o < size;) { const n = (b[i++] << 24) >> 24; if (n >= 0) { const run = b.subarray(i, Math.min(b.length, i + n + 1, i + size - o)); out.set(run, o); o += run.length; i += n + 1; } else if (n !== -128) { out.fill(b[i++], o, Math.min(size, o + 1 - n)); o += 1 - n; } }
  return out.subarray(0, o);
}
function lzw(b: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size), from = new Uint32Array(4097), long = new Uint16Array(4097); let o = 0, bits = 0, held = 0, n = 9, next = 258, old = -1;
  for (let i = 0; o < size;) {
    while (bits < n && i < b.length) { held = ((held << 8) | b[i++]) & 0xffffff; bits += 8; }
    if (bits < n) break;
    const code = (held >> (bits - n)) & ((1 << n) - 1); bits -= n;
    if (code === 257) break; if (code === 256) { n = 9; next = 258; old = -1; continue; }
    if (code > next || (old < 0 && code > 255)) throw new Error('the picture is damaged');
    const start = o;
    if (code < 256) out[o++] = code; else if (code < next) for (let k = 0; k < long[code] && o < size; k++) out[o++] = out[from[code] + k]; else { const l = old < 256 ? 1 : long[old]; for (let k = 0; k < l && o < size; k++) out[o++] = out[start - l + k]; if (o < size) out[o++] = out[start]; }
    /* (each entry is a run already written: the last code's, and the first of this one) */
    if (old >= 0 && next < 4096) { const l = old < 256 ? 1 : long[old]; from[next] = start - l; long[next++] = l + 1; }
    old = code; n = next >= 2047 ? 12 : next >= 1023 ? 11 : next >= 511 ? 10 : 9;
  }
  return out.subarray(0, o);
}
