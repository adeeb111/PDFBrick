// The container of a .brickweb file: a ZIP (ZIP64 when it is large) read a piece at a time. Only its directory is read
// when it opens; a part is read when it is asked for, so a website of gigabytes takes no more memory than the page shown.
// Everything the directory says is checked before any part is read: names, sizes, places, no part over another.
import { Inflate, deflateSync } from 'fflate';

/** Where a file's bytes come from: a file on the PC (through the desktop app), a file chosen in the browser, or bytes. */
export interface Source { size: number; read(at: number, len: number): Promise<Uint8Array> }
export const fromBlob = (b: Blob): Source => ({ size: b.size, read: async (at, len) => new Uint8Array(await b.slice(at, at + len).arrayBuffer()) });
export const fromBytes = (b: Uint8Array): Source => ({ size: b.length, read: async (at, len) => b.slice(at, at + len) });

/** Small reads near each other become one: the directory's parts lie side by side. */
export function cached(s: Source, block = 256 * 1024, most = 16): Source {
  const kept = new Map<number, Promise<Uint8Array>>();
  return { size: s.size, async read(at, len) {
    if (len > block) return s.read(at, len);
    const out = new Uint8Array(Math.max(0, Math.min(len, s.size - at)));
    for (let i = 0; i < out.length;) {
      const n = Math.floor((at + i) / block); let b = kept.get(n);
      if (b) kept.delete(n); else { b = s.read(n * block, Math.min(block, s.size - n * block)); b.catch(() => kept.delete(n)); }
      kept.set(n, b); if (kept.size > most) kept.delete(kept.keys().next().value!);
      const part = (await b).subarray(at + i - n * block).subarray(0, out.length - i);
      if (!part.length) throw new Broken('short');
      out.set(part, i); i += part.length;
    }
    return out;
  } };
}

/** Why a file is refused (a short code; view.ts and the spec's fixtures name them). */
export class Broken extends Error { constructor(readonly why: string, readonly what = '') { super(what ? `${why}: ${what}` : why); this.name = 'Broken'; } }

export interface Entry { name: string; method: 0 | 8; crc: number; packed: number; size: number; at: number; /** where the next part (or the directory) begins: its bytes end before */ until?: number }
export const LIMITS = { entries: 200_000, directory: 64 * 1024 * 1024 };
const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const u64 = (v: DataView, o: number) => { const n = v.getUint32(o, true) + v.getUint32(o + 4, true) * 2 ** 32; if (!Number.isSafeInteger(n)) throw new Broken('size'); return n; };

/** The directory: every part by its name. */
export async function readDirectory(s: Source): Promise<Map<string, Entry>> {
  const tailLen = Math.min(s.size, 65_557), tail = await s.read(s.size - tailLen, tailLen), tv = dv(tail);
  let e = -1;
  /* (its comment must run exactly to the end: a second end record hidden in a comment is never taken) */
  for (let i = tail.length - 22; i >= 0; i--) if (tv.getUint32(i, true) === 0x06054b50 && i + 22 + tv.getUint16(i + 20, true) === tail.length) { e = i; break; }
  if (e < 0) throw new Broken('not-zip');
  if (tv.getUint16(e + 4, true) !== 0 && tv.getUint16(e + 4, true) !== 0xffff) throw new Broken('split');
  let count = tv.getUint16(e + 10, true), len = tv.getUint32(e + 12, true), at = tv.getUint32(e + 16, true);
  let end = s.size - tailLen + e;
  if (count === 0xffff || len === 0xffffffff || at === 0xffffffff) {
    if (end < 20) throw new Broken('not-zip');
    const loc = await s.read(end - 20, 20), lv = dv(loc);
    if (lv.getUint32(0, true) !== 0x07064b50) throw new Broken('not-zip');
    const z = u64(lv, 8); if (z + 56 > end) throw new Broken('not-zip');
    const r = dv(await s.read(z, 56));
    if (r.getUint32(0, true) !== 0x06064b50) throw new Broken('not-zip');
    count = u64(r, 32); len = u64(r, 40); at = u64(r, 48); end = z;
  }
  if (count > LIMITS.entries || len > LIMITS.directory) throw new Broken('too-many');
  if (at + len !== end || count * 46 > len) throw new Broken('directory');
  const b = await s.read(at, len), v = dv(b), out = new Map<string, Entry>(), utf8 = new TextDecoder('utf-8', { fatal: true });
  if (b.length !== len) throw new Broken('short');
  let o = 0;
  for (let i = 0; i < count; i++) {
    if (o + 46 > len || v.getUint32(o, true) !== 0x02014b50) throw new Broken('directory');
    const flags = v.getUint16(o + 8, true), method = v.getUint16(o + 10, true), n = v.getUint16(o + 28, true), x = v.getUint16(o + 30, true), c = v.getUint16(o + 32, true);
    if (o + 46 + n + x + c > len) throw new Broken('directory');
    let name: string; try { name = utf8.decode(b.subarray(o + 46, o + 46 + n)); } catch { throw new Broken('name'); }
    if (flags & 1) throw new Broken('locked', name);
    if (method !== 0 && method !== 8) throw new Broken('method', name);
    let packed = v.getUint32(o + 20, true), size = v.getUint32(o + 24, true), from = v.getUint32(o + 42, true);
    for (let k = o + 46 + n, stop = k + x; k + 4 <= stop;) {
      const id = v.getUint16(k, true), l = v.getUint16(k + 2, true); if (k + 4 + l > stop) throw new Broken('directory');
      if (id === 1) { let q = k + 4; const next = () => { if (q + 8 > k + 4 + l) throw new Broken('directory'); q += 8; return u64(v, q - 8); }; if (size === 0xffffffff) size = next(); if (packed === 0xffffffff) packed = next(); if (from === 0xffffffff) from = next(); }
      k += 4 + l;
    }
    /* a name with a way out, or not the plain one the format uses, is refused whoever would read it next */
    if (!name || /[\\:\u0000-\u001f]/.test(name) || name.startsWith('/') || name.split('/').some(p => p === '..' || p === '.')) throw new Broken('name', name);
    if (out.has(name)) throw new Broken('twice', name);
    if (method === 0 ? packed !== size : size > packed * 1032 + 1024) throw new Broken('bomb', name);
    if (from + 30 + n + packed > at) throw new Broken('directory', name);
    out.set(name, { name, method, crc: v.getUint32(o + 16, true), packed, size, at: from });
    o += 46 + n + x + c;
  }
  if (o !== len) throw new Broken('directory');
  /* no two parts may share bytes: a small file that unpacks to a huge one is made that way */
  const order = [...out.values()].sort((p, q) => p.at - q.at);
  const long = new TextEncoder();
  for (const [i, e] of order.entries()) {
    /* (its header takes at least its name too; what else is in the header is only known when it is read: dataAt) */
    e.until = order[i + 1]?.at ?? at;
    if (e.at + 30 + long.encode(e.name).length + e.packed > e.until) throw new Broken('overlap', order[i + 1]?.name ?? e.name);
  }
  return out;
}

/** Where a part's bytes begin (its own header read and found to be the same part). */
export async function dataAt(s: Source, e: Entry): Promise<number> {
  const name = new TextEncoder().encode(e.name), h = await s.read(e.at, 30 + name.length), v = dv(h);
  if (h.length < 30 + name.length || v.getUint32(0, true) !== 0x04034b50 || v.getUint16(8, true) !== e.method || v.getUint16(26, true) !== name.length || !name.every((x, i) => h[30 + i] === x)) throw new Broken('header', e.name);
  const from = e.at + 30 + name.length + v.getUint16(28, true);
  if (e.until !== undefined && from + e.packed > e.until) throw new Broken('overlap', e.name);
  return from;
}

/** A part's contents, a piece at a time; never more than the directory said, and (`crc`) what its checksum says. Parts
 *  kept under their SHA-256 are compared with that instead. */
export async function* pieces(s: Source, e: Entry, crc = true, step = 1 << 20): AsyncGenerator<Uint8Array> {
  const from = await dataAt(s, e);
  let got = 0, out: Uint8Array[] = [], sum = 0xffffffff;
  const inf = e.method === 8 ? new Inflate(d => { got += d.length; if (got > e.size) throw new Broken('bomb', e.name); if (d.length) out.push(d); }) : null;
  for (let i = 0; i < e.packed || (inf && i === 0); i += step) {
    const b = await s.read(from + i, Math.min(step, e.packed - i));
    if (b.length !== Math.min(step, e.packed - i)) throw new Broken('short', e.name);
    if (!inf) { got += b.length; if (crc) sum = crcOn(sum, b); yield b; continue; }
    try { inf.push(b, i + step >= e.packed); } catch (x) { throw x instanceof Broken ? x : new Broken('damaged', e.name); }
    const now = out; out = []; for (const d of now) { if (crc) sum = crcOn(sum, d); yield d; }
  }
  if (got !== e.size || (crc && ((sum ^ 0xffffffff) >>> 0) !== e.crc)) throw new Broken('damaged', e.name);
}
/** A part whole. */
export async function readEntry(s: Source, e: Entry, crc = true): Promise<Uint8Array> {
  const out = new Uint8Array(e.size); let i = 0;
  for await (const p of pieces(s, e, crc)) { out.set(p, i); i += p.length; }
  return out;
}

const CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crcOn = (c: number, b: Uint8Array) => { for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return c; };
export const crc32 = (b: Uint8Array) => (crcOn(0xffffffff, b) ^ 0xffffffff) >>> 0;

/** Where a file being made goes. `copy`: bytes taken as they are from the file it is made from. */
export interface Sink { write(b: Uint8Array): Promise<void>; copy(at: number, len: number): Promise<void> }
/* (packed already: packing again takes time and gains nothing) */
const PACKED = /^(image\/(?!svg|bmp|x-icon)|video\/|audio\/|font\/woff|application\/(zip|gzip|pdf))/;

/** Writes a ZIP from start to end; parts of another one are carried over without being unpacked. */
export class ZipWriter {
  private at = 0; private list: { name: Uint8Array; e: Entry }[] = [];
  /* parts are dated alike (1 January 1980): the same website always makes the same file */
  constructor(private out: Sink, private from?: Source) {}
  private async put(b: Uint8Array) { await this.out.write(b); this.at += b.length; }
  private header(sig: number, name: Uint8Array, e: Entry, central: boolean): Uint8Array {
    const big = [e.size, e.packed, ...(central ? [e.at] : [])].some(n => n >= 0xffffffff), extra = big ? 4 + (central ? 24 : 16) : 0;
    const b = new Uint8Array((central ? 46 : 30) + name.length + extra), v = dv(b), o = central ? 2 : 0, f = (n: number) => (big ? 0xffffffff : n);
    v.setUint32(0, sig, true); if (central) v.setUint16(4, 45, true);
    v.setUint16(4 + o, big ? 45 : 20, true); v.setUint16(6 + o, 0x800, true); v.setUint16(8 + o, e.method, true); v.setUint16(12 + o, 0x21, true);
    v.setUint32(14 + o, e.crc, true); v.setUint32(18 + o, f(e.packed), true); v.setUint32(22 + o, f(e.size), true); v.setUint16(26 + o, name.length, true); v.setUint16(28 + o, extra, true);
    if (central) v.setUint32(42, f(e.at), true);
    b.set(name, central ? 46 : 30);
    if (big) { let q = (central ? 46 : 30) + name.length; v.setUint16(q, 1, true); v.setUint16(q + 2, extra - 4, true); q += 4; for (const n of [e.size, e.packed, ...(central ? [e.at] : [])]) { v.setUint32(q, n % 2 ** 32, true); v.setUint32(q + 4, Math.floor(n / 2 ** 32), true); q += 8; } }
    return b;
  }
  async add(name: string, bytes: Uint8Array, type = '', pack = !PACKED.test(type)) {
    const small = pack && bytes.length ? deflateSync(bytes, { level: 6 }) : bytes, use = small.length < bytes.length, data = use ? small : bytes;
    const n = new TextEncoder().encode(name), e: Entry = { name, method: use ? 8 : 0, crc: crc32(bytes), packed: data.length, size: bytes.length, at: this.at };
    await this.put(this.header(0x04034b50, n, e, false)); await this.put(data); this.list.push({ name: n, e });
  }
  async carry(name: string, was: Entry) {
    const from = await dataAt(this.from!, was), n = new TextEncoder().encode(name), e = { ...was, name, at: this.at, until: undefined };
    await this.put(this.header(0x04034b50, n, e, false));
    await this.out.copy(from, was.packed); this.at += was.packed; this.list.push({ name: n, e });
  }
  async end() {
    const at = this.at; for (const { name, e } of this.list) await this.put(this.header(0x02014b50, name, e, true));
    const len = this.at - at, n = this.list.length, big = n >= 0xffff || at >= 0xffffffff || len >= 0xffffffff;
    if (big) {
      const z = new Uint8Array(76), v = dv(z), put64 = (o: number, x: number) => { v.setUint32(o, x % 2 ** 32, true); v.setUint32(o + 4, Math.floor(x / 2 ** 32), true); };
      v.setUint32(0, 0x06064b50, true); put64(4, 44); v.setUint16(12, 45, true); v.setUint16(14, 45, true); put64(24, n); put64(32, n); put64(40, len); put64(48, at);
      v.setUint32(56, 0x07064b50, true); put64(64, this.at); v.setUint32(72, 1, true);
      await this.put(z);
    }
    const b = new Uint8Array(22), v = dv(b);
    v.setUint32(0, 0x06054b50, true); for (const o of [8, 10]) v.setUint16(o, big ? 0xffff : n, true); v.setUint32(12, big ? 0xffffffff : len, true); v.setUint32(16, big ? 0xffffffff : at, true);
    await this.put(b);
  }
}
