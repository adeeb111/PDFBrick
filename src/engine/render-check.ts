// Pages drawn small, to tell whether a file still looks the same after a change that should not touch its
// look (a save, a clean-up, a text edit on other pages). Drawn with PDFium directly: the tests' corpus uses this, and
// checked saving compares pages the same way with the app's own drawing (looksDiffer).
import { pdfium } from './text-read';

/** A page drawn, three bytes a pixel (blue, green, red). */
export interface Drawn { w: number; h: number; px: Uint8Array }

/** Every page of a file drawn at a scale (points to pixels), or null when PDFium cannot open it. */
export async function drawPages(bytes: Uint8Array, scale = 0.5, only?: number[]): Promise<Drawn[] | null> {
  const M = await pdfium(), P = M.pdfium, ptr = P.wasmExports.malloc(bytes.length) as number;
  (P as unknown as { HEAPU8: Uint8Array }).HEAPU8.set(bytes, ptr);
  const doc = M.FPDF_LoadMemDocument(ptr, bytes.length, '');
  try {
    if (!doc) return null;
    const out: Drawn[] = [], n = M.FPDF_GetPageCount(doc);
    for (let i = 0; i < n; i++) {
      if (only && !only.includes(i)) continue;
      const page = M.FPDF_LoadPage(doc, i);
      if (!page) return null;
      try {
        const w = Math.max(1, Math.round(M.FPDF_GetPageWidthF(page) * scale)), h = Math.max(1, Math.round(M.FPDF_GetPageHeightF(page) * scale));
        const bmp = M.FPDFBitmap_Create(w, h, 0);
        try {
          M.FPDFBitmap_FillRect(bmp, 0, 0, w, h, 0xFFFFFFFF);
          /* (with annotations, as shown) */
          M.FPDF_RenderPageBitmap(bmp, page, 0, 0, w, h, 0, 0x01);
          const buf = M.FPDFBitmap_GetBuffer(bmp), stride = M.FPDFBitmap_GetStride(bmp), heap = (P as unknown as { HEAPU8: Uint8Array }).HEAPU8;
          const px = new Uint8Array(w * h * 3);
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = buf + y * stride + x * 4; px.set(heap.subarray(o, o + 3), (y * w + x) * 3); }
          out.push({ w, h, px });
        } finally { M.FPDFBitmap_Destroy(bmp); }
      } finally { M.FPDF_ClosePage(page); }
    }
    return out;
  } finally { if (doc) M.FPDF_CloseDocument(doc); P.wasmExports.free(ptr); }
}

const sized = (a: Drawn, b: Drawn) => a.w === b.w && a.h === b.h;
/** How much two drawings of a page differ: the share of pixels whose grey is more than a little apart (0 the same, 1
 *  all), or 1 when their sizes differ. A little: pictures packed again as JPEG move by a few levels. */
export function difference(a: Drawn, b: Drawn): number {
  if (!sized(a, b)) return 1;
  const grey = (p: Uint8Array, i: number) => (p[i] * 29 + p[i + 1] * 150 + p[i + 2] * 77) >> 8;
  let n = 0;
  for (let i = 0; i < a.px.length; i += 3) if (Math.abs(grey(a.px, i) - grey(b.px, i)) > 40) n++;
  return n / (a.px.length / 3);
}

/** The share of pixels that changed in any of their colours, for a change that must not touch the look at all: a pale line
 *  or a colour of the same grey counts too. */
export function changed(a: Drawn, b: Drawn): number {
  if (!sized(a, b)) return 1;
  let n = 0;
  for (let i = 0; i < a.px.length; i += 3) if ([0, 1, 2].some(c => Math.abs(a.px[i + c] - b.px[i + c]) > 8)) n++;
  return n / (a.px.length / 3);
}
