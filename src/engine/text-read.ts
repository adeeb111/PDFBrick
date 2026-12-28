// The letters of a PDF page, read with PDFium (text.worker.ts runs this in a worker of its own; the tests run it
// directly, for the corpus of reference files).
import { init } from '@embedpdf/pdfium';

export type Req = { id: number; key: string; bytes?: Uint8Array; page: number; close?: boolean; /** also what is written on the page: answers in form fields, notes in boxes, stamps; and what its comments say (kit/) */ written?: boolean };
/** A rule drawn up the page (a table's column line, a cell's side): where across, and from where to where down (from
 *  the top). */
export type Rule = { x: number; top: number; bottom: number };
/** A rule drawn across the page (the line between two rows of a table, a cell's top and bottom). */
export type Flat = { y: number; left: number; right: number };
export type PageChars = { w: number; h: number; rot: number; chars: Char[]; rules?: Rule[]; across?: Flat[] } | null;
export type Char = { u: number; gen: 0 | 1; err: 0 | 1; obj: number; l: number; r: number; b: number; t: number; ox: number; oy: number; size: number; angle: number; font: number; /** a letter of a word settled by its shapes: the page's glyph after that word */ set?: number; /** written over the page (an answer in a field, a note in a box) */ over?: true };
export type FontRef = { name: string; weight: number; italic: boolean; mono: boolean; color: [number, number, number] };

type Pdfium = Awaited<ReturnType<typeof init>>;
let ready: Promise<Pdfium> | null = null;
/* the PDFium program's bytes: fetched in the app's worker, read from disk in the tests */
let wasm: () => Promise<Uint8Array> = () => Promise.reject(new Error('no PDFium'));
export const useWasm = (load: () => Promise<Uint8Array>) => { wasm = load; };
/* the most memory PDFium may take (its own, outside what limits a worker's), and whether it asked for more: a file of a few
   kilobytes with forms inside forms can ask for gigabytes, and take the whole computer down */
let room = Infinity, refused = false;
export const pdfiumRoom = (bytes: number) => { room = bytes; };
export const wasRefused = () => refused;
export const pdfium = () => (ready ??= (async () => {
  const program = await wasm(), quiet = () => {}; refused = false;
  const M = await new Promise<Pdfium>((ok, no) => {
    /* (its messages on broken files are not the host program's; the program's own bytes are let go once it runs) */
    init({ print: quiet, printErr: quiet, instantiateWasm: (parts: WebAssembly.Imports, done: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) => {
      const env = parts.env as Record<string, (n: number) => unknown>, grow = env.emscripten_resize_heap;
      env.emscripten_resize_heap = n => ((n >>> 0) > room ? (refused = true, 0) : grow(n));
      WebAssembly.instantiate(program as BufferSource, parts).then(r => done((r as unknown as WebAssembly.WebAssemblyInstantiatedSource).instance, (r as unknown as WebAssembly.WebAssemblyInstantiatedSource).module), no); return {};
    } } as never).then(ok, no);
  });
  M.PDFiumExt_Init(); return M;
})().catch(e => { ready = null; throw e; }));
/** Lets go of PDFium itself, after a file made it fail: what it holds then cannot be trusted. The next call starts anew. */
export const dropPdfium = () => { ready = null; held = []; };

/* the two documents asked about last, by their keys (two files read in turn, page by page, are not opened again each
   time); one alone when they are large */
type Open = { key: string; doc: number; ptr: number; size: number };
let held: Open[] = [];
const LARGE = 100 << 20;

/** A file opened (or still open, by its key), and its number of pages. What cannot be opened throws, a file locked with a
 *  password saying so. */
export async function openFile(req: { key: string; bytes?: Uint8Array }): Promise<{ M: Pdfium; doc: number; pages: number }> {
  const M = await pdfium(), P = M.pdfium, malloc = (n: number) => P.wasmExports.malloc(n) as number, free = (p: number) => P.wasmExports.free(p);
  let open = held.find(o => o.key === req.key);
  if (!open) {
    if (!req.bytes) throw new Error('need the file');
    while (held.length > 1 || (held.length && held[0].size + req.bytes.length > LARGE)) { const o = held.shift()!; M.FPDF_CloseDocument(o.doc); free(o.ptr); }
    const ptr = malloc(req.bytes.length); if (!ptr) throw new Error('out of memory');
    (P as unknown as { HEAPU8: Uint8Array }).HEAPU8.set(req.bytes, ptr);
    const doc = M.FPDF_LoadMemDocument(ptr, req.bytes.length, '');
    /* (4: a password is needed) */
    if (!doc) { const why = M.FPDF_GetLastError(); free(ptr); throw new Error(why === 4 ? 'the file is locked with a password' : 'the file could not be read'); }
    open = { key: req.key, doc, ptr, size: req.bytes.length };
    held.push(open);
  } else if (held[0] === open && held.length > 1) held.reverse();
  return { M, doc: open.doc, pages: M.FPDF_GetPageCount(open.doc) };
}

/** What a page has besides the words that show on it, when `written` is asked. */
export interface Beside { comments?: string[]; /** what is ticked or chosen in its form, each with its question */ ticks?: string[]; /** nothing is drawn on it */ empty?: boolean;
  /** what is not read: words or answers that do not show, more notes than are looked at, a text longer than PDFium takes, a file put on the page */ left?: { hidden?: boolean; more?: boolean; long?: boolean; files?: boolean } }
/** One page's letters, rules and fonts (the file is kept open, by its key, for the next page). */
export async function readPage(req: Req): Promise<{ page: PageChars; fonts: FontRef[] } & Beside> {
  const { M, doc } = await openFile(req), P = M.pdfium, malloc = (n: number) => P.wasmExports.malloc(n) as number, free = (p: number) => P.wasmExports.free(p);
  let page = M.FPDF_LoadPage(doc, req.page);
  if (!page) return { page: null, fonts: [] };
  let got: ReturnType<typeof writtenOn> | undefined, empty = false, own = Infinity;
  if (req.written) {
    got = writtenOn(M, doc, page);
    /* (put into the page's own drawing, in this copy only: then its letters are read with the rest, where they stand) */
    if (got.shown) { offLayers(M, page); const t = M.FPDFText_LoadPage(page); own = M.FPDFText_CountChars(t); M.FPDFText_ClosePage(t); }
    if (got.shown && M.FPDFPage_Flatten(page, 0) === 1) { M.FPDF_ClosePage(page); page = M.FPDF_LoadPage(doc, req.page); if (!page) return { page: null, fonts: [] }; }
    empty = !M.FPDFPage_CountObjects(page); if (offLayers(M, page)) got.left.hidden = true;
  }
  /* (boxes from the shown box's corner: a page whose box does not start at 0,0 has its letters' places shifted) */
  const bb = malloc(16);
  const shown = M.FPDF_GetPageBoundingBox(page, bb), x0 = shown ? P.getValue(bb, 'float') as number : 0, y0 = shown ? P.getValue(bb + 12, 'float') as number : 0;
  free(bb);
  /* (read as if unturned: PDFium orders a turned page's letters as it shows, which breaks words drawn in reading
     order; the page is only changed in this worker's copy) */
  const rot = M.FPDFPage_GetRotation(page), pw = M.FPDF_GetPageWidthF(page), ph = M.FPDF_GetPageHeightF(page);
  if (rot) M.FPDFPage_SetRotation(page, 0);
  const tp = M.FPDFText_LoadPage(page);
  const out: Char[] = [], fonts: FontRef[] = [], fontAt = new Map<string, number>();
  const r = malloc(64), nameBuf = malloc(512);
  try {
    /* (called straight, without the wrapper's checks round each call: a page has thousands of letters, a dozen calls each) */
    const X = P.wasmExports as unknown as Record<string, (...a: number[]) => number>, val = P.getValue as (at: number, type: string) => number;
    const n = M.FPDFText_CountChars(tp);
    let lastObj = 0, lastFont = -1, same = 0, cut = false;
    for (let i = 0; i < n; i++) {
      /* (a broken table can give a number past Unicode's last, or half of a pair of UTF-16 surrogates) */
      const u0 = X.FPDFText_GetUnicode(tp, i), u = u0 > 0x10FFFF || u0 < 0 || (u0 >= 0xD800 && u0 <= 0xDFFF) ? 0xFFFD : u0;
      const box = X.FPDFText_GetCharBox(tp, i, r, r + 8, r + 16, r + 24);
      const l = box ? val(r, 'double') - x0 : 0, rr = box ? val(r + 8, 'double') - x0 : 0, b = box ? val(r + 16, 'double') - y0 : 0, t = box ? val(r + 24, 'double') - y0 : 0;
      /* (no origin: the box's bottom left) */
      const at = X.FPDFText_GetCharOrigin(tp, i, r, r + 8);
      const ox = at ? val(r, 'double') - x0 : l, oy = at ? val(r + 8, 'double') - y0 : b;
      X.FPDFText_GetMatrix(tp, i, r + 32);
      const scale = Math.sqrt(Math.abs(val(r + 32, 'float') * val(r + 44, 'float') - val(r + 36, 'float') * val(r + 40, 'float'))) || 1;
      /* the font and colour, once for each kind seen (all of one text object's letters have the same) */
      const obj = X.FPDFText_GetTextObject(tp, i); if (obj && obj === lastObj) same++; else { cut ||= same === LONGEST >> 1; same = 1; } cut ||= same === LONGEST; let font: number | undefined = obj && obj === lastObj ? lastFont : undefined;
      if (font === undefined) {
        const flags = r + 56, len = X.FPDFText_GetFontInfo(tp, i, nameBuf, 512, flags);
        const name = len > 1 && len <= 512 ? P.UTF8ToString(nameBuf) : '', weight = X.FPDFText_GetFontWeight(tp, i), fl = val(flags, 'i32');
        X.FPDFText_GetFillColor(tp, i, r, r + 4, r + 8, r + 12);
        const color: [number, number, number] = [val(r, 'i32') & 255, val(r + 4, 'i32') & 255, val(r + 8, 'i32') & 255];
        const fk = `${name}|${weight}|${fl}|${color.join(',')}`;
        font = fontAt.get(fk);
        if (font === undefined) { font = fonts.length; fontAt.set(fk, font); fonts.push({ name, weight, italic: !!(fl & 64), mono: !!(fl & 1), color }); }
        lastObj = obj; lastFont = font;
      }
      out.push({ u, gen: X.FPDFText_IsGenerated(tp, i) ? 1 : 0, err: X.FPDFText_HasUnicodeMapError(tp, i) ? 1 : 0, obj,
        l, r: rr, b, t, ox, oy, size: X.FPDFText_GetFontSize(tp, i) * scale, angle: X.FPDFText_GetCharAngle(tp, i), font });
      if (i >= own) out[out.length - 1].over = true;
    }
    if (got && (cut || same === LONGEST >> 1)) got.left.long = true;
    /* (what a note in a box or a stamp says, where its drawing does not say it) */
    if (got) for (const b of got.boxes) if (!saidIn(b.words, out, own)) got.comments.push(b.said);
    /* (the size as shown, turned) */
    const h = ph, uh = rot % 2 ? pw : ph;
    return { page: { w: pw, h, rot, chars: out, ...rulesOf(M, page, x0, y0, uh) }, fonts, ...(got ? { comments: got.comments, ticks: got.ticks, left: got.left, empty } : {}) };
  } finally { free(r); free(nameBuf); M.FPDFText_ClosePage(tp); if (rot) M.FPDFPage_SetRotation(page, rot); M.FPDF_ClosePage(page); }
}

/* what is written over a page: whether any of it shows there (a filled field, a note in a box, a stamp), and the words of
   the comments that do not (a sticky note, what is said of a highlight), with who wrote them. A box ticked and a line
   chosen in a list show no words, or those not chosen too: they are told with the question they answer */
function writtenOn(M: Pdfium, doc: number, page: number) {
  const all = M.FPDFPage_GetAnnotCount(page), n = Math.min(all, MOST_NOTES), P = M.pdfium, comments: string[] = [], ticks: string[] = [], boxes: { said: string; words: string }[] = [], left: NonNullable<Beside['left']> = all > n ? { more: true } : {};
  let shown = false, letters = 0; if (n <= 0) return { shown, comments, ticks, boxes, left };
  const text = (get: (buf: number, len: number) => number) => {
    const len = get(0, 0); if (len <= 2) return ''; letters += len; if (letters > 8_000_000) { left.more = true; return ''; }
    const buf = P.wasmExports.malloc(len) as number; if (!buf) { left.more = true; return ''; }
    get(buf, len); const said = P.UTF16ToString(buf).trim(); P.wasmExports.free(buf); return said;
  };
  /* (a field whose answer has no drawing of its own gets one when the page's fields are made ready to show) */
  const info = M.PDFiumExt_OpenFormFillInfo(), form = M.PDFiumExt_InitFormFillEnvironment(doc, info); if (form) M.FORM_OnAfterLoadPage(page, form);
  try {
    for (let i = 0; i < n; i++) {
      const a = M.FPDFPage_GetAnnot(page, i); if (!a) continue;
      try {
        /* (2 hidden, 32 not shown; 2 a link, 3 a note in a box, 13 a stamp, 16 the window of another, 17 a file, 20 a field) */
        const kind = M.FPDFAnnot_GetSubtype(a), flags = M.FPDFAnnot_GetFlags(a); if (kind === 2 || kind === 16) continue;
        const words = () => text((b, len) => M.FPDFAnnot_GetStringValue(a, 'Contents', b, len));
        if (flags & 34) { if (kind === 20 ? form && text((b, len) => M.FPDFAnnot_GetFormFieldValue(form, a, b, len)) : words()) left.hidden = true; if (!(flags & 2)) M.FPDFAnnot_SetFlags(a, flags | 2); continue; }
        if (kind === 20) { shown = true; if (form) ticks.push(...chosen(M, form, a, text)); continue; }
        const drawn = (kind === 3 || kind === 13) && M.FPDFAnnot_GetAP(a, 0, 0, 0) > 2, said = words(); if (drawn) shown = true; if (kind === 17) left.files = true; if (!said) continue;
        const by = text((b, len) => M.FPDFAnnot_GetStringValue(a, 'T', b, len)), full = by && by.length < 100 ? `${by}: ${said}` : said;
        if (drawn) boxes.push({ said: full, words: said }); else comments.push(full);
      } finally { M.FPDFPage_CloseAnnot(a); }
    }
  } finally { if (form) { M.FORM_OnBeforeClosePage(page, form); M.PDFiumExt_ExitFormFillEnvironment(form); } M.PDFiumExt_CloseFormFillInfo(info); }
  return { shown, comments, ticks, boxes, left };
}
/* the notes and fields of one page looked at, and the most bytes of one text that PDFium reads (it
   drops the rest): a letter each, or half a letter */
const MOST_NOTES = 50_000, LONGEST = 32_767;
/* a field's box or button when it is ticked (2, 3), or the lines chosen in its list (5): with its question, which is what
   the form says of it to one who does not see it, else its name */
function chosen(M: Pdfium, form: number, a: number, text: (get: (buf: number, len: number) => number) => string): string[] {
  const type = M.FPDFAnnot_GetFormFieldType(form, a); let is = '';
  if (type === 2 || type === 3) { if (!M.FPDFAnnot_IsChecked(form, a)) return []; const as = text((b, n) => M.FPDFAnnot_GetFormFieldExportValue(form, a, b, n)); is = !as || /^(on|yes|true|\d+)$/i.test(as) ? 'ticked' : type === 2 ? `ticked (${as})` : as; }
  else if (type === 5) { const out: string[] = []; for (let i = 0, n = Math.min(M.FPDFAnnot_GetOptionCount(form, a), 5000); i < n; i++) if (M.FPDFAnnot_IsOptionSelected(form, a, i)) out.push(text((b, len) => M.FPDFAnnot_GetOptionLabel(form, a, i, b, len))); is = out.filter(Boolean).join(', '); }
  if (!is) return [];
  const asked = text((b, n) => M.FPDFAnnot_GetFormFieldAlternateName(form, a, b, n)) || text((b, n) => M.FPDFAnnot_GetFormFieldName(form, a, b, n));
  return [asked ? `${asked.replace(/[\s:]+$/, '')}: ${is}` : is];
}
/* whether what is drawn over the page says these words: in one piece, or, in letters that are joined and so read in
   another order, nearly all its letters */
function saidIn(words: string, chars: Char[], own: number): boolean {
  const bare = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s\u00ad\u200b-\u200f-]+/g, ''), want = bare(words); if (!want) return true;
  let s = ''; for (let i = Math.min(own, chars.length); i < chars.length; i++) s += String.fromCodePoint(chars[i].u); const got = bare(s); if (got.includes(want)) return true;
  if (!/[\u0590-\u1fff]/.test(want)) return false;
  const have = new Map<string, number>(); for (const c of got) have.set(c, (have.get(c) ?? 0) + 1);
  let hit = 0; for (const c of want) { const k = have.get(c) ?? 0; if (k) { hit++; have.set(c, k - 1); } } return hit >= want.length * 0.8;
}
/* the words of a layer that is turned off are taken out before the page is read; true when there are some. PDFium says
   only which layer a thing is on, not whether that shows: the layer alone is drawn, and one that is off draws nothing
   (letters made not to show, laid over a scan, are read on every page, and say nothing of their layer) */
function offLayers(M: Pdfium, page: number): boolean {
  const P = M.pdfium, X = P.wasmExports as unknown as Record<string, (...a: number[]) => number>, n = Math.min(M.FPDFPage_CountObjects(page), 200_000), on = new Map<string, number[]>(), rest: number[] = []; let b = 0;
  const said = (get: (buf: number, len: number, got: number) => boolean) => (get(b + 8, 400, b) ? P.UTF16ToString(b + 8) : '');
  try {
    for (let i = 0; i < n; i++) {
      const o = X.FPDFPage_GetObject(page, i), marks = X.FPDFPageObj_CountMarks(o); let layer: string | undefined;
      for (let k = 0; k < marks; k++) { b ||= P.wasmExports.malloc(408) as number; const m = M.FPDFPageObj_GetMark(o, k); if (said((q, len, got) => M.FPDFPageObjMark_GetName(m, q, len, got)) === 'OC') layer = `${layer ?? ''}/${said((q, len, got) => M.FPDFPageObjMark_GetParamStringValue(m, 'Name', q, len, got))}`; }
      if (layer === undefined) rest.push(o); else { const l = on.get(layer); if (l) l.push(o); else on.set(layer, [o]); }
    }
    if (!on.size || on.size > 200) return false;
    const w0 = M.FPDF_GetPageWidthF(page), h0 = M.FPDF_GetPageHeightF(page), k = Math.min(2, 1400 / Math.max(w0, h0)), w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k)), all = [...on.values()], active = (l: number[], yes: boolean) => { for (const o of l) M.FPDFPageObj_SetIsActive(o, yes); };
    const px = P.wasmExports.malloc(w * h * 4) as number; if (!px) return false; const bmp = M.FPDFBitmap_CreateEx(w, h, 4, px, w * 4); let some = false;
    try {
      active(rest, false); for (const l of all) active(l, false); const off: number[][] = [];
      for (const l of all) {
        /* (1 text, drawn in a way that shows) */
        if (!l.some(o => M.FPDFPageObj_GetType(o) === 1 && M.FPDFTextObj_GetTextRenderMode(o) !== 3)) continue;
        const heap = () => new Uint32Array((P as unknown as { HEAPU8: Uint8Array }).HEAPU8.buffer, px, w * h);
        heap().fill(0); active(l, true); M.FPDF_RenderPageBitmap(bmp, page, 0, 0, w, h, 0, 0); active(l, false); if (!heap().some(v => v !== 0)) off.push(l);
      }
      active(rest, true); for (const l of all) if (!off.includes(l)) active(l, true); some = off.length > 0;
    } finally { M.FPDFBitmap_Destroy(bmp); P.wasmExports.free(px); }
    return some;
  } finally { if (b) P.wasmExports.free(b); }
}

/* the rules drawn up a page and across it: a thin line or bar, or the sides of a box drawn as lines (a cell's) */
function rulesOf(M: Pdfium, page: number, x0: number, y0: number, h: number): { rules: Rule[]; across: Flat[] } {
  const P = M.pdfium, b = P.wasmExports.malloc(16) as number, out: Rule[] = [], dashes: Rule[] = [], flat: Flat[] = [];
  try {
    const n = Math.min(M.FPDFPage_CountObjects(page), 20000);
    for (let i = 0; i < n; i++) {
      const o = M.FPDFPage_GetObject(page, i);
      /* (2: a path) */
      if (M.FPDFPageObj_GetType(o) !== 2 || !M.FPDFPageObj_GetBounds(o, b, b + 4, b + 8, b + 12)) continue;
      const l = (P.getValue(b, 'float') as number) - x0, bt = (P.getValue(b + 4, 'float') as number) - y0, r = (P.getValue(b + 8, 'float') as number) - x0, t = (P.getValue(b + 12, 'float') as number) - y0;
      const top = h - t, bottom = h - bt;
      /* (a dash of a dashed line: kept to join with the others) */
      if (t - bt < 2.5 && r - l > 4) flat.push({ y: (top + bottom) / 2, left: l, right: r });
      if (t - bt < 4) { if (r - l < 2.5 && t - bt > 0.3) dashes.push({ x: (l + r) / 2, top, bottom }); continue; }
      if (r - l < 2.5) out.push({ x: (l + r) / 2, top, bottom });
      /* (a box's sides only when it is drawn as lines: a filled box behind words is a highlight or shading) */
      else if (M.FPDFPath_CountSegments(o) <= 6 && M.FPDFPath_GetDrawMode(o, b, b + 4) && P.getValue(b + 4, 'i32')) { out.push({ x: l, top, bottom }, { x: r, top, bottom }); flat.push({ y: top, left: l, right: r }, { y: bottom, left: l, right: r }); }
    }
  } finally { P.wasmExports.free(b); }
  /* dashes one above another at the same place, a few points apart: one rule (a table drawn with dashed lines) */
  dashes.sort((a, c) => a.x - c.x || a.top - c.top);
  let run: Rule | null = null, n = 0;
  for (const d of dashes) {
    if (run && Math.abs(d.x - run.x) < 0.6 && d.top - run.bottom < 6) { run.bottom = Math.max(run.bottom, d.bottom); n++; continue; }
    if (run && n >= 3) out.push(run);
    run = { ...d }; n = 1;
  }
  if (run && n >= 3) out.push(run);
  return { rules: out, across: flat };
}

/** Lets go of the files open whose keys start so. */
export async function closeFile(key: string) {
  if (!ready) return;
  const M = await ready, go = held.filter(o => o.key.startsWith(key));
  held = held.filter(o => !go.includes(o));
  for (const o of go) { M.FPDF_CloseDocument(o.doc); M.pdfium.wasmExports.free(o.ptr); }
}
