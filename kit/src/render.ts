// A page as a picture: a PDF's drawn by PDFium as the app shows it, with its notes and the answers in its forms; a
// photo's through the photo reader. Written as a PNG by the app's own writer (formats/png.ts).
import { fitScale } from '../../src/engine/fit-scale';
import { pngOf } from '../../src/formats/png';
import { photoKind } from '../../src/formats/photo-kind';
import { withPdf } from './pdfium';
import { Refused, type Ops } from './types';

/** The longest side a picture may have: past it few programs open it. */
const MAX_SIDE = 30_000;
/** The most pixels a caller may ask for. */
const MOST_PIXELS = 268_000_000;
/* (as identify and PDF readers look for it: a few of them write something before it) */
const pdf = (b: Uint8Array) => new TextDecoder('latin1').decode(b.subarray(0, 1029)).includes('%PDF-');

/** The widest a picture of this shape may be with no more pixels than that. */
const widest = (w: number, h: number, most: number) => { let x = Math.floor(Math.sqrt(most * w / h)); while (x > 1 && x * Math.max(1, Math.round(h * x / w)) > most) x--; return x; };

export async function renderPage({ bytes, page, width, maxPixels }: Ops['renderPage']['in']): Promise<Ops['renderPage']['out']> {
  if (!(width >= 1 && width <= MAX_SIDE)) throw new Refused('bad-input', `The width must be from 1 to ${MAX_SIDE} pixels.`);
  if (!Number.isInteger(page) || page < 1) throw new Refused('bad-input', 'Pages are counted from 1.');
  if (maxPixels !== undefined && maxPixels !== null && !(typeof maxPixels === 'number' && maxPixels >= 1)) throw new Refused('bad-input', 'maxPixels must be a number, 1 or more.');
  const asked = width = Math.round(width), narrow = (w: number) => (w < asked ? [`It is ${w} pixels wide, not ${asked}: ${kind ? w === own ? 'the photo has no more' : 'more would be over the pixels allowed' : 'more would be too large a picture'}.`] : []);
  const kind = photoKind(bytes); let own = 0;
  if (kind || !pdf(bytes)) {
    if (page !== 1 && kind) throw new Refused('bad-input', `There is no page ${page}: it is one picture.`);
    /* (the width at which it is under the most pixels; its size as shown) */
    if (kind) try { const i = await (await import('./photo')).sizeOf(bytes); own = i.w; if (maxPixels && i.w && i.h) width = Math.max(1, Math.min(width, i.w * i.h <= maxPixels ? width : Math.floor(widest(i.w, i.h, maxPixels)))); } catch { /* told below */ }
    const p = await (await import('./photo')).openPhoto({ bytes, maxWidth: width, as: 'png' }).catch(async e => {
      if (!(e instanceof Refused) || e.code !== 'unsupported' || photoKind(bytes)) throw e;
      /* (a document is told by its name, not called a bad photo) */
      const is = await (await import('./identify')).identify({ name: '', bytes, quick: true }).catch(() => null);
      throw new Refused('unsupported', is && is.kind !== 'unknown' ? `${is.label}: only a PDF or a picture can be drawn here. readText gives the words of a document.` : 'It is neither a PDF nor a picture that can be read here.');
    });
    return { png: p.png!, width: p.width, height: p.height, pages: 1, notes: [...p.notes, ...narrow(p.width)] };
  }
  return withPdf(bytes, async ({ M, doc, pages, more }) => {
    if (page > pages) throw new Refused('bad-input', pages ? `There is no page ${page}: it has ${pages}.` : 'No pages were found in it.');
    const P = M.pdfium, malloc = (n: number) => { const p = P.wasmExports.malloc(n) as number; if (!p) throw new Refused('failed', 'It needs more memory than there is.'); return p; }, free = (p: number) => P.wasmExports.free(p);
    const at = M.FPDF_LoadPage(doc, page - 1); if (!at) throw new Refused('damaged', `Page ${page} is damaged.`);
    let form = 0, info = 0, bitmap = 0, px = 0, m = 0;
    try {
      const pw = M.FPDF_GetPageWidthF(at), ph = M.FPDF_GetPageHeightF(at); if (!(pw > 0 && ph > 0)) throw new Refused('damaged', `Page ${page} has no size.`);
      /* (a page may claim any size, or be a mile long and a point wide: drawn smaller until it fits) */
      const want = width / pw, cap = maxPixels ? Math.min(maxPixels, MOST_PIXELS) : 0, most = cap ? Math.min(want, Math.sqrt(cap / pw / ph)) : fitScale(pw, ph, want), k = Math.min(most, MAX_SIDE / Math.max(pw, ph));
      let w = Math.max(1, Math.round(pw * k)), h = Math.max(1, Math.round(ph * k));
      /* (rounded up, it could be a few pixels over) */
      if (cap && w * h > cap) { w = Math.max(1, Math.floor(pw * k)); h = Math.max(1, Math.min(Math.floor(ph * k) || 1, Math.floor(cap / w))); }
      more(w * h * 4); px = malloc(w * h * 4); m = malloc(40); bitmap = M.FPDFBitmap_CreateEx(w, h, 4, px, w * 4); if (!bitmap) throw new Refused('failed', 'It needs more memory than there is.');
      M.FPDFBitmap_FillRect(bitmap, 0, 0, w, h, 0xFFFFFFFF);
      [w / pw, 0, 0, h / ph, 0, 0, 0, 0, w, h].forEach((v, i) => P.setValue(m + i * 4, v, 'float'));
      /* (1: with notes; 16: red first) */
      M.FPDF_RenderPageBitmapWithMatrix(bitmap, at, m, m + 24, 17);
      /* (form fields are left out of the page's own drawing: their boxes and answers are drawn over it) */
      info = M.PDFiumExt_OpenFormFillInfo(); form = M.PDFiumExt_InitFormFillEnvironment(doc, info);
      if (form) { M.FORM_OnAfterLoadPage(at, form); M.FPDF_FFLDraw(form, bitmap, at, 0, 0, w, h, 0, 17); }
      return { png: await pngOf((P as unknown as { HEAPU8: Uint8Array }).HEAPU8.subarray(px, px + w * h * 4), w, h), width: w, height: h, pages, notes: narrow(w) };
    } finally {
      if (form) { M.FORM_OnBeforeClosePage(at, form); M.PDFiumExt_ExitFormFillEnvironment(form); } if (info) M.PDFiumExt_CloseFormFillInfo(info);
      if (bitmap) M.FPDFBitmap_Destroy(bitmap); if (px) free(px); if (m) free(m); M.FPDF_ClosePage(at);
    }
  });
}
