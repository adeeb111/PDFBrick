// SHA-256 of something too large to hold whole (a film in a website file): the browser's own takes everything at once.
const K = new Uint32Array(64), H0 = new Uint32Array(8);
{
  let n = 0;
  for (let c = 2; n < 64; c++) {
    let prime = true; for (let d = 2; d * d <= c; d++) if (c % d === 0) { prime = false; break; }
    if (!prime) continue;
    const frac = (x: number) => ((x - Math.floor(x)) * 2 ** 32) >>> 0;
    if (n < 8) H0[n] = frac(Math.sqrt(c));
    K[n++] = frac(Math.cbrt(c));
  }
}
export class Sha256 {
  private h = H0.slice(); private buf = new Uint8Array(64); private held = 0; private total = 0; private w = new Uint32Array(64);
  private block(b: Uint8Array, o: number) {
    const w = this.w, h = this.h;
    for (let i = 0; i < 16; i++, o += 4) w[i] = (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3];
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15], y = w[i - 2];
      w[i] = (w[i - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ (x >>> 3)) + w[i - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ (y >>> 10))) | 0;
    }
    let [a, b1, c, d, e, f, g, z] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (z + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + ((a & b1) ^ (a & c) ^ (b1 & c))) | 0;
      z = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b1; b1 = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += b1; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += z;
  }
  add(b: Uint8Array): this {
    this.total += b.length;
    let i = 0;
    if (this.held) { const n = Math.min(64 - this.held, b.length); this.buf.set(b.subarray(0, n), this.held); this.held += n; i = n; if (this.held === 64) { this.block(this.buf, 0); this.held = 0; } }
    if (!this.held) { for (; i + 64 <= b.length; i += 64) this.block(b, i); this.buf.set(b.subarray(i)); this.held = b.length - i; }
    return this;
  }
  hex(): string {
    const bits = this.total * 8, pad = new Uint8Array((this.held < 56 ? 64 : 128) - this.held), v = new DataView(pad.buffer);
    pad[0] = 0x80; v.setUint32(pad.length - 8, Math.floor(bits / 2 ** 32)); v.setUint32(pad.length - 4, bits >>> 0);
    this.add(pad);
    return [...this.h].map(x => x.toString(16).padStart(8, '0')).join('');
  }
}
