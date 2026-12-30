import { collectGarbage } from '../../core/gc';
import { stripJpegMeta, stripJp2Meta } from '../../formats/photo-meta';
import { PDFDocument, PDFName, PDFRawStream, PDFNumber, PDFRef, PDFArray, PDFString, PDFHexString, decodePDFRawStream, type PDFContext, type PDFObject, type PDFDict } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { t, tn } from '../../i18n/i18n';
import { filtersOf, pictureSamples } from '../../inspect/stream';
import { streamText, tokens } from '../../core/content';

/** 100 megapixels: far beyond any real picture in a PDF. */
const MAX_PIXELS = 100_000_000;

/** How a picture's samples become colours: components per colour (1 gray, 3 RGB, 4 CMYK) and, for a palette picture,
 *  the colour of each index. null for a colour space not read here (Lab, Separation, DeviceN). */
export interface Model { comps: 1 | 3 | 4; palette?: Uint8Array }
function modelOf(cs: PDFObject | undefined, ctx: PDFContext, inner = false): Model | null {
  if (cs instanceof PDFRef) cs = ctx.lookup(cs);
  const n = cs?.toString();
  if (n === '/DeviceGray' || n === '/CalGray') return { comps: 1 };
  if (n === '/DeviceRGB' || n === '/CalRGB') return { comps: 3 };
  if (n === '/DeviceCMYK') return { comps: 4 };
  if (!(cs instanceof PDFArray)) return null;
  const kind = cs.get(0)?.toString();
  if (kind === '/CalGray') return { comps: 1 };
  if (kind === '/CalRGB') return { comps: 3 };
  // ICCBased with one, three or four components (what cameras, scanners and print files write) holds those values too
  if (kind === '/ICCBased') {
    const prof = ctx.lookup(cs.get(1)), k = prof instanceof PDFRawStream ? prof.dict.lookup(PDFName.of('N')) : undefined, v = k instanceof PDFNumber ? k.asNumber() : 0;
    return v === 1 || v === 3 || v === 4 ? { comps: v } : null;
  }
  if (kind === '/Indexed' && !inner) {
    const base = modelOf(cs.get(1), ctx, true), hi = cs.lookup(2), look = cs.lookup(3);
    if (!base || !(hi instanceof PDFNumber)) return null;
    const bytes = look instanceof PDFString || look instanceof PDFHexString ? look.asBytes() : look instanceof PDFRawStream ? decodePDFRawStream(look).decode() : null, entries = Math.min(256, Math.floor(hi.asNumber()) + 1);
    return bytes && entries > 0 && bytes.length >= entries * base.comps ? { comps: base.comps, palette: bytes.subarray(0, entries * base.comps) } : null;
  }
  return null;
}

/** A picture's samples as RGBA: a palette looked up, CMYK turned into RGB, /Decode applied (an inverted picture comes
 *  out the right way round), a colour-key /Mask and a soft mask (alpha) made transparent. null when the samples are
 *  too few or packed in a way not read here (a palette takes 1, 2, 4 or 8 bits a sample, other pictures 8). */
function toRgba(raw: Uint8Array, W: number, H: number, bpc: number, m: Model, decode?: number[], key?: number[], alpha?: Uint8Array | null): Uint8ClampedArray | null {
  const per = m.palette ? 1 : m.comps, max = (1 << bpc) - 1;
  if (m.palette ? ![1, 2, 4, 8].includes(bpc) : bpc !== 8) return null;
  const rowBytes = Math.ceil((W * per * bpc) / 8);
  if (raw.length < rowBytes * H) return null;
  const dec = decode && decode.length >= per * 2 ? decode : null, keyed = key && key.length >= per * 2 ? key : null;
  const rgba = new Uint8ClampedArray(W * H * 4), s = new Array<number>(per), v = new Array<number>(4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    for (let c = 0; c < per; c++) { const bit = (x * per + c) * bpc, b = raw[y * rowBytes + (bit >> 3)]; s[c] = bpc === 8 ? b : (b >> (8 - bpc - (bit & 7))) & max; }
    let hidden = !!keyed;
    for (let c = 0; c < per && hidden; c++) if (s[c] < keyed![c * 2] || s[c] > keyed![c * 2 + 1]) hidden = false;
    if (m.palette) {
      const at = Math.max(0, Math.min(Math.round(dec ? dec[0] + (s[0] * (dec[1] - dec[0])) / max : s[0]), m.palette.length / m.comps - 1)) * m.comps;
      for (let c = 0; c < m.comps; c++) v[c] = m.palette[at + c] / 255;
    } else for (let c = 0; c < per; c++) v[c] = dec ? dec[c * 2] + (s[c] * (dec[c * 2 + 1] - dec[c * 2])) / max : s[c] / max;
    const o = (y * W + x) * 4;
    if (m.comps === 1) rgba[o] = rgba[o + 1] = rgba[o + 2] = v[0] * 255;
    else if (m.comps === 3) { rgba[o] = v[0] * 255; rgba[o + 1] = v[1] * 255; rgba[o + 2] = v[2] * 255; }
    else { const k = 1 - v[3]; rgba[o] = (1 - v[0]) * k * 255; rgba[o + 1] = (1 - v[1]) * k * 255; rgba[o + 2] = (1 - v[2]) * k * 255; }
    rgba[o + 3] = hidden ? 0 : alpha ? alpha[y * W + x] : 255;
  }
  return rgba;
}

const nums = (d: PDFDict, k: string, ctx: PDFContext) => { let a = d.get(PDFName.of(k)); if (a instanceof PDFRef) a = ctx.lookup(a); return a instanceof PDFArray ? a.asArray().map(x => (x instanceof PDFRef ? ctx.lookup(x) : x)).map(x => (x instanceof PDFNumber ? x.asNumber() : NaN)) : undefined; };
const png = async (rgba: Uint8ClampedArray, W: number, H: number) => { const c = new OffscreenCanvas(W, H); c.getContext('2d')!.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, W, H), 0, 0); return new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); };

/** One picture as a file to save: a JPEG or JPEG 2000 as it is, anything else (or a JPEG with a mask or an inverted
 *  one) as a PNG; null when it cannot be exported. */
export async function exportPicture(obj: PDFRawStream, ctx: PDFContext, name: string): Promise<{ name: string; bytes: Uint8Array } | null> {
  const d = obj.dict, W = (d.lookup(PDFName.of('Width')) as PDFNumber | undefined)?.asNumber?.() ?? 0, H = (d.lookup(PDFName.of('Height')) as PDFNumber | undefined)?.asNumber?.() ?? 0;
  const filters = filtersOf(obj), last = filters[filters.length - 1];
  const decode = nums(d, 'Decode', ctx), key = nums(d, 'Mask', ctx), model = modelOf(d.get(PDFName.of('ColorSpace')), ctx);
  // a soft mask (transparency) of the same size becomes the alpha, so cut-out logos stay cut out
  const alphaOf = () => {
    const sm = d.get(PDFName.of('SMask')), smo = sm instanceof PDFRef ? ctx.lookup(sm) : null;
    if (!(smo instanceof PDFRawStream) || (smo.dict.lookup(PDFName.of('Width')) as PDFNumber | undefined)?.asNumber?.() !== W || (smo.dict.lookup(PDFName.of('Height')) as PDFNumber | undefined)?.asNumber?.() !== H) return null;
    try { const a = pictureSamples(smo); return a && a.length >= W * H ? a : null; } catch { return null; /* drawn opaque */ }
  };
  if (last === '/DCTDecode' || last === '/JPXDecode') {
    /* (a JPEG can sit behind other filters too, such as ASCII85: those are undone first) */
    let bytes = obj.contents;
    if (filters.length > 1) {
      const pre = PDFRawStream.of(d.clone(ctx), obj.contents);
      pre.dict.set(PDFName.of('Filter'), ctx.obj(filters.slice(0, -1).map(f => PDFName.of(f.slice(1)))));
      pre.dict.delete(PDFName.of('DecodeParms'));
      bytes = decodePDFRawStream(pre).decode();
    }
    /* (saved without what a camera writes in a photo: where, when and with what it was taken) */
    bytes = last === '/DCTDecode' ? stripJpegMeta(bytes) : stripJp2Meta(bytes).out;
    const ext = last === '/DCTDecode' ? 'jpg' : 'jp2';
    /* a JPEG with a soft or colour-key mask, or one stored inverted, is drawn and saved as a PNG with it applied (as it
       shows in the PDF); where it cannot be drawn here, or is CMYK, it is saved as it is */
    if (last === '/DCTDecode' && (d.get(PDFName.of('SMask')) || key || decode) && model && !model.palette && model.comps !== 4 && typeof createImageBitmap === 'function') {
      try {
        const bmp = await createImageBitmap(new Blob([stripJpegMeta(bytes) as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' })), c = new OffscreenCanvas(W, H), g = c.getContext('2d')!;
        g.drawImage(bmp, 0, 0, W, H); bmp.close?.();
        const px = g.getImageData(0, 0, W, H).data, raw = new Uint8Array(W * H * model.comps);
        for (let i = 0; i < W * H; i++) for (let k = 0; k < model.comps; k++) raw[i * model.comps + k] = px[i * 4 + k];
        const rgba = toRgba(raw, W, H, 8, model, decode, key, alphaOf());
        if (rgba) return { name: `${name}.png`, bytes: await png(rgba, W, H) };
      } catch { /* saved as it is */ }
    }
    return { name: `${name}.${ext}`, bytes };
  }
  const bpc = (d.lookup(PDFName.of('BitsPerComponent')) as PDFNumber | undefined)?.asNumber();
  if (!model || !bpc) return null;
  // a size the file claims is only believed when the picture data really holds that many pixels (and is not absurd),
  // so a crafted file cannot make the app try to allocate gigabytes
  if (W * H > MAX_PIXELS) return null;
  /* (a predictor, which pdf-lib leaves in, is undone first: else every pixel is shifted) */
  const raw = pictureSamples(obj), rgba = raw && toRgba(raw, W, H, bpc, model, decode, key, alphaOf());
  return rgba ? { name: `${name}.png`, bytes: await png(rgba, W, H) } : null;
}

/** The sizes of the pictures written straight into the drawing (BI … EI) of pages, reused drawings and patterns. */
export function inlinePictures(doc: PDFDocument): { w: number; h: number }[] {
  const out: { w: number; h: number }[] = [];
  const read = (src: string) => {
    if (!/\bBI\b/.test(src)) return;
    for (const tk of tokens(src)) {
      if (tk.t !== 'op' || tk.v !== 'BI' || tk.at === undefined || tk.end === undefined) continue;
      const head = src.slice(tk.at + 2, tk.end).split(/\sID\s/)[0], num = (re: RegExp) => Number(re.exec(head)?.[1] ?? 0);
      out.push({ w: num(/\/(?:W|Width)\s+(\d+)/), h: num(/\/(?:H|Height)\s+(\d+)/) });
    }
  };
  for (const p of doc.getPages()) read(streamText(doc, p.node.get(PDFName.of('Contents'))));
  for (const [, o] of doc.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream && (o.dict.get(PDFName.of('Subtype'))?.toString() === '/Form' || o.dict.has(PDFName.of('PatternType')))) read(streamText(doc, o));
  return out;
}

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const doc = await PDFDocument.load(ctx.controller.current(id).bytes, { updateMetadata: false });
  /* (a picture taken out of its page earlier may still be in the file: it is not one of the document's) */
  collectGarbage(doc);
  const files: { name: string; bytes: Uint8Array }[] = [];
  let skipped = 0, n = 0, tiny = 0;
  /* a picture's transparency (its soft mask or stencil mask) is part of that picture, saved in it, and a page's
     thumbnail is no picture of the document: neither is saved on its own (nor counted as one that could not be) */
  const parts = new Set<string>();
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream) || obj.dict.get(PDFName.of('Subtype'))?.toString() !== '/Image') continue;
    for (const k of ['SMask', 'Mask']) { const m = obj.dict.get(PDFName.of(k)); if (m instanceof PDFRef) parts.add(m.toString()); }
  }
  for (const p of doc.getPages()) { const th = p.node.get(PDFName.of('Thumb')); if (th instanceof PDFRef) parts.add(th.toString()); }
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream) || obj.dict.get(PDFName.of('Subtype'))?.toString() !== '/Image' || parts.has(ref.toString())) continue;
    const d = obj.dict, W = (d.get(PDFName.of('Width')) as PDFNumber | undefined)?.asNumber?.() ?? 0, H = (d.get(PDFName.of('Height')) as PDFNumber | undefined)?.asNumber?.() ?? 0;
    // a picture without a size is damaged: skipped and counted, never the end of the whole export
    if (!(W > 0 && H > 0 && Number.isInteger(W) && Number.isInteger(H))) { skipped++; continue; }
    if (W * H < 64 * 64) { tiny++; continue; } /* tiny bits of decoration: counted and said */
    try {
      const f = await exportPicture(obj, doc.context, `${baseName(ctx.docName())}-image${String(n + 1).padStart(3, '0')}`);
      if (f) { files.push(f); n++; } else skipped++;
    } catch { skipped++; }
  }
  /* (not saved, so they are said) */
  for (const { w, h } of inlinePictures(doc)) if (w * h < 64 * 64) tiny++; else skipped++;
  const small = tiny ? ` ${tn(tiny, '{n} very small picture (under 64 × 64 pixels, such as icons) was left out.', '{n} very small pictures (under 64 × 64 pixels, such as icons) were left out.')}` : '';
  if (!files.length) { ctx.toast(skipped ? `${tn(skipped, "Found {n} picture in formats PDFBrick can't export yet. PDF to images saves whole pages instead.", "Found {n} pictures in formats PDFBrick can't export yet. PDF to images saves whole pages instead.")}${small}` : tiny ? t('Only very small pictures here: {n} under 64 × 64 pixels (such as icons), which are not saved.', { n: tiny }) : t('No pictures in this file.')); return; }
  await ctx.saveFiles(files, `${baseName(ctx.docName())}-images.zip`);
  ctx.toast(`${skipped ? tn(files.length, 'Saved {n} picture; {skipped} in unusual formats were skipped.', 'Saved {n} pictures; {skipped} in unusual formats were skipped.', { skipped }) : tn(files.length, 'Saved {n} picture.', 'Saved {n} pictures.')}${small}`);
}
