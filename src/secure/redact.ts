// Redaction, verified: where redaction is carried out. Marked text is removed from the page content (redact-text.ts, else PDFium), pictures under
// the marks are blacked out in their pixels, a black box is drawn, and then the result is read
// back to prove nothing under the marks can still be found or copied.
import { visibleBox } from '../core/page-size';
import { PDFDocument, PDFName, PDFRawStream, PDFNumber, PDFArray, PDFDict, PDFRef, PDFString, PDFHexString, rgb, type PDFPage, type PDFObject } from 'pdf-lib';
import type { Renderer, Engine } from '../engine/pdfium';
import type { PdfDocumentObject } from '@embedpdf/models';
import { scanPage, IN_APPEARANCE } from '../core/content';
import { displayMatrix, DATA_KEYS, ART_KEYS } from '../draw/pdf';
import { collectGarbage } from '../core/gc';
import { dropWidgets } from '../core/form-prune';
import { decodeWhole } from '../inspect/stream';
import { vectorUnder } from './redact-vector';
import { dropOrphans, namedBy, picturesLike } from './redact-orphans';
import { blankElsewhere, inAttached, leftElsewhere, foundElsewhere, hiddenCopies, dropTemplates, inFileData, skeleton, wholeWord, xfaAnswers, type Wanted } from './find-elsewhere';
import { t, tn } from '../i18n/i18n';

export interface Box { x: number; y: number; w: number; h: number }
export type Marks = Map<number, Box[]>;
export interface RedactResult { /** an attached file still holds the words (the check did not pass), or could not be read to tell */ attached?: 'holding' | 'unread'; out: Uint8Array; checks: string[][]; passed: boolean; /** what was removed, as words (for the app's own stores to let go of) */ words: Wanted[] }

type M = [number, number, number, number, number, number];
const mul = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const inv = (m: M): M => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
const apply = (m: M, x: number, y: number) => ({ x: x * m[0] + y * m[2] + m[4], y: x * m[1] + y * m[3] + m[5] });
/** A box through a matrix: the smallest upright box around its four corners. */
const mapBox = (m: M, b: Box): Box => {
  const pts = [apply(m, b.x, b.y), apply(m, b.x + b.w, b.y), apply(m, b.x, b.y + b.h), apply(m, b.x + b.w, b.y + b.h)];
  const x1 = Math.min(...pts.map(p => p.x)), x2 = Math.max(...pts.map(p => p.x)), y1 = Math.min(...pts.map(p => p.y)), y2 = Math.max(...pts.map(p => p.y));
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
};

/** Matrix from the page as PDFium shows it (and as the marks are made: the crop box, turned by /Rotate, top-left
 *  origin, y down) to PDF space. displayMatrix starts from the media box, which is the same unless a crop box is set. */
export function shownMatrix(page: PDFPage): M {
  const box = visibleBox(page);
  const W0 = box.width, H0 = box.height, x0 = box.x, y0 = box.y;
  const r = ((page.getRotation().angle % 360) + 360) % 360;
  if (r === 90) return [0, 1, 1, 0, x0, y0];
  if (r === 180) return [-1, 0, 0, 1, x0 + W0, y0];
  if (r === 270) return [0, -1, -1, 0, x0 + W0, y0 + H0];
  return [1, 0, 0, -1, x0, y0 + H0];
}

/** Empties a removed comment, link, field or field box: a tagged file's structure (or a form's calculation order)
 *  may still point to it, which would keep it in the file with its text, answer and appearance. */
function wipe(doc: PDFDocument, d: PDFDict) {
  const co = doc.catalog.lookup(PDFName.of('AcroForm')), order = co instanceof PDFDict ? co.lookup(PDFName.of('CO')) : undefined;
  if (order instanceof PDFArray) for (let k = order.size() - 1; k >= 0; k--) if (order.lookup(k) === d) order.remove(k);
  for (const k of d.keys()) if (!['Type', 'Subtype', 'Rect'].includes(k.asString().slice(1))) d.delete(k);
}

/** Removes a form field from the form (with its value) and every box of it from every page. Returns its name. */
function removeField(doc: PDFDocument, widget: PDFDict, gone: Set<PDFDict>, values: string[]): string | null {
  const ctx = doc.context;
  const field = widget.get(PDFName.of('T')) ? widget : widget.lookup(PDFName.of('Parent'));
  if (!(field instanceof PDFDict)) return null;
  const name = (field.lookup(PDFName.of('T')) as { decodeText?: () => string } | undefined)?.decodeText?.() ?? '';
  const boxes = new Set<PDFDict>([widget, field]);
  const kids = field.lookup(PDFName.of('Kids'));
  if (kids instanceof PDFArray) for (const k of kids.asArray()) { const d = k instanceof PDFRef ? ctx.lookup(k) : k; if (d instanceof PDFDict) boxes.add(d); }
  for (const pg of doc.getPages()) {
    const annots = pg.node.lookup(PDFName.of('Annots'));
    if (annots instanceof PDFArray) for (let k = annots.size() - 1; k >= 0; k--) { const a = annots.lookup(k); if (a instanceof PDFDict && boxes.has(a)) annots.remove(k); }
  }
  /* (its answer, and the one it starts with, are looked for in the form's XFA data too) */
  for (const k of ['V', 'DV']) {
    const v = field.lookup(PDFName.of(k)), list = v instanceof PDFArray ? v.asArray().map(x => ctx.lookup(x)) : [v];
    for (const x of list) if (x instanceof PDFString || x instanceof PDFHexString) values.push(x.decodeText());
  }
  field.delete(PDFName.of('V'));
  // out of its parent's list (or the form's); a parent left with no fields goes too, so the form stays readable
  const af = doc.catalog.lookup(PDFName.of('AcroForm'));
  for (let node: PDFDict | undefined = field, depth = 0; node && depth < 20; depth++) {
    const parent: unknown = node.lookup(PDFName.of('Parent'));
    const list = parent instanceof PDFDict ? parent.lookup(PDFName.of('Kids')) : af instanceof PDFDict ? af.lookup(PDFName.of('Fields')) : undefined;
    if (list instanceof PDFArray) for (let k = list.size() - 1; k >= 0; k--) if (list.lookup(k) === node) list.remove(k);
    node = parent instanceof PDFDict && list instanceof PDFArray && list.size() === 0 ? parent : undefined;
  }
  for (const b of boxes) gone.add(b);
  return name;
}

/** The page's own picture list: a copy, the first time, of the resources and picture list it may share with other
 *  pages (or inherit), so a change made for this page stays on it. */
function ownXObjects(doc: PDFDocument, page: PDFPage, owned: Set<PDFPage>): PDFDict | undefined {
  const res = page.node.Resources(), xo = res?.lookup(PDFName.of('XObject'));
  if (!res || !(xo instanceof PDFDict)) return undefined;
  if (owned.has(page)) return xo;
  const nr = doc.context.obj({}), nx = doc.context.obj({});
  for (const [k, v] of res.entries()) nr.set(k, v);
  for (const [k, v] of xo.entries()) nx.set(k, v);
  nr.set(PDFName.of('XObject'), nx);
  page.node.set(PDFName.of('Resources'), nr);
  owned.add(page);
  return nx;
}

/** Gives each marked page its own copy of every picture or reused drawing it shares with another page (a logo, a
 *  letterhead), so what is removed or blacked out for the marked page does not change the other pages. */
async function separateShared(bytes: Uint8Array, marks: Marks): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const pages = doc.getPages();
  const xoOf = (p: PDFPage) => { const x = p.node.Resources()?.lookup(PDFName.of('XObject')); return x instanceof PDFDict ? x : undefined; };
  const uses = new Map<PDFRef, number>();
  for (const p of pages) for (const [, v] of xoOf(p)?.entries() ?? []) if (v instanceof PDFRef) uses.set(v, (uses.get(v) ?? 0) + 1);
  const owned = new Set<PDFPage>();
  let changed = false;
  for (const i of marks.keys()) {
    const p = pages[i], x = p && xoOf(p);
    if (!x) continue;
    for (const [k, v] of x.entries()) {
      if (!(v instanceof PDFRef) || (uses.get(v) ?? 0) < 2) continue;
      const s = doc.context.lookup(v);
      if (!(s instanceof PDFRawStream)) continue;
      ownXObjects(doc, p, owned)!.set(k, doc.context.register(PDFRawStream.of(s.dict.clone(doc.context), s.contents)));
      changed = true;
    }
  }
  return changed ? doc.save() : bytes;
}

const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** Whether the glyph at index `k` stands under one of the marks: its middle under a mark, or as much of it as the
 *  removal takes out (a wide letter, a long dash, standing past the mark's edge). */
function glyphUnder(glyphs: unknown[], boxes: Box[], k: number) {
  const g = glyphs[k] as { origin: { x: number; y: number }; size: { width: number; height: number }; tightOrigin?: { x: number; y: number }; tightSize?: { width: number; height: number } } | undefined;
  if (!g) return false;
  const o = g.tightOrigin ?? g.origin, z = g.tightSize ?? g.size, cx = o.x + z.width / 2, cy = o.y + z.height / 2;
  return boxes.some(b => (cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h)
    || (z.width > 0.01 && Math.min(o.x + z.width, b.x + b.w) - Math.max(o.x, b.x) >= z.width * 0.4 && Math.min(o.y + z.height, b.y + b.h) - Math.max(o.y, b.y) >= Math.min(z.height * 0.25, b.h * 0.5)));
}

/** Text still under the marks, read like an attacker would, page by page. */
async function leftUnder(e: Engine, d: PdfDocumentObject, marks: Marks, only?: Set<number>) {
  const left = new Map<number, string[]>();
  for (const [i, boxes] of marks) {
    if (only && !only.has(i)) continue;
    const runs = (await e.getPageTextRuns(d, d.pages[i]).toPromise()).runs;
    // a run that touches a mark is looked at letter by letter: text still under a mark counts even when it is a
    // small part of a long line (a surname at its end), but the rest of a line whose middle word was removed keeps
    // one box spanning the gap, and is not text under the mark
    const near = runs.filter(run => boxes.some(b => overlap(b, { x: run.rect.origin.x, y: run.rect.origin.y, w: run.rect.size.width, h: run.rect.size.height }) > 0));
    const glyphs = near.length ? await e.getPageGlyphs(d, d.pages[i]).toPromise() : [];
    /* (a space says nothing: beside a word standing on its side it is thin enough to count as under the word's mark) */
    const space = (run: { text: string; charIndex: number; charCount: number }, k: number) => run.text.length === run.charCount && !run.text[k - run.charIndex].trim();
    left.set(i, near.filter(run => { for (let k = run.charIndex; k < run.charIndex + run.charCount; k++) if (!space(run, k) && glyphUnder(glyphs, boxes, k)) return true; return false; }).map(run => run.text.trim()).filter(Boolean));
  }
  return left;
}

/** Text found under the marks before redacting (to check it is gone afterwards): the runs touching each page's marks,
 *  and the words themselves, the letters under the marks taken together (looked for in the rest of the file after). */
async function textUnder(r: Renderer, bytes: Uint8Array, marks: Marks) {
  return r.withDoc(bytes, async (e, doc) => {
    const found = new Map<number, string[]>(), words = new Set<string>();
    for (const [i, boxes] of marks) {
      const runs = (await e.getPageTextRuns(doc, doc.pages[i]).toPromise()).runs;
      const near = runs.filter(run => boxes.some(b => overlap(b, { x: run.rect.origin.x, y: run.rect.origin.y, w: run.rect.size.width, h: run.rect.size.height }) > 0));
      found.set(i, near.map(run => run.text.trim()).filter(Boolean));
      const glyphs = near.length ? await e.getPageGlyphs(doc, doc.pages[i]).toPromise() : [];
      /* (from the run's own text where it has one letter for each character, else read from PDFium) */
      const slices: { pageIndex: number; charIndex: number; charCount: number }[] = [];
      for (const run of near) {
        const mine: typeof slices = [];
        for (let k = run.charIndex; k < run.charIndex + run.charCount; k++) {
          if (!glyphUnder(glyphs, boxes, k)) continue;
          const last = mine[mine.length - 1];
          if (last && last.charIndex + last.charCount === k) last.charCount++; else mine.push({ pageIndex: i, charIndex: k, charCount: 1 });
        }
        if (run.text.length === run.charCount) for (const sl of mine) words.add(run.text.slice(sl.charIndex - run.charIndex, sl.charIndex - run.charIndex + sl.charCount));
        else slices.push(...mine);
      }
      /* (a word drawn in pieces, "Zor" "blat", is one word: letters that follow one another under the marks are read
         together too, over a space or a line end, so its copies outside the page are found) */
      const under: number[] = [];
      for (let k = 0; k < glyphs.length; k++) if (glyphUnder(glyphs, boxes, k)) under.push(k);
      for (let a = 0, b = 1; b <= under.length; b++) if (b === under.length || under[b] - under[b - 1] > 3) { slices.push({ pageIndex: i, charIndex: under[a], charCount: under[b - 1] - under[a] + 1 }); a = b; }
      if (slices.length) { try { for (const w of await e.getTextSlices(doc, slices).toPromise()) for (const x of [w, ...w.split(/[\r\n]+/)]) words.add(x); } catch { /* not read: the words are looked for where the runs give them */ } }
    }
    return { found, words: [...words].map(w => w.trim()).filter(Boolean) };
  });
}

/** A JPEG's own size, and the file without its camera notes (EXIF): a browser turns a photo as they say, a PDF reader
 *  does not, and the marks would land on another part of it. Null when it is not a JPEG that can be read. */
export function plainJpeg(b: Uint8Array): { w: number; h: number; bytes: Uint8Array } | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const keep: Uint8Array[] = [b.subarray(0, 2)];
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return null;
    const k = b[i + 1];
    if (k === 0xff) { i++; continue; }
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2) return null;
    if (k >= 0xc0 && k <= 0xcf && k !== 0xc4 && k !== 0xc8 && k !== 0xcc) {
      const h = (b[i + 5] << 8) | b[i + 6], w = (b[i + 7] << 8) | b[i + 8], size = keep.reduce((n, p) => n + p.length, 0), out = new Uint8Array(size + b.length - i);
      let at = 0; for (const p of keep) { out.set(p, at); at += p.length; }
      out.set(b.subarray(i), at);
      return { w, h, bytes: out };
    }
    if (k !== 0xe1) keep.push(b.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return null;
}

/** A mark (a box on the page as shown) as the four corners it has in a picture's own pixels; null when the picture is
 *  placed with no area. `m` is the picture's placement: its unit square to the page as shown. */
export function markInPicture(m: M, b: Box, W: number, H: number): { x: number; y: number }[] | null {
  const det = m[0] * m[3] - m[1] * m[2];
  if (!Number.isFinite(det) || Math.abs(det) < 1e-9) return null;
  const back = inv(m);
  /* (a picture's rows go down from the top of its square) */
  return [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map(([x, y]) => { const u = apply(back, x, y); return { x: u.x * W, y: (1 - u.y) * H }; });
}

/** How many pages a word also found elsewhere is said to be on. */
const SHOWN_PAGES = 8;

/** Pictures past this many pixels are not unpacked (about 400 MB in memory). */
const MAX_PIXELS = 100_000_000, BAND = 512;

/** Blacks out the marked part of a picture in its own pixels, however the picture is turned on the page (`m`: its unit
 *  square to the page as shown). Returns the new picture, or null when it cannot be edited or is not fully understood
 *  (a kind not read here, a damaged description): the page is then made a picture instead. */
export async function blackOutImage(doc: PDFDocument, ref: PDFRef, m: M, marks: Box[]): Promise<PDFRawStream | null> {
  const obj = doc.context.lookup(ref);
  if (!(obj instanceof PDFRawStream)) return null;
  const d = obj.dict, n = (k: string) => { const v = d.lookup(PDFName.of(k)); return v instanceof PDFNumber ? v.asNumber() : 0; };
  const W = n('Width'), H = n('Height');
  if (!(W > 0 && H > 0 && Number.isInteger(W) && Number.isInteger(H) && W * H <= MAX_PIXELS)) return null;
  /* (colours turned round by a decode list, and pictures that are only a stencil, are left to the page's own drawing) */
  if (d.lookup(PDFName.of('Decode')) || d.lookup(PDFName.of('ImageMask'))?.toString() === 'true') return null;
  /* (nor pictures whose rows are stored as differences from the row before, a PNG-style predictor, which is not
     undone here: read as plain pixels they would be blacked out in the wrong place) */
  const parms = d.lookup(PDFName.of('DecodeParms')), pr = (parms instanceof PDFArray ? parms.lookup(0) : parms) as PDFDict | undefined;
  const predictor = pr instanceof PDFDict ? pr.lookup(PDFName.of('Predictor')) : undefined;
  if (predictor instanceof PDFNumber && predictor.asNumber() > 1) return null;
  const at = marks.map(b => markInPicture(m, b, W, H));
  if (at.some(x => !x)) return null;
  const g = new OffscreenCanvas(W, H).getContext('2d');
  if (!g) return null;
  try {
    const f = d.lookup(PDFName.of('Filter')), filter = (f instanceof PDFArray ? (f.size() === 1 ? f.lookup(0) : undefined) : f)?.toString();
    if (f instanceof PDFArray && f.size() > 1) return null;
    const cs = d.lookup(PDFName.of('ColorSpace')), icc = cs instanceof PDFArray && cs.lookup(0)?.toString() === '/ICCBased' ? cs.lookup(1) : undefined;
    const iccN = icc instanceof PDFRawStream ? icc.dict.lookup(PDFName.of('N')) : undefined;
    const comps = cs?.toString() === '/DeviceGray' ? 1 : cs?.toString() === '/DeviceRGB' ? 3 : iccN instanceof PDFNumber ? iccN.asNumber() : 0;
    if (comps !== 1 && comps !== 3) return null;
    if (filter === '/DCTDecode') {
      /* the size the picture itself gives is what is unpacked, whatever the PDF says of it */
      const j = plainJpeg(obj.contents);
      if (!j || !(j.w > 0 && j.h > 0 && j.w * j.h <= MAX_PIXELS)) return null;
      const bmp = await createImageBitmap(new Blob([j.bytes.slice().buffer as ArrayBuffer], { type: 'image/jpeg' }));
      g.drawImage(bmp, 0, 0, W, H); bmp.close();
    } else if ((filter === '/FlateDecode' || filter === undefined) && n('BitsPerComponent') === 8) {
      const raw = decodeWhole(obj);
      if (raw.length < W * H * comps) return null;
      /* (a band of rows at a time, so the picture is not held three times over) */
      for (let y = 0; y < H; y += BAND) {
        const h = Math.min(BAND, H - y), rgba = new Uint8ClampedArray(W * h * 4);
        for (let i = 0, s = y * W * comps; i < W * h; i++, s += comps) { rgba[i * 4] = raw[s]; rgba[i * 4 + 1] = raw[comps === 3 ? s + 1 : s]; rgba[i * 4 + 2] = raw[comps === 3 ? s + 2 : s]; rgba[i * 4 + 3] = 255; }
        g.putImageData(new ImageData(rgba, W, h), 0, y);
      }
    } else return null;
  } catch { return null; }
  g.fillStyle = g.strokeStyle = '#000'; g.lineWidth = 3; g.lineJoin = 'miter';
  for (const pts of at) {
    /* (filled, and its edge drawn over: at least a whole pixel past the mark on every side) */
    g.beginPath(); pts!.forEach((p, k) => (k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.fill(); g.stroke();
  }
  // stored losslessly (Flate) so nothing of the original pixels survives under the black
  const rgbBytes = new Uint8Array(W * H * 3);
  for (let y = 0, o = 0; y < H; y += BAND) { const px = g.getImageData(0, y, W, Math.min(BAND, H - y)).data; for (let i = 0; i < px.length; i += 4) { rgbBytes[o++] = px[i]; rgbBytes[o++] = px[i + 1]; rgbBytes[o++] = px[i + 2]; } }
  const nd = doc.context.obj({ Type: 'XObject', Subtype: 'Image', Width: W, Height: H, BitsPerComponent: 8, ColorSpace: 'DeviceRGB' });
  // no soft mask: the old one could make the blacked-out part see-through (or carry the shape of what was there)
  const fs = doc.context.flateStream(rgbBytes);
  for (const [k, v] of nd.entries()) fs.dict.set(k, v);
  return fs;
}

/** The list of pictures a picture on this page is drawn from, made the page's own all the way down: each reused drawing
 *  it is inside (a letterhead, a stamp) is copied for this page the first time, so other pages that draw it stay as they
 *  are. Undefined when the way down cannot be followed. */
export function ownWithin(doc: PDFDocument, page: PDFPage, within: string[], owned: Set<PDFPage>, copies: Set<PDFRef>): PDFDict | undefined {
  let xo = ownXObjects(doc, page, owned);
  for (const name of within) {
    const ref = xo?.get(PDFName.of(name)), form = ref instanceof PDFRef ? doc.context.lookup(ref) : undefined;
    if (!xo || !(ref instanceof PDFRef) || !(form instanceof PDFRawStream)) return undefined;
    const res = form.dict.lookup(PDFName.of('Resources'));
    /* (a drawing with no list of its own uses the one around it) */
    if (!(res instanceof PDFDict)) continue;
    const list = res.lookup(PDFName.of('XObject'));
    if (!(list instanceof PDFDict)) return undefined;
    if (copies.has(ref)) { xo = list; continue; }
    const fd = form.dict.clone(doc.context), nr = doc.context.obj({}), nx = doc.context.obj({});
    for (const [k, v] of res.entries()) nr.set(k, v);
    for (const [k, v] of list.entries()) nx.set(k, v);
    nr.set(PDFName.of('XObject'), nx); fd.set(PDFName.of('Resources'), nr);
    const copy = doc.context.register(PDFRawStream.of(fd, form.contents));
    copies.add(copy); xo.set(PDFName.of(name), copy); xo = nx;
  }
  return xo;
}

/** Makes page `i` a picture of itself (`jpg`, the page as shown). The page keeps its own object, emptied and filled
 *  again, so what points at it (bookmarks, links, named destinations, a tagged file's structure) opens the picture,
 *  and none of it keeps the page as it was in the file. */
export async function pageToPicture(doc: PDFDocument, i: number, jpg: Uint8Array): Promise<{ flattened: number }> {
  const old = doc.getPage(i), { width, height } = visibleBox(old), rot = old.getRotation().angle % 180 !== 0;
  const [W, H] = rot ? [height, width] : [width, height];
  // links stay on the picture page, moved to where they are shown; comments and form fields are only in the picture
  const toPicture = mul(inv(shownMatrix(old)), [1, 0, 0, -1, 0, H]), links: PDFObject[] = [], boxes: PDFObject[] = [];
  let flattened = 0;
  const annots = old.node.lookup(PDFName.of('Annots'));
  if (annots instanceof PDFArray) for (let k = 0; k < annots.size(); k++) {
    const a = annots.lookup(k), rect = a instanceof PDFDict ? a.lookup(PDFName.of('Rect')) : undefined;
    if (!(a instanceof PDFDict)) continue;
    if (a.get(PDFName.of('Subtype'))?.toString() === '/Widget') boxes.push(a);
    if (a.get(PDFName.of('Subtype'))?.toString() !== '/Link' || !(rect instanceof PDFArray)) { flattened++; continue; }
    const [x1, y1, x2, y2] = rect.asArray().map(n => (n instanceof PDFNumber ? n.asNumber() : 0));
    const b = mapBox(toPicture, { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) });
    a.set(PDFName.of('Rect'), doc.context.obj([b.x, b.y, b.x + b.w, b.y + b.h]));
    a.delete(PDFName.of('QuadPoints'));
    links.push(annots.get(k));
  }
  const img = await doc.embedJpg(jpg), p = doc.insertPage(i, [W, H]);
  p.drawImage(img, { x: 0, y: 0, width: W, height: H });
  doc.removePage(i);
  const keep = (k: PDFName) => k === PDFName.of('Type') || k === PDFName.of('Parent');
  for (const k of old.node.keys()) if (!keep(k)) old.node.delete(k);
  for (const [k, v] of p.node.entries()) if (!keep(k)) old.node.set(k, v);
  /* (nothing turned or cropped is taken from the page tree above it: the picture is the page as shown) */
  old.node.set(PDFName.of('Rotate'), PDFNumber.of(0));
  old.node.set(PDFName.of('CropBox'), doc.context.obj([0, 0, W, H]));
  if (links.length) old.node.set(PDFName.of('Annots'), doc.context.obj(links));
  // the fields whose boxes were on the page leave the form too (a field with a box on another page stays)
  dropWidgets(doc, boxes);
  return { flattened };
}

function drawBoxes(page: PDFPage, boxes: Box[]) {
  // boxes are in shown space (the crop box, as PDFium shows the page); map each corner into PDF space
  const m = shownMatrix(page);
  for (const b of boxes) {
    const r = mapBox(m, b);
    page.drawRectangle({ x: r.x, y: r.y, width: r.w, height: r.h, color: rgb(0, 0, 0) });
  }
}

/** `wanted`: the words (or patterns) marked with Mark all; they are also taken out of bookmark titles and alternate
 *  text, which are not page text and so are not under any mark. `confidential`: attached files go first, and nothing
 *  that could not be checked, or is only suspected, passes (PB-A08). */
export async function redact(r: Renderer, bytes: Uint8Array, marks: Marks, strongest: boolean, wanted: Wanted[] = [], confidential = false): Promise<RedactResult> {
  if (confidential) bytes = (await (await import('./clean')).secureClean(bytes, { metadata: false, scripts: false, attachments: true, comments: false, layers: false, hiddenText: false, pdfbrick: false, forms: false })).out;
  const { found: before, words: removedWords } = await textUnder(r, bytes, marks);
  // 1. text removed from the content stream; PDFium changes the pictures and drawings a marked page uses in place,
  // so those also drawn on other pages are first copied for the marked pages
  const own = await separateShared(bytes, marks);
  /* (the letters under the marks taken out of the page's own content, the rest of it left as it was, redact-text.ts:
     a page drawn in a way that cannot follow is left to PDFium, which writes the whole page again) */
  const mine = await PDFDocument.load(own, { updateMetadata: false }), done = new Set<number>();
  const { redactPageText, fontWidths } = await import('./redact-text');
  /* (words painted through a tiling pattern or under a soft mask on a mark: what paints them holds a drawing of its own,
     which taking the words out leaves in the file, so the page is made a picture; looked at before they go) */
  const painted = new Set<number>(), mineWidths = fontWidths(mine);
  for (const [i, boxes] of marks) {
    const page = mine.getPage(i), toPdf = shownMatrix(page);
    if (!strongest) { try { if (vectorUnder(mine, page, boxes, inv(toPdf), mineWidths).text) painted.add(i); } catch { painted.add(i); } }
    let res: ReturnType<typeof redactPageText> = null;
    try { res = redactPageText(mine, page, boxes.map(b => mapBox(toPdf, b))); } catch { res = null; }
    /* (nothing taken out where text was found under the marks: PDFium tries) */
    if (!res || (!res.removed && before.get(i)?.length)) continue;
    page.node.set(PDFName.of('Contents'), mine.context.register(mine.context.flateStream(res.content)));
    done.add(i);
  }
  const ownMine = done.size ? await mine.save() : own;
  /* (a page where some letter is still found under a mark, its shape standing past what the content says (a Hindi
     vowel sign drawn out of its place): PDFium as well) */
  if (done.size) {
    const still = await r.withDoc(ownMine, (e, d) => leftUnder(e, d, marks, done));
    for (const [i, texts] of still) if (texts.length) done.delete(i);
  }
  const step1 = done.size === marks.size ? ownMine : await r.withDoc(ownMine, async (e, doc) => {
    for (const [i, boxes] of marks) if (!done.has(i)) await e.redactTextInRects(doc, doc.pages[i], boxes.map(b => ({ origin: { x: b.x, y: b.y }, size: { width: b.w, height: b.h } })), { recurseForms: true, drawBlackBoxes: false }).toPromise();
    return new Uint8Array(await e.saveAsCopy(doc).toPromise());
  });
  const doc = await PDFDocument.load(step1, { updateMetadata: false });
  const notes: string[][] = [];
  const raster = new Set<number>();
  /* (pages made pictures for a drawing under a mark that could not be taken out) */
  const drawn = new Set<number>();
  const fieldsGone: string[] = [], answers: string[] = [];
  // pages given their own picture list, and the blacked-out copies only they draw (changed in place if marked again)
  const owned = new Set<PDFPage>(), copies = new Set<PDFRef>();
  /* the stored bytes of each picture blacked out (its original may stay listed where the page no longer draws it: under
     a second name, in resources the page inherited or shares), and the fonts the page let go */
  const originals: Uint8Array[] = [], letGo = new Set<PDFRef | PDFDict>();
  /* (the pictures a page with a picture blacked out lists, wherever its list comes from: one no page draws, a second
     copy of the original stored another way among them, goes from the file too) */
  const listed = new Set<PDFRef>();
  /* every comment, link, field and field box removed, emptied at the end */
  const removed = new Set<PDFDict>(), widths = fontWidths(doc);
  for (const [i, boxes] of marks) {
    const page = doc.getPage(i);
    const toShown = inv(shownMatrix(page));
    // 2. comments, links and form fields sitting on the marks go (a field from the whole form, with its value); their
    // boxes are in PDF space, mapped into shown space like the marks
    const annots = page.node.lookup(PDFName.of('Annots'));
    if (annots instanceof PDFArray) {
      const gone = new Set<PDFDict>();
      for (let k = annots.size() - 1; k >= 0; k--) {
        const a = annots.lookup(k), rect = a instanceof PDFDict ? a.lookup(PDFName.of('Rect')) : undefined;
        if (!(a instanceof PDFDict) || !(rect instanceof PDFArray)) continue;
        const [x1, y1, x2, y2] = rect.asArray().map(n => (n instanceof PDFNumber ? n.asNumber() : 0));
        const shown = mapBox(toShown, { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) });
        if (!boxes.some(b => overlap(b, shown) > 0)) continue;
        const field = a.get(PDFName.of('Subtype'))?.toString() === '/Widget' ? removeField(doc, a, removed, answers) : null;
        if (field !== null) fieldsGone.push(field); else { annots.remove(k); gone.add(a); }
      }
      // a removed comment's pop-up and replies go with it: they hold its text, or point back to it and so would keep
      // it in the file
      for (let k = annots.size() - 1; k >= 0 && gone.size; k--) {
        const a = annots.lookup(k);
        if (a instanceof PDFDict && ['Parent', 'IRT'].some(key => { const p = a.lookup(PDFName.of(key)); return p instanceof PDFDict && gone.has(p); })) { annots.remove(k); removed.add(a); }
      }
      for (const a of gone) removed.add(a);
    }
    // 3. pictures under the marks
    if (strongest) raster.add(i);
    else {
      // drawings under the marks (shapes, lines, a signature, words turned into outlines): taken out, or the page is
      // made a picture when one runs past a mark's edge
      const vec = vectorUnder(doc, page, boxes, toShown, widths);
      if (vec.stuck || painted.has(i)) { raster.add(i); drawn.add(i); }
      else if (vec.content) page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(vec.content)));
      // scanPage measures pictures from the media box; the marks are on the crop box
      const fromScan = mul(displayMatrix(page) as M, toShown);
      const scan = scanPage(doc, page), xl = page.node.Resources()?.lookup(PDFName.of('XObject')), wasListed = xl instanceof PDFDict ? xl.entries().map(([, v]) => v) : [];
      let blackened = false;
      /* (drawings nested too deep to be looked inside may hold pictures under the marks) */
      if (scan.cut) raster.add(i);
      for (const placed of scan.images) {
        const im = mapBox(fromScan, placed);
        const hit = boxes.filter(b => overlap(b, im) > 0);
        if (!hit.length) continue;
        // an inline picture has no object of its own to black out, nor has one a comment's look draws: the page is
        // made a picture instead
        if (!placed.ref || placed.within[0] === IN_APPEARANCE) { raster.add(i); continue; }
        // the picture as the page names it now: an earlier mark may have given the page its own copy
        const xo = ownWithin(doc, page, placed.within, owned, copies), ref = xo?.get(PDFName.of(placed.name));
        const black = xo && ref instanceof PDFRef ? await blackOutImage(doc, ref, mul(placed.m, fromScan), hit).catch(() => null) : null;
        if (!xo || !(ref instanceof PDFRef) || !black) { raster.add(i); continue; }
        blackened = true;
        if (copies.has(ref)) { doc.context.assign(ref, black); continue; }
        const was = doc.context.lookup(ref);
        if (was instanceof PDFRawStream) originals.push(was.contents);
        // the same picture may be drawn on other pages (a logo, a letterhead): only this page gets the blacked-out copy,
        // under every name this page lists it by
        const copy = doc.context.register(black);
        copies.add(copy);
        for (const [k, v] of xo.entries()) if (v === ref) xo.set(k, copy);
      }
      if (blackened) for (const v of wasListed) { const o = v instanceof PDFRef ? doc.context.lookup(v) : undefined; if (o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype'))?.toString() === '/Image') listed.add(v as PDFRef); }
    }
    drawBoxes(page, boxes);
    // a font only the removed words were set in still lists their letters: the page lets it go, and the save drops it
    // when no other page uses it
    const { dropUnusedFonts } = await import('./redact-text');
    dropUnusedFonts(doc, page, letGo);
  }
  for (const d of removed) wipe(doc, d);
  if (fieldsGone.length) notes.push([t('Form fields under the marks'), t('{n} removed with their answers', { n: fieldsGone.length }), t('Done')]);
  // the words outside the page text (bookmarks, alternate text, comments, form fields, properties, names of attached
  // files) go too: those marked with Mark all, and those taken from under marks drawn by hand (short pieces, a letter
  // or two, would be found anywhere)
  const looked = removedWords.filter(w => skeleton(w).length >= 3), cleaned = new Set<string>();
  /* (words from under hand marks are matched as whole words only, so "var" does not black out part of "Variance";
     scripts are left alone for them, as a whole word cut out of code breaks it: the check below still names one) */
  const lookedWhole = looked.map(wholeWord);
  const blanked = (wanted.length ? blankElsewhere(doc, wanted, cleaned) : 0) + (looked.length ? blankElsewhere(doc, lookedWhole, cleaned, { scripts: false }) : 0)
    + (xfaAnswers(doc, answers) ? (cleaned.add(t('form answers')), 1) : 0);
  // page thumbnails are pictures of the pages as they were before this redaction
  for (const p of doc.getPages()) p.node.delete(PDFName.of('Thumb'));
  /* (what a drawing or layout program keeps for itself, often the whole document once more and packed its own way: as it
     was before this redaction, and not to be read here) */
  let priv = 0;
  for (const [, o] of doc.context.enumerateIndirectObjects()) { const d = o instanceof PDFDict ? o : o instanceof PDFRawStream ? o.dict : undefined; if (d?.has(PDFName.of('PieceInfo'))) { d.delete(PDFName.of('PieceInfo')); priv++; } }
  if (priv) notes.push([t('Private application data'), '', t('Done')]);
  // PDFBrick's editable drawings keep their words outside the page (and the list of what they drew, which a later save
  // would draw again from them): what they drew stays on the pages, redacted like the rest
  for (const k of [...DATA_KEYS, ...ART_KEYS]) doc.catalog.delete(PDFName.of(k));
  // the originals of the pictures blacked out, the fonts let go and drawings no page shows that hold the words, wherever they are still listed and no page draws them
  if (dropTemplates(doc, [...wanted, ...looked])) notes.push([t('Hidden page templates'), '', t('Done')]);
  dropOrphans(doc, new Set([...picturesLike(doc, originals), ...letGo, ...listed, ...hiddenCopies(doc, [...wanted.filter(w => typeof w === 'string'), ...looked]).undrawn]));
  // what was removed (pictures replaced, fields, comments) must not stay in the file as unused objects
  collectGarbage(doc);
  let out = await doc.save();
  // 4. pages whose pictures can't be edited (or all marked pages, in the strongest mode) become pictures
  if (raster.size) {
    const imgs = await r.withDoc(out, async (e, d) => {
      const m = new Map<number, Uint8Array>();
      for (const i of raster) {
        /* 200 dots an inch, less for a page so large that its picture would not fit in memory */
        const { width: pw, height: ph } = d.pages[i].size, k = Math.min(200 / 72, Math.sqrt(MAX_PIXELS / 2 / Math.max(1, pw * ph)), 16000 / Math.max(1, pw, ph));
        const px = await r.pixels(e, d, i, k);
        const c = new OffscreenCanvas(px.width, px.height), g = c.getContext('2d')!;
        g.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
        g.fillStyle = '#000';
        for (const b of marks.get(i) ?? []) g.fillRect(Math.floor(b.x * k) - 1, Math.floor(b.y * k) - 1, Math.ceil(b.w * k) + 2, Math.ceil(b.h * k) + 2);
        m.set(i, new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer()));
      }
      return m;
    });
    const d2 = await PDFDocument.load(out, { updateMetadata: false });
    /* (what those pages drew, which resources they inherit or share may still list when no other page draws it) */
    const drew = new Set([...namedBy(d2)].filter(([, on]) => [...on].some(i => raster.has(i))).map(([ref]) => ref));
    let flattened = 0;
    for (const [i, jpg] of imgs) flattened += (await pageToPicture(d2, i, jpg)).flattened;
    dropOrphans(d2, drew);
    /* the replaced pages' text and comments go from the file */
    collectGarbage(d2);
    out = await d2.save();
    const list = (s: number[]) => s.map(i => i + 1).join(', '), forDrawings = [...raster].filter(i => drawn.has(i)), forPictures = [...raster].filter(i => !drawn.has(i));
    const pages = strongest ? t('{pages} (strongest mode)', { pages: list([...raster]) }) : [
      forPictures.length ? t('{pages} (pictures there could not be edited directly)', { pages: list(forPictures) }) : '',
      forDrawings.length ? t('{pages} (drawings there could not be removed directly)', { pages: list(forDrawings) }) : '',
    ].filter(Boolean).join('; ');
    notes.push([t('Pages turned into pictures'), flattened ? `${pages}. ${t('Comments and form fields on these pages are now part of the picture.')}` : pages, t('Done')]);
  }
  // 5. verification: read the result back like an attacker would
  const after = await r.withDoc(out, async (e, d) => leftUnder(e, d, marks));
  let passed = true;
  const checks: string[][] = [];
  // the answers of removed fields must not be in the form any more
  if (fieldsGone.length) {
    const left = await PDFDocument.load(out, { updateMetadata: false }).then(d => d.getForm().getFields().map(f => f.getName())).catch(() => [] as string[]);
    const still = fieldsGone.filter(n => left.includes(n));
    if (still.length) { passed = false; checks.push([t('Form'), t('FAILED: still in the form: {names}', { names: still.join(', ') }), '']); }
  }
  /* the result read once for the two looks below, which only read it (not for the form's: getForm takes a form's XFA
     out, and the look in attached files tells XFA parts by it) */
  /* the words taken from under the marks, by hand or with Mark all, looked for in the rest of the saved file too (short
     pieces, a letter or two, would be found anywhere) */
  const words: Wanted[] = [...wanted, ...looked];
  const read = words.length ? PDFDocument.load(out, { updateMetadata: false }) : null;
  const left = wanted.length && read ? await read.then(d => leftElsewhere(d, wanted)).catch(() => true) : false;
  /* (properties, bookmarks, comments, form answers, names of attached files; what attached files hold is below) */
  const places = looked.length ? (await foundElsewhere(out, lookedWhole).catch(() => [t('document properties')])).filter(p => p !== t('attached files')) : [];
  if (blanked || left || places.length) {
    if (left || places.length) passed = false;
    checks.push([t('Outside the page text (bookmarks, comments, form fields, properties)'), places.length ? places.join(', ') : cleaned.size ? [...cleaned].join(', ') : tn(blanked, 'The words in {n} place', 'The words in {n} places'), left || places.length ? t('FAILED: the words are still there') : t('Gone: replaced by a black bar')]);
  }
  /* the answers of removed fields, in the form's XFA data */
  if (answers.length && await PDFDocument.load(out, { updateMetadata: false }).then(d => xfaAnswers(d, answers, true) > 0).catch(() => true)) {
    passed = false; checks.push([t('Outside the page text (bookmarks, comments, form fields, properties)'), t('form answers'), t('FAILED: the words are still there')]);
  }
  /* every stream decoded and the raw bytes: words still shown on a page that was not marked there are said (the
     choice of what to mark is the user's); words found anywhere else are hidden in the file, and fail the check */
  /* (the words typed too, as typed: what stood under the marks may be read with a letter more, or as other letters) */
  const inside = [...new Set([...looked, ...wanted.filter((w): w is string => typeof w === 'string' && skeleton(w).length >= 3)])];
  const inData = inside.length ? await inFileData(out, inside).catch(() => inside) : [];
  if (inData.length) {
    const onPages = await r.withDoc(out, async (e, d) => {
      const at = new Map<string, number[]>();
      for (let i = 0; i < d.pages.length; i++) {
        const text = skeleton((await e.getPageTextRuns(d, d.pages[i]).toPromise()).runs.map(run => run.text).join(' '));
        for (const w of inData) if (text.includes(skeleton(w))) at.set(w, [...(at.get(w) ?? []), i + 1]);
        /* (the first pages each word is on are all that is named: a word on every page of a long file needs no more) */
        if (inData.every(w => (at.get(w)?.length ?? 0) >= SHOWN_PAGES)) break;
      }
      return at;
    });
    const hidden = inData.filter(w => !onPages.has(w)), shown = inData.filter(w => onPages.has(w));
    /* (a word already failed in a place named above is not named twice) */
    if (hidden.length && !places.length) { passed = false; checks.push([t('Rest of the file'), hidden.slice(0, 3).join(' · '), t('FAILED: still in the file where it cannot be seen')]); }
    /* a word shown on another page can have one more copy that is not seen (PB-A09): in a drawing no page draws it fails
       the check; in the file's other data it is said, and fails a confidential one */
    const more = shown.length ? await PDFDocument.load(out, { updateMetadata: false }).then(d => hiddenCopies(d, shown)).catch(() => ({ drawn: new Set(shown), data: new Set<string>() })) : { drawn: new Set<string>(), data: new Set<string>() };
    const both = shown.filter(w => more.drawn.has(w) || (confidential && more.data.has(w))), also = shown.filter(w => !both.includes(w) && more.data.has(w));
    if (both.length) { passed = false; checks.push([t('Rest of the file'), both.slice(0, 3).join(' · '), t('FAILED: still in the file where it cannot be seen')]); }
    if (also.length) checks.push([t('Rest of the file'), also.slice(0, 3).join(' · '), t('Also in the file where it cannot be seen')]);
    if (shown.length) checks.push([t('Rest of the file'), shown.slice(0, 3).join(' · '), t('Also on page {pages}, not marked', { pages: [...new Set(shown.flatMap(w => onPages.get(w)!))].sort((a, b) => a - b).slice(0, SHOWN_PAGES).join(', ') })]);
  }
  /* attached files are not changed: one that still holds the words is named and fails the check; one that could not be
     read is named */
  const att = read ? await read.then(d => inAttached(d, words)).catch(() => ({ holding: [] as string[], unread: [t('Attached files')] })) : { holding: [], unread: [] };
  if (att.holding.length) { passed = false; checks.push([t('Attached files'), att.holding.join(', '), t('STILL THERE: the words are in it, and Redact does not change attached files')]); }
  /* (a confidential file keeps none, so one found there at all could not be taken out: nothing unchecked passes, PB-A08) */
  if (att.unread.length) { if (confidential) passed = false; checks.push([t('Attached files'), att.unread.join(', '), t('Not checked: open it and look for the words')]); }
  /* the pictures blacked out: no original may stay in the file where no page draws it (listed under another name, in
     resources the page inherits or shares), nor be drawn under a mark */
  const pictureLeft = originals.length ? await PDFDocument.load(out, { updateMetadata: false }).then(d => {
    const drawn = namedBy(d);
    return picturesLike(d, originals).some(ref => {
      const on = drawn.get(ref);
      if (!on) return true;
      return [...on].some(i => {
        const boxes = marks.get(i);
        if (!boxes) return false;
        const pg = d.getPage(i), fromScan = mul(displayMatrix(pg) as M, inv(shownMatrix(pg)));
        return scanPage(d, pg).images.some(im => im.ref === ref && boxes.some(b => overlap(b, mapBox(fromScan, im)) > 0));
      });
    });
  }).catch(() => true) : false;
  if (pictureLeft) { passed = false; checks.push([t('Pictures under the marks'), '', t('FAILED: the original picture is still in the file')]); }
  /* drawings still under a mark (anything the removal would take out, or could not) */
  const shapes = await PDFDocument.load(out, { updateMetadata: false }).then(d => { const w = fontWidths(d); return new Set([...marks].filter(([i, boxes]) => {
    const v = vectorUnder(d, d.getPage(i), boxes, inv(shownMatrix(d.getPage(i))), w);
    return v.stuck || v.removed > 0;
  }).map(([i]) => i)); }).catch(() => new Set(marks.keys()));
  for (const [i] of marks) {
    const was = before.get(i) ?? [], still = after.get(i) ?? [];
    if (still.length || shapes.has(i)) passed = false;
    checks.push([t('Page {n}', { n: i + 1 }), was.length ? tn(was.length, '{n} piece of text under the marks', '{n} pieces of text under the marks') : t('No text under the marks'), still.length ? t('FAILED: still readable: {text}', { text: still.slice(0, 3).join(' · ') }) : shapes.has(i) ? t('FAILED: drawings are still under the marks') : t('Gone: cannot be searched, selected or copied')]);
  }
  return { out, checks: [...checks, ...notes], passed, words: [...words, ...answers], attached: att.holding.length ? 'holding' as const : att.unread.length ? 'unread' as const : undefined };
}
