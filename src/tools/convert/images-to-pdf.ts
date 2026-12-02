import { PDFDocument } from 'pdf-lib';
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

export async function toEmbeddable(name: string, bytes: Uint8Array): Promise<{ kind: 'png' | 'jpg'; bytes: Uint8Array }> {
  if (bytes[0] === 0xFF && bytes[1] === 0xD8) return { kind: 'jpg', bytes };
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return { kind: 'png', bytes };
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
    let e: Awaited<ReturnType<typeof toEmbeddable>>;
    try { e = await toEmbeddable(f.name, f.bytes); } catch { bad.push(f.name); continue; }
    const img = e.kind === 'png' ? await doc.embedPng(e.bytes) : await doc.embedJpg(e.bytes);
    const m = Number(v.margin), paper = PAPER[String(v.paper)];
    // at its own size: a scan made at 150, 300 or 600 dpi says so, and keeps its real print size; pictures that say
    // less than 96 (phone photos often say 72) are taken at 96, so a page is not metres wide
    const dpi = dpiOf(f.bytes), pt = 72 / (dpi >= 96 && dpi <= 2400 ? dpi : 96);
    let W = img.width * pt + 2 * m, H = img.height * pt + 2 * m;
    if (paper) {
      [W, H] = paper;
      const land = v.orient === 'landscape' || (v.orient === 'auto' && img.width > img.height);
      if (land) [W, H] = [H, W];
    }
    const k = Math.min((W - 2 * m) / img.width, (H - 2 * m) / img.height), w = img.width * k, h = img.height * k;
    doc.addPage([W, H]).drawImage(img, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
  }
  if (!doc.getPageCount()) { ctx.toast(`None of the pictures could be read: ${bad.slice(0, 3).join(', ')}${bad.length > 3 ? '…' : ''}.`, 'bad'); return; }
  await ctx.openAsNew(files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '.pdf') : 'Images.pdf', await doc.save());
  ctx.toast(`Made a ${doc.getPageCount()}-page PDF. It opened as a new tab.${bad.length ? ` Skipped, could not be read: ${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ` and ${bad.length - 3} more` : ''}.` : ''}`, bad.length ? 'bad' : undefined);
}
