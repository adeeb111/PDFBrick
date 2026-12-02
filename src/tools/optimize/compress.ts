import { PDFDocument, PDFName, PDFRawStream, PDFNumber, PDFArray, PDFRef, decodePDFRawStream } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { collectGarbage } from '../../core/gc';
import { stopIfAborted } from '../../core/controller';
import { t, tn, locale } from '../../i18n/i18n';

/* each label is read when shown, so it is in the chosen language */
const LEVELS: Record<string, { max: number; q: number; label: string }> = {
  low: { max: 4000, q: 0.85, get label() { return t('Light: pictures stay sharp'); } },
  medium: { max: 2200, q: 0.72, get label() { return t('Recommended: good for screen and printing'); } },
  high: { max: 1300, q: 0.55, get label() { return t('Strong: smallest file, pictures get softer'); } },
};
/** A size in the chosen language, its unit on the side that language puts it (Arabic: the number, then the unit). */
const kb = (n: number) => { const mb = n > 1048576; return new Intl.NumberFormat(locale(), { style: 'unit', unit: mb ? 'megabyte' : 'kilobyte', unitDisplay: 'short', maximumFractionDigits: mb ? 1 : 0 }).format(mb ? n / 1048576 : n / 1024); };

/** Re-encodes large pictures as JPEG at a sensible size, removes unused objects, and packs the rest. */
export async function compress(bytes: Uint8Array, level: string, onImage?: (n: number) => void, signal?: AbortSignal): Promise<{ out: Uint8Array; images: number }> {
  const L = LEVELS[level] ?? LEVELS.medium;
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const ctx = doc.context;
  let images = 0;
  stopIfAborted(signal);
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    /* each picture is awaited, so a change past its time limit stops here, between pictures */
    stopIfAborted(signal);
    if (!(obj instanceof PDFRawStream)) continue;
    const d = obj.dict;
    if (d.get(PDFName.of('Subtype'))?.toString() !== '/Image') continue;
    const W = (d.get(PDFName.of('Width')) as PDFNumber)?.asNumber(), H = (d.get(PDFName.of('Height')) as PDFNumber)?.asNumber();
    const bpc = (d.get(PDFName.of('BitsPerComponent')) as PDFNumber | undefined)?.asNumber();
    // a size beyond any real picture (100 megapixels) is a damaged or hostile file: that picture is left as it is
    if (!W || !H || W * H < 40000 || W * H > 100_000_000 || d.get(PDFName.of('ImageMask')) || d.get(PDFName.of('Decode')) || d.get(PDFName.of('Mask'))) continue;
    const filter = d.get(PDFName.of('Filter'));
    const f = filter instanceof PDFArray ? (filter.size() === 1 ? filter.get(0).toString() : 'multi') : filter?.toString();
    const cs = colorComponents(d, ctx);
    let bitmap: ImageBitmap | null = null;
    // pictures are decoded straight to their new, smaller size, so a big photo is never held at full size twice
    const k = Math.min(1, L.max / Math.max(W, H)), w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));
    const size: ImageBitmapOptions = k < 1 ? { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' } : {};
    try {
      if (f === '/DCTDecode') {
        if (cs !== 3 && cs !== 1) continue; /* CMYK JPEGs are left alone (colours would shift) */
        bitmap = await createImageBitmap(new Blob([obj.contents as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }), size);
      } else if ((f === '/FlateDecode' || f === undefined) && bpc === 8 && (cs === 3 || cs === 1)) {
        const raw = decodePDFRawStream(obj).decode();
        if (raw.length < W * H * cs) continue;
        const rgba = new Uint8ClampedArray(W * H * 4);
        for (let i = 0; i < W * H; i++) { const s = i * cs; rgba[i * 4] = raw[s]; rgba[i * 4 + 1] = raw[cs === 3 ? s + 1 : s]; rgba[i * 4 + 2] = raw[cs === 3 ? s + 2 : s]; rgba[i * 4 + 3] = 255; }
        bitmap = await createImageBitmap(new ImageData(rgba, W, H), size);
      } else continue;
    } catch { continue; }
    const c = new OffscreenCanvas(w, h), g = c.getContext('2d')!;
    g.drawImage(bitmap, 0, 0, w, h); bitmap.close();
    const jpg = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: L.q })).arrayBuffer());
    if (jpg.length > obj.contents.length * 0.9) continue; /* not worth it */
    const nd = ctx.obj({ Type: 'XObject', Subtype: 'Image', Width: w, Height: h, BitsPerComponent: 8, ColorSpace: 'DeviceRGB', Filter: 'DCTDecode', Length: jpg.length });
    const smask = d.get(PDFName.of('SMask'));
    if (smask) nd.set(PDFName.of('SMask'), smask);
    ctx.assign(ref as PDFRef, PDFRawStream.of(nd, jpg));
    images++; onImage?.(images);
  }
  stopIfAborted(signal);
  collectGarbage(doc);
  return { out: await doc.save({ useObjectStreams: true }), images };
}

function colorComponents(d: import('pdf-lib').PDFDict, ctx: import('pdf-lib').PDFContext): number {
  let cs = d.get(PDFName.of('ColorSpace'));
  if (cs instanceof PDFRef) cs = ctx.lookup(cs);
  const n = cs?.toString();
  if (n === '/DeviceRGB' || n === '/CalRGB') return 3;
  if (n === '/DeviceGray' || n === '/CalGray') return 1;
  if (cs instanceof PDFArray && cs.get(0)?.toString() === '/ICCBased') {
    const prof = ctx.lookup(cs.get(1)) as PDFRawStream | undefined;
    return (prof?.dict.get(PDFName.of('N')) as PDFNumber | undefined)?.asNumber() ?? 0;
  }
  return 0;
}

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), before = ctx.controller.current(id).bytes.length;
  const v = await ctx.form('Compress PDF', [{ k: 'select', id: 'level', label: 'How much', value: 'medium', options: Object.entries(LEVELS).map(([k, l]) => [k, l.label]) }], 'Compress');
  if (!v) return;
  let images = 0;
  await ctx.controller.apply(id, { kind: 'compress', label: t('Compressed'), async run(bytes, signal) { const r = await compress(bytes, String(v.level), undefined, signal); images = r.images; return r.out.length < bytes.length ? r.out : bytes; } });
  const after = ctx.controller.current(id).bytes.length;
  if (after >= before) { ctx.toast(t('This file is already compact; nothing more could be saved.')); return; }
  const { showResult } = await import('../../ui/result');
  showResult(t('{pct}% smaller', { pct: Math.round((1 - after / before) * 100) }), [{ label: t('Before'), value: before, text: kb(before), tone: 'ghost' }, { label: t('After'), value: after, text: kb(after) }],
    images ? tn(images, '{n} picture re-encoded. Save to keep it.', '{n} pictures re-encoded. Save to keep it.') : t('Save to keep it.'));
}
