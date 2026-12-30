// Page tools that make a new layout or clean a file: booklet, scale to paper, overlay, flatten forms, remove
// annotations, add a picture, split by size. Pure: bytes in, bytes out, so they are tested without the app.
import { visibleBox, ownCrop } from './page-size';
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFHexString, PDFPage, type PDFObject, degrees, pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject, setGraphicsState, type PDFImage } from 'pdf-lib';
import { OperationError } from './controller';
import { collectGarbage } from './gc';
import { dropPageScripts } from './page-scripts';
import { extractFrom, copyInfo, copyOpening, type SplitStep } from './ops';
import { flattenFields, refreshFields } from './form-flatten';
import { shownSizeSafe } from './page-size';
import { readyToPlace, embedShown, drawShown, placeLinks, placeFields, type Shown } from './place';
import { readOutline, moveOutline, writeOutline, readLabels, writeLabels, fixLinks, carryAlong, carryFiles, carryLayers, markLayers, carryForm } from './carry';
import { displayMatrix } from '../draw/pdf';
import { jpegOrientation, orientMatrix, stripJpegMeta, turnsSideways } from '../formats/photo-meta';
import { t } from '../i18n/i18n';

/** pdf-lib cannot embed a page with no content (an empty page); such pages get an empty content stream first. */
export function fillEmpty(d: PDFDocument) {
  for (const p of d.getPages()) if (!p.node.get(PDFName.of('Contents'))) p.node.set(PDFName.of('Contents'), d.context.register(d.context.stream('')));
  return d;
}

export const PAPER: Record<string, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008], a3: [841.89, 1190.55], a5: [419.53, 595.28] };

/** A paper size by name; a name that is not one of them is an error, not a quiet A4. */
function paperSize(name: string): [number, number] {
  const p = PAPER[name];
  if (!p) throw new OperationError(name ? t('{name} is not a paper size here; use A4, Letter, Legal, A3 or A5.', { name }) : t('That paper is not a paper size here; use A4, Letter, Legal, A3 or A5.'));
  return p;
}

/** An opacity from 0 to 1 (a bad value is fully shown rather than an invalid graphics state). */
export const opacityOf = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1);

/** Sheet order for a folded booklet: pages padded to a multiple of 4, each sheet side holds two pages. */
export function bookletOrder(n: number): [number | null, number | null][] {
  const total = Math.ceil(n / 4) * 4, out: [number | null, number | null][] = [];
  const at = (i: number) => (i < n ? i : null);
  for (let s = 0; s < total / 4; s++) {
    out.push([at(total - 1 - 2 * s), at(2 * s)]);        /* front: last, first */
    out.push([at(2 * s + 1), at(total - 2 - 2 * s)]);    /* back: second, second to last */
  }
  return out;
}

/** A booklet: print on both sides (flip on the short edge), fold the stack in the middle. Bookmarks and links open
 *  the sheet side a page went to; form fields are printed in as their answers, and page labels (which number the
 *  pages, not the sheets) are left out. */
export async function booklet(bytes: Uint8Array, paper = 'a4'): Promise<Uint8Array> {
  // each page as it shows (turned, cropped), with its form answers and printed comments
  const src = await readyToPlace(await PDFDocument.load(bytes, { updateMetadata: false }));
  const out = await PDFDocument.create(), pages = await embedShown(out, src.getPages());
  const [pw, ph] = paperSize(paper), W = ph, H = pw; /* landscape sheet, two portrait halves */
  const sideOf = new Map<number, number>(), placed: (() => void)[] = [];
  bookletOrder(pages.length).forEach((side, s) => {
    const sheet = out.addPage([W, H]);
    side.forEach((i, k) => {
      if (i == null) return;
      const ep = pages[i], sc = Math.min(W / 2 / ep.w, H / ep.h), w = ep.w * sc, h = ep.h * sc, x = k * W / 2 + (W / 2 - w) / 2, y = (H - h) / 2;
      drawShown(sheet, ep, x, y, sc);
      sideOf.set(i, s);
      // links are placed once every sheet exists, so a link can open a later sheet
      placed.push(() => placeLinks(out, sheet, ep, x, y, sc, j => (sideOf.has(j) ? out.getPage(sideOf.get(j)!).ref : undefined), src.getPages()));
    });
  });
  placed.forEach(f => f());
  writeOutline(out, moveOutline(readOutline(src), k => sideOf.get(k), false));
  // the layers hidden in the file stay hidden, and it opens as it did
  carryLayers(src, out);
  copyOpening(src, out, j => (sideOf.has(j) ? out.getPage(sideOf.get(j)!).ref : undefined), false);
  copyInfo(src, out);
  carryFiles(src, out);
  return out.save();
}

/** Every page fitted to one paper size (kept in proportion, centred), turned to match each page's orientation. */
export async function scaleTo(bytes: Uint8Array, paper: string, margin = 0): Promise<Uint8Array> {
  // this replaces the open file, so each page keeps how it shows (turned, cropped), its printed comments (drawn in),
  // its links and its form fields (still to be filled in), and the file its bookmarks and page labels
  const src = await readyToPlace(await PDFDocument.load(bytes, { updateMetadata: false }), true);
  const out = await PDFDocument.create(), pages = await embedShown(out, src.getPages());
  const [a, b] = paperSize(paper);
  if (!Number.isFinite(margin) || margin < 0 || margin * 2 >= Math.min(a, b) - 36) throw new OperationError(t('That margin leaves no room for the page.'));
  const placed: { p: Shown; sheet: PDFPage; x: number; y: number; s: number }[] = [];
  for (const ep of pages) {
    // the page is drawn as stored and the sheet turned as the page was, so the form's boxes keep their look
    const land = ep.w > ep.h, W = land ? b : a, H = land ? a : b, [SW, SH] = ep.turn % 180 ? [H, W] : [W, H];
    const flat: Shown = { ...ep, turn: 0, w: ep.e.width * ep.u, h: ep.e.height * ep.u };
    const sc = Math.min((SW - 2 * margin) / flat.w, (SH - 2 * margin) / flat.h);
    const p = out.addPage([SW, SH]), x = (SW - flat.w * sc) / 2, y = (SH - flat.h * sc) / 2;
    if (ep.turn) p.setRotation(degrees(ep.turn));
    drawShown(p, flat, x, y, sc);
    placed.push({ p: flat, sheet: p, x, y, s: sc });
  }
  placed.forEach(({ p, sheet, x, y, s }) => placeLinks(out, sheet, p, x, y, s, k => out.getPage(k).ref, src.getPages()));
  placeFields(src, out, placed);
  writeOutline(out, moveOutline(readOutline(src), k => k, false));
  const labels = readLabels(src);
  if (labels) writeLabels(out, labels);
  // the layers hidden in the file stay hidden, and it opens as it did
  carryLayers(src, out);
  copyOpening(src, out, k => out.getPage(k)?.ref, false);
  copyInfo(src, out);
  carryFiles(src, out);
  return out.save();
}

/** Another PDF drawn on top of (or behind) the pages: its first page on every page, or page by page. */
/** `skipped` gets the number of pages left bare because a page-by-page overlay ran out of pages. */
export async function overlay(bytes: Uint8Array, over: Uint8Array, opt: { behind: boolean; matchPages: boolean; opacity: number; skipped?: (n: number) => void }): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const o = fillEmpty(await PDFDocument.load(over, { updateMetadata: false, ignoreEncryption: true }));
  // its pages could only be copied still scrambled, and would draw as nothing or as noise
  if (o.isEncrypted) throw new OperationError(t('The overlay PDF is protected (a password, or locked against changes), so nothing was added. Open it in PDFBrick, save a copy with Save as, and use that copy.'));
  // an overlay with no pages would change nothing but still be a new Undo step
  if (!o.getPageCount()) throw new OperationError(t('The overlay PDF has no pages, so there is nothing to put on the pages.'));
  // each overlay page as it shows (turned, cropped), so a turned page is not drawn sideways
  const emb = await embedShown(doc, o.getPages());
  // a layer hidden in the overlay file stays hidden
  carryLayers(o, doc);
  if (opt.matchPages) opt.skipped?.(Math.max(0, doc.getPageCount() - emb.length));
  doc.getPages().forEach((p, i) => {
    const ep = opt.matchPages ? emb[i] : emb[0];
    if (!ep) return;
    /* fitted to the part of the page that shows (its crop box) */
    const box = visibleBox(p), at = ((p.getRotation().angle % 360) + 360) % 360, side = at % 180 !== 0;
    /* (a page shown turned is laid out as it is shown, so the overlay is upright on it: ep turned back by the page's turn) */
    const lie: Shown = at ? { ...ep, turn: (ep.turn - at + 360) % 360, w: side ? ep.h : ep.w, h: side ? ep.w : ep.h } : ep;
    const { width, height } = box, sc = Math.min(width / lie.w, height / lie.h);
    const x = box.x + (width - lie.w * sc) / 2, y = box.y + (height - lie.h * sc) / 2, W = lie.w * sc, H = lie.h * sc, r = lie.turn;
    const [ox, oy] = r === 90 ? [x, y + H] : r === 180 ? [x + W, y + H] : r === 270 ? [x + W, y] : [x, y];
    const draw = { x: ox, y: oy, xScale: sc * ep.u, yScale: sc * ep.u, rotate: degrees(-r), opacity: opacityOf(opt.opacity) };
    // the overlay's web links come with it (a link to one of its own pages has nowhere to go here)
    placeLinks(doc, p, lie, x, y, sc, () => undefined, o.getPages());
    if (!opt.behind) { p.drawPage(ep.e, draw); return; }
    // behind: the overlay goes first in the page's content, so the page draws over it. pdf-lib appends the overlay
    // as the last stream of the page's content list (a single stream becomes a list first); that list may also be
    // stored as an indirect object, so it is read through and written back as a fresh list with the overlay first.
    p.drawPage(ep.e, draw);
    const contents = p.node.context.lookup(p.node.get(PDFName.of('Contents')));
    if (contents instanceof PDFArray && contents.size() > 1) {
      const all = contents.asArray();
      p.node.set(PDFName.of('Contents'), p.node.context.obj([all[all.length - 1], ...all.slice(0, -1)]));
    }
  });
  return doc.save();
}

/** Form fields become ordinary page content: what is filled in stays, but can no longer be changed. */
export async function flattenForms(bytes: Uint8Array): Promise<{ bytes: Uint8Array; fields: number; /** fields left as they are: no font here can write their answer */ left: string[] }> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const form = doc.getForm(), all = form.getFields().length, left = all ? await refreshFields(doc) : [], fields = all - left.length;
  if (fields) {
    flattenFields(doc, 'screen', left);
    // pdf-lib deletes the fields' boxes but leaves the pages listing them: those entries point at nothing (readers
    // count them as broken annotations), and an empty form is left behind
    for (const p of doc.getPages()) {
      const annots = p.node.lookup(PDFName.of('Annots'));
      if (!(annots instanceof PDFArray)) continue;
      const keep = annots.asArray().filter(r => doc.context.lookup(r) instanceof PDFDict);
      if (keep.length) p.node.set(PDFName.of('Annots'), doc.context.obj(keep)); else p.node.delete(PDFName.of('Annots'));
    }
    if (!form.getFields().length) doc.catalog.delete(PDFName.of('AcroForm'));
    collectGarbage(doc);
  }
  return { bytes: await doc.save({ updateFieldAppearances: false }), fields, left };
}

/** Removes comments, highlights, stamps and drawings people added on top of the pages. Links can stay. */
export async function removeAnnotations(bytes: Uint8Array, keepLinks: boolean): Promise<{ bytes: Uint8Array; removed: number }> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  let removed = 0;
  for (const p of doc.getPages()) {
    const annots = p.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    const keep = annots.asArray().filter(r => {
      const a = doc.context.lookup(r);
      const sub = a instanceof PDFDict ? a.get(PDFName.of('Subtype'))?.toString() : '';
      // form fields (widgets) are not comments; links stay when asked
      const stay = sub === '/Widget' || (keepLinks && sub === '/Link');
      if (!stay) {
        removed++;
        // a tagged file's structure may still point at it, which would keep it (with its text or address) in the file
        if (a instanceof PDFDict) for (const k of a.keys()) if (!['/Type', '/Subtype', '/Rect'].includes(k.asString())) a.delete(k);
      }
      return stay;
    });
    if (keep.length) p.node.set(PDFName.of('Annots'), doc.context.obj(keep)); else p.node.delete(PDFName.of('Annots'));
  }
  // the removed comments' text must not stay behind in the file as unused objects
  if (removed) collectGarbage(doc);
  return { bytes: await doc.save(), removed };
}

export type Spot = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';

/** Draws a picture as pdf-lib does (its bottom-left corner at x, y, turned about it), a photo the way up its EXIF
 *  orientation (`turn`) says; width and height are as shown. */
export function drawPhoto(page: PDFPage, img: PDFImage, turn: number, at: { x: number; y: number; width: number; height: number; opacity?: number; angle: number }) {
  if (turn === 1) { page.drawImage(img, { x: at.x, y: at.y, width: at.width, height: at.height, opacity: at.opacity, rotate: degrees(at.angle) }); return; }
  const a = at.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), name = page.node.newXObject('Image', img.ref);
  const gs = at.opacity !== undefined && at.opacity < 1 ? page.node.newExtGState('GS', page.doc.context.obj({ Type: 'ExtGState', ca: at.opacity, CA: at.opacity })) : undefined;
  page.pushOperators(pushGraphicsState(), ...(gs ? [setGraphicsState(gs)] : []), concatTransformationMatrix(c, s, -s, c, at.x, at.y), concatTransformationMatrix(...orientMatrix(turn, 0, 0, at.width, at.height)), drawObject(name), popGraphicsState());
}

/** A picture (logo, stamp, scanned signature) on the chosen pages. Width is a share of the page width. */
export async function addPicture(bytes: Uint8Array, img: Uint8Array, kind: 'png' | 'jpg', opt: { pages: number[]; spot: Spot; widthShare: number; opacity: number; margin: number; rotate?: number }): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const pages = [...new Set(opt.pages)].filter(i => Number.isInteger(i) && i >= 0 && i < doc.getPageCount());
  if (!pages.length) throw new OperationError(t('None of those pages are in this file.'));
  if (!(opt.widthShare > 0 && opt.widthShare <= 1)) throw new OperationError(t('The picture width must be more than 0% and at most 100% of the page.'));
  opt = { ...opt, margin: Math.max(0, Number.isFinite(opt.margin) ? opt.margin : 0) };
  /* (a photo goes in without where and with what it was taken, and the way up it is meant to be shown) */
  const turn = kind === 'jpg' ? jpegOrientation(img) : 1, pic = kind === 'png' ? await doc.embedPng(img) : await doc.embedJpg(stripJpegMeta(img)), side = turnsSideways(turn), pw = side ? pic.height : pic.width, ph = side ? pic.width : pic.height;
  for (const i of pages) {
    // placed on the page as it is shown (turned pages included), never taller than the page
    const p = doc.getPage(i), angle = ((p.getRotation().angle % 360) + 360) % 360, { width: W0, height: H0 } = visibleBox(p);
    const [width, height] = angle % 180 ? [H0, W0] : [W0, H0], m = opt.margin;
    let w = width * opt.widthShare, h = w * ph / pw;
    if (h > height - 2 * m) { h = Math.max(1, height - 2 * m); w = h * pw / ph; }
    const x = opt.spot.endsWith('left') ? m : opt.spot.endsWith('right') ? width - w - m : (width - w) / 2;
    const top = opt.spot.startsWith('top') ? m : opt.spot.startsWith('bottom') ? height - h - m : (height - h) / 2;
    // the picture's bottom-left corner, from shown space to PDF space; turned with the page so it stands upright
    const [a, b, c, d, e, f] = displayMatrix(p), u = x, v = top + h;
    drawPhoto(p, pic, turn, { x: u * a + v * c + e, y: u * b + v * d + f, width: w, height: h, opacity: opacityOf(opt.opacity), angle: angle + (opt.rotate ?? 0) });
  }
  return doc.save();
}

/** Splits into files under a size: pages are added to a file until the next would take it over the limit. A page
 *  bigger than the limit on its own gets a file of its own. */
export async function splitBySize(bytes: Uint8Array, maxBytes: number, step?: SplitStep): Promise<Uint8Array[]> {
  const src = await PDFDocument.load(bytes, { updateMetadata: false });
  const out: Uint8Array[] = [];
  let start = 0;
  const make = async (from: number, to: number) => { await step?.(start, src.getPageCount()); return extractFrom(src, range(from, to)); };
  while (start < src.getPageCount()) {
    let lo = start + 1, hi = src.getPageCount(), best = start + 1, bestBytes = await make(start, start + 1);
    // the most pages that still fit, found by halving (each try saves a file, so few tries matter)
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2), b = await make(start, mid);
      if (b.length <= maxBytes) { best = mid; bestBytes = b; lo = mid + 1; } else hi = mid - 1;
    }
    out.push(bestBytes);
    start = best;
  }
  return out;
}

/** Splits at separator pages (for example blank sheets put between documents before scanning). The separators
 *  themselves are left out. */
export async function splitAt(bytes: Uint8Array, separators: Set<number>, step?: SplitStep): Promise<Uint8Array[]> {
  const src = await PDFDocument.load(bytes, { updateMetadata: false });
  const groups: number[][] = [[]];
  for (let i = 0; i < src.getPageCount(); i++) { if (separators.has(i)) groups.push([]); else groups[groups.length - 1].push(i); }
  const out: Uint8Array[] = [];
  for (const g of groups.filter(x => x.length)) { await step?.(g[0], src.getPageCount()); out.push(await extractFrom(src, g)); }
  if (!out.length) throw new OperationError(t('Every page is a separator, so there is nothing to split into files.'));
  return out;
}

const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);

/** Blank pages, the size of the page next to them: at the start, the end, or after every page (for double-sided
 *  printing of single-sided pages). */
export async function addBlank(bytes: Uint8Array, where: 'start' | 'end' | 'each'): Promise<Uint8Array> {
  const d = await PDFDocument.load(bytes, { updateMetadata: false });
  // the size as shown, so a blank beside a turned page has the same shape
  const sz = (i: number) => { const p = d.getPage(i); const { width, height } = visibleBox(p), t = p.getRotation().angle % 180 !== 0; return (t ? [height, width] : [width, height]) as [number, number]; };
  // page labels (i, ii, 1, 2 …) stay with their pages; a blank page has an empty label of its own
  const labels = readLabels(d), blank = { style: '', prefix: '', n: 1 };
  // a blank is put into the page-tree branch of the page beside it, and would take that branch's turn on top of the
  // shown size it was given (a landscape blank beside a portrait page): it is set upright on its own. That branch's
  // crop is not taken either (ownCrop)
  /* (a page may count in units of several points: its blank does too, or it would come out that much smaller) */
  const put = (at: number, size: [number, number], like: PDFPage) => { const u = like.node.get(PDFName.of('UserUnit')), p = d.insertPage(at, size); p.setRotation(degrees(0)); ownCrop(p, size); if (u) p.node.set(PDFName.of('UserUnit'), u); };
  if (where === 'start') { put(0, sz(0), d.getPage(0)); labels?.unshift(blank); }
  else if (where === 'end') { put(d.getPageCount(), sz(d.getPageCount() - 1), d.getPage(d.getPageCount() - 1)); labels?.push(blank); }
  else for (let i = d.getPageCount() - 1; i >= 0; i--) { put(i + 1, sz(i), d.getPage(i)); labels?.splice(i + 1, 0, blank); }
  if (labels) writeLabels(d, labels);
  return d.save();
}

/** Two scans of one double-sided stack, fronts and backs, mixed into one file in page order. The backs usually come
 *  out of a scanner last page first, so they are reversed unless told not to. */
export async function collate(fronts: Uint8Array, backs: Uint8Array, reverseBacks: boolean): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const [f, b] = await Promise.all([PDFDocument.load(fronts, { updateMetadata: false }), PDFDocument.load(backs, { updateMetadata: false })]);
  // each scan's layers are listed as its pages come, so each keeps its own hidden ones
  markLayers(f); markLayers(b);
  const fp = await out.copyPages(f, f.getPageIndices());
  dropPageScripts(fp);
  carryLayers(f, out);
  const bp = await out.copyPages(b, b.getPageIndices());
  dropPageScripts(bp);
  carryLayers(b, out);
  // a link to another page of the same scan opens that page here, not a stray copy of it
  fixLinks(f, out, f.getPageIndices(), fp, s => fp[s]?.ref);
  fixLinks(b, out, b.getPageIndices(), bp, s => bp[s]?.ref);
  const bOrder = [...bp];
  if (reverseBacks) bp.reverse();
  for (let i = 0; i < Math.max(fp.length, bp.length); i++) { if (fp[i]) out.addPage(fp[i]); if (bp[i]) out.addPage(bp[i]); }
  // both scans' form fields, attached files and bookmarks come along (bookmarks to where their pages went);
  // page labels do not, as the two scans' numbering cannot both hold in the mixed file
  const at = new Map(out.getPages().map((p, i) => [p.ref.toString(), i]));
  const marks = [...moveOutline(readOutline(f), s => at.get(fp[s]?.ref.toString() ?? '')), ...moveOutline(readOutline(b), s => at.get(bOrder[s]?.ref.toString() ?? ''))];
  for (const [src, copied] of [[f, fp], [b, bOrder]] as const) { carryForm(src, out, copied, src.getPageIndices()); carryFiles(src, out); }
  if (marks.length) writeOutline(out, marks);
  collectGarbage(out);
  copyInfo(f, out);
  return out.save();
}

/* marks drawn over an area, which show on each side of a cut */
const REACHES = new Set(['/Link', '/Ink', '/Line', '/Square', '/Circle', '/Polygon', '/PolyLine', '/Highlight', '/Underline', '/Squiggly', '/StrikeOut', '/Stamp', '/FreeText', '/Redact']);
/** Each page cut into pieces (a scanned two-page spread into two pages): across, then down. */
export async function divide(bytes: Uint8Array, cols: number, rows: number): Promise<Uint8Array> {
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 1 || rows < 1 || cols * rows > 100) throw new OperationError(t('Columns and rows must be whole numbers from 1, at most 100 pieces a page.'));
  const src = await PDFDocument.load(bytes, { updateMetadata: false }), out = await PDFDocument.create();
  // all pages are copied in one go, so fonts and pictures they share are copied once, not once per page
  markLayers(src);
  const all = await out.copyPages(src, src.getPageIndices());
  dropPageScripts(all);
  // a link to another page opens that page's first piece, not a stray copy of the page
  fixLinks(src, out, src.getPageIndices(), all, s => all[s]?.ref);
  const from: number[] = [];
  for (const i of src.getPageIndices()) {
    // the page is copied once; the other pieces are new page entries pointing at the same content and resources,
    // so the file does not grow by the number of pieces
    const first = all[i];
    const copies = [first, ...Array.from({ length: cols * rows - 1 }, () => { const leaf = first.node.clone(); return PDFPage.of(leaf, out.context.register(leaf), out); })];
    /* each piece keeps the comments, links and form boxes that fall on it. A mark or a link that reaches over a cut is on
       every piece it reaches (the page's edge cuts the mark; a link is cut to its piece); notes and form boxes, which
       are one thing, go to the piece their middle is on. One that falls on no piece (its place is off the page, or not
       written) stays with the first, so no field or comment is lost */
    const list = first.node.lookup(PDFName.of('Annots')), used = new Set<PDFObject>();
    const marks = (list instanceof PDFArray ? list.asArray() : []).flatMap(r => {
      const a = out.context.lookup(r), rect = a instanceof PDFDict ? a.lookup(PDFName.of('Rect')) : undefined;
      if (!(a instanceof PDFDict)) return [];
      const n = (rect instanceof PDFArray ? rect.asArray() : []).map(v => Number((v as { asNumber?: () => number }).asNumber?.() ?? NaN));
      return [{ r, a, sub: a.get(PDFName.of('Subtype'))?.toString() ?? '', x1: Math.min(n[0], n[2]), y1: Math.min(n[1], n[3]), x2: Math.max(n[0], n[2]), y2: Math.max(n[1], n[3]) }];
    });
    const keepOn = (p: typeof copies[number], x: number, y: number, w: number, h: number) => {
      if (!(list instanceof PDFArray)) return;
      const keep: PDFObject[] = [];
      for (const m of marks) {
        const cx = (m.x1 + m.x2) / 2, cy = (m.y1 + m.y2) / 2, middle = cx >= x && cx < x + w && cy >= y && cy < y + h;
        const reach = REACHES.has(m.sub) && m.x1 < x + w - 0.5 && m.x2 > x + 0.5 && m.y1 < y + h - 0.5 && m.y2 > y + 0.5;
        if (!middle && !reach) continue;
        let r = m.r, a = m.a;
        if (used.has(r)) {
          /* the same mark on another piece: one of its own, with no reply, note window or name shared with the first */
          a = m.a.clone(out.context); for (const k of ['Popup', 'IRT', 'RT', 'NM', 'StructParent']) a.delete(PDFName.of(k));
          r = out.context.register(a);
        } else used.add(r);
        if (m.sub === '/Link') { a.set(PDFName.of('Rect'), out.context.obj([Math.max(m.x1, x), Math.max(m.y1, y), Math.min(m.x2, x + w), Math.min(m.y2, y + h)])); if (m.x1 < x || m.x2 > x + w || m.y1 < y || m.y2 > y + h) a.delete(PDFName.of('QuadPoints')); }
        // each kept one points at its own piece, not at a stray copy of the first file's page
        if (a.has(PDFName.of('P'))) a.set(PDFName.of('P'), p.ref);
        keep.push(r);
      }
      if (keep.length) p.node.set(PDFName.of('Annots'), out.context.obj(keep)); else p.node.delete(PDFName.of('Annots'));
    };
    // the grid is laid on the page as it is shown, so "left and right halves" on a turned page are its shown halves;
    // each piece is then turned back into the page's own (unturned) space
    const page = src.getPage(i), box = visibleBox(page), turn = ((page.getRotation().angle % 360) + 360) % 360;
    const DW = turn % 180 ? box.height : box.width, DH = turn % 180 ? box.width : box.height, w = DW / cols, h = DH / rows;
    const [a, b, cc, d, e, f] = turn === 90 ? [0, 1, 1, 0, box.x, box.y] : turn === 180 ? [-1, 0, 0, 1, box.x + box.width, box.y]
      : turn === 270 ? [0, -1, -1, 0, box.x + box.width, box.y + box.height] : [1, 0, 0, -1, box.x, box.y + box.height];
    copies.forEach((p, k) => {
      const u0 = (k % cols) * w, v0 = Math.floor(k / cols) * h;
      const pts = [[u0, v0], [u0 + w, v0 + h]].map(([u, v]) => [u * a + v * cc + e, u * b + v * d + f]);
      const x = Math.min(pts[0][0], pts[1][0]), y = Math.min(pts[0][1], pts[1][1]);
      const pw = Math.abs(pts[1][0] - pts[0][0]), ph = Math.abs(pts[1][1] - pts[0][1]);
      p.setMediaBox(x, y, pw, ph); p.setCropBox(x, y, pw, ph);
      keepOn(p, x, y, pw, ph);
      out.addPage(p);
      from.push(i);
    });
    const left = marks.filter(m => !used.has(m.r));
    if (left.length) {
      for (const m of left) if (m.a.has(PDFName.of('P'))) m.a.set(PDFName.of('P'), first.ref);
      const on = first.node.lookup(PDFName.of('Annots'));
      first.node.set(PDFName.of('Annots'), out.context.obj([...(on instanceof PDFArray ? on.asArray() : []), ...left.map(m => m.r)]));
    }
  }
  // the form (with its answers), bookmarks and page labels come too: each to the first piece of its page
  carryAlong(src, out, from, out.getPages());
  copyInfo(src, out);
  return out.save();
}

/** All pages on one long page, one under the other (for reading on screen or a single image). PDF pages can be at
 *  most 508 cm (14,400 points) long, so many pages are shrunk to fit; `shrunk` is told by how much. */
export async function combineToOne(bytes: Uint8Array, gap = 12, shrunk?: (scale: number) => void): Promise<Uint8Array> {
  const src = await readyToPlace(await PDFDocument.load(bytes, { updateMetadata: false })), out = await PDFDocument.create();
  const pages = await embedShown(out, src.getPages());
  const W0 = Math.max(...pages.map(p => p.w)), H0 = pages.reduce((n, p) => n + p.h, 0) + gap * (pages.length - 1);
  const k = Math.min(1, 14400 / H0, 14400 / W0);
  // below a quarter of their size the pages could not be read any more
  if (k < 0.25) throw new OperationError(t('{n} pages would have to shrink to {pct}% to fit on one page (PDF pages can be at most 508 cm long). Extract fewer pages first', { n: pages.length, pct: Math.round(k * 100) }));
  if (k < 1) shrunk?.(k);
  const W = W0 * k, H = Math.min(14400, H0 * k);
  const page = out.addPage([W, H]);
  let y = H;
  for (const p of pages) { y -= p.h * k; const x = (W - p.w * k) / 2; drawShown(page, p, x, y, k); placeLinks(out, page, p, x, y, k, () => page.ref, src.getPages()); y -= gap * k; }
  // the layers hidden in the file stay hidden, and it opens as it did
  carryLayers(src, out);
  copyOpening(src, out, () => page.ref, false);
  copyInfo(src, out);
  carryFiles(src, out);
  return out.save();
}

/** One page printed large across several sheets, with a little overlap to tape them together. */
export async function poster(bytes: Uint8Array, index: number, paper: string, across: number, overlap = 18): Promise<Uint8Array> {
  const src = await readyToPlace(await PDFDocument.load(bytes, { updateMetadata: false })), out = await PDFDocument.create();
  if (!Number.isInteger(across) || across < 1 || across > 20) throw new OperationError(t('Sheets across must be a whole number from 1 to 20.'));
  if (!Number.isInteger(index) || index < 0 || index >= src.getPageCount()) throw new OperationError(t('That page is not in this file.'));
  const [ep] = await embedShown(out, [src.getPage(index)]);
  const [W, H] = paperSize(paper), land = ep.w > ep.h, [pw, ph] = land ? [H, W] : [W, H];
  if (!Number.isFinite(overlap) || overlap < 0 || overlap >= Math.min(pw, ph) / 2) throw new OperationError(t('The overlap must be less than half the paper.'));
  const sc = (across * (pw - overlap) + overlap) / ep.w, total = ep.h * sc, down = Math.max(1, Math.ceil((total - overlap) / (ph - overlap)));
  // a very tall page at many sheets across would need thousands of sheets: that is refused, not made
  if (down * across > 400) throw new OperationError(t('That would take {n} sheets ({across} across, {down} down); at most 400. Use fewer sheets across.', { n: down * across, across, down }));
  for (let r = 0; r < down; r++) for (let c = 0; c < across; c++) {
    const sheet = out.addPage([pw, ph]);
    drawShown(sheet, ep, -c * (pw - overlap), ph - total + r * (ph - overlap), sc);
  }
  // the layers hidden in the file stay hidden, and it opens as it did
  carryLayers(src, out);
  copyOpening(src, out, k => (k === index ? out.getPage(0).ref : undefined), false);
  copyInfo(src, out);
  // a poster is made from one page, a part of the document, so the files attached to the whole document stay behind
  // (as with extract and split); booklet, scale-to and combine-to-one re-lay the whole document and keep them
  return out.save();
}

/** A file name fit to carry inside a PDF: the last part of any path (a viewer saving it must not be sent up or into
 *  folders), no control characters, never empty. */
export function attachmentName(name: string): string {
  const last = String(name).split(/[\\/]/).pop() ?? '';
  const clean = last.replace(/[\u0000-\u001f\u007f]/g, '').trim().replace(/^\.+$/, '');
  return clean.slice(0, 200) || 'attachment';
}

/** Files carried inside the PDF (a spreadsheet behind a report, the photos behind an inspection). */
export async function attach(bytes: Uint8Array, files: { name: string; bytes: Uint8Array; type?: string }[]): Promise<Uint8Array> {
  const d = await PDFDocument.load(bytes, { updateMetadata: false });
  for (const f of files) await d.attach(f.bytes, attachmentName(f.name), { mimeType: f.type || 'application/octet-stream', creationDate: new Date(), modificationDate: new Date() });
  return d.save();
}

export type LabelStyle = 'D' | 'r' | 'R' | 'a' | 'A' | '';
/** Page labels: what viewers show as the page number (i, ii, iii for a preface, then 1, 2, 3). Each range starts at
 *  a page and runs until the next one. */
export async function pageLabels(bytes: Uint8Array, ranges: { from: number; style: LabelStyle; prefix: string; first: number }[]): Promise<Uint8Array> {
  const d = await PDFDocument.load(bytes, { updateMetadata: false });
  const nums: unknown[] = [];
  const seen = new Set<number>(), n = d.getPageCount();
  for (const r of [...ranges].sort((a, b) => a.from - b.from)) {
    // keys must be page numbers in the file, each once; numbering starts at 1 or more
    if (!Number.isInteger(r.from) || r.from < 0 || r.from >= n || seen.has(r.from)) continue;
    seen.add(r.from);
    const first = Number.isInteger(r.first) && r.first >= 1 ? r.first : 1;
    const dict: Record<string, unknown> = {};
    if (r.style) dict.S = PDFName.of(r.style);
    if (r.prefix) dict.P = PDFHexString.fromText(r.prefix);
    if (first !== 1) dict.St = first;
    nums.push(r.from, d.context.obj(dict as never));
  }
  if (nums[0] !== 0) nums.unshift(0, d.context.obj({ S: PDFName.of('D') }));
  d.catalog.set(PDFName.of('PageLabels'), d.context.obj({ Nums: nums as never }));
  return d.save();
}

const NAMED: [string, number, number][] = [['A3', 297, 420], ['A4', 210, 297], ['A5', 148, 210], ['Letter', 215.9, 279.4], ['Legal', 215.9, 355.6], ['Tabloid', 279.4, 431.8], ['B5', 176, 250]];
/** Each page's size, in millimetres and inches, with the paper name when it is a standard one. */
export async function pageSizes(bytes: Uint8Array): Promise<{ page: number; mm: string; inch: string; paper: string; orientation: string }[]> {
  const d = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  return d.getPages().map((p, i) => {
    /* (as shown: turned, in points with /UserUnit counted; a damaged page box gives way to the other box, or Letter) */
    const z = shownSizeSafe(p), w = z.w / 72 * 25.4, h = z.h / 72 * 25.4;
    const [a, c] = [Math.min(w, h), Math.max(w, h)], named = NAMED.find(([, x, y]) => Math.abs(a - x) < 2 && Math.abs(c - y) < 2);
    return { page: i + 1, mm: `${w.toFixed(0)} × ${h.toFixed(0)} mm`, inch: `${(w / 25.4).toFixed(2)} × ${(h / 25.4).toFixed(2)} in`, paper: named?.[0] ?? 'Custom', orientation: w > h ? 'Landscape' : 'Portrait' };
  });
}
