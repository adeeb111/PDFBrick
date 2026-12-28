// A binary Word file (.doc) cannot be cleaned before Office converts it, and Word fetches the template it names when
// it opens it: a template on a network share makes Windows send the person's sign-in (round 3, T27-3). So the
// template's path is read from the file (the compound file's WordDocument and table streams, the FIB, then the
// SttbfAssoc list) and a file whose template is on another computer or a website is refused. A file whose structure
// cannot be read is refused too.
// A binary PowerPoint file (.ppt, .pps) cannot be cleaned either, and LibreOffice draws a picture linked from another
// computer or a website, fetching it, where Microsoft Office is not installed (round 3, T27-2). So its records are read
// (the PowerPoint Document stream, every record, with what its edits and persist directories point to checked to be one
// of them) and a file with a picture, sound, video or object linked from elsewhere is refused; hyperlinks, which
// nothing fetches when converting, are not. Other compound files (.xls) are passed on as they were.

/** Why a compound file was refused: its template is elsewhere, it links a picture or object from elsewhere, or it
 *  could not be read. */
export class DocRefused extends Error {
  constructor(readonly why: 'remote' | 'linked' | 'unreadable') { super(why); }
}

const FREE = 0xffffffff, END = 0xfffffffe;
const bad = () => new DocRefused('unreadable');

/** Streams a binary Office file is read from: Word's, and PowerPoint's (T27-2). */
const WANTED = ['WordDocument', '0Table', '1Table', 'PowerPoint Document', 'Current User'];

/** The streams of a compound file stored directly in its root, by name (as WANTED spells it: names in a compound
 *  file are compared without case, so Word opens a stream called WORDDOCUMENT as its WordDocument). */
export function rootStreams(b: Uint8Array, wanted: string[] = WANTED): Map<string, Uint8Array> { return compound(b).streams(wanted); }
/** The names of the streams and folders a compound file has in its root: what kind of file it is, and whether it carries
 *  macros (kit/src/identify.ts). What lies deeper belongs to files put into it. */
export function compoundNames(b: Uint8Array): string[] { return compound(b).names(); }

function compound(b: Uint8Array): { streams(wanted: string[]): Map<string, Uint8Array>; names(): string[] } {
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
  // the root's children are a tree of siblings; only streams directly in the root are what Word reads
  const children = () => {
    const todo = [root.child], seen = new Set<number>(), out: ReturnType<typeof entry>[] = [];
    while (todo.length) {
      const i = todo.pop()!;
      if (i === FREE || seen.has(i)) continue;
      if (seen.size > 100000) throw bad();
      seen.add(i);
      const e = entry(i);
      todo.push(e.left, e.right); out.push(e);
    }
    return out;
  };
  const names = () => children().map(e => e.name);
  const streams = (wanted: string[]) => {
    const out = new Map<string, Uint8Array>();
    for (const e of children()) {
      const name = wanted.find(w => w.toUpperCase() === e.name.toUpperCase());
      if (e.type !== 2 || !name) continue;
      /* (two streams of one name, told apart only by case: which one Office opens is not known) */
      if (out.has(name)) throw bad();
      out.set(name, e.size < cutoff ? chain(e.start, e.size, 64, miniNext, miniSector) : big(e.start, e.size));
    }
    return out;
  };
  return { streams, names };
}

/** Whether a template path is on another computer or a website: a network share (\\server\share, //server, an
 *  NT path \??\UNC\…) or any address with a scheme (https:, file:, …); a drive letter (C:) is this PC. Spaces,
 *  control characters and quotes before it are passed over. */
export function elsewhere(path: string): boolean {
  const p = path.replace(/^[\s\0-\x1f"'\u201c\u201d]+/, '');
  return /^[\\/]{2}/.test(p) || /^\\\?\?\\/.test(p) || /^[a-z][a-z0-9+.-]+:/i.test(p);
}

/** The template a binary Word file names (empty when none), or undefined when the file is not a Word file. Throws
 *  DocRefused('unreadable') when it is one but cannot be read; an encrypted file gives '' (Word cannot open it, nor
 *  read its template, without the password). */
export function docTemplate(b: Uint8Array): string | undefined {
  try { return readTemplate(rootStreams(b)); } catch (e) { throw e instanceof DocRefused ? e : bad(); }
}

function readTemplate(streams: Map<string, Uint8Array>): string | undefined {
  const wd = streams.get('WordDocument');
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

/* ---------- PowerPoint 97 to 2003 (MS-PPT, with its drawings in MS-ODRAW) ---------- */

const EX_OBJ_LIST = 0x0409, EX_HYPERLINK = 0x0fd7, EX_OLE_LINK = 0x0fce, CSTRING = 0x0fba;
const USER_EDIT = 0x0ff5, PERSIST_DIR = 0x1772, BSE = 0xf007, FOPT = [0xf00b, 0xf121, 0xf122];
const ENCRYPTED = 0xf3d1c4df;

/** A record's or a complex drawing property's text (UTF-16, up to its end or a 0), control characters before it
 *  passed over, when the rest is printable: a picture's file name, for one. */
function propText(b: Uint8Array): string | undefined {
  let text = '';
  for (let k = 0; k + 1 < b.length; k += 2) {
    const c = b[k] | (b[k + 1] << 8);
    if (!c) break;
    if (c < 0x20 && !text) continue;
    if (c < 0x20 || c >= 0xfff0) return undefined;
    text += String.fromCharCode(c);
  }
  return text;
}

/** Whether a complex drawing property is an array (points, colours, …): a count, room for that many, the size of one
 *  element (2, 4, 8, or 0xFFF0 for 4) and that many elements; its data is numbers, not a name. */
function isArray(b: Uint8Array): boolean {
  if (b.length < 6) return false;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const n = v.getUint16(0, true), cb = v.getUint16(4, true), each = cb === 0xfff0 ? 4 : cb;
  return [2, 4, 8].includes(each) && n <= v.getUint16(2, true) && (6 + n * each === b.length || n * each === b.length);
}

/** The complex parts of a property table (OfficeArtFOPT): each property with its data, in order. */
function complexParts(d: Uint8Array, count: number): Uint8Array[] {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  if (6 * count > d.length) throw bad();
  const out: Uint8Array[] = [];
  let o = 6 * count;
  for (let k = 0; k < count; k++) {
    const id = v.getUint16(6 * k, true), op = v.getUint32(6 * k + 2, true);
    if (!(id & 0x8000) || id & 0x4000) continue;
    let n = op;
    /* an array's length may leave out its 6-byte header (written so by some programs, read so by Office) */
    if (o + 6 <= d.length) {
      const nElems = v.getUint16(o, true), nAlloc = v.getUint16(o + 2, true), cb = v.getUint16(o + 4, true);
      const each = cb === 0xfff0 ? 4 : cb;
      if ([2, 4, 8].includes(each) && nElems <= nAlloc && nElems * each === op && o + op + 6 <= d.length) n = op + 6;
    }
    if (o + n > d.length) throw bad();
    out.push(d.subarray(o, o + n)); o += n;
  }
  /* (lengths that do not add up: the complex part is cut at every 0, so no name in it is missed) */
  if (o !== d.length) {
    const cut: Uint8Array[] = [];
    let a = 6 * count;
    for (let k = a; k + 1 < d.length; k += 2) if (!d[k] && !d[k + 1]) { if (k > a) cut.push(d.subarray(a, k)); a = k + 2; }
    if (a < d.length) cut.push(d.subarray(a));
    return cut;
  }
  return out;
}

/** Whether a PowerPoint Document stream links a picture, sound, video or object from elsewhere. Throws
 *  DocRefused('unreadable') when its records cannot all be read. */
function pptLinked(s: Uint8Array, current: Uint8Array | undefined): boolean {
  const v = new DataView(s.buffer, s.byteOffset, s.byteLength);
  /* an encrypted file (also one with PowerPoint's built-in password, which opens without asking) cannot be read here */
  if (current && current.length >= 20 && new DataView(current.buffer, current.byteOffset).getUint32(12, true) === ENCRYPTED) throw bad();
  const tops = new Map<number, number>();
  let linked = false, records = 0;
  const walk = (from: number, to: number, depth: number, inObjects: boolean, inHyperlink: boolean, top: boolean) => {
    if (depth > 64) throw bad();
    let o = from;
    while (o < to) {
      /* zeros to the end of the stream (padding) end it */
      if (top && s.subarray(o, to).every(x => x === 0)) return;
      if (o + 8 > to || ++records > 2_000_000) throw bad();
      const verInst = v.getUint16(o, true), type = v.getUint16(o + 2, true), len = v.getUint32(o + 4, true);
      if (len > to - o - 8) throw bad();
      const body = s.subarray(o + 8, o + 8 + len);
      if (top) tops.set(o, type);
      if (type === EX_OLE_LINK) linked = true;
      if ((verInst & 0xf) === 0xf) walk(o + 8, o + 8 + len, depth + 1, inObjects || type === EX_OBJ_LIST, inHyperlink || type === EX_HYPERLINK, false);
      else if (type === CSTRING && inObjects && !inHyperlink) { const t = propText(body); if (t && elsewhere(t)) linked = true; }
      else if (FOPT.includes(type)) { for (const part of complexParts(body, verInst >> 4)) { const t = isArray(part) ? undefined : propText(part); if (t && elsewhere(t)) linked = true; } }
      else if (type === BSE && len >= 36) { const n = body[33]; if (36 + n > len) throw bad(); const t = propText(body.subarray(36, 36 + n)); if (t && elsewhere(t)) linked = true; }
      o += 8 + len;
    }
  };
  walk(0, s.length, 0, false, false, true);
  /* everything PowerPoint and LibreOffice find through the edits' persist directories must be a record read above,
     never something inside another record's data */
  const at = (o: number, type: number) => { if (tops.get(o) !== type) throw bad(); return o; };
  for (const [o, type] of tops) {
    if (type !== PERSIST_DIR) continue;
    const len = v.getUint32(o + 4, true);
    for (let k = o + 8; k < o + 8 + len;) {
      if (k + 4 > o + 8 + len) throw bad();
      const n = v.getUint32(k, true) >>> 20; k += 4;
      if (k + 4 * n > o + 8 + len) throw bad();
      for (let j = 0; j < n; j++, k += 4) if (!tops.has(v.getUint32(k, true))) throw bad();
    }
  }
  if (current && current.length >= 20) {
    const seen = new Set<number>();
    for (let e = new DataView(current.buffer, current.byteOffset).getUint32(16, true); ; ) {
      if (seen.has(e) || seen.size > 10000) throw bad();
      seen.add(at(e, USER_EDIT));
      if (v.getUint32(e + 4, true) < 0x1c) throw bad();
      at(v.getUint32(e + 20, true), PERSIST_DIR);
      const last = v.getUint32(e + 16, true);
      if (!last) break;
      e = last;
    }
  }
  return linked;
}

/** Throws DocRefused when a compound file is a Word file whose template is elsewhere, a PowerPoint file with a
 *  picture, sound, video or object linked from elsewhere, or either of these and cannot be read. */
export function checkBinaryDoc(b: Uint8Array): Uint8Array {
  let linked: boolean;
  try {
    const streams = rootStreams(b), ppt = streams.get('PowerPoint Document');
    const tpl = readTemplate(streams);
    if (tpl && elsewhere(tpl)) throw new DocRefused('remote');
    linked = !!ppt && pptLinked(ppt, streams.get('Current User'));
  } catch (e) { throw e instanceof DocRefused ? e : bad(); }
  if (linked) throw new DocRefused('linked');
  return b;
}
