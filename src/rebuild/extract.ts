// Reads a PDF into a simple document model for Rebuild (Word, PowerPoint, Excel): paragraphs
// with their formatting, tables found from aligned text, and pictures with their positions.
import { PDFDocument, PDFRawStream, PDFName, PDFDict, PDFArray, PDFNumber, PDFString, PDFHexString } from 'pdf-lib';
import type { Renderer, Engine } from '../engine/pdfium';
import type { PdfDocumentObject, PdfTextRun } from '@embedpdf/models';
import { scanPage, stripText } from '../core/content';

/** link: the web or mail address a link on the page over this text goes to */
export interface Span { text: string; size: number; bold: boolean; italic: boolean; color: string; font: string; link?: string }
export interface Para { kind: 'para'; rank?: number; x: number; y: number; w: number; h: number; spans: Span[]; size: number; align: 'left' | 'center' | 'right'; heading: number; list: boolean }
export interface Table { kind: 'table'; rank?: number; x: number; y: number; w: number; h: number; cols: number[]; rows: string[][]; size: number }
export interface Pic { kind: 'pic'; rank?: number; x: number; y: number; w: number; h: number; png?: Uint8Array; jpg?: Uint8Array }
export type Block = Para | Table | Pic;
export interface RPage { w: number; h: number; blocks: Block[]; image?: Uint8Array }
export interface RDoc { pages: RPage[]; bodySize: number }

/** rank orders a page in two columns: what is above them, the left column, the right one, what is below. */
interface Line { y: number; base: number; x: number; x2: number; h: number; size: number; runs: PdfTextRun[]; rank?: number }

const hex = (c: { red: number; green: number; blue: number }) => [c.red, c.green, c.blue].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
const cleanFont = (n: string) => n.replace(/^[A-Z]{6}\+/, '').replace(/[,-](Bold|Italic|BoldItalic|Regular|Oblique|BoldOblique|Semibold|Light|Medium).*$/i, '').replace(/(PSMT|PS|MT)$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').trim() || 'Calibri';

// Symbol-font bullets live in the private-use area; show them as real bullets
const PUA = /[\uF0B7\uF0A7\uF0FC\uF076\uF0D8\uF06C\uF0A8\uF0E0]/g;
// the hyphen PDFium gives for a word broken at a line's end (U+FFFE, or U+0002 in some files), and the soft hyphen: one
// mark, taken out when the lines are joined (exam- / ple is example) and anywhere else
const SOFT = /[\uFFFE\u0002\u00AD]/g;
const unsoft = (t: string) => t.replace(/\u00AD/g, '');

/** Lines in reading order. A page in two columns of running text (a paper, a newsletter) is read down the left
 *  column, then the right, with anything spanning both above or below them: never left and right words interleaved. */
export function toLines(all: PdfTextRun[]): Line[] {
  const runs = all.map(r => ({ ...r, text: r.text.replace(PUA, '•').replace(SOFT, '\u00AD') })).filter(r => unsoft(r.text).trim() || /\u00AD/.test(r.text));
  const cols = twoColumns(runs);
  if (!cols) return groupLines(runs);
  const out: Line[] = [];
  cols.forEach((part, rank) => { for (const l of groupLines(part)) { l.rank = rank; out.push(l); } });
  return out;
}
const x0 = (r: PdfTextRun) => r.rect.origin.x, x1 = (r: PdfTextRun) => r.rect.origin.x + r.rect.size.width, y0 = (r: PdfTextRun) => r.rect.origin.y;
/** Above, left, right and below, when the page is in two columns of running text; null otherwise. */
function twoColumns(runs: PdfTextRun[]): PdfTextRun[][] | null {
  if (runs.length < 20) return null;
  const minX = Math.min(...runs.map(x0)), maxX = Math.max(...runs.map(x1)), W = maxX - minX;
  if (W < 200) return null;
  // the gutter: the line down the middle third that the fewest runs cross
  let best = -1, cross = Infinity;
  for (let x = minX + W * 0.33; x <= minX + W * 0.67; x += 2) { const n = runs.filter(r => x0(r) < x && x1(r) > x).length; if (n < cross) { cross = n; best = x; } }
  const left = runs.filter(r => x1(r) <= best), right = runs.filter(r => x0(r) >= best), spans = runs.filter(r => x0(r) < best && x1(r) > best);
  if (left.length < 8 || right.length < 8) return null;
  const top = Math.max(Math.min(...left.map(y0)), Math.min(...right.map(y0))), bottom = Math.min(Math.max(...left.map(y0)), Math.max(...right.map(y0)));
  // only headings and footers may cross the gutter, above or below the columns; text crossing between them means
  // it is not two columns (a table, a wide picture caption)
  if (spans.some(r => y0(r) > top && y0(r) < bottom)) return null;
  // running text: the lines fill most of each column's width (a table's cells do not)
  const fill = (part: PdfTextRun[], w: number) => { const ls = groupLines(part.filter(r => y0(r) >= top && y0(r) <= bottom)); const ws = ls.map(l => l.x2 - l.x).sort((a, b) => a - b); return ls.length >= 5 && ws[Math.floor(ws.length / 2)] >= w * 0.6; };
  if (!fill(left, best - minX) || !fill(right, maxX - best)) return null;
  const above = (r: PdfTextRun) => y0(r) < top, below = (r: PdfTextRun) => y0(r) > bottom;
  return [
    runs.filter(r => above(r)),
    left.filter(r => !above(r) && !below(r)),
    right.filter(r => !above(r) && !below(r)),
    runs.filter(r => below(r) && !above(r)),
  ];
}

function groupLines(runs: PdfTextRun[]): Line[] {
  const lines: Line[] = [];
  for (const r of runs.filter(r => r.text.trim()).sort((a, b) => a.rect.origin.y - b.rect.origin.y || a.rect.origin.x - b.rect.origin.x)) {
    const y = r.rect.origin.y, h = r.rect.size.height, mid = y + h / 2;
    const l = lines.find(L => Math.abs(L.y + L.h / 2 - mid) < Math.max(L.h, h) * 0.45);
    if (l) { l.runs.push(r); l.x = Math.min(l.x, r.rect.origin.x); l.x2 = Math.max(l.x2, r.rect.origin.x + r.rect.size.width); l.size = Math.max(l.size, r.fontSize); }
    else lines.push({ y, base: y + h, x: r.rect.origin.x, x2: r.rect.origin.x + r.rect.size.width, h, size: r.fontSize, runs: [r] });
  }
  for (const l of lines) l.runs.sort((a, b) => a.rect.origin.x - b.rect.origin.x);
  return lines.sort((a, b) => a.y - b.y);
}

/** Splits a line where the gap between runs is wide: those are table cells. */
function cells(l: Line): { x: number; x2: number; text: string }[] {
  const out: { x: number; x2: number; text: string }[] = [];
  for (const r of l.runs) {
    const last = out[out.length - 1], x = r.rect.origin.x;
    if (last && x - last.x2 < r.fontSize * 1.6) { last.text += (x - last.x2 > r.fontSize * 0.15 && !last.text.endsWith(' ') ? ' ' : '') + r.text; last.x2 = x + r.rect.size.width; }
    else out.push({ x, x2: x + r.rect.size.width, text: r.text });
  }
  return out.map(c => ({ ...c, text: unsoft(c.text).trim() }));
}

export function findTables(lines: Line[]): { tables: Table[]; used: Set<Line> } {
  const used = new Set<Line>(), tables: Table[] = [];
  let i = 0;
  while (i < lines.length) {
    const group: Line[] = [], wraps = new Set<Line>();
    let j = i;
    const near = (l: Line) => !group.length || (l.rank === group[0].rank && l.y - (group[group.length - 1].y + group[group.length - 1].h) < group[group.length - 1].h * 2.2);
    while (j < lines.length && near(lines[j])) {
      const n = cells(lines[j]).length;
      if (n >= 2) { group.push(lines[j]); j++; continue; }
      // a cell's text wrapped onto a line of its own: one cell, starting where a cell of the row above starts, under a
      // column other than the first or with the table going on after it
      const row = [...group].reverse().find(g => !wraps.has(g)), c = cells(lines[j])[0], next = lines[j + 1];
      const k = row && c ? cells(row).findIndex(q => Math.abs(q.x - c.x) < 8) : -1;
      if (n === 1 && k >= 0 && (k > 0 || (next && cells(next).length >= 2 && next.rank === group[0].rank && next.y - (lines[j].y + lines[j].h) < lines[j].h * 2.2))) { group.push(lines[j]); wraps.add(lines[j]); j++; continue; }
      break;
    }
    if (group.length - wraps.size >= 2) {
      // column starts that repeat in many rows
      const xs: number[] = [];
      for (const l of group) for (const c of cells(l)) { if (!xs.some(x => Math.abs(x - c.x) < 8)) xs.push(c.x); }
      // a column filled in only some rows (notes) is still a column; left to right, as the cells are placed by it
      const all = group.flatMap(l => cells(l)), at = (x: number) => all.filter(c => Math.abs(c.x - x) < 8);
      const cols = xs.filter(x => group.filter(l => cells(l).some(c => Math.abs(c.x - x) < 8)).length >= Math.max(2, group.length * 0.25)).sort((a, b) => a - b);
      // a column filled in only a few rows is a column too when its cells sit in the space between the others, clear
      // of every cell of theirs; a start that falls inside another column (a right-aligned number, a long cell) is not
      if (cols.length >= 2) {
        const taken = cols.flatMap(at).map(c => [c.x, c.x2]);
        for (const x of xs.filter(x => !cols.includes(x)).sort((a, b) => a - b)) {
          const mine = at(x);
          if (mine.some(c => taken.some(([a, b]) => c.x < b && c.x2 > a))) continue;
          cols.push(x); taken.push(...mine.map(c => [c.x, c.x2]));
        }
        cols.sort((a, b) => a - b);
      }
      if (cols.length >= 2) {

        // each cell goes to the column it overlaps most (a right-aligned number sits inside its column, wherever it starts)
        const edge = (q: number) => cols[q + 1] ?? Infinity;
        // a wrapped line's text goes on in its cell of the row above
        const rows: string[][] = [];
        for (const l of group) { const r = wraps.has(l) && rows.length ? rows[rows.length - 1] : cols.map(() => ''); for (const c of cells(l)) { let k = 0, best = -Infinity; for (let q = 0; q < cols.length; q++) { const ov = Math.min(c.x2, edge(q) - 1) - Math.max(c.x, cols[q] - 8); if (ov > best) { best = ov; k = q; } } r[k] = r[k] ? `${r[k]} ${c.text}` : c.text; } if (r !== rows[rows.length - 1]) rows.push(r); }
        const x = Math.min(...group.map(l => l.x)), x2 = Math.max(...group.map(l => l.x2));
        const widths = cols.map((c, k) => (cols[k + 1] ?? x2) - c);
        tables.push({ kind: 'table', rank: group[0].rank, x, y: group[0].y, w: x2 - x, h: group[group.length - 1].y + group[group.length - 1].h - group[0].y, cols: widths, rows, size: group[0].size });
        group.forEach(l => used.add(l));
        i = j; continue;
      }
    }
    i++;
  }
  return { tables, used };
}

export function toParas(lines: Line[], pageW: number, body: number): Para[] {
  const paras: Para[] = [];
  let cur: { lines: Line[] } | null = null;
  const flush = () => {
    if (!cur) return;
    const ls = cur.lines, spans: Span[] = [];
    ls.forEach((l, li) => l.runs.forEach((r, ri) => {
      const sp: Span = { text: r.text, link: (r as LinkedRun).link, size: r.fontSize, bold: r.font.weight >= 600 || /bold|black|heavy/i.test(r.font.name), italic: r.font.italic || /italic|oblique/i.test(r.font.name), color: hex(r.color), font: cleanFont(r.font.familyName || r.font.name) };
      const prev = spans[spans.length - 1];
      // a word broken at the line's end (soft hyphen) joins up without its hyphen
      const join = ri === 0 ? (li ? (prev?.text.endsWith('-') || prev?.text.endsWith('\u00AD') ? '' : ' ') : '') : (r.rect.origin.x - (l.runs[ri - 1].rect.origin.x + l.runs[ri - 1].rect.size.width) > r.fontSize * 0.15 ? ' ' : '');
      if (prev && prev.link === sp.link && prev.bold === sp.bold && prev.italic === sp.italic && prev.color === sp.color && Math.abs(prev.size - sp.size) < 0.3 && prev.font === sp.font) prev.text += join + sp.text;
      else { if (prev && join) prev.text += join; spans.push(sp); }
    }));
    for (const sp of spans) sp.text = unsoft(sp.text);
    const x = Math.min(...ls.map(l => l.x)), x2 = Math.max(...ls.map(l => l.x2)), size = ls[0].size;
    const mids = ls.map(l => (l.x + l.x2) / 2), centred = ls.every(l => Math.abs((l.x + l.x2) / 2 - pageW / 2) < pageW * 0.04) && x > pageW * 0.15;
    const right = !centred && ls.length > 1 && ls.every(l => Math.abs(l.x2 - x2) < 3) && ls.some(l => Math.abs(l.x - x) > 10);
    const text = spans.map(s => s.text).join('');
    paras.push({ kind: 'para', rank: ls[0].rank, x, y: ls[0].y, w: x2 - x, h: ls[ls.length - 1].y + ls[ls.length - 1].h - ls[0].y, spans, size, align: centred ? 'center' : right ? 'right' : 'left',
      heading: size >= body * 1.7 ? 1 : size >= body * 1.3 ? 2 : size >= body * 1.12 && spans.every(s => s.bold) && text.length < 120 ? 3 : 0, list: /^\s*([•◦▪●○■\-–*]|\d+[.)]|[a-z]\))\s/.test(text) });
    void mids;
    cur = null;
  };
  for (const l of lines) {
    const prev = cur?.lines[cur.lines.length - 1];
    const sameSize = prev && Math.abs(prev.size - l.size) < 0.6;
    const gap = prev ? l.y - (prev.y + prev.h) : 0;
    const startsList = /^\s*([•◦▪●○■\-–*]|\d+[.)])\s/.test(l.runs[0]?.text ?? '');
    if (prev && prev.rank === l.rank && sameSize && gap < l.h * 0.9 && Math.abs(l.x - Math.min(...cur!.lines.map(q => q.x))) < l.size * 3 && !startsList) cur!.lines.push(l);
    else { flush(); cur = { lines: [l] }; }
  }
  flush();
  // "a. " starts a list item only next to "b. " (or "b. " after "a. "): a paragraph whose first line happens to begin
  // with a word and a full stop ("a. new approach…") is not one
  const letter = paras.map(p => letterItem(p.spans.map(s => s.text).join('')));
  paras.forEach((p, k) => { const me = letter[k]; if (me !== null && (letter[k - 1] === me - 1 || letter[k + 1] === me + 1)) p.list = true; });
  return paras;
}

/** The letter of a lettered item ("a. " is 0, "b. " is 1), or null. "e. g." and "i. e." are not list letters. */
function letterItem(text: string): number | null {
  const m = /^\s*([a-z])\.(?!\s*[a-z]\.)\s/.exec(text);
  return m ? m[1].charCodeAt(0) - 97 : null;
}


export async function extract(r: Renderer, bytes: Uint8Array, opts: { pictures: boolean; pageImages: boolean; dpi?: number }, progress?: (i: number, n: number) => void): Promise<RDoc> {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  // pictures are cut from a rendering of the page without its text, so words over a picture aren't doubled
  const art = opts.pictures ? await stripText(bytes) : bytes;
  // text only (or nothing was stripped): the PDF is opened once, not twice
  const both = <T>(f: (e2: Engine, artDoc: PdfDocumentObject, e: Engine, doc: PdfDocumentObject) => Promise<T>) => art === bytes
    ? r.withDoc(bytes, (e, doc) => f(e, doc, e, doc))
    : r.withDoc(art, (e2, artDoc) => r.withDoc(bytes, (e, doc) => f(e2, artDoc, e, doc)));
  return both(async (e2, artDoc, e, doc) => {
    const pages: RPage[] = [];
    // body text size = the size with the most characters in the whole document (every character counts)
    const freq = new Map<number, number>();
    const perPage: { lines: Line[]; w: number; h: number }[] = [];
    const readers = new Map<string, Promise<import('../text/indic-ocr').Reader>>();
    for (let i = 0; i < doc.pages.length; i++) {
      const pg = doc.pages[i];
      const runs = (await e.getPageTextRuns(doc, pg).toPromise()).runs;
      linkRuns(runs, uriLinks(pdf, i, pg.size.height));
      runs.forEach(q => { const n = q.text.trim().length; if (n) { const k = Math.round(q.fontSize * 2) / 2; freq.set(k, (freq.get(k) ?? 0) + n); } });
      const lines = toLines(runs);
      progress?.(i, doc.pages.length * 2);
      await readBrokenIndic(r, e, doc, i, lines, readers);
      perPage.push({ lines, w: pg.size.width, h: pg.size.height });
    }
    for (const rd of readers.values()) void rd.then(x => x.done()).catch(() => {});
    const body = [...freq].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
    for (let i = 0; i < perPage.length; i++) {
      progress?.(perPage.length + i, perPage.length * 2);
      const { lines, w, h } = perPage[i];
      const { tables, used } = findTables(lines);
      const blocks: Block[] = [...tables, ...toParas(lines.filter(l => !used.has(l)), w, body)];
      const scale = (opts.dpi ?? 150) / 72;
      if (opts.pictures) {
        const scan = scanPage(pdf, pdf.getPage(i));
        // the page is rendered only when a picture has to be cut from it (plain JPEGs are taken as they are), and once
        let full: OffscreenCanvas | null = null;
        const page = async () => { if (!full) { const px = await r.pixels(e2, artDoc, i, scale); full = new OffscreenCanvas(px.width, px.height); full.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0); } return full; };
        for (const im of scan.images) {
          if (im.w < 12 || im.h < 12 || (im.w > w * 0.95 && im.h > h * 0.95 && opts.pageImages)) continue;
          let jpg: Uint8Array | undefined, png: Uint8Array | undefined;
          const obj = im.ref ? pdf.context.lookup(im.ref) : null;
          // a JPEG with a transparency mask would come out with a black box: use the rendered look instead
          if (im.filter === 'DCTDecode' && obj instanceof PDFRawStream && !obj.dict.get(PDFName.of('SMask'))) jpg = obj.contents;
          else png = await crop(await page(), im.x * scale, im.y * scale, im.w * scale, im.h * scale);
          // in a two-column page a picture belongs to the column of the text nearest to it
          const mid = im.x + im.w / 2, near = lines.filter(l => l.rank !== undefined && mid >= l.x && mid <= l.x2).sort((a, b) => Math.abs(a.y - im.y) - Math.abs(b.y - im.y))[0];
          blocks.push({ kind: 'pic', rank: near?.rank, x: im.x, y: im.y, w: im.w, h: im.h, jpg, png });
        }
      }
      // reading order: by column first when the page has two, then top to bottom
      const page: RPage = { w, h, blocks: blocks.sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || a.y - b.y || a.x - b.x) };
      if (opts.pageImages) page.image = await toJpeg(await r.pixels(e, doc, i, scale));
      pages.push(page);
    }
    return { pages, bodySize: body };
  });
}

/** A page whose Bangla (or other Indic) text the PDF stores wrongly: its lines in that script are read by eye, as
 *  they show (text/indic-ocr.ts), each becoming one run of the words read in the first run's look. */
async function readBrokenIndic(r: Renderer, e: Engine, doc: PdfDocumentObject, i: number, lines: Line[], readers: Map<string, Promise<import('../text/indic-ocr').Reader>>) {
  if (typeof document === 'undefined') return;
  const I = await import('../text/indic-ocr');
  /* (pieces apart: a sign at a piece's start shows as at a word's start) */
  const text = (l: Line) => l.runs.map(q => q.text).join(' ');
  if (!I.brokenIndic(lines.map(text))) return;
  const mine = lines.filter(l => I.ocrLangOf(text(l)));
  const lang = I.ocrLangOf(mine.map(text).join(' '));
  if (!mine.length || !lang) return;
  try {
    /* (the page drawn sharp: about 216 dots an inch) */
    const S = 3, px = await r.pixels(e, doc, i, S);
    const c = document.createElement('canvas'); c.width = px.width; c.height = px.height;
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
    /* (one reader for each language, for the whole document) */
    if (!readers.has(lang)) readers.set(lang, I.openReader(lang));
    const read = await (await readers.get(lang)!).read(c, mine.map(l => ({ x: l.x * S, y: l.y * S, w: (l.x2 - l.x) * S, h: l.h * S })), 0);
    mine.forEach((l, k) => {
      if (!read[k]) return;
      const first = l.runs[0];
      l.runs = [{ ...first, text: read[k], rect: { origin: { x: l.x, y: l.y }, size: { width: l.x2 - l.x, height: l.h } } }];
    });
  } catch { /* not read: the text as the PDF stores it */ }
}

type LinkedRun = PdfTextRun & { link?: string };
/** The page's web and mail links: where each is (top-left origin, points) and where it goes. */
function uriLinks(pdf: PDFDocument, i: number, pageH: number): { x0: number; y0: number; x1: number; y1: number; url: string }[] {
  const out: { x0: number; y0: number; x1: number; y1: number; url: string }[] = [];
  try {
    const annots = pdf.getPage(i).node.Annots();
    for (let k = 0; k < (annots?.size() ?? 0); k++) {
      const a = annots!.lookupMaybe(k, PDFDict);
      if (!a || a.get(PDFName.of('Subtype'))?.toString() !== '/Link') continue;
      const act = a.lookupMaybe(PDFName.of('A'), PDFDict), uri = act?.lookup(PDFName.of('URI'));
      const url = uri instanceof PDFString || uri instanceof PDFHexString ? uri.decodeText().trim() : '';
      const rect = a.lookupMaybe(PDFName.of('Rect'), PDFArray)?.asArray().map(n => (n instanceof PDFNumber ? n.asNumber() : NaN));
      if (!/^(https?:|mailto:)/i.test(url) || !rect || rect.length < 4 || rect.some(n => !Number.isFinite(n))) continue;
      out.push({ x0: Math.min(rect[0], rect[2]), x1: Math.max(rect[0], rect[2]), y0: pageH - Math.max(rect[1], rect[3]), y1: pageH - Math.min(rect[1], rect[3]), url });
    }
  } catch { /* a page whose links cannot be read keeps its text, without links */ }
  return out;
}
/** Each run under a link (its middle inside the link's box) carries the link's address. */
function linkRuns(runs: PdfTextRun[], links: { x0: number; y0: number; x1: number; y1: number; url: string }[]) {
  if (!links.length) return;
  for (const r of runs as LinkedRun[]) {
    const mx = r.rect.origin.x + r.rect.size.width / 2, my = r.rect.origin.y + r.rect.size.height / 2;
    const hit = links.find(l => mx >= l.x0 && mx <= l.x1 && my >= l.y0 - 1 && my <= l.y1 + 1);
    if (hit) r.link = hit.url;
  }
}

async function crop(full: OffscreenCanvas, x: number, y: number, w: number, h: number): Promise<Uint8Array> {
  const c = new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  c.getContext('2d')!.drawImage(full, Math.round(x), Math.round(y), c.width, c.height, 0, 0, c.width, c.height);
  return new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
}
async function toJpeg(px: { data: Uint8ClampedArray; width: number; height: number }): Promise<Uint8Array> {
  const c = new OffscreenCanvas(px.width, px.height); c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
  return new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.88 })).arrayBuffer());
}
