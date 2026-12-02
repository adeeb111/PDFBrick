import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { parsePages } from '../../app/form';
import { collectGarbage } from '../../core/gc';

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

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
    ...(texted.size ? [{ k: 'check' as const, id: 'skipText', label: texted.size === rev.pageCount ? 'Leave pages that have text as they are (every page here has text, so it may not be a scan)' : `Leave the ${texted.size} page${texted.size === 1 ? '' : 's'} that have text as they are`, value: true }] : []),
    { k: 'check', id: 'deskew', label: 'Straighten crooked pages', value: true },
    { k: 'check', id: 'whiten', label: 'Whiten the paper and remove shadows', value: true },
    { k: 'check', id: 'gray', label: 'Make black and white (smaller, sharper text)', value: false },
    { k: 'select', id: 'dpi', label: 'Resolution', value: '200', options: [['150', '150 dpi'], ['200', '200 dpi'], ['300', '300 dpi']] },
    { k: 'pages', id: 'pages', label: 'Pages', value: '', total: rev.pageCount },
    { k: 'note', text: 'Cleaned pages become pictures: links, comments and form fields on them are removed, and their text can no longer be searched. Run Make searchable (OCR) afterwards to search it again.' },
  ], 'Clean pages');
  if (!v) return;
  const pages = parsePages(String(v.pages), rev.pageCount).filter(i => !(v.skipText && texted.has(i))), scale = Number(v.dpi) / 72;
  if (!pages.length) { ctx.toast('Every chosen page has text, so none was changed. Untick the box about pages with text to clean them anyway.'); return; }
  const out = new Map<number, Uint8Array>();
  // only the finished, compressed pages are kept; the working buffers and the two canvases are reused page to page
  let tmp: OffscreenCanvas | null = null, c: OffscreenCanvas | null = null, gray = new Float32Array(0);
  await ctx.renderer.withDoc(rev.bytes, async (e, doc) => {
    for (const i of pages) {
      ctx.toast(`Cleaning page ${i + 1}…`);
      const px = await ctx.renderer.pixels(e, doc, i, scale);
      const W = px.width, H = px.height, src = px.data;
      if (gray.length < W * H) gray = new Float32Array(W * H);
      const gr = gray.subarray(0, W * H);
      for (let k = 0; k < W * H; k++) gr[k] = 0.299 * src[k * 4] + 0.587 * src[k * 4 + 1] + 0.114 * src[k * 4 + 2];
      if (v.whiten) whiten(gr, W, H);
      const angle = v.deskew ? skewAngle(gr, W, H) : 0;
      if (!c || c.width !== W || c.height !== H) { c = new OffscreenCanvas(W, H); tmp = new OffscreenCanvas(W, H); }
      const g = c.getContext('2d')!, img = new ImageData(W, H), d = img.data, mono = v.gray || v.whiten;
      for (let k = 0, o = 0; k < W * H; k++, o += 4) {
        if (mono) { const y = v.gray ? (gr[k] < 150 ? 0 : 255) : gr[k]; d[o] = d[o + 1] = d[o + 2] = y; }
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
    kind: 'clean-scans', label: `Cleaned ${out.size} page${out.size === 1 ? '' : 's'}`,
    async run(bytes) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      for (const [i, data] of out) {
        const old = doc.getPage(i), { width, height } = old.getSize(), rot = old.getRotation().angle % 180 !== 0;
        const [W, H] = rot ? [height, width] : [width, height];
        const img = data[0] === 0x89 ? await doc.embedPng(data) : await doc.embedJpg(data);
        const page = doc.insertPage(i, [W, H]);
        page.drawImage(img, { x: 0, y: 0, width: W, height: H });
        doc.removePage(i + 1);
      }
      // the replaced pages' pictures and text must not stay in the file unseen (they doubled its size)
      collectGarbage(doc);
      return doc.save();
    },
  });
  // clean pictures at the chosen resolution can take more room than the scan did: said, with what to do about it
  const before = rev.bytes.length, after = ctx.controller.current(id).bytes.length;
  ctx.toast(`Cleaned ${out.size} page${out.size === 1 ? '' : 's'}. Undo brings the originals back.${after > before * 1.05 ? ` The file grew from ${kb(before)} to ${kb(after)}: Compress PDF, black and white or a lower resolution makes it smaller.` : ''}`);
}

/** Divides by a blurred copy of the page (the paper's own shading), then stretches the contrast. */
function whiten(g: Float32Array, W: number, H: number) {
  const s = 24, bw = Math.ceil(W / s), bh = Math.ceil(H / s), bg = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let m = 0;
    for (let y = by * s; y < Math.min(H, by * s + s); y += 3) for (let x = bx * s; x < Math.min(W, bx * s + s); x += 3) m = Math.max(m, g[y * W + x]);
    bg[by * bw + bx] = Math.max(m, 60);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = (g[y * W + x] / bg[Math.min(bh - 1, Math.floor(y / s)) * bw + Math.min(bw - 1, Math.floor(x / s))]) * 255;
    g[y * W + x] = Math.max(0, Math.min(255, (v - 70) * (255 / 175)));
  }
}

/** Tries small angles and keeps the one where text lines line up best with the rows. */
function skewAngle(g: Float32Array, W: number, H: number): number {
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
