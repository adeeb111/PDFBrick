// Drawings in the PDF. "Keep editable" stores the page JSON in the PDF (a compressed stream the
// catalog points to) AND draws it on the page, so other readers show it as normal vector art.
// "Flatten" only draws it. Both are Operations, so they go through the Document Controller.
import { cleanPages } from './clean-pics';
import { orientMatrix } from '../formats/photo-meta';
import { visibleBox } from '../core/page-size';
import { uriString } from '../core/info-date';
import {
  PDFDict,
  PDFDocument, PDFName, PDFRawStream, PDFRef, PDFArray, StandardFonts, decodePDFRawStream, degrees,
  pushGraphicsState, popGraphicsState, concatTransformationMatrix, moveTo, lineTo, closePath, stroke, fillAndStroke,
  setLineWidth, setStrokingRgbColor, setFillingRgbColor, appendBezierCurve, beginText, endText, setFontAndSize,
  setTextMatrix, showText, drawObject, fill, PDFOperator, PDFOperatorNames, setCharacterSpacing, setTextRenderingMode, TextRenderingMode, setLineCap, setLineJoin, LineCapStyle, LineJoinStyle, setDashPattern, setGraphicsState, rgb,
  type PDFFont, type PDFPage,
} from 'pdf-lib';
import { readingOf } from '../core/reading';
import { pathOps } from './svgpath';
import { EmbeddedFont, gidHex, withSpans, type Shaped } from '../text/embed';
import { stopIfAborted, type Operation } from '../core/controller';
import { t, tn } from '../i18n/i18n';
import { collectGarbage } from '../core/gc';
import { userUnit } from '../core/page-size';
import { emptyPage, sanitizePage, isEmpty, type DPage, type DCover } from './model';
import type { DrawState } from './store';
import { toPrims, arrowHead, type Prim } from './display';

const KEY = PDFName.of('PDFBrickDrawing');
// Pairs of [page ref, content stream ref] for the art PDFBrick drew, so a later save can remove it first.
const ART = PDFName.of('PDFBrickArt');
// Names used before the rename (PDFBrick); still read, and replaced on the next save.
const OLD_KEY = PDFName.of('OrkpdfDrawing'), OLD_ART = PDFName.of('OrkpdfArt');
/** Catalog keys holding PDFBrick's editable data, current and earlier names. */
export const DATA_KEYS = ['PDFBrickDrawing', 'OrkpdfDrawing'], ART_KEYS = ['PDFBrickArt', 'OrkpdfArt'];
void degrees;

/** The captured states kept in a drawing's file. */
export async function readStates(bytes: Uint8Array): Promise<DrawState[]> {
  return (await readStored(bytes)).states;
}
function statesOf(doc: PDFDocument): DrawState[] {
  try {
    const ref = doc.catalog.get(KEY), obj = ref instanceof PDFRef ? doc.context.lookup(ref) : ref;
    if (!(obj instanceof PDFRawStream)) return [];
    const json = JSON.parse(new TextDecoder().decode(decodePDFRawStream(obj).decode()));
    if (!Array.isArray(json?.states)) return [];
    return (json.states as DrawState[]).filter(x => x && typeof x.id === 'string' && Array.isArray(x.pages))
      .map(x => ({ id: x.id, at: Number(x.at) || 0, label: String(x.label ?? ''), pages: x.pages.filter(e => Array.isArray(e) && Number.isInteger(e[0])).map(([i, pg]) => [i, sanitizePage(pg)] as [number, DPage]) }));
  } catch { return []; }
}

/* the drawings kept in a file, as written; null when it has none */
function storedJson(doc: PDFDocument): { v?: unknown; pages?: unknown } | null {
  const ref = doc.catalog.get(KEY) ?? doc.catalog.get(OLD_KEY), obj = ref instanceof PDFRef ? doc.context.lookup(ref) : ref;
  if (!(obj instanceof PDFRawStream)) return null;
  return JSON.parse(new TextDecoder().decode(decodePDFRawStream(obj).decode()));
}
const madeByNewer = (doc: PDFDocument) => { try { const v = storedJson(doc)?.v; return typeof v === 'number' && v > 1; } catch { return false; } };

/** Whether the file is a deck's PDF (saved from slides here): opened again, it is still a deck, so sticky notes put on
 *  it are the speaker's and stay off its slides. */
export async function readDeckMark(bytes: Uint8Array): Promise<boolean> {
  return (await readStored(bytes)).deck;
}
function deckOf(doc: PDFDocument): boolean {
  try { return (storedJson(doc) as { deck?: unknown } | null)?.deck === true; } catch { return false; }
}

/** What a file keeps of PDFBrick's, read when it is opened: its drawings, captured states and deck mark, from one
 *  reading of the PDF (not one each). Nothing readable gives empty drawings, no states and no mark. */
export async function readStored(bytes: Uint8Array): Promise<{ drawings: Map<number, DPage>; states: DrawState[]; deck: boolean }> {
  let doc: PDFDocument;
  const none = { drawings: new Map(), states: [], deck: false };
  try { doc = await readingOf(bytes); } catch { return none; }
  if (doc.isEncrypted) return none;
  return { drawings: drawingsOf(doc), states: statesOf(doc), deck: deckOf(doc) };
}

/** Reads drawings stored by PDFBrick. Returns an empty map if there are none or they are damaged. */
export async function readDrawings(bytes: Uint8Array): Promise<Map<number, DPage>> {
  return (await readStored(bytes)).drawings;
}
function drawingsOf(doc: PDFDocument): Map<number, DPage> {
  const out = new Map<number, DPage>();
  try {
    const json = storedJson(doc);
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

/** Matrix from displayed page space (top-left origin, y down) to the page's PDF user space. Viewers show the crop box
 *  (the media box when there is none), so that is what displayed space starts from. */
export function displayMatrix(page: PDFPage): [number, number, number, number, number, number] {
  const box = visibleBox(page);
  const W0 = box.width, H0 = box.height, x0 = box.x, y0 = box.y;
  const r = ((page.getRotation().angle % 360) + 360) % 360;
  if (r === 90) return [0, 1, 1, 0, x0, y0];
  if (r === 180) return [-1, 0, 0, 1, x0 + W0, y0];
  if (r === 270) return [0, -1, -1, 0, x0 + W0, y0 + H0];
  return [1, 0, 0, -1, x0, y0 + H0];
}

/** Matrix from shown page space in points (top-left origin, y down, the page's /UserUnit applied) to its PDF user
 *  space: displayMatrix for a page whose units are points. */
export function shownMatrix(page: PDFPage): [number, number, number, number, number, number] {
  const [a, b, c, d, e, f] = displayMatrix(page), u = userUnit(page);
  return [a / u, b / u, c / u, d / u, e, f];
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

/** The same curve the screen draws for a smoothed stroke (display.ts polyPath): a quadratic curve through each middle
 *  point to the halfway point of the next segment, written as the cubic curve PDF has. */
function smoothOps(pts: { x: number; y: number }[]): PDFOperator[] {
  if (pts.length < 3) return [moveTo(pts[0].x, pts[0].y), ...pts.slice(1).map(q => lineTo(q.x, q.y))];
  const ops: PDFOperator[] = [moveTo(pts[0].x, pts[0].y)];
  let cx = pts[0].x, cy = pts[0].y;
  for (let i = 1; i < pts.length - 1; i++) {
    const q = pts[i], ex = (q.x + pts[i + 1].x) / 2, ey = (q.y + pts[i + 1].y) / 2;
    ops.push(appendBezierCurve(cx + (2 / 3) * (q.x - cx), cy + (2 / 3) * (q.y - cy), ex + (2 / 3) * (q.x - ex), ey + (2 / 3) * (q.y - ey), ex, ey));
    cx = ex; cy = ey;
  }
  const z = pts[pts.length - 1];
  ops.push(lineTo(z.x, z.y));
  return ops;
}

/** Text the standard font can show; anything else becomes '?', so the save never fails on a glyph. */
function safeText(font: PDFFont, s: string) {
  let out = '';
  for (const ch of s) { try { font.encodeText(ch); out += ch; } catch { out += '?'; } }
  return out;
}

/** Rich text laid out by the browser before saving (see text/layout.ts). */
export interface TextLayout {
  frames: Map<string, Prim[]>;
  fonts: Map<string, { bytes: Uint8Array; fakeBold: boolean; fakeItalic: boolean }>;
  /** Draw text (by textKey: its words and whether bold or monospaced) → its pieces in the order they are seen, each
   *  with the embedded font that has its letters (Arabic, Hebrew, Chinese and Latin in one line each get their own) */
  textRuns: Map<string, TextRun[]>;
  /** Extra art per page that is drawn but not stored (a flowing document's later pages). */
  pageArt?: Map<number, Prim[]>;
}
/** The key a drawing's text has in TextLayout.textRuns: the same words in bold and regular use different fonts. */
export const textKey = (p: { s: string; bold?: boolean; mono?: boolean }) => `${p.mono ? 'm' : p.bold ? 'b' : 'r'}:${p.s}`;
export const emptyLayout = (): TextLayout => ({ frames: new Map(), fonts: new Map(), textRuns: new Map() });
/** One piece of a drawing's line of text: its letters in reading order, the embedded font for them, and whether it
 *  reads right to left (it is then drawn last letter first, as the line shows it). */
export interface TextRun { s: string; font: string; rtl: boolean }

type StdKind = 'reg' | 'bold' | 'mono';
interface Ctx {
  /* only the standard fonts the page's text uses are in it (stdKinds) */
  std: Record<StdKind, PDFFont> & { names: Record<StdKind, PDFName> };
  /** a transparency state for the given opacity (one per distinct value) */
  gs: (alpha: number) => PDFName; images: Map<string, PDFName>; /** photos shown another way up than they are stored */ turned: Map<string, number>;
  font(key: string): { name: PDFName; ef: EmbeddedFont } | null;
  layout: TextLayout;
}

function runOps(s: string, x: number, y: number, size: number, color: string, f: NonNullable<ReturnType<Ctx['font']>>, spacing = 0, fit = 0, shaped?: Shaped): PDFOperator[] {
  const sh = shaped ?? f.ef.shape(s), slant = f.ef.fakeItalic ? 0.21 : 0;
  /* a word wider in the font written than on screen (the screen showed it in a font of the computer's that cannot be
     put in the file): narrowed to its width there, so it never runs into the next word */
  const wide = (sh.adv.reduce((a, v) => a + v, 0) * size) / f.ef.upem + spacing * [...s].length, sx = fit > 0 && wide > fit * 1.02 ? fit / wide : 1;
  const k = (size / f.ef.upem) * sx;
  const ops: PDFOperator[] = [setFillingRgbColor(...col(hex(color))), beginText(), setFontAndSize(f.name, size)];
  // fonts without a bold face get a thin outline, as Word does
  if (f.ef.fakeBold) ops.push(setTextRenderingMode(TextRenderingMode.FillAndOutline), setLineWidth(size * 0.035), setStrokingRgbColor(...col(hex(color))));
  if (sh.simple) {
    if (spacing) ops.push(setCharacterSpacing(spacing));
    ops.push(setTextMatrix(sx, 0, slant, -1, x, y), showText(gidHex(sh.gids)));
  } else {
    // shaped text (marks, conjuncts, kerning): each glyph goes exactly where HarfBuzz put it
    // (Arabic and Indic glyphs that are not their letters one by one carry the letters as ActualText, for copy and search)
    const at: number[] = [];
    let pen = 0;
    sh.gids.forEach((_, i) => { at.push(pen); pen += sh.adv[i] + (spacing && sh.clusterStart[i + 1] ? (spacing * f.ef.upem) / size : 0); });
    const ox = (i: number) => x + (at[i] + sh.dx[i]) * k;
    const glyph = (i: number) => [setTextMatrix(sx, 0, slant, -1, ox(i), y - (sh.dy[i] * k) / sx), showText(gidHex([sh.gids[i]]))];
    /* a span's letters go first and its marks (a dot, the hamza on alef) after them, the last one moving the pen to the
       end of the letters (Tc; every glyph is placed by its own Tm, so nothing moves on the page): a reader that puts the
       span's text where its first glyph starts and its last one ends (Poppler) then finds it in its place in the word,
       so "أحمد" reads as one word, not "حمد" with "أ" apart (R5B-09) */
    const inner = (from: number, to: number): PDFOperator[] => {
      const idx = Array.from({ length: to - from + 1 }, (_, j) => from + j);
      const letters = idx.filter(j => sh.adv[j] > 0 && !sh.dy[j]).sort((a, b) => at[a] - at[b]), marks = idx.filter(j => !letters.includes(j));
      if (!letters.length || !marks.length) return [...letters, ...marks].flatMap(glyph);
      const m = marks[marks.length - 1], right = x + Math.max(...idx.map(j => at[j] + sh.adv[j])) * k;
      const tc = (right - ox(m)) / sx - (f.ef.pdfWidth(sh.gids[m]) / 1000) * size;
      return [...letters, ...marks.slice(0, -1)].flatMap(glyph).concat(setCharacterSpacing(tc), ...glyph(m), setCharacterSpacing(0));
    };
    ops.push(...withSpans(f.ef, sh, glyph, inner));
  }
  ops.push(endText());
  return ops;
}

function primOps(p: Prim, ctx: Ctx): PDFOperator[] {
  const fonts = ctx.std, gsAlpha = ctx.gs, images = ctx.images;
  const ops: PDFOperator[] = [pushGraphicsState()];
  if (p.t === 'frame') { ops.push(popGraphicsState()); return ops; } /* expanded into runs before drawing */
  /* a see-through shape: its fill and outline drawn at its opacity (an ExtGState with ca and CA), kept inside q … Q */
  const alpha = (p.t === 'poly' && p.alpha ? p.alpha : 1) * (p.op !== undefined && p.op < 1 ? Math.max(0, p.op) : 1);
  if (alpha < 1) ops.push(setGraphicsState(gsAlpha(alpha)));
  if (p.t === 'run') {
    const f = ctx.font(p.font);
    if (f) ops.push(...runOps(p.s, p.x, p.y, p.size, p.color, f, p.spacing, p.fit));
    ops.push(popGraphicsState());
    return ops;
  }
  if (p.t === 'image') {
    const name = images.get(p.src);
    // the page space is flipped (y down), so the image is drawn with its own flip
    if (name) ops.push(concatTransformationMatrix(p.w, 0, 0, -p.h, p.x, p.y + p.h), ...(ctx.turned.has(p.src) ? [concatTransformationMatrix(...orientMatrix(ctx.turned.get(p.src)!, 0, 0, 1, 1))] : []), drawObject(name));
    ops.push(popGraphicsState());
    return ops;
  }
  if (p.t === 'glyph') {
    // the icon's own path, scaled from its 24 x 24 grid (the page space is already y-down, like SVG)
    const k = p.size / 24;
    ops.push(concatTransformationMatrix(k, 0, 0, k, p.x, p.y));
    if (p.filled) ops.push(setFillingRgbColor(...col(hex(p.color))), ...pathOps(`${p.d} ${p.hole ?? ''}`), PDFOperator.of(PDFOperatorNames.FillEvenOdd), ...(p.top ? [...pathOps(p.top), PDFOperator.of(PDFOperatorNames.FillEvenOdd)] : []));
    else ops.push(setLineWidth(1.6), setStrokingRgbColor(...col(hex(p.color))), setLineCap(LineCapStyle.Round), setLineJoin(LineJoinStyle.Round), ...pathOps(p.d), stroke());
    ops.push(popGraphicsState());
    return ops;
  }
  if (p.t === 'rect' && p.sw === 0 && !p.fill) { ops.push(popGraphicsState()); return ops; }
  if (p.t === 'rect' && p.sw === 0 && p.fill) {
    ops.push(setFillingRgbColor(...col(hex(p.fill))), ...roundRectOps(p.x, p.y, p.w, p.h, p.r), fill());
  } else if (p.t === 'rect' || p.t === 'ellipse') {
    ops.push(setLineWidth(p.sw), setStrokingRgbColor(...col(hex(p.stroke))));
    if (p.fill) ops.push(setFillingRgbColor(...col(hex(p.fill))));
    ops.push(...(p.t === 'rect' ? roundRectOps(p.x, p.y, p.w, p.h, p.r) : ellipseOps(p.cx, p.cy, p.rx, p.ry)));
    ops.push(p.fill ? fillAndStroke() : stroke());
    if (p.t === 'rect' && p.double) ops.push(setLineWidth(0.6), ...roundRectOps(p.x + 3, p.y + 3, Math.max(0, p.w - 6), Math.max(0, p.h - 6), Math.max(0, p.r - 3)), stroke());
  } else if (p.t === 'poly') {
    if (p.pts.length < 2) { ops.push(popGraphicsState()); return ops; }
    ops.push(setLineWidth(p.sw), setStrokingRgbColor(...col(hex(p.stroke))), setLineCap(p.butt ? LineCapStyle.Butt : LineCapStyle.Round), setLineJoin(LineJoinStyle.Round));
    if (p.dash === 'dash') ops.push(setDashPattern([6, 4], 0)); else if (p.dash === 'dot') ops.push(setDashPattern([1.5, 3], 0));
    // a filled outline (a diamond, a slanted box) is closed and filled under its stroke
    /* its holes (a ring traced from a picture) are more closed outlines, cut out by the even-odd rule */
    if (p.fill) {
      const ring = (q: { x: number; y: number }[]) => [moveTo(q[0].x, q[0].y), ...q.slice(1).map(v => lineTo(v.x, v.y)), closePath()];
      const holes = (p.holes ?? []).filter(h => h.length > 2);
      ops.push(setFillingRgbColor(...col(hex(p.fill))), ...ring(p.pts), ...holes.flatMap(ring), holes.length ? PDFOperator.of(PDFOperatorNames.FillEvenOddAndStroke) : fillAndStroke());
    }
    else ops.push(...(p.smooth ? smoothOps(p.pts) : [moveTo(p.pts[0].x, p.pts[0].y), ...p.pts.slice(1).map(q => lineTo(q.x, q.y))]), stroke());
    if (p.dash) ops.push(setDashPattern([], 0));
    const heads = [p.arrowEnd ? arrowHead(p.pts[p.pts.length - 2], p.pts[p.pts.length - 1], 7 + p.sw) : null, p.arrowStart ? arrowHead(p.pts[1], p.pts[0], 7 + p.sw) : null];
    for (const h of heads) if (h) ops.push(moveTo(h[0].x, h[0].y), lineTo(h[1].x, h[1].y), lineTo(h[2].x, h[2].y), stroke());
  } else {
    /* (no words, nothing to write, and no font put in the file for it) */
    if (!p.s) { ops.push(popGraphicsState()); return ops; }
    /* each piece in its own font, side by side; a centred line is centred as a whole */
    const runs = ctx.layout.textRuns.get(textKey(p)) ?? [], found = runs.map(r => ctx.font(r.font));
    if (runs.length && found.every(Boolean)) {
      const parts = runs.map((r, i) => ({ r, f: found[i]!, sh: found[i]!.ef.shape(r.s, r.rtl ? 'rtl' : 'ltr') }));
      const widths = parts.map(q => (q.sh.width * p.size) / q.f.ef.upem), total = widths.reduce((a, b) => a + b, 0);
      let x = p.x - (p.anchor === 'middle' ? total / 2 : 0);
      parts.forEach((q, i) => { ops.push(...runOps(q.r.s, x, p.y, p.size, p.color, q.f, 0, 0, q.sh)); x += widths[i]; });
      ops.push(popGraphicsState());
      return ops;
    }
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

/* the standard fonts (Helvetica, Helvetica-Bold, Courier) a page's text needs: a page with no such text gets none, so
   a box or a line adds no font the file does not embed (PDF/A does not allow those) */
function stdKinds(prims: Prim[], layout: TextLayout, embedded: Map<string, EmbeddedFont>): Set<StdKind> {
  const out = new Set<StdKind>();
  for (const p of prims) {
    if (p.t !== 'text' || !p.s) continue;
    const runs = layout.textRuns.get(textKey(p));
    if (runs?.length && runs.every(r => embedded.has(r.font))) continue;
    out.add(p.mono ? 'mono' : p.bold ? 'bold' : 'reg');
  }
  return out;
}

/** A web link's area on a page, in the page's shown coordinates (as the drawing is placed). */
type WebArea = { href: string; x1: number; y1: number; x2: number; y2: number };

/** The web links among a page's laid-out words: the words of one link on one line make one area. */
export function webAreas(prims: Prim[]): WebArea[] {
  const out: WebArea[] = [];
  for (const p of prims) {
    if (p.t !== 'run' || !p.href) continue;
    const last = out[out.length - 1], y1 = p.y - p.size * 0.95, y2 = p.y + p.size * 0.3, x2 = p.x + (p.w ?? p.size * p.s.length * 0.5);
    if (last && last.href === p.href && Math.abs(last.y1 - y1) < 1 && p.x - last.x2 < p.size * 2) { last.x2 = Math.max(last.x2, x2); continue; }
    out.push({ href: p.href, x1: p.x, x2, y1, y2 });
  }
  return out;
}

/** How the drawings go on the pages. `slides`: the pages are a deck's slides, whose notes layer (its sticky notes, and
 *  what was put on that layer) is the speaker's own notes: kept with the deck, never drawn on the slide in the PDF. */
export type DrawOpts = { slides?: boolean };
/** The pages without their speaker notes: the sticky notes, and anything put on the notes layer. */
function noNotesIn(pages: Map<number, DPage>): Map<number, DPage> {
  const keep = <T>(l: T[] | undefined) => (l ?? []).filter(x => (x as { layer?: string }).layer !== 'notes');
  return new Map([...pages].map(([i, p]) => [i, { ...p, notes: [], boxes: keep(p.boxes), texts: keep(p.texts), links: keep(p.links), ink: keep(p.ink), tables: keep(p.tables), pics: keep(p.pics), frames: keep(p.frames), covers: keep(p.covers) }]));
}

async function drawOnPages(doc: PDFDocument, pages: Map<number, DPage>, layout: TextLayout, opts: DrawOpts = {}, web = new Map<number, WebArea[]>()): Promise<PDFRef[]> {
  const embedded = new Map<string, EmbeddedFont>();
  for (const [key, f] of layout.fonts) {
    try { embedded.set(key, await EmbeddedFont.create(doc, f.bytes, f.fakeBold, f.fakeItalic)); } catch { /* a font that cannot be read: its text is left out rather than failing the save */ }
  }
  const STD: Record<StdKind, StandardFonts> = { reg: StandardFonts.Helvetica, bold: StandardFonts.HelveticaBold, mono: StandardFonts.Courier };
  const stdFonts = new Map<StdKind, PDFFont>();
  const stdFont = async (k: StdKind) => { let f = stdFonts.get(k); if (!f) { f = await doc.embedFont(STD[k]); stdFonts.set(k, f); } return f; };
  const n = doc.getPageCount();
  const pairs: PDFRef[] = [];
  const all = new Map(pages);
  for (const i of layout.pageArt?.keys() ?? []) if (!all.has(i)) all.set(i, { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] });
  for (const [i, dp] of all) {
    if (i < 0 || i >= n || (isEmpty(dp) && !layout.pageArt?.get(i)?.length)) continue;
    const page = doc.getPage(i);
    const before = new Set(contentRefs(page).map(r => r.toString()));
    // each stroke keeps its own opacity (highlighter 0.35, fading radio arcs, …)
    const states = new Map<number, PDFName>();
    const gs = (alpha: number) => { const a = Math.round(Math.max(0, Math.min(1, alpha)) * 100) / 100; let n = states.get(a); if (!n) { n = page.node.newExtGState(`OrkGS${states.size}`, doc.context.register(doc.context.obj({ Type: 'ExtGState', CA: a, ca: a }))); states.set(a, n); } return n; };
    /* (a slide's box still waiting for its words, Click to add a title, is not drawn) */
    const prims = [...toPrims(dp, { notes: !opts.slides }).flatMap(p => (p.t === 'frame' ? (/<p\b[^>]*\sdata-prompt=/.test(p.html) ? [] : layout.frames.get(p.id) ?? []) : [p])), ...(layout.pageArt?.get(i) ?? [])];
    /* (a link in a text box, a slide's web link among them, stays a link the reader can click) */
    const areas = webAreas(prims);
    if (areas.length) web.set(i, areas);
    const pageFonts = new Map<string, PDFName>();
    const ctxFont = (key: string) => {
      const ef = embedded.get(key);
      if (!ef) return null;
      if (!pageFonts.has(key)) pageFonts.set(key, page.node.newFontDictionary(`OrkT${pageFonts.size}`, ef.ref));
      return { name: pageFonts.get(key)!, ef };
    };
    const images = new Map<string, PDFName>(), turned = new Map<string, number>();
    let k = 0;
    for (const p of prims) if (p.t === 'image' && !images.has(p.src)) {
      const m = /^data:image\/(png|jpeg);base64,(.*)$/.exec(p.src);
      if (!m) continue;
      try {
        /* (as Images to PDF puts one in: without what it says about the person, with its colours, and turned as it is shown) */
        const pic = await (await import('../tools/convert/images-to-pdf')).embedPicture(doc, '', Uint8Array.from(atob(m[2]), ch => ch.charCodeAt(0)));
        images.set(p.src, page.node.newXObject(`OrkImg${k++}`, pic.img.ref)); if (pic.turn > 1) turned.set(p.src, pic.turn);
      } catch { /* a damaged picture is left out rather than failing the whole save */ }
    }
    const ops: PDFOperator[] = [pushGraphicsState(), concatTransformationMatrix(...displayMatrix(page))];
    const std = { names: {} } as Ctx['std'];
    for (const kind of stdKinds(prims, layout, embedded)) {
      std[kind] = await stdFont(kind);
      std.names[kind] = page.node.newFontDictionary(({ reg: 'OrkF', bold: 'OrkFB', mono: 'OrkFM' } as const)[kind], std[kind].ref);
    }
    const ctx: Ctx = { std, gs, images, turned, font: ctxFont, layout };
    for (const p of prims) ops.push(...primOps(p, ctx));
    ops.push(popGraphicsState());
    /* (a few thousand at a time: a call cannot take the hundreds of thousands a full page has) */
    for (let i = 0; i < ops.length; i += 5000) page.pushOperators(...ops.slice(i, i + 5000));
    for (const r of contentRefs(page)) if (!before.has(r.toString())) pairs.push(page.ref, r);
  }
  for (const ef of embedded.values()) await ef.finalize();
  return pairs;
}

function contentRefs(page: PDFPage): PDFRef[] {
  const c = page.node.get(PDFName.of('Contents'));
  if (c instanceof PDFRef) return [c];
  if (c instanceof PDFArray) return c.asArray().filter((x): x is PDFRef => x instanceof PDFRef);
  return [];
}

/** A replaced line's own letters taken out of its page (secure/redact-text.ts): the line is changed in place, not
 *  hidden under a box with the old words still in the file. The pages with those covers not painted where that
 *  worked (a coloured background shows through); where it cannot be done the cover is painted as before. */
async function eraseUnderCovers(doc: PDFDocument, pages: Map<number, DPage>): Promise<Map<number, DPage>> {
  if (![...pages.values()].some(p => p.covers?.some(c => c.erase))) return pages;
  const { redactPageText } = await import('../secure/redact-text');
  const out = new Map(pages);
  let changed = false;
  for (const [i, dp] of pages) {
    const erase = dp.covers?.filter(c => c.erase) ?? [];
    if (!erase.length || i < 0 || i >= doc.getPageCount()) continue;
    const page = doc.getPage(i), m = displayMatrix(page);
    const box = (c: DCover) => { const pts = [[c.x, c.y], [c.x + c.w, c.y], [c.x, c.y + c.h], [c.x + c.w, c.y + c.h]].map(([x, y]) => ({ x: x * m[0] + y * m[2] + m[4], y: x * m[1] + y * m[3] + m[5] })); const xs = pts.map(p => p.x), ys = pts.map(p => p.y); return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; };
    let res: ReturnType<typeof redactPageText> = null;
    try { res = redactPageText(doc, page, erase.map(box)); } catch { res = null; }
    if (!res) continue;
    /* (the page followed whole: its words under the covers are gone now, or were at an earlier save) */
    if (res.removed) page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(res.content)));
    out.set(i, { ...dp, covers: dp.covers.filter(c => !c.erase) });
    changed = true;
  }
  return changed ? out : pages;
}

/* the names drawOnPages gives what it adds to a page's resources (pdf-lib adds a dash and a number) */
const ART_RES = /^Ork(?:GS\d+|T\d+|Img\d+|F|FB|FM)-\d+$/;
const RES_KINDS = ['Font', 'XObject', 'ExtGState'].map(k => PDFName.of(k));

/** The fonts, pictures and opacity states earlier drawn art put in these pages' resources, taken out once that art is
 *  gone: without this every save kept them and added a new copy (R5C-01). Only names PDFBrick's drawing gives, and only
 *  those no content left on the page (or on a page sharing the same list) still uses: the page's own resources, and
 *  flattened art drawn into it for good, stay. */
function dropArtResources(doc: PDFDocument, pages: PDFPage[]) {
  const RES = PDFName.of('Resources');
  const kindDict = (p: PDFPage, kind: PDFName) => { const r = p.node.lookup(RES); const d = r instanceof PDFDict ? r.lookup(kind) : undefined; return d instanceof PDFDict ? d : null; };
  const used = new Map<PDFPage, string | null>();
  /* every name the page's content mentions, as text; null when a stream cannot be read (nothing is taken out then) */
  const contentText = (p: PDFPage) => {
    if (used.has(p)) return used.get(p)!;
    let s: string | null = '';
    try {
      for (const r of contentRefs(p)) {
        const st = doc.context.lookup(r);
        if (st instanceof PDFRawStream) s += new TextDecoder('latin1').decode(decodePDFRawStream(st).decode()) + '\n';
        else if (st) s += new TextDecoder('latin1').decode((st as unknown as { getContents(): Uint8Array }).getContents()) + '\n';
      }
    } catch { s = null; }
    used.set(p, s);
    return s;
  };
  const all = doc.getPages();
  for (const page of pages) for (const kind of RES_KINDS) {
    const dict = kindDict(page, kind);
    if (!dict) continue;
    const ours = dict.keys().filter(n => ART_RES.test(n.decodeText()));
    if (!ours.length) continue;
    const texts = all.filter(p => p === page || kindDict(p, kind) === dict).map(contentText);
    if (texts.some(x => x === null)) continue;
    for (const n of ours) {
      const re = new RegExp(`/${n.decodeText()}(?![^\\s()<>\\[\\]{}/%])`);
      if (!texts.some(x => re.test(x!))) dict.delete(n);
    }
  }
}

/** Removes art an earlier PDFBrick save drew, so it is never painted twice or left hidden in the file. */
function stripArt(doc: PDFDocument): Set<PDFPage> {
  const touched = new Set<PDFPage>();
  for (const key of [ART, OLD_ART]) {
  const arr = doc.catalog.lookup(key);
  if (arr instanceof PDFArray) {
    const items = arr.asArray();
    for (let k = 0; k + 1 < items.length; k += 2) {
      const pageRef = items[k], streamRef = items[k + 1];
      if (!(pageRef instanceof PDFRef) || !(streamRef instanceof PDFRef)) continue;
      const page = doc.getPages().find(p => p.ref.toString() === pageRef.toString());
      if (page) touched.add(page);
      /* (the page's list may itself be stored by reference) */
      const contents = page?.node.lookup(PDFName.of('Contents'));
      if (contents instanceof PDFArray) {
        for (let j = contents.size() - 1; j >= 0; j--) { const x = contents.get(j); if (x instanceof PDFRef && x.toString() === streamRef.toString()) contents.remove(j); }
      }
      doc.context.delete(streamRef);
    }
  }
  doc.catalog.delete(key);
  }
  if (touched.size) dropArtResources(doc, [...touched]);
  return touched;
}

/** A copy of the PDF without PDFBrick's drawn art (what the Draw view shows under the editable drawing). */
// the same revision's bytes give the same answer: kept per bytes object, so turning pages does not re-parse the file
// (and the same result object lets the page renderer reuse what it already loaded)
const artless = new WeakMap<Uint8Array, Promise<Uint8Array>>();
/* a copy is as large as the file, so only the last two asked for are kept (not one for every version Undo keeps); an
   older version's is made again when it is shown */
let copies: WeakRef<Uint8Array>[] = [];
function keepCopy(bytes: Uint8Array) {
  copies = [...copies.filter(r => { const b = r.deref(); return b && b !== bytes; }), new WeakRef(bytes)];
  while (copies.length > 2) { const old = copies.shift()!.deref(); if (old) artless.delete(old); }
}
export function withoutArt(bytes: Uint8Array): Promise<Uint8Array> {
  let p = artless.get(bytes);
  if (!p) { p = stripArtFrom(bytes); artless.set(bytes, p); p.catch(() => artless.delete(bytes)); }
  void p.then(out => { if (out !== bytes) keepCopy(bytes); }, () => undefined);
  return p;
}
async function stripArtFrom(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  if (!doc.catalog.get(ART) && !doc.catalog.get(OLD_ART)) return bytes;
  stripArt(doc);
  return doc.save();
}

/** The most captured-state text a saved file carries (about 8 MB): pictures in them are stored again in each one. */
export const STATES_MAX_CHARS = 8_000_000;

/** The newest captured states that fit the budget, in their order; one too large by itself is left out of the file, never
 *  the smaller ones with it. */
export function statesToKeep(states: DrawState[]): DrawState[] {
  const out: DrawState[] = [];
  let used = 0;
  for (let i = states.length - 1; i >= 0; i--) {
    const n = JSON.stringify(states[i]).length;
    if (used + n > STATES_MAX_CHARS) continue;
    used += n; out.unshift(states[i]);
  }
  return out;
}

function storeJson(doc: PDFDocument, pages: Map<number, DPage> | null, states: DrawState[] = [], deck = false) {
  const legacy = doc.catalog.get(OLD_KEY);
  if (legacy) { if (legacy instanceof PDFRef) doc.context.delete(legacy); doc.catalog.delete(OLD_KEY); }
  const old = doc.catalog.get(KEY);
  if ((!pages || ![...pages.values()].some(p => !isEmpty(p) || p.title)) && !states.length && !deck) { if (old instanceof PDFRef) doc.context.delete(old); if (old) doc.catalog.delete(KEY); return; }
  const kept = statesToKeep(states);
  const json = JSON.stringify({ v: 1, app: 'pdfbrick', format: 'topodraw-page', ...(deck ? { deck: true } : {}), pages: Object.fromEntries([...(pages ?? [])].filter(([, p]) => !isEmpty(p) || p.title)), ...(kept.length ? { states: kept } : {}) });
  const stream = doc.context.flateStream(new TextEncoder().encode(json));
  if (old instanceof PDFRef) doc.context.assign(old, stream); else doc.catalog.set(KEY, doc.context.register(stream));
}

/** Boxes that go to a page, and words that link to a web address, become clickable links in every PDF reader. Links
 *  from an earlier save are replaced, so moving or removing a box or a link never leaves a stale link behind. */
function addPageLinks(doc: PDFDocument, pages: Map<number, DPage>, web: Map<number, WebArea[]> = new Map()) {
  const all = doc.getPages();
  for (const [i, p] of pages) {
    const page = all[i];
    if (!page) continue;
    const old = page.node.lookup(PDFName.of('Annots'));
    const keep = old instanceof PDFArray ? old.asArray().filter(r => { const a = doc.context.lookup(r); return !(a instanceof PDFDict && (a.get(PDFName.of('PDFBrickLink')) || a.get(PDFName.of('PDFBrickWebLink')))); }) : [];
    // only whole page numbers in the file: one bad jump must not stop the whole drawing being saved
    const links = p.boxes.filter(b => Number.isInteger(b.go) && b.go! >= 1 && b.go! <= all.length);
    // the box is placed on the page as shown (turned pages included); the link's area is in PDF space
    const [ma, mb, mc, md, me, mf] = displayMatrix(page);
    const rect = (b: { x: number; y: number; w: number; h: number }) => { const xs: number[] = [], ys: number[] = []; for (const [u, v] of [[b.x - b.w / 2, b.y - b.h / 2], [b.x + b.w / 2, b.y + b.h / 2]]) { xs.push(u * ma + v * mc + me); ys.push(u * mb + v * md + mf); } return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
    const made = links.map(b => doc.context.register(doc.context.obj({
      /* (F 4: printed with the page, as PDF/A asks of every link) */
      Type: 'Annot', Subtype: 'Link', F: 4, Border: [0, 0, 0], PDFBrickLink: true,
      Rect: rect(b),
      Dest: [all[b.go! - 1].ref, PDFName.of('Fit')],
    })));
    /* (the same mark Write's own web links have: laying a document out replaces them all together) */
    for (const w of web.get(i) ?? []) made.push(doc.context.register(doc.context.obj({
      Type: 'Annot', Subtype: 'Link', F: 4, Border: [0, 0, 0], PDFBrickWebLink: true,
      Rect: rect({ x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2, w: w.x2 - w.x1, h: w.y2 - w.y1 }),
      A: { S: 'URI', URI: uriString(w.href) },
    })));
    /* a picture with a link of its own (PowerPoint's link on a picture): the picture's whole box is the link, a web
       address or a jump to a page */
    for (const pc of p.pics ?? []) {
      if (!pc.href || pc.hide) continue;
      const to = /^#page=(\d+)$/.exec(pc.href), n = to ? Number(to[1]) : 0;
      if (to && (n < 1 || n > all.length)) continue;
      if (!to && !/^(https?:\/\/|mailto:)/i.test(pc.href)) continue;
      made.push(doc.context.register(doc.context.obj({
        Type: 'Annot', Subtype: 'Link', F: 4, Border: [0, 0, 0], ...(to ? { PDFBrickLink: true, Dest: [all[n - 1].ref, PDFName.of('Fit')] } : { PDFBrickWebLink: true, A: { S: 'URI', URI: uriString(pc.href) } }),
        Rect: rect({ x: pc.x + pc.w / 2, y: pc.y + pc.h / 2, w: pc.w, h: pc.h }),
      })));
    }
    if (!made.length && !(old instanceof PDFArray && keep.length !== old.size())) continue;
    if (keep.length || made.length) page.node.set(PDFName.of('Annots'), doc.context.obj([...keep, ...made])); else page.node.delete(PDFName.of('Annots'));
  }
}

/* how a file about to be kept is checked (core/verify.ts, set by the app with its drawing engine) */
let saveCheck: ((before: Uint8Array, after: Uint8Array, pages: number, same: number[], words?: boolean) => Promise<string | null>) | null = null;
export const useSaveCheck = (f: typeof saveCheck) => { saveCheck = f; };

/**
 * Saves drawings into the document. Both modes draw the art as vector content that every PDF reader
 * shows. "editable" also keeps the drawing data so PDFBrick can reopen it; "flatten" makes the art
 * part of the page for good.
 */
/** Without the notes and texts that hold no words: one just placed and not typed in yet stays on screen, not in the file. */
function noBlanks(pages: Map<number, DPage>): Map<number, DPage> {
  const has = (x: { text: string }) => !!x.text?.trim();
  return new Map([...pages].map(([i, p]) => [i, p.notes?.every(has) !== false && p.texts?.every(has) !== false ? p : { ...p, notes: p.notes.filter(has), texts: p.texts.filter(has) }]));
}
export function saveDrawingsOp(pages: Map<number, DPage>, mode: 'editable' | 'flatten', layout: TextLayout = emptyLayout(), states: DrawState[] = [], opts: DrawOpts = {}): Operation {
  pages = cleanPages(noBlanks(pages)); states = states.map(st => ({ ...st, pages: [...cleanPages(new Map(st.pages))] }));
  const op: Operation = {
    kind: 'drawing-save',
    label: mode === 'flatten' ? t('Flattened drawing into pages') : t('Saved drawing'),
    touched: [...pages.keys()],
    async run(bytes, signal) {
      const build = async (erase: boolean) => {
        stopIfAborted(signal);
        const doc = await PDFDocument.load(bytes, { updateMetadata: false });
        /* (saving would write over drawings this version cannot read) */
        if (madeByNewer(doc)) throw new Error(t('its drawings were made with a newer PDFBrick: update PDFBrick to change them'));
        /* (a page that had drawings and has none now: its links go too, or they stay clickable with nothing there) */
        const had = stripArt(doc), all = new Map(pages);
        doc.getPages().forEach((p, i) => { if (had.has(p) && !all.has(i)) all.set(i, emptyPage()); });
        /* (it changed too: left out, the page went on showing its last highlight after it was undone) */
        op.touched = [...all.keys()];
        const drawn = erase ? await eraseUnderCovers(doc, pages) : pages, erased = drawn !== pages;
        stopIfAborted(signal);
        const web = new Map<number, WebArea[]>(), pairs = await drawOnPages(doc, drawn, layout, opts, web);
        stopIfAborted(signal);
        /* (a deck's notes layer is not drawn, so nothing on it is a link either) */
        addPageLinks(doc, opts.slides ? noNotesIn(all) : all, web);
        /* (a replaced line's old words gone from the page, or art drawn before: the old content goes from the file
           too, not kept unused) */
        collectGarbage(doc);
        if (mode === 'editable') {
          /* (with its covers done: the words under them are gone, nothing is erased again at the next save) */
          /* (a deck's speaker notes are not kept in the file either, also not in the undo states: a PDF of the slides is
             shared, and its notes are private to the speaker. The deck itself keeps them; this PDF opened again has
             none. Owner, 2026-12-14) */
          storeJson(doc, opts.slides ? noNotesIn(drawn) : drawn, opts.slides ? states.map(st => ({ ...st, pages: [...noNotesIn(new Map(st.pages))] })) : states, !!opts.slides);
          if (pairs.length) doc.catalog.set(ART, doc.context.obj(pairs));
        } else storeJson(doc, null);
        return { out: await doc.save(), erased, count: doc.getPageCount() };
      };
      const first = await build(true);
      /* checked before it is kept: it opens with all its pages, the pages nothing was drawn on look as they did, and a
         page whose old words were taken out from under their covers looks as it would with them left there (else they
         are left there: a page drawn wrong is worse than old words under a cover) */
      /* (not where there is no drawing engine: the tests) */
      if (!saveCheck) return first.out;
      /* (a flowing document's later pages are drawn from the layout's page art, not from the page map: they are meant to
         change, so a Word file running onto page 2 is not refused as "page 2 changed though nothing was done to it") */
      const checkCandidate = saveCheck, untouched = [...Array(first.count).keys()].filter(i => !pages.has(i) && !layout.pageArt?.has(i));
      const plain = await (async () => { const d = await PDFDocument.load(bytes, { updateMetadata: false }); stripArt(d); return d.save(); })();
      const why = await checkCandidate(plain, first.out, first.count, untouched);
      if (why) throw new Error(t('it was checked before saving and kept as it was ({why})', { why }));
      if (first.erased) {
        const kept = await build(false), covered = [...pages.keys()].filter(i => pages.get(i)!.covers?.some(c => c.erase));
        if (await checkCandidate(kept.out, first.out, first.count, covered, false)) { void import('../app/dom').then(d => d.toast(tn(covered.length, 'Page {pages}: the old words are still in the file under the new ones, as taking them out would change how it looks. Redact removes them for good.', 'Pages {pages}: the old words are still in the file under the new ones, as taking them out would change how they look. Redact removes them for good.', { pages: covered.map(i => i + 1).join(', ') }), 'bad')); return kept.out; }
      }
      return first.out;
    },
  };
  return op;
}

