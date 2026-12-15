// A form answer drawn here when pdf-lib cannot: scripts whose letters change with their neighbours (Bengali, Arabic,
// Hindi, Thai…), and answers that need more than one font. Readers given only the value show such a field empty or as
// dots, as most form fonts have Latin letters alone. Shaped by HarfBuzz, as stamps and Write documents are.
import {
  PDFDropdown, PDFTextField, TextAlignment, pushGraphicsState, popGraphicsState, beginText, endText, setFontAndSize, setTextMatrix, showText,
  setFillingGrayscaleColor, setFillingRgbColor, setFillingCmykColor, setStrokingColor, setFillingColor, setLineWidth, rectangle, fill, stroke, clip, endPath, beginMarkedContent, endMarkedContent,
  componentsToColor, PDFName, type PDFDocument, type PDFField, type PDFOperator, type PDFRef,
} from 'pdf-lib';
import { EmbeddedFont, gidHex, withSpans } from '../text/embed';
import { shapeLine, type ShapedLine } from '../text/line';
import type { LoadedFace } from '../text/fonts';

/** The fonts drawn with in one document: `finish` writes them, once every field is drawn. */
export class ShapedFields {
  private fonts = new Map<string, EmbeddedFont>();
  private used = new Set<EmbeddedFont>();
  constructor(private doc: PDFDocument) {}
  get drew() { return this.used.size > 0; }
  async finish() { for (const f of this.used) await f.finalize(); }

  private embed = async (face: LoadedFace) => {
    let ef = this.fonts.get(face.key);
    if (!ef) { ef = await EmbeddedFont.create(this.doc, face.bytes, face.fakeBold, false); this.fonts.set(face.key, ef); }
    return ef;
  };
  private line = (s: string) => shapeLine(s, 'Noto Sans', false, false, this.embed);

  /** Draws the field's answer in each place it shows. False, with the field as it was, when it has to be left for the
   *  reader: a password, one letter to a box, a box turned on its side, or a letter no font here has. */
  async draw(f: PDFField): Promise<boolean> {
    const text = f instanceof PDFTextField ? f.getText() ?? '' : f instanceof PDFDropdown ? f.getSelected()[0] ?? '' : '';
    if (!text || (f instanceof PDFTextField && (f.isPassword() || f.isCombed()))) return false;
    const widgets = f.acroField.getWidgets();
    if (!widgets.length || widgets.some(w => (w.getAppearanceCharacteristics()?.getRotation() ?? 0) % 360)) return false;
    const multi = f instanceof PDFTextField && f.isMultiline(), align = f instanceof PDFTextField ? f.getAlignment() : TextAlignment.Left;
    /* each word's width once, in em: the lines are then broken at any size without shaping again */
    const paras: { words: { s: string; w: number }[]; space: number }[] = [];
    for (const p of multi ? text.split(/\r\n|\r|\n/) : [text.replace(/\s*[\r\n]+\s*/g, ' ')]) {
      const words: { s: string; w: number }[] = [];
      for (const s of multi ? p.split(' ') : [p]) { const l = await this.line(s); if (l.missing.length) return false; words.push({ s, w: l.width }); }
      /* (a space is as wide as the font beside it makes it, so it is measured in the paragraph) */
      const gaps = words.length - 1, whole = gaps ? (await this.line(p)).width : 0;
      paras.push({ words, space: gaps ? Math.max(0, (whole - words.reduce((n, x) => n + x.w, 0)) / gaps) : 0 });
    }
    const lead = 1.35;
    const lines = (room: number) => paras.flatMap(({ words, space }) => {
      const out: string[] = []; let cur: string[] = [], w = 0;
      for (const x of words) { if (cur.length && w + space + x.w > room) { out.push(cur.join(' ')); cur = []; w = 0; } w += (cur.length ? space : 0) + x.w; cur.push(x.s); }
      return [...out, cur.join(' ')];
    });

    const made: PDFRef[] = [];
    for (const w of widgets) {
      const r = w.getRectangle(), W = Math.abs(r.width), H = Math.abs(r.height), ap = w.getAppearanceCharacteristics(), bw = w.getBorderStyle()?.getWidth() ?? 0, pad = bw + 2;
      const inW = Math.max(1, W - 2 * pad), inH = Math.max(1, H - 2 * bw - 2);
      /* the size and colour the form asks for; size 0 is "what fits" */
      const da = [w.getDefaultAppearance(), f.acroField.getDefaultAppearance(), this.doc.getForm().acroForm.dict.lookup(PDFName.of('DA'))?.toString()].find(d => d && /Tf/.test(d)) ?? '';
      let size = Math.abs(Number(/(-?[\d.]+)\s+Tf/.exec(da)?.[1] ?? 0));
      if (!size) {
        size = multi ? 12 : Math.min(inH / lead, inW / Math.max(0.01, paras[0].words[0].w));
        if (multi) while (size > 4 && (lines(inW / size).length * size * lead > inH)) size -= 1;
        size = Math.max(4, size);
      }
      const set: ShapedLine[] = [];
      for (const s of multi ? lines(inW / size) : [paras[0].words[0].s]) set.push(await this.line(s));

      const ops: PDFOperator[] = [pushGraphicsState()], bg = componentsToColor(ap?.getBackgroundColor()), edge = componentsToColor(ap?.getBorderColor());
      if (bg) ops.push(setFillingColor(bg), rectangle(0, 0, W, H), fill());
      if (edge && bw) ops.push(setStrokingColor(edge), setLineWidth(bw), rectangle(bw / 2, bw / 2, W - bw, H - bw), stroke());
      ops.push(popGraphicsState(), beginMarkedContent('Tx'), pushGraphicsState(), rectangle(bw, bw, W - 2 * bw, H - 2 * bw), clip(), endPath(), colour(da), beginText());
      const names = new Map<EmbeddedFont, string>(), font = (ef: EmbeddedFont) => { let n = names.get(ef); if (!n) { n = `PBF${names.size}`; names.set(ef, n); this.used.add(ef); } return n; };
      set.forEach((l, k) => {
        const wide = l.width * size, x0 = align === TextAlignment.Center ? (W - wide) / 2 : align === TextAlignment.Right ? W - pad - wide : pad;
        /* (one line sits in the middle of its box, several start at the top) */
        const y = multi ? H - bw - 1 - size * (1 + k * lead) : H / 2 - size * 0.35;
        for (const p of l.pieces) {
          const em = size / p.ef.upem, sh = p.sh; let pen = x0 + p.x * size;
          ops.push(setFontAndSize(font(p.ef), size));
          ops.push(...withSpans(p.ef, sh, i => { const o = [setTextMatrix(1, 0, 0, 1, pen + sh.dx[i] * em, y + sh.dy[i] * em), showText(gidHex([sh.gids[i]]))]; pen += sh.adv[i] * em; return o; }));
        }
      });
      ops.push(endText(), popGraphicsState(), endMarkedContent());
      made.push(this.doc.context.register(this.doc.context.formXObject(ops, { BBox: this.doc.context.obj([0, 0, W, H]), Resources: this.doc.context.obj({ Font: Object.fromEntries([...names].map(([ef, n]) => [n, ef.ref])) }) })));
    }
    widgets.forEach((w, i) => { w.dict.delete(PDFName.of('AP')); w.setNormalAppearance(made[i]); });
    f.acroField.dict.delete(PDFName.of('RV')); /* (a formatted copy of the old answer, which some readers show instead) */
    return true;
  }
}

/** The text colour in a field's default appearance ("0 0 0.5 rg /Helv 9 Tf"); black when it names none. */
function colour(da: string): PDFOperator {
  const m = /((?:-?[\d.]+\s+)+)(g|rg|k)(?=\s|$)/.exec(da), n = (m?.[1] ?? '').trim().split(/\s+/).map(Number);
  if (m?.[2] === 'rg' && n.length >= 3) { const [r, g, b] = n.slice(-3); return setFillingRgbColor(r, g, b); }
  if (m?.[2] === 'k' && n.length >= 4) { const [c, y, e, k] = n.slice(-4); return setFillingCmykColor(c, y, e, k); }
  return setFillingGrayscaleColor(m?.[2] === 'g' ? n[n.length - 1] : 0);
}
