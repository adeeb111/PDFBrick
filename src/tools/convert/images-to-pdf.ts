import { PDFDocument, PDFName, PDFRawStream, pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject, type PDFImage, type PDFPage } from 'pdf-lib';
import { stripJpegMeta, mendJpeg, jpegOrientation, turnsSideways, orientMatrix, iccProfile } from '../../formats/photo-meta';
import { readPhotoExif } from '../../formats/exif';
import { unzlibUpTo } from '../../formats/unzlib';
import { photoKind } from '../../formats/photo-kind';
import { PHOTO_ACCEPT } from '../../formats/registry';
import { photoJpegAsStored, photoSaid, type Say } from '../../core/photo';
import { kit } from '../../core/kit';
import { dirs, isTiff } from '../../formats/tiff';
import type { ToolContext } from '../types';
import { t, tn } from '../../i18n/i18n';

const PAPER: Record<string, [number, number] | null> = { fit: null, a4: [595.28, 841.89], letter: [612, 792] };

/** The dots per inch a JPEG (JFIF or EXIF), PNG (pHYs) or TIFF says it was made at, or 0. */
export function dpiOf(b: Uint8Array): number {
  if (isTiff(b)) { const d = dirs(b)[0], x = d?.get(282)?.[0] ?? 0, unit = d?.get(296)?.[0] ?? 2; return unit === 2 ? x : unit === 3 ? x * 2.54 : 0; }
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
  if (b.length < 8 || SIG.some((v, i) => b[i] !== v)) return t('it is not a PNG picture');
  const u32 = (o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  let w = 0, h = 0, depth = 0, color = 0, interlace = 0, ended = false, size = 0;
  const parts: Uint8Array[] = [];
  for (let i = 8, first = true; i < b.length;) {
    if (i + 12 > b.length) return t('the picture is cut short');
    const len = u32(i), type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
    if (i + 12 + len > b.length) return t('the picture is cut short');
    if (first) {
      if (type !== 'IHDR' || len < 13) return t('the picture is damaged');
      w = u32(i + 8); h = u32(i + 12); depth = b[i + 16]; color = b[i + 17]; interlace = b[i + 20];
      first = false;
    }
    if (type === 'IDAT') { parts.push(b.subarray(i + 8, i + 8 + len)); size += len; }
    if (type === 'IEND') { ended = true; break; }
    i += 12 + len;
  }
  if (!ended) return t('the picture is cut short');
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[color];
  if (!w || !h || !channels || ![1, 2, 4, 8, 16].includes(depth) || !parts.length) return t('the picture is damaged');
  const packed = new Uint8Array(size);
  for (let o = 0, k = 0; k < parts.length; o += parts[k].length, k++) packed.set(parts[k], o);
  // each row is one filter byte and its pixels; an interlaced picture is seven smaller pictures one after the other
  const line = (pw: number) => (pw ? 1 + Math.ceil((pw * channels * depth) / 8) : 0);
  let need = 0;
  if (interlace) {
    for (const [x0, y0, dx, dy] of [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]) {
      const pw = Math.ceil((w - x0) / dx), ph = Math.ceil((h - y0) / dy);
      if (pw > 0 && ph > 0) need += ph * line(pw);
    }
  } else need = h * line(w);
  /* (unpacked no further than its own size says) */
  try { return unzlibUpTo(packed, need).length < need ? t('the picture is damaged or cut short') : ''; } catch { return t('the picture is damaged or cut short'); }
}

/** A picture as PDF-ready bytes. A JPEG goes in as it is, without what it says about where, when and with what it was
 *  taken (place, camera serial number: nobody sees it in the PDF, and it went along with every copy); turn is its EXIF
 *  orientation, for drawPicture (a PNG's too). A PNG goes in as it is. Every other photo (HEIC, TIFF, AVIF, RAW, WebP, GIF…),
 *  and an animated PNG, which the PDF library cannot take, is opened by the kit; a drawing (SVG), BMP or icon is drawn by
 *  the browser. */
export async function toEmbeddable(name: string, bytes: Uint8Array, say?: Say): Promise<{ kind: 'png' | 'jpg'; bytes: Uint8Array; turn: number; /** its colour profile, when it is not in the bytes */ icc?: Uint8Array; /** its colours are Adobe RGB, which only its camera details said */ adobe?: true }> {
  /* (of a photo that stays as it is, its warnings are asked for: it is not decoded) */
  if (say && photoKind(bytes) && ((bytes[0] === 0xFF && bytes[1] === 0xD8) || (bytes[0] === 0x89 && !animatedPng(bytes)))) { const i = await kit.photoInfo(bytes), said = i.ok ? photoSaid(i.warnings) : ''; if (said) say(said); }
  /* (a damaged one is put in order first: PDF viewers stop at the damage) */
  if (bytes[0] === 0xFF && bytes[1] === 0xD8) return { kind: 'jpg', bytes: stripJpegMeta(mendJpeg(bytes) ?? bytes), turn: jpegOrientation(bytes), ...(readPhotoExif(bytes)['Colour space'] === 'Adobe RGB' && !iccProfile(bytes) ? { adobe: true as const } : {}) };
  if (bytes[0] === 0x89 && bytes[1] === 0x50) {
    const why = pngProblem(bytes);
    if (why) throw new Error(t('{name} could not be read: {why}', { name, why }));
    const o = Number(readPhotoExif(bytes).Orientation);
    if (!animatedPng(bytes)) return { kind: 'png', bytes, turn: o >= 1 && o <= 8 ? Math.round(o) : 1 };
  }
  if (photoKind(bytes)) {
    try { return { kind: 'jpg', ...await photoJpegAsStored(bytes, say), turn: 1 }; }
    catch (e) { throw new Error(t('{name} could not be read: {why}', { name, why: (e as Error).message })); }
  }
  const url = URL.createObjectURL(new Blob([bytes.slice().buffer as ArrayBuffer]));
  try {
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0);
    const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.92));
    return { kind: 'jpg', bytes: new Uint8Array(await blob!.arrayBuffer()), turn: 1 };
  } catch { throw new Error(t('{name} could not be read as a picture.', { name })); }
  finally { URL.revokeObjectURL(url); }
}

/** A PNG with an animation control chunk (APNG) before its picture data. */
export function animatedPng(b: Uint8Array): boolean {
  for (let i = 8; i + 8 <= b.length && i < 1 << 20;) {
    const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0, type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
    if (type === 'acTL') return true;
    if (type === 'IDAT' || type === 'IEND') return false;
    i += 12 + len;
  }
  return false;
}

/** A picture embedded in doc: w and h are its size in pixels as shown (turned by its orientation). Its colour profile,
 *  when it has one, goes with it, so photos in a wide-gamut space (Adobe RGB, Display P3) keep their colours. */
export interface Picture { img: PDFImage; w: number; h: number; turn: number }
export async function embedPicture(doc: PDFDocument, name: string, bytes: Uint8Array, say?: Say): Promise<Picture> {
  const e = await toEmbeddable(name, bytes, say);
  const img = e.kind === 'png' ? await doc.embedPng(e.bytes) : await doc.embedJpg(e.bytes);
  const icc = e.icc ? { data: e.icc, n: 3 } : iccProfile(e.bytes);
  if (icc) {
    await img.embed();
    const x = doc.context.lookup(img.ref);
    const cs = x instanceof PDFRawStream ? x.dict.get(PDFName.of('ColorSpace')) : undefined;
    const n = cs === PDFName.of('DeviceGray') ? 1 : cs === PDFName.of('DeviceRGB') ? 3 : cs === PDFName.of('DeviceCMYK') ? 4 : 0;
    if (x instanceof PDFRawStream && n === icc.n) {
      const profile = doc.context.flateStream(icc.data, { N: n, Alternate: cs });
      x.dict.set(PDFName.of('ColorSpace'), doc.context.obj([PDFName.of('ICCBased'), doc.context.register(profile)]));
    }
  }
  /* (Adobe RGB said without a profile: the same colours, by numbers PDF readers know) */
  if (e.adobe) {
    await img.embed(); const x = doc.context.lookup(img.ref);
    if (x instanceof PDFRawStream && x.dict.get(PDFName.of('ColorSpace')) === PDFName.of('DeviceRGB')) x.dict.set(PDFName.of('ColorSpace'), doc.context.obj([PDFName.of('CalRGB'), { WhitePoint: [0.9505, 1, 1.089], Gamma: [2.19921875, 2.19921875, 2.19921875], Matrix: [0.57667, 0.29734, 0.02703, 0.18556, 0.62736, 0.07069, 0.18823, 0.07529, 0.99134] }]));
  }
  const side = turnsSideways(e.turn);
  return { img, w: side ? img.height : img.width, h: side ? img.width : img.height, turn: e.turn };
}

/** Draws a picture into the box at x, y (w by h as shown), turned and mirrored as its orientation says. */
export function drawPicture(page: PDFPage, p: Picture, x: number, y: number, w: number, h: number) {
  if (p.turn === 1) { page.drawImage(p.img, { x, y, width: w, height: h }); return; }
  const name = page.node.newXObject('Image', p.img.ref);
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...orientMatrix(p.turn, x, y, w, h)), drawObject(name), popGraphicsState());
}

export async function run(ctx: ToolContext) {
  const files = await ctx.pickFiles(`${PHOTO_ACCEPT},image/bmp,image/svg+xml,.bmp,.svg`, true);
  if (!files.length) return;
  const v = await ctx.form(t('Images to PDF ({n})', { n: files.length }), [
    { k: 'select', id: 'paper', label: 'Page size', value: 'fit', options: [['fit', 'Same as each picture'], ['a4', 'A4'], ['letter', 'Letter']] },
    { k: 'select', id: 'orient', label: 'Orientation', value: 'auto', options: [['auto', 'Turn to fit each picture'], ['portrait', 'Portrait'], ['landscape', 'Landscape']] },
    { k: 'note', text: 'Orientation applies to A4 and Letter pages; with "Same as each picture" each page takes the picture\'s own shape. iPhone photos (HEIC) can be picked too.' },
    { k: 'number', id: 'margin', label: 'Margin', value: 0, min: 0, max: 100, unit: 'pt' },
    { k: 'check', id: 'sort', label: 'Sort by file name', value: true },
  ], 'Make PDF');
  if (!v) return;
  if (v.sort) files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const doc = await PDFDocument.create();
  const bad: string[] = [], why = new Set<string>(), told: string[] = [];
  for (const f of files) {
    // one picture that cannot be read is skipped and named, the rest still make the PDF
    let pic: Picture;
    try { pic = await embedPicture(doc, f.name, f.bytes, s => { told.push(`${f.name}: ${s}`); }); } catch (e) { bad.push(f.name); const m = String((e as Error)?.message ?? ''); why.add(m.startsWith(f.name) ? m : `${f.name}: ${m}`); continue; }
    addPicturePage(doc, pic, dpiOf(f.bytes), String(v.paper), String(v.orient), Number(v.margin));
  }
  if (!doc.getPageCount()) { ctx.toast(`${t('None of the pictures could be read: {files}.', { files: `${bad.slice(0, 3).join(', ')}${bad.length > 3 ? '…' : ''}` })} ${[...why][0] ?? ''}`.trim(), 'bad'); return; }
  await ctx.openAsNew(files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '.pdf') : 'Images.pdf', await doc.save());
  const names = bad.slice(0, 3).join(', '), skipped = bad.length > 3 ? t('Skipped, could not be read: {names} and {more} more.', { names, more: bad.length - 3 }) : t('Skipped, could not be read: {names}.', { names }), first = [...why][0] ?? '';
  ctx.toast(`${t('Made a {n}-page PDF. It opened as a new tab.', { n: doc.getPageCount() })}${bad.length ? ` ${skipped} ${first}` : ''}${told.length ? ` ${told.slice(0, 2).join(' ')}${told.length > 2 ? ` ${tn(told.length - 2, 'And {n} more like this.', 'And {n} more like this.')}` : ''}` : ''}`, bad.length || told.length ? 'bad' : undefined);
}

/** A page for one picture: its own shape at its own size, or A4 or Letter turned to suit it (by its shape as shown). */
export function addPicturePage(doc: PDFDocument, pic: Picture, dpi: number, paperId = 'fit', orient = 'auto', m = 0) {
  const paper = PAPER[paperId] ?? null;
  // at its own size: a scan made at 150, 300 or 600 dpi says so, and keeps its real print size; pictures that say
  // less than 96 (phone photos often say 72) are taken at 96, so a page is not metres wide
  // (and no side longer than the 200 inches PDF readers accept)
  const pt = Math.min(72 / (dpi >= 96 && dpi <= 2400 ? dpi : 96), (14_400 - 2 * m) / Math.max(pic.w, pic.h));
  /* (and no side shorter than the 3 pt PDF readers accept: a strip a pixel or two high, a tiny icon) */
  let W = Math.max(3, pic.w * pt + 2 * m), H = Math.max(3, pic.h * pt + 2 * m);
  if (paper) {
    [W, H] = paper;
    const land = orient === 'landscape' || (orient === 'auto' && pic.w > pic.h);
    if (land) [W, H] = [H, W];
  }
  const k = Math.min((W - 2 * m) / pic.w, (H - 2 * m) / pic.h), w = pic.w * k, h = pic.h * k;
  drawPicture(doc.addPage([W, H]), pic, (W - w) / 2, (H - h) / 2, w, h);
}