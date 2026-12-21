/* A chart's numbers read back from how it is drawn: the bars (filled boxes standing on one line) and lines (a stroke
   through three points or more) on a page, set against the value axis's own numbers (two ticks or more, on a straight
   scale) and the category names under them. Every value is an estimate from the drawing, and said to be one. Only
   charts drawn as shapes: a scanned chart, a pie, a log scale, stacked bars and drawings inside reused parts (form
   XObjects) are not read, and the reason is said. Rules only, on this PC. */
import type { PDFDocument, PDFPage } from 'pdf-lib';
import { tokens, type M } from '../core/content';
import { readAmount } from '../library/money';

export type Box = { x: number; y: number; w: number; h: number };
export interface Shape { kind: 'box' | 'line'; color: string; box?: Box; pts?: { x: number; y: number }[] }
/** A word on the page, in the same space as the shapes (points, y up from the page's bottom). */
export interface Word { text: string; x: number; y: number; w: number; h: number }
export interface Series { name: string; color: string; values: (number | null)[] }
export interface ChartRead {
  ok: true; kind: 'bars' | 'hbars' | 'lines'; categories: string[]; series: Series[];
  /** the axis was read (values are in its units) or not (values are shares of the tallest, in %) */ scaled: boolean;
  /** how far a value may be off, from the drawing's size: half a point on the axis, in its units */ within?: number;
}
export type ChartResult = ChartRead | { ok: false; why: 'none' | 'stacked' | 'scale' | 'forms' };

const mul = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const ap = (m: M, x: number, y: number) => ({ x: x * m[0] + y * m[2] + m[4], y: x * m[1] + y * m[3] + m[5] });
const hex = (r: number, g: number, b: number) => `#${[r, g, b].map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
const cmyk = (c: number, m: number, y: number, k: number) => hex((1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k));

/** The filled boxes and stroked lines a page's content draws, in page space. `forms`: it draws reused parts too. */
export function shapesOfContent(src: string, base: M = [1, 0, 0, 1, 0, 0]): { shapes: Shape[]; forms: boolean } {
  const shapes: Shape[] = [], stack: { m: M; fill: string; stroke: string }[] = [];
  let m = base, fill = '#000000', stroke = '#000000', nums: number[] = [], forms = false;
  let path: { x: number; y: number }[][] = [], cur: { x: number; y: number }[] = [], boxes: Box[] = [];
  const end = () => { if (cur.length) path.push(cur); cur = []; };
  const clear = () => { path = []; cur = []; boxes = []; };
  for (const k of tokens(src)) {
    if (k.t === 'num') { nums.push(k.v); continue; }
    if (k.t === 'name') { nums = []; continue; }
    if (k.t !== 'op') { nums = []; continue; }
    const n = nums; nums = [];
    switch (k.v) {
      case 'q': stack.push({ m, fill, stroke }); break;
      case 'Q': { const s = stack.pop(); if (s) ({ m, fill, stroke } = s); break; }
      case 'cm': if (n.length >= 6) m = mul(n.slice(-6) as M, m); break;
      case 'rg': if (n.length >= 3) fill = hex(n[0], n[1], n[2]); break;
      case 'RG': if (n.length >= 3) stroke = hex(n[0], n[1], n[2]); break;
      case 'g': if (n.length) fill = hex(n[0], n[0], n[0]); break;
      case 'G': if (n.length) stroke = hex(n[0], n[0], n[0]); break;
      case 'k': if (n.length >= 4) fill = cmyk(n[0], n[1], n[2], n[3]); break;
      case 'K': if (n.length >= 4) stroke = cmyk(n[0], n[1], n[2], n[3]); break;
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
  }
  return { shapes, forms };
}

/** A page's shapes, read from its content streams. */
export async function shapesOfPage(doc: PDFDocument, page: PDFPage): Promise<{ shapes: Shape[]; forms: boolean }> {
  const { streamText } = await import('../core/content');
  const { PDFName } = await import('pdf-lib');
  const src = streamText(doc, page.node.get(PDFName.of('Contents')));
  return shapesOfContent(src);
}

/** A number as a chart's axis writes it ("1,200", "$4.5", "20%", "3k"), or undefined. */
export function axisNumber(s: string): number | undefined {
  const m = /^\s*[-−]?\s*[$€£¥₹]?\s*([\d.,\s]+)\s*([kKmMbB%]?)\s*$/.exec(s.replace(/[()]/g, ''));
  if (!m) return undefined;
  const v = readAmount(m[1].trim()); if (v === undefined) return undefined;
  const mult = { k: 1e3, K: 1e3, m: 1e6, M: 1e6, b: 1e9, B: 1e9 }[m[2]] ?? 1;
  return (/^\s*[-−]/.test(s) ? -1 : 1) * v * mult;
}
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
const near = (a: number, b: number, tol = 1) => Math.abs(a - b) <= tol;
/* decimals a tenth of the axis' step can show: ticks 5 apart give 12.5, ticks 1,000 apart give 12,400 */
const places = (step: number) => Math.max(0, Math.min(6, Math.ceil(-Math.log10((step || 1) / 10))));
const round = (v: number, step: number) => {
  const d = places(step); if (d) return Number(v.toFixed(d));
  const unit = 10 ** Math.floor(Math.log10((step || 1) / 10));
  return Math.round(v / unit) * unit;
};

/** Reads a chart from a page's shapes and words. */
export function readChart(shapes: Shape[], words: Word[], page: { w: number; h: number }, forms = false): ChartResult {
  const big = (b: Box) => b.w * b.h > page.w * page.h * 0.3;
  const white = (c: string) => /^#(f[a-f0-9]){3}$/i.test(c);
  const boxes = shapes.filter(s => s.kind === 'box' && s.box!.w > 0.5 && s.box!.h > 0.5 && !big(s.box!) && !white(s.color));
  /* small boxes beside a word are a legend's keys: the word is the series' name */
  const legend = new Map<string, string>();
  for (const s of boxes) {
    const b = s.box!; if (b.w > 16 || b.h > 16) continue;
    const w = words.filter(x => x.x >= b.x + b.w - 1 && x.x - (b.x + b.w) < 30 && Math.abs((x.y + x.h / 2) - (b.y + b.h / 2)) < Math.max(b.h, x.h)).sort((p, q) => p.x - q.x)[0];
    if (w && axisNumber(w.text) === undefined) legend.set(s.color, w.text);
  }
  const keys = new Set(boxes.filter(s => legend.has(s.color) && s.box!.w <= 16 && s.box!.h <= 16).map(s => s.box!));
  const bars = boxes.filter(s => !keys.has(s.box!));
  const byColor = new Map<string, Box[]>();
  for (const s of bars) byColor.set(s.color, [...byColor.get(s.color) ?? [], s.box!]);
  /* a series of bars: three or more of one colour, or two of each of two colours, standing on one line */
  const standing = (l: Box[], dir: 'v' | 'h') => { const base = dir === 'v' ? l.map(b => b.y) : l.map(b => b.x); return base.every(v => near(v, base[0], 1.5)); };
  const pick = (dir: 'v' | 'h') => [...byColor].filter(([, l]) => l.length >= 2 && standing(l, dir) && (dir === 'v' ? l.every(b => b.w < page.w * 0.25) : l.every(b => b.h < page.h * 0.25)));
  let kind: 'bars' | 'hbars' | 'lines' | null = null, groups = pick('v');
  if (groups.length && groups.reduce((n, [, l]) => n + l.length, 0) >= 3) kind = 'bars';
  else { groups = pick('h'); if (groups.length && groups.reduce((n, [, l]) => n + l.length, 0) >= 3) kind = 'hbars'; }
  /* colours that make bars but do not stand on one line are stacked parts */
  const stacked = !kind && [...byColor.values()].some(l => l.length >= 3 && new Set(l.map(b => Math.round(b.x))).size < l.length);
  const lines = shapes.filter(s => s.kind === 'line' && s.pts!.length >= 3 && s.pts!.every((p, i, a) => !i || p.x > a[i - 1].x + 0.5) && !white(s.color));
  if (!kind && lines.length) kind = 'lines';
  if (!kind) return { ok: false, why: stacked ? 'stacked' : forms ? 'forms' : 'none' };

  if (kind === 'lines') {
    const xs = [...new Set(lines.flatMap(l => l.pts!.map(p => Math.round(p.x))))].sort((a, b) => a - b);
    const left = Math.min(...xs), bottom = Math.min(...lines.flatMap(l => l.pts!.map(p => p.y)));
    const cats = xs.map(x => words.filter(w => w.y + w.h <= bottom + 2 && Math.abs(w.x + w.w / 2 - x) < 20).sort((a, b) => b.y - a.y)[0]?.text ?? '');
    const ticks = words.filter(w => w.x + w.w <= left + 2 && w.y + w.h / 2 >= bottom - w.h).map(w => ({ pos: w.y + w.h / 2, v: axisNumber(w.text) })).filter((t): t is { pos: number; v: number } => t.v !== undefined);
    const f = fit(ticks);
    const top = Math.max(...lines.flatMap(l => l.pts!.map(p => p.y)));
    const series = lines.map((l, i) => ({ name: legend.get(l.color) ?? `Series ${i + 1}`, color: l.color, values: xs.map(x => { const p = l.pts!.find(q => Math.abs(q.x - x) < 1); return p ? (f ? f.a * p.y + f.b : ((p.y - bottom) / ((top - bottom) || 1)) * 100) : null; }) }));
    return finish({ kind, categories: cats, series, f, ticks });
  }

  const v = kind === 'bars';
  const all = groups.flatMap(([, l]) => l), base = v ? all[0].y : all[0].x;
  /* categories: the bars' places across, each a slot; two bars of other colours side by side share one */
  const centers = all.map(b => (v ? b.x + b.w / 2 : b.y + b.h / 2)).sort((a, b) => a - b), wide = Math.min(...all.map(b => (v ? b.w : b.h)));
  const slots: number[][] = [];
  for (const c of centers) { const s = slots.at(-1); if (s && c - s[s.length - 1] < wide * 1.6 && groups.length > 1) s.push(c); else slots.push([c]); }
  const mid = slots.map(s => (s[0] + s[s.length - 1]) / 2), span = slots.map(s => [s[0] - wide, s[s.length - 1] + wide]);
  if (!v) { mid.reverse(); span.reverse(); }
  const cats = mid.map((_, i) => {
    const [lo, hi] = span[i];
    const w = words.filter(x => (v ? x.y + x.h <= base + 2 && x.x + x.w / 2 >= lo && x.x + x.w / 2 <= hi : x.x + x.w <= base + 2 && x.y + x.h / 2 >= lo && x.y + x.h / 2 <= hi));
    return w.sort((a, b) => (v ? b.y - a.y || a.x - b.x : b.x - a.x)).slice(0, 3).sort((a, b) => (v ? b.y - a.y || a.x - b.x : a.x - b.x)).map(x => x.text).join(' ');
  });
  const ticks = words.map(w => ({ w, n: axisNumber(w.text) })).filter((t): t is { w: Word; n: number } => t.n !== undefined)
    .filter(t => (v ? t.w.x + t.w.w <= Math.min(...all.map(b => b.x)) + 2 && t.w.y + t.w.h / 2 >= base - t.w.h : t.w.y + t.w.h <= Math.min(...all.map(b => b.y)) + 2 && t.w.x + t.w.w / 2 >= base - t.w.w))
    .map(t => ({ pos: v ? t.w.y + t.w.h / 2 : t.w.x + t.w.w / 2, v: t.n }));
  const f = fit(ticks);
  const tallest = Math.max(...all.map(b => (v ? b.h : b.w)));
  const series = groups.map(([color, l], i) => ({
    name: legend.get(color) ?? `Series ${i + 1}`, color,
    values: mid.map((_, k) => {
      const [lo, hi] = span[k], b = l.find(x => { const c = v ? x.x + x.w / 2 : x.y + x.h / 2; return c >= lo && c <= hi; });
      if (!b) return null;
      const end = v ? b.y + b.h : b.x + b.w;
      return f ? f.a * end + f.b : ((v ? b.h : b.w) / tallest) * 100;
    }),
  }));
  return finish({ kind, categories: cats, series, f, ticks });
}

function finish(o: { kind: 'bars' | 'hbars' | 'lines'; categories: string[]; series: Series[]; f: { a: number; b: number } | null; ticks: { pos: number; v: number }[] }): ChartResult {
  const vals = [...new Set(o.ticks.map(t => t.v))].sort((a, b) => a - b), step = vals.length > 1 ? Math.min(...vals.slice(1).map((x, i) => x - vals[i])) : 1;
  if (!o.f && o.ticks.length >= 2) return { ok: false, why: 'scale' };
  /* a value is off by about half a point on the page, and never shown finer than the rounding below */
  const within = o.f ? Math.max(Math.abs(o.f.a) * 0.5, (step || 1) / 20) : undefined;
  const r = (x: number | null) => (x === null ? null : o.f ? round(x, step) : Math.round(x));
  return { ok: true, kind: o.kind, categories: o.categories, series: o.series.map(s => ({ ...s, values: s.values.map(r) })), scaled: !!o.f, within: within && Number(within.toPrecision(2)) };
}
