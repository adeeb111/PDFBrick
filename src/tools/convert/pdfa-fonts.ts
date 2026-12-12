// The PDF/A-2b font rules that need the embedded font program itself (ISO 19005-2, 6.2.11.4 to 6.2.11.6 and 6.2.11.8):
// every glyph the pages draw is in the program and is not .notdef, the widths in the font dictionary agree with the
// program's, a TrueType font has the character map (cmap) PDF/A asks for and standard glyph names, and a subset's
// CharSet or CIDSet lists exactly the glyphs it has. A program that cannot be read is reported too. Read with fontkit
// (TrueType, OpenType, and CFF wrapped in a small OpenType shell) and a light reader of its own for Type 1.
// Not checked: codes through a predefined CJK CMap other than Identity (the CMap data is not bundled), and Type 3 fonts
// (no program). Glyph names are checked against the standard encodings' names, uniXXXX names and the font's own
// post table, not the whole Adobe Glyph List.
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFRef, PDFRawStream, PDFStream, PDFString, PDFHexString, decodePDFRawStream } from 'pdf-lib';
import { Encodings } from '@pdf-lib/standard-fonts';
import { tokens } from '../../text/glyph-map';
import { t } from '../../i18n/i18n';

/** How much one check reads before it stops and says so. */
export type FontLimits = { fonts: number; bytes: number };
const LIMITS: FontLimits = { fonts: 200, bytes: 50_000_000 };
const FORM_DEPTH = 12;

type Fk = { create(b: Uint8Array): FkFont };
type FkFont = { numGlyphs: number; unitsPerEm: number; getGlyph(g: number): { advanceWidth: number; name?: string }; directory?: { tables: Record<string, { offset: number; length: number }> }; [k: string]: unknown };
type Cff = { isCIDFont: boolean; topDict: CffTop; globalSubrIndex?: { offset: number; length: number }[]; stream: { pos: number; readBuffer(n: number): Uint8Array }; getGlyphName(g: number): string | null; getCharString(g: number): Uint8Array; fdForGlyph(g: number): number | null };
type CffTop = { CharStrings: unknown[]; charset?: unknown; Encoding?: unknown; FontMatrix?: number[]; Private?: CffPrivate | null; FDArray?: { Private?: CffPrivate | null }[] };
type CffPrivate = { defaultWidthX?: number; nominalWidthX?: number; Subrs?: { offset: number; length: number }[] };

/** A font program as the checks need it: how many glyphs, each glyph's width (in thousandths of the size), glyphs by
 *  name (Type 1 and name-keyed CFF), glyphs by CID (CID-keyed CFF), and an sfnt's character maps. */
type Prog = { glyphs: number; width(g: number): number | undefined; byName?: Map<string, number>; byCid?: Map<number, number>; cmaps?: Map<string, (c: number) => number>; names?: () => Map<string, number> };

const look = (doc: PDFDocument, o: unknown) => (o instanceof PDFRef ? doc.context.lookup(o) : o);
const dictOf = (doc: PDFDocument, o: unknown) => { const v = look(doc, o); return v instanceof PDFDict ? v : v instanceof PDFStream ? v.dict : undefined; };
const numOf = (doc: PDFDocument, o: unknown) => { const v = look(doc, o); return v instanceof PDFNumber ? v.asNumber() : undefined; };
const nameOf = (doc: PDFDocument, o: unknown) => { const v = look(doc, o); return v instanceof PDFName ? v.decodeText() : ''; };
function bytesOf(doc: PDFDocument, o: unknown): Uint8Array | null {
  const v = look(doc, o);
  if (v instanceof PDFRawStream) { try { return decodePDFRawStream(v).decode(); } catch { return null; } }
  if (v instanceof PDFStream) { try { return (v as unknown as { getContents(): Uint8Array }).getContents(); } catch { return null; } }
  return null;
}
const latin1 = (b: Uint8Array) => new TextDecoder('latin1').decode(b);
/** A decoder of a one-byte encoding, or null where the browser has none */
const decoder = (label: string) => { try { return new TextDecoder(label); } catch { return null; } };

/* ---------- glyph names ---------- */

/** StandardEncoding's names by code (ISO 32000-1 Annex D), the default of a non-symbolic Type 1 font */
const STANDARD: Record<number, string> = (() => {
  const m: Record<number, string> = {};
  const ascii = 'space exclam quotedbl numbersign dollar percent ampersand quoteright parenleft parenright asterisk plus comma hyphen period slash zero one two three four five six seven eight nine colon semicolon less equal greater question at';
  ascii.split(' ').forEach((n, i) => { m[32 + i] = n; });
  for (let i = 0; i < 26; i++) { m[65 + i] = String.fromCharCode(65 + i); m[97 + i] = String.fromCharCode(97 + i); }
  Object.assign(m, { 91: 'bracketleft', 92: 'backslash', 93: 'bracketright', 94: 'asciicircum', 95: 'underscore', 96: 'quoteleft', 123: 'braceleft', 124: 'bar', 125: 'braceright', 126: 'asciitilde' });
  const high = '161 exclamdown 162 cent 163 sterling 164 fraction 165 yen 166 florin 167 section 168 currency 169 quotesingle 170 quotedblleft 171 guillemotleft 172 guilsinglleft 173 guilsinglright 174 fi 175 fl 177 endash 178 dagger 179 daggerdbl 180 periodcentered 182 paragraph 183 bullet 184 quotesinglbase 185 quotedblbase 186 quotedblright 187 guillemotright 188 ellipsis 189 perthousand 191 questiondown 193 grave 194 acute 195 circumflex 196 tilde 197 macron 198 breve 199 dotaccent 200 dieresis 202 ring 203 cedilla 205 hungarumlaut 206 ogonek 207 caron 208 emdash 225 AE 227 ordfeminine 232 Lslash 233 Oslash 234 OE 235 ordmasculine 241 ae 245 dotlessi 248 lslash 249 oslash 250 oe 251 germandbls'.split(' ');
  for (let i = 0; i < high.length; i += 2) m[Number(high[i])] = high[i + 1];
  return m;
})();

/** Glyph names with their Unicode value: the standard encodings' names (a part of the Adobe Glyph List) */
const KNOWN: Map<string, number> = (() => {
  const m = new Map<string, number>();
  for (const e of [Encodings.WinAnsi, Encodings.Symbol]) for (const cp of e.supportedCodePoints) { const n = e.encodeUnicodeCodePoint(cp).name; if (!m.has(n)) m.set(n, cp); }
  const more: Record<string, number> = { fraction: 0x2044, fi: 0xfb01, fl: 0xfb02, dotlessi: 0x131, Lslash: 0x141, lslash: 0x142, breve: 0x2d8, dotaccent: 0x2d9, ring: 0x2da, hungarumlaut: 0x2dd, ogonek: 0x2db, caron: 0x2c7, quoteright: 0x2019, quoteleft: 0x2018 };
  for (const [k, v] of Object.entries(more)) if (!m.has(k)) m.set(k, v);
  return m;
})();
/** The Unicode value of a glyph name, or undefined (uniXXXX and uXXXX[XX] are read as the Glyph List says) */
function unicodeOf(name: string): number | undefined {
  const k = KNOWN.get(name);
  if (k !== undefined) return k;
  const u = /^uni([0-9A-F]{4})$/.exec(name) ?? /^u([0-9A-F]{4,6})$/.exec(name);
  return u ? parseInt(u[1], 16) : undefined;
}

/* ---------- sfnt character maps ---------- */

/** An sfnt's cmap subtables by "platform,encoding", each a code to glyph lookup (formats 0, 4, 6 and 12) */
function sfntCmaps(b: Uint8Array): Map<string, (c: number) => number> {
  const out = new Map<string, (c: number) => number>(), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u16 = (o: number) => v.getUint16(o), u32 = (o: number) => v.getUint32(o);
  const n = u16(4);
  let at = -1;
  for (let i = 0; i < n; i++) if (latin1(b.subarray(12 + 16 * i, 16 + 16 * i)) === 'cmap') at = u32(12 + 16 * i + 8);
  if (at < 0) return out;
  const count = u16(at + 2);
  for (let i = 0; i < count; i++) {
    const p = u16(at + 4 + 8 * i), e = u16(at + 6 + 8 * i), s = at + u32(at + 8 + 8 * i), format = u16(s);
    let f: ((c: number) => number) | null = null;
    if (format === 0) f = c => (c < 256 ? b[s + 6 + c] : 0);
    else if (format === 6) { const first = u16(s + 6), cnt = u16(s + 8); f = c => (c >= first && c < first + cnt ? u16(s + 10 + 2 * (c - first)) : 0); }
    else if (format === 4) {
      const seg2 = u16(s + 6), ends = s + 14, starts = ends + seg2 + 2, deltas = starts + seg2, ranges = deltas + seg2;
      f = c => {
        for (let k = 0; k < seg2; k += 2) {
          if (c > u16(ends + k)) continue;
          const st = u16(starts + k);
          if (c < st) return 0;
          const d = u16(deltas + k), ro = u16(ranges + k);
          if (!ro) return (c + d) & 0xffff;
          const g = u16(ranges + k + ro + 2 * (c - st));
          return g ? (g + d) & 0xffff : 0;
        }
        return 0;
      };
    } else if (format === 12) {
      const groups = u32(s + 12);
      f = c => { for (let k = 0; k < groups; k++) { const o = s + 16 + 12 * k, lo = u32(o), hi = u32(o + 4); if (c >= lo && c <= hi) return u32(o + 8) + c - lo; } return 0; };
    }
    if (f && !out.has(`${p},${e}`)) { const g = f; out.set(`${p},${e}`, c => { try { return g(c); } catch { return 0; } }); }
  }
  return out;
}

/* ---------- reading the programs ---------- */

function fromSfnt(fk: Fk, b: Uint8Array): Prog {
  const f = fk.create(b), k = 1000 / (f.unitsPerEm || 1000), glyphs = f.numGlyphs;
  if (!glyphs) throw new Error('no glyphs');
  let names: Map<string, number> | null = null;
  return {
    glyphs, cmaps: sfntCmaps(b),
    width: g => { try { return f.getGlyph(g).advanceWidth * k; } catch { return undefined; } },
    names: () => { if (!names) { names = new Map(); for (let g = 0; g < Math.min(glyphs, 65536); g++) { try { const n = f.getGlyph(g).name; if (n && !names.has(n)) names.set(n, g); } catch { /* a glyph with no name */ } } } return names; },
  };
}

/** A small OpenType shell around a bare CFF program, so fontkit reads it */
function wrapCff(cff: Uint8Array): Uint8Array {
  const out = new Uint8Array(28 + ((cff.length + 3) & ~3)), v = new DataView(out.buffer);
  v.setUint32(0, 0x4f54544f); v.setUint16(4, 1);
  out.set([0x43, 0x46, 0x46, 0x20], 12); v.setUint32(20, 28); v.setUint32(24, cff.length);
  out.set(cff, 28);
  return out;
}

/** A Type 2 charstring's width: the extra operand of its first drawing or hint operator, followed into subroutines */
function cffWidth(c: Cff, g: number, p: CffPrivate | null | undefined): number | undefined {
  const args: number[] = [], local = p?.Subrs ?? [], global = c.globalSubrIndex ?? [];
  const bias = (n: number) => (n < 1240 ? 107 : n < 33900 ? 1131 : 32768);
  const read = (o: { offset: number; length: number }) => { c.stream.pos = o.offset; return c.stream.readBuffer(o.length); };
  let width: number | undefined, done = false;
  const run = (cs: Uint8Array, depth: number) => {
    for (let i = 0; i < cs.length && !done;) {
      const b = cs[i];
      if (b >= 32 && b <= 246) { args.push(b - 139); i++; } else if (b >= 247 && b <= 250) { args.push((b - 247) * 256 + cs[i + 1] + 108); i += 2; } else if (b >= 251 && b <= 254) { args.push(-(b - 251) * 256 - cs[i + 1] - 108); i += 2; } else if (b === 28) { args.push(((cs[i + 1] << 24) >> 16) | cs[i + 2]); i += 3; } else if (b === 255) { args.push(((cs[i + 1] << 24) | (cs[i + 2] << 16) | (cs[i + 3] << 8) | cs[i + 4]) / 65536); i += 5; } else if (b === 10 || b === 29) {
        const list = b === 10 ? local : global, s = list[(args.pop() ?? 0) + bias(list.length)];
        if (!s || depth > 10) { done = true; return; }
        run(read(s), depth + 1); i++;
      } else if (b === 11) return;
      else {
        const odd = [1, 3, 18, 23, 19, 20].includes(b) ? args.length % 2 === 1 : b === 21 ? args.length === 3 : b === 4 || b === 22 ? args.length === 2 : b === 14 ? args.length === 1 || args.length === 5 : false;
        width = odd ? (p?.nominalWidthX ?? 0) + args[0] : (p?.defaultWidthX ?? 0);
        done = true;
      }
    }
  };
  run(c.getCharString(g), 0);
  return width;
}

function fromCff(fk: Fk, b: Uint8Array): Prog {
  const c = fk.create(wrapCff(b))['CFF '] as Cff;
  const top = c.topDict, glyphs = top.CharStrings.length, k = (top.FontMatrix?.[0] ?? 0.001) * 1000;
  if (!glyphs) throw new Error('no glyphs');
  const prog: Prog = {
    glyphs,
    width: g => { try { const p = c.isCIDFont ? top.FDArray?.[c.fdForGlyph(g) ?? 0]?.Private : top.Private; const w = cffWidth(c, g, p); return w === undefined ? undefined : w * k; } catch { return undefined; } },
  };
  if (c.isCIDFont) {
    const cs = top.charset as { version?: number; glyphs?: number[]; ranges?: { first: number; nLeft: number; offset: number }[] } | undefined, byCid = new Map<number, number>([[0, 0]]);
    if (cs?.version === 0 && cs.glyphs) cs.glyphs.forEach((cid, i) => byCid.set(cid, i + 1));
    else if (cs?.ranges) for (const r of cs.ranges) for (let j = 0; j <= r.nLeft && r.offset + j + 1 < glyphs; j++) byCid.set(r.first + j, r.offset + j + 1);
    else for (let g = 0; g < glyphs; g++) byCid.set(g, g);
    prog.byCid = byCid;
  } else {
    const byName = new Map<string, number>();
    for (let g = 0; g < Math.min(glyphs, 65536); g++) { const n = c.getGlyphName(g); if (n && !byName.has(n)) byName.set(n, g); }
    prog.byName = byName;
  }
  return prog;
}

/** The built-in encoding of a Type 1 program (StandardEncoding, or its own dup lines) */
type Type1 = Prog & { builtIn: Record<number, string> };
function fromType1(b: Uint8Array): Type1 {
  const s = latin1(b), at = s.indexOf('eexec');
  if (at < 0) throw new Error('no eexec');
  const clear = s.slice(0, at), builtIn: Record<number, string> = /\/Encoding\s+StandardEncoding/.test(clear) ? STANDARD : {};
  for (const m of clear.matchAll(/dup\s+(\d+)\s*\/([^\s/[\]{}()<>]+)\s+put/g)) builtIn[Number(m[1])] = m[2];
  const fm = /\/FontMatrix\s*\[\s*([-\d.eE]+)/.exec(clear), k = (fm ? parseFloat(fm[1]) : 0.001) * 1000;
  let i = at + 5;
  while (i < b.length && (b[i] === 13 || b[i] === 10 || b[i] === 32 || b[i] === 9)) i++;
  let enc = b.subarray(i);
  if (enc.length >= 4 && /^[0-9A-Fa-f]{4}$/.test(latin1(enc.subarray(0, 4)))) {
    const hex = latin1(enc).replace(/[^0-9A-Fa-f]/g, ''), h = new Uint8Array(hex.length >> 1);
    for (let j = 0; j < h.length; j++) h[j] = parseInt(hex.substr(2 * j, 2), 16);
    enc = h;
  }
  const decrypt = (d: Uint8Array, r: number, skip: number) => { const o = new Uint8Array(Math.max(0, d.length - skip)); for (let j = 0; j < d.length; j++) { const c = d[j], p = c ^ (r >> 8); r = ((c + r) * 52845 + 22719) & 0xffff; if (j >= skip) o[j - skip] = p; } return o; };
  const priv = decrypt(enc, 55665, 4), ps = latin1(priv), lenIV = Number(/\/lenIV\s+(\d+)/.exec(ps)?.[1] ?? 4);
  const from = ps.indexOf('/CharStrings');
  if (from < 0) throw new Error('no CharStrings');
  const re = /\/([^\s/[\]{}()<>]+)\s+(\d+)\s+(RD|-\|)\s/g, byName = new Map<string, number>(), widths: (number | undefined)[] = [];
  re.lastIndex = from + 12;
  for (let m = re.exec(ps); m; m = re.exec(ps)) {
    const len = Number(m[2]), start = m.index + m[0].length, cs = decrypt(priv.subarray(start, start + len), 4330, lenIV);
    let w: number | undefined;
    const args: number[] = [];
    for (let j = 0; j < cs.length;) {
      const v = cs[j];
      if (v >= 32 && v <= 246) { args.push(v - 139); j++; } else if (v >= 247 && v <= 250) { args.push((v - 247) * 256 + cs[j + 1] + 108); j += 2; } else if (v >= 251 && v <= 254) { args.push(-(v - 251) * 256 - cs[j + 1] - 108); j += 2; } else if (v === 255) { args.push((cs[j + 1] << 24) | (cs[j + 2] << 16) | (cs[j + 3] << 8) | cs[j + 4]); j += 5; } else {
        if (v === 13) w = args[1];
        else if (v === 12 && cs[j + 1] === 7) w = args[2];
        break;
      }
    }
    if (!byName.has(m[1])) byName.set(m[1], widths.length);
    widths.push(w === undefined ? undefined : w * k);
    re.lastIndex = start + len;
  }
  if (!widths.length) throw new Error('no glyphs');
  return { glyphs: widths.length, byName, width: g => widths[g], builtIn };
}

/* ---------- reading the pages ---------- */

/** An embedded CMap's code space and CIDs, enough to turn a string into CIDs */
type CMap = { spaces: { len: number; lo: number; hi: number }[]; cids: [number, number, number][] };
function readCMap(src: string): CMap | null {
  const hex = (h: string) => parseInt(h || '0', 16), out: CMap = { spaces: [], cids: [] };
  for (const blk of src.matchAll(/begincodespacerange([\s\S]*?)endcodespacerange/g)) for (const m of blk[1].matchAll(/<([0-9A-Fa-f]*)>\s*<([0-9A-Fa-f]*)>/g)) out.spaces.push({ len: m[1].length >> 1, lo: hex(m[1]), hi: hex(m[2]) });
  for (const blk of src.matchAll(/begincidrange([\s\S]*?)endcidrange/g)) for (const m of blk[1].matchAll(/<([0-9A-Fa-f]*)>\s*<([0-9A-Fa-f]*)>\s*(\d+)/g)) out.cids.push([hex(m[1]), hex(m[2]), Number(m[3])]);
  for (const blk of src.matchAll(/begincidchar([\s\S]*?)endcidchar/g)) for (const m of blk[1].matchAll(/<([0-9A-Fa-f]*)>\s*(\d+)/g)) out.cids.push([hex(m[1]), hex(m[1]), Number(m[2])]);
  return out.spaces.length ? out : null;
}

/** How a font's strings turn into the numbers its glyphs are found by: codes (simple fonts), CIDs (composite fonts),
 *  or null for a font that is not followed */
function decoderOf(doc: PDFDocument, f: PDFDict): ((s: number[]) => number[]) | null {
  const sub = nameOf(doc, f.get(PDFName.of('Subtype')));
  if (sub === 'Type1' || sub === 'MMType1' || sub === 'TrueType') return s => s;
  if (sub !== 'Type0') return null;
  const enc = look(doc, f.get(PDFName.of('Encoding')));
  if (enc instanceof PDFName && (enc.decodeText() === 'Identity-H' || enc.decodeText() === 'Identity-V')) return s => { const o: number[] = []; for (let i = 0; i + 1 < s.length; i += 2) o.push((s[i] << 8) | s[i + 1]); return o; };
  const src = enc instanceof PDFStream ? bytesOf(doc, enc) : null, cm = src ? readCMap(latin1(src)) : null;
  if (!cm) return null;
  return s => {
    const o: number[] = [];
    for (let i = 0; i < s.length;) {
      let len = 1, code = s[i];
      for (let n = 1; n <= 4 && i + n <= s.length; n++) {
        let v = 0; for (let j = 0; j < n; j++) v = (v << 8) | s[i + j];
        if (cm.spaces.some(sp => sp.len === n && v >= sp.lo && v <= sp.hi)) { len = n; code = v; break; }
      }
      const r = cm.cids.find(([lo, hi]) => code >= lo && code <= hi);
      o.push(r ? r[2] + code - r[0] : 0);
      i += len;
    }
    return o;
  };
}

/** The codes (or CIDs) each font draws, each marked true when drawn visibly (any text rendering mode but 3) */
type Uses = Map<PDFDict, Map<number, boolean>>;

function readPages(doc: PDFDocument, limits: FontLimits): { uses: Uses; cut: boolean } {
  const uses: Uses = new Map(), decoders = new Map<PDFDict, ((s: number[]) => number[]) | null>();
  let bytes = 0, cut = false;
  const seen = new Set<unknown>();
  const run = (stream: unknown, res: PDFDict | undefined, font0: PDFDict | null, mode0: number, depth: number) => {
    if (cut) return;
    const parts = (() => { const v = look(doc, stream); return v instanceof PDFArray ? v.asArray() : [v]; })();
    let src = '';
    for (const p of parts) { const b = bytesOf(doc, p); if (b) { bytes += b.length; src += latin1(b) + '\n'; } }
    if (bytes > limits.bytes) { cut = true; return; }
    let font = font0, mode = mode0;
    const stack: { font: PDFDict | null; mode: number }[] = [];
    let args: (number | string | number[] | number[][])[] = [], arr: number[][] | null = null;
    const show = (strs: number[][]) => {
      if (!font) return;
      if (!decoders.has(font)) decoders.set(font, decoderOf(doc, font));
      const dec = decoders.get(font);
      if (!dec) return;
      let m = uses.get(font);
      if (!m) { m = new Map(); uses.set(font, m); }
      for (const s of strs) for (const c of dec(s)) m.set(c, (m.get(c) ?? false) || mode !== 3);
    };
    for (const tk of tokens(src)) {
      if (tk.t === '[') { arr = []; continue; }
      if (tk.t === ']') { if (arr) args.push(arr); arr = null; continue; }
      if (arr) { if (tk.t === 'str') arr.push(tk.v); continue; }
      if (tk.t !== 'op') { args.push(tk.t === 'name' ? tk.v : (tk.v as number | number[])); continue; }
      const op = tk.v, a = args; args = [];
      if (op === 'q') stack.push({ font, mode });
      else if (op === 'Q') { const s = stack.pop(); if (s) ({ font, mode } = s); }
      else if (op === 'Tf' && typeof a[a.length - 2] === 'string') font = dictOf(doc, dictOf(doc, res?.get(PDFName.of('Font')))?.get(PDFName.of(a[a.length - 2] as string))) ?? null;
      else if (op === 'Tr' && typeof a[a.length - 1] === 'number') mode = a[a.length - 1] as number;
      else if ((op === 'Tj' || op === "'" || op === '"') && Array.isArray(a[a.length - 1])) show([a[a.length - 1] as number[]]);
      else if (op === 'TJ' && Array.isArray(a[a.length - 1])) show(a[a.length - 1] as number[][]);
      else if (op === 'Do' && typeof a[a.length - 1] === 'string' && depth < FORM_DEPTH) {
        const ref = dictOf(doc, res?.get(PDFName.of('XObject')))?.get(PDFName.of(a[a.length - 1] as string)), x = look(doc, ref);
        if (x instanceof PDFStream && nameOf(doc, x.dict.get(PDFName.of('Subtype'))) === 'Form' && !seen.has(x)) {
          seen.add(x);
          run(x, dictOf(doc, x.dict.get(PDFName.of('Resources'))) ?? res, font, mode, depth + 1);
        }
      }
    }
  };
  for (const page of doc.getPages()) {
    if (cut) break;
    const res = page.node.Resources();
    run(page.node.get(PDFName.of('Contents')), res, null, 0, 0);
    const annots = look(doc, page.node.get(PDFName.of('Annots')));
    if (!(annots instanceof PDFArray)) continue;
    for (const a of annots.asArray()) {
      const ap = dictOf(doc, dictOf(doc, a)?.get(PDFName.of('AP'))), n = look(doc, ap?.get(PDFName.of('N')));
      const looks = n instanceof PDFStream ? [n] : n instanceof PDFDict ? n.keys().map(k => look(doc, n.get(k))).filter((s): s is PDFStream => s instanceof PDFStream) : [];
      for (const s of looks) if (!seen.has(s)) { seen.add(s); run(s, dictOf(doc, s.dict.get(PDFName.of('Resources'))), null, 0, 1); }
    }
  }
  return { uses, cut };
}

/* ---------- the checks ---------- */

/** The PDF/A problems that need the embedded font programs, as plain sentences. */
export async function fontProgramProblems(doc: PDFDocument, limits: FontLimits = LIMITS): Promise<string[]> {
  const fk = (await import('../../text/fontkit')).default as unknown as Fk;
  const { uses, cut: pagesCut } = readPages(doc, limits);
  const broken = new Set<string>(), missing = new Set<string>(), widths = new Set<string>(), cmap = new Set<string>(), glyphNames = new Set<string>(), lists = new Set<string>();
  let fonts = 0, cut = pagesCut;
  const read = { bytes: 0 };
  for (const [f, codes] of uses) {
    /* (font programs count toward the same limit as the pages' content) */
    if (fonts++ >= limits.fonts || read.bytes > limits.bytes) { cut = true; break; }
    const name = nameOf(doc, f.get(PDFName.of('BaseFont'))) || 'unknown';
    try { check(doc, fk, f, codes, name, { broken, missing, widths, cmap, glyphNames, lists, read }); } catch { /* a font this check cannot follow is not judged (one whose program cannot be read is reported above) */ }
  }
  const list = (s: Set<string>) => [...s].slice(0, 8).join(', ');
  const out: string[] = [];
  if (broken.size) out.push(t('Some embedded fonts cannot be read ({fonts}). PDF/A does not allow a damaged font.', { fonts: list(broken) }));
  if (missing.size) out.push(t('Some text uses characters its font has no glyph for, or the empty .notdef glyph ({fonts}). PDF/A does not allow this.', { fonts: list(missing) }));
  if (widths.size) out.push(t('Some fonts give glyph widths that differ from the font itself ({fonts}). PDF/A asks for them to agree.', { fonts: list(widths) }));
  if (cmap.size) out.push(t('Some TrueType fonts lack the character map (cmap) PDF/A asks for ({fonts}).', { fonts: list(cmap) }));
  if (glyphNames.size) out.push(t('Some TrueType fonts use glyph names that are not standard and not in the font ({fonts}). PDF/A does not allow this.', { fonts: list(glyphNames) }));
  if (lists.size) out.push(t('Some fonts\' lists of their glyphs (CharSet or CIDSet) do not match the glyphs they contain ({fonts}).', { fonts: list(lists) }));
  if (cut) out.push(t('The font check stopped early because the file is large: not every font or page was read.'));
  return out;
}

type Found = { broken: Set<string>; missing: Set<string>; widths: Set<string>; cmap: Set<string>; glyphNames: Set<string>; lists: Set<string>; read: { bytes: number } };

function check(doc: PDFDocument, fk: Fk, f: PDFDict, codes: Map<number, boolean>, name: string, found: Found) {
  const sub = nameOf(doc, f.get(PDFName.of('Subtype')));
  const descs = look(doc, f.get(PDFName.of('DescendantFonts')));
  const cid = sub === 'Type0' ? dictOf(doc, descs instanceof PDFArray ? descs.get(0) : undefined) : undefined;
  if (sub === 'Type0' && !cid) return;
  const fd = dictOf(doc, (cid ?? f).get(PDFName.of('FontDescriptor')));
  if (!fd) return;
  const ff1 = fd.get(PDFName.of('FontFile')), ff2 = fd.get(PDFName.of('FontFile2')), ff3 = fd.get(PDFName.of('FontFile3'));
  const file = ff1 ?? ff2 ?? ff3;
  /* (a font with no program is reported by the embedding check) */
  if (!file) return;
  const b = bytesOf(doc, file);
  if (!b || !b.length) { found.broken.add(name); return; }
  found.read.bytes += b.length;
  const ff3sub = ff3 ? nameOf(doc, dictOf(doc, ff3)?.get(PDFName.of('Subtype'))) : '';
  let prog: Prog;
  try {
    prog = ff1 ? fromType1(b) : ff2 || ff3sub === 'OpenType' ? fromSfnt(fk, b) : ff3sub === 'Type1C' || ff3sub === 'CIDFontType0C' ? fromCff(fk, b) : fromSfnt(fk, b);
  } catch { found.broken.add(name); return; }
  const symbolic = ((numOf(doc, fd.get(PDFName.of('Flags'))) ?? 0) & 4) !== 0;

  /* 6.2.11.4.2: a subset's own list of its glyphs */
  const charSet = look(doc, fd.get(PDFName.of('CharSet')));
  if ((charSet instanceof PDFString || charSet instanceof PDFHexString) && prog.byName && (ff1 || ff3sub === 'Type1C')) {
    const listed = new Set(charSet.decodeText().split('/').map(s => s.trim()).filter(s => s && s !== '.notdef'));
    const has = [...prog.byName.keys()].filter(n => n !== '.notdef');
    if (listed.size !== has.length || has.some(n => !listed.has(n))) found.lists.add(name);
  }

  /* each code's glyph and the width the font dictionary gives it */
  let gidOf: (c: number) => number | undefined, dictWidth: (c: number) => number | undefined;
  if (cid) {
    const map = look(doc, cid.get(PDFName.of('CIDToGIDMap'))), mb = map instanceof PDFStream ? bytesOf(doc, map) : null;
    gidOf = prog.byCid ? c => prog.byCid!.get(c) ?? -1 : mb ? c => (2 * c + 1 < mb.length ? (mb[2 * c] << 8) | mb[2 * c + 1] : 0) : c => c;
    const ws = new Map<number, number>(), w = look(doc, cid.get(PDFName.of('W'))), dw = numOf(doc, cid.get(PDFName.of('DW'))) ?? 1000;
    if (w instanceof PDFArray) {
      const a = w.asArray().map(x => look(doc, x));
      for (let i = 0; i < a.length && ws.size < 200000;) {
        const first = a[i] instanceof PDFNumber ? (a[i] as PDFNumber).asNumber() : NaN, next = a[i + 1];
        if (next instanceof PDFArray) { next.asArray().forEach((x, j) => { const v = numOf(doc, x); if (v !== undefined) ws.set(first + j, v); }); i += 2; }
        else { const last = numOf(doc, next) ?? first, v = numOf(doc, a[i + 2]) ?? dw; for (let c = first; c <= last && c - first < 65536; c++) ws.set(c, v); i += 3; }
      }
    }
    dictWidth = c => ws.get(c) ?? dw;
    /* 6.2.11.4.2-2: the CIDSet lists exactly the CIDs the program has */
    const cidSet = look(doc, fd.get(PDFName.of('CIDSet'))), bits = cidSet instanceof PDFStream ? bytesOf(doc, cidSet) : null;
    if (bits) {
      const inSet = (c: number) => (c >> 3) < bits.length && (bits[c >> 3] & (0x80 >> (c & 7))) !== 0;
      const present = new Set<number>();
      if (prog.byCid) for (const c of prog.byCid.keys()) present.add(c);
      else if (mb) for (let c = 0; 2 * c + 1 < mb.length; c++) { const g = (mb[2 * c] << 8) | mb[2 * c + 1]; if (g < prog.glyphs && (g || !c)) present.add(c); }
      else for (let g = 0; g < prog.glyphs; g++) present.add(g);
      let bad = [...present].some(c => c && !inSet(c));
      for (let c = 1; !bad && c < bits.length * 8; c++) if (inSet(c) && !present.has(c)) bad = true;
      if (bad) found.lists.add(name);
    }
  } else {
    const first = numOf(doc, f.get(PDFName.of('FirstChar'))) ?? 0, w = look(doc, f.get(PDFName.of('Widths'))), miss = numOf(doc, fd.get(PDFName.of('MissingWidth'))) ?? 0;
    const ws = w instanceof PDFArray ? w.asArray().map(x => numOf(doc, x)) : [];
    dictWidth = c => (c >= first && c - first < ws.length ? ws[c - first] : miss);
    /* the encoding's names: Differences over the base encoding (or the font's own) */
    const enc = look(doc, f.get(PDFName.of('Encoding'))), encDict = enc instanceof PDFDict ? enc : undefined;
    const base = encDict ? nameOf(doc, encDict.get(PDFName.of('BaseEncoding'))) : enc instanceof PDFName ? enc.decodeText() : '';
    const diffs = new Map<number, string>(), d = encDict ? look(doc, encDict.get(PDFName.of('Differences'))) : undefined;
    if (d instanceof PDFArray) { let code = 0; for (const v of d.asArray()) { const o = look(doc, v); if (o instanceof PDFName) diffs.set(code++, o.decodeText()); else code = numOf(doc, o) ?? code; } }
    const baseText = base === 'WinAnsiEncoding' ? decoder('windows-1252') : base === 'MacRomanEncoding' ? decoder('macintosh') : null;
    if (sub === 'TrueType' && prog.cmaps) {
      const cm = prog.cmaps, c30 = cm.get('3,0'), c10 = cm.get('1,0'), c31 = cm.get('3,1');
      /* 6.2.11.6-1, -2 and -4: the program's cmap subtables, and standard glyph names in Differences */
      if (symbolic ? !(c30 || cm.size === 1) : !(c31 || c10)) found.cmap.add(name);
      if (!symbolic && diffs.size) {
        if (!c31) found.cmap.add(name);
        const own = prog.names?.();
        for (const n of diffs.values()) if (unicodeOf(n) === undefined && !own?.has(n)) { found.glyphNames.add(name); break; }
      }
      if (!cm.size) gidOf = () => undefined;
      else if (symbolic) {
        gidOf = c => {
          if (c30) for (const hi of [0, 0xf000, 0xf100, 0xf200]) { const g = c30(hi | c); if (g) return g; }
          return (c10 ?? (c30 ? undefined : c31))?.(c) ?? 0;
        };
      } else {
        gidOf = c => {
          const n = diffs.get(c);
          let u: number | undefined = n !== undefined ? unicodeOf(n) : undefined;
          if (n === undefined && baseText) { const ch = baseText.decode(new Uint8Array([c])); u = ch === '�' ? undefined : ch.codePointAt(0); }
          if (n === undefined && !baseText) u = unicodeOf(STANDARD[c] ?? '');
          const g = (u !== undefined && c31 ? c31(u) : 0) || (c10 ? c10(c) : 0);
          if (g) return g;
          const byPost = n !== undefined ? prog.names?.().get(n) : undefined;
          return byPost ?? 0;
        };
      }
    } else {
      const builtIn = (prog as Partial<Type1>).builtIn;
      /* (Differences over the named base encoding, else over the program's own; a code an encoding leaves out is
         .notdef; a code with no encoding this check can read, as in a CFF font's own, is not judged) */
      gidOf = c => {
        if (!prog.byName) return undefined;
        const n = diffs.get(c) ?? (base ? baseName(base, c) : builtIn?.[c]);
        if (n === undefined) return base || builtIn ? 0 : undefined;
        return n === '.notdef' ? 0 : prog.byName.get(n) ?? -1;
      };
    }
  }

  /* 6.2.11.4.1-2 and 6.2.11.8: the glyph is there and is not .notdef; 6.2.11.5: its widths agree */
  let isMissing = false, isWide = false;
  for (const [c, visible] of codes) {
    const g = gidOf(c);
    if (g === undefined) continue;
    if (g === 0) { isMissing = true; continue; }
    if (g < 0 || g >= prog.glyphs) { if (visible) isMissing = true; continue; }
    if (!visible) continue;
    const pw = prog.width(g), dw = dictWidth(c);
    if (pw !== undefined && dw !== undefined && Math.abs(pw - dw) > 1) isWide = true;
  }
  if (isMissing) found.missing.add(name);
  if (isWide) found.widths.add(name);
}

/** A name of one of the named simple encodings by code */
let byUnicode: Map<number, string> | null = null;
function baseName(base: string, c: number): string | undefined {
  if (base === 'StandardEncoding') return STANDARD[c];
  if (base !== 'WinAnsiEncoding' && base !== 'MacRomanEncoding') return undefined;
  if (!byUnicode) { byUnicode = new Map(); for (const [n, u] of KNOWN) if (!byUnicode.has(u)) byUnicode.set(u, n); }
  const ch = decoder(base === 'WinAnsiEncoding' ? 'windows-1252' : 'macintosh')?.decode(new Uint8Array([c]));
  return ch === undefined || ch === '\ufffd' ? undefined : byUnicode.get(ch.codePointAt(0) ?? 0);
}
