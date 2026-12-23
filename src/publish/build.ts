/* Building a book: its chapters brought up to date from open documents, put together (assemble.ts), laid out by
   Write's page engine at the book's own page size and columns, and made into what was asked for. A print PDF gets
   the bleed and crop marks a printer needs (and its trim and bleed boxes set, as PDF/X files have them); a screen PDF
   keeps its links and bookmarks. The index is found, not typed: the book is laid out once, every page's text is read,
   each term's pages are written into the index, and it is laid out again. */
import { visibleBox } from '../core/page-size';
import { PDFDocument, rgb } from 'pdf-lib';
import { controller } from '../app/state';
import { drawings } from '../draw/store';
import { flowFrame, documentOp } from '../office/flow';
import { uid, type DPage } from '../draw/model';
import { assemble, type Assembled, type Words } from './assemble';
import type { Book, Chapter } from './book';

/** Each chapter's text from its document when that document is open now (it may have changed since it was added). */
const titleOf = (id: string) => /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(flowFrame(drawings.allPages(id).get(0))?.html ?? '')?.[1]?.replace(/<[^>]+>/g, '').trim();
/** A chapter's document, when it is open: by its name, and of several with that name the one that starts with the
 *  chapter's title. */
export function docOf(c: Chapter) {
  const same = c.doc ? controller.list().filter(x => x.name === c.doc) : [];
  return same.length > 1 ? same.find(d => flowFrame(drawings.allPages(d.id).get(0))?.html === c.html) ?? same.find(d => titleOf(d.id) === c.title) ?? same[0] : same[0];
}
export function freshChapters(b: Book): { chapters: Chapter[]; updated: number } {
  let updated = 0;
  const chapters = b.chapters.map(c => {
    const d = docOf(c);
    const f = d ? flowFrame(drawings.allPages(d.id).get(0)) : undefined;
    if (!f || (f.html === c.html && JSON.stringify(f.flow?.sources ?? []) === JSON.stringify(c.sources))) return c;
    updated++;
    return { ...c, html: f.html, sources: f.flow?.sources ?? [], notes: f.flow?.notes ?? [], updated: Date.now() };
  });
  return { chapters, updated };
}

/** The book's one long document page: its text frame inside the book's margins, with its sources, notes, sections
 *  and running heads. */
function bookPage(b: Book, a: Assembled): DPage {
  const [l, t, r, bt] = a.margins;
  const first = /^<p data-sect="same" data-sid="([\w-]+)"/.exec(a.html)?.[1];
  return { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], covers: [], frames: [{
    id: uid('TF:'), x: l, y: t, w: b.paper.w - l - r, h: 20, html: a.html,
    flow: { margin: l, sides: [t, r, bt], numbers: false, paper: 'a4', citeStyle: b.style, ...(a.sources.length ? { sources: a.sources } : {}), ...(a.notes.length ? { notes: a.notes } : {}), sects: a.sects,
      /* a book that starts with a chapter (no title page or contents): its first section's heads are the document's own */
      ...(first && a.sects[first]?.hf ? { hf: a.sects[first].hf } : {}), ...(b.front.title || b.front.contents ? { pageFmt: 'lowerRoman' as const } : {}) },
  }] };
}

/** One layout of the book: the PDF and the number each page shows. */
async function layOut(b: Book, a: Assembled): Promise<{ bytes: Uint8Array; labels: string[]; heads: string[] }> {
  const base = await PDFDocument.create(); base.addPage([b.paper.w, b.paper.h]);
  base.setTitle(b.title); if (b.author) base.setAuthor(b.author); base.setCreator('PDFBrick'); base.setProducer('PDFBrick');
  const op = await documentOp(new Map([[0, bookPage(b, a)]]), 'flatten', { w: b.paper.w, h: b.paper.h }, false, b.cols > 1 ? { n: b.cols, gap: 18 } : undefined);
  const bytes = await op.run(await base.save());
  return { bytes, labels: op.pageLabels ?? [], heads: op.headingPages ?? [] };
}

/** Each page's text, read back from the built PDF. */
async function pageTexts(bytes: Uint8Array): Promise<string[]> {
  const { charRunsOf, closeChars } = await import('../engine/text-chars');
  const n = (await PDFDocument.load(bytes, { updateMetadata: false })).getPageCount(), key = `book:${Date.now()}`, out: string[] = [];
  for (let i = 0; i < n; i++) { const runs = await charRunsOf(key, bytes, i).catch(() => null); out.push(runs ? runs.map(r => r.text).join(' ') : ''); }
  closeChars(key);
  return out;
}

/** The pages each term is on (whole words, any case), as the book numbers them; front matter and the index itself left
 *  out. Returned as the index's paragraphs, under a letter for each new first letter. */
export function indexEntries(terms: string[], texts: string[], labels: string[], stopAt: number): { html: string; found: Record<string, string> } {
  const found: Record<string, string> = {};
  const norm = (s: string) => s.replace(/­|-\s+/g, '').replace(/\s+/g, ' ');
  for (const term of terms) {
    const re = new RegExp(`(^|[^\\p{L}\\p{M}\\p{N}])${term.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}(?=$|[^\\p{L}\\p{M}\\p{N}])`, 'iu');
    const pages: string[] = [];
    texts.forEach((tx, i) => { if (i < stopAt && /^\d+$/.test(labels[i] ?? '') && re.test(norm(tx)) && !pages.includes(labels[i])) pages.push(labels[i]); });
    found[term] = ranges(pages.map(Number));
  }
  const sorted = [...terms].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  let letter = '', html = '';
  for (const term of sorted) {
    const l = term.trim()[0]?.toUpperCase() ?? '';
    if (l !== letter) { letter = l; html += `<p data-keep="1" style="font-weight:700;margin:8pt 0 2pt">${esc(l)}</p>`; }
    html += `<p data-keep="1" style="margin:0;padding-left:12pt;text-indent:-12pt">${esc(term)}${found[term] ? `, ${found[term]}` : ''}</p>`;
  }
  return { html, found };
}
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
/** 3, 4, 5, 9 → "3–5, 9"; two in a row stay two ("3, 4"). */
export function ranges(ns: number[]): string {
  const s = [...new Set(ns)].sort((a, b) => a - b), out: string[] = [];
  for (let i = 0; i < s.length;) { let j = i; while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++; out.push(j - i >= 2 ? `${s[i]}–${s[j]}` : j > i ? `${s[i]}, ${s[j]}` : `${s[i]}`); i = j + 1; }
  return out.join(', ');
}

/** The book laid out as a PDF (twice when it has an index, so the index's pages are right). */
export async function buildPdf(b: Book, chapters: Chapter[], w: Words, terms: string[], onStep?: (s: string) => void): Promise<{ bytes: Uint8Array; pages: number; index: Record<string, string> }> {
  onStep?.('layout');
  const withIndex = b.back.index && terms.length > 0;
  /* the first layout has the index with every term and a few numbers each, so it is about its real length */
  const first = assemble(b, chapters, w, withIndex ? indexEntries(terms, [], [], 0).html.replace(/<\/p>/g, ', 00, 000</p>') : '');
  let out = await layOut(b, first), index: Record<string, string> = {};
  if (withIndex) {
    onStep?.('index');
    const texts = await pageTexts(out.bytes), stopAt = out.labels.indexOf(out.heads[out.heads.length - 1] ?? '') >= 0 ? out.labels.lastIndexOf(out.heads[out.heads.length - 1]) : texts.length;
    const ix = indexEntries(terms, texts, out.labels, stopAt);
    index = ix.found;
    out = await layOut(b, assemble(b, chapters, w, ix.html));
  }
  return { bytes: out.bytes, pages: out.labels.length, index };
}

/** Bleed and crop marks around every page: the page grows by the bleed and a margin for the marks; the trim box is
 *  the page as designed and the bleed box the page and its bleed, so a printer's tools know where to cut. */
export async function printMarks(bytes: Uint8Array, bleed: number, marks: boolean): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const slug = marks ? 18 : 0, out = bleed + slug;
  for (const pg of doc.getPages()) {
    // the page as designed is the page as shown (its crop box, not always at 0,0): a page cropped before is not un-cropped
    const { x: x0, y: y0, width: w, height: h } = visibleBox(pg);
    pg.setMediaBox(x0 - out, y0 - out, w + 2 * out, h + 2 * out);
    pg.setCropBox(x0 - out, y0 - out, w + 2 * out, h + 2 * out);
    pg.setBleedBox(x0 - bleed, y0 - bleed, w + 2 * bleed, h + 2 * bleed);
    pg.setTrimBox(x0, y0, w, h);
    if (!marks) continue;
    /* a short line out from each corner, along both edges, starting past the bleed (registration black, hairline) */
    const line = (x1: number, y1: number, x2: number, y2: number) => pg.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.25, color: rgb(0, 0, 0) });
    for (const [x, y, dx, dy] of [[x0, y0, -1, -1], [x0 + w, y0, 1, -1], [x0, y0 + h, -1, 1], [x0 + w, y0 + h, 1, 1]] as const) {
      line(x + dx * (bleed + 2), y, x + dx * out, y);
      line(x, y + dy * (bleed + 2), x, y + dy * out);
    }
  }
  return doc.save();
}
