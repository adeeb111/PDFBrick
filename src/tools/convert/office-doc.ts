// A binary Word file (.doc) cannot be cleaned before Office converts it, and Word fetches the template it names when
// it opens it: a template on a network share makes Windows send the person's sign-in (round 3, T27-3). So the
// template's path is read from the file (the compound file's WordDocument and table streams, the FIB, then the
// SttbfAssoc list) and a file whose template is on another computer or a website is refused. A file whose structure
// cannot be read is refused too; other compound files (.xls, .ppt) are passed on as they were.

/** Why a compound file was refused: its template is elsewhere, or it could not be read. */
export class DocRefused extends Error {
  constructor(readonly why: 'remote' | 'unreadable') { super(why); }
}

const FREE = 0xffffffff, END = 0xfffffffe;
const bad = () => new DocRefused('unreadable');

/** The streams of a compound file stored directly in its root, by name. */
function rootStreams(b: Uint8Array): Map<string, Uint8Array> {
  if (b.length < 512) throw bad();
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u32 = (o: number) => { if (o < 0 || o + 4 > b.length) throw bad(); return v.getUint32(o, true); };
  const u16 = (o: number) => { if (o < 0 || o + 2 > b.length) throw bad(); return v.getUint16(o, true); };
  const shift = u16(0x1e), miniShift = u16(0x20);
  if ((shift !== 9 && shift !== 12) || miniShift !== 6) throw bad();
  const size = 1 << shift, sectors = Math.floor((b.length - size) / size) + 1;
  const at = (s: number) => (s + 1) * size;
  // the sectors that hold the sector chains: 109 named in the header, the rest in a chain of their own
  const fatSectors: number[] = [];
  const nFat = u32(0x2c);
  if (nFat > sectors) throw bad();
  for (let k = 0; k < 109 && fatSectors.length < nFat; k++) fatSectors.push(u32(0x4c + 4 * k));
  const seenDifat = new Set<number>();
  for (let s = u32(0x44); fatSectors.length < nFat && s !== END && s !== FREE; s = u32(at(s) + size - 4)) {
    if (s >= sectors || seenDifat.has(s)) throw bad();
    seenDifat.add(s);
    for (let k = 0; k < size / 4 - 1 && fatSectors.length < nFat; k++) fatSectors.push(u32(at(s) + 4 * k));
  }
  if (fatSectors.length < nFat) throw bad();
  const next = (s: number) => { const per = size / 4, f = fatSectors[Math.floor(s / per)]; if (f === undefined || f >= sectors) throw bad(); return u32(at(f) + 4 * (s % per)); };
  const chain = (first: number, length: number, unit: number, step: (s: number) => number, read: (s: number) => Uint8Array) => {
    const out = new Uint8Array(length), seen = new Set<number>();
    let s = first, done = 0;
    while (done < length) {
      if (s === END || s === FREE || seen.has(s)) throw bad();
      seen.add(s);
      const part = read(s), n = Math.min(unit, length - done);
      if (part.length < n) throw bad();
      out.set(part.subarray(0, n), done); done += n;
      s = step(s);
    }
    return out;
  };
  const sector = (s: number) => { if (s >= sectors) throw bad(); return b.subarray(at(s), at(s) + size); };
  const big = (first: number, length: number) => { if (length > b.length) throw bad(); return chain(first, length, size, next, sector); };
  // the directory: its chain has no length of its own, so it is followed to its end
  const dir: Uint8Array[] = [], seenDir = new Set<number>();
  for (let s = u32(0x30); s !== END; s = next(s)) {
    if (s >= sectors || seenDir.has(s)) throw bad();
    seenDir.add(s); dir.push(sector(s));
  }
  const entry = (i: number) => {
    const d = dir[Math.floor(i / (size / 128))];
    if (!d) throw bad();
    const o = (i % (size / 128)) * 128, dv = new DataView(d.buffer, d.byteOffset + o, 128);
    let name = '';
    for (let k = 0; k < 64; k += 2) { const c = dv.getUint16(k, true); if (!c) break; name += String.fromCharCode(c); }
    return { name, type: dv.getUint8(66), left: dv.getUint32(68, true), right: dv.getUint32(72, true), child: dv.getUint32(76, true), start: dv.getUint32(116, true), size: dv.getUint32(120, true) };
  };
  const root = entry(0);
  if (root.type !== 5) throw bad();
  const cutoff = u32(0x38);
  let mini: Uint8Array | undefined;
  const miniStream = () => mini ??= root.size ? big(root.start, root.size) : new Uint8Array(0);
  const miniFat = u32(0x3c) === END || u32(0x3c) === FREE ? new Uint8Array(0) : big(u32(0x3c), u32(0x40) * size);
  const miniNext = (s: number) => { if (4 * s + 4 > miniFat.length) throw bad(); return new DataView(miniFat.buffer, miniFat.byteOffset).getUint32(4 * s, true); };
  const miniSector = (s: number) => { const m = miniStream(); if ((s + 1) * 64 > m.length) throw bad(); return m.subarray(s * 64, (s + 1) * 64); };
  const out = new Map<string, Uint8Array>();
  // the root's children are a tree of siblings; only streams directly in the root are what Word reads
  const todo = [root.child], seen = new Set<number>();
  while (todo.length) {
    const i = todo.pop()!;
    if (i === FREE || seen.has(i)) continue;
    if (seen.size > 100000) throw bad();
    seen.add(i);
    const e = entry(i);
    todo.push(e.left, e.right);
    if (e.type !== 2 || !['WordDocument', '0Table', '1Table'].includes(e.name)) continue;
    out.set(e.name, e.size < cutoff ? chain(e.start, e.size, 64, miniNext, miniSector) : big(e.start, e.size));
  }
  return out;
}

/** Whether a template path is on another computer or a website: a network share (\\server\share, //server) or any
 *  address with a scheme (https:, file:, …); a drive letter (C:) is this PC. */
export function elsewhere(path: string): boolean {
  const p = path.replace(/^[\s\0]+/, '');
  return /^[\\/]{2}/.test(p) || /^[a-z][a-z0-9+.-]+:/i.test(p);
}

/** The template a binary Word file names (empty when none), or undefined when the file is not a Word file. Throws
 *  DocRefused('unreadable') when it is one but cannot be read; an encrypted file gives '' (Word cannot open it, nor
 *  read its template, without the password). */
export function docTemplate(b: Uint8Array): string | undefined {
  try { return readTemplate(b); } catch (e) { throw e instanceof DocRefused ? e : bad(); }
}

function readTemplate(b: Uint8Array): string | undefined {
  const streams = rootStreams(b), wd = streams.get('WordDocument');
  if (!wd) return undefined;
  if (wd.length < 0x1a2) throw bad();
  const v = new DataView(wd.buffer, wd.byteOffset, wd.byteLength);
  if (v.getUint16(0, true) !== 0xa5ec) throw bad();
  const flags = v.getUint16(0x0a, true);
  if (flags & 0x0100) return '';
  // Word 97 and later: 14 two-byte and 22 four-byte values, then the offsets and lengths; older layouts are not read
  if (v.getUint16(0x20, true) !== 14 || v.getUint16(0x3e, true) !== 22 || v.getUint16(0x98, true) < 33) throw bad();
  const fc = v.getUint32(0x19a, true), lcb = v.getUint32(0x19e, true);
  if (!lcb) return '';
  const table = streams.get(flags & 0x0200 ? '1Table' : '0Table');
  if (!table || fc + lcb > table.length || lcb < 4) throw bad();
  const s = new DataView(table.buffer, table.byteOffset + fc, lcb);
  const wide = s.getUint16(0, true) === 0xffff;
  let o = wide ? 2 : 0;
  const count = s.getUint16(o, true); o += 2;
  if (o + 2 > lcb) throw bad();
  const extra = s.getUint16(o, true); o += 2;
  // the second string is the attached template
  for (let k = 0; k < Math.min(count, 2); k++) {
    let text = '';
    if (wide) {
      if (o + 2 > lcb) throw bad();
      const n = s.getUint16(o, true); o += 2;
      if (o + 2 * n > lcb) throw bad();
      for (let c = 0; c < n; c++) text += String.fromCharCode(s.getUint16(o + 2 * c, true));
      o += 2 * n;
    } else {
      if (o + 1 > lcb) throw bad();
      const n = s.getUint8(o); o += 1;
      if (o + n > lcb) throw bad();
      for (let c = 0; c < n; c++) text += String.fromCharCode(s.getUint8(o + c));
      o += n;
    }
    o += extra;
    if (k === 1) return text;
  }
  return '';
}

/** Throws DocRefused when a compound file is a Word file whose template is elsewhere, or cannot be read. */
export function checkBinaryDoc(b: Uint8Array): Uint8Array {
  const tpl = docTemplate(b);
  if (tpl && elsewhere(tpl)) throw new DocRefused('remote');
  return b;
}
