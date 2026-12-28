// JPEG, by PDFium's decoder: the photo is put, as it is, on a page of a small PDF, and its pixels are taken from
// there. Printers' JPEGs (CMYK) come out in screen colours, by their own profile when they have one. The JPEG and fax
// parts of a TIFF go the same way.
import { iccProfile } from '../../src/formats/photo-meta';
import { jpegSize } from '../../src/formats/raw';
import type { Pixels } from '../../src/formats/pixels';
import type { Part } from '../../src/formats/tiff';
import { withPdf } from './pdfium';

const text = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));
/** A PDF with one picture on one page. */
function onPage(w: number, h: number, dict: string, data: Uint8Array, profile?: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [text('%PDF-1.7\n')], at: number[] = []; let size = parts[0].length;
  const add = (...p: Uint8Array[]) => { for (const x of p) { parts.push(x); size += x.length; } }, obj = (head: string, body?: Uint8Array) => { at.push(size); add(text(`${at.length} 0 obj\n${head}`)); if (body) add(text('\nstream\n'), body, text('\nendstream')); add(text('\nendobj\n')); };
  obj('<</Type/Catalog/Pages 2 0 R>>'); obj('<</Type/Pages/Count 1/Kids[3 0 R]>>'); obj('<</Type/Page/Parent 2 0 R/MediaBox[0 0 100 100]/Contents 4 0 R/Resources<</XObject<</P 5 0 R>>>>>>');
  obj('<</Length 24>>', text('q 99 0 0 99 0 0 cm /P Do')); obj(`<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}${dict}/Length ${data.length}>>`, data); if (profile) obj(`<</N 4/Alternate/DeviceCMYK/Length ${profile.length}>>`, profile);
  const xref = size; add(text(`xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${at.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`));
  const out = new Uint8Array(size); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
/** `small`: a picture of this size will do. PDFium then makes a large one smaller row by row, and never has all of it. */
const pixelsOf = <T>(pdf: Uint8Array, use: (p: Pixels) => Promise<T>, small?: { w: number; h: number }) => withPdf(pdf, async ({ M, doc }) => {
  const page = M.FPDF_LoadPage(doc, 0), drawn = () => {
    const { w, h } = small!, b = M.FPDFBitmap_Create(w, h, 0), P = M.pdfium, m = b && P.wasmExports.malloc(40) as number; if (!m) return b;
    /* (the picture is 99 wide and high, at the left and the foot of a page of 100) */
    M.FPDFBitmap_FillRect(b, 0, 0, w, h, 0xFFFFFFFF); [w / 99, 0, 0, h / 99, 0, -h / 99, 0, 0, w, h].forEach((v, i) => P.setValue(m + i * 4, v, 'float'));
    M.FPDF_RenderPageBitmapWithMatrix(b, page, m, m + 24, 0); P.wasmExports.free(m); return b;
  }, bmp = page && small ? drawn() : page && M.FPDFImageObj_GetBitmap(M.FPDFPage_GetObject(page, 0));
  try {
    if (!bmp) throw new Error('the picture is damaged');
    const w = M.FPDFBitmap_GetWidth(bmp), h = M.FPDFBitmap_GetHeight(bmp), stride = M.FPDFBitmap_GetStride(bmp), at = M.FPDFBitmap_GetBuffer(bmp), n = [0, 1, 3, 4, 4][M.FPDFBitmap_GetFormat(bmp)], grey = n === 1, row = new Uint8Array(w * 4).fill(255);
    if (!n) throw new Error('the picture is damaged');
    /* (row Y of the picture turned: where it begins in the stored one, and which way it goes on) */
    const turned = (o: number): Pixels => {
      const side = o >= 5, W = side ? h : w, H = side ? w : h, line = new Uint8Array(W * 4).fill(255), [dx, dy] = ([[0, 0], [1, 0], [-1, 0], [-1, 0], [1, 0], [0, 1], [0, -1], [0, -1], [0, 1]] as const)[o], step = dx * n + dy * stride;
      return { w: W, h: H, alpha: false, rows: give => { const heap = (M.pdfium as unknown as { HEAPU8: Uint8Array }).HEAPU8; for (let Y = 0; Y < H; Y++) {
        const x0 = side ? (o === 5 || o === 6 ? Y : w - 1 - Y) : dx < 0 ? w - 1 : 0, y0 = side ? (dy > 0 ? 0 : h - 1) : o === 3 || o === 4 ? h - 1 - Y : Y;
        for (let X = 0, q = 0, i = at + y0 * stride + x0 * n; X < W; X++, q += 4, i += step) { line[q] = heap[grey ? i : i + 2]; line[q + 1] = heap[grey ? i : i + 1]; line[q + 2] = heap[i]; } give(Y, line);
      } } };
    };
    return await use({ w, h, alpha: false, turned, rows: give => { const heap = (M.pdfium as unknown as { HEAPU8: Uint8Array }).HEAPU8; for (let y = 0; y < h; y++) { for (let x = 0, o = 0, i = at + y * stride; x < w; x++, o += 4, i += n) { row[o] = heap[grey ? i : i + 2]; row[o + 1] = heap[grey ? i : i + 1]; row[o + 2] = heap[i]; } give(y, row); } } });
  } finally { if (bmp) M.FPDFBitmap_Destroy(bmp); if (page) M.FPDF_ClosePage(page); }
});

/** `least`: a picture at least this wide, as it is stored, will do: a large one then comes smaller (`w` and `h` say so). */
export function withJpeg<T>(b: Uint8Array, use: (p: Pixels, icc?: null) => Promise<T>, dict = '', least = 0): Promise<T> {
  const s = jpegSize(b); if (!s) throw new Error('the picture is damaged');
  const icc = s.n === 4 ? iccProfile(b) : null, ink = icc?.n === 4 ? icc.data : undefined, space = s.n === 1 ? '/DeviceGray' : s.n === 4 ? ink ? '[/ICCBased 6 0 R]' : '/DeviceCMYK' : '/DeviceRGB';
  /* (twice what is asked for, so that the last step still averages) */
  const k = least > 0 && s.w * s.h > 8_000_000 && s.w > least * 3 ? least * 2 / s.w : 0;
  /* (Adobe's programs write ink the other way round: 255 is none) */
  return pixelsOf(onPage(s.w, s.h, `/BitsPerComponent 8/Filter/DCTDecode/ColorSpace${space}${s.n === 4 ? '/Decode[1 0 1 0 1 0 1 0]' : ''}${dict}`, b, ink), p => (s.n === 4 ? use(p, null) : use(p)), k ? { w: Math.round(s.w * k), h: Math.round(s.h * k) } : undefined);
}
/** A JPEG or fax part of a TIFF, as RGBA. */
export function tiffPart(p: Part): Promise<Uint8Array> {
  const all = async (x: Pixels) => { const out = new Uint8Array(p.w * p.h * 4); await x.rows((y, row) => { if (y < p.h) out.set(row.subarray(0, p.w * 4), y * p.w * 4); }); return out; };
  if (p.how === 'jpeg') return withJpeg(p.data, all, p.rgb ? '/DecodeParms<</ColorTransform 0>>' : '');
  const [how, options] = p.fax!, k = how === 4 ? -1 : how === 3 && options & 1 ? 1 : 0;
  return pixelsOf(onPage(p.w, p.h, `/BitsPerComponent 1/ColorSpace/DeviceGray/Filter/CCITTFaxDecode/DecodeParms<</K ${k}/Columns ${p.w}/Rows ${p.h}/EndOfBlock false${how === 2 ? '/EncodedByteAlign true' : ''}>>`, p.data), all);
}
