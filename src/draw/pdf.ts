// Drawings in the PDF. "Keep editable" stores the page JSON in the PDF (a compressed stream the
// catalog points to) AND draws it on the page, so other readers show it as normal vector art.
// "Flatten" only draws it. Both are Operations, so they go through the Document Controller.
import {
  PDFDocument, PDFName, PDFRawStream, PDFRef, PDFArray, StandardFonts, decodePDFRawStream, degrees,
  pushGraphicsState, popGraphicsState, concatTransformationMatrix, moveTo, lineTo, closePath, stroke, fillAndStroke,
  setLineWidth, setStrokingRgbColor, setFillingRgbColor, appendBezierCurve, beginText, endText, setFontAndSize,
  setTextMatrix, showText, drawObject, setLineCap, setLineJoin, LineCapStyle, LineJoinStyle, setDashPattern, setGraphicsState, rgb,
  type PDFOperator, type PDFFont, type PDFPage,
} from 'pdf-lib';
import type { Operation } from '../core/controller';
import { sanitizePage, isEmpty, type DPage } from './model';
import { toPrims, arrowHead, type Prim } from './display';

const KEY = PDFName.of('OrkpdfDrawing');
// Pairs of [page ref, content stream ref] for the art orkpdf drew, so a later save can remove it first.
const ART = PDFName.of('OrkpdfArt');
void degrees;

/** Reads drawings stored by orkpdf. Returns an empty map if there are none or they are damaged. */
export async function readDrawings(bytes: Uint8Array): Promise<Map<number, DPage>> {
  const out = new Map<number, DPage>();
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const ref = doc.catalog.get(KEY);
    const obj = ref instanceof PDFRef ? doc.context.lookup(ref) : ref;
    if (!(obj instanceof PDFRawStream)) return out;
    const json = JSON.parse(new TextDecoder().decode(decodePDFRawStream(obj).decode()));
    if (json?.v !== 1 || typeof json.pages !== 'object') return out;
    const n = doc.getPageCount();
    for (const [k, v] of Object.entries(json.pages as Record<string, unknown>)) {
      const i = Number(k);
      if (Number.isInteger(i) && i >= 0 && i < n) out.set(i, sanitizePage(v));
    }
  } catch { /* unreadable drawing data: the PDF still opens, just without editable drawings */ }
  return out;
}

const hex = (c: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
  const n = m ? parseInt(m[1], 16) : 0x16181d;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const col = (c: ReturnType<typeof rgb>) => [c.red, c.green, c.blue] as const;

/** Matrix from displayed page space (top-left origin, y down) to the page's PDF user space. */
function displayMatrix(page: PDFPage): [number, number, number, number, number, number] {
  const box = page.getMediaBox();
  const W0 = box.width, H0 = box.height, x0 = box.x, y0 = box.y;
  const r = ((page.getRotation().angle % 360) + 360) % 360;
  if (r === 90) return [0, 1, 1, 0, x0, y0];
  if (r === 180) return [-1, 0, 0, 1, x0 + W0, y0];
  if (r === 270) return [0, -1, -1, 0, x0 + W0, y0 + H0];
  return [1, 0, 0, -1, x0, y0 + H0];
}

function ellipseOps(cx: number, cy: number, rx: number, ry: number): PDFOperator[] {
  const k = 0.5523;
  return [moveTo(cx + rx, cy), appendBezierCurve(cx + rx, cy + ry * k, cx + rx * k, cy + ry, cx, cy + ry),
    appendBezierCurve(cx - rx * k, cy + ry, cx - rx, cy + ry * k, cx - rx, cy),
    appendBezierCurve(cx - rx, cy - ry * k, cx - rx * k, cy - ry, cx, cy - ry),
    appendBezierCurve(cx + rx * k, cy - ry, cx + rx, cy - ry * k, cx + rx, cy), closePath()];
}

function roundRectOps(x: number, y: number, w: number, h: number, r: number): PDFOperator[] {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  const k = 0.5523 * r;
  return [moveTo(x + r, y), lineTo(x + w - r, y), appendBezierCurve(x + w - r + k, y, x + w, y + r - k, x + w, y + r),
    lineTo(x + w, y + h - r), appendBezierCurve(x + w, y + h - r + k, x + w - r + k, y + h, x + w - r, y + h),
    lineTo(x + r, y + h), appendBezierCurve(x + r - k, y + h, x, y + h - r + k, x, y + h - r),
    lineTo(x, y + r), appendBezierCurve(x, y + r - k, x + r - k, y, x + r, y), closePath()];
}

/** Text the standard font can show; anything else becomes '?', so the save never fails on a glyph. */
function safeText(font: PDFFont, s: string) {
  let out = '';
  for (const ch of s) { try { font.encodeText(ch); out += ch; } catch { out += '?'; } }
  return out;
}

function primOps(p: Prim, fonts: { reg: PDFFont; bold: PDFFont; mono: PDFFont; names: { reg: string; bold: string; mono: string } }, gsAlpha: string, images: Map<string, string>): PDFOperator[] {
  const ops: PDFOperator[] = [pushGraphicsState()];
  if (p.t === 'image') {
    const name = images.get(p.src);
    // the page space is flipped (y down), so the image is drawn with its own flip
    if (name) ops.push(concatTransformationMatrix(p.w, 0, 0, -p.h, p.x, p.y + p.h), drawObject(name));
    ops.push(popGraphicsState());
    return ops;
  }
  if (p.t === 'rect' || p.t === 'ellipse') {
    ops.push(setLineWidth(p.sw), setStrokingRgbColor(...col(hex(p.stroke))));
    if (p.fill) ops.push(setFillingRgbColor(...col(hex(p.fill))));
    ops.push(...(p.t === 'rect' ? roundRectOps(p.x, p.y, p.w, p.h, p.r) : ellipseOps(p.cx, p.cy, p.rx, p.ry)));
    ops.push(p.fill ? fillAndStroke() : stroke());
    if (p.t === 'rect' && p.double) ops.push(setLineWidth(0.6), ...roundRectOps(p.x + 3, p.y + 3, Math.max(0, p.w - 6), Math.max(0, p.h - 6), Math.max(0, p.r - 3)), stroke());
  } else if (p.t === 'poly') {
    if (p.pts.length < 2) { ops.push(popGraphicsState()); return ops; }
    if (p.alpha) ops.push(setGraphicsState(gsAlpha));
    ops.push(setLineWidth(p.sw), setStrokingRgbColor(...col(hex(p.stroke))), setLineCap(LineCapStyle.Round), setLineJoin(LineJoinStyle.Round));
    if (p.dash === 'dash') ops.push(setDashPattern([6, 4], 0)); else if (p.dash === 'dot') ops.push(setDashPattern([1.5, 3], 0));
    ops.push(moveTo(p.pts[0].x, p.pts[0].y), ...p.pts.slice(1).map(q => lineTo(q.x, q.y)), stroke());
    if (p.dash) ops.push(setDashPattern([], 0));
    const heads = [p.arrowEnd ? arrowHead(p.pts[p.pts.length - 2], p.pts[p.pts.length - 1], 7 + p.sw) : null, p.arrowStart ? arrowHead(p.pts[1], p.pts[0], 7 + p.sw) : null];
    for (const h of heads) if (h) ops.push(moveTo(h[0].x, h[0].y), lineTo(h[1].x, h[1].y), lineTo(h[2].x, h[2].y), stroke());
  } else {
    const font = p.mono ? fonts.mono : p.bold ? fonts.bold : fonts.reg;
    const name = p.mono ? fonts.names.mono : p.bold ? fonts.names.bold : fonts.names.reg;
    const s = safeText(font, p.s);
    const w = p.anchor === 'middle' ? font.widthOfTextAtSize(s, p.size) : 0;
    // The page space is flipped (y down), so the text matrix flips it back upright.
    ops.push(setFillingRgbColor(...col(hex(p.color))), beginText(), setFontAndSize(name, p.size),
      setTextMatrix(1, 0, 0, -1, p.x - w / 2, p.y), showText(font.encodeText(s)), endText());
  }
  ops.push(popGraphicsState());
  return ops;
}

async function drawOnPages(doc: PDFDocument, pages: Map<number, DPage>): Promise<PDFRef[]> {
  const reg = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold), mono = await doc.embedFont(StandardFonts.Courier);
  const n = doc.getPageCount();
  const pairs: PDFRef[] = [];
  for (const [i, dp] of pages) {
    if (i < 0 || i >= n || isEmpty(dp)) continue;
    const page = doc.getPage(i);
    const before = new Set(contentRefs(page).map(r => r.toString()));
    const names = { reg: page.node.newFontDictionary('OrkF', reg.ref).asString(), bold: page.node.newFontDictionary('OrkFB', bold.ref).asString(), mono: page.node.newFontDictionary('OrkFM', mono.ref).asString() };
    const gs = page.node.newExtGState('OrkGS', doc.context.register(doc.context.obj({ Type: 'ExtGState', CA: 0.35, ca: 0.35 }))).asString();
    const prims = toPrims(dp);
    const images = new Map<string, string>();
    let k = 0;
    for (const p of prims) if (p.t === 'image' && !images.has(p.src)) {
      const m = /^data:image\/(png|jpeg);base64,(.*)$/.exec(p.src);
      if (!m) continue;
      const raw = Uint8Array.from(atob(m[2]), ch => ch.charCodeAt(0));
      try {
        const img = m[1] === 'png' ? await doc.embedPng(raw) : await doc.embedJpg(raw);
        images.set(p.src, page.node.newXObject(`OrkImg${k++}`, img.ref).asString());
      } catch { /* a damaged picture is left out rather than failing the whole save */ }
    }
    const ops: PDFOperator[] = [pushGraphicsState(), concatTransformationMatrix(...displayMatrix(page))];
    for (const p of prims) ops.push(...primOps(p, { reg, bold, mono, names }, gs, images));
    ops.push(popGraphicsState());
    page.pushOperators(...ops);
    for (const r of contentRefs(page)) if (!before.has(r.toString())) pairs.push(page.ref, r);
  }
  return pairs;
}

function contentRefs(page: PDFPage): PDFRef[] {
  const c = page.node.get(PDFName.of('Contents'));
  if (c instanceof PDFRef) return [c];
  if (c instanceof PDFArray) return c.asArray().filter((x): x is PDFRef => x instanceof PDFRef);
  return [];
}

/** Removes art an earlier orkpdf save drew, so it is never painted twice or left hidden in the file. */
function stripArt(doc: PDFDocument) {
  const arr = doc.catalog.lookup(ART);
  if (arr instanceof PDFArray) {
    const items = arr.asArray();
    for (let k = 0; k + 1 < items.length; k += 2) {
      const pageRef = items[k], streamRef = items[k + 1];
      if (!(pageRef instanceof PDFRef) || !(streamRef instanceof PDFRef)) continue;
      const page = doc.getPages().find(p => p.ref.toString() === pageRef.toString());
      const contents = page?.node.get(PDFName.of('Contents'));
      if (contents instanceof PDFArray) {
        for (let j = contents.size() - 1; j >= 0; j--) { const x = contents.get(j); if (x instanceof PDFRef && x.toString() === streamRef.toString()) contents.remove(j); }
      }
      doc.context.delete(streamRef);
    }
  }
  doc.catalog.delete(ART);
}

/** A copy of the PDF without orkpdf's drawn art (what the Draw view shows under the editable drawing). */
export async function withoutArt(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  if (!doc.catalog.get(ART)) return bytes;
  stripArt(doc);
  return doc.save();
}

function storeJson(doc: PDFDocument, pages: Map<number, DPage> | null) {
  const old = doc.catalog.get(KEY);
  if (!pages || ![...pages.values()].some(p => !isEmpty(p))) { if (old instanceof PDFRef) doc.context.delete(old); if (old) doc.catalog.delete(KEY); return; }
  const json = JSON.stringify({ v: 1, app: 'orkpdf', format: 'topodraw-page', pages: Object.fromEntries([...pages].filter(([, p]) => !isEmpty(p))) });
  const stream = doc.context.flateStream(new TextEncoder().encode(json));
  if (old instanceof PDFRef) doc.context.assign(old, stream); else doc.catalog.set(KEY, doc.context.register(stream));
}

/**
 * Saves drawings into the document. Both modes draw the art as vector content that every PDF reader
 * shows. "editable" also keeps the drawing data so orkpdf can reopen it; "flatten" makes the art
 * part of the page for good.
 */
export function saveDrawingsOp(pages: Map<number, DPage>, mode: 'editable' | 'flatten'): Operation {
  return {
    kind: 'drawing-save',
    label: mode === 'flatten' ? 'Flattened drawing into pages' : 'Saved drawing',
    async run(bytes) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      stripArt(doc);
      const pairs = await drawOnPages(doc, pages);
      if (mode === 'editable') {
        storeJson(doc, pages);
        if (pairs.length) doc.catalog.set(ART, doc.context.obj(pairs));
      } else storeJson(doc, null);
      return doc.save();
    },
  };
}

export async function hasDrawingData(bytes: Uint8Array) {
  return (await readDrawings(bytes)).size > 0;
}
