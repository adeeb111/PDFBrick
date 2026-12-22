/* A chart's numbers read back from how it is drawn: the bars (filled boxes standing on one line) and lines (a stroke
   through three points or more) on a page, set against the value axis's own numbers (two ticks or more, on a straight
   scale) and the category names under them. Every value is an estimate from the drawing, and said to be one. Only
   charts drawn as shapes: a scanned chart, a pie, a log scale, stacked bars and drawings inside reused parts (form
   XObjects) are not read, and the reason is said. Rules only, on this PC. */
import { dotDecimals, dotGroups } from './amount';
import type { PDFDocument, PDFPage } from 'pdf-lib';
import { tokens, type M } from '../core/content';
import { readAmount } from '../library/money';
import { shownBox, standsShown, type PageRuns } from '../engine/text-chars';

export type Box = { x: number; y: number; w: number; h: number };
export interface Shape { kind: 'box' | 'line'; color: string; box?: Box; pts?: { x: number; y: number }[] }
/** A word on the page, in the same space as the shapes (points, y up from the page's bottom). */
export interface Word { text: string; x: number; y: number; w: number; h: number }
export interface Series { name: string; color: string; values: (number | null)[] }
type Doubt = 'names' | 'legend' | 'curve';
export interface ChartRead {
  ok: true; kind: 'bars' | 'hbars' | 'lines'; categories: string[]; series: Series[];
  /** the axis was read (values are in its units) or not (values are shares of the tallest, in %) */ scaled: boolean;
  /** how far a value may be off from how precisely it is drawn (half a point on the axis, in its units): not whether the
   *  chart was read right, which `unsure` and the person's own look at it are for */ within?: number;
  /** what the reading is less sure of: categories without a name, several series without a legend, a line with many more
   *  points than names (a smoothed one), read once at each name */ unsure: Doubt[];
}
export type ChartResult = ChartRead | { ok: false; why: 'none' | 'stacked' | 'scale' | 'forms' | 'many' | 'busy' };

const mul = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const ap = (m: M, x: number, y: number) => ({ x: x * m[0] + y * m[2] + m[4], y: x * m[1] + y * m[3] + m[5] });
const hex = (r: number, g: number, b: number) => `#${[r, g, b].map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
const cmyk = (c: number, m: number, y: number, k: number) => hex((1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k));

/** The filled boxes and stroked lines a page's content draws, in page space. `forms`: it draws reused parts too. */
export function shapesOfContent(src: string, base: M = [1, 0, 0, 1, 0, 0]): { shapes: Shape[]; forms: boolean } {
  const shapes: Shape[] = [], stack: { m: M; fill: string; stroke: string; fillIn: string; strokeIn: string }[] = [];
  let m = base, fill = '#000000', stroke = '#000000', nums: number[] = [], forms = false;
  /* the colour spaces in use (cs, CS), and the name read last: a space's or a pattern's */
  let fillIn = '', strokeIn = '', name = '';
  /* a colour set with sc or scn: by how many numbers it has, as the space says what they mean only by its name. A named
     space's single number is a tint of an ink, not a grey, and a pattern has a name only: each is told apart as itself */
  const colour = (n: number[], space: string, was: string) => (name ? `pattern:${name}` : n.length === 3 ? hex(n[0], n[1], n[2]) : n.length === 4 ? cmyk(n[0], n[1], n[2], n[3])
    : n.length === 1 ? (/^(DeviceGray|G)$/.test(space) ? hex(n[0], n[0], n[0]) : `ink:${space}:${n[0]}`) : was);
  let path: { x: number; y: number }[][] = [], cur: { x: number; y: number }[] = [], boxes: Box[] = [];
  const end = () => { if (cur.length) path.push(cur); cur = []; };
  const clear = () => { path = []; cur = []; boxes = []; };
  for (const k of tokens(src)) {
    if (k.t === 'num') { nums.push(k.v); continue; }
    if (k.t === 'name') { name = k.v; continue; }
    if (k.t !== 'op') { nums = []; name = ''; continue; }
    const n = nums; nums = [];
    switch (k.v) {
      case 'q': stack.push({ m, fill, stroke, fillIn, strokeIn }); break;
      case 'Q': { const s = stack.pop(); if (s) ({ m, fill, stroke, fillIn, strokeIn } = s); break; }
      case 'cm': if (n.length >= 6) m = mul(n.slice(-6) as M, m); break;
      case 'rg': if (n.length >= 3) fill = hex(n[0], n[1], n[2]); break;
      case 'RG': if (n.length >= 3) stroke = hex(n[0], n[1], n[2]); break;
      case 'g': if (n.length) fill = hex(n[0], n[0], n[0]); break;
      case 'G': if (n.length) stroke = hex(n[0], n[0], n[0]); break;
      case 'k': if (n.length >= 4) fill = cmyk(n[0], n[1], n[2], n[3]); break;
      case 'K': if (n.length >= 4) stroke = cmyk(n[0], n[1], n[2], n[3]); break;
      case 'cs': fillIn = name; fill = '#000000'; break;
      case 'CS': strokeIn = name; stroke = '#000000'; break;
      case 'sc': case 'scn': fill = colour(n, fillIn, fill); break;
      case 'SC': case 'SCN': stroke = colour(n, strokeIn, stroke); break;
      case 'm': end(); if (n.length >= 2) cur = [ap(m, n[0], n[1])]; break;
      case 'l': if (n.length >= 2) cur.push(ap(m, n[0], n[1])); break;
      case 'c': if (n.length >= 6) cur.push(ap(m, n[4], n[5])); break;
      case 'v': case 'y': if (n.length >= 4) cur.push(ap(m, n[2], n[3])); break;
      case 'h': if (cur.length) cur.push(cur[0]); break;
      case 're': if (n.length >= 4) {
        end();
        const c = [ap(m, n[0], n[1]), ap(m, n[0] + n[2], n[1] + n[3])];
        boxes.push({ x: Math.min(c[0].x, c[1].x), y: Math.min(c[0].y, c[1].y), w: Math.abs(c[1].x - c[0].x), h: Math.abs(c[1].y - c[0].y) });
      } break;
      case 'Do': forms = true; break;
      case 'f': case 'F': case 'f*': case 'B': case 'B*': case 'b': case 'b*': {
        end();
        for (const b of boxes) shapes.push({ kind: 'box', color: fill, box: b });
        /* a closed path of four corners drawn as lines is a box too (some makers draw bars that way) */
        for (const p of path) {
          const xs = p.map(q => q.x), ys = p.map(q => q.y), dx = new Set(xs.map(x => Math.round(x * 10))), dy = new Set(ys.map(y => Math.round(y * 10)));
          if (p.length >= 4 && p.length <= 6 && dx.size === 2 && dy.size === 2) shapes.push({ kind: 'box', color: fill, box: { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) } });
        }
        if (k.v.startsWith('B') || k.v.startsWith('b')) for (const p of path) if (p.length >= 3) shapes.push({ kind: 'line', color: stroke, pts: p });
        clear(); break;
      }
      case 'S': case 's': end(); for (const p of path) if (p.length >= 2) shapes.push({ kind: 'line', color: stroke, pts: p }); clear(); break;
      case 'n': clear(); break;
    }
    name = '';
  }
  return { shapes, forms };
}

/** The corner a page shows from (its crop box, kept inside the media box as readers do). A page's words are read from
 *  there, so its shapes must be too: counted from 0,0, a cropped page's bars were read against ticks beside them. */
const corner = (page: PDFPage) => { const c = page.getCropBox(), m = page.getMediaBox(); return { x: Math.max(c.x, m.x), y: Math.max(c.y, m.y) }; };

/** A minus drawn apart from its number (matplotlib writes "−" and "5" one after the other) goes back in front of it: read
 *  without it, an axis going below zero had 5 twice. So does a currency sign drawn after its number ("1.000" and "€"): read
 *  without it, 1.000 € was 1. */
export function withSigns(all: Word[]): Word[] {
  const money = all.filter(w => /^[$€£¥₹]$/.test(w.text)), taken = new Set<Word>();
  const words = !money.length ? all : all.map(w => {
    if (!/^[-−]?\d[\d.,\s']*$/.test(w.text)) return w;
    const c = money.find(q => !taken.has(q) && q.x - (w.x + w.w) > -1 && q.x - (w.x + w.w) < w.h * 0.6 && Math.abs(q.y - w.y) < w.h * 0.5);
    if (!c) return w;
    taken.add(c);
    return { ...w, text: `${w.text} ${c.text}`, w: c.x + c.w - w.x };
  }).filter(w => !taken.has(w));
  /* (with a number right before it too it is a span, "18 – 24", "2019 – 2020": the name of a bar, not a number below zero) */
  const span = (q: Word) => words.some(w => /\d\s?[$€£¥₹%]?$/.test(w.text) && q.x - (w.x + w.w) > -1 && q.x - (w.x + w.w) < w.h && q.y > w.y && q.y + q.h < w.y + w.h);
  const signs = words.filter(w => /^[-−–]$/.test(w.text) && !span(w)), used = new Set<Word>();
  if (!signs.length) return words;
  const out = words.map(w => {
    if (!/^[$€£¥₹]?\d/.test(w.text)) return w;
    const m = signs.find(q => !used.has(q) && w.x - (q.x + q.w) > -1 && w.x - (q.x + q.w) < w.h * 0.6 && q.y > w.y && q.y + q.h < w.y + w.h);
    if (!m) return w;
    used.add(m);
    return { ...w, text: `-${w.text}`, x: m.x, w: w.x + w.w - m.x };
  });
  return out.filter(w => !used.has(w));
}

/** A page's words and shapes in one space, points up from the bottom of the page: unturned, or, when the words stand
 *  upright only as the page shows (a landscape page made by turning a portrait one), as it shows. */
export function chartSpace(shapes: Shape[], runs: PageRuns): { shapes: Shape[]; words: Word[]; size: { w: number; h: number } } {
  const { w: W, h: H } = runs.size!, turn = standsShown(runs) ? runs.turn! : undefined, high = turn && turn.rot % 2 ? W : H;
  const put = (b: Box): Box => { const s = turn ? shownBox(b, turn) : b; return { x: s.x, y: high - s.y - s.h, w: s.w, h: s.h }; };
  const up = (b: Box) => (turn ? put({ ...b, y: H - b.y - b.h }) : b);
  return {
    shapes: turn ? shapes.map(s => ({ ...s, box: s.box && up(s.box), pts: s.pts?.map(p => { const q = up({ ...p, w: 0, h: 0 }); return { x: q.x, y: q.y }; }) })) : shapes,
    words: withSigns(runs.filter(r => r.text.trim()).map(r => ({ text: r.text.trim(), ...put({ x: r.rect.origin.x, y: r.rect.origin.y, w: r.rect.size.width, h: r.rect.size.height }) }))),
    size: { w: turn && turn.rot % 2 ? H : W, h: high },
  };
}

/** A page's shapes, read from its content streams, from the corner it shows from. */
export async function shapesOfPage(doc: PDFDocument, page: PDFPage): Promise<{ shapes: Shape[]; forms: boolean }> {
  const { streamText } = await import('../core/content');
  const { PDFName } = await import('pdf-lib');
  const src = streamText(doc, page.node.get(PDFName.of('Contents')));
  const at = corner(page);
  return shapesOfContent(src, [1, 0, 0, 1, -at.x, -at.y]);
}

/** A number as a chart's axis writes it ("1,200", "$4.5", "1.200 €", "20%", "3k", "(100)" and "100-" are -100), or undefined. */
export function axisNumber(s: string): number | undefined {
  /* (no axis writes a number this long, and the patterns below take ever longer on one made to be slow) */
  if (s.length > 40) return undefined;
  const neg = /^\s*\(.*\)\s*$/.test(s) || /^\s*[-−]/.test(s) || /\d\s*[$€£¥₹]?\s*-\s*$/.test(s);
  const m = /^\s*[-−]?\s*[$€£¥₹]?\s*([\d.,\u00A0\u202F']+)\s*([kKmMbB%]?)\s*[$€£¥₹]?\s*-?\s*$/.exec(s.replace(/^\s*\((.*)\)\s*$/, '$1'));
  if (!m) return undefined;
  const v = readAmount(dotGroups(m[1].trim(), /€/.test(s) ? '€' : '') ? m[1].trim().replace('.', '') : m[1].trim()); if (v === undefined) return undefined;
  const mult = { k: 1e3, K: 1e3, m: 1e6, M: 1e6, b: 1e9, B: 1e9 }[m[2]] ?? 1;
  return (neg ? -1 : 1) * v * mult;
}
/** The words beside an axis that are its numbers, read together ("€0.500" beside "€1.000" says that is one, not a thousand). */
const axisNumbers = (ws: Word[]) => { const one = dotDecimals(ws.map(w => w.text)); return ws.map((w, i) => ({ w, n: axisNumber(one[i]) })).filter((t): t is { w: Word; n: number } => t.n !== undefined); };
/** value = a·pos + b through the ticks, when they lie on a straight scale (each tick within 2% of the axis' span). */
function fit(ticks: { pos: number; v: number }[]): { a: number; b: number } | null {
  const pts = [...new Map(ticks.map(t => [Math.round(t.pos), t])).values()];
  if (pts.length < 2) return null;
  const n = pts.length, sx = pts.reduce((s, p) => s + p.pos, 0), sy = pts.reduce((s, p) => s + p.v, 0);
  const sxx = pts.reduce((s, p) => s + p.pos * p.pos, 0), sxy = pts.reduce((s, p) => s + p.pos * p.v, 0);
  const d = n * sxx - sx * sx; if (!d) return null;
  const a = (n * sxy - sx * sy) / d, b = (sy - a * sx) / n;
  const span = Math.max(...pts.map(p => p.v)) - Math.min(...pts.map(p => p.v));
  if (!span || !a) return null;
  return pts.every(p => Math.abs(a * p.pos + b - p.v) <= span * 0.02) ? { a, b } : null;
}
/* decimals a tenth of the axis' step can show: ticks 5 apart give 12.5, ticks 1,000 apart give 12,400 */
const places = (step: number) => Math.max(0, Math.min(6, Math.ceil(-Math.log10((step || 1) / 10))));
const round = (v: number, step: number) => {
  const d = places(step); if (d) return Number(v.toFixed(d));
  const unit = 10 ** Math.floor(Math.log10((step || 1) / 10));
  return Math.round(v / unit) * unit;
};

/** The most boxes and lines a page may have for its chart to be read: a drawing or a map with more is not a chart, and
 *  is not worked through. */
export const MOST_SHAPES = 20_000;

/** Reads a chart from a page's shapes and words. */
export function readChart(shapes: Shape[], words: Word[], page: { w: number; h: number }, forms = false): ChartResult {
  if (shapes.length > MOST_SHAPES) return { ok: false, why: 'busy' };
  const big = (b: Box) => b.w * b.h > page.w * page.h * 0.3;
  const white = (c: string) => /^#(f[a-f0-9]){3}$/i.test(c);
  const boxes = shapes.filter(s => s.kind === 'box' && s.box!.w > 0.5 && s.box!.h > 0.5 && !big(s.box!) && !white(s.color));
  /* small boxes beside a word are a legend's keys: the word is the series' name. A key can be wider than high, up to
     three times the word's height (matplotlib's are 20 by 7 points) */
  const legend = new Map<string, string>(), keys = new Set<Box>();
  for (const s of boxes) {
    const b = s.box!; if (b.w > 40 || b.h > 16) continue;
    const w = words.filter(x => x.x >= b.x + b.w - 1 && x.x - (b.x + b.w) < 30 && Math.abs((x.y + x.h / 2) - (b.y + b.h / 2)) < Math.max(b.h, x.h) && b.w <= Math.max(16, 3 * x.h)).sort((p, q) => p.x - q.x)[0];
    if (w && axisNumber(w.text) === undefined) { legend.set(s.color, w.text); keys.add(b); }
  }
  const bars = boxes.filter(s => !keys.has(s.box!));
  /* boxes of two colours one on top of the other (or side by side, for bars lying down) are a stacked chart: its parts
     cannot be told from its totals here, so it is refused rather than half read */
  const across = (a: Box, b: Box, v: boolean) => { const [a0, a1, b0, b1] = v ? [a.x, a.x + a.w, b.x, b.x + b.w] : [a.y, a.y + a.h, b.y, b.y + b.h]; return Math.min(a1, b1) - Math.max(a0, b0) > 0.5 * Math.min(a1 - a0, b1 - b0); };
  const touching = (a: Box, b: Box, v: boolean) => (v ? Math.abs(a.y + a.h - b.y) < 1.5 || Math.abs(b.y + b.h - a.y) < 1.5 : Math.abs(a.x + a.w - b.x) < 1.5 || Math.abs(b.x + b.w - a.x) < 1.5);
  const byColor = new Map<string, Box[]>();
  for (const s of bars) { const l = byColor.get(s.color); if (l) l.push(s.box!); else byColor.set(s.color, [s.box!]); }
  const stackedIn = (v: boolean) => { const l = bars.slice(0, 4000); for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (l[i].color !== l[j].color && across(l[i].box!, l[j].box!, v) && touching(l[i].box!, l[j].box!, v)) return true; return false; };
  /* a series of bars: two or more of one colour standing on one line */
  const standing = (l: Box[], v: boolean) => { const base = v ? l.map(b => b.y) : l.map(b => b.x); return base.every(x => Math.abs(x - base[0]) <= 1.5); };
  const pick = (v: boolean) => [...byColor].filter(([, l]) => l.length >= 2 && standing(l, v) && (v ? l.every(b => b.w < page.w * 0.25) : l.every(b => b.h < page.h * 0.25)));
  const enough = (g: [string, Box[]][]) => g.length > 0 && g.reduce((n, [, l]) => n + l.length, 0) >= 3;
  /* bars on both sides of a line (some values below zero): every bar of the colour ends on it, some or all below. The
     line must be the axis's own zero (barsOf reads that), so parts of a stack are never taken for it */
  const acrossZero = (v: boolean): { zero: number; groups: [string, Box[]][]; n: number } | null => {
    const lo = (b: Box) => (v ? b.y : b.x), hi = (b: Box) => (v ? b.y + b.h : b.x + b.w), near = (a: number, z: number) => Math.abs(a - z) <= 1.5;
    const fit = [...byColor].filter(([, l]) => (v ? l.every(b => b.w < page.w * 0.25) : l.every(b => b.h < page.h * 0.25))).slice(0, 50);
    let best: { zero: number; groups: [string, Box[]][]; n: number } | null = null;
    for (const [, l] of fit) for (const zero of [lo(l[0]), hi(l[0])]) {
      const groups = fit.filter(([, g]) => g.every(b => near(lo(b), zero) || near(hi(b), zero))), all = groups.flatMap(([, g]) => g);
      if (all.length >= 3 && all.length > (best?.n ?? 0) && all.some(b => !near(lo(b), zero))) best = { zero, groups, n: all.length };
    }
    return best;
  };
  const standingBars = Math.max(...[true, false].map(v => pick(v).reduce((n, [, l]) => n + l.length, 0)));
  for (const v of [true, false]) {
    const z = acrossZero(v); if (!z || z.n <= standingBars || stackedIn(v)) continue;
    const r = barsOf(z.groups, words, legend, v, z.zero); if (r.ok) return r;
  }
  let v = true, groups = pick(true);
  if (!enough(groups)) { v = false; groups = pick(false); }
  if (enough(groups)) {
    if (stackedIn(v)) return { ok: false, why: 'stacked' };
    const bases = groups.map(([, l]) => (v ? l[0].y : l[0].x));
    if (bases.some(b => Math.abs(b - bases[0]) > 1.5)) return { ok: false, why: 'many' };
    return barsOf(groups, words, legend, v);
  }
  if (stackedIn(true) || stackedIn(false)) return { ok: false, why: 'stacked' };
  const lines = shapes.filter(s => s.kind === 'line' && s.pts!.length >= 3 && s.pts!.every((p, i, a) => !i || p.x > a[i - 1].x + 0.5) && !white(s.color));
  if (!lines.length) return { ok: false, why: forms ? 'forms' : 'none' };
  const xs = [...new Set(lines.flatMap(l => l.pts!.map(p => Math.round(p.x))))].sort((a, b) => a - b);
  const left = Math.min(...xs), bottom = Math.min(...lines.flatMap(l => l.pts!.map(p => p.y)));
  /* a smoothed line is drawn as dozens of short pieces: with far more points than names under them, it is read where
     each name stands, not at every piece */
  const right = xs.at(-1)!, under = words.filter(w => w.y + w.h <= bottom + 2 && w.x + w.w / 2 >= left - 20 && w.x + w.w / 2 <= right + 20 && !(w.x + w.w <= left + 2 && axisNumber(w.text) !== undefined));
  const row = under.filter(w => Math.abs(w.y - Math.max(...under.map(u => u.y))) <= w.h / 2).sort((a, b) => a.x - b.x);
  const curve = row.length >= 2 && xs.length > row.length * 3;
  const at = curve ? row.map(w => Math.min(right, Math.max(left, w.x + w.w / 2))) : xs;
  const height = (pts: { x: number; y: number }[], x: number): number | null => {
    if (!curve) return pts.find(q => Math.abs(q.x - x) < 1)?.y ?? null;
    const j = pts.findIndex(q => q.x >= x - 1); if (j < 0 || pts[0].x > x + 1) return null;
    const b = pts[j], a = pts[Math.max(0, j - 1)];
    return b.x <= x || a === b ? b.y : a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x);
  };
  const cats = curve ? row.map(w => w.text) : xs.map(x => words.filter(w => w.y + w.h <= bottom + 2 && Math.abs(w.x + w.w / 2 - x) < 20).sort((a, b) => b.y - a.y)[0]?.text ?? '');
  const ticks = axisNumbers(words.filter(w => w.x + w.w <= left + 2 && w.y + w.h / 2 >= bottom - w.h)).map(({ w, n }) => ({ pos: w.y + w.h / 2, v: n }));
  const f = fit(ticks);
  const top = Math.max(...lines.flatMap(l => l.pts!.map(p => p.y)));
  const series = lines.map((l, i) => ({ name: legend.get(l.color) ?? `Series ${i + 1}`, color: l.color, values: at.map(x => { const y = height(l.pts!, x); return y === null ? null : f ? f.a * y + f.b : ((y - bottom) / ((top - bottom) || 1)) * 100; }) }));
  return finish({ kind: 'lines', categories: cats, series, f, ticks, unsure: [...unsure(cats, series), ...(curve ? ['curve' as const] : [])] });
}

/** What makes a read table less sure than its axis: a category with no name, or several series with no legend. */
const unsure = (cats: string[], series: Series[]) => [...(cats.some(c => !c) ? ['names' as const] : []), ...(series.length > 1 && series.some(s => /^Series \d+$/.test(s.name)) ? ['legend' as const] : [])];

/** Bars standing on one line (`v`: upright; else lying down, read the same way with across and up swapped). Each bar
 *  belongs to one category: bars side by side make one while no colour comes twice and no gap opens between them. */
function barsOf(groups: [string, Box[]][], words: Word[], legend: Map<string, string>, v: boolean, /** the line they stand on and hang from, when some are below it */ zero?: number): ChartResult {
  /* lying down: x and y swapped, so the code below reads both the same way (categories then run bottom to top) */
  const sw = (b: Box): Box => (v ? b : { x: b.y, y: b.x, w: b.h, h: b.w });
  const ws = words.map(w => (v ? w : { text: w.text, x: w.y, y: w.x, w: w.h, h: w.w }));
  const all = groups.flatMap(([color, l]) => l.map(b => ({ color, b: sw(b) }))).sort((p, q) => p.b.x - q.b.x);
  const foot = Math.min(...all.map(x => x.b.y)), base = zero ?? all[0].b.y, wide = Math.min(...all.map(x => x.b.w));
  const clusters: (typeof all)[] = [];
  for (const x of all) {
    const c = clusters.at(-1), prev = c?.at(-1);
    const same = c && prev && groups.length > 1 && !c.some(y => y.color === x.color) && x.b.x - (prev.b.x + prev.b.w) <= Math.max(1.5, wide * 0.5);
    if (same) c!.push(x); else clusters.push([x]);
  }
  const lo = clusters.map(c => c[0].b.x), hi = clusters.map(c => c.at(-1)!.b.x + c.at(-1)!.b.w), mid = lo.map((l, i) => (l + hi[i]) / 2);
  /* each word under the bars (within three lines of them) goes to the nearest category */
  const across = (w: Word) => w.x + w.w / 2 >= lo[0] - wide && w.x + w.w / 2 <= hi.at(-1)! + wide;
  /* (with bars below the line the names stand right under it, as Excel puts them, or under the whole chart: the first row
     of words below the lowest bar) */
  const rowUnder = (top: number, deep: number) => { const l = ws.filter(w => across(w) && !(axisNumber(w.text) !== undefined && w.x + w.w <= lo[0] + 2) && w.y + w.h <= top + 2 && w.y + w.h >= top - deep), first = Math.max(...l.map(w => w.y + w.h)); return l.filter(w => w.y + w.h >= first - 24); };
  const beside = zero === undefined ? [] : rowUnder(base, 16).filter(w => axisNumber(w.text) === undefined);
  const under = zero === undefined ? ws.filter(w => w.y + w.h <= base + 2 && w.y + w.h >= base - 40 && w.x + w.w / 2 >= lo[0] - wide && w.x + w.w / 2 <= hi.at(-1)! + wide) : beside.length * 2 >= clusters.length ? beside : rowUnder(foot, 120);
  const named: Word[][] = clusters.map(() => []);
  for (const w of under) { const c = w.x + w.w / 2; let k = 0; for (let i = 1; i < mid.length; i++) if (Math.abs(mid[i] - c) < Math.abs(mid[k] - c)) k = i; named[k].push(w); }
  const cats = named.map(l => l.sort((a, b) => { const down = b.y + b.h / 2 - a.y - a.h / 2; /* (a dash, lower than the digits beside it, is on their line) */ return Math.abs(down) > Math.max(a.h, b.h) / 2 ? down : a.x - b.x; }).map(w => w.text).join(' '));
  /* the value axis's numbers: beside the first bar (below the bars, for bars lying down), at or above their line */
  const ticks = axisNumbers(ws.filter(w => w.x + w.w <= lo[0] + 2 && w.y + w.h / 2 >= (zero === undefined ? base : foot - (base - foot)) - w.h)).map(t => ({ pos: t.w.y + t.w.h / 2, v: t.n }));
  const f = fit(ticks), tallest = Math.max(...all.map(x => x.b.h));
  /* (the line has to be the axis's zero: anything else that ends on a common line is not read as values below it) */
  if (zero !== undefined) { const v0 = f ? Math.abs(f.a * zero + f.b) : Infinity; if (v0 > Math.max(Math.abs((f?.a ?? 0) * 2.5), 1e-9)) return { ok: false, why: 'none' }; }
  const series = groups.map(([color], i) => ({
    name: legend.get(color) ?? `Series ${i + 1}`, color,
    values: clusters.map(c => { const x = c.find(y => y.color === color); if (!x) return null; return f ? f.a * (zero !== undefined && x.b.y < zero - 1.5 ? x.b.y : x.b.y + x.b.h) + f.b : (x.b.h / tallest) * 100; }),
  }));
  return finish({ kind: v ? 'bars' : 'hbars', categories: v ? cats : [...cats].reverse(), series: v ? series : series.map(s => ({ ...s, values: [...s.values].reverse() })), f, ticks, unsure: unsure(cats, series) });
}

function finish(o: { kind: 'bars' | 'hbars' | 'lines'; categories: string[]; series: Series[]; f: { a: number; b: number } | null; ticks: { pos: number; v: number }[]; unsure: Doubt[] }): ChartResult {
  const vals = [...new Set(o.ticks.map(t => t.v))].sort((a, b) => a - b), step = vals.length > 1 ? Math.min(...vals.slice(1).map((x, i) => x - vals[i])) : 1;
  if (!o.f && o.ticks.length >= 2) return { ok: false, why: 'scale' };
  /* a value is off by about half a point on the page, and never shown finer than the rounding below */
  const within = o.f ? Math.max(Math.abs(o.f.a) * 0.5, (step || 1) / 20) : undefined;
  const r = (x: number | null) => (x === null ? null : o.f ? round(x, step) : Math.round(x));
  return { ok: true, kind: o.kind, categories: o.categories, series: o.series.map(s => ({ ...s, values: s.values.map(r) })), scaled: !!o.f, within: within && Number(within.toPrecision(2)), unsure: o.unsure };
}
