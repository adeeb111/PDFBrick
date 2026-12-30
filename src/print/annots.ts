// Markups onto the page, for printing. A printout made from the pages themselves (vector, not pictures) would leave out
// comments, highlights, stamps and filled-in form fields, because those live beside the page, not in it. Here each one
// that is meant to print is drawn into the page from its own appearance, as a PDF reader does when it prints. Only
// the print copy is changed, never the file.
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFStream, PDFRef, type PDFObject, type PDFPage, pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject } from 'pdf-lib';

import { appearance } from '../core/place';
import { flattenFields, showsOn } from '../core/form-flatten';
import { dropWidgets } from '../core/form-prune';

const PRINT = 4;
const SKIP = new Set(['/Link', '/Popup']);

/** Draws each printable markup's appearance into its page and removes the markups. Form fields first become text,
 *  unless `keepFields`: then the form and its boxes are left as they are. */
export function flattenForPrint(doc: PDFDocument, pages: number[], markups: boolean, keepFields = false, where: 'paper' | 'screen' = 'paper') {
  // form fields belong to the document, not the comments: they always print
  if (!keepFields) try { flattenFields(doc, where); } catch { /* a form pdf-lib cannot read: its fields stay as widgets */ }
  const all = doc.getPages(), boxes: PDFObject[] = [];
  for (const i of new Set(pages)) { const p = all[i]; if (p) flattenPage(doc, p, markups, keepFields, boxes, where); }
  // fields the form could not flatten whose boxes were drawn in (or left out) here leave the form too
  if (!keepFields) dropWidgets(doc, boxes);
}

/** An array of `n` numbers; null when it is shorter or holds anything else. */
function nums(a: unknown, n: number): number[] | null {
  if (!(a instanceof PDFArray) || a.size() < n) return null;
  const out = a.asArray().map(n => (n instanceof PDFNumber ? n.asNumber() : NaN));
  return out.some(Number.isNaN) ? null : out;
}

function flattenPage(doc: PDFDocument, page: PDFPage, markups: boolean, keepFields: boolean, boxes: PDFObject[], where: 'paper' | 'screen') {
  const annots = page.node.Annots();
  if (!annots || !annots.size()) return;
  const ctx = doc.context, keep: PDFObject[] = [];
  let drew = false;
  for (let k = 0; k < annots.size(); k++) {
    const raw = annots.get(k), a = ctx.lookup(raw);
    if (!(a instanceof PDFDict)) continue;
    const sub = a.get(PDFName.of('Subtype'))?.toString() ?? '';
    // links stay links on screen copies; widgets left here are fields the form could not flatten
    /* (an entry written in the list itself, not as an object of its own, is kept as well) */
    if (SKIP.has(sub) || (sub === '/Widget' && (!markups || keepFields))) { keep.push(raw); continue; }
    if (sub === '/Widget') boxes.push(a);
    if (!markups && sub !== '/Widget') continue;
    const flags = (a.lookup(PDFName.of('F')) as PDFNumber | undefined)?.asNumber() ?? 0;
    if (!(flags & PRINT) || !showsOn(flags, where)) continue;
    // a markup written without its own look (readers draw one) gets a plain one, as when pages are placed
    if (!a.has(PDFName.of('AP')) && sub !== '/Widget') appearance(doc, a);
    let n = (a.lookup(PDFName.of('AP')) as PDFDict | undefined)?.lookup(PDFName.of('N'));
    // an appearance with states (a ticked or unticked box): the one now chosen; with none chosen, Off (or its only state)
    if (n instanceof PDFDict && !(n instanceof PDFStream)) {
      const as = a.get(PDFName.of('AS')), states = n.keys();
      n = as instanceof PDFName ? n.lookup(as) : n.lookup(PDFName.of('Off')) ?? (states.length === 1 ? n.lookup(states[0]) : undefined);
    }
    const ref = (a.lookup(PDFName.of('AP')) as PDFDict | undefined)?.get(PDFName.of('N'));
    if (!(n instanceof PDFStream)) continue;
    /* (a rectangle cut short cannot be placed: left out, or it would write a broken move into the page) */
    const rect = nums(a.lookup(PDFName.of('Rect')), 4), box = n.dict.lookup(PDFName.of('BBox')), bbox = box instanceof PDFArray && box.size() < 4 ? null : nums(box, 4) ?? [0, 0, 1, 1];
    if (!rect || !bbox) continue;
    const m = nums(n.dict.lookup(PDFName.of('Matrix')), 6) ?? [1, 0, 0, 1, 0, 0];
    // the appearance's box after its own matrix, mapped onto the markup's rectangle (PDF 2.0, 12.5.5)
    const pts = [[bbox[0], bbox[1]], [bbox[2], bbox[1]], [bbox[0], bbox[3]], [bbox[2], bbox[3]]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
    const x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
    const [rx0, ry0, rx1, ry1] = [Math.min(rect[0], rect[2]), Math.min(rect[1], rect[3]), Math.max(rect[0], rect[2]), Math.max(rect[1], rect[3])];
    if (x1 - x0 <= 0 || y1 - y0 <= 0) continue;
    const sx = (rx1 - rx0) / (x1 - x0), sy = (ry1 - ry0) / (y1 - y0);
    const xo = ref instanceof PDFRef && n === ctx.lookup(ref) ? ref : ctx.register(n);
    if (!drew) wrap(doc, page);
    drew = true;
    const name = page.node.newXObject('PrintMark', xo);
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(sx, 0, 0, sy, rx0 - x0 * sx, ry0 - y0 * sy), drawObject(name), popGraphicsState());
  }
  if (keep.length) page.node.set(PDFName.of('Annots'), ctx.obj(keep)); else page.node.delete(PDFName.of('Annots'));
}

/** Keeps whatever the page's own drawing leaves behind (a moved origin, a clip) from moving the markups. */
function wrap(doc: PDFDocument, page: PDFPage) {
  const ctx = doc.context;
  page.node.wrapContentStreams(ctx.register(ctx.stream('q')), ctx.register(ctx.stream('Q')));
}
