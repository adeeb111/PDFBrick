// A PDF page's runs in the order they are read: a page in two columns down the left one, then the right (used by Rebuild,
// extract.ts, and by the kit). No window here.
import type { PdfTextRun } from '@embedpdf/models';
import { readingOrder, marginWays, type PageRuns } from '../engine/char-runs';

/** rank orders a page in two columns: what is above them, the left column, the right one, what is below. */
export interface Line { y: number; base: number; x: number; x2: number; h: number; size: number; runs: PdfTextRun[]; rank?: number; /** the baseline, when read letter by letter (a band: Urdu's words slant) */ bl?: number; bl2?: number;
  /** read letter by letter: the line reads right to left */ dir?: boolean }

// Symbol-font bullets live in the private-use area; show them as real bullets
export const PUA = /[\uF0B7\uF0A7\uF0FC\uF076\uF0D8\uF06C\uF0A8\uF0E0]/g;
// the hyphen PDFium gives for a word broken at a line's end (U+FFFE, or U+0002 in some files), and the soft hyphen: one
// mark, taken out when the lines are joined (exam- / ple is example) and anywhere else
const SOFT = /[\uFFFE\u0002\u00AD]/g;
export const unsoft = (t: string) => t.replace(/\u00AD/g, '');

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
/** Above, left, right and below, when the page is in two columns of running text; null otherwise. `many`: also when a
 *  side is in columns itself (a newsletter's three). */
function twoColumns(all: PdfTextRun[], many = false): PdfTextRun[][] | null {
  if (all.length < 20) return null;
  const runs = chunksOf(all), cx0 = (c: Chunk) => c.x0, cx1 = (c: Chunk) => c.x1, cy0 = (c: Chunk) => c.y0;
  const minX = Math.min(...runs.map(cx0)), maxX = Math.max(...runs.map(cx1)), W = maxX - minX;
  if (W < 200) return null;
  // the gutter: the line down the middle third that the fewest runs cross
  let best = -1, cross = Infinity;
  for (let x = minX + W * (many ? 0.22 : 0.33); x <= minX + W * (many ? 0.78 : 0.67); x += 2) { const n = runs.filter(r => cx0(r) < x && cx1(r) > x).length; if (n < cross) { cross = n; best = x; } }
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
  const inner = (part: Chunk[]) => many && !!twoColumns(flat(part.filter(r => cy0(r) >= top && cy0(r) <= bottom)), true);
  if (!(fill(left, best - minX) || inner(left)) || !(fill(right, maxX - best) || inner(right))) return null;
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
export const placed = new WeakMap<PdfTextRun, { gap: number; start: boolean; text: string }>();

/* scripts whose letters join (no space between a word's pieces), and lines mostly right to left */
export const JOINED = /[\u0590-\u08FF\u0900-\u0DFF\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF\uFB1D-\uFDFF\uFE70-\uFEFE]/;
export function rtl(l: { runs: { text: string }[]; dir?: boolean }) {
  if (l.dir !== undefined) return l.dir;
  const t = l.runs.map(r => r.text).join(''), r = (t.match(/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/g) ?? []).length, a = (t.match(/\p{L}/gu) ?? []).length;
  return r > 0 && r * 2 >= a;
}

/** A page's runs part by part in reading order, columns beside columns too (a newsletter's three): each part is read on
 *  its own (text/run-lines.ts linesOf). One part when the page is not in columns. */
export function columnParts(runs: PageRuns, deep = 0): PageRuns[] {
  const cols = deep < 4 ? twoColumns(runs, true) : null;
  if (!cols) return [runs];
  const like = (part: PdfTextRun[]) => Object.assign(part as PageRuns, { rules: runs.rules, across: runs.across });
  return cols.filter(p => p.length).flatMap(p => columnParts(like(p), deep + 1));
}
