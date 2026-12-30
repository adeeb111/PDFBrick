// The first picture of a GIF, without a browser. Read only.
import type { Pixels } from './pixels';

/** Whether its first picture lies outside its own frame: nothing of it would show. */
export function firstOutside(b: Uint8Array): boolean {
  const u16 = (i: number) => b[i] | (b[i + 1] << 8); let at = 13 + (b[10] & 0x80 ? 3 * (2 << (b[10] & 7)) : 0);
  while (b[at] === 0x21) { at += 2; while (at < b.length && b[at]) at += b[at] + 1; at++; }
  return b[at] === 0x2c && (u16(at + 1) >= u16(6) || u16(at + 3) >= u16(8));
}
export function readGif(b: Uint8Array): Pixels & { frames: boolean } {
  const u16 = (i: number) => b[i] | (b[i + 1] << 8), w = u16(6), h = u16(8), bad = () => new Error('the picture is damaged');
  let at = 13, all: Uint8Array | undefined, clear = -1; if (b[10] & 0x80) { all = b.subarray(13, 13 + 3 * (2 << (b[10] & 7))); at += all.length; }
  const skip = () => { while (at < b.length && b[at]) at += b[at] + 1; at++; };
  while (b[at] === 0x21) { if (b[at + 1] === 0xf9) clear = b[at + 3] & 1 ? b[at + 6] : -1; at += 2; skip(); }
  if (b[at] !== 0x2c || !w || !h) throw bad();
  const x0 = u16(at + 1), y0 = u16(at + 3), fw = u16(at + 5), fh = u16(at + 7), how = b[at + 9]; at += 10;
  const own = how & 0x80 ? b.subarray(at, at + 3 * (2 << (how & 7))) : all; if (how & 0x80) at += own!.length; if (!own || !fw || !fh || fw * fh > 100_000_000 || x0 >= w || y0 >= h) throw bad();
  /* the picture's data: codes of 2 to 12 bits, each a run of pixels already seen and one more (LZW) */
  const px = new Uint8Array(fw * fh), least = b[at++], stop = 1 << least; if (least < 2 || least > 11) throw bad();
  const before = new Uint16Array(4096), end = new Uint8Array(4096), run = new Uint8Array(4097); for (let i = 0; i < stop; i++) end[i] = i;
  let size = least + 1, next = stop + 2, old = -1, first = 0, bits = 0, held = 0, n = 0;
  read: while (at < b.length && b[at]) {
    const to = Math.min(b.length, at + 1 + b[at]);
    for (let i = at + 1; i < to; i++) {
      held |= b[i] << bits; bits += 8;
      while (bits >= size) {
        const code = held & ((1 << size) - 1); held >>>= size; bits -= size;
        if (code === stop) { size = least + 1; next = stop + 2; old = -1; continue; }
        if (code === stop + 1) break read;
        let k = 0, c = code; if (code > next || (old < 0 && code >= stop)) throw bad();
        if (code === next) { run[k++] = first; c = old; }
        while (c >= stop) { run[k++] = end[c]; c = before[c]; }
        first = end[c]; run[k++] = first;
        while (k && n < px.length) px[n++] = run[--k];
        if (old >= 0 && next < 4096) { before[next] = old; end[next++] = first; if (next === 1 << size && size < 12) size++; }
        old = code; if (n >= px.length) break read;
      }
    }
    at = to;
  }
  if (!n) throw bad();
  /* (data cut short: the rest is see-through) */
  const got = n, rowsAt = how & 0x40 ? [[0, 8], [4, 8], [2, 4], [1, 2]].flatMap(([f, by]) => { const r = []; for (let y = f; y < fh; y += by) r.push(y); return r; }) : null, order = new Uint32Array(fh); for (let i = 0; i < fh; i++) order[rowsAt ? rowsAt[i] : i] = i;
  while (at < b.length && b[at]) at += b[at] + 1;
  let frames = false; for (at++; b[at] === 0x21;) { at += 2; skip(); } if (b[at] === 0x2c) frames = true;
  /* (a colour its list does not have is see-through, as in browsers, and told) */
  const colours = Math.floor(own.length / 3), odd = colours < 256 && px.subarray(0, got).some(c => c >= colours && c !== clear);
  return { w, h, frames, hurt: got < px.length || odd, alpha: odd || clear >= 0 || x0 > 0 || y0 > 0 || fw < w || fh < h || got < px.length, rows(give) {
    const out = new Uint8Array(w * 4);
    for (let y = 0; y < h; y++) {
      out.fill(0);
      if (y >= y0 && y < y0 + fh) for (let x = 0, i = order[y - y0] * fw; x < fw && x0 + x < w; x++, i++) { const c = px[i]; if (c === clear || i >= got || c >= colours) continue; const o = (x0 + x) * 4; out[o] = own[c * 3]; out[o + 1] = own[c * 3 + 1]; out[o + 2] = own[c * 3 + 2]; out[o + 3] = 255; }
      give(y, out);
    }
  } };
}
