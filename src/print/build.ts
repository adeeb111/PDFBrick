// The print-ready PDF: every sheet of paper as one page, with the document's pages placed on it as they are (text,
// curves and drawings stay vector, so they print as sharp as the printer can make them), and the marks the studio adds:
// cutting guides, borders, tile names, the poster's assembly guide, lines for notes, headers, footers, a watermark and
// a calibration ruler. The same file is the preview, what goes to the printer, and what "Save as PDF" keeps.
import { PDFDocument, PDFName, StandardFonts, BlendMode, rgb, degrees, pushGraphicsState, popGraphicsState, rectangle, clip, endPath, type PDFFont, type PDFPage, type PDFEmbeddedPage } from 'pdf-lib';
import type { PrintOpts, Sheet, Cell, Paint } from '../app/print-layout';
import { flattenForPrint } from './annots';
import { carryLayers, markLayers } from '../core/carry';
import { refreshFields } from '../core/form-flatten';
import { markColour } from '../ui/marks';

const INK = rgb(0, 0, 0), SOFT = rgb(0.55, 0.55, 0.55), LIGHT = rgb(0.78, 0.78, 0.78);

/** Characters the built-in print font can write; anything else shows as a question mark rather than breaking. */
const plain = (s: string) => s.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
/** Text the built-in font cannot write (Arabic, Chinese, Bengali…) is drawn with the app's own fonts instead. */
const latin = (s: string) => !/[^\x20-\x7E\xA0-\xFF]/.test(s);

/** The document, ready to be placed: form fields always, markups when asked, drawn into the pages. Kept between
 *  previews so turning a setting does not read the whole file again. */
export async function printSource(bytes: Uint8Array, pages: number[], markups: boolean): Promise<PDFDocument> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  await refreshFields(doc);
  flattenForPrint(doc, pages, markups);
  // a page with nothing drawn on it has no content at all, which cannot be placed: it gets an empty one
  for (const p of doc.getPages()) if (!p.node.Contents()) p.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream('')));
  return doc;
}

export interface BuildInfo { name: string; date?: Date }

/** The part of a page that shows, as PDFium (the preview and the layout's page sizes) has it: the crop box cut to the
 *  media box. A crop box reaching past the media box would otherwise scale the page differently from its layout. */
export function shownBox(p: PDFPage) {
  const span = (b: { x: number; y: number; width: number; height: number }) => ({ left: Math.min(b.x, b.x + b.width), right: Math.max(b.x, b.x + b.width), bottom: Math.min(b.y, b.y + b.height), top: Math.max(b.y, b.y + b.height) });
  const m = span(p.getMediaBox()), c = span(p.getCropBox());
  const b = { left: Math.max(m.left, c.left), right: Math.min(m.right, c.right), bottom: Math.max(m.bottom, c.bottom), top: Math.min(m.top, c.top) };
  // a crop box wholly outside the media box shows nothing: PDFium falls back to the media box
  return b.right - b.left > 0 && b.top - b.bottom > 0 ? b : m;
}

/** A page's Rotate as PDFium reads it: whole quarter turns only (45 is upright, 100 is a quarter turn), so the sheet
 *  shows the page turned as the preview and the layout have it. */
export function quarterTurns(angle: number) {
  const q = Math.trunc(angle / 90) % 4;
  return ((q + 4) % 4) * 90;
}

/** A poster sheet's row name: A to Z, then AA, AB… (as spreadsheet columns), so every sheet's name is its own. */
export function rowName(r: number) {
  let s = '';
  for (let n = r + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Marks for the printout, on the page as placed: highlights blend like a highlighter (text stays dark), a cover is
 *  solid black, a box is a red outline. They are on this print copy only; the file is not changed. */
const HIGHLIGHT = { yellow: rgb(1, 0.89, 0.36), green: rgb(0.6, 0.89, 0.55), pink: rgb(1, 0.62, 0.78) };
function paintMark(page: PDFPage, sh: Sheet, c: Cell, m: Paint) {
  const w = m.w * c.w, h = m.h * c.h, x = c.x + m.x * c.w, y = sh.h - (c.y + m.y * c.h) - h;
  if (m.kind === 'cover') page.drawRectangle({ x, y, width: w, height: h, color: rgb(0, 0, 0) });
  else if (m.kind === 'box') page.drawRectangle({ x, y, width: w, height: h, borderColor: rgb(0.8, 0.12, 0.1), borderWidth: 1.5 });
  else page.drawRectangle({ x, y, width: w, height: h, color: HIGHLIGHT[m.kind], blendMode: BlendMode.Multiply });
}

/** Builds the sheets as a PDF. only: just these sheet numbers (the preview builds the one on screen). */
export async function buildPrintPdf(src: PDFDocument, sheets: Sheet[], o: PrintOpts, info: BuildInfo, only?: number[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  out.setTitle(`${info.name} (print layout)`); out.setProducer('PDFBrick'); out.setCreator('PDFBrick Print Studio');
  const list = only ? only.map(k => sheets[k]).filter(Boolean) : sheets;
  /* (a sheet laid out before a page was taken out leaves that place empty) */
  const srcPages = src.getPages(), used = [...new Set(list.flatMap(s => s.cells.map(c => c.i)))].filter(i => srcPages[i]);
  const boxes = used.map(i => shownBox(srcPages[i]));
  markLayers(src, true);
  const embedded = new Map<number, PDFEmbeddedPage>((await out.embedPages(used.map(i => srcPages[i]), boxes)).map((e, k) => [used[k], e]));
  // layers that do not print stay hidden
  carryLayers(src, out, true);
  const rot = new Map(used.map(i => [i, quarterTurns(srcPages[i].getRotation().angle)]));
  const font = await out.embedFont(StandardFonts.Helvetica), bold = await out.embedFont(StandardFonts.HelveticaBold);
  const date = (info.date ?? new Date()).toLocaleDateString();
  // the date is written in this computer's language (Arabic and Bengali digits too), so it counts when a line has it
  const usesDate = /\{date\}/.test(`${o.header ?? ''}${o.footer ?? ''}`);
  const words = [o.header ?? '', o.footer ?? '', o.watermark ?? '', info.name, usesDate ? date : ''].join('');
  const uni = latin(words) ? null : await unicodeWriter(out);
  for (const [k, sh] of list.entries()) {
    const n = only ? only[k] : k;
    const page = out.addPage([sh.w, sh.h]);
    for (const c of sh.cells) {
      const e = embedded.get(c.i), r = rot.get(c.i) ?? 0; if (!e) continue;
      const X = c.x, Y = sh.h - c.y - c.h;
      if (c.clip) page.pushOperators(pushGraphicsState(), rectangle(c.clip.x, sh.h - c.clip.y - c.clip.h, c.clip.w, c.clip.h), clip(), endPath());
      // a page turned in its file (Rotate) is drawn turned, so it sits on the sheet as it shows on screen
      const s = c.w / (r % 180 ? e.height : e.width);
      const [ox, oy] = r === 90 ? [X, Y + c.h] : r === 180 ? [X + c.w, Y + c.h] : r === 270 ? [X + c.w, Y] : [X, Y];
      page.drawPage(e, { x: ox, y: oy, xScale: s, yScale: s, rotate: degrees(-r) });
      for (const m of o.paint ?? []) if (m.i === c.i) paintMark(page, sh, c, m);
      if (c.clip) page.pushOperators(popGraphicsState());
    }
    marks(page, sh, o, font, bold);
    // a booklet's sheets are its printed sides, two to a sheet of paper: {sheet} and {sheets} count paper
    const bk = o.handling === 'booklet';
    await texts(page, sh, o, font, bold, { sheet: bk ? Math.floor(n / 2) + 1 : n + 1, sheets: bk ? Math.ceil(sheets.length / 2) : sheets.length, page: (sh.cells[0]?.i ?? 0) + 1, date, file: info.name }, uni);
  }
  await uni?.stamper.finish();
  // Grayscale shows in the preview and in Save as PDF too, not only in the printer's own setting
  if (o.gray) (await import('../core/gray')).grayPages(out);
  return out.save({ useObjectStreams: true });
}

function marks(page: PDFPage, sh: Sheet, o: PrintOpts, font: PDFFont, bold: PDFFont) {
  const H = sh.h, top = (y: number) => H - y;
  const x = sh.extra;
  // what each cell shows: its clip (a label, a photo, a tile's printable area) or the page itself
  const boxes = sh.cells.map(c => c.clip ?? { x: c.x, y: c.y, w: c.w, h: c.h });
  if (o.borders) for (const b of boxes) page.drawRectangle({ x: b.x, y: top(b.y + b.h), width: b.w, height: b.h, borderColor: SOFT, borderWidth: 0.4 });
  if (o.cutGuides && !x?.tile && !x?.guide) {
    // short corner marks just outside each piece, so a guillotine or scissors can follow them
    const L = 9, gap = 3;
    for (const b of boxes) for (const [cx, cy, dx, dy] of [[b.x, b.y, -1, -1], [b.x + b.w, b.y, 1, -1], [b.x, b.y + b.h, -1, 1], [b.x + b.w, b.y + b.h, 1, 1]] as const) {
      page.drawLine({ start: { x: cx + dx * gap, y: top(cy) }, end: { x: cx + dx * (gap + L), y: top(cy) }, thickness: 0.3, color: INK });
      page.drawLine({ start: { x: cx, y: top(cy + dy * gap) }, end: { x: cx, y: top(cy + dy * (gap + L)) }, thickness: 0.3, color: INK });
    }
  }
  if (o.handling === 'booklet' && o.cutGuides) page.drawLine({ start: { x: sh.w / 2, y: 4 }, end: { x: sh.w / 2, y: 16 }, thickness: 0.4, color: SOFT, dashArray: [2, 2] });
  if (x?.tile) {
    const t = x.tile, c = sh.cells[0], cl = c.clip!, ov = t.ov ?? Math.max(0, o.overlap ?? 18);
    const name = `${rowName(t.row)}${t.col + 1}`;
    // cut along the dashed line on the left and top, then lay the sheet over its neighbour up to that line
    if (o.cutGuides !== false) {
      if (t.col > 0) page.drawLine({ start: { x: cl.x + ov, y: top(cl.y) + 6 }, end: { x: cl.x + ov, y: top(cl.y + cl.h) - 6 }, thickness: 0.4, color: SOFT, dashArray: [4, 3] });
      if (t.row > 0) page.drawLine({ start: { x: cl.x - 6, y: top(cl.y + ov) }, end: { x: cl.x + cl.w + 6, y: top(cl.y + ov) }, thickness: 0.4, color: SOFT, dashArray: [4, 3] });
    }
    if (o.tileLabels !== false) {
      const s = `${name}  ·  row ${t.row + 1} of ${t.rows}, column ${t.col + 1} of ${t.cols}  ·  page ${t.page + 1}${o.cutGuides !== false && (t.col > 0 || t.row > 0) ? '  ·  cut on the dashed line' : ''}`;
      page.drawText(plain(s), { x: cl.x, y: Math.max(4, top(cl.y + cl.h) - 11), size: 7, font, color: SOFT });
    }
  }
  if (x?.guide) {
    const g = x.guide, c = sh.cells[0];
    page.drawText(plain(`Assembly guide: page ${g.page + 1}, ${g.rows} row${g.rows === 1 ? '' : 's'} × ${g.cols} column${g.cols === 1 ? '' : 's'} = ${g.rows * g.cols} sheets`), { x: c.x, y: top(c.y) + 14, size: 11, font: bold, color: INK });
    page.drawRectangle({ x: c.x, y: top(c.y + g.ph), width: g.pw, height: g.ph, borderColor: INK, borderWidth: 0.6 });
    for (const gx of g.xs) page.drawLine({ start: { x: c.x + gx, y: top(c.y) }, end: { x: c.x + gx, y: top(c.y + g.ph) }, thickness: 0.6, color: INK });
    for (const gy of g.ys) page.drawLine({ start: { x: c.x, y: top(c.y + gy) }, end: { x: c.x + g.pw, y: top(c.y + gy) }, thickness: 0.6, color: INK });
    const xb = [0, ...g.xs, g.pw], yb = [0, ...g.ys, g.ph];
    const size = Math.max(8, Math.min(28, Math.min(g.pw / g.cols, g.ph / g.rows) / 3));
    for (let row = 0; row < g.rows; row++) for (let col = 0; col < g.cols; col++) {
      const s = `${rowName(row)}${col + 1}`, w = bold.widthOfTextAtSize(s, size);
      const cx = c.x + (xb[col] + xb[col + 1]) / 2, cy = c.y + (yb[row] + yb[row + 1]) / 2;
      page.drawRectangle({ x: cx - w / 2 - 4, y: top(cy) - size / 2 - 3, width: w + 8, height: size + 4, color: rgb(1, 1, 1), opacity: 0.85 });
      page.drawText(s, { x: cx - w / 2, y: top(cy) - size / 2 + 1, size, font: bold, color: INK });
    }
  }
  for (const r of x?.notes ?? []) for (let y = r.y + 16; y <= r.y + r.h; y += 18) page.drawLine({ start: { x: r.x, y: top(y) }, end: { x: r.x + r.w, y: top(y) }, thickness: 0.4, color: LIGHT });
  for (const s of x?.slide ?? []) page.drawText(String(s.n), { x: s.x, y: top(s.y), size: 7, font, color: SOFT });
  if (o.handling === 'engineering' && o.ruler !== false) ruler(page, sh, font);
}

/** A 10 cm and a 4 inch scale: measured on paper, they show whether the printer printed at exactly the size asked. */
function ruler(page: PDFPage, sh: Sheet, font: PDFFont) {
  const mm = 72 / 25.4, y = 10, x0 = 24;
  const bar = (x: number, len: number, step: number, tall: (k: number) => number, n: number, label: string) => {
    page.drawLine({ start: { x, y }, end: { x: x + len, y }, thickness: 0.5, color: INK });
    for (let k = 0; k <= n; k++) page.drawLine({ start: { x: x + k * step, y }, end: { x: x + k * step, y: y + tall(k) }, thickness: 0.3, color: INK });
    page.drawText(label, { x: x + len + 6, y: y - 1, size: 6.5, font, color: SOFT });
  };
  /* narrow paper gets a shorter one, which says how long it is */
  const cm = [10, 8, 5, 4, 3, 2, 1].find(n => x0 + n * 10 * mm + 6 + font.widthOfTextAtSize(`${n} cm`, 6.5) + 6 <= sh.w);
  if (!cm) return;
  bar(x0, cm * 10 * mm, mm, k => (k % 10 === 0 ? 7 : k % 5 === 0 ? 4.5 : 2.5), cm * 10, `${cm} cm`);
  const x1 = x0 + 100 * mm + 44;
  if (x1 + 4 * 72 + 120 < sh.w) bar(x1, 4 * 72, 9, k => (k % 8 === 0 ? 7 : k % 4 === 0 ? 4.5 : 2.5), 32, '4 in  ·  measure both: if they are off, the printer scaled the page');
}

interface Vars { sheet: number; sheets: number; page: number; date: string; file: string }
const fill = (t: string, v: Vars) => t.replace(/\{(sheet|sheets|page|date|file)\}/g, (_, k: keyof Vars) => String(v[k]));

/** The app's own fonts, for text the built-in font cannot write. can: a font with every one of these letters could be
 *  loaded (if not, the line is written with question marks rather than lost). */
interface Unicode { stamper: import('../tools/_text').Stamper; can: (s: string, bold: boolean) => Promise<boolean> }
async function unicodeWriter(out: PDFDocument): Promise<Unicode> {
  const { Stamper } = await import('../tools/_text');
  return { stamper: new Stamper(out), can: canWrite };
}

/** True when the print can write every letter of this text: the built-in font, or a font here (bundled, or one
 *  installed on the PC in the Windows app) that has them all. A font found by name alone is not enough: a font without
 *  the letters draws nothing at all. */
export async function canWrite(s: string, bold = false): Promise<boolean> {
  if (latin(s)) return true;
  const { faceFor } = await import('../text/fonts');
  const face = await faceFor(s, 'Noto Sans', bold, false).catch(() => null);
  return !!face && [...s].every(ch => { const c = ch.codePointAt(0)!; return c <= 32 || (c >= 0x200B && c <= 0x200F) || face.fk.hasGlyphForCodePoint(c); });
}
const hex = (c: readonly number[]) => `#${c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;

/** The size a header or footer is written at: 8 pt, or what fits the sheet. `at8`: its width at 8 pt. */
export const lineSize = (at8: number, sheet: number) => Math.min(8, (8 * (sheet - 12)) / Math.max(1, at8));
/** The smallest size a header or footer of these sheets is written at (measured as it is drawn). */
export async function smallestLine(sheets: Sheet[], o: PrintOpts, name: string): Promise<number> {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), W = Math.min(...sheets.map(s => s.w));
  let least = 8;
  for (const t of [o.header ?? '', o.footer ?? '']) {
    if (!t.trim()) continue;
    const s = fill(t, { sheet: sheets.length, sheets: sheets.length, page: 1, date: new Date().toLocaleDateString(), file: name }).slice(0, 2000);
    const at8 = latin(s) || !(await canWrite(s)) ? font.widthOfTextAtSize(plain(s), 8) : await (await unicodeWriter(doc)).stamper.width(s, 8);
    least = Math.min(least, lineSize(at8, W));
  }
  return least;
}

async function texts(page: PDFPage, sh: Sheet, o: PrintOpts, font: PDFFont, bold: PDFFont, v: Vars, uni: Unicode | null) {
  const put = async (t: string, top: number) => {
    const s = fill(t, v).slice(0, 2000);
    if (!s.trim()) return;
    // a line longer than the sheet is written smaller, so none of it is cut at the paper's edge (the window says when
    // it is too small to read)
    if (uni && !latin(s) && await uni.can(s, false)) {
      // top: the line's middle, from the sheet's top
      await uni.stamper.draw(page, [{ s, x: sh.w / 2, y: top, size: lineSize(await uni.stamper.width(s, 8), sh.w), color: hex([0.55, 0.55, 0.55]), anchor: 'middle' }]);
      return;
    }
    const p = plain(s), size = lineSize(font.widthOfTextAtSize(p, 8), sh.w), w = font.widthOfTextAtSize(p, size);
    page.drawText(p, { x: Math.max(6, (sh.w - w) / 2), y: sh.h - top - size * 0.35, size, font, color: SOFT });
  };
  if (o.header) await put(o.header, 9.2);
  if (o.footer) await put(o.footer, sh.h - 8.8);
  const wm = o.watermark?.trim();
  if (wm) {
    const s = wm.slice(0, 60), d = Math.hypot(sh.w, sh.h), size2 = Math.min(120, (d * 0.7) / Math.max(1, [...s].length) * 1.6), a = Math.atan2(sh.h, sh.w);
    if (uni && !latin(s) && await uni.can(s, true)) {
      // centred on the sheet, along its diagonal (turned up to the right: the stamper measures down from the top)
      await uni.stamper.draw(page, [{ s, x: sh.w / 2, y: sh.h / 2, size: size2, color: hex(markColour(wm)), anchor: 'middle', rotate: -(a * 180) / Math.PI, opacity: 0.18, bold: true }]);
      return;
    }
    const p = plain(s), w = bold.widthOfTextAtSize(p, size2);
    // centred along the sheet's diagonal
    const cx = sh.w / 2 - (Math.cos(a) * w) / 2 + (Math.sin(a) * size2) / 3, cy = sh.h / 2 - (Math.sin(a) * w) / 2 - (Math.cos(a) * size2) / 3;
    page.drawText(p, { x: cx, y: cy, size: size2, font: bold, color: rgb(...markColour(o.watermark!)), opacity: 0.18, rotate: degrees((a * 180) / Math.PI) });
  }
}
