// Embeds a font into a PDF and writes shaped text with it. HarfBuzz shapes the text (the same
// shaper browsers use, so Bengali conjuncts, Arabic joining and kerning match the screen), and
// HarfBuzz's subsetter keeps only the glyphs used, with their original glyph ids.
import { PDFHexString, PDFName, PDFNumber, PDFArray, type PDFDocument, type PDFRef, type PDFDict } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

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

export interface Shaped { gids: number[]; adv: number[]; dx: number[]; dy: number[]; clusterStart: boolean[]; simple: boolean; width: number }

interface FkMeta { postscriptName?: string; unitsPerEm: number; ascent: number; descent: number; capHeight?: number; italicAngle?: number; bbox: { minX: number; minY: number; maxX: number; maxY: number } }

export class EmbeddedFont {
  readonly ref: PDFRef;
  private used = new Map<number, string>();
  private text = '';
  private constructor(private doc: PDFDocument, private bytes: Uint8Array, private hbFont: InstanceType<HB['Font']>, private H: HB,
    private meta: FkMeta, readonly fakeBold: boolean, readonly fakeItalic: boolean) {
    this.ref = doc.context.nextRef();
  }

  static async create(doc: PDFDocument, bytes: Uint8Array, fakeBold = false, fakeItalic = false): Promise<EmbeddedFont> {
    const H = await hb();
    const face = new H.Face(new H.Blob(bytes), 0);
    const font = new H.Font(face);
    const fk = fontkit.create(bytes) as unknown as FkMeta;
    return new EmbeddedFont(doc, bytes, font, H, fk, fakeBold, fakeItalic);
  }

  get upem() { return this.meta.unitsPerEm; }

  shape(text: string): Shaped {
    // each script shaped on its own: HarfBuzz takes one script per buffer, so "Reason: অনুমোদিত" shaped as one Latin
    // run would leave Bengali vowel signs unordered and unjoined
    const gl: { codepoint: number; cluster: number; xAdvance?: number; xOffset?: number; yOffset?: number }[] = [];
    for (const [start, part] of scriptRuns(text)) {
      const buf = new this.H.Buffer();
      buf.addText(part); buf.guessSegmentProperties();
      this.H.shape(this.hbFont, buf);
      for (const g of buf.getGlyphInfosAndPositions()) gl.push({ ...g, cluster: g.cluster + start });
    }
    // cluster values are offsets into the text; each cluster's text maps its first glyph back to Unicode
    const starts = [...new Set(gl.map(g => g.cluster))].sort((a, b) => a - b);
    const clusterText = (c: number) => text.slice(c, starts[starts.indexOf(c) + 1] ?? text.length);
    const out: Shaped = { gids: [], adv: [], dx: [], dy: [], clusterStart: [], simple: true, width: 0 };
    let prev = -1;
    for (const g of gl) {
      const gid = g.codepoint, adv = g.xAdvance ?? 0, dx = g.xOffset ?? 0, dy = g.yOffset ?? 0;
      out.gids.push(gid); out.adv.push(adv); out.dx.push(dx); out.dy.push(dy);
      const first = g.cluster !== prev; out.clusterStart.push(first); prev = g.cluster;
      if (dx || dy || adv !== this.hbFont.glyphHAdvance(gid)) out.simple = false;
      out.width += adv;
      if (!this.used.has(gid)) this.used.set(gid, first ? clusterText(g.cluster) : '');
    }
    this.text += text;
    return out;
  }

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

const hex4 = (n: number) => n.toString(16).padStart(4, '0').toUpperCase();
export const gidHex = (gids: number[]) => PDFHexString.of(gids.map(hex4).join(''));

function cmap(used: Map<number, string>): string {
  const entries = [...used].filter(([, s]) => s).map(([g, s]) => `<${hex4(g)}> <${[...s].map(ch => { const c = ch.codePointAt(0)!; if (c < 0x10000) return hex4(c); const v = c - 0x10000; return hex4(0xD800 + (v >> 10)) + hex4(0xDC00 + (v & 0x3FF)); }).join('')}>`);
  const chunks: string[] = [];
  for (let i = 0; i < entries.length; i += 100) chunks.push(`${Math.min(100, entries.length - i)} beginbfchar\n${entries.slice(i, i + 100).join('\n')}\nendbfchar`);
  return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${chunks.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
}
