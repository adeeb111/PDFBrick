// Shared pieces for the fuzz tests: a seeded random generator (no dependency, the same inputs on every run), byte
// mutations, and a zip64 end record that claims a huge number of entries.

/** mulberry32: small, fast, and the same sequence for the same seed. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  const pick = <T>(xs: readonly T[]): T => xs[int(xs.length)];
  const bytes = (n: number) => { const b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = int(256); return b; };
  const chars = (n: number, alphabet: string) => { let s = ''; for (let i = 0; i < n; i++) s += alphabet[int(alphabet.length)]; return s; };
  return { next, int, pick, bytes, chars, chance: (p: number) => next() < p };
}
export type Rng = ReturnType<typeof rng>;

/** One of several damages to a copy of `b`: flipped bytes, a cut, a 4-byte field set to an extreme, a slice repeated. */
export function mutate(r: Rng, b: Uint8Array): Uint8Array {
  const out = b.slice();
  if (!out.length) return r.bytes(r.int(64));
  switch (r.int(6)) {
    case 0: for (let k = 1 + r.int(8); k--;) out[r.int(out.length)] = r.int(256); return out;
    case 1: return out.subarray(0, r.int(out.length));
    case 2: { const at = r.int(Math.max(1, out.length - 4)), v = r.pick([0, 1, 0xffff, 0x7fffffff, 0xffffffff, 0xfffffffe, r.int(2 ** 32)]); new DataView(out.buffer).setUint32(Math.min(at, out.length - 4), v >>> 0, true); return out; }
    case 3: { const at = r.int(out.length), n = 1 + r.int(32); const piece = out.subarray(at, at + n); const res = new Uint8Array(out.length + piece.length); res.set(out.subarray(0, at)); res.set(piece, at); res.set(out.subarray(at), at + piece.length); return res; }
    case 4: { const at = r.int(out.length); return out.subarray(at); }
    default: { const at = r.int(out.length); out.fill(r.pick([0, 0xff]), at, at + 1 + r.int(16)); return out; }
  }
}

/** Sets a 2- or 4-byte field in every zip record with the given signature (local 0x04034b50, central 0x02014b50,
 *  end 0x06054b50) to `v`. */
export function setField(b: Uint8Array, sig: number, offset: number, size: 2 | 4, v: number): Uint8Array {
  const out = b.slice(), dv = new DataView(out.buffer);
  for (let i = 0; i + 4 <= out.length; i++) if (dv.getUint32(i, true) === sig && i + offset + size <= out.length) {
    if (size === 2) dv.setUint16(i + offset, v & 0xffff, true); else dv.setUint32(i + offset, v >>> 0, true);
  }
  return out;
}

/** A 98-byte "zip" with a zip64 end record claiming `count` entries (up to 2^32 - 1) and no entries at all. */
export function zip64Claiming(count: number): Uint8Array {
  const b = new Uint8Array(56 + 20 + 22), dv = new DataView(b.buffer);
  dv.setUint32(0, 0x06064b50, true);
  dv.setUint32(32, count >>> 0, true);
  dv.setUint32(48, 0, true);
  dv.setUint32(56, 0x07064b50, true);
  dv.setUint32(56 + 8, 0, true);
  dv.setUint32(76, 0x06054b50, true);
  dv.setUint16(76 + 8, 0xffff, true);
  dv.setUint16(76 + 10, 0xffff, true);
  dv.setUint32(76 + 16, 0xffffffff, true);
  return b;
}

/** Milliseconds `f` takes; what it throws is returned, not thrown. */
export function timed<T>(f: () => T): { ms: number; value?: T; error?: unknown } {
  const t0 = performance.now();
  try { const value = f(); return { ms: performance.now() - t0, value }; } catch (error) { return { ms: performance.now() - t0, error }; }
}
