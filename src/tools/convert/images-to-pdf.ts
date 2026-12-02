import { PDFDocument, pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject, type PDFPage, type PDFImage } from 'pdf-lib';
import { unzlibSync } from 'fflate';
import type { ToolContext } from '../types';

const PAPER: Record<string, [number, number] | null> = { fit: null, a4: [595.28, 841.89], letter: [612, 792] };

/** PNG and JPEG go in as they are; other formats (HEIC excepted) are converted in the browser first. */
/** The dots per inch a JPEG (JFIF or EXIF) or PNG (pHYs) says it was made at, or 0. */
export function dpiOf(b: Uint8Array): number {
  if (b[0] === 0xff && b[1] === 0xd8) {
    // the header segments, up to the picture data: JFIF (APP0) or EXIF (APP1, where phones and scanners put it)
    for (let i = 2; i + 4 <= b.length && i < 1 << 20;) {
      if (b[i] !== 0xff) break;
      const marker = b[i + 1], len = (b[i + 2] << 8) | b[i + 3], at = i + 4;
      if (marker === 0xda || len < 2) break;
      if (marker === 0xe0 && b[at] === 0x4a && b[at + 1] === 0x46 && b[at + 2] === 0x49 && b[at + 3] === 0x46) {
        const unit = b[at + 7], x = (b[at + 8] << 8) | b[at + 9];
        if (unit === 1 && x) return x;
        if (unit === 2 && x) return x * 2.54;
      }
      if (marker === 0xe1 && String.fromCharCode(...b.subarray(at, at + 4)) === 'Exif') { const d = exifDpi(b.subarray(at + 6, i + 2 + len)); if (d) return d; }
      i += 2 + len;
    }
    return 0;
  }
  if (b[0] === 0x89 && b[1] === 0x50) {
    for (let i = 8; i + 12 <= b.length && i < 1 << 20;) {
      const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0, type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
      if (type === 'pHYs' && len >= 9) { const ppm = ((b[i + 8] << 24) | (b[i + 9] << 16) | (b[i + 10] << 8) | b[i + 11]) >>> 0; return b[i + 16] === 1 ? ppm * 0.0254 : 0; }
      if (type === 'IDAT' || type === 'IEND') break;
      i += 12 + len;
    }
  }
  return 0;
}

/** XResolution and ResolutionUnit from an EXIF block's first directory (TIFF layout), as dots per inch, or 0. */
function exifDpi(t: Uint8Array): number {
  if (t.length < 8) return 0;
  const le = t[0] === 0x49, u16 = (o: number) => (le ? t[o] | (t[o + 1] << 8) : (t[o] << 8) | t[o + 1]);
  const u32 = (o: number) => (le ? (t[o] | (t[o + 1] << 8) | (t[o + 2] << 16) | (t[o + 3] << 24)) : ((t[o] << 24) | (t[o + 1] << 16) | (t[o + 2] << 8) | t[o + 3])) >>> 0;
  const ifd = u32(4);
  if (ifd + 2 > t.length) return 0;
  let res = 0, unit = 2;
  for (let k = 0, n = u16(ifd); k < n; k++) {
    const e = ifd + 2 + k * 12;
    if (e + 12 > t.length) break;
    const tag = u16(e);
    if (tag === 0x011a) { const o = u32(e + 8); if (o + 8 <= t.length && u32(o + 4)) res = u32(o) / u32(o + 4); }
    if (tag === 0x0128) unit = u16(e + 8);
  }
  return unit === 2 ? res : unit === 3 ? res * 2.54 : 0;
}

/** Why a PNG cannot be used whole, or '' when it can. The PNG reader that makes the PDF never returns on a picture cut
 *  short (it loops for ever, on the page), so the chunks and the packed picture data are checked here first: every
 *  chunk inside the file, IHDR first, IEND at the end, and the picture data unpacking to all the rows it says. */
export function pngProblem(b: Uint8Array): string {
  const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 8 || SIG.some((v, i) => b[i] !== v)) return 'it is not a PNG picture';
  const u32 = (o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  let w = 0, h = 0, depth = 0, color = 0, interlace = 0, ended = false, size = 0;
  const parts: Uint8Array[] = [];
  for (let i = 8, first = true; i < b.length;) {
    if (i + 12 > b.length) return 'the picture is cut short';
    const len = u32(i), type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
    if (i + 12 + len > b.length) return 'the picture is cut short';
    if (first) {
      if (type !== 'IHDR' || len < 13) return 'the picture is damaged';
      w = u32(i + 8); h = u32(i + 12); depth = b[i + 16]; color = b[i + 17]; interlace = b[i + 20];
      first = false;
    }
    if (type === 'IDAT') { parts.push(b.subarray(i + 8, i + 8 + len)); size += len; }
    if (type === 'IEND') { ended = true; break; }
    i += 12 + len;
  }
  if (!ended) return 'the picture is cut short';
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[color];
  if (!w || !h || !channels || ![1, 2, 4, 8, 16].includes(depth) || !parts.length) return 'the picture is damaged';
  const packed = new Uint8Array(size);
  for (let o = 0, k = 0; k < parts.length; o += parts[k].length, k++) packed.set(parts[k], o);
  let rows: Uint8Array;
  try { rows = unzlibSync(packed); } catch { return 'the picture is damaged or cut short'; }
  // each row is one filter byte and its pixels; an interlaced picture is seven smaller pictures one after the other
  const line = (pw: number) => (pw ? 1 + Math.ceil((pw * channels * depth) / 8) : 0);
  let need = 0;
  if (interlace) {
    for (const [x0, y0, dx, dy] of [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]) {
      const pw = Math.ceil((w - x0) / dx), ph = Math.ceil((h - y0) / dy);
      if (pw > 0 && ph > 0) need += ph * line(pw);
    }
  } else need = h * line(w);
  return rows.length < need ? 'the picture is damaged or cut short' : '';
}

/** The EXIF Orientation of a JPEG (1 to 8; 1 when it has none): how the stored picture is turned to be shown upright.
 *  A phone keeps the sensor's landscape pixels and says 6 for a photo taken upright. */
export function exifOrientation(b: Uint8Array): number {
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  for (let i = 2; i + 4 <= b.length && i < 1 << 20;) {
    if (b[i] !== 0xff) break;
    const marker = b[i + 1], len = (b[i + 2] << 8) | b[i + 3], at = i + 4;
    if (marker === 0xda || len < 2) break;
    if (marker === 0xe1 && String.fromCharCode(...b.subarray(at, at + 4)) === 'Exif') {
      const t = b.subarray(at + 6, i + 2 + len);
      if (t.length < 8) return 1;
      const le = t[0] === 0x49, u16 = (o: number) => (le ? t[o] | (t[o + 1] << 8) : (t[o] << 8) | t[o + 1]);
      const ifd = (le ? (t[4] | (t[5] << 8) | (t[6] << 16) | (t[7] << 24)) : ((t[4] << 24) | (t[5] << 16) | (t[6] << 8) | t[7])) >>> 0;
      if (ifd + 2 > t.length) return 1;
      for (let k = 0, n = u16(ifd); k < n; k++) {
        const e = ifd + 2 + k * 12;
        if (e + 12 > t.length) break;
        if (u16(e) === 0x0112) { const o = u16(e + 8); return o >= 1 && o <= 8 ? o : 1; }
      }
      return 1;
    }
    i += 2 + len;
  }
  return 1;
}

/** The size a picture is shown at: turned a quarter (orientations 5 to 8), its width and height swap. */
export const shownSize = (img: { width: number; height: number }, orient = 1): [number, number] => (orient >= 5 ? [img.height, img.width] : [img.width, img.height]);

/** Draws a picture upright in the box x, y, w, h (the shown size), turned and mirrored as its EXIF orientation says. */
export function drawPicture(page: PDFPage, img: PDFImage, x: number, y: number, w: number, h: number, orient = 1) {
  if (orient <= 1 || orient > 8) { page.drawImage(img, { x, y, width: w, height: h }); return; }
  // where the stored picture's unit square goes on the page, for each orientation (EXIF 2.3, tag 274)
  const m: Record<number, number[]> = {
    2: [-w, 0, 0, h, x + w, y], 3: [-w, 0, 0, -h, x + w, y + h], 4: [w, 0, 0, -h, x, y + h],
    5: [0, -h, -w, 0, x + w, y + h], 6: [0, -h, w, 0, x, y + h], 7: [0, h, w, 0, x, y], 8: [0, h, -w, 0, x + w, y],
  };
  const [a, b, c, d, e, f] = m[orient], name = page.node.newXObject('Image', img.ref);
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(a, b, c, d, e, f), drawObject(name), popGraphicsState());
}

/** The longest side a PDF page may have: 200 inches, what PDF readers accept. */
export const MAX_PAGE = 14_400;

export async function toEmbeddable(name: string, bytes: Uint8Array): Promise<{ kind: 'png' | 'jpg'; bytes: Uint8Array; orient?: number }> {
  if (bytes[0] === 0xFF && bytes[1] === 0xD8) return { kind: 'jpg', bytes, orient: exifOrientation(bytes) };
  if (bytes[0] === 0x89 && bytes[1] === 0x50) {
    const why = pngProblem(bytes);
    if (why) throw new Error(`${name} could not be read: ${why}`);
    return { kind: 'png', bytes };
  }
  const url = URL.createObjectURL(new Blob([bytes.slice().buffer as ArrayBuffer]));
  try {
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0);
    const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.92));
    return { kind: 'jpg', bytes: new Uint8Array(await blob!.arrayBuffer()) };
  } catch { throw new Error(`${name} could not be read as a picture.`); }
  finally { URL.revokeObjectURL(url); }
}

export async function run(ctx: ToolContext) {
  const files = await ctx.pickFiles('image/*,.webp,.bmp,.gif,.tif,.tiff', true);
  if (!files.length) return;
  const v = await ctx.form(`Images to PDF (${files.length})`, [
    { k: 'select', id: 'paper', label: 'Page size', value: 'fit', options: [['fit', 'Same as each picture'], ['a4', 'A4'], ['letter', 'Letter']] },
    { k: 'select', id: 'orient', label: 'Orientation', value: 'auto', options: [['auto', 'Turn to fit each picture'], ['portrait', 'Portrait'], ['landscape', 'Landscape']] },
    { k: 'note', text: 'Orientation applies to A4 and Letter pages; with "Same as each picture" each page takes the picture\'s own shape. iPhone HEIC photos: export them as JPEG first.' },
    { k: 'number', id: 'margin', label: 'Margin', value: 0, min: 0, max: 100, unit: 'pt' },
    { k: 'check', id: 'sort', label: 'Sort by file name', value: true },
  ], 'Make PDF');
  if (!v) return;
  if (v.sort) files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const doc = await PDFDocument.create();
  const bad: string[] = [];
  for (const f of files) {
    // one picture that cannot be read is skipped and named, the rest still make the PDF
    let img: Awaited<ReturnType<typeof doc.embedPng>>, orient = 1;
    try { const e = await toEmbeddable(f.name, f.bytes); orient = e.orient ?? 1; img = e.kind === 'png' ? await doc.embedPng(e.bytes) : await doc.embedJpg(e.bytes); }
    catch { bad.push(f.name); continue; }
    const m = Number(v.margin), paper = PAPER[String(v.paper)];
    // the picture as it is shown: a phone photo taken upright is stored on its side and says so (EXIF orientation)
    const [iw, ih] = shownSize(img, orient);
    // at its own size: a scan made at 150, 300 or 600 dpi says so, and keeps its real print size; pictures that say
    // less than 96 (phone photos often say 72) are taken at 96, so a page is not metres wide; and no side is longer
    // than PDF readers accept
    const dpi = dpiOf(f.bytes), pt = Math.min(72 / (dpi >= 96 && dpi <= 2400 ? dpi : 96), (MAX_PAGE - 2 * m) / Math.max(iw, ih));
    let W = iw * pt + 2 * m, H = ih * pt + 2 * m;
    if (paper) {
      [W, H] = paper;
      const land = v.orient === 'landscape' || (v.orient === 'auto' && iw > ih);
      if (land) [W, H] = [H, W];
    }
    const k = Math.min((W - 2 * m) / iw, (H - 2 * m) / ih), w = iw * k, h = ih * k;
    drawPicture(doc.addPage([W, H]), img, (W - w) / 2, (H - h) / 2, w, h, orient);
  }
  if (!doc.getPageCount()) { ctx.toast(`None of the pictures could be read: ${bad.slice(0, 3).join(', ')}${bad.length > 3 ? '…' : ''}.`, 'bad'); return; }
  await ctx.openAsNew(files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '.pdf') : 'Images.pdf', await doc.save());
  ctx.toast(`Made a ${doc.getPageCount()}-page PDF. It opened as a new tab.${bad.length ? ` Skipped, could not be read: ${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ` and ${bad.length - 3} more` : ''}.` : ''}`, bad.length ? 'bad' : undefined);
}
