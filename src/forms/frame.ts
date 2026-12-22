// The border and background of a form field's box, kept when its answer is drawn again.
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFStream, type PDFDocument, type PDFField } from 'pdf-lib';
import { streamText, tokens } from '../core/content';

type Widget = ReturnType<PDFField['acroField']['getWidgets']>[number];
const N = PDFName.of('N'), AP = PDFName.of('AP');
/* what a frame is drawn with: lines, areas and their colours, nothing that names a font, a picture or a pattern */
const FRAME = new Set('q Q cm w J j M d m l c v y h re n W W* S s f F f* B B* b b* g G rg RG k K'.split(' '));
const PAINT = new Set('S s f F f* B B* b b*'.split(' '));

const stream = (w: Widget) => { const ap = w.dict.lookup(AP), n = ap instanceof PDFDict ? ap.lookup(N) : undefined; return n instanceof PDFStream ? n : undefined; };
const boxOf = (s: PDFStream) => { const b = s.dict.lookup(PDFName.of('BBox')); return b instanceof PDFArray ? b.asArray().map(v => (v instanceof PDFNumber ? v.asNumber() : NaN)) : []; };

/** Called before a box's answer is drawn again. A border with a colour and no width said is 1 pt wide (or as wide as the
 *  older /Border says), which pdf-lib takes as none: the width is written out. A box that says neither border nor
 *  background may still have them in its old drawing, before the answer (/Tx BMC): what is returned puts that part under
 *  the new drawing. */
export function keepFrame(doc: PDFDocument, w: Widget): () => void {
  const ap = w.getAppearanceCharacteristics(), edge = !!ap?.getBorderColor()?.length;
  if (edge && !w.getBorderStyle()) {
    const b = w.dict.lookup(PDFName.of('Border')), n = b instanceof PDFArray && b.size() > 2 ? b.lookup(2) : undefined;
    w.getOrCreateBorderStyle().setWidth(n instanceof PDFNumber ? n.asNumber() : 1);
  }
  const old = stream(w);
  if (edge || ap?.getBackgroundColor()?.length || !old || !plain(old)) return () => {};
  const text = streamText(doc, old), at = text.search(/\/Tx\s+BMC/);
  if (at < 0) return () => {};
  const frame = text.slice(0, at);
  let open = 0, paints = false;
  for (const tk of tokens(frame)) if (tk.t === 'op') {
    if (!FRAME.has(tk.v)) return () => {};
    if (tk.v === 'q') open++; else if (tk.v === 'Q' && --open < 0) return () => {};
    if (PAINT.has(tk.v)) paints = true;
  }
  const box = boxOf(old);
  if (!paints || box.length !== 4) return () => {};
  return () => {
    const now = stream(w), b = now && boxOf(now);
    if (!now || now === old || !b || b.length !== 4 || !plain(now)) return;
    /* (the same corner and size, give or take the rounding of another program) */
    if (box.some((v, i) => Math.abs(v - b[i]) > 1)) return;
    const made = doc.context.flateStream(Uint8Array.from(`q\n${frame}\n${'Q\n'.repeat(open + 1)}${streamText(doc, now)}`, c => c.charCodeAt(0) & 255));
    for (const [k, v] of now.dict.entries()) if (!['/Filter', '/DecodeParms', '/Length'].includes(k.toString())) made.dict.set(k, v);
    w.setNormalAppearance(doc.context.register(made));
  };
}
/** Whether a drawing's matrix turns and moves nothing. */
function plain(s: PDFStream): boolean {
  const m = s.dict.lookup(PDFName.of('Matrix'));
  return m === undefined || m instanceof PDFArray && [1, 0, 0, 1, 0, 0].every((v, i) => { const n = m.lookup(i); return n instanceof PDFNumber && n.asNumber() === v; });
}
