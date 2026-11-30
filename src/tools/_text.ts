// Text that tools stamp on pages (watermarks, page numbers, Bates numbers): any language, with
// fonts embedded as subsets and shaped by HarfBuzz, drawn in the page's displayed orientation.
import {
  PDFDocument, pushGraphicsState, popGraphicsState, concatTransformationMatrix, beginText, endText, setFontAndSize,
  setTextMatrix, showText, setFillingRgbColor, setGraphicsState, rgb, setTextRenderingMode, TextRenderingMode, PDFOperator, PDFOperatorNames, PDFNumber, PDFHexString, PDFString, type PDFPage, type PDFRef,
} from 'pdf-lib';
import { EmbeddedFont, gidHex } from '../text/embed';
import { faceFor } from '../text/fonts';
import { displayMatrix } from '../draw/pdf';

export interface Stamp { s: string; x: number; y: number; size: number; color: string; anchor?: 'start' | 'middle' | 'end'; rotate?: number; opacity?: number; bold?: boolean }

const hexRgb = (c: string) => { const n = parseInt(c.replace('#', ''), 16) || 0; return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };

const setHorizontalScaling = (pct: number) => PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [PDFNumber.of(pct)]);

export class Stamper {
  private fonts = new Map<string, EmbeddedFont>();
  constructor(private doc: PDFDocument) {}

  /** Size of a page as displayed (rotation applied), in points. */
  static size(page: PDFPage) { const { width, height } = page.getSize(); const r = page.getRotation().angle % 180 !== 0; return r ? { w: height, h: width } : { w: width, h: height }; }

  async draw(page: PDFPage, stamps: Stamp[]) {
    const ops: PDFOperator[] = [pushGraphicsState(), concatTransformationMatrix(...displayMatrix(page))];
    for (const st of stamps) {
      const face = await faceFor(st.s, 'Noto Sans', !!st.bold, false);
      if (!face) continue;
      let ef = this.fonts.get(face.key);
      if (!ef) { ef = await EmbeddedFont.create(this.doc, face.bytes, face.fakeBold, false); this.fonts.set(face.key, ef); }
      const name = page.node.newFontDictionary('OrkS', ef.ref);
      const sh = ef.shape(st.s), k = st.size / ef.upem, w = sh.width * k;
      const off = st.anchor === 'middle' ? -w / 2 : st.anchor === 'end' ? -w : 0;
      ops.push(pushGraphicsState());
      if (st.opacity != null && st.opacity < 1) {
        const gs = page.node.newExtGState('OrkSG', this.doc.context.obj({ Type: 'ExtGState', ca: st.opacity, CA: st.opacity }));
        ops.push(setGraphicsState(gs));
      }
      const a = ((st.rotate ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      // rotate about the anchor point; y down, so the text matrix flips glyphs upright
      ops.push(concatTransformationMatrix(c, s, -s, c, st.x, st.y));
      const cl = hexRgb(st.color);
      ops.push(setFillingRgbColor(cl.red, cl.green, cl.blue), beginText(), setFontAndSize(name, st.size));
      if (sh.simple) ops.push(setTextMatrix(1, 0, 0, -1, off, st.size * 0.35), showText(gidHex(sh.gids)));
      else { let pen = 0; sh.gids.forEach((g, i) => { ops.push(setTextMatrix(1, 0, 0, -1, off + (pen + sh.dx[i]) * k, st.size * 0.35 - sh.dy[i] * k), showText(gidHex([g]))); pen += sh.adv[i]; }); }
      ops.push(endText(), popGraphicsState());
    }
    ops.push(popGraphicsState());
    page.pushOperators(...ops);
  }

  /** OCR text: invisible (selectable, searchable) words stretched over where they appear in the scan. */
  /** A font with no shapes for invisible text in scripts PDFBrick carries no font for (Chinese, Japanese, Korean,
   *  Tamil, Telugu…): the words are never drawn, so only what they say matters, and that is in its ToUnicode map
   *  (each code is its own UTF-16 character). Search and copy read them; nothing is shown. */
  private unicodeFont: PDFRef | null = null;
  private plainFont(): PDFRef {
    if (this.unicodeFont) return this.unicodeFont;
    const ctx = this.doc.context, hex = (n: number) => n.toString(16).padStart(4, '0').toUpperCase();
    const ranges = Array.from({ length: 256 }, (_, hi) => `<${hex(hi << 8)}> <${hex((hi << 8) | 0xff)}> <${hex(hi << 8)}>`);
    const cmap = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${[0, 100, 200].map(k => { const part = ranges.slice(k, k + 100); return `${part.length} beginbfrange\n${part.join('\n')}\nendbfrange`; }).join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
    const toUnicode = ctx.register(ctx.flateStream(new TextEncoder().encode(cmap)));
    const desc = ctx.register(ctx.obj({ Type: 'FontDescriptor', FontName: 'PDFBrickUnicode', Flags: 4, FontBBox: [0, -200, 1000, 800], ItalicAngle: 0, Ascent: 800, Descent: -200, CapHeight: 700, StemV: 80 }));
    const cid = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: 'PDFBrickUnicode', CIDSystemInfo: ctx.obj({ Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 }), FontDescriptor: desc, DW: 1000, CIDToGIDMap: 'Identity' }));
    this.unicodeFont = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: 'PDFBrickUnicode', Encoding: 'Identity-H', DescendantFonts: [cid], ToUnicode: toUnicode }));
    return this.unicodeFont;
  }

  async invisible(page: PDFPage, words: { s: string; x: number; y: number; w: number; h: number }[]) {
    const ops: PDFOperator[] = [pushGraphicsState(), concatTransformationMatrix(...displayMatrix(page)), beginText(), setTextRenderingMode(TextRenderingMode.Invisible)];
    for (const wd of words) {
      const face = await faceFor(wd.s, 'Noto Sans', false, false);
      const cps = [...wd.s].map(c => c.codePointAt(0)!).filter(c => c > 32);
      if (!face || !cps.every(c => face.fk.hasGlyphForCodePoint(c))) {
        // no font here has these letters: the shapeless Unicode font carries them, one code per UTF-16 unit
        const name = page.node.newFontDictionary('OrkU', this.plainFont()), size = Math.max(2, wd.h * 0.85);
        const units = [...wd.s].flatMap(ch => { const c = ch.charCodeAt(0); return ch.length > 1 ? [c, ch.charCodeAt(1)] : [c]; });
        const natural = units.length * size;
        ops.push(setFontAndSize(name, size), setHorizontalScaling(natural > 0 ? (wd.w / natural) * 100 : 100), setTextMatrix(1, 0, 0, -1, wd.x, wd.y + wd.h * 0.8), showText(PDFHexString.of(units.map(u => u.toString(16).padStart(4, '0')).join(''))));
        continue;
      }
      let ef = this.fonts.get(face.key);
      if (!ef) { ef = await EmbeddedFont.create(this.doc, face.bytes, false, false); this.fonts.set(face.key, ef); }
      const name = page.node.newFontDictionary('OrkO', ef.ref);
      const size = Math.max(2, wd.h * 0.85), sh = ef.shape(wd.s), natural = (sh.width * size) / ef.upem;
      ops.push(setFontAndSize(name, size), setHorizontalScaling(natural > 0 ? (wd.w / natural) * 100 : 100), setTextMatrix(1, 0, 0, -1, wd.x, wd.y + wd.h * 0.8), showText(gidHex(sh.gids)));
    }
    ops.push(endText(), popGraphicsState());
    page.pushOperators(...ops);
  }

  async finish() { for (const f of this.fonts.values()) await f.finalize(); }
}
