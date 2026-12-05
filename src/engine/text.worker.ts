// A PDF's text letter by letter, read in a worker of its own with PDFium: for each letter its character, whether
// PDFium made it up (a space it put between words), whether the file's table could not turn it into a character,
// its exact box, its true size (the font size times the text's scale), its font and colour, and which text object
// drew it. The page view's engine gives only words in whole points, without these; editing a PDF's text and turning
// a PDF into Word or PowerPoint need them (Bangla, Hindi, Thai, Arabic, sizes in Chrome's PDFs).
import { init } from '@embedpdf/pdfium';
import wasmUrl from '@embedpdf/pdfium/pdfium.wasm?url';

type Req = { id: number; key: string; bytes?: Uint8Array; page: number; close?: boolean };
/** A rule drawn up the page (a table's column line, a cell's side): where across, and from where to where down (from
 *  the top). */
export type Rule = { x: number; top: number; bottom: number };
export type PageChars = { w: number; h: number; rot: number; chars: Char[]; rules?: Rule[] } | null;
export type Char = { u: number; gen: 0 | 1; err: 0 | 1; obj: number; l: number; r: number; b: number; t: number; ox: number; oy: number; size: number; angle: number; font: number };
export type FontRef = { name: string; weight: number; italic: boolean; mono: boolean; color: [number, number, number] };

let ready: Promise<Awaited<ReturnType<typeof init>>> | null = null;
const module = () => (ready ??= (async () => {
  const wasmBinary = new Uint8Array(await (await fetch(wasmUrl)).arrayBuffer());
  const M = await init({ wasmBinary } as never); M.PDFiumExt_Init(); return M;
})());

/* one document open at a time (the one asked about last), by its key */
let open: { key: string; doc: number; ptr: number } | null = null;

async function readPage(req: Req): Promise<{ page: PageChars; fonts: FontRef[] }> {
  const M = await module(), P = M.pdfium, malloc = (n: number) => P.wasmExports.malloc(n) as number, free = (p: number) => P.wasmExports.free(p);
  if (!open || open.key !== req.key) {
    if (!req.bytes) throw new Error('need the file');
    if (open) { M.FPDF_CloseDocument(open.doc); free(open.ptr); open = null; }
    const ptr = malloc(req.bytes.length); (P as unknown as { HEAPU8: Uint8Array }).HEAPU8.set(req.bytes, ptr);
    const doc = M.FPDF_LoadMemDocument(ptr, req.bytes.length, '');
    if (!doc) { free(ptr); throw new Error('the file could not be read'); }
    open = { key: req.key, doc, ptr };
  }
  const page = M.FPDF_LoadPage(open.doc, req.page);
  if (!page) return { page: null, fonts: [] };
  /* (boxes from the shown box's corner: a page whose box does not start at 0,0 has its letters' places shifted) */
  const bb = malloc(16);
  const shown = M.FPDF_GetPageBoundingBox(page, bb), x0 = shown ? P.getValue(bb, 'float') as number : 0, y0 = shown ? P.getValue(bb + 12, 'float') as number : 0;
  free(bb);
  const tp = M.FPDFText_LoadPage(page);
  const out: Char[] = [], fonts: FontRef[] = [], fontAt = new Map<string, number>();
  const r = malloc(64), nameBuf = malloc(512);
  try {
    const n = M.FPDFText_CountChars(tp);
    for (let i = 0; i < n; i++) {
      /* (a broken table can give a number past Unicode's last) */
      const u0 = M.FPDFText_GetUnicode(tp, i), u = u0 > 0x10FFFF || u0 < 0 ? 0xFFFD : u0;
      const box = M.FPDFText_GetCharBox(tp, i, r, r + 8, r + 16, r + 24);
      const l = box ? P.getValue(r, 'double') - x0 : 0, rr = box ? P.getValue(r + 8, 'double') - x0 : 0, b = box ? P.getValue(r + 16, 'double') - y0 : 0, t = box ? P.getValue(r + 24, 'double') - y0 : 0;
      /* (no origin: the box's bottom left) */
      const at = M.FPDFText_GetCharOrigin(tp, i, r, r + 8);
      const ox = at ? P.getValue(r, 'double') - x0 : l, oy = at ? P.getValue(r + 8, 'double') - y0 : b;
      M.FPDFText_GetMatrix(tp, i, r + 32);
      const m = [0, 1, 2, 3].map(k => P.getValue(r + 32 + 4 * k, 'float') as number);
      const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
      /* the font and colour, once for each kind seen */
      const flags = r + 56, len = M.FPDFText_GetFontInfo(tp, i, nameBuf, 512, flags);
      const name = len > 1 && len <= 512 ? P.UTF8ToString(nameBuf) : '', weight = M.FPDFText_GetFontWeight(tp, i), fl = P.getValue(flags, 'i32') as number;
      M.FPDFText_GetFillColor(tp, i, r, r + 4, r + 8, r + 12);
      const color: [number, number, number] = [P.getValue(r, 'i32') & 255, P.getValue(r + 4, 'i32') & 255, P.getValue(r + 8, 'i32') & 255];
      const fk = `${name}|${weight}|${fl}|${color.join(',')}`;
      let font = fontAt.get(fk);
      if (font === undefined) { font = fonts.length; fontAt.set(fk, font); fonts.push({ name, weight, italic: !!(fl & 64), mono: !!(fl & 1), color }); }
      out.push({ u, gen: M.FPDFText_IsGenerated(tp, i) ? 1 : 0, err: M.FPDFText_HasUnicodeMapError(tp, i) ? 1 : 0, obj: M.FPDFText_GetTextObject(tp, i) as number,
        l, r: rr, b, t, ox, oy, size: M.FPDFText_GetFontSize(tp, i) * scale, angle: M.FPDFText_GetCharAngle(tp, i), font });
    }
    const h = M.FPDF_GetPageHeightF(page);
    return { page: { w: M.FPDF_GetPageWidthF(page), h, rot: M.FPDFPage_GetRotation(page), chars: out, rules: rulesOf(M, page, x0, y0, h) }, fonts };
  } finally { free(r); free(nameBuf); M.FPDFText_ClosePage(tp); M.FPDF_ClosePage(page); }
}

/* the rules drawn up a page: a thin upright line or bar, or the sides of a box drawn as lines (a cell's) */
function rulesOf(M: Awaited<ReturnType<typeof init>>, page: number, x0: number, y0: number, h: number): Rule[] {
  const P = M.pdfium, b = P.wasmExports.malloc(16) as number, out: Rule[] = [];
  try {
    const n = Math.min(M.FPDFPage_CountObjects(page), 20000);
    for (let i = 0; i < n; i++) {
      const o = M.FPDFPage_GetObject(page, i);
      /* (2: a path) */
      if (M.FPDFPageObj_GetType(o) !== 2 || !M.FPDFPageObj_GetBounds(o, b, b + 4, b + 8, b + 12)) continue;
      const l = (P.getValue(b, 'float') as number) - x0, bt = (P.getValue(b + 4, 'float') as number) - y0, r = (P.getValue(b + 8, 'float') as number) - x0, t = (P.getValue(b + 12, 'float') as number) - y0;
      if (t - bt < 4) continue;
      const top = h - t, bottom = h - bt;
      if (r - l < 2.5) out.push({ x: (l + r) / 2, top, bottom });
      /* (a box's sides only when it is drawn as lines: a filled box behind words is a highlight or shading) */
      else if (M.FPDFPath_CountSegments(o) <= 6 && M.FPDFPath_GetDrawMode(o, b, b + 4) && P.getValue(b + 4, 'i32')) out.push({ x: l, top, bottom }, { x: r, top, bottom });
    }
  } finally { P.wasmExports.free(b); }
  return out;
}

self.onmessage = async (e: MessageEvent<Req>) => {
  /* a file closed: let go of it */
  if (e.data.close) {
    if (open && open.key.startsWith(e.data.key) && ready) { const M = await ready; M.FPDF_CloseDocument(open.doc); M.pdfium.wasmExports.free(open.ptr); open = null; }
    return;
  }
  try { const res = await readPage(e.data); (self as unknown as Worker).postMessage({ id: e.data.id, ...res }); }
  catch (err) { (self as unknown as Worker).postMessage({ id: e.data.id, error: (err as Error).message }); }
};
