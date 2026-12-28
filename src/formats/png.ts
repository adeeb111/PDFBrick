// PNG without a browser: reading one row by row (every kind: grey, colour, palette, 1 to 16 bits, transparent,
// interlaced; of an animated one its still picture), and writing one.
import { Unzlib, zlibSync } from 'fflate';
import type { Pixels } from './pixels';

const u32 = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
export const pngSize = (b: Uint8Array) => ({ w: u32(b, 16), h: u32(b, 20) });

export function readPng(b: Uint8Array): Pixels {
  const { w, h } = pngSize(b), depth = b[24], kind = b[25], laced = b[28] === 1, channels = [1, 0, 3, 1, 2, 0, 4][kind];
  if (!w || !h || !channels || ![1, 2, 4, 8, 16].includes(depth)) throw new Error('the picture is damaged');
  let palette: Uint8Array | undefined, clear: Uint8Array | undefined; const data: Uint8Array[] = [];
  for (let i = 8; i + 12 <= b.length;) {
    const n = u32(b, i), type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]), d = b.subarray(i + 8, Math.min(b.length, i + 8 + n));
    if (type === 'PLTE') palette = d; else if (type === 'tRNS') clear = d; else if (type === 'IDAT') data.push(d); else if (type === 'IEND') break;
    i += 12 + n;
  }
  if (!data.length || (kind === 3 && !palette)) throw new Error('the picture is damaged');
  const bits = channels * depth, step = Math.max(1, bits >> 3), alpha = kind >= 4 || !!clear, u16 = (r: Uint8Array, i: number) => (r[i] << 8) | r[i + 1];
  const grey = kind === 0 || kind === 4, max = (1 << Math.min(depth, 8)) - 1, key = clear && kind !== 3 ? [0, 1, 2].slice(0, grey ? 1 : 3).map(k => u16(clear!, 2 * k)) : null;
  const wide = depth === 16 ? 2 : 1;
  /* one packed row as RGBA */
  const spread = (r: Uint8Array, n: number, out: Uint8Array) => {
    for (let x = 0, o = 0; x < n; x++, o += 4) {
      if (depth < 8 || kind === 3) {
        const val = depth === 8 ? r[x] : (r[(x * depth) >> 3] >> (8 - depth - ((x * depth) & 7))) & max;
        if (kind === 3) { const p = val * 3; out[o] = palette![p]; out[o + 1] = palette![p + 1]; out[o + 2] = palette![p + 2]; out[o + 3] = clear && val < clear.length ? clear[val] : 255; }
        else { out[o] = out[o + 1] = out[o + 2] = Math.round(val * 255 / max); out[o + 3] = key && key[0] === val ? 0 : 255; }
        continue;
      }
      const i = x * step; out[o] = r[i]; out[o + 1] = r[grey ? i : i + wide]; out[o + 2] = r[grey ? i : i + 2 * wide]; out[o + 3] = kind >= 4 ? r[i + (channels - 1) * wide] : 255;
      if (key && key.every((c, k) => c === (wide === 2 ? u16(r, i + 2 * k) : r[i + k]))) out[o + 3] = 0;
    }
  };
  const passes = laced ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]] : [[0, 0, 1, 1]];
  return { w, h, alpha, rows(give) {
    const all = laced ? new Uint8Array(w * h * 4) : null, out = new Uint8Array(w * 4);
    let pass = -1, pw = 0, ph = 0, y = 0, len = 0, row = new Uint8Array(0), last = row, have = 0, done = false;
    const next = () => { do { if (++pass >= passes.length) { done = true; return; } const [x0, y0, dx, dy] = passes[pass]; pw = Math.ceil((w - x0) / dx); ph = Math.ceil((h - y0) / dy); } while (pw <= 0 || ph <= 0); len = Math.ceil(pw * bits / 8); row = new Uint8Array(len + 1); last = new Uint8Array(len + 1); y = 0; have = 0; };
    next();
    const z = new Unzlib(c => {
      for (let at = 0; at < c.length && !done;) {
        const n = Math.min(c.length - at, len + 1 - have); row.set(c.subarray(at, at + n), have); at += n; have += n; if (have <= len) return;
        const f = row[0], s = step + 1;
        if (f === 1) for (let i = s; i <= len; i++) row[i] += row[i - step];
        else if (f === 2) for (let i = 1; i <= len; i++) row[i] += last[i];
        else if (f === 3) for (let i = 1; i <= len; i++) row[i] += ((i >= s ? row[i - step] : 0) + last[i]) >> 1;
        else if (f === 4) for (let i = 1; i <= len; i++) { const a = i >= s ? row[i - step] : 0, u = last[i], q = i >= s ? last[i - step] : 0, pa = Math.abs(u - q), pb = Math.abs(a - q), pc = Math.abs(a + u - 2 * q); row[i] += pa <= pb && pa <= pc ? a : pb <= pc ? u : q; }
        else if (f) throw new Error('the picture is damaged');
        spread(row.subarray(1), pw, out);
        if (all) { const [x0, y0, dx, dy] = passes[pass]; for (let x = 0; x < pw; x++) for (let k = 0, o = ((y0 + y * dy) * w + x0 + x * dx) * 4; k < 4; k++) all[o + k] = out[x * 4 + k]; } else give(y, out);
        [row, last] = [last, row]; have = 0; if (++y >= ph) next();
      }
    });
    for (const d of data) for (let i = 0; i < d.length && !done; i += 65536) z.push(d.subarray(i, i + 65536));
    if (!done) throw new Error('the picture is cut short');
    if (all) for (let k = 0; k < h; k++) give(k, all.subarray(k * w * 4, (k + 1) * w * 4));
  } };
}

let table: Int32Array | undefined;
function crc(b: Uint8Array) {
  table ??= Int32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  let c = -1; for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0;
}
/** A PNG file from its rows as PNG keeps them (each a filter byte and its packed pixels): `bits` a channel, `kind` 0
 *  grey, 2 colour, 6 colour and transparency; `level` is how hard it is packed (1 to 9). */
export function pngFile(rows: Uint8Array, w: number, h: number, bits: number, kind: 0 | 2 | 6, level: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 = 6): Uint8Array {
  return pngWith(zlibSync(rows, { level }), w, h, bits, kind);
}
function pngWith(packed: Uint8Array, w: number, h: number, bits: number, kind: 0 | 2 | 6): Uint8Array {
  const head = new Uint8Array(13), v = new DataView(head.buffer); v.setUint32(0, w); v.setUint32(4, h); head[8] = bits; head[9] = kind;
  const parts: [string, Uint8Array][] = [['IHDR', head], ['IDAT', packed], ['IEND', new Uint8Array()]], out = new Uint8Array(parts.reduce((n, [, d]) => n + 12 + d.length, 8)), o = new DataView(out.buffer);
  out.set([137, 80, 78, 71, 13, 10, 26, 10]); let at = 8;
  for (const [name, d] of parts) { o.setUint32(at, d.length); for (let i = 0; i < 4; i++) out[at + 4 + i] = name.charCodeAt(i); out.set(d, at + 8); o.setUint32(at + 8 + d.length, crc(out.subarray(at + 4, at + 8 + d.length))); at += 12 + d.length; }
  return out;
}
/** RGBA pixels as a PNG file; its transparency is only kept when there is any, and a picture without colour is kept as
 *  greys (a page of text: a third of the bytes to pack). Packed by the system's own packer where there is one: it is
 *  faster than any script. */
export async function pngOf(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number): Promise<Uint8Array> {
  let alpha = false; for (let i = 3; i < w * h * 4; i += 4) if (rgba[i] !== 255) { alpha = true; break; }
  let grey = !alpha; for (let i = 0; grey && i < w * h * 4; i += 4) grey = rgba[i] === rgba[i + 1] && rgba[i] === rgba[i + 2];
  const step = alpha ? 4 : grey ? 1 : 3, len = w * step + 1, rows = new Uint8Array(len * h);
  /* each row as what it differs by from the one above, or from the pixel before: whichever is less */
  let last = new Uint8Array(len), now = new Uint8Array(len); const up = new Uint8Array(len), sub = new Uint8Array(len); up[0] = 2; sub[0] = 1;
  for (let y = 0; y < h; y++) {
    if (grey) for (let x = 0, i = y * w * 4; x < w; x++, i += 4) now[x + 1] = rgba[i];
    else for (let x = 0, i = y * w * 4, o = 1; x < w; x++, i += 4) { now[o++] = rgba[i]; now[o++] = rgba[i + 1]; now[o++] = rgba[i + 2]; if (alpha) now[o++] = rgba[i + 3]; }
    let a = 0, b = 0; for (let i = 1; i < len; i++) { const n = now[i], u = (n - last[i]) & 255, s = (n - (i > step ? now[i - step] : 0)) & 255; up[i] = u; sub[i] = s; a += u < 128 ? u : 256 - u; b += s < 128 ? s : 256 - s; }
    rows.set(a <= b ? up : sub, y * len); [last, now] = [now, last];
  }
  const kind = alpha ? 6 : grey ? 0 : 2;
  if (typeof CompressionStream === 'undefined') return pngFile(rows, w, h, 8, kind, w * h > 4e6 ? 1 : 3);
  return pngWith(new Uint8Array(await new Response(new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()), w, h, 8, kind);
}
