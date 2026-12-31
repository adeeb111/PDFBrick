import { visibleBox } from '../../core/page-size';
import { PDFDocument, PDFName, PDFNumber } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { parsePages } from '../../core/page-range';
import { collectGarbage } from '../../core/gc';
import { stopIfAborted } from '../../core/controller';
import { t, tn } from '../../i18n/i18n';

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

/** Page i becomes the picture (PNG or JPEG bytes). The page itself stays, with its drawing replaced, so links and
 *  bookmarks that open it still do, and its old text and pictures are left unused for the clean-up to take away. */
export async function swapForPicture(doc: PDFDocument, i: number, data: Uint8Array) {
  // the picture is of the page as shown (its crop box), so the page takes that size, not the media box's
  const old = doc.getPage(i), { width, height } = visibleBox(old), rot = old.getRotation().angle % 180 !== 0;
  const [W, H] = rot ? [height, width] : [width, height];
  const img = data[0] === 0x89 ? await doc.embedPng(data) : await doc.embedJpg(data);
  const page = doc.insertPage(i, [W, H]);
  page.drawImage(img, { x: 0, y: 0, width: W, height: H });
  for (const k of ['CropBox', 'BleedBox', 'TrimBox', 'ArtBox', 'Rotate', 'Annots', 'UserUnit', 'Group']) old.node.delete(PDFName.of(k));
  for (const k of ['MediaBox', 'Contents', 'Resources']) old.node.set(PDFName.of(k), page.node.get(PDFName.of(k))!);
  /* nothing turned or cropped is taken from the page tree above it either: the picture is the page as shown */
  old.node.set(PDFName.of('Rotate'), PDFNumber.of(0));
  old.node.set(PDFName.of('CropBox'), doc.context.obj([0, 0, W, H]));
  doc.removePage(i);
}

/** Straightens slightly crooked scans, whitens the paper and deepens the ink. Pages become clean pictures. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  // pages with real text (a typed document, or a scan already made searchable) would lose it: found first, and left
  // alone unless the person says otherwise
  const texted = new Set<number>();
  await ctx.renderer.withDoc(rev.bytes, async (e, doc) => {
    for (let i = 0; i < rev.pageCount; i++) if (String(await e.extractText(doc, [i]).toPromise()).trim()) texted.add(i);
  });
  const v = await ctx.form('Clean up scans', [
    ...(texted.size ? [{ k: 'check' as const, id: 'skipText', label: ctx.unattended ? 'Leave pages that have text as they are' : texted.size === rev.pageCount ? t('Leave pages that have text as they are (every page here has text, so it may not be a scan)') : tn(texted.size, 'Leave the {n} page that have text as they are', 'Leave the {n} pages that have text as they are'), value: true }] : []),
    { k: 'check', id: 'deskew', label: 'Straighten crooked pages', value: true },
    { k: 'check', id: 'whiten', label: 'Whiten the paper and remove shadows', value: true },
    { k: 'check', id: 'gray', label: 'Make black and white (smaller, sharper text)', value: false },
    { k: 'select', id: 'dpi', label: 'Resolution', value: '200', options: [['150', '150 dpi'], ['200', '200 dpi'], ['300', '300 dpi']] },
    { k: 'pages', id: 'pages', label: 'Pages', value: '', total: rev.pageCount },
    { k: 'note', text: 'Cleaned pages become pictures: links, comments and form fields on them are removed, and their text can no longer be searched. Run Make searchable (OCR) afterwards to search it again.' },
  ], 'Clean pages');
  if (!v) return;
  const pages = parsePages(String(v.pages), rev.pageCount).filter(i => !(v.skipText && texted.has(i))), scale = Number(v.dpi) / 72;
  if (!pages.length) { ctx.toast(t('Every chosen page has text, so none was changed. Untick the box about pages with text to clean them anyway.')); return; }
  const out = new Map<number, Uint8Array>();
  // only the finished, compressed pages are kept; the working buffers and the two canvases are reused page to page
  let tmp: OffscreenCanvas | null = null, c: OffscreenCanvas | null = null, gray = new Float32Array(0);
  await ctx.renderer.withDoc(rev.bytes, async (e, doc) => {
    for (const i of pages) {
      ctx.toast(t('Cleaning page {n}…', { n: i + 1 }));
      const px = await ctx.renderer.pixels(e, doc, i, scale);
      const W = px.width, H = px.height, src = px.data;
      if (gray.length < W * H) gray = new Float32Array(W * H);
      const gr = gray.subarray(0, W * H);
      for (let k = 0; k < W * H; k++) gr[k] = 0.299 * src[k * 4] + 0.587 * src[k * 4 + 1] + 0.114 * src[k * 4 + 2];
      // the paper's own brightness round each point; each colour is divided by it, so colour stays colour
      const paper = v.whiten ? paperLevel(gr, W, H, Number(v.dpi)) : null;
      if (paper) for (let k = 0; k < W * H; k++) gr[k] = stretch(gr[k] / paper(k));
      const angle = v.deskew ? skewAngle(gr, W, H) : 0;
      if (!c || c.width !== W || c.height !== H) { c = new OffscreenCanvas(W, H); tmp = new OffscreenCanvas(W, H); }
      const g = c.getContext('2d')!, img = new ImageData(W, H), d = img.data;
      for (let k = 0, o = 0; k < W * H; k++, o += 4) {
        if (v.gray) { d[o] = d[o + 1] = d[o + 2] = gr[k] < 150 ? 0 : 255; }
        else if (paper) { const p = paper(k); d[o] = stretch(src[o] / p); d[o + 1] = stretch(src[o + 1] / p); d[o + 2] = stretch(src[o + 2] / p); }
        else { d[o] = src[o]; d[o + 1] = src[o + 1]; d[o + 2] = src[o + 2]; }
        d[o + 3] = 255;
      }
      tmp!.getContext('2d')!.putImageData(img, 0, 0);
      g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      g.translate(W / 2, H / 2); g.rotate((-angle * Math.PI) / 180); g.drawImage(tmp!, -W / 2, -H / 2);
      const blob = await c.convertToBlob(v.gray ? { type: 'image/png' } : { type: 'image/jpeg', quality: 0.82 });
      out.set(i, new Uint8Array(await blob.arrayBuffer()));
    }
  });
  await ctx.controller.apply(id, {
    kind: 'clean-scans', label: tn(out.size, 'Cleaned {n} page', 'Cleaned {n} pages'),
    async run(bytes, signal) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      for (const [i, data] of out) {
        stopIfAborted(signal);
        await swapForPicture(doc, i, data);
      }
      // the replaced pages' pictures and text must not stay in the file unseen (they doubled its size)
      collectGarbage(doc);
      return doc.save();
    },
  });
  // clean pictures at the chosen resolution can take more room than the scan did: said, with what to do about it
  const before = rev.bytes.length, after = ctx.controller.current(id).bytes.length;
  ctx.toast(`${tn(out.size, 'Cleaned {n} page. Undo brings the originals back.', 'Cleaned {n} pages. Undo brings the originals back.')}${after > before * 1.05 ? ` ${t('The file grew from {before} to {after}: Compress PDF, black and white or a lower resolution makes it smaller.', { before: kb(before), after: kb(after) })}` : ''}`);
}

/** A value divided by the paper's brightness (0 to 1) made a colour again, with the contrast stretched. */
export const stretch = (v: number) => Math.max(0, Math.min(255, (v * 255 - 70) * (255 / 175)));

/** The paper's brightness round each pixel (by index), for dividing out shading and shadows. Each 24 px block's
 *  brightest pixel, then the brightest block within about an inch: a stamp, a highlighted line or a shaded box has
 *  paper within an inch of it, so it is measured against that paper and keeps its colour. (Measured block by block
 *  alone, any mark wider than a block was taken for paper and whitened away.) */
export function paperLevel(g: Float32Array, W: number, H: number, dpi: number) {
  const s = 24, bw = Math.ceil(W / s), bh = Math.ceil(H / s), r = Math.max(2, Math.ceil(dpi / s));
  const m = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let v = 0;
    for (let y = by * s; y < Math.min(H, by * s + s); y += 3) for (let x = bx * s; x < Math.min(W, bx * s + s); x += 3) v = Math.max(v, g[y * W + x]);
    m[by * bw + bx] = v;
  }
  // the brightest within r blocks, across then down
  const across = new Float32Array(bw * bh), bg = new Float32Array(bw * bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { let v = 0; for (let i = Math.max(0, x - r); i <= Math.min(bw - 1, x + r); i++) v = Math.max(v, m[y * bw + i]); across[y * bw + x] = v; }
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { let v = 0; for (let j = Math.max(0, y - r); j <= Math.min(bh - 1, y + r); j++) v = Math.max(v, across[j * bw + x]); bg[y * bw + x] = Math.max(v, 60); }
  return (k: number) => { const x = k % W, y = (k - x) / W; return bg[Math.min(bh - 1, Math.floor(y / s)) * bw + Math.min(bw - 1, Math.floor(x / s))]; };
}
/** Tries small angles and keeps the one where text lines line up best with the rows. */
export function skewAngle(g: Float32Array, W: number, H: number): number {
  const step = Math.max(1, Math.round(W / 600)), sw = Math.floor(W / step), sh = Math.floor(H / step);
  const ink: [number, number][] = [];
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) if (g[y * step * W + x * step] < 128) ink.push([x - sw / 2, y - sh / 2]);
  if (ink.length < 200) return 0;
  let best = 0, bestScore = -1;
  for (let a = -4; a <= 4.001; a += 0.2) {
    const t = Math.tan((a * Math.PI) / 180), rows = new Float32Array(sh * 2);
    for (const [x, y] of ink) { const r = Math.round(y - x * t + sh); if (r >= 0 && r < rows.length) rows[r]++; }
    let score = 0; for (const r of rows) score += r * r;
    if (score > bestScore) { bestScore = score; best = a; }
  }
  return Math.abs(best) < 0.15 ? 0 : best;
}
