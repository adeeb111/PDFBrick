// A stream's content decoded with a ceiling, for every engine that only looks at a PDF (Structure, Preflight, the
// detective, XFA forms): a small file can unpack to gigabytes, and these must never try to.
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, decodePDFRawStream, type PDFStream } from 'pdf-lib';
import { Inflate, Unzlib } from 'fflate';
import { t } from '../i18n/i18n';

/** What a stream made in this session holds, unpacked: one pdf-lib packs as it writes (a box drawn over a mark) gives
 *  its packed bytes from getContents, which read as content are noise (and once kept a page's scan from ending). */
export const plainContents = (v: PDFStream): Uint8Array => { const u = v as unknown as { getUnencodedContents?(): Uint8Array; getContents(): Uint8Array }; return u.getUnencodedContents ? u.getUnencodedContents() : u.getContents(); };

/** The filters a stream is packed with, in order ("/FlateDecode"). */
export function filtersOf(o: PDFRawStream): string[] {
  const f = o.dict.lookup(PDFName.of('Filter'));
  return f instanceof PDFArray ? f.asArray().map(x => x.toString()) : f ? [f.toString()] : [];
}

/** Whether Flate's output is changed again after unpacking (a PNG-style predictor), which only the full decoder does. */
function predicted(o: PDFRawStream): boolean {
  let p = o.dict.lookup(PDFName.of('DecodeParms'));
  if (p instanceof PDFArray) p = p.lookup(0);
  const n = p instanceof PDFDict ? p.lookup(PDFName.of('Predictor')) : undefined;
  return n instanceof PDFNumber && n.asNumber() > 1;
}

/** A stream's whole content, for an engine that must read all of it: a Flate stream that would unpack past `cap` throws
 *  instead of filling the memory. (A chain of filters is unpacked as it is.) */
export function decodeWhole(o: PDFRawStream, cap = 512 << 20): Uint8Array {
  const f = filtersOf(o);
  if (f.length !== 1 || f[0] !== '/FlateDecode') {
    /* other filters and chains (LZW can grow four thousand times) are read a slice at a time and stopped past the cap;
       then what was read is handed out whole */
    const s = decodePDFRawStream(o);
    let n = 0;
    for (let b = s.getBytes(1 << 20); b.length; b = s.getBytes(1 << 20)) { n += b.length; if (n > cap) throw new Error(t('too large to unpack here')); }
    if (!n) return new Uint8Array(0);
    s.reset();
    return s.getBytes(n) as Uint8Array;
  }
  /* (Flate grows at most 1,032 times: a small stream needs no counting first) */
  if (o.contents.length * 1032 > cap && decodeCapped(o, cap, true).cut) throw new Error(t('too large to unpack here'));
  return decodePDFRawStream(o).decode();
}

/** A stream's content, at most `cap` bytes, and whether it was cut there. Flate by itself is unpacked a slice at a time
 *  and stopped at the cap; other filters only for a stream small enough that its worst case stays small (else it
 *  throws, as a stream that cannot be read does). `asPacked` takes Flate's output as it is, before a predictor (for
 *  showing a stream; `unpredicted` then says so). */
export function decodeCapped(o: PDFRawStream, cap: number, asPacked = false): { bytes: Uint8Array; cut: boolean; unpredicted?: boolean } {
  const raw = o.contents, filters = filtersOf(o);
  if (cap <= 0) return { bytes: new Uint8Array(0), cut: true };
  if (!filters.length) return { bytes: raw.length > cap ? raw.subarray(0, cap) : raw, cut: raw.length > cap };
  const pred = filters.length === 1 && predicted(o);
  if (filters.length === 1 && filters[0] === '/FlateDecode' && (!pred || asPacked)) {
    const parts: Uint8Array[] = []; let n = 0, cut = false;
    /* PDF's Flate has the zlib wrapper; a few makers leave it out */
    const Kind = raw.length > 1 && (raw[0] & 0x0F) === 8 && ((raw[0] << 8) | raw[1]) % 31 === 0 ? Unzlib : Inflate;
    /* (cut only when something was left out: a stream that fills the cap exactly was read whole) */
    const inf = new Kind((chunk: Uint8Array) => {
      if (cut || !chunk.length) return;
      const room = cap - n;
      if (chunk.length > room) { cut = true; if (room > 0) parts.push(chunk.subarray(0, room)); n = cap; } else { parts.push(chunk); n += chunk.length; }
    });
    /* fed in slices so a bomb stops early */
    for (let i = 0; i < raw.length && !cut; i += 16384) inf.push(raw.subarray(i, i + 16384), i + 16384 >= raw.length);
    const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
    return { bytes: out, cut, unpredicted: pred || undefined };
  }
  /* other filters and chains are unpacked whole, so only a stream whose worst case stays near the cap: LZW can grow a
     thousand times and more, Flate a thousand times, the others a hundred at most; two in a row grow one after the other */
  const grows = Math.max(100, filters.reduce((n, f) => n * (f === '/LZWDecode' ? 4096 : f === '/FlateDecode' ? 1032 : f === '/RunLengthDecode' ? 64 : 1), 1));
  if (raw.length * grows > Math.max(cap, 16 << 20)) throw new Error(t('too large to unpack here'));
  const all = decodePDFRawStream(o).decode();
  return { bytes: all.length > cap ? all.subarray(0, cap) : all, cut: all.length > cap };
}

/** A stream's predictor and the shape it works on, from its DecodeParms (the defaults the PDF standard gives where a
 *  key is missing): predictor 1 is none. */
export function predictorOf(o: PDFRawStream): { predictor: number; colors: number; bpc: number; columns: number } {
  let p = o.dict.lookup(PDFName.of('DecodeParms'));
  if (p instanceof PDFArray) p = p.lookup(p.size() - 1);
  const num = (k: string, d: number) => { const v = p instanceof PDFDict ? p.lookup(PDFName.of(k)) : undefined; return v instanceof PDFNumber ? v.asNumber() : d; };
  return { predictor: num('Predictor', 1), colors: num('Colors', 1), bpc: num('BitsPerComponent', 8), columns: num('Columns', 1) };
}

/** Unpacked bytes with a predictor undone: PNG row filters (predictors 10 to 15), and TIFF's (2) for 8-bit samples.
 *  Bytes with no predictor come back as they are; null for one not read here. */
export function unpredict(d: Uint8Array, predictor: number, colors: number, bpc: number, columns: number): Uint8Array | null {
  if (predictor <= 1) return d;
  const bpp = Math.max(1, Math.ceil((colors * bpc) / 8)), row = Math.ceil((colors * bpc * columns) / 8);
  if (!(row > 0)) return null;
  if (predictor === 2) {
    if (bpc !== 8) return null;
    const out = new Uint8Array(d);
    for (let r = 0; r + row <= out.length; r += row) for (let i = colors; i < row; i++) out[r + i] = (out[r + i] + out[r + i - colors]) & 255;
    return out;
  }
  if (predictor < 10) return null;
  const rows = Math.floor(d.length / (row + 1)), out = new Uint8Array(rows * row);
  for (let r = 0; r < rows; r++) {
    const f = d[r * (row + 1)], at = r * row;
    for (let c = 0; c < row; c++) {
      const x = d[r * (row + 1) + 1 + c], a = c >= bpp ? out[at + c - bpp] : 0, b = r ? out[at - row + c] : 0, ab = c >= bpp && r ? out[at - row + c - bpp] : 0;
      const pa = Math.abs(b - ab), pb = Math.abs(a - ab), pc = Math.abs(a + b - 2 * ab);
      out[at + c] = (x + (f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : ab) : 0)) & 255;
    }
  }
  return out;
}

/** A picture's samples: its stream unpacked and any predictor undone (pdf-lib unpacks but leaves the predictor in).
 *  null when its predictor is one not read here. */
export function pictureSamples(o: PDFRawStream): Uint8Array | null {
  const raw = decodePDFRawStream(o).decode(), p = predictorOf(o);
  return unpredict(raw, p.predictor, p.colors, p.bpc, p.columns);
}
