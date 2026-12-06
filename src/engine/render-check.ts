// Pages drawn small and grey, to tell whether a file still looks the same after a change that should not touch its
// look (a save, a clean-up, a text edit on other pages). Drawn with PDFium directly: the tests' corpus uses this, and
// checked saving compares pages the same way with the app's own drawing (looksDiffer).
import { pdfium } from './text-read';

/** A page drawn in grey, a byte a pixel. */
export interface Gray { w: number; h: number; px: Uint8Array }

/** Every page of a file drawn at a scale (points to pixels), or null when PDFium cannot open it. */
export async function drawPages(bytes: Uint8Array, scale = 0.5, only?: number[]): Promise<Gray[] | null> {
  const M = await pdfium(), P = M.pdfium, ptr = P.wasmExports.malloc(bytes.length) as number;
  (P as unknown as { HEAPU8: Uint8Array }).HEAPU8.set(bytes, ptr);
  const doc = M.FPDF_LoadMemDocument(ptr, bytes.length, '');
  try {
    if (!doc) return null;
    const out: Gray[] = [], n = M.FPDF_GetPageCount(doc);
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
          const px = new Uint8Array(w * h);
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = buf + y * stride + x * 4; px[y * w + x] = (heap[o] * 29 + heap[o + 1] * 150 + heap[o + 2] * 77) >> 8; }
          out.push({ w, h, px });
        } finally { M.FPDFBitmap_Destroy(bmp); }
      } finally { M.FPDF_ClosePage(page); }
    }
    return out;
  } finally { if (doc) M.FPDF_CloseDocument(doc); P.wasmExports.free(ptr); }
}

/** How much two drawings of a page differ: the share of pixels more than a little apart (0 the same, 1 all), or 1
 *  when their sizes differ. A little: anti-aliasing and font hinting move edges by a few levels. */
export function difference(a: Gray, b: Gray): number {
  if (a.w !== b.w || a.h !== b.h) return 1;
  let n = 0;
  for (let i = 0; i < a.px.length; i++) if (Math.abs(a.px[i] - b.px[i]) > 40) n++;
  return n / a.px.length;
}
