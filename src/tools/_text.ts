// Text that tools stamp on pages (watermarks, page numbers, Bates numbers): any language, with
// fonts embedded as subsets and shaped by HarfBuzz, drawn in the page's displayed orientation.
import {
  PDFDocument, pushGraphicsState, popGraphicsState, concatTransformationMatrix, beginText, endText, setFontAndSize,
  setTextMatrix, showText, setFillingRgbColor, setGraphicsState, rgb, setTextRenderingMode, TextRenderingMode, PDFOperator, PDFOperatorNames, PDFNumber, PDFHexString, PDFString, type PDFPage, type PDFRef,
} from 'pdf-lib';
import { EmbeddedFont, gidHex, withSpans } from '../text/embed';
import { faceFor, type LoadedFace } from '../text/fonts';
import { shapeLine } from '../text/line';
import { displayMatrix, shownMatrix } from '../draw/pdf';
import { shownSize } from '../core/page-size';

export interface Stamp { s: string; x: number; y: number; size: number; color: string; anchor?: 'start' | 'middle' | 'end'; rotate?: number; opacity?: number; bold?: boolean }

const hexRgb = (c: string) => { const n = parseInt(c.replace('#', ''), 16) || 0; return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };

const setHorizontalScaling = (pct: number) => PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [PDFNumber.of(pct)]);

export class Stamper {
  private fonts = new Map<string, EmbeddedFont>();
  constructor(private doc: PDFDocument) {}

  /** Size of a page as displayed (its crop box, rotation and /UserUnit applied), in points: the space draw() places
   *  stamps in. */
  static size(page: PDFPage) { return shownSize(page); }

  /** Characters drawn as empty boxes so far (no font here has them), for telling the person. */
  readonly missing = new Set<string>();
  private embed = async (face: LoadedFace) => {
    let ef = this.fonts.get(face.key);
    if (!ef) { ef = await EmbeddedFont.create(this.doc, face.bytes, face.fakeBold, false); this.fonts.set(face.key, ef); }
    return ef;
  };

  /** How wide text is drawn at a size, in points, in the fonts draw() would use (for wrapping lines). */
  async width(s: string, size: number, bold = false) {
    return (await shapeLine(s, 'Noto Sans', bold, false, this.embed)).width * size;
  }

  async draw(page: PDFPage, stamps: Stamp[]) {
    const ops: PDFOperator[] = [pushGraphicsState(), concatTransformationMatrix(...shownMatrix(page))];
    for (const st of stamps) {
      // each part in a font that has its letters, and right-to-left words in reading order with the numbers among them
      const line = await shapeLine(st.s, 'Noto Sans', !!st.bold, false, this.embed);
      if (!line.pieces.length) continue;
      line.missing.forEach(c => this.missing.add(c));
      const w = line.width * st.size;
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
      ops.push(setFillingRgbColor(cl.red, cl.green, cl.blue), beginText());
      for (const p of line.pieces) {
        const sh = p.sh, k = st.size / p.ef.upem, x0 = off + p.x * st.size;
        ops.push(setFontAndSize(page.node.newFontDictionary('OrkS', p.ef.ref), st.size));
        if (sh.simple) ops.push(setTextMatrix(1, 0, 0, -1, x0, st.size * 0.35), showText(gidHex(sh.gids)));
        // (Arabic and Indic glyphs that are not their letters one by one carry the letters as ActualText)
        else { let pen = 0; ops.push(...withSpans(p.ef, sh, i => { const o = [setTextMatrix(1, 0, 0, -1, x0 + (pen + sh.dx[i]) * k, st.size * 0.35 - sh.dy[i] * k), showText(gidHex([sh.gids[i]]))]; pen += sh.adv[i]; return o; })); }
      }
      ops.push(endText(), popGraphicsState());
    }
    ops.push(popGraphicsState());
    page.pushOperators(...ops);
  }

  /** OCR text: invisible (selectable, searchable) words stretched over where they appear in the scan. */
  /** A font with no shapes for invisible text in scripts PDFBrick carries no font for (Chinese, Japanese, Korean,
   *  Tamil, Telugu…) and in scripts whose glyphs are not their letters (Arabic, Indic): the words are never drawn, so only what they say matters, and that is in its ToUnicode map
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

  async invisible(page: PDFPage, words: { s: string; x: number; y: number; w: number; h: number; /** quarter turns clockwise that set the word upright: it is written along the way it reads */ turn?: number }[]) {
    const ops: PDFOperator[] = [pushGraphicsState(), concatTransformationMatrix(...displayMatrix(page)), beginText(), setTextRenderingMode(TextRenderingMode.Invisible)];
    for (const wd of words) {
      const { x, y, w, h, turn = 0 } = wd, long = turn % 2 ? h : w, high = turn % 2 ? w : h;
      const place = turn === 1 ? setTextMatrix(0, -1, -1, 0, x + w * 0.8, y + h) : turn === 2 ? setTextMatrix(-1, 0, 0, 1, x + w, y + h * 0.2)
        : turn === 3 ? setTextMatrix(0, 1, 1, 0, x + w * 0.2, y) : setTextMatrix(1, 0, 0, -1, x, y + h * 0.8);
      const face = await faceFor(wd.s, 'Noto Sans', false, false);
      const cps = [...wd.s].map(c => c.codePointAt(0)!).filter(c => c > 32);
      // shaped glyphs map back to text one glyph at a time, which cannot say what Arabic joined forms and dots, Indic
      // conjuncts and vowel signs (several glyphs to one letter, one to several, reordered) stand for: the layer read
      // back garbled. Only Latin, Greek and Cyrillic words, whose glyphs are their letters, use the real font.
      const shaped = /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}\p{P}\p{S}\s]*$/u.test(wd.s);
      if (!face || !shaped || !cps.every(c => face.fk.hasGlyphForCodePoint(c))) {
        // the shapeless Unicode font carries the words, one code per UTF-16 unit; a right-to-left word is written in
        // the order it is seen (last letter first), as every PDF stores such text, so readers turn it back the right way
        const name = page.node.newFontDictionary('OrkU', this.plainFont()), size = Math.max(2, high * 0.85);
        const chars = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u.test(wd.s) ? [...wd.s].reverse() : [...wd.s];
        const units = chars.flatMap(ch => { const c = ch.charCodeAt(0); return ch.length > 1 ? [c, ch.charCodeAt(1)] : [c]; });
        const natural = units.length * size;
        ops.push(setFontAndSize(name, size), setHorizontalScaling(natural > 0 ? (long / natural) * 100 : 100), place, showText(PDFHexString.of(units.map(u => u.toString(16).padStart(4, '0')).join(''))));
        continue;
      }
      let ef = this.fonts.get(face.key);
      if (!ef) { ef = await EmbeddedFont.create(this.doc, face.bytes, false, false); this.fonts.set(face.key, ef); }
      const name = page.node.newFontDictionary('OrkO', ef.ref);
      const size = Math.max(2, high * 0.85), sh = ef.shape(wd.s), natural = (sh.width * size) / ef.upem;
      ops.push(setFontAndSize(name, size), setHorizontalScaling(natural > 0 ? (long / natural) * 100 : 100), place, showText(gidHex(sh.gids)));
    }
    ops.push(endText(), popGraphicsState());
    page.pushOperators(...ops);
  }

  async finish() { for (const f of this.fonts.values()) await f.finalize(); }
}
