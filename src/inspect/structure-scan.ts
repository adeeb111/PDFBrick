import { Unzlib } from 'fflate';

/* What a PDF's own bytes say that a parsed document no longer does: its version line, how many times it was saved
   (the chain of cross-reference sections, each save adding one), objects a later save deleted or changed, the
   streams that pack other objects, and the hint stream of a file made for fast web viewing (linearized). Read only. */

export interface Scan {
  version: string;
  saves: number;
  /* object and cross-reference streams: pdf-lib unpacks them and does not keep them */
  packed: { n: number; g: number; kind: 'ObjStm' | 'XRef' }[];
  /* "n g" of objects a later save deleted, and of those a later save wrote again */
  freed: Set<string>;
  replaced: Set<string>;
  /* earlier versions of changed objects still in the file */
  earlier: number;
  /* "n g" of a linearized file's hint streams (found by their place in the file, not by a reference) */
  hints: Set<string>;
  /* where each earlier save ends: the file cut there is that version, as it was then (oldest first) */
  versions: number[];
}

/* the entries of a cross-reference stream: free (type 0) or not, by object number; none when it cannot be read */
function xrefStream(bytes: Uint8Array, text: string, off: number): Map<number, { f: boolean; g: number }> {
  const out = new Map<number, { f: boolean; g: number }>();
  try {
    const start = text.indexOf('stream', off), dict = text.slice(off, start);
    const W = /\/W\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s*\]/.exec(dict)?.slice(1).map(Number);
    if (!W || start < 0 || W.some(w => w > 8)) return out;
    const size = +(/\/Size\s+(\d+)/.exec(dict)?.[1] ?? 0);
    const index = (/\/Index\s*\[([\d\s]+)\]/.exec(dict)?.[1].trim().split(/\s+/).map(Number)) ?? [0, size];
    let from = start + 6; if (text[from] === '\r') from++; if (text[from] === '\n') from++;
    const len = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict)?.[1], to = len ? from + +len : text.indexOf('endstream', from);
    let data = bytes.subarray(from, to);
    if (/\/Filter\s*(?:\[\s*)?\/FlateDecode/.test(dict)) data = unpack(data);
    const row = W[0] + W[1] + W[2], pred = +(/\/Predictor\s+(\d+)/.exec(dict)?.[1] ?? 1);
    if (pred >= 10) data = unPng(data, +(/\/Columns\s+(\d+)/.exec(dict)?.[1] ?? row));
    const num = (p: number, w: number) => { let v = 0; for (let i = 0; i < w; i++) v = v * 256 + data[p + i]; return v; };
    let p = 0;
    for (let k = 0; k + 1 < index.length; k += 2) for (let n = index[k], e = 0; e < index[k + 1] && p + row <= data.length; e++, n++, p += row) {
      const type = W[0] ? num(p, W[0]) : 1;
      out.set(n, { f: type === 0, g: type === 0 ? num(p + W[0] + W[1], W[2]) : 0 });
    }
  } catch { out.clear(); }
  return out;
}

/* zlib data unpacked, stopped at 8 MB (a cross-reference stream is far smaller; a file made to burst is not) */
function unpack(d: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = []; let n = 0;
  const z = new Unzlib(c => { if (n < 8 << 20) { parts.push(c); n += c.length; } });
  for (let i = 0; i < d.length && n < 8 << 20; i += 16384) z.push(d.subarray(i, i + 16384), i + 16384 >= d.length);
  const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/* PNG row filters undone, one byte to a pixel (as cross-reference streams use them) */
function unPng(d: Uint8Array, cols: number): Uint8Array {
  const rows = Math.floor(d.length / (cols + 1)), out = new Uint8Array(rows * cols);
  for (let r = 0; r < rows; r++) {
    const f = d[r * (cols + 1)];
    for (let c = 0; c < cols; c++) {
      const x = d[r * (cols + 1) + 1 + c], a = c ? out[r * cols + c - 1] : 0, b = r ? out[(r - 1) * cols + c] : 0, ab = c && r ? out[(r - 1) * cols + c - 1] : 0;
      const pa = Math.abs(b - ab), pb = Math.abs(a - ab), pc = Math.abs(a + b - 2 * ab);
      out[r * cols + c] = (x + (f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : ab) : 0)) & 255;
    }
  }
  return out;
}

/** When one save was made, from the date written in it (the bytes from the save before it to its own end); null when it
 *  has none that can be read without unpacking. */
export function savedAt(bytes: Uint8Array, from: number, to: number): Date | null {
  const text = new TextDecoder('latin1').decode(bytes.subarray(from, to));
  const last = (re: RegExp) => { let got: RegExpExecArray | null = null; for (let m = re.exec(text); m; m = re.exec(text)) got = m; return got; };
  const d = last(/\/ModDate\s*\(D:(\d{4})(\d\d)(\d\d)(\d\d)?(\d\d)?(\d\d)?(?:(Z)|([+-]\d\d)'?(\d\d)?)?/g);
  const x = d ? null : last(/<xmp:(?:ModifyDate|MetadataDate)>([^<]{10,40})</g);
  const at = d ? new Date(`${d[1]}-${d[2]}-${d[3]}T${d[4] ?? '00'}:${d[5] ?? '00'}:${d[6] ?? '00'}${d[7] ? 'Z' : d[8] ? `${d[8]}:${d[9] ?? '00'}` : ''}`) : x ? new Date(x[1]) : null;
  return at && Number.isFinite(at.getTime()) ? at : null;
}

export function scanFile(bytes: Uint8Array): Scan {
  const text = new TextDecoder('latin1').decode(bytes);
  const version = /%PDF-(\d\.\d)/.exec(text.slice(0, 1024))?.[1] ?? '';
  /* every object written in the file, with where it starts; a stream's content is skipped (it can hold text that
     looks like an object's start) */
  const heads = new Map<string, number[]>(), at = new Map<number, string>(), packed: Scan['packed'] = [];
  const re = /(?:^|[\s>\]])(\d{1,10})\s+(\d{1,5})\s+obj\b/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const key = `${+m[1]} ${+m[2]}`, off = m.index + (/^\d/.test(m[0]) ? 0 : 1);
    heads.set(key, [...(heads.get(key) ?? []), off]); at.set(off, key);
    const end = text.indexOf('endobj', off), body = text.slice(off, end < 0 ? off + 700 : Math.min(end, off + 4096));
    const kind = /\/Type\s*\/(ObjStm|XRef)\b/.exec(body.split(/\bstream\b/)[0])?.[1];
    if (kind && !packed.some(p => `${p.n} ${p.g}` === key)) packed.push({ n: +m[1], g: +m[2], kind: kind as 'ObjStm' | 'XRef' });
    if (end > 0) re.lastIndex = end + 6;
  }
  /* the cross-reference sections, newest first, by startxref and each one's /Prev */
  const sections: { table: boolean; at: number }[] = [];
  /* the last complete save (anything after it, padding or a save cut short, is not one) */
  const ends = [...text.matchAll(/startxref\s+(\d+)\s*%%EOF/g)].filter(m => { const o = +m[1]; return o > 0 && o < text.length && (text.startsWith('xref', o) || /^\d+\s+\d+\s+obj\b/.test(text.slice(o, o + 40))); });
  let off = ends.length ? +ends[ends.length - 1][1] : NaN;
  const seen = new Set<number>();
  while (Number.isFinite(off) && off > 0 && off < text.length && !seen.has(off) && sections.length < 500) {
    seen.add(off);
    const table = text.startsWith('xref', off);
    sections.push({ table, at: off });
    const end = table ? text.indexOf('trailer', off) : off;
    if (end < 0) break;
    const dict = text.slice(end, end + 4096).split(table ? 'startxref' : /\bstream\b/)[0];
    off = +(/\/Prev\s+(\d+)/.exec(dict)?.[1] ?? NaN);
  }
  const head = text.slice(0, 2048), linear = /\/Linearized\b/.test(head);
  /* a linearized file's first-page section points back to the main one: one save, two sections */
  const saves = Math.max(1, sections.length - (linear && sections.length >= 2 ? 1 : 0)) || 1;
  /* deleted objects: the newest section's word on each number wins (classic tables and cross-reference streams) */
  const last = new Map<number, { f: boolean; g: number }>();
  for (const s of [...sections].reverse()) {
    if (s.table) {
      const body = text.slice(s.at + 4, text.indexOf('trailer', s.at));
      let n = 0;
      for (const m of body.matchAll(/(\d+)\s+(\d+)\s*[\r\n]+|(\d{10})\s(\d{5})\s([nf])/g)) {
        if (m[1] !== undefined) { n = +m[1]; continue; }
        last.set(n, { f: m[5] === 'f', g: +m[4] }); n++;
      }
    } else for (const [n, e] of xrefStream(bytes, text, s.at)) last.set(n, e);
  }
  const freed = new Set<string>(), replaced = new Set<string>();
  let earlier = 0;
  for (const [key, offs] of heads) {
    const [n] = key.split(' ').map(Number), l = last.get(n);
    if (l?.f && n !== 0) freed.add(key);
    if (offs.length > 1) { replaced.add(key); earlier += offs.length - 1; }
  }
  /* (one packed in an object stream has no start of its own in the file: its number and the generation before) */
  for (const [n, l] of last) if (l.f && n !== 0 && ![...heads.keys()].some(k => k.startsWith(`${n} `))) freed.add(`${n} ${Math.max(0, l.g - 1)}`);
  const hints = new Set<string>();
  const h = /\/H\s*\[\s*(\d+)/.exec(head)?.[1];
  if (linear && h) { const k = at.get(+h); if (k) hints.add(k); }
  /* each save ends with startxref, its section's place and %%EOF; one whose section is in the chain is a version
     (a linearized file's first-page section, which points at 0, is not) */
  const chain = new Set(sections.map(x => x.at)), versions: number[] = [];
  let first = linear && sections.length >= 2;
  /* (a repaired file's chain can be broken: a save whose own section is where it says is one too) */
  const real = (o: number, before: number) => o > 0 && o < before && (text.startsWith('xref', o) || /^\d+\s+\d+\s+obj\b/.test(text.slice(o, o + 40)));
  for (const m of text.matchAll(/startxref\s+(\d+)\s+%%EOF(?:[ \t]*(?:\r\n|\r|\n))?/g)) {
    const end = m.index! + m[0].length;
    if (first) { first = false; continue; }
    if (+m[1] > 0 && (chain.has(+m[1]) || real(+m[1], m.index!)) && /[^\s\0]/.test(text.slice(end))) versions.push(end);
  }
  return { version, saves, packed, freed, replaced, earlier, hints, versions };
}
