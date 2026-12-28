// Grey pages without turning them into pictures (Adeeb 2026-11-30: the picture copy made a 300 KB bill 7.1 MB).
// A grey rectangle is painted over each page in the Saturation blend mode: every spot keeps its lightness and loses its
// colour. Text stays text and the file barely grows. The page's own content is wrapped in q/Q first, so a drawing
// state it leaves open cannot move or clip the rectangle. White is painted under it all: where a page draws nothing
// there is nothing to blend with, and the grey itself showed (every empty part of the page came out mid-grey).
import { PDFDocument, PDFName, pushGraphicsState, popGraphicsState, setGraphicsState, setFillingGrayscaleColor, rectangle, fill } from 'pdf-lib';

const GS = 'PDFBrickGray';

/** Shows every page of doc in greys. Annotations (comments, form fields) sit above the page and keep their colour. */
export function grayPages(doc: PDFDocument) {
  const ctx = doc.context;
  const gs = ctx.register(ctx.obj({ Type: 'ExtGState', BM: 'Saturation', ca: 1, CA: 1 }));
  const close = ctx.register(ctx.stream('Q'));
  for (const page of doc.getPages()) {
    if (!page.node.Contents()) page.node.set(PDFName.of('Contents'), ctx.register(ctx.stream('')));
    page.node.normalize(); /* (one content stream becomes a list of one: only a list can be wrapped) */
    const b = page.getMediaBox();
    page.node.wrapContentStreams(ctx.register(ctx.stream(`q 1 g ${b.x} ${b.y} ${b.width} ${b.height} re f Q q\n`)), close);
    page.node.setExtGState(PDFName.of(GS), gs);
    page.pushOperators(pushGraphicsState(), setGraphicsState(GS), setFillingGrayscaleColor(0.5), rectangle(b.x, b.y, b.width, b.height), fill(), popGraphicsState());
  }
}
