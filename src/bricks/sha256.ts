// sha-256: the browser's own, or worked out here where it has none (a page that is not on https or in the app).
export async function sha256(b: Uint8Array): Promise<string> {
  const hex = (x: Uint8Array) => [...x].map(v => v.toString(16).padStart(2, '0')).join('');
  if (globalThis.crypto?.subtle) return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', b as Uint8Array<ArrayBuffer>)));
  return hex(plain(b));
}

/** The same, without the browser's help (FIPS 180-4). */
export function plain(b: Uint8Array): Uint8Array {
  const primes: number[] = [];
  for (let n = 2; primes.length < 64; n++) if (primes.every(p => n % p)) primes.push(n);
  const frac = (x: number) => ((x - Math.floor(x)) * 2 ** 32) | 0;
  const K = primes.map(p => frac(Math.cbrt(p))), H = primes.slice(0, 8).map(p => frac(Math.sqrt(p))), w = new Int32Array(64);
  const len = Math.ceil((b.length + 9) / 64) * 64, tail = new Uint8Array(len - (b.length - (b.length % 64))), start = len - tail.length;
  tail.set(b.subarray(start)); tail[b.length - start] = 0x80;
  const v = new DataView(tail.buffer); v.setUint32(tail.length - 8, Math.floor(b.length / 2 ** 29)); v.setUint32(tail.length - 4, (b.length * 8) >>> 0);
  const r = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let at = 0; at < len; at += 64) {
    const src = at < start ? b : tail, o = at < start ? at : at - start;
    for (let i = 0; i < 16; i++) w[i] = (src[o + i * 4] << 24) | (src[o + i * 4 + 1] << 16) | (src[o + i * 4 + 2] << 8) | src[o + i * 4 + 3];
    for (let i = 16; i < 64; i++) w[i] = (w[i - 16] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10))) | 0;
    let [a, c, d, e, f, g, h, k] = H;
    for (let i = 0; i < 64; i++) {
      const x = (k + (r(f, 6) ^ r(f, 11) ^ r(f, 25)) + ((f & g) ^ (~f & h)) + K[i] + w[i]) | 0, y = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & c) ^ (a & d) ^ (c & d))) | 0;
      k = h; h = g; g = f; f = (e + x) | 0; e = d; d = c; c = a; a = (x + y) | 0;
    }
    [a, c, d, e, f, g, h, k].forEach((x, i) => { H[i] = (H[i] + x) | 0; });
  }
  const out = new DataView(new ArrayBuffer(32)); H.forEach((x, i) => out.setInt32(i * 4, x));
  return new Uint8Array(out.buffer);
}
