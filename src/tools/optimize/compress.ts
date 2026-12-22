import { stripJpegMeta } from '../../formats/photo-meta';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, PDFArray } from 'pdf-lib';
import { pictureSamples } from '../../inspect/stream';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { collectGarbage } from '../../core/gc';
import { shrinkable, MEDIUM_MAX } from '../../core/shrinkable';
import { stopIfAborted } from '../../core/controller';
import { t, tn, locale } from '../../i18n/i18n';

/* each label is read when shown, so it is in the chosen language */
const LEVELS: Record<string, { max: number; q: number; label: string }> = {
  low: { max: 4000, q: 0.85, get label() { return t('Light: pictures stay sharp'); } },
  medium: { max: MEDIUM_MAX, q: 0.72, get label() { return t('Recommended: good for screen and printing'); } },
  high: { max: 1300, q: 0.55, get label() { return t('Strong: smallest file, pictures get softer'); } },
};
export const levels = (): [string, string][] => Object.entries(LEVELS).map(([k, l]) => [k, l.label]);
/** A size in the chosen language, its unit on the side that language puts it (Arabic: the number, then the unit). */
const kb = (n: number) => { const mb = n > 1048576; return new Intl.NumberFormat(locale(), { style: 'unit', unit: mb ? 'megabyte' : 'kilobyte', unitDisplay: 'short', maximumFractionDigits: mb ? 1 : 0 }).format(mb ? n / 1048576 : n / 1024); };

/** Re-encodes large pictures as JPEG at a sensible size, removes unused objects, and packs the rest. */
export async function compress(bytes: Uint8Array, level: string, onImage?: (n: number) => void, signal?: AbortSignal): Promise<{ out: Uint8Array; images: number }> {
  const L = LEVELS[level] ?? LEVELS.medium;
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const ctx = doc.context;
  let images = 0;
  stopIfAborted(signal);
  /* a picture's soft mask is left as it is: it must stay a grey picture (a JPEG made here is RGB), and it is no
     picture of its own */
  const masks = new Set<string>();
  for (const [, obj] of ctx.enumerateIndirectObjects()) { const m = obj instanceof PDFRawStream ? obj.dict.get(PDFName.of('SMask')) : undefined; if (m instanceof PDFRef) masks.add(m.toString()); }
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (masks.has(ref.toString())) continue;
    /* each picture is awaited, so a change past its time limit stops here, between pictures */
    stopIfAborted(signal);
    if (!(obj instanceof PDFRawStream)) continue;
    const d = obj.dict;
    if (d.get(PDFName.of('Subtype'))?.toString() !== '/Image') continue;
    const pic = shrinkable(d, ctx);
    if (!pic) continue;
    const { w: W, h: H, cs, jpeg } = pic;
    let bitmap: ImageBitmap | null = null;
    // pictures are decoded straight to their new, smaller size, so a big photo is never held at full size twice
    const k = Math.min(1, L.max / Math.max(W, H)), w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));
    const size: ImageBitmapOptions = k < 1 ? { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' } : {};
    try {
      /* (without its EXIF: a PDF shows a photo as stored, and the browser would turn it by its orientation) */
      if (jpeg) bitmap = await createImageBitmap(new Blob([stripJpegMeta(obj.contents) as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }), size);
      else {
        /* (a predictor, which pdf-lib leaves in, is undone first: else every pixel is shifted and the colours garbled) */
        const raw = pictureSamples(obj);
        if (!raw || raw.length < W * H * cs) continue;
        const rgba = new Uint8ClampedArray(W * H * 4);
        for (let i = 0; i < W * H; i++) { const s = i * cs; rgba[i * 4] = raw[s]; rgba[i * 4 + 1] = raw[cs === 3 ? s + 1 : s]; rgba[i * 4 + 2] = raw[cs === 3 ? s + 2 : s]; rgba[i * 4 + 3] = 255; }
        bitmap = await createImageBitmap(new ImageData(rgba, W, H), size);
      }
    } catch { continue; }
    const c = new OffscreenCanvas(w, h), g = c.getContext('2d')!;
    g.drawImage(bitmap, 0, 0, w, h); bitmap.close();
    const jpg = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: L.q })).arrayBuffer());
    if (jpg.length > obj.contents.length * 0.9) continue; /* not worth it */
    const nd = ctx.obj({ Type: 'XObject', Subtype: 'Image', Width: w, Height: h, BitsPerComponent: 8, ColorSpace: 'DeviceRGB', Filter: 'DCTDecode', Length: jpg.length });
    /* a colour picture keeps its own colour profile (Adobe RGB and the like): its samples are not converted, so read as
       plain RGB they would shift */
    const own = ctx.lookup(d.get(PDFName.of('ColorSpace')));
    if (cs === 3 && own instanceof PDFArray && ['/ICCBased', '/CalRGB'].includes(own.get(0)?.toString() ?? '')) nd.set(PDFName.of('ColorSpace'), d.get(PDFName.of('ColorSpace'))!);
    const smask = d.get(PDFName.of('SMask'));
    if (smask) nd.set(PDFName.of('SMask'), smask);
    /* (the layer it is on, its place among the tags and how it is drawn stay) */
    /* (and its alternate text, which reads it out to someone who cannot see it) */
    for (const k of ['OC', 'StructParent', 'Intent', 'Interpolate', 'Metadata', 'Alt']) { const v = d.get(PDFName.of(k)); if (v) nd.set(PDFName.of(k), v); }
    ctx.assign(ref as PDFRef, PDFRawStream.of(nd, jpg));
    images++; onImage?.(images);
  }
  stopIfAborted(signal);
  collectGarbage(doc);
  return { out: await doc.save({ useObjectStreams: true }), images };
}

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), before = ctx.controller.current(id).bytes.length;
  const v = await ctx.form('Compress PDF', [{ k: 'select', id: 'level', label: 'How much', value: 'medium', options: levels() }], 'Compress');
  if (!v) return;
  let images = 0;
  await ctx.controller.apply(id, { kind: 'compress', label: t('Compressed'), async run(bytes, signal) { const r = await compress(bytes, String(v.level), undefined, signal); images = r.images; return r.out.length < bytes.length ? r.out : bytes; } });
  const after = ctx.controller.current(id).bytes.length;
  if (after >= before) { ctx.toast(t('This file is already compact; nothing more could be saved.')); return; }
  const { showResult } = await import('../../ui/result');
  showResult(t('{pct}% smaller', { pct: Math.round((1 - after / before) * 100) }), [{ label: t('Before'), value: before, text: kb(before), tone: 'ghost' }, { label: t('After'), value: after, text: kb(after) }],
    images ? tn(images, '{n} picture re-encoded. Save to keep it.', '{n} pictures re-encoded. Save to keep it.') : t('Save to keep it.'));
}
