// Print Doctor: before anything goes to the printer, the job is checked for what usually goes wrong on paper. Each
// finding says what it found and where, and most offer a fix. A fix only changes how this job prints (the print-ready
// copy), never the file: the original stays exactly as it is.
import { PDFDocument, PDFName, PDFDict, PDFArray, type PDFPage } from 'pdf-lib';
import type { Renderer } from '../engine/pdfium';
import { scanPage } from '../core/content';
import type { PrintOpts, Sheet } from '../app/print-layout';
import { t, tn } from '../i18n/i18n';

export type Level = 'ok' | 'note' | 'warn';
export interface Finding { id: string; level: Level; title: string; detail: string; pages?: number[]; fix?: { label: string; apply: (o: PrintOpts) => PrintOpts } }

const STANDARD = /^(Times|Helvetica|Courier|Symbol|ZapfDingbats|Arial|TimesNewRoman|CourierNew)/i;
const MM = 72 / 25.4;
/** The page numbers, the first few of a long list: "2, 5 and 3 more". Each sentence that holds them is whole, with the
 *  count given, so every language can agree the words with it. */
const list = (pages: number[], max = 8) => pages.length > max ? t('{pages} and {n} more', { pages: pages.slice(0, max).map(i => i + 1).join(', '), n: pages.length - max }) : pages.map(i => i + 1).join(', ');

/** Ink on a rendered page: how much of it is covered, and the box around everything drawn (fractions of the page). */
function inkOf(d: Uint8ClampedArray, w: number, h: number) {
  let cover = 0, dark = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = (y * w + x) * 4, a = d[k + 3] / 255, l = 1 - ((0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2]) / 255) * a - (1 - a);
    cover += l;
    if (l > 0.6) dark++;
    if (l > 0.04) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  const n = w * h || 1;
  return { cover: cover / n, dark: dark / n, box: x1 < 0 ? null : { x: x0 / w, y: y0 / h, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / h } };
}

/** QR codes found by their three square finder marks (dark, light, dark three wide, light, dark: 1:1:3:1:1). Returns
 *  the size of one module (the smallest square) in pixels for each code found. */
export function qrModules(d: Uint8ClampedArray, w: number, h: number): number[] {
  const dark = (x: number, y: number) => { const k = (y * w + x) * 4; return d[k + 3] > 127 && d[k] + d[k + 1] + d[k + 2] < 384; };
  const fits = (r: number[]) => {
    const tot = r.reduce((a, b) => a + b, 0); if (tot < 10) return 0;
    const m = tot / 7, ok = (v: number, want: number) => Math.abs(v - want * m) <= Math.max(1, m * want * 0.5);
    return ok(r[0], 1) && ok(r[1], 1) && ok(r[2], 3) && ok(r[3], 1) && ok(r[4], 1) ? m : 0;
  };
  const vertical = (x: number, cy: number, m: number) => {
    // the same pattern up and down through the centre: confirms a square mark, not stripes
    const runs = [0, 0, 0, 0, 0];
    let y = cy; while (y >= 0 && dark(x, y)) { runs[2]++; y--; }
    const top = y + 1;
    while (y >= 0 && !dark(x, y)) { runs[1]++; y--; }
    while (y >= 0 && dark(x, y)) { runs[0]++; y--; }
    y = cy + 1; while (y < h && dark(x, y)) { runs[2]++; y++; }
    const bottom = y - 1;
    while (y < h && !dark(x, y)) { runs[3]++; y++; }
    while (y < h && dark(x, y)) { runs[4]++; y++; }
    const v = fits(runs); return v && Math.abs(v - m) < m * 0.5 ? { m: v, y: (top + bottom) / 2 } : null;
  };
  const marks: { x: number; y: number; m: number }[] = [];
  for (let y = 0; y < h; y += 1) {
    const runs: number[] = []; let cur = dark(0, y), len = 0;
    for (let x = 0; x <= w; x++) {
      const v = x < w ? dark(x, y) : !cur;
      if (v === cur) { len++; continue; }
      runs.push(len); len = 1; cur = v;
      // the last five runs ending on a dark one
      if (!v && runs.length >= 5) {
        const r = runs.slice(-5), m = fits(r);
        if (m) {
          const cx = Math.round(x - r[4] - r[3] - r[2] / 2);
          const mv = vertical(cx, y, m);
          /* y: the middle of the mark (the first row that matches is near its top) */
          if (mv && !marks.some(p => Math.abs(p.x - cx) < m * 4 && Math.abs(p.y - y) < m * 4)) marks.push({ x: cx, y: mv.y, m: (m + mv.m) / 2 });
        }
      }
    }
  }
  // three marks of the same module size at three corners of a square make one code, when the dotted timing lines
  // a QR code has between its marks are there too (three ticked boxes on a form match the marks, never the rest)
  const codes: number[] = [], used = new Set<number>();
  const alike = (p: typeof marks[0], q: typeof marks[0]) => Math.abs(p.m - q.m) < Math.max(p.m, q.m) * 0.3;
  for (let a = 0; a < marks.length; a++) {
    if (used.has(a)) continue;
    let found = false;
    for (let b = 0; b < marks.length && !found; b++) {
      if (b === a || used.has(b) || !alike(marks[a], marks[b])) continue;
      for (let c = b + 1; c < marks.length && !found; c++) {
        if (c === a || used.has(c) || !alike(marks[a], marks[c])) continue;
        if (qrCorner(marks[a], marks[b], marks[c], dark, w, h)) { used.add(a); used.add(b); used.add(c); codes.push((marks[a].m + marks[b].m + marks[c].m) / 3); found = true; }
      }
    }
  }
  return codes;
}

/** Whether marks a (the corner), b and c are a QR code's finder marks: b and c the same distance from a at a right
 *  angle, that distance a whole QR size (4v + 10 modules between mark centres, v = 1 to 40), and the timing lines
 *  (alternating dark and light modules, six modules in from the outer edge) running from a to b and from a to c. */
function qrCorner(a: { x: number; y: number; m: number }, b: { x: number; y: number; m: number }, c: { x: number; y: number; m: number }, dark: (x: number, y: number) => boolean, w: number, h: number) {
  const ub = { x: b.x - a.x, y: b.y - a.y }, uc = { x: c.x - a.x, y: c.y - a.y };
  const lb = Math.hypot(ub.x, ub.y), lc = Math.hypot(uc.x, uc.y);
  if (!lb || !lc || Math.abs(lb - lc) > Math.max(lb, lc) * 0.12) return false;
  if (Math.abs(ub.x * uc.x + ub.y * uc.y) / (lb * lc) > 0.17) return false;
  const m = (a.m + b.m + c.m) / 3, n = Math.round((lb + lc) / 2 / m);
  const v = Math.round((n - 10) / 4);
  if (v < 1 || v > 40 || Math.abs(n - (4 * v + 10)) > 2) return false;
  const step = (lb + lc) / 2 / (4 * v + 10);
  // along one side, three modules over towards the other side: modules 5 to n - 5 from the corner mark's centre
  const timing = (along: { x: number; y: number }, la: number, side: { x: number; y: number }, ls: number) => {
    let good = 0, all = 0;
    for (let k = 5; k <= 4 * v + 5; k++) {
      const x = Math.round(a.x + (along.x / la) * k * step + (side.x / ls) * 3 * step), y = Math.round(a.y + (along.y / la) * k * step + (side.y / ls) * 3 * step);
      if (x < 0 || y < 0 || x >= w || y >= h) return false;
      all++; if (dark(x, y) === (k % 2 === 1)) good++;
    }
    return good >= all * 0.8;
  };
  /* modules under 3 pixels are too small to sample one by one; the shape alone has to do there */
  return step < 3 || (timing(ub, lb, uc, lc) && timing(uc, lc, ub, lb));
}

/** What the checks read from one page, whatever the print settings: its fonts, pictures and thin lines from the file,
 *  and how it looks (ink, QR codes) from its pixels. */
interface PageScan { fonts: { base: string; missing: boolean }[]; images: { pxW: number; w: number }[]; thin: number; strokes: number; redact: boolean; text: number }
interface PageLook { cover: number; dark: number; box: { x: number; y: number; w: number; h: number } | null; qr?: number[] }
/** Kept for one document while Print Studio is open: a check after a change of settings reads and draws nothing again. */
export interface DoctorCache { doc?: Promise<PDFDocument>; scans: Map<number, PageScan>; looks: Map<number, PageLook> }
export const doctorCache = (): DoctorCache => ({ scans: new Map(), looks: new Map() });

export interface DoctorInput {
  bytes: Uint8Array; sizes: { w: number; h: number }[]; pages: number[]; sheets: Sheet[]; o: PrintOpts; colored: boolean; renderer: Renderer;
  cache?: DoctorCache;
  /** true once a newer check has started: this one stops between pages */
  stale?: () => boolean;
}

/** Lets the window draw and take clicks between pages of a long check. */
const breathe = () => new Promise<void>(r => setTimeout(r, 0));

function scanOf(doc: PDFDocument, p: PDFPage): PageScan {
  const s = scanPage(doc, p);
  const fonts: PageScan['fonts'] = [];
  const res = p.node.Resources(), fd = res?.lookup(PDFName.of('Font'));
  if (fd instanceof PDFDict) for (const key of fd.keys()) {
    const f = fd.lookup(key);
    if (!(f instanceof PDFDict)) continue;
    const base = f.get(PDFName.of('BaseFont'))?.toString().slice(1).replace(/^[A-Z]{6}\+/, '') ?? key.toString().slice(1);
    const sub = f.get(PDFName.of('Subtype'))?.toString();
    if (sub === '/Type3') { fonts.push({ base, missing: false }); continue; }
    const desc = sub === '/Type0' ? ((f.lookup(PDFName.of('DescendantFonts')) as PDFArray | undefined)?.lookup(0) as PDFDict | undefined)?.lookup(PDFName.of('FontDescriptor')) : f.lookup(PDFName.of('FontDescriptor'));
    const emb = desc instanceof PDFDict && ['FontFile', 'FontFile2', 'FontFile3'].some(n => desc.get(PDFName.of(n)));
    fonts.push({ base, missing: !emb && !STANDARD.test(base) });
  }
  let redact = false;
  const an = p.node.Annots();
  if (an) for (let k = 0; k < an.size(); k++) { const a = an.lookup(k); if (a instanceof PDFDict && a.get(PDFName.of('Subtype'))?.toString() === '/Redact') { redact = true; break; } }
  return { fonts, images: s.images.map(im => ({ pxW: im.pxW, w: im.w })), thin: s.thinStrokes, strokes: s.strokes, redact, text: s.textOps - s.invisibleText - s.whiteText };
}

export async function examine(inp: DoctorInput, progress?: (done: number, of: number) => void): Promise<Finding[]> {
  const { bytes, sizes, pages, sheets, o } = inp;
  const cache = inp.cache ?? doctorCache(), stale = inp.stale ?? (() => false);
  const out: Finding[] = [];
  /* the file is read once while Print Studio is open, not again for each check */
  cache.doc ??= PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  /* (a reading that failed is tried again at the next check) */
  cache.doc.catch(() => { cache.doc = undefined; });
  const doc = await cache.doc;
  const all = doc.getPages();
  // each page's largest printed scale (a page can sit on several sheets: labels, tiles)
  const printed = new Map<number, number>();
  /* (a sheet built before pages were taken out can name a page that is gone: it is passed over, not a failed check) */
  for (const sh of sheets) for (const c of sh.cells) if (sizes[c.i]) printed.set(c.i, Math.max(printed.get(c.i) ?? 0, c.w / sizes[c.i].w));
  const want = [...new Set(pages)];

  // ---- paper: pages bigger than the paper, or turned the other way
  const fitsPaper = o.handling === 'scale' || o.handling === 'engineering';
  if (fitsPaper) {
    const over = sheets.flatMap(sh => sh.cells.filter(c => !c.clip && (c.x < -0.5 || c.y < -0.5 || c.x + c.w > sh.w + 0.5 || c.y + c.h > sh.h + 0.5)).map(c => c.i));
    if (over.length) out.push({ id: 'size', level: 'warn', title: tn(new Set(over).size, '{n} page larger than the paper', '{n} pages larger than the paper'), detail: tn(new Set(over).size, "Page {pages} will be cut off at the paper's edge.", "Pages {pages} will be cut off at the paper's edge.", { pages: list([...new Set(over)]) }), pages: [...new Set(over)], fix: { label: t('Fit to the paper'), apply: x => ({ ...x, handling: 'scale', sizing: 'fit' }) } });
    else out.push({ id: 'size', level: 'ok', title: t('Every page fits the paper'), detail: '' });
    const small = want.filter(i => (printed.get(i) ?? 1) < 0.7);
    if (small.length && o.sizing !== 'custom') out.push({ id: 'small', level: 'note', title: tn(small.length, '{n} page printed below 70%', '{n} pages printed below 70%'), detail: tn(small.length, 'Page {pages} shrinks to fit: small text may be hard to read. Larger paper keeps it full size.', 'Pages {pages} shrink to fit: small text may be hard to read. Larger paper keeps them full size.', { pages: list(small) }), pages: small });
  }
  if (o.orient !== 'auto') {
    const wrong = sheets.flatMap(sh => sh.cells.filter(c => sizes[c.i] && (sizes[c.i].w > sizes[c.i].h) !== (sh.w > sh.h) && o.handling === 'scale').map(c => c.i));
    if (wrong.length) out.push({ id: 'orient', level: 'note', title: tn(new Set(wrong).size, '{n} page turned against the paper', '{n} pages turned against the paper'), detail: tn(new Set(wrong).size, 'Page {pages} prints smaller than it could.', 'Pages {pages} print smaller than they could.', { pages: list([...new Set(wrong)]) }), fix: { label: t('Turn the paper to suit each page'), apply: x => ({ ...x, orient: 'auto' }) } });
  }

  // ---- fonts, pictures and thin lines, read from the file (once a page)
  const fonts = new Set<string>(), missing = new Set<string>();
  const lowPics: number[] = [], softPics: number[] = []; let thin = 0; const thinPages: number[] = [];
  const pending: number[] = [];
  let read = 0;
  for (const i of want) {
    const p = all[i]; if (!p) continue;
    let s = cache.scans.get(i);
    if (!s) {
      s = scanOf(doc, p); cache.scans.set(i, s);
      if (++read % 25 === 0) { await breathe(); if (stale()) return []; }
    }
    const k = printed.get(i) ?? 1;
    for (const im of s.images) {
      if (!im.pxW || !im.w || im.w < 36) continue; /* tiny marks and icons do not matter */
      const dpi = (im.pxW / (im.w * k)) * 72;
      if (dpi < 100) lowPics.push(i); else if (dpi < 150) softPics.push(i);
    }
    if (s.thin) { thin += s.thin; thinPages.push(i); }
    for (const f of s.fonts) { fonts.add(f.base); if (f.missing) missing.add(f.base); }
    // redaction marks not yet applied: the words under them still print
    if (s.redact) pending.push(i);
  }
  out.push(missing.size
    ? { id: 'fonts', level: 'warn', title: tn(missing.size, '{n} font not in the file', '{n} fonts not in the file'), detail: t('{fonts}: the printer gets a stand-in font, so lines may wrap or look different.', { fonts: [...missing].slice(0, 6).join(', ') }) }
    : { id: 'fonts', level: 'ok', title: fonts.size ? t('All fonts are in the file') : t('No fonts to check'), detail: '' });
  const lowU = [...new Set(lowPics)], softU = [...new Set(softPics)].filter(i => !lowU.includes(i));
  if (lowU.length) out.push({ id: 'pictures', level: 'warn', title: tn(lowU.length, 'Blurry pictures on {n} page', 'Blurry pictures on {n} pages'), detail: tn(lowU.length, 'Page {pages}: pictures below 100 pixels an inch at this size print blocky. Printing them smaller helps.', 'Pages {pages}: pictures below 100 pixels an inch at this size print blocky. Printing them smaller helps.', { pages: list(lowU) }), pages: lowU });
  else if (softU.length) out.push({ id: 'pictures', level: 'note', title: tn(softU.length, 'Soft pictures on {n} page', 'Soft pictures on {n} pages'), detail: tn(softU.length, 'Page {pages}: 100 to 150 pixels an inch. Fine for reading, soft for photos.', 'Pages {pages}: 100 to 150 pixels an inch. Fine for reading, soft for photos.', { pages: list(softU) }), pages: softU });
  else out.push({ id: 'pictures', level: 'ok', title: t('Pictures are sharp enough to print'), detail: '' });
  if (thin) out.push({ id: 'thin', level: 'note', title: tn(thin, '{n} very thin line', '{n} very thin lines'), detail: tn(thinPages.length, 'Page {pages}: lines under a quarter point can break up or vanish, most of all on inkjets and when shrunk.', 'Pages {pages}: lines under a quarter point can break up or vanish, most of all on inkjets and when shrunk.', { pages: list(thinPages) }), pages: thinPages });

  out.push(pending.length
    ? { id: 'redact', level: 'warn', title: tn(pending.length, 'Redactions not applied on {n} page', 'Redactions not applied on {n} pages'), detail: tn(pending.length, 'Page {pages} has areas marked for redaction but not removed: what is under them will print. Apply them in Tools ▸ Redact first.', 'Pages {pages} have areas marked for redaction but not removed: what is under them will print. Apply them in Tools ▸ Redact first.', { pages: list(pending) }), pages: pending }
    : { id: 'redact', level: 'ok', title: t('No redactions waiting'), detail: '' });

  if (inp.colored && !o.white) out.push({ id: 'colour', level: 'note', title: t('The pages have a background colour'), detail: t('It prints as ink across every page.'), fix: { label: t('Print on white'), apply: x => ({ ...x, white: true }) } });

  // ---- what each page looks like: blank, dark, ink near the edge, QR codes. Each page is drawn once a document (the
  // settings change where it sits, not how it looks), so only pages not drawn before are opened and drawn.
  const QR_PAGES = 20, qrWant = new Set(want.slice(0, QR_PAGES));
  const todo = want.filter(i => !cache.looks.has(i) || (qrWant.has(i) && !cache.looks.get(i)!.qr));
  if (todo.length) {
    let done = want.length - todo.length;
    await inp.renderer.withDoc(bytes, async (e, d) => {
      for (const i of todo) {
        if (stale()) return;
        let look = cache.looks.get(i);
        if (!look) { const px = await inp.renderer.pixels(e, d, i, 0.25); look = inkOf(px.data, px.width, px.height); cache.looks.set(i, look); }
        if (qrWant.has(i) && !look.qr) {
          // 240 pixels an inch: a QR code's smallest squares are still two or three pixels when they print too small to scan
          const big = await inp.renderer.pixels(e, d, i, 240 / 72);
          look.qr = qrModules(big.data, big.width, big.height);
        }
        progress?.(++done, want.length);
        await breathe();
      }
    });
    if (stale()) return [];
  }
  const blank: number[] = [], darkPages: number[] = [], edge: number[] = [], qrSmall: number[] = [];
  let qrFound = 0;
  for (const i of want) {
    const ink = cache.looks.get(i);
    if (!ink) continue;
    // a page with any visible text, picture or drawn line is never blank, however little ink it has (two short lines on a page
    // stay under the ink measure): WEBSPACES-2
    const sc = cache.scans.get(i), shows = !!sc && (sc.text > 0 || sc.images.length > 0 || (sc.strokes > 0 && !!ink.box));
    if (ink.cover < 0.0015 && !shows) blank.push(i);
    if (ink.dark > 0.45) darkPages.push(i);
    // ink close to the paper's edge where the page prints at full size: printers leave 3 to 6 mm unprinted
    if (ink.box && fitsPaper) for (const sh of sheets) for (const c of sh.cells) {
      if (c.i !== i || c.clip) continue;
      const b = ink.box, gap = 4.2 * MM;
      if (c.x + b.x * c.w < gap || c.y + b.y * c.h < gap || sh.w - (c.x + (b.x + b.w) * c.w) < gap || sh.h - (c.y + (b.y + b.h) * c.h) < gap) { if (!edge.includes(i)) edge.push(i); }
    }
    if (qrWant.has(i)) for (const m of ink.qr ?? []) {
      qrFound++;
      const mm = (m / (240 / 72)) * (printed.get(i) ?? 1) / MM;
      if (mm < 0.5 && !qrSmall.includes(i)) qrSmall.push(i);
    }
  }
  if (blank.length && blank.length < want.length) out.push({ id: 'blank', level: 'note', title: tn(blank.length, '{n} blank page', '{n} blank pages'), detail: o.handling === 'booklet' ? tn(blank.length, 'Page {pages} looks empty. Leaving it out saves paper, but changes how the booklet folds.', 'Pages {pages} look empty. Leaving them out saves paper, but changes how the booklet folds.', { pages: list(blank) }) : tn(blank.length, 'Page {pages} looks empty. Leaving it out saves paper.', 'Pages {pages} look empty. Leaving them out saves paper.', { pages: list(blank) }), pages: blank, fix: { label: blank.length === 1 ? t('Leave it out') : t('Leave them out'), apply: x => ({ ...x, skip: [...new Set([...(x.skip ?? []), ...blank])] }) } });
  /* every page blank (an empty file, a failed export): that is the one to warn about, with nothing to leave out */
  else if (blank.length) out.push({ id: 'blank', level: 'warn', title: tn(blank.length, '{n} blank page', '{n} blank pages'), detail: tn(blank.length, 'Page {pages} looks empty. Leaving it out saves paper.', 'Pages {pages} look empty. Leaving them out saves paper.', { pages: list(blank) }), pages: blank });
  else out.push({ id: 'blank', level: 'ok', title: t('No blank pages'), detail: '' });
  if (darkPages.length) out.push({ id: 'dark', level: 'note', title: tn(darkPages.length, '{n} page mostly dark', '{n} pages mostly dark'), detail: tn(darkPages.length, 'Page {pages} covers most of the paper in ink: slow to print, costly, and the paper may curl.', 'Pages {pages} cover most of the paper in ink: slow to print, costly, and the paper may curl.', { pages: list(darkPages) }), pages: darkPages, fix: { label: t('Use draft quality and grayscale'), apply: x => ({ ...x, quality: 'draft', gray: true }) } });
  if (edge.length) out.push({ id: 'edge', level: 'warn', title: tn(edge.length, '{n} page may be cut at the edge', '{n} pages may be cut at the edge'), detail: tn(edge.length, "Page {pages} has content within 4 mm of the paper's edge, where most printers cannot print.", "Pages {pages} have content within 4 mm of the paper's edge, where most printers cannot print.", { pages: list(edge) }), pages: edge, fix: { label: t('Shrink into the printable area'), apply: x => ({ ...x, sizing: 'fit', margin: Math.max(x.margin ?? 18, 18) }) } });
  else if (fitsPaper) out.push({ id: 'edge', level: 'ok', title: t('Nothing too close to the edge'), detail: '' });
  if (qrFound) out.push(qrSmall.length
    ? { id: 'qr', level: 'warn', title: tn(qrSmall.length, 'QR code too small on {n} page', 'QR code too small on {n} pages'), detail: tn(qrSmall.length, 'Page {pages}: the smallest squares print under 0.5 mm, which phones often cannot read. Print at a larger size.', 'Pages {pages}: the smallest squares print under 0.5 mm, which phones often cannot read. Print at a larger size.', { pages: list(qrSmall) }), pages: qrSmall }
    : { id: 'qr', level: 'ok', title: tn(qrFound, '{n} QR code large enough to scan', '{n} QR codes large enough to scan'), detail: '' });
  /* (the pages checked are the first 20 of those printed, which are the file's first 20 only when printing from page 1) */
  const fromFirst = [...qrWant].every((p, k) => p === k);
  if (want.length > QR_PAGES && qrFound === 0) out.push({ id: 'qr', level: 'note', title: fromFirst ? t('QR codes checked on the first 20 pages') : t('QR codes checked on pages {pages}', { pages: list([...qrWant]) }), detail: t('None found there.') });

  if (o.handling === 'booklet') {
    // every signature holds a multiple of four pages, so only the last one (or the only one) gets blank pages
    const n = pages.length, pad = (4 - (n % 4)) % 4, sig = !!o.signature && n > o.signature * 4;
    out.push(pad ? { id: 'booklet', level: 'note', title: sig ? tn(pad, '{n} blank page added to the last signature', '{n} blank pages added to the last signature') : tn(pad, '{n} blank page added to the booklet', '{n} blank pages added to the booklet'), detail: t('A folded booklet needs a multiple of four pages; {n} pages become {m}.', { n, m: n + pad }) } : { id: 'booklet', level: 'ok', title: t('Page count suits the booklet'), detail: tn(n, '{n} page folds evenly.', '{n} pages fold evenly.') });
  }
  const order: Record<Level, number> = { warn: 0, note: 1, ok: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}
