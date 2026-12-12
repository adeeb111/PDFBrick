// Embeds a font into a PDF and writes shaped text with it. HarfBuzz shapes the text (the same
// shaper browsers use, so Bengali conjuncts, Arabic joining and kerning match the screen), and
// HarfBuzz's subsetter keeps only the glyphs used, with their original glyph ids.
import { PDFHexString, PDFName, PDFNumber, PDFArray, PDFOperator, PDFOperatorNames, type PDFDocument, type PDFRef, type PDFDict } from 'pdf-lib';
import { noteMissing } from './missing';

type HB = typeof import('harfbuzzjs');
let hbP: Promise<HB> | null = null;
const hb = () => (hbP ??= import('harfbuzzjs'));

// ---------------------------------------------------------------- HarfBuzz subsetter (raw wasm)
type Ex = Record<string, (...a: number[]) => number> & { memory: WebAssembly.Memory };
let subP: Promise<Ex> | null = null;
let wasmBytes: ArrayBuffer | null = null;
/** Tests (Node) hand the subsetter's wasm in directly; the app fetches it. */
export function setSubsetWasm(bytes: ArrayBuffer) { wasmBytes = bytes; subP = null; }
async function subsetter(): Promise<Ex> {
  subP ??= (async () => {
    let bytes = wasmBytes;
    if (!bytes) {
      const url = (await import('harfbuzzjs/dist/harfbuzz-subset.wasm?url')).default;
      bytes = await (await fetch(url)).arrayBuffer();
    }
    const { instance } = await WebAssembly.instantiate(bytes, {});
    return instance.exports as unknown as Ex;
  })();
  return subP;
}

/** Keeps the glyphs for `text` (plus what shaping can produce from it), with the same glyph ids. */
export async function subsetFont(font: Uint8Array, text: string): Promise<Uint8Array> {
  const ex = await subsetter();
  const ptr = ex.malloc(font.length);
  if (!ptr) return font; /* no memory for it here: embedded whole */
  new Uint8Array(ex.memory.buffer).set(font, ptr);
  const blob = ex.hb_blob_create(ptr, font.length, 2, 0, 0), face = ex.hb_face_create(blob, 0);
  ex.hb_blob_destroy(blob);
  const input = ex.hb_subset_input_create_or_fail();
  ex.hb_subset_input_set_flags(input, 0x2); /* RETAIN_GIDS: the ids HarfBuzz shaped with stay valid */
  const us = ex.hb_subset_input_unicode_set(input);
  // the decomposed forms too: HarfBuzz shapes a split vowel such as Bengali ো as its parts (ে + া), so the glyph for
  // each part must survive the subset or that part prints as nothing
  for (const ch of new Set(text + ' ' + text.normalize('NFD'))) ex.hb_set_add(us, ch.codePointAt(0)!);
  const sub = ex.hb_subset_or_fail(face, input);
  ex.hb_subset_input_destroy(input);
  try {
    if (!sub) return font; /* the subsetter refused this font: embed it whole */
    const rb = ex.hb_face_reference_blob(sub), off = ex.hb_blob_get_data(rb, 0), len = ex.hb_blob_get_length(rb);
    const out = new Uint8Array(ex.memory.buffer).slice(off, off + len);
    ex.hb_blob_destroy(rb); ex.hb_face_destroy(sub);
    return out.length ? out : font;
  } finally { ex.hb_face_destroy(face); ex.free(ptr); }
}

// ---------------------------------------------------------------- embedded font
/** Script of a character for shaping: complex scripts get their own runs; Latin, digits and punctuation are neutral. */
function scriptOf(c: number): string {
  if (c >= 0x0980 && c <= 0x09ff) return 'beng';
  if (c >= 0x0900 && c <= 0x097f) return 'deva';
  if ((c >= 0x0600 && c <= 0x06ff) || (c >= 0x0750 && c <= 0x077f) || (c >= 0xfb50 && c <= 0xfdff) || (c >= 0xfe70 && c <= 0xfeff)) return 'arab';
  if (c >= 0x0590 && c <= 0x05ff) return 'hebr';
  if (c >= 0x0e00 && c <= 0x0e7f) return 'thai';
  if (c >= 0x0b80 && c <= 0x0bff) return 'taml';
  if (c >= 0x0c00 && c <= 0x0c7f) return 'telu';
  if (c >= 0x0a00 && c <= 0x0a7f) return 'guru';
  if (c >= 0x0a80 && c <= 0x0aff) return 'gujr';
  if (c >= 0x0b00 && c <= 0x0b7f) return 'orya';
  if (c >= 0x0c80 && c <= 0x0cff) return 'knda';
  if (c >= 0x0d00 && c <= 0x0d7f) return 'mlym';
  if (c >= 0x0d80 && c <= 0x0dff) return 'sinh';
  if (c >= 0x0e80 && c <= 0x0eff) return 'laoo';
  if (c >= 0x1000 && c <= 0x109f) return 'mymr';
  if (c >= 0x1780 && c <= 0x17ff) return 'khmr';
  if ((c >= 0x10a0 && c <= 0x10ff) || (c >= 0x1c90 && c <= 0x1cbf) || (c >= 0x2d00 && c <= 0x2d2f)) return 'geor';
  if ((c >= 0x0530 && c <= 0x058f) || (c >= 0xfb13 && c <= 0xfb17)) return 'armn';
  if ((c >= 0x1200 && c <= 0x139f) || (c >= 0x2d80 && c <= 0x2ddf)) return 'ethi';
  return '';
}

/** Splits text where the script changes; spaces and punctuation stay with the run they follow. Offsets are in UTF-16
 *  units, as HarfBuzz's clusters are. */
export function scriptRuns(text: string): [number, string][] {
  const out: [number, string][] = [];
  let start = 0, cur = '';
  for (let i = 0; i < text.length;) {
    const c = text.codePointAt(i)!, w = c > 0xffff ? 2 : 1, sc = scriptOf(c);
    // a Latin letter after a complex run starts a new run too
    const kind = sc || (/[\p{L}\p{N}]/u.test(String.fromCodePoint(c)) ? 'latn' : '');
    if (kind && cur && kind !== cur) { out.push([start, text.slice(start, i)]); start = i; }
    if (kind) cur = kind;
    i += w;
  }
  out.push([start, text.slice(start)]);
  return out.filter(([, t]) => t.length);
}

export interface Shaped { gids: number[]; adv: number[]; dx: number[]; dy: number[]; clusterStart: boolean[]; simple: boolean; width: number;
  /** glyphs from..to (inclusive) drawn for `text` that the font's ToUnicode map cannot express: drawn inside an
   *  ActualText span (EmbeddedFont.span). Set only when there are some; the text is then not simple. */
  spans?: { from: number; to: number; text: string }[] }

/** Each glyph's operators wrapped in the ActualText spans the shaping asked for. `inner`, when given, writes a span's
 *  glyphs (from..to) itself, in the order it likes; `glyph` is then not called for them. */
export function withSpans(ef: { span(t: string): [PDFOperator, PDFOperator] }, sh: Shaped, glyph: (i: number) => PDFOperator[], inner?: (from: number, to: number) => PDFOperator[]): PDFOperator[] {
  const out: PDFOperator[] = [], at = new Map((sh.spans ?? []).map(s => [s.from, s]));
  let end = -1, close: PDFOperator | null = null;
  for (let i = 0; i < sh.gids.length; i++) {
    const s = at.get(i);
    if (s && inner && s.to >= i) { const [b, e] = ef.span(s.text); out.push(b, ...inner(i, Math.min(s.to, sh.gids.length - 1)), e); i = Math.min(s.to, sh.gids.length - 1); continue; }
    if (s) { const [b, e] = ef.span(s.text); out.push(b); end = s.to; close = e; }
    out.push(...glyph(i));
    if (i === end && close) { out.push(close); close = null; }
  }
  return out;
}

interface FkMeta { hasGlyphForCodePoint(c: number): boolean; postscriptName?: string; unitsPerEm: number; ascent: number; descent: number; capHeight?: number; italicAngle?: number; bbox: { minX: number; minY: number; maxX: number; maxY: number } }

export class EmbeddedFont {
  readonly ref: PDFRef;
  private used = new Map<number, string>();
  private exact = new Set<number>();
  private text = '';
  private constructor(private doc: PDFDocument, private bytes: Uint8Array, private hbFont: InstanceType<HB['Font']>, private H: HB,
    private meta: FkMeta, readonly fakeBold: boolean, readonly fakeItalic: boolean) {
    this.ref = doc.context.nextRef();
  }

  static async create(doc: PDFDocument, bytes: Uint8Array, fakeBold = false, fakeItalic = false): Promise<EmbeddedFont> {
    const H = await hb();
    const face = new H.Face(new H.Blob(bytes), 0);
    const font = new H.Font(face);
    const fk = (await import('./fontkit')).default.create(bytes) as unknown as FkMeta;
    return new EmbeddedFont(doc, bytes, font, H, fk, fakeBold, fakeItalic);
  }

  get upem() { return this.meta.unitsPerEm; }
  /** A glyph's width as the font's W array writes it (thousandths of the size): what a reader moves by after it. */
  pdfWidth(gid: number) { return Math.round((this.hbFont.glyphHAdvance(gid) * 1000) / this.meta.unitsPerEm); }

  /** `dir`: the direction the text is laid out in, already put in its place by the bidi rules (shapeLine); a right to
   *  left piece is drawn last part first. Without it each script run keeps its own direction, in logical order. */
  shape(text: string, dir?: 'ltr' | 'rtl'): Shaped {
    // each script shaped on its own: HarfBuzz takes one script per buffer, so "Reason: অনুমোদিত" shaped as one Latin
    // run would leave Bengali vowel signs unordered and unjoined
    const gl: { codepoint: number; cluster: number; xAdvance?: number; xOffset?: number; yOffset?: number }[] = [];
    const put = (piece: string, at: number, d?: 'ltr' | 'rtl') => {
      const runs = scriptRuns(piece);
      for (const [start, part] of d === 'rtl' ? runs.reverse() : runs) {
        const buf = new this.H.Buffer();
        buf.addText(part); buf.guessSegmentProperties();
        if (d) buf.setDirection(d === 'rtl' ? 5 : 4);
        this.H.shape(this.hbFont, buf);
        for (const g of buf.getGlyphInfosAndPositions()) gl.push({ ...g, cluster: g.cluster + start + at });
      }
    };
    /* (a word of a right-to-left line given alone, with digits in it ("۱۲", "۲۵٪"): its numbers read left to right,
       its sign after them on the left, as the line shows it; HarfBuzz would turn Arabic-Indic digits round. One that starts with a Latin letter reads from the left) */
    if (!dir && /[0-9\u0660-\u0669\u06F0-\u06F9]/.test(text) && /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(text)) for (const r of bidiRuns(text, !/^[^\p{L}]*(?![\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF])\p{L}/u.test(text))) put(r.s, r.at, r.rtl ? 'rtl' : 'ltr');
    else put(text, 0, dir);
    // cluster values are offsets into the text; each cluster's text maps its first glyph back to Unicode
    const starts = [...new Set(gl.map(g => g.cluster))].sort((a, b) => a - b);
    const clusterText = (c: number) => text.slice(c, starts[starts.indexOf(c) + 1] ?? text.length);
    const out: Shaped = { gids: [], adv: [], dx: [], dy: [], clusterStart: [], simple: true, width: 0 };
    const glyphsIn = new Map<number, number>();
    for (const g of gl) glyphsIn.set(g.cluster, (glyphsIn.get(g.cluster) ?? 0) + 1);
    let prev = -1;
    const missing: string[] = [];
    for (const g of gl) {
      const gid = g.codepoint, adv = g.xAdvance ?? 0, dx = g.xOffset ?? 0, dy = g.yOffset ?? 0;
      out.gids.push(gid); out.adv.push(adv); out.dx.push(dx); out.dy.push(dy);
      const first = g.cluster !== prev; out.clusterStart.push(first); prev = g.cluster;
      if (dx || dy || adv !== this.hbFont.glyphHAdvance(gid)) out.simple = false;
      out.width += adv;
      // the glyph for a missing letter (0) stands for nothing; a glyph that is a whole cluster maps exactly, and wins
      // over a mapping made from part of a cluster (Arabic draws a dotted letter as its base and a dot, shared by others)
      if (gid === 0) { if (!this.used.has(0)) this.used.set(0, ''); missing.push(clusterText(g.cluster)); continue; }
      if (glyphsIn.get(g.cluster) === 1 && !this.exact.has(gid)) { this.used.set(gid, clusterText(g.cluster)); this.exact.add(gid); }
      else if (!this.used.has(gid)) this.used.set(gid, first ? clusterText(g.cluster) : '');
    }
    // where the map cannot say what the glyphs stand for (a cluster of several glyphs, or a glyph mapped for another
    // letter), the cluster's text goes with them as ActualText, so copy and search read the letters as typed
    for (let i = 0; i < gl.length;) {
      let j = i + 1; while (j < gl.length && gl[j].cluster === gl[i].cluster) j++;
      const t = clusterText(gl[i].cluster);
      if (t.trim() && (j - i > 1 || this.used.get(gl[i].codepoint) !== t)) (out.spans ??= []).push({ from: i, to: j - 1, text: t });
      i = j;
    }
    if (out.spans) out.simple = false;
    /* letters this font has no glyph for print as nothing: the person is told which */
    if (missing.length) noteMissing(missing.flatMap(m => [...m].filter(ch => /[^\p{M}\p{Cf}\s]/u.test(ch) && !this.meta.hasGlyphForCodePoint(ch.codePointAt(0)!))));
    this.text += text;
    return out;
  }

  /** The operators that open and close an ActualText span (see Shaped.spans). */
  span(text: string): [PDFOperator, PDFOperator] { return actualText(this.doc, text); }

  /** Writes the font objects. Call once after all text is drawn. */
  async finalize() {
    const ctx = this.doc.context, k = 1000 / this.meta.unitsPerEm;
    const sub = await subsetFont(this.bytes, this.text);
    const ps = (this.meta.postscriptName || 'Font').replace(/[^A-Za-z0-9-]/g, '');
    const tag = Array.from({ length: 6 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('');
    const name = `${tag}+${ps}`;
    const file = ctx.flateStream(sub, { Length1: sub.length });
    const b = this.meta.bbox;
    const descriptor = ctx.obj({
      Type: 'FontDescriptor', FontName: name, Flags: 32 | (this.fakeItalic || (this.meta.italicAngle ?? 0) !== 0 ? 64 : 0),
      FontBBox: [b.minX * k, b.minY * k, b.maxX * k, b.maxY * k].map(Math.round), ItalicAngle: this.meta.italicAngle ?? 0,
      Ascent: Math.round(this.meta.ascent * k), Descent: Math.round(this.meta.descent * k), CapHeight: Math.round((this.meta.capHeight ?? this.meta.ascent * 0.7) * k), StemV: 80,
      FontFile2: ctx.register(file),
    });
    const gids = [...this.used.keys()].sort((a, c) => a - c);
    const W = PDFArray.withContext(ctx);
    for (const g of gids) { W.push(PDFNumber.of(g)); const a = PDFArray.withContext(ctx); a.push(PDFNumber.of(Math.round(this.hbFont.glyphHAdvance(g) * k))); W.push(a); }
    const cid = ctx.obj({
      Type: 'Font', Subtype: 'CIDFontType2', BaseFont: name, CIDSystemInfo: { Registry: PDFHexString.fromText('Adobe'), Ordering: PDFHexString.fromText('Identity'), Supplement: 0 },
      FontDescriptor: ctx.register(descriptor), CIDToGIDMap: 'Identity', DW: 1000,
    }) as PDFDict;
    cid.set(PDFName.of('W'), W);
    const toUni = ctx.flateStream(new TextEncoder().encode(cmap(this.used)));
    ctx.assign(this.ref, ctx.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: name, Encoding: 'Identity-H', DescendantFonts: [ctx.register(cid)], ToUnicode: ctx.register(toUni) }));
  }
}

/** A marked-content span that tells copy and search the text as typed, whatever glyphs are drawn inside it. */
export function actualText(doc: PDFDocument, s: string): [PDFOperator, PDFOperator] {
  // (the dictionary is written inline, as BDC takes it; pdf-lib's operator type lists arrays only)
  const props = doc.context.obj({ ActualText: PDFHexString.fromText(s) }) as unknown as PDFArray;
  return [PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [PDFName.of('Span'), props]), PDFOperator.of(PDFOperatorNames.EndMarkedContent)];
}

// ---------------------------------------------------------------- bidi (right to left lines with numbers and Latin)
type BidiType = 'L' | 'R' | 'AL' | 'EN' | 'AN' | 'NSM' | 'N';
const bidiType = (ch: string): BidiType => {
  const c = ch.codePointAt(0)!;
  if (/\p{M}/u.test(ch)) return 'NSM';
  if ((c >= 0x0660 && c <= 0x0669) || (c >= 0x06f0 && c <= 0x06f9) || c === 0x066b || c === 0x066c) return 'AN';
  /* (the Arabic percent sign and star go with what is around them) */
  if (c === 0x066a || c === 0x066d) return 'N';
  if (/\p{Nd}/u.test(ch)) return 'EN';
  if ((c >= 0x0600 && c <= 0x07bf) || (c >= 0x0860 && c <= 0x08ff) || (c >= 0xfb50 && c <= 0xfdff) || (c >= 0xfe70 && c <= 0xfeff)) return 'AL';
  if ((c >= 0x0590 && c <= 0x05ff) || (c >= 0x07c0 && c <= 0x085f) || (c >= 0xfb1d && c <= 0xfb4f)) return 'R';
  return /\p{L}/u.test(ch) ? 'L' : 'N';
};

/** The Unicode bidi algorithm for one line, simplified to what plain text needs (no embeddings or isolates): the
 *  line cut into runs of one direction, in the order they are seen left to right. "السعر 250 دولار" gives
 *  دولار, 250, السعر. Offsets are in UTF-16 units. A line with no right-to-left letters is one left-to-right run. */
export function bidiRuns(text: string, rtlLine = false): { at: number; s: string; rtl: boolean }[] {
  const chars = [...text];
  if (!rtlLine && !chars.some(ch => { const t = bidiType(ch); return t === 'R' || t === 'AL'; })) return text ? [{ at: 0, s: text, rtl: false }] : [];
  const types = chars.map(bidiType);
  // the paragraph's direction is its first strong letter's (or right to left: a word of such a line)
  const first = types.find(t => t === 'L' || t === 'R' || t === 'AL'), para = rtlLine ? 1 : first === 'L' ? 0 : 1;
  // a mark after a letter goes with it (W1); European digits after an Arabic letter are Arabic numbers (W2);
  // a . , : or / between two digits is part of the number (W4); digits after a left-to-right letter are L (W7)
  types.forEach((t, i) => { if (t === 'NSM') types[i] = i ? types[i - 1] : para ? 'R' : 'L'; });
  let strong: BidiType = para ? 'R' : 'L';
  types.forEach((t, i) => { if (t === 'L' || t === 'R' || t === 'AL') strong = t; else if (t === 'EN') types[i] = strong === 'AL' ? 'AN' : strong === 'L' ? 'L' : 'EN'; });
  types.forEach((t, i) => { if (t === 'N' && /^[.,:/]$/.test(chars[i]) && i > 0 && i + 1 < types.length && (types[i - 1] === 'EN' || types[i - 1] === 'AN') && types[i + 1] === types[i - 1]) types[i] = types[i - 1]; });
  // neutrals between two of the same direction take it (numbers count as right to left), else the paragraph's (N1, N2)
  const dirOf = (t: BidiType) => (t === 'L' ? 'L' : t === 'N' ? null : 'R');
  for (let i = 0; i < types.length;) {
    if (types[i] !== 'N') { i++; continue; }
    let j = i; while (j < types.length && types[j] === 'N') j++;
    const before = i ? dirOf(types[i - 1]) : para ? 'R' : 'L', after = j < types.length ? dirOf(types[j]) : para ? 'R' : 'L';
    const d = before === after ? before : para ? 'R' : 'L';
    for (let k = i; k < j; k++) types[k] = d === 'L' ? 'L' : 'R';
    i = j;
  }
  // levels (I1, I2), then runs of one level
  const level = types.map(t => (para === 0 ? (t === 'L' ? 0 : t === 'R' || t === 'AL' ? 1 : 2) : (t === 'R' || t === 'AL' ? 1 : 2)));
  const runs: { at: number; s: string; level: number }[] = [];
  let at = 0;
  chars.forEach((ch, i) => { const r = runs[runs.length - 1]; if (r && r.level === level[i]) r.s += ch; else runs.push({ at, s: ch, level: level[i] }); at += ch.length; });
  // L2: from the highest level down to the lowest odd one, every stretch at that level or higher is turned round
  const max = Math.max(...runs.map(r => r.level)), minOdd = Math.min(...runs.map(r => r.level).filter(l => l % 2)) || 1;
  for (let l = max; l >= minOdd; l--) {
    for (let i = 0; i < runs.length;) {
      if (runs[i].level < l) { i++; continue; }
      let j = i; while (j < runs.length && runs[j].level >= l) j++;
      runs.splice(i, j - i, ...runs.slice(i, j).reverse());
      i = j;
    }
  }
  return runs.map(r => ({ at: r.at, s: r.s, rtl: r.level % 2 === 1 }));
}

const hex4 = (n: number) => n.toString(16).padStart(4, '0').toUpperCase();
export const gidHex = (gids: number[]) => PDFHexString.of(gids.map(hex4).join(''));

function cmap(used: Map<number, string>): string {
  const entries = [...used].filter(([, s]) => s).map(([g, s]) => `<${hex4(g)}> <${[...s].map(ch => { const c = ch.codePointAt(0)!; if (c < 0x10000) return hex4(c); const v = c - 0x10000; return hex4(0xD800 + (v >> 10)) + hex4(0xDC00 + (v & 0x3FF)); }).join('')}>`);
  const chunks: string[] = [];
  for (let i = 0; i < entries.length; i += 100) chunks.push(`${Math.min(100, entries.length - i)} beginbfchar\n${entries.slice(i, i + 100).join('\n')}\nendbfchar`);
  return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${chunks.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
}
