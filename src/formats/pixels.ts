// A decoded picture on its way to being shown: it comes row by row, is made smaller by averaging (never by leaving
// pixels out), turned the right way up and brought to screen colours, with one buffer of the size that is wanted.
import type { Colours } from './colour';

export interface Pixels { w: number; h: number; /** some of it can be seen through */ alpha: boolean; /** a part was wrong or missing (known when the rows have been given) */ hurt?: boolean; /** gives every row once, from the top, as RGBA; the buffer is used again for the next */ rows(give: (y: number, row: Uint8Array | Uint8ClampedArray) => void): void | Promise<void>; /** the same picture turned as an EXIF orientation says, when its decoder can give it so without a copy of all of it */ turned?(o: number): Pixels }

export const MAX_PIXELS = 120_000_000;

/** Turned as an EXIF orientation says (1 to 8), at most `maxWidth` wide as shown. */
export async function show(p: Pixels, turn = 1, maxWidth = 0, colours: Colours | null = null): Promise<{ w: number; h: number; rgba: Uint8ClampedArray<ArrayBuffer> }> {
  const side = turn >= 5 && turn <= 8, k = maxWidth > 0 ? Math.min(1, maxWidth / (side ? p.h : p.w)) : 1;
  const w = Math.max(1, Math.round(p.w * k)), h = Math.max(1, Math.round(p.h * k)), W = side ? h : w, H = side ? w : h, rgba = new Uint8ClampedArray(W * H * 4);
  /* where pixel x, y goes: at + x * dx + y * dy */
  const [at, dx, dy] = ({ 2: [W - 1, -1, W], 3: [W * H - 1, -1, -W], 4: [W * (H - 1), 1, -W], 5: [0, W, 1], 6: [W - 1, W, -1], 7: [W * H - 1, -W, -1], 8: [W * (H - 1), -W, 1] } as Record<number, number[]>)[turn] ?? [0, 1, W];
  const to = new Uint32Array(rgba.buffer);
  const put = (y: number, row: Uint8Array | Uint8ClampedArray) => {
    colours?.toScreen(row, 0, w * 4);
    if (dx === 1) { rgba.set(row.length === w * 4 ? row : row.subarray(0, w * 4), (at + y * dy) * 4); return; }
    const from = new Uint32Array(row.buffer, row.byteOffset, w); for (let x = 0, o = at + y * dy; x < w; x++, o += dx) to[o] = from[x];
  };
  if (w === p.w && h === p.h) { await p.rows(put); return { w: W, h: H, rgba }; }
  const sum = new Float64Array(w * 4), line = new Float64Array(w * 4), out = new Uint8ClampedArray(w * 4), fx = w / p.w, fy = h / p.h;
  let now = 0;
  const flush = () => {
    for (let i = 0; i < sum.length; i += 4) { const a = sum[i + 3]; if (a > 0) { out[i] = sum[i] / a; out[i + 1] = sum[i + 1] / a; out[i + 2] = sum[i + 2] / a; } else out[i] = out[i + 1] = out[i + 2] = 0; out[i + 3] = p.alpha ? a * 255 : 255; }
    if (now < h) put(now, out); sum.fill(0); now++;
  };
  await p.rows((y, row) => {
    line.fill(0);
    for (let x = 0, i = 0, a = 0; x < p.w; x++, i += 4) {
      /* this pixel lies from a to b in the smaller row: in one place, or shared by two */
      const b = (x + 1) * fx, o = Math.min(w - 1, a | 0), rest = b - (o + 1), al = p.alpha ? row[i + 3] / 255 : 1, r = row[i], g = row[i + 1], c = row[i + 2];
      const one = (rest > 1e-9 && o + 1 < w ? fx - rest : fx) * al, j = o * 4; line[j] += r * one; line[j + 1] += g * one; line[j + 2] += c * one; line[j + 3] += one;
      if (rest > 1e-9 && o + 1 < w) { const two = rest * al; line[j + 4] += r * two; line[j + 5] += g * two; line[j + 6] += c * two; line[j + 7] += two; }
      a = b;
    }
    const end = (y + 1) * fy, rest = end - (now + 1), part = rest > 1e-9 ? fy - rest : fy;
    for (let i = 0; i < line.length; i++) sum[i] += line[i] * part;
    if (rest > -1e-9 && now < h) { flush(); if (rest > 1e-9) for (let i = 0; i < line.length; i++) sum[i] += line[i] * rest; }
  });
  if (now < h) flush();
  return { w: W, h: H, rgba };
}
