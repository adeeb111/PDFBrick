// A stream's content decoded with a ceiling, for every engine that only looks at a PDF (Structure, Preflight, the
// detective, XFA forms): a small file can unpack to gigabytes, and these must never try to.
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { Inflate, Unzlib } from 'fflate';
import { t } from '../i18n/i18n';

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
  if (f.length !== 1 || f[0] !== '/FlateDecode') return decodePDFRawStream(o).decode();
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
    const inf = new Kind((chunk: Uint8Array) => { if (cut) return; const room = cap - n; parts.push(chunk.length > room ? chunk.subarray(0, room) : chunk); n += Math.min(chunk.length, room); if (n >= cap) cut = true; });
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
