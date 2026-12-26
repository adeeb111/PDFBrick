// Reads a PDF into a simple document model for Rebuild (Word, PowerPoint, Excel): paragraphs
// with their formatting, tables found from aligned text, and pictures with their positions.
import { visibleBox } from '../core/page-size';
import { decodePDFRawStream, PDFDocument, PDFRawStream, PDFName, PDFDict, PDFArray, PDFNumber, PDFString, PDFHexString } from 'pdf-lib';
import { destPage } from '../core/carry';
import type { Renderer, Engine } from '../engine/pdfium';
import type { PdfDocumentObject, PdfTextRun } from '@embedpdf/models';
import { readingOrder, marginWays, charRunsOf, closeChars, isBold, shownBox, standsShown } from '../engine/text-chars';
import { scanPage, stripText } from '../core/content';
import { tn } from '../i18n/i18n';

/** link: where a link on the page over this text goes: a web or mail address, or a place in the document itself
 *  (placeLink: a contents page's entries, "see section 3") */
export interface Span { text: string; size: number; bold: boolean; italic: boolean; color: string; font: string; link?: string }
export interface Para { kind: 'para'; rank?: number; x: number; y: number; w: number; h: number; spans: Span[]; size: number; align: 'left' | 'center' | 'right'; heading: number; list: boolean }
/** A piece of a cell's text under a link: the text as it is in the cell, and where the link goes. */
export interface CellLink { text: string; link: string }
/** links: the linked pieces of each cell, row by row as rows (only when some cell has one) */
export interface Table { kind: 'table'; rank?: number; x: number; y: number; w: number; h: number; cols: number[]; rows: string[][]; size: number; links?: CellLink[][][] }

/** A link to a place in the document: a page (from 0) and, when the link says, how far down it (points from the top
 *  of the page as it shows). */
const placeLink = (page: number, y?: number) => `#p${page}${y !== undefined ? `@${Math.round(y)}` : ''}`;
/** The page and place a link made by placeLink goes to; undefined for a web or mail link. */
export function placeOf(link: string | undefined): { page: number; y?: number } | undefined {
  const m = link ? /^#p(\d+)(?:@(-?\d+))?$/.exec(link) : null;
  return m ? { page: Number(m[1]), y: m[2] !== undefined ? Number(m[2]) : undefined } : undefined;
}
/** A cell's text in pieces, each with the link over it, if any. */
export function cellPieces(text: string, links: CellLink[] | undefined): { text: string; link?: string }[] {
  if (!links?.length) return [{ text }];
  const out: { text: string; link?: string }[] = [];
  let at = 0;
  for (const l of links) {
    const k = l.text ? text.indexOf(l.text, at) : -1;
    if (k < 0) continue;
    if (k > at) out.push({ text: text.slice(at, k) });
    out.push({ text: l.text, link: l.link });
    at = k + l.text.length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}
export interface Pic { kind: 'pic'; rank?: number; x: number; y: number; w: number; h: number; png?: Uint8Array; jpg?: Uint8Array }
export type Block = Para | Table | Pic;
export interface RPage { w: number; h: number; blocks: Block[]; image?: Uint8Array }
export interface RDoc { pages: RPage[]; bodySize: number; /** pages (from 1) with words that do not show, which were left out (asked for with seen) */ unseen?: number[] }

/** rank orders a page in two columns: what is above them, the left column, the right one, what is below. */
interface Line { y: number; base: number; x: number; x2: number; h: number; size: number; runs: PdfTextRun[]; rank?: number; /** the baseline, when read letter by letter (a band: Urdu's words slant) */ bl?: number; bl2?: number;
  /** read letter by letter: the line reads right to left */ dir?: boolean }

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
/* a letter, or a cluster of a joined script, on its own */
const tiny = (t: string) => { const n = t.replace(/\s/g, '').length; return n <= 1 || (n <= 3 && JOINED.test(t)); };
type Chunk = { x0: number; x1: number; y0: number; runs: PdfTextRun[] };
/* runs as stretches of text: a run each, or, read letter by letter (Chrome draws Arabic and Tamil a letter or a
   cluster at a time), a line's pieces near one another together */
function chunksOf(runs: PdfTextRun[]): Chunk[] {
  if (!runs.some(r => 'exact' in r)) return runs.map(r => ({ x0: x0(r), x1: x1(r), y0: y0(r), runs: [r] }));
  const out: Chunk[] = [];
  for (const l of groupLines(runs)) {
    let cur: Chunk | null = null;
    for (const r of [...l.runs].sort((a, b) => x0(a) - x0(b))) {
      /* (a column's gap is about a letter wide: only a letter or cluster on its own reaches further) */
      const gap = cur ? x0(r) - cur.x1 : Infinity, small = tiny(r.text) || tiny(cur?.runs.at(-1)?.text ?? 'words');
      if (cur && (gap < r.fontSize * 0.8 || (small && gap < r.fontSize * 1.5))) { cur.runs.push(r); cur.x1 = Math.max(cur.x1, x1(r)); cur.y0 = Math.min(cur.y0, y0(r)); }
      else out.push(cur = { x0: x0(r), x1: x1(r), y0: y0(r), runs: [r] });
    }
  }
  return out;
}
/** Above, left, right and below, when the page is in two columns of running text; null otherwise. */
function twoColumns(all: PdfTextRun[]): PdfTextRun[][] | null {
  if (all.length < 20) return null;
  const runs = chunksOf(all), cx0 = (c: Chunk) => c.x0, cx1 = (c: Chunk) => c.x1, cy0 = (c: Chunk) => c.y0;
  const minX = Math.min(...runs.map(cx0)), maxX = Math.max(...runs.map(cx1)), W = maxX - minX;
  if (W < 200) return null;
  // the gutter: the line down the middle third that the fewest runs cross
  let best = -1, cross = Infinity;
  for (let x = minX + W * 0.33; x <= minX + W * 0.67; x += 2) { const n = runs.filter(r => cx0(r) < x && cx1(r) > x).length; if (n < cross) { cross = n; best = x; } }
  const left = runs.filter(r => cx1(r) <= best), right = runs.filter(r => cx0(r) >= best), spans = runs.filter(r => cx0(r) < best && cx1(r) > best);
  /* (read letter by letter, each side's stretches are its lines: fewer than runs) */
  const least = runs.length < all.length ? 4 : 8;
  if (left.length < least || right.length < least) return null;
  const top = Math.max(Math.min(...left.map(cy0)), Math.min(...right.map(cy0))), bottom = Math.min(Math.max(...left.map(cy0)), Math.max(...right.map(cy0)));
  // only headings and footers may cross the gutter, above or below the columns; text crossing between them means
  // it is not two columns (a table, a wide picture caption)
  if (spans.some(r => cy0(r) > top && cy0(r) < bottom)) return null;
  // running text: the lines fill most of each column's width (a table's cells do not)
  const flat = (cs: Chunk[]) => cs.flatMap(c => c.runs);
  /* (and without a cell's gap inside the line: a table's rows with two cells on each side of the middle are as wide) */
  const gapped = (l: Line) => { const rs = [...l.runs].sort((a, b) => x0(a) - x0(b)); let end = -Infinity; return rs.some(r => { const wide = end > -Infinity && x0(r) - end > l.size * 2; end = Math.max(end, x1(r)); return wide; }); };
  const fill = (part: Chunk[], w: number) => { const ls = groupLines(flat(part.filter(r => cy0(r) >= top && cy0(r) <= bottom))); const ws = ls.map(l => l.x2 - l.x).sort((a, b) => a - b); return ls.length >= 5 && ws[Math.floor(ws.length / 2)] >= w * 0.6 && ls.filter(gapped).length < ls.length * 0.5; };
  if (!fill(left, best - minX) || !fill(right, maxX - best)) return null;
  /* (a column's first or last line a fraction of a point higher or lower than the other's, or in another size on the
     same baseline, is in its column, not above or below both: it would be a paragraph of its own) */
  const tol = (r: Chunk) => r.runs[0].fontSize * 0.5;
  /* (and so are lines that run straight on from its own, set as they are, where the other column starts lower or ends
     sooner: up to the first gap, other size, or line across both) */
  const own = new Set<Chunk>();
  for (const side of [left, right]) for (const up of [true, false]) {
    const inside = side.filter(r => cy0(r) >= top - tol(r) && cy0(r) <= bottom + tol(r)), sizes = new Set(inside.map(r => Math.round(r.runs[0].fontSize)));
    let at = up ? Math.min(...inside.map(cy0)) : Math.max(...inside.map(cy0));
    for (const r of side.filter(r => (up ? cy0(r) < top - tol(r) : cy0(r) > bottom + tol(r))).sort((a, b) => (up ? cy0(b) - cy0(a) : cy0(a) - cy0(b)))) {
      if (Math.abs(cy0(r) - at) > r.runs[0].fontSize * 1.9 || !sizes.has(Math.round(r.runs[0].fontSize)) || spans.some(s => (cy0(s) - at) * (cy0(s) - cy0(r)) <= 0)) break;
      own.add(r); at = cy0(r);
    }
  }
  const above = (r: Chunk) => !own.has(r) && cy0(r) < top - tol(r), below = (r: Chunk) => !own.has(r) && cy0(r) > bottom + tol(r);
  /* (each part in the order the page draws it, as read) */
  const order = new Map(all.map((r, i) => [r, i])), sorted = (cs: Chunk[]) => flat(cs).sort((a, b) => order.get(a)! - order.get(b)!);
  return [
    sorted(runs.filter(r => above(r))),
    sorted(left.filter(r => !above(r) && !below(r))),
    sorted(right.filter(r => !above(r) && !below(r))),
    sorted(runs.filter(r => below(r) && !above(r))),
  ];
}

function groupLines(runs: PdfTextRun[]): Line[] {
  const lines: Line[] = [], exact = runs.some(r => 'exact' in r);
  /* (read letter by letter: in the order the page draws them, which keeps a line's stretches whole) */
  const all = runs.filter(r => r.text.trim());
  for (const r of exact ? all : all.sort((a, b) => a.rect.origin.y - b.rect.origin.y || a.rect.origin.x - b.rect.origin.x)) {
    const y = r.rect.origin.y, h = r.rect.size.height, mid = y + h / 2, bl = (r as { base?: number }).base;
    /* (read letter by letter: by the baseline, so a comma or a mark whose box is lower or higher stays on its line) */
    const tol = r.fontSize * (/[\u0590-\u08FF]/.test(r.text) ? 0.6 : 0.3);
    /* (a smaller piece inside a line's height, off its baseline: an exponent or a footnote mark, in the line) */
    const l = lines.find(L => (bl !== undefined && L.bl !== undefined ? bl > L.bl - tol && bl < (L.bl2 ?? L.bl) + tol && Math.abs(L.size - r.fontSize) < r.fontSize * 0.5 : Math.abs(L.y + L.h / 2 - mid) < Math.max(L.h, h) * 0.45))
      ?? (bl !== undefined ? lines.find(L => L.bl !== undefined && r.fontSize < L.size * 0.85 && mid > L.y - L.size * 0.2 && mid < L.y + L.h + L.size * 0.2) : undefined);
    if (l) {
      l.runs.push(r); l.x = Math.min(l.x, r.rect.origin.x); l.x2 = Math.max(l.x2, r.rect.origin.x + r.rect.size.width); l.size = Math.max(l.size, r.fontSize);
      const top = Math.min(l.y, y); l.h = Math.max(l.y + l.h, y + h) - top; l.y = top;
      if (bl !== undefined && l.bl !== undefined && Math.abs(l.size - r.fontSize) < r.fontSize * 0.5) { l.bl = Math.min(l.bl, bl); l.bl2 = Math.max(l.bl2 ?? bl, bl); }
    }
    else lines.push({ y, base: y + h, x: r.rect.origin.x, x2: r.rect.origin.x + r.rect.size.width, h, size: r.fontSize, runs: [r], bl, bl2: bl });
  }
  /* (in the order they are read: right to left on a line mostly in Arabic, Hebrew or Urdu) */
  /* a line of a smaller size inside another's height, beside it: a mark drawn before its line (a footnote's number) */
  if (exact) {
    const at = new Map(all.map((r, i) => [r, i]));
    for (const s of [...lines]) {
      const host = lines.find(m => m !== s && s.size < m.size * 0.85 && s.y + s.h / 2 > m.y - m.size * 0.2 && s.y + s.h / 2 < m.y + m.h + m.size * 0.2 && Math.max(s.x - m.x2, m.x - s.x2) < m.size);
      if (!host) continue;
      host.runs = [...host.runs, ...s.runs].sort((a, b) => at.get(a)! - at.get(b)!);
      host.x = Math.min(host.x, s.x); host.x2 = Math.max(host.x2, s.x2); const top = Math.min(host.y, s.y); host.h = Math.max(host.y + host.h, s.y + s.h) - top; host.y = top;
      lines.splice(lines.indexOf(s), 1);
    }
  }
  /* (a line mixing both ways reads the way of the margin it keeps) */
  const way = marginWays(lines.map(l => ({ x: l.x, x2: l.x2, size: l.size, text: l.runs.map(r => r.text).join('') })));
  for (const l of lines) {
    if (!exact) { l.runs.sort((a, b) => (rtl(l) ? b.rect.origin.x - a.rect.origin.x : a.rect.origin.x - b.rect.origin.x)); continue; }
    const { order, rtl: dir } = readingOrder(l.runs, way({ x: l.x, x2: l.x2, size: l.size, text: l.runs.map(r => r.text).join('') }));
    l.runs = order.map(o => o.r); l.dir = dir;
    for (const o of order) placed.set(o.r, o);
  }
  return lines.sort((a, b) => a.y - b.y);
}

/* the gap before a piece read letter by letter, in reading order, and whether it starts a stretch */
const placed = new WeakMap<PdfTextRun, { gap: number; start: boolean; text: string }>();

/** Splits a line where the gap between runs is wide: those are table cells. */
/* the page's upright rules, while its tables are found (read letter by letter) */
let rules: { x: number; top: number; bottom: number }[] = [];
/* and its rules drawn across, between the rows */
let flats: { y: number; left: number; right: number }[] = [];
/* the places a table's columns part, found from the space that runs clear down all its rows (a table set tight) */
let cuts: number[] = [];
function cells(l: Line): { x: number; x2: number; text: string; links?: CellLink[] }[] {
  const out: { x: number; x2: number; text: string }[] = [], mid = l.y + l.h / 2;
  /* (a rule drawn between two pieces parts them: a table's column line) */
  const ruled = (a: number, b: number) => rules.some(r => r.x > a - 1 && r.x < b + 1 && r.top <= mid && r.bottom >= mid);
  /* (cells found left to right; read letter by letter, each cell's text then in reading order, an Arabic cell's too) */
  const exact = l.runs.some(r => 'exact' in r);
  const runs = exact ? [...l.runs].sort((a, b) => a.rect.origin.x - b.rect.origin.x) : l.runs;
  const order = new Map(l.runs.map((r, k) => [r, k])), of = new Map<{ x: number; x2: number; text: string }, PdfTextRun[]>();
  /* (a currency sign set apart at the left of its cell, with its minus or bracket, belongs to the amount after it and not
     to the number just before it: Excel's accounting format) */
  const leads = runs.map((r, k) => {
    const next = runs[k + 1], m = /^\s*([-\u2212(]?)\s*\p{Sc}\s*$/u.exec(r.text);
    if (!m || !next || !/^\s*[-\u2212(]?\s*(?:[.,]?\d|$)/.test(next.text)) return false;
    const prev = runs[k - 1]; return !!m[1] || !prev || !/[\d)]\s*$/.test(prev.text) || r.rect.origin.x - (prev.rect.origin.x + prev.rect.size.width) > r.fontSize * 0.4;
  });
  for (const [i, r] of runs.entries()) {
    const last = out[out.length - 1], x = r.rect.origin.x;
    const joined = JOINED.test(last?.text.slice(-1) ?? '') && JOINED.test(r.text.charAt(0)) && (!('spaced' in r) || !!r.spaced);
    /* (read letter by letter, a cell's spaces are in its pieces already: a gap Chrome leaves between two letters'
       boxes ("Cou ntry") is none, unless wide) */
    if (last && !leads[i] && !ruled(last.x2, x) && (leads[i - 1] || (x - last.x2 < r.fontSize * 1.6 && !cuts.some(c => c > last.x2 - 0.5 && c < x + 0.5)))) { last.text += (x - last.x2 > r.fontSize * (exact ? (joined ? 9 : 0.5) : joined ? 0.4 : 0.15) && !last.text.endsWith(' ') && !r.text.startsWith(' ') ? ' ' : '') + r.text; last.x2 = x + r.rect.size.width; of.get(last)!.push(r); }
    else { const c = { x, x2: x + r.rect.size.width, text: r.text }; out.push(c); of.set(c, [r]); }
  }
  /* (a cell's pieces as the line reads them, with the line's own spacing: a Hebrew cell in a left-to-right row too) */
  if (exact) for (const c of out) {
    const ps = of.get(c)!;
    if (ps.length > 1) c.text = [...ps].sort((a, b) => order.get(a)! - order.get(b)!).reduce((t, p, k) => {
      const at = placed.get(p), s = at?.text ?? p.text, gap = at?.gap ?? 0;
      return t + (k && !/\s$/.test(t) && !/^\s/.test(s) && !(JOINED.test(t.slice(-1)) && JOINED.test(s.charAt(0))) && gap > p.fontSize * (at?.start ? 0.15 : 0.3) ? ' ' : '') + s;
    }, '');
  }
  /* (the stretches of a cell's pieces under one link, as the text they make in the cell) */
  return out.map(c => {
    const text = unsoft(c.text).trim(), links: (CellLink & { start: number; end: number })[] = [];
    let at = 0;
    for (const r of of.get(c)! as LinkedRun[]) {
      const s = unsoft(placed.get(r)?.text ?? r.text).trim(), k = s ? text.indexOf(s, at) : -1;
      if (k < 0) continue;
      const last = links[links.length - 1];
      if (r.link && last?.link === r.link && last.end === at) { last.text = text.slice(last.start, k + s.length); last.end = k + s.length; }
      else if (r.link) links.push({ text: s, link: r.link, start: k, end: k + s.length });
      at = k + s.length;
    }
    return { ...c, text, ...(links.length ? { links: links.map(({ text, link }) => ({ text, link })) } : {}) };
  });
}

/* the column lines drawn across a line's middle, left to right */
const ruleXs = (l: Line) => { const mid = l.y + l.h / 2; return [...new Set(rules.filter(r => r.top <= mid && r.bottom >= mid).map(r => Math.round(r.x)))].sort((a, b) => a - b); };

/** The tables among a page's lines. pageRules: the page's upright rules, when given here (else those set while the
 *  page is read). */
export function findTables(lines: Line[], pageRules?: typeof rules, pageFlats?: typeof flats): { tables: Table[]; used: Set<Line> } {
  if (pageRules) rules = pageRules;
  if (pageFlats) flats = pageFlats;
  const used = new Set<Line>(), tables: Table[] = [];
  cuts = [];
  let i = 0;
  while (i < lines.length) {
    const group: Line[] = [], wraps = new Set<Line>();
    let j = i;
    /* (rows far apart are still one table when the same column rule runs down past both) */
    /* (and not across a change in the column lines drawn: two ruled tables one under the other are two) */
    const sameRules = (a: Line, b: Line) => { const p = ruleXs(a), q = ruleXs(b); return !p.length || !q.length || (p.length === q.length && p.every((x, k) => Math.abs(x - q[k]) < 2)); };
    /* (rows set far apart, as Word and web pages space them: one table when they come at an even step, each with its
       cells where the row above has them) */
    const step = (a: Line, b: Line) => (a.bl !== undefined && b.bl !== undefined ? Math.abs(b.bl - a.bl) : b.base - a.base);
    const even = (a: number, b: number) => Math.abs(a - b) < Math.max(a, b) * 0.12;
    const spaced = (p: Line, l: Line) => {
      const d = step(p, l); if (d > l.size * 5 || Math.abs(p.size - l.size) > 0.6 || wraps.has(p) || !stand(group, l)) return false;
      if (group.some((g, k) => k > 0 && !wraps.has(g) && even(step(group[k - 1], g), d))) return true;
      const next = lines[lines.indexOf(l) + 1]; return !!next && next.rank === l.rank && Math.abs(next.size - l.size) < 0.6 && even(step(l, next), d) && stand([...group, l], next);
    };
    const near = (l: Line) => { const p = group[group.length - 1]; return !p || (l.rank === group[0].rank && sameRules(p, l) && (l.y - (p.y + p.h) < p.h * 2.2 || spaced(p, l) || rules.some(r => r.top <= p.y && r.bottom >= l.y + l.h && r.x > Math.min(p.x, l.x) + 4 && r.x < Math.max(p.x2, l.x2) - 4))); };
    while (j < lines.length && near(lines[j])) {
      const n = cells(lines[j]).length;
      if (n >= 2) { group.push(lines[j]); j++; continue; }
      /* (a ruled row's last lines, under those of its other cells: no rule between them) */
      const over = group[group.length - 1], mid = (l: Line) => l.y + l.h / 2, spans = flats.filter(f => f.left < lines[j].x + 2 && f.right > lines[j].x2 - 2);
      if (n === 1 && over && ruleXs(lines[j]).length && spans.some(f => f.y > mid(lines[j])) && !spans.some(f => f.y > mid(over) && f.y < mid(lines[j]))) { group.push(lines[j]); wraps.add(lines[j]); j++; continue; }
      if (n === 1 && group.length && between(group, lines, j, near, wraps)) { group.push(lines[j]); j++; continue; }
      // a cell's text wrapped onto a line of its own: one cell, starting where a cell of the row above starts, under a
      // column other than the first or with the table going on after it, in the table's size (a caption is not)
      const row = [...group].reverse().find(g => !wraps.has(g)), c = cells(lines[j])[0], next = lines[j + 1];
      const k = row && c ? cells(row).findIndex(q => Math.abs(q.x - c.x) < 8) : -1;
      if (n === 1 && k >= 0 && Math.abs(lines[j].size - group[0].size) < 0.6 && (k > 0 || (next && cells(next).length >= 2 && next.rank === group[0].rank && next.y - (lines[j].y + lines[j].h) < lines[j].h * 2.2))) { group.push(lines[j]); wraps.add(lines[j]); j++; continue; }
      break;
    }
    if (group.length - wraps.size >= 2) {
      // column starts that repeat in many rows
      /* (not where the table draws its own column lines: those part it) */
      cuts = group.every(l => ruleXs(l).length) ? [] : clearCuts(group.filter(l => !wraps.has(l)));
      const xs: number[] = [];
      for (const l of group) for (const c of cells(l)) { if (!xs.some(x => Math.abs(x - c.x) < 8)) xs.push(c.x); }
      // a column filled in only some rows (notes) is still a column; left to right, as the cells are placed by it
      const all = group.flatMap(l => cells(l)), at = (x: number) => all.filter(c => Math.abs(c.x - x) < 8);
      const cols = xs.filter(x => group.filter(l => cells(l).some(c => Math.abs(c.x - x) < 8)).length >= Math.max(2, group.length * 0.25)).sort((a, b) => a - b);
      /* (cells set apart by the table's own rules, each placed its own way in its cell (centred, indented): a column per
         space between two rules that holds cells of two rows or more, starting at its leftmost cell) */
      const top = group[0].y, bottom = group[group.length - 1].y + group[group.length - 1].h;
      let byRules = false;
      /* (the column lines drawn down the whole table, or across most of its rows, a cell's sides drawn row by row) */
      const rowXs = group.map(ruleXs), lines = [...new Set([...rules.filter(r => r.top <= top + 2 && r.bottom >= bottom - 2).map(r => Math.round(r.x)), ...rowXs.flat().filter(x => rowXs.filter(xs => xs.some(y => Math.abs(y - x) < 2)).length >= group.length * 0.8)])].sort((a, b) => a - b);
      if ((cols.length < 2 || group.every(l => ruleXs(l).length)) && group.some(l => cells(l).some((c, k, cs) => k > 0 && lines.some(x => x > cs[k - 1].x2 - 1 && x < c.x + 1)))) {
        const slot = (c: { x: number }) => lines.filter(x => x < c.x).length, by = new Map<number, number[]>();
        for (const l of group) for (const k of new Set(cells(l).map(slot))) by.set(k, [...(by.get(k) ?? []), ...cells(l).filter(c => slot(c) === k).map(c => c.x)]);
        const ruled = [...by.entries()].filter(([k]) => group.filter(l => cells(l).some(c => slot(c) === k)).length >= 2).map(([, xs]) => Math.min(...xs));
        if (ruled.length >= 2) { cols.splice(0, cols.length, ...ruled.sort((a, b) => a - b)); byRules = true; }
      }
      // a column filled in only a few rows is a column too when its cells sit in the space between the others, clear
      // of every cell of theirs; a start that falls inside another column (a right-aligned number, a long cell) is not
      if (cols.length >= 2 && !byRules) {
        const taken = cols.flatMap(at).map(c => [c.x, c.x2]);
        for (const x of xs.filter(x => !cols.includes(x)).sort((a, b) => a - b)) {
          const mine = at(x);
          if (mine.some(c => taken.some(([a, b]) => c.x < b && c.x2 > a))) continue;
          cols.push(x); taken.push(...mine.map(c => [c.x, c.x2]));
        }
        cols.sort((a, b) => a - b);
      }
      /* (cells that stand over one another are one column, wherever each starts: right-aligned amounts of 2 and of 6
         digits. Only when no row has two cells in one, which a heading over several columns would give) */
      const apart = byRules ? null : stacks(group.filter(l => !wraps.has(l)).map(cells));
      if (apart && apart.length >= 2) cols.splice(0, cols.length, ...apart);
      /* (a table set tight: its columns are the spaces between the clear places, when those make as many or more) */
      else if (cuts.length && cuts.length + 1 >= cols.length) cols.splice(0, cols.length, Math.min(...all.map(c => c.x)), ...cuts.sort((a, b) => a - b));
      if (cols.length >= 2) {

        // each cell goes to the column it overlaps most (a right-aligned number sits inside its column, wherever it starts)
        const edge = (q: number) => cols[q + 1] ?? Infinity;
        // a wrapped line's text goes on in its cell of the row above
        const rows: string[][] = [], linked: CellLink[][][] = [], row = group.every(l => ruleXs(l).length) ? rowsByRules(group, cols.length) : undefined;
        for (const [n, l] of group.entries()) {
          const r = (row ? n > 0 && row[n] === row[n - 1] : wraps.has(l)) && rows.length ? rows[rows.length - 1] : cols.map(() => ''), rl = r === rows[rows.length - 1] ? linked[linked.length - 1] : cols.map((): CellLink[] => []);
          for (const c of cells(l)) { let k = 0, best = -Infinity; for (let q = 0; q < cols.length; q++) { const ov = Math.min(c.x2, edge(q) - 1) - Math.max(c.x, cols[q] - 8); if (ov > best) { best = ov; k = q; } } r[k] = r[k] ? `${r[k]} ${c.text}` : c.text; if (c.links) rl[k].push(...c.links); }
          if (r !== rows[rows.length - 1]) { rows.push(r); linked.push(rl); }
        }
        /* (a start no cell ended up in is no column: right-aligned numbers of two lengths start at two places, and all
           went to one of them, which then begins at the first) */
        for (let k = cols.length - 1; k >= 0; k--) if (cols.length > 1 && rows.every(r => !r[k])) { if (k + 1 < cols.length) cols[k + 1] = cols[k]; cols.splice(k, 1); for (const r of rows) r.splice(k, 1); for (const r of linked) r.splice(k, 1); }
        /* (not a table when most of its rows end up with all their text in one cell, or its cells hold sentences:
           lines of running text with gaps, where words were taken out) */
        const filled = rows.flat().filter(Boolean), words = filled.reduce((n, c) => n + c.split(/\s+/).length, 0) / Math.max(1, filled.length);
        /* (a list of terms and what they mean is one all the same: short words in the first column, and every row's
           cells starting where the columns start, which words taken out of running text do not do) */
        const full = group.filter(l => !wraps.has(l)), heads = rows.map(r => r[0]).filter(Boolean);
        const glossary = full.length >= 3 && heads.length >= rows.length * 0.9 && heads.reduce((n, c) => n + c.split(/\s+/).length, 0) / heads.length <= 4 && full.every(l => { const c = cells(l); return c.length === cols.length && c.every((q, k) => Math.abs(q.x - cols[k]) < 2); });
        if (!byRules && (rows.filter(r => r.filter(Boolean).length >= 2).length < Math.max(2, rows.length * 0.5) || (words > 8 && rows.length >= 3 && !glossary))) { cuts = []; i++; continue; }
        /* (the table's outer rules, when drawn, are its edges) */
        const gt = group[0].y, gb = group[group.length - 1].y + group[group.length - 1].h, outer = rules.filter(r => r.top <= gt + 2 && r.bottom >= gb - 2), edges = outer.map(r => r.x);
        const tx = Math.min(...group.map(l => l.x)), tx2 = Math.max(...group.map(l => l.x2));
        /* (a rule far to the right is the table's own edge only when it ends with the table: a page border or a
           divider down the whole page is not, and would make the last column as wide as the gap) */
        const own = (r: { top: number; bottom: number }) => r.top >= gt - 40 && r.bottom <= gb + 40;
        const x = Math.min(tx, ...edges.filter(e => e <= tx && e > tx - 60)), x2 = Math.max(tx2, ...outer.filter(r => r.x >= tx2 && (r.x < tx2 + 60 || (own(r) && r.x < tx2 + 400))).map(r => r.x));
        const widths = cols.map((c, k) => (cols[k + 1] ?? x2) - c);
        tables.push({ kind: 'table', rank: group[0].rank, x, y: group[0].y, w: x2 - x, h: group[group.length - 1].y + group[group.length - 1].h - group[0].y, cols: widths, rows, size: group[0].size, ...(linked.some(r => r.some(c => c.length)) ? { links: linked } : {}) });
        group.forEach(l => used.add(l));
        cuts = [];
        i = j; continue;
      }
    }
    cuts = [];
    i++;
  }
  return { tables, used };
}

/** Whether a line's cells stand where the rows above it have theirs: each shares its left edge, its right edge or its
 *  middle with a cell of one of them, or (a row above with fewer) each of the last row's does with one of the line's;
 *  two of them at least. */
function stand(above: Line[], l: Line): boolean {
  const under = (p: { x: number; x2: number }, q: { x: number; x2: number }) => Math.abs(p.x - q.x) < 4 || Math.abs(p.x2 - q.x2) < 4 || Math.abs(p.x + p.x2 - q.x - q.x2) < 8;
  const mine = cells(l), last = cells(above[above.length - 1]), all = above.flatMap(cells), n = last.filter(c => mine.some(m => under(c, m))).length;
  return n >= 2 && (n === last.length || mine.every(c => all.some(m => under(c, m))));
}

/** Which row each line of a table is in, by the rules drawn right across it between its rows: a cell of several lines
 *  is one row wherever the row's other cells stand (Excel sets them at the bottom, level with its last line). Undefined
 *  when no rules part the rows, or a space between two of them holds several rows (rules only under the heading and
 *  over the total). */
function rowsByRules(group: Line[], cols: number): number[] | undefined {
  const x = Math.min(...group.map(l => l.x)), x2 = Math.max(...group.map(l => l.x2)), ys: number[] = [];
  for (const y of [...new Set(flats.map(f => Math.round(f.y)))].sort((a, b) => a - b)) {
    if (ys.length && y - ys[ys.length - 1] < 4) continue;
    /* (drawn in one piece or cell by cell) */
    let to = x;
    for (const f of flats.filter(f => Math.abs(f.y - y) < 1.6).sort((a, b) => a.left - b.left)) if (f.left < to + 3) to = Math.max(to, f.right);
    if (to > x2 - 3) ys.push(y);
  }
  const at = group.map(l => ys.filter(y => y < l.y + l.h / 2).length);
  if (new Set(at).size < 2) return undefined;
  for (const k of new Set(at)) {
    const row = group.filter((_, n) => at[n] === k).map(cells);
    if (row.length < 2) continue;
    /* (more than one line with a cell in every column, or two numbers one above another: more than one row) */
    const width = Math.min(cols, Math.max(...row.map(c => c.length)));
    if (row.filter(c => c.length === width && width > 1).length > 1) return undefined;
    const amounts = row.flat().filter(c => AMOUNT.test(c.text));
    if (amounts.some((a, i) => amounts.some((b, j) => j > i && a.x < b.x2 && b.x < a.x2))) return undefined;
  }
  return at;
}

/** Whether line j, of one cell, is a row of its own in the table: the name of a part ("Revenue", "Costs") at the left,
 *  under a row and over another with the same columns, and not the rest of a cell that ran on. */
function between(group: Line[], lines: Line[], j: number, near: (l: Line) => boolean, wraps: Set<Line>): boolean {
  const l = lines[j], next = lines[j + 1], prev = group[group.length - 1], c = cells(l)[0]; if (!next || !c || wraps.has(prev)) return false;
  const under = cells(next), row = cells(prev), d = next.y - l.y;
  if (under.length < 2 || row.length < 2 || next.rank !== l.rank || Math.abs(l.size - prev.size) > 0.6 || Math.abs(l.size - next.size) > 0.6 || !near(l) || d > l.h * 3.2) return false;
  if (c.x2 > under[1].x || Math.abs(c.x - under[0].x) > l.size * 2 || !row.every((q, k) => (!k && q.x < under[1].x && q.x2 <= under[1].x) || under.some((u, i) => i > 0 && q.x < u.x2 && q.x2 > u.x))) return false;
  const over = row[0].x2 <= under[1].x && row[0].x < under[1].x && !under.slice(1).some(u => row[0].x < u.x2 && row[0].x2 > u.x) ? row[0] : null;
  if (!over) return true;
  /* (the row above has words there too: a cell that ran on is set closer than the rows are, or had no room for its next
     word: as wide as the widest cell of that column) */
  if (l.y - prev.y < d * 0.9) return false;
  let room = 0; for (let k = Math.max(0, j - 60); k < Math.min(lines.length, j + 60); k++) { const q = cells(lines[k]); if (q.length > 1 && Math.abs(q[0].x - over.x) < l.size * 2 && q[0].x2 <= under[1].x) room = Math.max(room, q[0].x2); }
  const word = (c.x2 - c.x) * (c.text.split(/\s/)[0].length / Math.max(1, c.text.length));
  return over.x2 + l.size * 0.25 + word < room;
}
const AMOUNT = /^[-\u2212(]?\s*\p{Sc}?\s*[-\u2212(]?\d[\d.,\s\u00a0']*[%)-]?\s*\p{Sc}?$/u;
/** Where the columns of these rows start, when their cells fall into stacks clear of each other with one cell of a row at
 *  most in each; null when they do not. */
function stacks(rows: { x: number; x2: number; text: string }[][]): number[] | null {
  const out: { x: number; x2: number }[] = [];
  for (const c of rows.flat().sort((a, b) => a.x - b.x)) { const last = out[out.length - 1]; if (last && c.x < last.x2 - 0.5) last.x2 = Math.max(last.x2, c.x2); else out.push({ x: c.x, x2: c.x2 }); }
  const of = (r: typeof rows[number], s: { x: number; x2: number }) => r.filter(c => c.x >= s.x && c.x < s.x2);
  if (!rows.every(r => out.every(s => of(r, s).length < 2))) return null;
  /* (a heading at the left of its column, over amounts at the right of it that never reach under it, is that column's) */
  for (let k = out.length - 2; k >= 0; k--) {
    const head = of(rows[0], out[k])[0], below = rows.flatMap(r => of(r, out[k + 1]));
    if (!head || /\d/.test(head.text) || rows.slice(1).some(r => of(r, out[k]).length) || of(rows[0], out[k + 1]).length || below.length < 2 || !below.every(c => AMOUNT.test(c.text))) continue;
    out.splice(k, 2, { x: out[k].x, x2: out[k + 1].x2 });
  }
  return out.map(s => s.x);
}

/** The places between words where every row of a table is clear (no letters of any row there) and at least two rows
 *  have words on both sides: there the columns part, however close they are set. */
function clearCuts(rows: Line[]): number[] {
  if (rows.length < 3) return [];
  const spans = rows.map(l => l.runs.map(r => [r.rect.origin.x, r.rect.origin.x + r.rect.size.width, r.fontSize] as const).sort((a, b) => a[0] - b[0]));
  const clear = (x: number) => spans.every(s => s.every(([a, b]) => x <= a || x >= b));
  const out: number[] = [];
  for (const s of spans) for (let k = 1; k < s.length; k++) {
    const a = s[k - 1][1], b = s[k][0];
    if (b - a < s[k][2] * 0.25 || out.some(c => c > a - 0.5 && c < b + 0.5)) continue;
    const x = [(a + b) / 2, a + 0.5, b - 0.5].find(clear);
    if (x === undefined) continue;
    /* (the clear space down the rows wider than a word's space: words that line up in every row ("Item 1", "Item 2")
       are not columns) */
    const left = Math.max(...spans.flatMap(t => t.filter(([, e]) => e <= x).map(([, e]) => e))), right = Math.min(...spans.flatMap(t => t.filter(([st]) => st >= x).map(([st]) => st)));
    if (right - left < s[k][2] * 0.4) continue;
    if (spans.filter(t => t.some(([, e]) => e <= x) && t.some(([st]) => st >= x)).length >= Math.max(2, rows.length * 0.6)) out.push(x);
  }
  return out;
}

export function toParas(lines: Line[], pageW: number, body: number): Para[] {
  const paras: Para[] = [];
  let cur: { lines: Line[] } | null = null;
  const flush = () => {
    if (!cur) return;
    const ls = cur.lines, spans: Span[] = [];
    ls.forEach((l, li) => l.runs.forEach((r, ri) => {
      const sp: Span = { text: placed.get(r)?.text ?? r.text, link: (r as LinkedRun).link, size: r.fontSize, bold: 'exact' in r ? isBold(r.font.name, r.font.weight) : r.font.weight >= 600 || /bold|black|heavy/i.test(r.font.name), italic: r.font.italic || /italic|oblique/i.test(r.font.name), color: hex(r.color), font: cleanFont(r.font.familyName || r.font.name) };
      const prev = spans[spans.length - 1];
      // a word broken at the line's end (soft hyphen) joins up without its hyphen
      const before = l.runs[ri - 1], at = placed.get(r), gap = at ? at.gap : before ? (rtl(l) ? before.rect.origin.x - (r.rect.origin.x + r.rect.size.width) : r.rect.origin.x - (before.rect.origin.x + before.rect.size.width)) : 0;
      /* (read letter by letter: the file's spaces are in the text; a space added only at a word's gap in a script written
         with spaces, never between the pieces of a Bangla or Hindi word) */
      const exact = 'exact' in r && before && 'exact' in before, joinedHere = JOINED.test(before?.text.slice(-1) ?? '') && JOINED.test(r.text.charAt(0));
      const cjk = CJK1.test((before?.text.slice(-1) ?? '') + r.text.charAt(0)), own = (r as { spaced?: boolean }).spaced;
      const start = !!at?.start;
      const bt = before ? placed.get(before)?.text ?? before.text : '';
      const inLine = !before || /\s$/.test(bt) || /^\s/.test(sp.text) ? '' : exact ? (!cjk && !/^[.,:;!?،؛۔)\]}%٪‰°]/.test(sp.text) && (!joinedHere || /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFE]/.test(before?.text.slice(-1) ?? '')) && gap > r.fontSize * (joinedHere ? (start ? 0.25 : 0.3) : start ? 0.15 : 0.2) && (!own || start || gap > r.fontSize * 0.3) ? ' ' : '') : gap > r.fontSize * 0.15 ? ' ' : '';
      const join = ri === 0 ? (li ? (prev?.text.endsWith('-') || prev?.text.endsWith('\u00AD') || CJKS.test((prev?.text.slice(-1) ?? '') + r.text.charAt(0)) ? '' : ' ') : '') : inLine;
      /* (one space where two pieces each bring one) */
      if (((prev?.text ?? '') + join).endsWith(' ') && sp.text.startsWith(' ')) sp.text = sp.text.trimStart();
      /* (a space drawn on the far side of a Latin word that touches the next piece of it, in a right-to-left line: "X1"
         as PDFBrick writes it) */
      if (exact && rtl(l) && prev && !join && prev.text.endsWith(' ') && gap < r.fontSize * 0.1 && gap > -r.fontSize * 0.5 && /[A-Za-z0-9] $/.test(prev.text) && /^[A-Za-z0-9]/.test(sp.text)) prev.text = prev.text.trimEnd();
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


export async function extract(r: Renderer, bytes: Uint8Array, opts: { pictures: boolean; pageImages: boolean; /** told before each page (from 0); what it throws stops the reading */ page?: (i: number, n: number) => void; dpi?: number; /** the text is laid over a picture of its page, so it stays where it shows, lying or not */ asShown?: boolean; /** only these pages, from 0, in order; none: all */ only?: number[]; /** a copy of what the pages show: words nobody sees are left out, and what is filled in in a form is in its place */ seen?: boolean }, progress?: (i: number, n: number) => void): Promise<RDoc> {
  const unseen = new Set<number>();
  if (opts.seen) {
    const given = bytes; bytes = await (await import('../secure/clean')).onlySeen(bytes);
    if (bytes !== given) {
      const count = (b: Uint8Array) => r.withDoc(b, async (e, doc) => { const n: number[] = []; for (const i of opts.only ?? doc.pages.map((_, k) => k)) n.push((await e.extractText(doc, [i]).toPromise()).replace(/\s/g, '').length); return n; });
      const was = await count(given), now = await count(bytes);
      was.forEach((n, k) => { if (n > now[k]) unseen.add((opts.only?.[k] ?? k) + 1); });
    }
  }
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
    const perPage: { lines: Line[]; stood?: { rot: number; w: number; h: number }; by: number; w: number; h: number; rules: typeof rules; flats: typeof flats }[] = [];
    const readers = new Map<string, Promise<import('../text/indic-ocr').Reader>>();
    const fileKey = `rebuild:${keyOf(bytes)}`;
    const which = opts.only ?? doc.pages.map((_, i) => i);
    for (const i of which) {
      opts.page?.(which.indexOf(i), which.length);
      const pg = doc.pages[i];
      /* the letters read one by one (text-chars.ts: the file's own spaces, true sizes, no doubled pieces); else the
         page engine's runs */
      /* (lying text is read standing, but where the page's picture goes under it) */
      let runs: PdfTextRun[] & { rules?: typeof rules; across?: typeof flats; stood?: { rot: number; w: number; h: number } } = (await charRunsOf(fileKey, bytes, i, !opts.pageImages && !opts.asShown)) ?? (await e.getPageTextRuns(doc, pg).toPromise()).runs;
      const read = runs;
      runs = upright(runs);
      /* (the links where the runs are: from the shown box's corner, and turned as the runs were) */
      const stood = runs.stood, turn = stood ?? (runs !== read ? (read as { turn?: { rot: number; w: number; h: number } }).turn : undefined);
      if (opts.seen) {
        const kept = await shownRuns(r, e, doc, i, runs, stood ? undefined : turn, !!stood);
        if (kept.length < runs.length) { unseen.add(i + 1); runs = Object.assign(kept, { rules: runs.rules, across: runs.across, stood: runs.stood }); }
        const { answerRuns } = await import('./filled'); let said: PdfTextRun[] = [];
        try { said = answerRuns(pdf, i, runs, turn, !!opts.asShown); } catch { /* a form that cannot be read keeps the page's text */ }
        runs.push(...said);
      }
      linkRuns(runs, uriLinks(pdf, i, turn));
      runs.forEach(q => { const n = q.text.trim().length; if (n) { const k = Math.round(q.fontSize * 2) / 2; freq.set(k, (freq.get(k) ?? 0) + n); } });
      const lines = toLines(runs);
      progress?.(perPage.length, which.length * 2);
      /* how far the page as it shows was turned to stand its text up */
      const by = stood ? (((stood.rot - pdf.getPage(i).getRotation().angle / 90) % 4) + 4) % 4 : 0;
      /* (it looks at the page's picture where the lines are: not where a lying page's were put) */
      if (!by) await readBrokenIndic(r, e, doc, i, lines, readers);
      const up = stood && stood.rot % 2 === 1 ? { w: stood.h, h: stood.w } : stood;
      perPage.push({ lines, stood, by, w: up?.w ?? pg.size.width, h: up?.h ?? pg.size.height, rules: (runs as { rules?: typeof rules }).rules ?? [], flats: runs.across ?? [] });
    }
    for (const rd of readers.values()) void rd.then(x => x.done()).catch(() => {});
    closeChars(fileKey);
    const body = [...freq].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
    for (let k = 0; k < perPage.length; k++) {
      progress?.(perPage.length + k, perPage.length * 2);
      const i = which[k], { lines, stood, by, w, h } = perPage[k];
      rules = perPage[k].rules; flats = perPage[k].flats;
      const { tables, used } = findTables(lines);
      rules = []; flats = [];
      const blocks: Block[] = [...tables, ...toParas(lines.filter(l => !used.has(l)), w, body)];
      const scale = (opts.dpi ?? 150) / 72;
      if (opts.pictures) {
        const scan = scanPage(pdf, pdf.getPage(i));
        /* (on a page whose lying text was read standing, a picture goes where that puts it; listed as the page shows) */
        const side = stood && (stood.rot - by) % 2 ? { w: stood.h, h: stood.w } : stood;
        // the page is rendered only when a picture has to be cut from it (plain JPEGs are taken as they are), and once
        let full: OffscreenCanvas | null = null;
        const page = async () => { if (!full) { const px = await r.pixels(e2, artDoc, i, scale); full = new OffscreenCanvas(px.width, px.height); full.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0); } return full; };
        for (const im of scan.images) {
          if (im.w < 12 || im.h < 12 || (im.w > w * 0.95 && im.h > h * 0.95 && opts.pageImages)) continue;
          let jpg: Uint8Array | undefined, png: Uint8Array | undefined;
          const obj = im.ref ? pdf.context.lookup(im.ref) : null;
          // a JPEG with a transparency mask would come out with a black box: use the rendered look instead
          // and so is one the page turns, mirrors or slants: the file's own bytes lie the other way
          const upright = im.m[0] > 0 && im.m[3] < 0 && Math.abs(im.m[1]) + Math.abs(im.m[2]) < 0.02 * (im.m[0] - im.m[3]);
          if (upright && im.filter === 'DCTDecode' && obj instanceof PDFRawStream && jpegAsIs(obj)) jpg = jpegBytes(obj);
          else png = await crop(await page(), im.x * scale, im.y * scale, im.w * scale, im.h * scale);
          // in a two-column page a picture belongs to the column of the text nearest to it
          const at = by ? shownBox(im, { rot: by, ...side! }) : im, mid = at.x + at.w / 2, near = lines.filter(l => l.rank !== undefined && mid >= l.x && mid <= l.x2).sort((a, b) => Math.abs(a.y - at.y) - Math.abs(b.y - at.y))[0];
          blocks.push({ kind: 'pic', rank: near?.rank, x: at.x, y: at.y, w: im.w, h: im.h, jpg, png });
        }
      }
      // reading order: by column first when the page has two, then top to bottom
      const page: RPage = { w, h, blocks: blocks.sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || a.y - b.y || a.x - b.x) };
      if (opts.pageImages) page.image = await toJpeg(await r.pixels(e, doc, i, scale));
      pages.push(page);
    }
    return { pages, bodySize: body, ...(unseen.size ? { unseen: [...unseen].sort((a, b) => a - b) } : {}) };
  });
}

/** The runs a person sees: not those too small to read, nor white ones where the page as drawn shows nothing (white on
 *  white). Looked at only when the page has white words; not on a page whose lying text was stood up. */
async function shownRuns(r: Renderer, e: Engine, doc: PdfDocumentObject, i: number, runs: PdfTextRun[], turn: { rot: number; w: number; h: number } | undefined, stood: boolean): Promise<PdfTextRun[]> {
  const white = (q: PdfTextRun) => Math.min(q.color.red, q.color.green, q.color.blue) >= 245, big = runs.filter(q => q.rect.size.height >= 2 || q.fontSize >= 2 || !q.text.trim());
  if (stood || !big.some(q => white(q) && q.text.trim())) return big;
  const S = 2, px = await r.pixels(e, doc, i, S);
  return big.filter(q => {
    if (!white(q) || !q.text.trim()) return true;
    const raw = { x: q.rect.origin.x, y: q.rect.origin.y, w: q.rect.size.width, h: q.rect.size.height }, b = turn ? shownBox(raw, turn) : raw;
    let low = 255, high = 0;
    for (let y = Math.max(0, Math.floor(b.y * S)); y < Math.min(px.height, (b.y + b.h) * S); y++) for (let x = Math.max(0, Math.floor(b.x * S)); x < Math.min(px.width, (b.x + b.w) * S); x++) {
      const k = (y * px.width + x) * 4, v = (px.data[k] * 3 + px.data[k + 1] * 6 + px.data[k + 2]) / 10; if (v < low) low = v; if (v > high) high = v;
    }
    return high - low > 12;
  });
}

/** One line for the person when words that do not show were left out, or ''. */
export const unseenSaid = (d: RDoc) => (d.unseen?.length ? tn(d.unseen.length, 'Words that do not show on page {pages} were left out.', 'Words that do not show on pages {pages} were left out.', { pages: `${d.unseen.slice(0, 8).join(', ')}${d.unseen.length > 8 ? '…' : ''}` }) : '');

/** A turned page's runs where they show, when its words stand upright only as it is shown (a landscape page made by
 *  turning a portrait one, its text drawn turned: read unturned, each line stood on end and the lines came in the
 *  wrong order; or upside down, the last line first; text-chars.ts standsShown). The page's upright rules are not its
 *  columns' lines there. Words that stand upright unturned (a page turned in a viewer) are read as they are. */
function upright<T extends PdfTextRun[] & { rules?: typeof rules; turn?: { rot: number; w: number; h: number } }>(runs: T): T {
  const turn = runs.turn;
  if (!turn || !standsShown(runs)) return runs;
  return Object.assign(runs.map(r => { const b = shownBox({ x: r.rect.origin.x, y: r.rect.origin.y, w: r.rect.size.width, h: r.rect.size.height }, turn); return { ...r, base: undefined, rect: { origin: { x: b.x, y: b.y }, size: { width: b.w, height: b.h } } }; }), { rules: [] }) as unknown as T;
}

/** A page's text that the PDF stores wrongly: an Indic page written in drawing order is put in reading order
 *  (text/repair.ts); lines still wrong (an Indic page whose letters the file gives wrongly, as Word does with Vrinda,
 *  or letters it cannot name) are read by eye, as they show (text/indic-ocr.ts), each becoming one run of the words
 *  read in the first run's look. */
async function readBrokenIndic(r: Renderer, e: Engine, doc: PdfDocumentObject, i: number, lines: Line[], readers: Map<string, Promise<import('../text/indic-ocr').Reader>>) {
  const R = await import('../text/repair');
  /* (the engine's pieces apart: a sign at a piece's start shows as at a word's start; read letter by letter, the
     pieces are the text's own) */
  const text = (l: Line) => l.runs.map(q => q.text).join(l.runs.some(q => 'exact' in q) ? '' : ' ');
  /* (mended line by line: a line whose pieces change is one piece in the first one's look, a sign can move past a
     piece's end) */
  const m = R.inReadingOrder(lines.map(text)), mended = m?.lines, left = new Set(m?.left ?? []);
  if (mended) lines.forEach((l, k) => {
    if (mended[k] === text(l)) return;
    if (l.runs.length === 1) { l.runs[0].text = mended[k]; const at = placed.get(l.runs[0]); if (at) at.text = mended[k]; return; }
    /* (a line with a wide gap, a table's row: each piece mended by itself, its cells kept apart) */
    const xs = [...l.runs].sort((a, b) => a.rect.origin.x - b.rect.origin.x);
    if (xs.some((r, j) => j && r.rect.origin.x - (xs[j - 1].rect.origin.x + xs[j - 1].rect.size.width) > r.fontSize)) {
      for (const q of l.runs) { q.text = R.readingOrderOf(q.text); const at = placed.get(q); if (at) at.text = R.readingOrderOf(at.text); }
      return;
    }
    const first = l.runs[0];
    l.runs = [{ ...first, text: mended[k], rect: { origin: { x: l.x, y: l.y }, size: { width: l.x2 - l.x, height: l.h } } }];
  });
  if (typeof document === 'undefined') return;
  const I = await import('../text/indic-ocr');
  const broken = I.brokenIndic(lines.filter((_, k) => !left.has(k)).map(text)), unmapped = (l: Line) => l.runs.reduce((n, q) => n + ((q as { unmapped?: number }).unmapped ?? 0), 0);
  const whole = lines.map(text).join('\n');
  const want = lines.map(l => {
    const lang = I.ocrLangOf(text(l), whole);
    return lang && ((broken && /[\u0900-\u0DFF]/.test(text(l))) || left.has(lines.indexOf(l)) || R.needsEye(text(l), unmapped(l))) ? lang : null;
  });
  const langs = [...new Set(want.filter((x): x is string => !!x))];
  if (!langs.length) return;
  try {
    /* (the page drawn sharp, its letters as high as each language's reader reads best; once for each sharpness) */
    const drawn = new Map<number, HTMLCanvasElement>();
    for (const lang of langs) {
      const mine = lines.filter((_, k) => want[k] === lang), hs = mine.map(l => l.h).sort((a, b) => a - b);
      const S = Math.round(Math.max(lang.startsWith('pan') ? 0.5 : 1.5, Math.min(4, I.letterPx(lang) / Math.max(1, hs[Math.floor(hs.length / 2)]))) * 2) / 2;
      if (!drawn.has(S)) {
        const px = await r.pixels(e, doc, i, S), cv = document.createElement('canvas'); cv.width = px.width; cv.height = px.height;
        cv.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
        drawn.set(S, cv);
      }
      /* (only the part of the page these lines are in: a page with four scripts is not read four times whole) */
      const page = drawn.get(S)!, pad = 4 * S;
      const x0 = Math.max(0, Math.min(...mine.map(l => l.x)) * S - pad), y0 = Math.max(0, Math.min(...mine.map(l => l.y)) * S - pad);
      const x1 = Math.min(page.width, Math.max(...mine.map(l => l.x2)) * S + pad), y1 = Math.min(page.height, Math.max(...mine.map(l => l.y + l.h)) * S + pad);
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(x1 - x0)); c.height = Math.max(1, Math.round(y1 - y0));
      c.getContext('2d')!.drawImage(page, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
      /* (one reader for each language, kept warm across documents) */
      if (!readers.has(lang)) readers.set(lang, Promise.resolve(I.sharedReader(lang)));
      const read = await (await readers.get(lang)!).read(c, mine.map(l => ({ x: l.x * S - x0, y: l.y * S - y0, w: (l.x2 - l.x) * S, h: l.h * S })), 0);
      mine.forEach((l, k) => {
        if (!read[k]) return;
        const first = l.runs[0];
        l.runs = [{ ...first, text: read[k], rect: { origin: { x: l.x, y: l.y }, size: { width: l.x2 - l.x, height: l.h } } }];
      });
    }
  } catch { /* not read: the text as the PDF stores it */ }
}

/* scripts whose letters join (no space between a word's pieces), and lines mostly right to left */
/* Chinese and Japanese: no space between lines or pieces (both ends in it) or at either end of a gap (one end) */
const CJKS = /^[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]{2}$/u, CJK1 = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
const JOINED = /[\u0590-\u08FF\u0900-\u0DFF\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF\uFB1D-\uFDFF\uFE70-\uFEFE]/;
function rtl(l: { runs: { text: string }[]; dir?: boolean }) {
  if (l.dir !== undefined) return l.dir;
  const t = l.runs.map(r => r.text).join(''), r = (t.match(/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/g) ?? []).length, a = (t.match(/\p{L}/gu) ?? []).length;
  return r > 0 && r * 2 >= a;
}

/* a name for a file's bytes, the same while they are the same bytes */
const keys = new WeakMap<Uint8Array, number>();
let nextKey = 0;
const keyOf = (b: Uint8Array) => { let k = keys.get(b); if (k === undefined) { k = ++nextKey; keys.set(b, k); } return k; };

/** Whether a JPEG's own bytes show it as the page does: not with a soft or colour-key mask (it would come out with a
 *  box round it) and not stored inverted (/Decode), which Word and PowerPoint do not know. */
/** A JPEG's own bytes: one stored behind other filters too (ASCII85, Flate) is unwrapped first. */
export const jpegBytes = (o: PDFRawStream): Uint8Array => {
  const f = o.dict.lookup(PDFName.of('Filter')); if (!(f instanceof PDFArray) || f.size() < 2) return o.contents;
  const d = o.dict.clone(o.dict.context); d.set(PDFName.of('Filter'), o.dict.context.obj(f.asArray().slice(0, -1))); d.delete(PDFName.of('DecodeParms'));
  return decodePDFRawStream(PDFRawStream.of(d, o.contents)).decode();
};
export const jpegAsIs = (o: PDFRawStream) => !['SMask', 'Mask', 'Decode'].some(k => o.dict.get(PDFName.of(k)));
type LinkedRun = PdfTextRun & { link?: string };
/** A destination's page and place down it (points from the top of the page as it shows; not given on a turned page,
 *  nor when the destination does not say: /XYZ left top zoom, /FitH top, /FitBH top or /FitR left bottom right top),
 *  in any of its forms (core/carry.ts: a page reference or number, a name, a dictionary holding one). */
function destOf(pdf: PDFDocument, d: unknown): { page: number; y?: number } | undefined {
  const at = destPage(pdf, d);
  if (!at) return undefined;
  const kind = String(at.view[0]), k = { '/XYZ': 2, '/FitH': 1, '/FitBH': 1, '/FitR': 4 }[kind], top = k !== undefined ? at.view[k] : undefined;
  const pg = pdf.getPage(at.page);
  if (!(top instanceof PDFNumber) || pg.getRotation().angle % 360) return { page: at.page };
  const box = visibleBox(pg);
  return { page: at.page, y: Math.max(0, box.y + box.height - top.asNumber()) };
}

/** The page's links: where each is (points, from the top left of the shown box: the CropBox within the MediaBox, as
 *  the page's letters are read) and where it goes: a web or mail address, or a place in the document (placeLink),
 *  from a GoTo action or the link's own /Dest. On a page whose runs were taken where they show (turn), the links are
 *  turned the same way. */
function uriLinks(pdf: PDFDocument, i: number, turn?: { rot: number; w: number; h: number }): { x0: number; y0: number; x1: number; y1: number; url: string }[] {
  const out: { x0: number; y0: number; x1: number; y1: number; url: string }[] = [];
  try {
    const page = pdf.getPage(i), box = visibleBox(page), left = box.x, top = box.y + box.height;
    const annots = page.node.Annots();
    for (let k = 0; k < (annots?.size() ?? 0); k++) {
      const a = annots!.lookupMaybe(k, PDFDict);
      if (!a || a.get(PDFName.of('Subtype'))?.toString() !== '/Link') continue;
      const act = a.lookupMaybe(PDFName.of('A'), PDFDict), uri = act?.lookup(PDFName.of('URI'));
      let url = uri instanceof PDFString || uri instanceof PDFHexString ? uri.decodeText().trim() : '';
      if (!/^(https?:|mailto:)/i.test(url)) {
        /* (a link to a place in the document: its action's destination, or its own) */
        const to = act ? (String(act.get(PDFName.of('S'))) === '/GoTo' ? destOf(pdf, act.get(PDFName.of('D'))) : undefined) : destOf(pdf, a.get(PDFName.of('Dest')));
        url = to ? placeLink(to.page, to.y) : '';
      }
      const rect = a.lookupMaybe(PDFName.of('Rect'), PDFArray)?.asArray().map(n => (n instanceof PDFNumber ? n.asNumber() : NaN));
      if (!url || !rect || rect.length < 4 || rect.some(n => !Number.isFinite(n))) continue;
      const x0 = Math.min(rect[0], rect[2]) - left, x1 = Math.max(rect[0], rect[2]) - left, y0 = top - Math.max(rect[1], rect[3]), y1 = top - Math.min(rect[1], rect[3]);
      if (!turn) { out.push({ x0, x1, y0, y1, url }); continue; }
      const b = shownBox({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, turn);
      out.push({ x0: b.x, x1: b.x + b.w, y0: b.y, y1: b.y + b.h, url });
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
