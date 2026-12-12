// PDF/A rules on what the file is written with, checked and, where it is safe, put right before the copy is called
// PDF/A (R5B-06): the size limits of ISO 19005-2 6.1.13 (strings, names, integers, how deep q nests), operators PDF does
// not have (6.2.2), LZW (6.1.10: barred, in inline pictures too), the metadata of pictures and pages that is not proper
// XMP (6.6.2.1), pop-ups not set to print (6.3.2) and transparency blended in CMYK with only an sRGB profile (6.2.4.3).
// R5R-05/12: pictures asked to be smoothed (6.2.8-3, inline ones too), PostScript drawings (6.2.9) and the document's
// own scripts (the JavaScript list in /Names: JavaScript actions, 6.6.1) are taken out.
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFString, PDFHexString, PDFNumber, PDFRef, PDFStream, PDFRawStream, PDFBool, type PDFObject } from 'pdf-lib';
import { zlibSync } from 'fflate';
import { reachable } from '../../core/gc';
import { tokens } from '../../core/content';
import { OPS } from '../../core/inline-image';
import { decodeWhole, filtersOf } from '../../inspect/stream';
import { t } from '../../i18n/i18n';

const MAX_STRING = 32767, MAX_NAME = 127, MAX_INT = 2147483647, MAX_Q = 28;

/* content bytes as one character per byte and back (TextDecoder's latin1 is windows-1252, which changes 0x80 to 0x9F) */
const toStr = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };
const toBytes = (s: string) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff; return b; };
/** A name's length in bytes, its #xx escapes read as one byte each. */
const nameBytes = (raw: string) => raw.replace(/#[0-9A-Fa-f]{2}/g, '.').length;

/** The most LZW may unpack to here: 256 MB, or 1,500 times the packed bytes when that is less (at least 16 MB). A
 *  maker that starts its table again when it is full (as PDF's own example and most makers do) packs even a blank
 *  picture at most about 1,365 times; only a stream made to use the full table over and over grows past that (to about
 *  2,600 times), and that is how a few kilobytes are made to unpack to gigabytes. */
export const LZW_MAX = 256 << 20;
export const lzwBudget = (packed: number) => Math.min(LZW_MAX, Math.max(16 << 20, packed * 1500));
/** LZW as PDF writes it (codes of 9 to 12 bits, EarlyChange 1 unless given 0). Gives the bytes and how many of the input
 *  it read, up to its end code; null when the data is not LZW, ends before its end code, or would unpack past `budget`
 *  (the stream is then left as it is, and the PDF/A report says LZW is still there). The table keeps each entry as the
 *  entry before it and one byte, so a long entry is never copied. */
export function lzwDecode(data: Uint8Array, early = 1, budget = lzwBudget(data.length)): { out: Uint8Array; used: number } | null {
  const before = new Int16Array(4096), last = new Uint8Array(4096), len = new Uint16Array(4096);
  for (let i = 0; i < 256; i++) { before[i] = -1; last[i] = i; len[i] = 1; }
  let out = new Uint8Array(Math.max(1, Math.min(budget, Math.max(4096, data.length * 4)))), n = 0;
  let width = 9, next = 258, prev = -1, buf = 0, bits = 0, pos = 0;
  for (;;) {
    while (bits < width) { if (pos >= data.length) return null; buf = ((buf << 8) | data[pos++]) & 0xffffff; bits += 8; }
    const code = (buf >> (bits - width)) & ((1 << width) - 1);
    bits -= width;
    if (code === 256) { width = 9; next = 258; prev = -1; continue; }
    if (code === 257) return { out: out.length === n ? out : out.slice(0, n), used: pos };
    const known = code < 256 || (code >= 258 && code < next);
    if (!known && !(code === next && prev >= 0)) return null;
    const l = known ? len[code] : len[prev] + 1;
    if (n + l > budget) return null;
    if (n + l > out.length) { const grown = new Uint8Array(Math.min(budget, Math.max(n + l, out.length * 2))); grown.set(out.subarray(0, n)); out = grown; }
    /* the entry written from its last byte back; a code not in the table yet is the last entry and its own first byte */
    let c = known ? code : prev;
    for (let i = n + (known ? l : l - 1) - 1; i >= n; i--) { out[i] = last[c]; c = before[c]; }
    if (!known) out[n + l - 1] = out[n];
    if (prev >= 0 && next < 4096) { before[next] = prev; last[next] = out[n]; len[next] = len[prev] + 1; next++; }
    n += l;
    prev = code;
    if (width < 12 && next + early >= 1 << width) width++;
  }
}

/** The content streams of the file: each page's (its parts together), and each reused drawing's, pattern's and Type 3
 *  glyph's, by reference. */
function contentUnits(doc: PDFDocument): PDFRef[][] {
  const out: PDFRef[][] = [], seen = new Set<string>();
  for (const p of doc.getPages()) {
    const c = p.node.get(PDFName.of('Contents')), arr = c instanceof PDFRef ? doc.context.lookup(c) : c;
    const refs = arr instanceof PDFArray ? arr.asArray().filter((r): r is PDFRef => r instanceof PDFRef) : c instanceof PDFRef ? [c] : [];
    refs.forEach(r => seen.add(r.toString()));
    if (refs.length) out.push(refs);
  }
  for (const [ref, o] of doc.context.enumerateIndirectObjects()) {
    if (o instanceof PDFDict && o.get(PDFName.of('Subtype'))?.toString() === '/Type3') {
      const cp = o.lookup(PDFName.of('CharProcs'));
      if (cp instanceof PDFDict) for (const k of cp.keys()) { const r = cp.get(k); if (r instanceof PDFRef && !seen.has(r.toString())) { seen.add(r.toString()); out.push([r]); } }
    }
    if (!(o instanceof PDFStream) || seen.has(ref.toString())) continue;
    const d = o.dict;
    if (d.get(PDFName.of('Subtype'))?.toString() === '/Form' || d.lookup(PDFName.of('PatternType'))?.toString() === '1') { seen.add(ref.toString()); out.push([ref]); }
  }
  return out;
}
/* (a stream still packed with LZW is one lzwDecode refused, already reported: it is not unpacked again here; the others
   stop at the same 256 MB) */
const decoded = (doc: PDFDocument, r: PDFRef): Uint8Array | null => {
  const o = doc.context.lookup(r);
  try { return o instanceof PDFRawStream ? (filtersOf(o).includes('/LZWDecode') ? null : decodeWhole(o, LZW_MAX)) : o instanceof PDFStream ? (o as unknown as { getContents(): Uint8Array }).getContents() : null; } catch { return null; }
};

/** A stream written anew, compressed with Flate, keeping its other entries. */
function rewrite(doc: PDFDocument, ref: PDFRef, bytes: Uint8Array, keep?: PDFDict) {
  const old = doc.context.lookup(ref), ns = doc.context.flateStream(bytes);
  if (old instanceof PDFStream) for (const [k, v] of old.dict.entries()) if (!['Length', 'Filter', 'DecodeParms', 'DL'].includes(k.decodeText())) ns.dict.set(k, v);
  if (keep) ns.dict.set(PDFName.of('DecodeParms'), keep);
  doc.context.assign(ref, ns);
}

/** Inline pictures packed with LZW written again packed with Flate (in hex, so their data cannot be mistaken for the
 *  EI that ends them). Returns the inline pictures that could not be (another filter with LZW, or settings LZW alone
 *  has). */
function inlineLzw(doc: PDFDocument, ref: PDFRef, s: string): { s: string; left: number } | null {
  if (!/\bBI\b/.test(s) || !/\/LZW/.test(s)) return null;
  let out = '', from = 0, left = 0, changed = false;
  for (const tk of tokens(s)) {
    if (tk.t !== 'op' || tk.v !== 'BI' || tk.at === undefined || tk.at < from) continue;
    const idm = /[\s\]>)]ID(?=\s)/g;
    idm.lastIndex = tk.at + 2;
    const id = idm.exec(s);
    if (!id) continue;
    const head = s.slice(tk.at + 2, id.index + 1);
    const f = /\/(?:F|Filter)\s*(\[[^\]]*\]|\/[A-Za-z0-9]+)/.exec(head);
    const names = f ? [...f[1].matchAll(/\/([A-Za-z0-9]+)/g)].map(m => m[1]) : [];
    if (!names.some(n => n === 'LZW' || n === 'LZWDecode')) continue;
    const dp = /\/(?:DP|DecodeParms)\s*(<<[^>]*>>|\[[^\]]*\])/.exec(head);
    const dpKeys = dp ? [...dp[1].matchAll(/\/([A-Za-z0-9]+)/g)].map(m => m[1]) : [];
    if (names.length !== 1 || dpKeys.some(k => k !== 'EarlyChange')) { left++; continue; }
    const early = dp && /\/EarlyChange\s+0/.test(dp[1]) ? 0 : 1;
    const start = id.index + id[0].length + 1, res = lzwDecode(toBytes(s.slice(start, Math.min(s.length, start + 4 * 1024 * 1024))), early);
    const end = res ? /^\s*EI(?=[\s%/[\]<>(){}]|$)/.exec(s.slice(start + res.used, start + res.used + 16)) : null;
    if (!res || !end) { left++; continue; }
    let rest = head.replace(f![0], ' ');
    if (dp) rest = rest.replace(dp[0], ' ');
    const hex = [...zlibSync(res.out)].map(b => b.toString(16).padStart(2, '0')).join('');
    out += s.slice(from, tk.at) + `BI${rest} /F [/AHx /Fl] ID\n${hex}>\nEI`;
    from = start + res.used + end[0].length;
    changed = true;
  }
  if (!changed) return left ? { s, left } : null;
  out += s.slice(from);
  rewrite(doc, ref, toBytes(out));
  return { s: out, left };
}

/** Inline pictures asked to be smoothed (/I true or /Interpolate true between BI and ID): the entry is taken out, so
 *  they are drawn as PDF/A asks, without smoothing (6.2.8-3). */
function inlineInterpolate(doc: PDFDocument, ref: PDFRef, s: string): string {
  if (!/\bBI\b/.test(s) || !/\/(?:I|Interpolate)\s+true\b/.test(s)) return s;
  let out = '', from = 0, changed = false;
  for (const tk of tokens(s)) {
    if (tk.t !== 'op' || tk.v !== 'BI' || tk.at === undefined || tk.at < from) continue;
    const idm = /[\s\]>)]ID(?=\s)/g;
    idm.lastIndex = tk.at + 2;
    const id = idm.exec(s);
    if (!id) continue;
    const head = s.slice(tk.at + 2, id.index + 1), fixed = head.replace(/\/(?:I|Interpolate)\s+true\b/g, ' ');
    if (fixed === head) continue;
    out += s.slice(from, tk.at + 2) + fixed;
    from = id.index + 1;
    changed = true;
  }
  if (!changed) return s;
  out += s.slice(from);
  rewrite(doc, ref, toBytes(out));
  return out;
}

/** Picture dictionaries asked to be smoothed lose the entry (6.2.8-3); PostScript drawings, which readers never draw
 *  on screen, become empty drawings (6.2.9-3), and a drawing's PostScript stand-in (PS, Subtype2 PS) goes. */
function noSmoothingNoPostScript(doc: PDFDocument) {
  const INTERPOLATE = PDFName.of('Interpolate'), SUBTYPE = PDFName.of('Subtype');
  for (const [ref, o] of doc.context.enumerateIndirectObjects()) {
    const d = o instanceof PDFStream ? o.dict : o;
    if (!(d instanceof PDFDict)) continue;
    if (d.get(INTERPOLATE)) { if (d.lookup(INTERPOLATE) === PDFBool.True) d.delete(INTERPOLATE); }
    if (!(o instanceof PDFStream)) continue;
    const sub = d.get(SUBTYPE)?.toString();
    if (sub === '/PS') doc.context.assign(ref, doc.context.stream(new Uint8Array(0), { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 0, 0] }));
    else if (sub === '/Form') { d.delete(PDFName.of('PS')); if (d.get(PDFName.of('Subtype2'))?.toString() === '/PS') d.delete(PDFName.of('Subtype2')); }
  }
}

/** The document's own scripts (the JavaScript list of the catalog's /Names, run when the file opens) are taken out:
 *  they are JavaScript actions, which PDF/A does not allow, and they draw nothing. Their objects go too, unless
 *  something else still uses them. */
function dropDocumentScripts(doc: PDFDocument) {
  const names = doc.catalog.lookup(PDFName.of('Names')), JS = PDFName.of('JavaScript');
  if (!(names instanceof PDFDict) || !names.get(JS)) return;
  const refs = new Set<string>(), byKey = new Map<string, PDFRef>(), stack: PDFObject[] = [names.get(JS)!];
  for (let n = 0; stack.length && n < 100_000; n++) {
    const o = stack.pop()!;
    if (o instanceof PDFRef) { if (refs.has(o.toString())) continue; refs.add(o.toString()); byKey.set(o.toString(), o); const v = doc.context.lookup(o); if (v) stack.push(v); }
    else if (o instanceof PDFDict) for (const [, v] of o.entries()) stack.push(v);
    else if (o instanceof PDFArray) for (const v of o.asArray()) stack.push(v);
    else if (o instanceof PDFStream) for (const [, v] of o.dict.entries()) stack.push(v);
  }
  names.delete(JS);
  if (!names.keys().length) doc.catalog.delete(PDFName.of('Names'));
  const live = reachable(doc);
  for (const [k, r] of byKey) if (!live.has(k)) doc.context.delete(r);
}

/** Streams packed with LZW alone, written again with Flate (the same predictor settings apply to both). */
function streamsLzw(doc: PDFDocument) {
  for (const [ref, o] of doc.context.enumerateIndirectObjects()) {
    if (!(o instanceof PDFRawStream)) continue;
    const f = o.dict.lookup(PDFName.of('Filter')), names = f instanceof PDFName ? [f] : f instanceof PDFArray ? f.asArray() : [];
    if (names.length !== 1 || names[0].toString() !== '/LZWDecode') continue;
    const dpv = o.dict.lookup(PDFName.of('DecodeParms')), dp = dpv instanceof PDFArray ? dpv.lookup(0) : dpv;
    const early = dp instanceof PDFDict && (dp.lookup(PDFName.of('EarlyChange')) as PDFNumber | undefined)?.asNumber?.() === 0 ? 0 : 1;
    const res = lzwDecode(o.getContents(), early);
    if (!res) continue;
    let keep: PDFDict | undefined;
    if (dp instanceof PDFDict) { keep = dp.clone(doc.context); keep.delete(PDFName.of('EarlyChange')); if (!keep.keys().length) keep = undefined; }
    rewrite(doc, ref, res.out, keep);
  }
}

/** Metadata of pictures, pages and fonts that is not proper XMP (well-formed XML in UTF-8, an x:xmpmeta or rdf:RDF
 *  inside) is taken out: it describes, it never draws. The document's own metadata is written anew elsewhere. */
function dropBadMetadata(doc: PDFDocument): number {
  const META = PDFName.of('Metadata'), catalog = doc.catalog;
  let n = 0;
  const good = (r: PDFObject | undefined) => {
    const o = r instanceof PDFRef ? doc.context.lookup(r) : r;
    if (!(o instanceof PDFRawStream)) return false;
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(decodeWhole(o, LZW_MAX)); } catch { return false; }
    if (typeof DOMParser === 'undefined') return false;
    try {
      const x = new DOMParser().parseFromString(text.replace(/^﻿/, ''), 'application/xml');
      if (x.getElementsByTagName('parsererror').length) return false;
      const root = x.documentElement;
      return !!root && (root.localName === 'xmpmeta' || root.localName === 'RDF') && [...x.getElementsByTagName('*')].some(e => e.localName === 'RDF' || /(^|:)RDF$/.test(e.tagName));
    } catch { return false; }
  };
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    const d = o instanceof PDFStream ? o.dict : o;
    if (!(d instanceof PDFDict) || d === catalog || !d.get(META)) continue;
    if (!good(d.get(META))) { d.delete(META); n++; }
  }
  return n;
}

/** Pop-ups need no Print flag, but one written with F must have it (6.3.2): one only lacking it loses its F, which shows
 *  it as before (a pop-up is not printed either way); a hidden one is left and reported. */
export function fixPopups(doc: PDFDocument) {
  const F = PDFName.of('F');
  for (const p of doc.getPages()) {
    const annots = p.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    for (let k = 0; k < annots.size(); k++) {
      const a = annots.lookup(k);
      if (!(a instanceof PDFDict) || a.get(PDFName.of('Subtype'))?.toString() !== '/Popup' || !a.get(F)) continue;
      const v = a.lookup(F), f = v instanceof PDFNumber ? v.asNumber() : 0;
      if (!(f & 4) && !(f & (1 | 2 | 32 | 256))) a.delete(F);
    }
  }
}

/** Puts right what can be put right without changing how the file looks: LZW (inline pictures too) becomes Flate,
 *  metadata that is not XMP goes, pop-ups lose an F without the Print flag, pictures are not smoothed, PostScript
 *  drawings and the document's own scripts go. */
export function fixLimits(doc: PDFDocument) {
  streamsLzw(doc);
  for (const unit of contentUnits(doc)) for (const r of unit) {
    const b = decoded(doc, r);
    if (!b) continue;
    const s = toStr(b), l = inlineLzw(doc, r, s);
    inlineInterpolate(doc, r, l ? l.s : s);
  }
  noSmoothingNoPostScript(doc);
  dropDocumentScripts(doc);
  dropBadMetadata(doc);
  fixPopups(doc);
}

/** What is left that PDF/A does not allow and cannot be put right here, as sentences. */
export function limitProblems(doc: PDFDocument): string[] {
  const out: string[] = [];
  let longString = false, longName = false, bigInt = false;
  const walk = (o: PDFObject | undefined, depth: number) => {
    if (!o || depth > 40) return;
    if (o instanceof PDFString || o instanceof PDFHexString) { if (o.asBytes().length > MAX_STRING) longString = true; return; }
    if (o instanceof PDFName) { if (o.decodeText().length > MAX_NAME) longName = true; return; }
    if (o instanceof PDFNumber) { const v = o.asNumber(); if (Number.isInteger(v) && (v > MAX_INT || v < -MAX_INT - 1)) bigInt = true; return; }
    if (o instanceof PDFArray) { for (const v of o.asArray()) walk(v, depth + 1); return; }
    if (o instanceof PDFStream) { walk(o.dict, depth + 1); return; }
    if (o instanceof PDFDict) for (const [k, v] of o.entries()) { walk(k, depth + 1); walk(v, depth + 1); }
  };
  for (const [, o] of doc.context.enumerateIndirectObjects()) walk(o, 0);
  walk(doc.context.trailerInfo.Info as PDFObject | undefined, 0);
  /* the content itself: operators, names and how deep q nests (a page's parts read as one) */
  let unknown = false, deep = false, inlineLeft = 0, smoothed = false;
  for (const unit of contentUnits(doc)) {
    let depth = 0;
    for (const r of unit) {
      const b = decoded(doc, r);
      if (!b) continue;
      const s = toStr(b);
      if (/\bBI\b/.test(s) && /\/LZW/.test(s)) inlineLeft++;
      if (/\bBI\b/.test(s) && /\/(?:I|Interpolate)\s+true\b/.test(s)) smoothed = true;
      for (const tk of tokens(s)) {
        if (tk.t === 'name' && nameBytes(tk.v) > MAX_NAME) longName = true;
        if (tk.t !== 'op') continue;
        if (tk.v === 'q') { if (++depth > MAX_Q) deep = true; } else if (tk.v === 'Q') depth = Math.max(0, depth - 1);
        else if (!OPS.has(tk.v) && tk.v !== 'true' && tk.v !== 'false' && tk.v !== 'null') unknown = true;
      }
    }
  }
  /* transparency blended in CMYK: the copy has only an sRGB profile (6.2.4.3) */
  let cmykGroup = false;
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    const d = o instanceof PDFStream ? o.dict : o, g = d instanceof PDFDict ? d.lookup(PDFName.of('Group')) : undefined;
    if (g instanceof PDFDict && g.lookup(PDFName.of('S'))?.toString() === '/Transparency' && g.lookup(PDFName.of('CS'))?.toString() === '/DeviceCMYK') cmykGroup = true;
  }
  if (longString) out.push(t('Some text in the file is longer than PDF/A allows (32,767 bytes).'));
  if (longName) out.push(t('Some names in the file are longer than PDF/A allows (127 bytes).'));
  if (bigInt) out.push(t('Some numbers in the file are larger than PDF/A allows.'));
  if (deep) out.push(t('Some content nests its graphics states deeper than PDF/A allows (28 levels).'));
  if (unknown) out.push(t('Some content uses drawing commands PDF does not define, which PDF/A does not allow.'));
  if (inlineLeft) out.push(t('Some content is compressed in a way PDF/A does not allow ({filters}).', { filters: 'LZWDecode' }));
  if (smoothed) out.push(t('The file has entries PDF/A does not allow ({keys}).', { keys: 'Interpolate' }));
  if (cmykGroup) out.push(t('Transparency in the file is blended in CMYK, but the copy has only an sRGB colour profile.'));
  return out;
}
