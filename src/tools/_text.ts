// Text that tools stamp on pages (watermarks, page numbers, Bates numbers): any language, with
// fonts embedded as subsets and shaped by HarfBuzz, drawn in the page's displayed orientation.
import {
  PDFDocument, pushGraphicsState, popGraphicsState, concatTransformationMatrix, beginText, endText, setFontAndSize,
  setTextMatrix, showText, setFillingRgbColor, setGraphicsState, rgb, setTextRenderingMode, TextRenderingMode, PDFOperator, PDFOperatorNames, PDFNumber, PDFHexString, PDFString, PDFArray, type PDFPage, type PDFRef,
} from 'pdf-lib';
import { EmbeddedFont, gidHex, withSpans } from '../text/embed';
import { faceFor, type LoadedFace } from '../text/fonts';
import { shapeLine } from '../text/line';
import { displayMatrix, shownMatrix } from '../draw/pdf';
import { shownSize } from '../core/page-size';

export interface Stamp { s: string; x: number; y: number; size: number; color: string; anchor?: 'start' | 'middle' | 'end'; rotate?: number; opacity?: number; bold?: boolean }

const hexRgb = (c: string) => { const n = parseInt(c.replace('#', ''), 16) || 0; return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };

const setHorizontalScaling = (pct: number) => PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [PDFNumber.of(pct)]);

/** A word for an invisible layer: its box as shown. `turn`: quarter turns clockwise that set the word upright; it is
 *  written along the way it reads. */
export interface Unseen { s: string; x: number; y: number; w: number; h: number; turn?: number }
/** Whether an upside-down word goes on on the line of the one before it (to its left, as shown). */
const sameLine = (a: Unseen, b: Unseen) => b.turn === 2 && b.x + b.w / 2 < a.x && Math.abs(a.y + a.h / 2 - b.y - b.h / 2) < Math.min(a.h, b.h) / 2 && Math.max(a.h, b.h) < Math.min(a.h, b.h) * 2.5;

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

  /** A word's letters as an invisible layer writes them: the font, a code for each and how far it reaches, in ems. */
  private async letters(s: string): Promise<{ key: string; ref: PDFRef; codes: string[]; adv: number[] }> {
    const face = await faceFor(s, 'Noto Sans', false, false);
    const cps = [...s].map(c => c.codePointAt(0)!).filter(c => c > 32);
    // shaped glyphs map back to text one glyph at a time, which cannot say what Arabic joined forms and dots, Indic
    // conjuncts and vowel signs (several glyphs to one letter, one to several, reordered) stand for: the layer read
    // back garbled. Only Latin, Greek and Cyrillic words, whose glyphs are their letters, use the real font.
    const shaped = /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}\p{P}\p{S}\s]*$/u.test(s);
    if (!face || !shaped || !cps.every(c => face.fk.hasGlyphForCodePoint(c))) {
      // the shapeless Unicode font carries the words, one code per UTF-16 unit; a right-to-left word is written in
      // the order it is seen (last letter first), as every PDF stores such text, so readers turn it back the right way
      const chars = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u.test(s) ? [...s].reverse() : [...s];
      const units = chars.flatMap(ch => { const c = ch.charCodeAt(0); return ch.length > 1 ? [c, ch.charCodeAt(1)] : [c]; });
      return { key: 'OrkU', ref: this.plainFont(), codes: units.map(u => u.toString(16).padStart(4, '0')), adv: units.map(() => 1) };
    }
    let ef = this.fonts.get(face.key);
    if (!ef) { ef = await EmbeddedFont.create(this.doc, face.bytes, false, false); this.fonts.set(face.key, ef); }
    const sh = ef.shape(s);
    return { key: 'OrkO', ref: ef.ref, codes: sh.gids.map(g => gidHex([g]).asString()), adv: sh.adv.map(a => a / ef!.upem) };
  }

  async invisible(page: PDFPage, words: Unseen[]) {
    const ops: PDFOperator[] = [pushGraphicsState(), concatTransformationMatrix(...displayMatrix(page)), beginText(), setTextRenderingMode(TextRenderingMode.Invisible)];
    const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
    for (let i = 0; i < words.length;) {
      const wd = words[i], { x, y, w, h, turn = 0 } = wd, long = turn % 2 ? h : w, high = turn % 2 ? w : h, first = await this.letters(wd.s);
      const name = page.node.newFontDictionary(first.key, first.ref);
      i++;
      if (turn === 2) {
        /* (readers put pieces of text on one line in their order from the left: an upside-down line's words, a piece each,
           came back last word first. Such a line is one piece, with every letter still at its own word's place) */
        const line = [{ wd, l: first }];
        for (; i < words.length && sameLine(words[i - 1], words[i]); i++) { const l = await this.letters(words[i].s); if (l.ref !== first.ref) break; line.push({ wd: words[i], l }); }
        /* (as wide as the line's widest word needs, bar an odd one: a letter drawn narrower than its place would leave a
           gap, which readers take for a space) */
        const size = Math.max(2, Math.max(...line.map(q => q.wd.h)) * 0.85), wides = line.map(q => q.wd.w / size / (sum(q.l.adv) || 1)), wide = Math.min(Math.max(...wides), (sum(wides) / wides.length) * 1.6) || 1, em = size * wide;
        const gap = await this.letters(' '), said = PDFArray.withContext(this.doc.context), put = (code: string, back: number) => { said.push(PDFHexString.of(code)); said.push(PDFNumber.of(Math.round(back * 1e6) / 1e3)); };
        let at = x + w;
        for (const q of line) {
          const from = q.wd.x + q.wd.w, own = q.wd.w / (sum(q.l.adv) || 1);
          if (q !== line[0] && gap.ref === first.ref) put(gap.codes[0], gap.adv[0] - (at - from) / em); else if (q !== line[0]) said.push(PDFNumber.of(Math.round((from - at) / em * 1e6) / 1e3));
          q.l.codes.forEach((c, k) => put(c, q.l.adv[k] * (1 - own / em)));
          at = q.wd.x;
        }
        ops.push(setFontAndSize(name, size), setHorizontalScaling(wide * 100), setTextMatrix(-1, 0, 0, 1, x + w, sum(line.map(q => q.wd.y + q.wd.h * 0.2)) / line.length), PDFOperator.of(PDFOperatorNames.ShowTextAdjusted, [said]));
        continue;
      }
      const place = turn === 1 ? setTextMatrix(0, -1, -1, 0, x + w * 0.8, y + h) : turn === 3 ? setTextMatrix(0, 1, 1, 0, x + w * 0.2, y) : setTextMatrix(1, 0, 0, -1, x, y + h * 0.8);
      const size = Math.max(2, high * 0.85), natural = sum(first.adv) * size;
      ops.push(setFontAndSize(name, size), setHorizontalScaling(natural > 0 ? (long / natural) * 100 : 100), place, showText(PDFHexString.of(first.codes.join(''))));
    }
    ops.push(endText(), popGraphicsState());
    page.pushOperators(...ops);
  }

  async finish() { for (const f of this.fonts.values()) await f.finalize(); }
}
