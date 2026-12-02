// Verified redaction. Marked text is removed from the page content by PDFium, pictures under
// the marks are blacked out in their pixels, a black box is drawn, and then the result is read
// back to prove nothing under the marks can still be found or copied.
import { PDFDocument, PDFName, PDFRawStream, PDFNumber, PDFArray, PDFDict, PDFRef, rgb, decodePDFRawStream, type PDFPage } from 'pdf-lib';
import type { Renderer } from '../engine/pdfium';
import { scanPage } from '../core/content';
import { displayMatrix } from '../draw/pdf';
import { collectGarbage } from '../core/gc';

export interface Box { x: number; y: number; w: number; h: number }
export type Marks = Map<number, Box[]>;
export interface RedactResult { out: Uint8Array; checks: string[][]; passed: boolean }

const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** Text found under the marks before redacting (to check it is gone afterwards). */
async function textUnder(r: Renderer, bytes: Uint8Array, marks: Marks) {
  return r.withDoc(bytes, async (e, doc) => {
    const found = new Map<number, string[]>();
    for (const [i, boxes] of marks) {
      const runs = (await e.getPageTextRuns(doc, doc.pages[i]).toPromise()).runs;
      found.set(i, runs.filter(run => boxes.some(b => overlap(b, { x: run.rect.origin.x, y: run.rect.origin.y, w: run.rect.size.width, h: run.rect.size.height }) > 0)).map(run => run.text.trim()).filter(Boolean));
    }
    return found;
  });
}

/** Blacks out the marked part of a picture in its own pixels. Returns false if the picture's format can't be edited. */
async function blackOutImage(doc: PDFDocument, ref: PDFRef, imgBox: Box, marks: Box[]): Promise<boolean> {
  const obj = doc.context.lookup(ref);
  if (!(obj instanceof PDFRawStream)) return false;
  const d = obj.dict, W = (d.get(PDFName.of('Width')) as PDFNumber).asNumber(), H = (d.get(PDFName.of('Height')) as PDFNumber).asNumber();
  const f = d.get(PDFName.of('Filter')), filter = (f instanceof PDFArray ? (f.size() === 1 ? f.get(0) : undefined) : f)?.toString();
  let cs = d.get(PDFName.of('ColorSpace')); if (cs instanceof PDFRef) cs = doc.context.lookup(cs);
  const comps = cs?.toString() === '/DeviceGray' ? 1 : cs?.toString() === '/DeviceRGB' ? 3 : cs instanceof PDFArray && cs.get(0)?.toString() === '/ICCBased' ? ((doc.context.lookup(cs.get(1)) as PDFRawStream).dict.get(PDFName.of('N')) as PDFNumber)?.asNumber() : 0;
  let bmp: ImageBitmap;
  try {
    if (filter === '/DCTDecode' && (comps === 1 || comps === 3)) bmp = await createImageBitmap(new Blob([obj.contents.slice().buffer as ArrayBuffer], { type: 'image/jpeg' }));
    else if ((filter === '/FlateDecode' || filter === undefined) && (comps === 1 || comps === 3) && (d.get(PDFName.of('BitsPerComponent')) as PDFNumber)?.asNumber() === 8) {
      const raw = decodePDFRawStream(obj).decode(), rgba = new Uint8ClampedArray(W * H * 4);
      for (let i = 0; i < W * H; i++) { const s = i * comps; rgba[i * 4] = raw[s]; rgba[i * 4 + 1] = raw[comps === 3 ? s + 1 : s]; rgba[i * 4 + 2] = raw[comps === 3 ? s + 2 : s]; rgba[i * 4 + 3] = 255; }
      bmp = await createImageBitmap(new ImageData(rgba, W, H));
    } else return false;
  } catch { return false; }
  const c = new OffscreenCanvas(W, H), g = c.getContext('2d')!;
  g.drawImage(bmp, 0, 0); bmp.close();
  g.fillStyle = '#000';
  for (const m of marks) {
    // mark box in page space → picture pixels (pictures are drawn upright in nearly all files)
    const x = ((m.x - imgBox.x) / imgBox.w) * W, y = ((m.y - imgBox.y) / imgBox.h) * H;
    g.fillRect(Math.floor(x) - 1, Math.floor(y) - 1, Math.ceil((m.w / imgBox.w) * W) + 2, Math.ceil((m.h / imgBox.h) * H) + 2);
  }
  // stored losslessly (Flate) so nothing of the original pixels survives under the black
  const px = g.getImageData(0, 0, W, H).data, rgbBytes = new Uint8Array(W * H * 3);
  for (let i = 0; i < W * H; i++) { rgbBytes[i * 3] = px[i * 4]; rgbBytes[i * 3 + 1] = px[i * 4 + 1]; rgbBytes[i * 3 + 2] = px[i * 4 + 2]; }
  const nd = doc.context.obj({ Type: 'XObject', Subtype: 'Image', Width: W, Height: H, BitsPerComponent: 8, ColorSpace: 'DeviceRGB' });
  // no soft mask: the old one could make the blacked-out part see-through (or carry the shape of what was there)
  const fs = doc.context.flateStream(rgbBytes);
  for (const [k, v] of nd.entries()) fs.dict.set(k, v);
  doc.context.assign(ref, fs);
  return true;
}

function drawBoxes(page: PDFPage, boxes: Box[]) {
  // boxes are in displayed space; map each corner into PDF space
  const m = displayMatrix(page);
  const P = (x: number, y: number) => ({ x: x * m[0] + y * m[2] + m[4], y: x * m[1] + y * m[3] + m[5] });
  for (const b of boxes) {
    const pts = [P(b.x, b.y), P(b.x + b.w, b.y), P(b.x, b.y + b.h), P(b.x + b.w, b.y + b.h)];
    const x1 = Math.min(...pts.map(p => p.x)), x2 = Math.max(...pts.map(p => p.x)), y1 = Math.min(...pts.map(p => p.y)), y2 = Math.max(...pts.map(p => p.y));
    page.drawRectangle({ x: x1, y: y1, width: x2 - x1, height: y2 - y1, color: rgb(0, 0, 0) });
  }
}

export async function redact(r: Renderer, bytes: Uint8Array, marks: Marks, strongest: boolean): Promise<RedactResult> {
  const before = await textUnder(r, bytes, marks);
  // 1. text removed from the content stream
  const step1 = await r.withDoc(bytes, async (e, doc) => {
    for (const [i, boxes] of marks) await e.redactTextInRects(doc, doc.pages[i], boxes.map(b => ({ origin: { x: b.x, y: b.y }, size: { width: b.w, height: b.h } })), { recurseForms: true, drawBlackBoxes: false }).toPromise();
    return new Uint8Array(await e.saveAsCopy(doc).toPromise());
  });
  const doc = await PDFDocument.load(step1, { updateMetadata: false });
  const notes: string[][] = [];
  const raster = new Set<number>();
  // 2. pictures under the marks
  for (const [i, boxes] of marks) {
    const page = doc.getPage(i);
    if (strongest) { raster.add(i); continue; }
    for (const im of scanPage(doc, page).images) {
      const hit = boxes.filter(b => overlap(b, im) > 0);
      if (!hit.length) continue;
      // an inline picture has no object of its own to black out: the page is made a picture instead
      if (!im.ref) { raster.add(i); continue; }
      if (!(await blackOutImage(doc, im.ref, im, hit))) raster.add(i);
    }
    // 3. comments and links sitting on the marks go too
    const annots = page.node.lookup(PDFName.of('Annots'));
    if (annots instanceof PDFArray) {
      const gone = new Set<PDFDict>();
      for (let k = annots.size() - 1; k >= 0; k--) {
        const a = annots.lookup(k), rect = a instanceof PDFDict ? a.lookup(PDFName.of('Rect')) : undefined;
        if (rect instanceof PDFArray) {
          const [x1, y1, x2, y2] = rect.asArray().map(n => (n as PDFNumber).asNumber()), H = page.getHeight();
          if (boxes.some(b => overlap(b, { x: Math.min(x1, x2), y: H - Math.max(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) }) > 0)) { annots.remove(k); gone.add(a as PDFDict); }
        }
      }
      // a removed comment's pop-up and replies go with it: they hold its text, or point back to it and so would keep
      // it in the file
      for (let k = annots.size() - 1; k >= 0 && gone.size; k--) {
        const a = annots.lookup(k);
        if (a instanceof PDFDict && ['Parent', 'IRT'].some(key => { const p = a.lookup(PDFName.of(key)); return p instanceof PDFDict && gone.has(p); })) annots.remove(k);
      }
    }
    drawBoxes(page, boxes);
  }
  // what was taken off the pages (comments on the marks) is dropped from the file too, not left in it unreachable
  collectGarbage(doc);
  let out = await doc.save();
  // 4. pages whose pictures can't be edited (or all marked pages, in the strongest mode) become pictures
  if (raster.size) {
    const imgs = await r.withDoc(out, async (e, d) => {
      const m = new Map<number, Uint8Array>();
      for (const i of raster) {
        const px = await r.pixels(e, d, i, 200 / 72);
        const c = new OffscreenCanvas(px.width, px.height), g = c.getContext('2d')!;
        g.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
        g.fillStyle = '#000';
        for (const b of marks.get(i) ?? []) g.fillRect(b.x * (200 / 72), b.y * (200 / 72), b.w * (200 / 72), b.h * (200 / 72));
        m.set(i, new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer()));
      }
      return m;
    });
    const d2 = await PDFDocument.load(out, { updateMetadata: false });
    for (const [i, jpg] of imgs) {
      const old = d2.getPage(i), { width, height } = old.getSize(), rot = old.getRotation().angle % 180 !== 0;
      const [W, H] = rot ? [height, width] : [width, height];
      const img = await d2.embedJpg(jpg), p = d2.insertPage(i, [W, H]);
      p.drawImage(img, { x: 0, y: 0, width: W, height: H });
      d2.removePage(i + 1);
    }
    /* the replaced pages, with their text and comments, go from the file */
    collectGarbage(d2);
    out = await d2.save();
    notes.push(['Pages turned into pictures', `${[...raster].map(i => i + 1).join(', ')}${strongest ? ' (strongest mode)' : ' (pictures there could not be edited directly)'}`, 'Done']);
  }
  // 5. verification: read the result back like an attacker would
  const after = await r.withDoc(out, async (e, d) => {
    const left = new Map<number, string[]>();
    for (const [i, boxes] of marks) {
      const runs = (await e.getPageTextRuns(d, d.pages[i]).toPromise()).runs;
      // a run that touches a mark is looked at letter by letter: text still under a mark counts even when it is a
      // small part of a long line (a surname at its end), but the rest of a line whose middle word was removed keeps
      // one box spanning the gap, and is not text under the mark
      const near = runs.filter(run => boxes.some(b => overlap(b, { x: run.rect.origin.x, y: run.rect.origin.y, w: run.rect.size.width, h: run.rect.size.height }) > 0));
      const glyphs = near.length ? await e.getPageGlyphs(d, d.pages[i]).toPromise() : [];
      const under = (k: number) => {
        const g = glyphs[k] as { origin: { x: number; y: number }; size: { width: number; height: number }; tightOrigin?: { x: number; y: number }; tightSize?: { width: number; height: number } } | undefined;
        if (!g) return false;
        const o = g.tightOrigin ?? g.origin, z = g.tightSize ?? g.size, cx = o.x + z.width / 2, cy = o.y + z.height / 2;
        return boxes.some(b => cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h);
      };
      left.set(i, near.filter(run => { for (let k = run.charIndex; k < run.charIndex + run.charCount; k++) if (under(k)) return true; return false; }).map(run => run.text.trim()).filter(Boolean));
    }
    return left;
  });
  let passed = true;
  const checks: string[][] = [];
  for (const [i] of marks) {
    const was = before.get(i) ?? [], still = after.get(i) ?? [];
    if (still.length) passed = false;
    checks.push([`Page ${i + 1}`, was.length ? `${was.length} piece${was.length === 1 ? '' : 's'} of text under the marks` : 'No text under the marks', still.length ? `FAILED: still readable: ${still.slice(0, 3).join(' · ')}` : 'Gone: cannot be searched, selected or copied']);
  }
  return { out, checks: [...checks, ...notes], passed };
}
