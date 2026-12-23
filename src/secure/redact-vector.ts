// Drawings under redaction marks: lines, shapes, a drawn signature, words turned into outlines, a shading. Each part of
// a path (a subpath) with a point inside a mark is looked at: one lying wholly inside a mark is taken out of the page's
// content (a shape left with no part is taken out with its paint), one running past a mark's edge cannot be cut
// cleanly, and the page is then made a picture instead. A part with no point inside any mark (a page's background, a
// table's line across the mark) shows nothing that cannot be seen around the mark, and stays; a curve is looked at
// along its whole length, as one whose bend passes under a mark runs past its edge. A clipping path (W n) is read the
// same way: one inside a mark is taken out (a clip left with no part becomes an empty one, so what it cut stays
// unseen), one across a mark's edge makes the page a picture. Drawings inside reused parts (form XObjects) are not
// cut: one under a mark, a shading there included, makes the page a picture. The same reading is the check after
// redacting: anything it would still take out, or could not, means the redaction failed.
import { visibleBox } from '../core/page-size';
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFNumber, PDFRef, PDFStream, PDFRawStream, type PDFPage } from 'pdf-lib';
import { tokens, type M } from '../core/content';
import { decodeWhole, plainContents } from '../inspect/stream';

type Box = { x: number; y: number; w: number; h: number };
type P = { x: number; y: number };
const mul = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const apply = (m: M, x: number, y: number): P => ({ x: x * m[0] + y * m[2] + m[4], y: x * m[1] + y * m[3] + m[5] });
const look = (doc: PDFDocument, o: unknown) => (o instanceof PDFRef ? doc.context.lookup(o) : o);
const dictOf = (doc: PDFDocument, o: unknown) => { const v = look(doc, o); return v instanceof PDFDict ? v : v instanceof PDFStream ? v.dict : undefined; };
const numbers = (doc: PDFDocument, o: unknown) => { const a = look(doc, o); return a instanceof PDFArray ? a.asArray().map(v => { const n = look(doc, v); return n instanceof PDFNumber ? n.asNumber() : NaN; }) : []; };

function text(doc: PDFDocument, o: unknown): string | null {
  const v = look(doc, o);
  if (v instanceof PDFRawStream) { try { return new TextDecoder('latin1').decode(decodeWhole(v)); } catch { return null; } }
  if (v instanceof PDFStream) { try { return new TextDecoder('latin1').decode(plainContents(v)); } catch { return null; } }
  return null;
}

/** How far inside a mark a point must be to count (a point on its edge, like the corner of the black box, shows nothing). */
const EPS = 0.05;
const PAINT = new Set(['S', 's', 'f', 'F', 'f*', 'B', 'B*', 'b', 'b*', 'n']);
const BUILD = new Set(['m', 'l', 'c', 'v', 'y', 're', 'h']);
/** Work past which a page is not read further (a file made to take forever): it is made a picture. */
const MAX_OPS = 3_000_000, FORM_DEPTH = 12;

/** A font's widths, by its name in a resources list: two-byte codes or one, and each code's width in thousandths of
 *  the size. Null when it cannot be read (each letter is then taken as a whole size wide). */
export type FontWidths = (res: PDFDict | undefined, name: string) => { twoByte: boolean; width(code: number): number } | null;

/** A string's bytes, from its place in the content: literal, with its escapes, or hex. */
function strBytes(raw: string): number[] {
  const out: number[] = [];
  if (raw[0] === '<') {
    const h = raw.slice(1, -1).replace(/[^0-9a-fA-F]/g, '');
    for (let k = 0; k < h.length; k += 2) out.push(parseInt((h.slice(k, k + 2) + '0').slice(0, 2), 16));
    return out;
  }
  for (let k = 1; k < raw.length - 1; k++) {
    const c = raw[k];
    if (c !== '\\') { out.push(c.charCodeAt(0) & 255); continue; }
    const e = raw[++k] ?? '';
    if (e >= '0' && e <= '7') { let o = e; while (o.length < 3 && raw[k + 1] >= '0' && raw[k + 1] <= '7') o += raw[++k]; out.push(parseInt(o, 8) & 255); }
    else if (e === '\r') { if (raw[k + 1] === '\n') k++; }
    else if (e && e !== '\n') out.push(({ n: 10, r: 13, t: 9, b: 8, f: 12 } as Record<string, number>)[e] ?? e.charCodeAt(0));
  }
  return out;
}

/** The graphics state a reused part starts from: the colour it fills and strokes with (a tiling pattern or not), a soft
 *  mask, and the text settings. */
type State = { fillPat: boolean; strokePat: boolean; masked: boolean; font: string; size: number; tc: number; tw: number; th: number; tl: number; rise: number; tr: number };

export interface VectorResult {
  /** the page's new content, when parts were taken out */
  content: Uint8Array | null;
  /** parts of paths, and shadings, taken out */
  removed: number;
  /** a drawing under a mark that cannot be taken out here: the page must be made a picture */
  stuck: boolean;
  /** stuck for words painted through a tiling pattern or under a soft mask on a mark (what paints them holds a drawing
   *  of its own, which taking the words out leaves in the file) */
  text?: boolean;
}

/** Reads page `page`'s drawings against the marks (`marks` in shown space, `toShown` from the page's own space to it). */
export function vectorUnder(doc: PDFDocument, page: PDFPage, marks: Box[], toShown: M, fonts?: FontWidths): VectorResult {
  const none: VectorResult = { content: null, removed: 0, stuck: false };
  if (!marks.length) return none;
  const inside = (p: P) => marks.some(b => p.x > b.x + EPS && p.x < b.x + b.w - EPS && p.y > b.y + EPS && p.y < b.y + b.h - EPS);
  const within = (b: Box, p: P) => p.x >= b.x - EPS && p.x <= b.x + b.w + EPS && p.y >= b.y - EPS && p.y <= b.y + b.h + EPS;
  /* (a mark's own black box: each corner on one of its corners) */
  const ownBox = (pts: P[]) => marks.some(b => pts.length >= 4 && pts.every(p => [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].some(([x, y]) => Math.abs(p.x - x) <= EPS && Math.abs(p.y - y) <= EPS)));
  /** none: no point inside a mark; all: every point inside one mark; mixed: across a mark's edge */
  const kind = ({ pts, cross }: { pts: P[]; cross: boolean }): 'none' | 'all' | 'mixed' => (!pts.some(inside) || ownBox(pts) ? (cross ? 'mixed' : 'none') : marks.some(b => pts.every(p => within(b, p))) ? 'all' : 'mixed');
  /* (a straight-edged box with no curves, as a table cell's clip: one across a mark's edge draws nothing and its outline
     tells nothing but a box, so it stays as it is; what it lets through is read against the marks on its own) */
  const box4 = ({ pts, cross }: { pts: P[]; cross: boolean }) => !cross && (pts.length === 4 || pts.length === 5) && pts.every((p, i) => { const q = pts[(i + 1) % pts.length]; return Math.abs(p.x - q.x) <= EPS || Math.abs(p.y - q.y) <= EPS; });
  /* (a clip of no area, all its points on one spot: what an emptied clip is written as) */
  const flat = (pts: P[]) => pts.every(p => Math.abs(p.x - pts[0].x) <= EPS && Math.abs(p.y - pts[0].y) <= EPS);
  /** Whether a curve (from p0, bent by c1 and c2, to p3) may pass under a mark: halved until its points' box is clear of
   *  every mark, one of its ends is inside one, or it is too small to halve (then it counts). */
  const bends = (p0: P, c1: P, c2: P, p3: P, depth = 0): boolean => {
    const b = boxOf([p0, c1, c2, p3]);
    if (!marks.some(m => Math.min(b.x + b.w, m.x + m.w - EPS) > Math.max(b.x, m.x + EPS) && Math.min(b.y + b.h, m.y + m.h - EPS) > Math.max(b.y, m.y + EPS))) return false;
    if (inside(p0) || inside(p3) || depth >= 16 || (b.w < 0.25 && b.h < 0.25)) return true;
    const mid = (p: P, q: P): P => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    const a1 = mid(p0, c1), m = mid(c1, c2), b2 = mid(c2, p3), a2 = mid(a1, m), b1 = mid(m, b2), h = mid(a2, b1);
    return bends(p0, a1, a2, h, depth + 1) || bends(h, b1, b2, p3, depth + 1);
  };
  const overlaps = (r: Box) => marks.some(b => Math.min(r.x + r.w, b.x + b.w) - Math.max(r.x, b.x) > EPS && Math.min(r.y + r.h, b.y + b.h) - Math.max(r.y, b.y) > EPS);
  const boxOf = (pts: P[]): Box => { const xs = pts.map(p => p.x), ys = pts.map(p => p.y), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; };
  const { width: W, height: H } = visibleBox(page), rot = page.getRotation().angle % 180 !== 0;
  const whole: Box = { x: -1e6, y: -1e6, w: 2e6 + (rot ? H : W), h: 2e6 + (rot ? W : H) };
  let ops = 0, stuck = false, removedN = 0, textHit = false;

  /** Reads one content stream. `edit` only for the page's own content; inside a reused part anything under a mark
   *  makes the page stuck. */
  const run = (src: string, res: PDFDict | undefined, ctm0: M, edits: [number, number, string][] | null, chain: unknown[], st0?: State) => {
    let ctm = ctm0, clip: Box = whole;
    /* (painting through a tiling pattern, whose cell is a drawing of its own, or under a soft mask, a drawing of its own
       too: neither can be cut here, so painting through one under a mark makes the page a picture; a reused part paints
       with the state it is drawn in) */
    let { fillPat, strokePat, masked, font, size, tc, tw, th, tl, rise, tr } = st0 ?? { fillPat: false, strokePat: false, masked: false, font: '', size: 0, tc: 0, tw: 0, th: 1, tl: 0, rise: 0, tr: 0 };
    let tm: M = [1, 0, 0, 1, 0, 0], tlm: M = tm;
    const stack: { ctm: M; clip: Box; st: State }[] = [];
    const state = (): State => ({ fillPat, strokePat, masked, font, size, tc, tw, th, tl, rise, tr });
    /* (the strings and numbers given to the operator being read, in order) */
    let seq: (number | string)[] = [];
    /** Words shown: true when a letter painted through a tiling pattern or under a soft mask lies on a mark. The text
     *  position moves on either way. */
    const show = (items: (number | string)[]) => {
      const mode = tr % 4, paints = (fillPat && (mode === 0 || mode === 2)) || (strokePat && (mode === 1 || mode === 2)) || (masked && mode !== 3);
      const f = fonts?.(res, font) ?? null, two = f?.twoByte ?? false, um = mul(ctm, toShown);
      for (const it of items) {
        if (typeof it === 'number') { tm = mul([1, 0, 0, 1, (-it / 1000) * size * th, 0], tm); continue; }
        const codes = strBytes(it);
        for (let k = 0; k < codes.length; k += two ? 2 : 1) {
          const code = two ? (codes[k] << 8) | (codes[k + 1] ?? 0) : codes[k], w = f ? f.width(code) : 1000;
          if (paints) {
            const trm = mul(mul([size * th, 0, 0, size, 0, rise], tm), um), g = boxOf([[0, -0.2], [w / 1000, -0.2], [0, 0.8], [w / 1000, 0.8]].map(([x, y]) => apply(trm, x, y)));
            const x = Math.max(clip.x, g.x), y = Math.max(clip.y, g.y);
            if (overlaps({ x, y, w: Math.min(clip.x + clip.w, g.x + g.w) - x, h: Math.min(clip.y + clip.h, g.y + g.h) - y })) return true;
          }
          tm = mul([1, 0, 0, 1, ((w / 1000) * size + tc + (!two && code === 32 ? tw : 0)) * th, 0], tm);
        }
      }
      return false;
    };
    /* (cross: a curve of the part bends under a mark though none of its points is inside one) */
    type Sub = { a: number; b: number; pts: P[]; moved: boolean; cross: boolean };
    let subs: Sub[] = [], pathAt = -1, clipping = false, clipOp = 'W', odd = false, closed = false, prevEnd = 0, lastName = '';
    const nums: number[] = [];
    const sub = () => subs[subs.length - 1];
    const add = (pts: P[], at: number, end: number, moved: boolean) => {
      if (pathAt < 0) pathAt = at;
      /* (after h or re a line starts a new part, from where the last one began) */
      if (moved || !subs.length || closed) subs.push({ a: at, b: end, pts: [], moved, cross: false });
      closed = false;
      sub().pts.push(...pts); sub().b = end;
    };
    for (const tk of tokens(src)) {
      if (stuck) return;
      if (tk.t === 'num') { nums.push(tk.v); seq.push(tk.v); continue; }
      if (tk.t === 'name') { lastName = tk.v; continue; }
      if (tk.t === 'other') { if (tk.at !== undefined && tk.end !== undefined) seq.push(src.slice(tk.at, tk.end)); continue; }
      if (++ops > MAX_OPS) { stuck = true; return; }
      const op = tk.v, a = nums.splice(0), items = seq, at = prevEnd, end = tk.end ?? prevEnd, name = lastName;
      seq = [];
      prevEnd = end; lastName = '';
      const pt = (k: number) => apply(mul(ctm, toShown), a[k], a[k + 1]);
      /* (where the pen is: the end of the last part, or its start once closed) */
      const pen = () => { const s = sub(); return s?.pts.length ? (closed ? s.pts[0] : s.pts[s.pts.length - 1]) : undefined; };
      const curve = (c1: P, c2: P, to: P) => { const p0 = pen() ?? c1; add([c1, c2, to], at, end, false); if (bends(p0, c1, c2, to)) sub().cross = true; };
      if (BUILD.has(op)) {
        if (op === 'm' && a.length >= 2) add([pt(a.length - 2)], at, end, true);
        else if (op === 'l' && a.length >= 2) add([pt(a.length - 2)], at, end, false);
        else if (op === 'v' && a.length >= 4) { const p0 = pen(), to = pt(a.length - 2); curve(p0 ?? to, pt(a.length - 4), to); }
        else if (op === 'y' && a.length >= 4) { const to = pt(a.length - 2); curve(pt(a.length - 4), to, to); }
        else if (op === 'c' && a.length >= 6) curve(pt(a.length - 6), pt(a.length - 4), pt(a.length - 2));
        else if (op === 're' && a.length >= 4) {
          const [x, y, w, h] = a.slice(-4);
          add([apply(mul(ctm, toShown), x, y), apply(mul(ctm, toShown), x + w, y), apply(mul(ctm, toShown), x + w, y + h), apply(mul(ctm, toShown), x, y + h)], at, end, true);
          closed = true;
        } else if (op === 'h' && subs.length) { sub().b = end; closed = true; }
        continue;
      }
      if (op === 'W' || op === 'W*') { clipping = true; clipOp = op; continue; }
      if (PAINT.has(op)) {
        const parts = subs.filter(s => s.pts.length), kinds = parts.map(s => (op === 'n' && clipping && flat(s.pts) ? 'none' : op === 'n' && clipping && box4(s) && kind(s) === 'mixed' ? 'none' : kind(s)));
        const fills = op !== 'S' && op !== 's' && op !== 'n', strokes = op === 'S' || op === 's' || op === 'B' || op === 'B*' || op === 'b' || op === 'b*';
        /* (not a mark's own black box, drawn in whatever state the page's content left) */
        const painted = parts.filter(s => !ownBox(s.pts));
        if (painted.length && ((fills && fillPat) || (strokes && strokePat) || (masked && op !== 'n'))) {
          const b = boxOf(painted.flatMap(s => s.pts)), x = Math.max(clip.x, b.x - 1), y = Math.max(clip.y, b.y - 1);
          if (overlaps({ x, y, w: Math.min(clip.x + clip.w, b.x + b.w + 1) - x, h: Math.min(clip.y + clip.h, b.y + b.h + 1) - y })) { stuck = true; return; }
        }
        if (clipping && parts.length) {
          const b = boxOf(parts.flatMap(s => s.pts)), x = Math.max(clip.x, b.x), y = Math.max(clip.y, b.y);
          clip = { x, y, w: Math.max(0, Math.min(clip.x + clip.w, b.x + b.w) - x), h: Math.max(0, Math.min(clip.y + clip.h, b.y + b.h) - y) };
        }
        /* (a path that only cuts what comes after, W n, draws nothing, but its outline is in the file: read the same way;
           a clip painted too, W f, cannot be cut here) */
        if (kinds.some(k => k !== 'none')) {
          if (!edits || (clipping && op !== 'n') || odd || kinds.includes('mixed')) stuck = true;
          else {
            const keep = parts.filter((_, k) => kinds[k] === 'none');
            /* (a part after one taken out that does not start with its own move would start from nowhere) */
            if (parts.some((s, k) => k > 0 && kinds[k - 1] === 'all' && kinds[k] === 'none' && !s.moved)) stuck = true;
            /* (a clip with nothing left cuts everything away: an empty one keeps it so, a missing one would show all) */
            else if (!keep.length) { edits.push([pathAt, end, clipping ? `0 0 0 0 re ${clipOp} n` : '']); removedN += parts.length; }
            else parts.forEach((s, k) => { if (kinds[k] === 'all') { edits.push([s.a, s.b, '']); removedN++; } });
          }
        }
        subs = []; pathAt = -1; clipping = false; odd = false; closed = false;
        continue;
      }
      /* (any other operator in the middle of a path: the path cannot be cut safely) */
      if (pathAt >= 0) odd = true;
      if (op === 'q') stack.push({ ctm, clip, st: state() });
      else if (op === 'Q') { const s = stack.pop(); if (s) ({ ctm, clip } = s), ({ fillPat, strokePat, masked, font, size, tc, tw, th, tl, rise, tr } = s.st); }
      else if (op === 'scn' || op === 'SCN') {
        const pd = dictOf(doc, dictOf(doc, res?.get(PDFName.of('Pattern')))?.get(PDFName.of(name))), tiling = !!name && pd?.lookup(PDFName.of('PatternType'))?.toString() === '1';
        if (op === 'scn') fillPat = tiling; else strokePat = tiling;
      }
      else if (['g', 'rg', 'k', 'cs', 'sc'].includes(op)) fillPat = false;
      else if (['G', 'RG', 'K', 'CS', 'SC'].includes(op)) strokePat = false;
      else if (op === 'gs' && name) {
        const sm = dictOf(doc, dictOf(doc, res?.get(PDFName.of('ExtGState')))?.get(PDFName.of(name)))?.get(PDFName.of('SMask'));
        if (sm !== undefined) masked = !(look(doc, sm) instanceof PDFName);
      }
      else if (op === 'cm' && a.length >= 6) ctm = mul(a.slice(-6) as M, ctm);
      /* (the letters themselves are redact-text's: only what paints them is looked at here) */
      else if (op === 'BT') { tm = [1, 0, 0, 1, 0, 0]; tlm = tm; }
      else if (op === 'Tf') { font = name; size = a[a.length - 1] ?? 0; }
      else if (op === 'Tc' || op === 'Tw' || op === 'Tz' || op === 'TL' || op === 'Ts' || op === 'Tr') {
        const v = a[a.length - 1] ?? 0;
        if (op === 'Tc') tc = v; else if (op === 'Tw') tw = v; else if (op === 'Tz') th = v / 100; else if (op === 'TL') tl = v; else if (op === 'Ts') rise = v; else tr = v;
      }
      else if ((op === 'Td' || op === 'TD') && a.length >= 2) { if (op === 'TD') tl = -a[a.length - 1]; tlm = mul([1, 0, 0, 1, a[a.length - 2], a[a.length - 1]], tlm); tm = tlm; }
      else if (op === 'Tm' && a.length >= 6) { tlm = a.slice(-6) as M; tm = tlm; }
      else if (op === 'T*' || op === "'" || op === '"' || op === 'Tj' || op === 'TJ') {
        if (op === '"' && a.length >= 2) { tw = a[a.length - 2]; tc = a[a.length - 1]; }
        if (op !== 'Tj' && op !== 'TJ') { tlm = mul([1, 0, 0, 1, 0, -tl], tlm); tm = tlm; }
        if (op !== 'T*' && show(items.filter(x => typeof x === 'string' || op === 'TJ'))) { stuck = true; textHit = true; return; }
      }
      else if (op === 'sh' && name) {
        /* a shading paints all that the clip leaves: gone when that lies inside a mark; a plain gradient (axial or
           radial) across a mark's edge shows only what is seen around it; any other kind there (a mesh can hold a
           picture) makes the page a picture */
        if (!overlaps(clip)) continue;
        if (masked) { stuck = true; return; }
        const corners = [{ x: clip.x, y: clip.y }, { x: clip.x + clip.w, y: clip.y }, { x: clip.x, y: clip.y + clip.h }, { x: clip.x + clip.w, y: clip.y + clip.h }];
        if (edits && marks.some(b => corners.every(p => within(b, p)))) { edits.push([at, end, '']); removedN++; continue; }
        /* (inside a reused part nothing is cut: a shading painting under a mark makes the page a picture) */
        if (!edits) { stuck = true; return; }
        const sd = dictOf(doc, dictOf(doc, res?.get(PDFName.of('Shading')))?.get(PDFName.of(name))), type = sd?.lookup(PDFName.of('ShadingType'));
        if (!(type instanceof PDFNumber && (type.asNumber() === 2 || type.asNumber() === 3))) stuck = true;
      } else if (op === 'Do' && name) {
        const ref = dictOf(doc, res?.get(PDFName.of('XObject')))?.get(PDFName.of(name)), xs = look(doc, ref);
        /* (a picture under a soft mask, the mask's drawing reaching under a mark; a stencil painted with a tiling
           pattern too) */
        if (xs instanceof PDFStream && xs.dict.get(PDFName.of('Subtype'))?.toString() === '/Image' && (masked || (fillPat && xs.dict.get(PDFName.of('ImageMask'))?.toString() === 'true'))) {
          const um = mul(ctm, toShown);
          if (overlaps(boxOf([apply(um, 0, 0), apply(um, 1, 0), apply(um, 0, 1), apply(um, 1, 1)]))) { stuck = true; return; }
          continue;
        }
        if (!(xs instanceof PDFStream) || xs.dict.get(PDFName.of('Subtype'))?.toString() !== '/Form' || chain.includes(xs)) continue;
        const mx = numbers(doc, xs.dict.get(PDFName.of('Matrix'))), fm = (mx.length === 6 && mx.every(Number.isFinite) ? mx : [1, 0, 0, 1, 0, 0]) as M;
        const bb = numbers(doc, xs.dict.get(PDFName.of('BBox'))), m = mul(mul(fm, ctm), toShown);
        /* (a part drawn away from every mark is not read: it is cut to its own box) */
        if (bb.length === 4 && bb.every(Number.isFinite) && !overlaps(boxOf([apply(m, bb[0], bb[1]), apply(m, bb[2], bb[1]), apply(m, bb[0], bb[3]), apply(m, bb[2], bb[3])]))) continue;
        if (chain.length >= FORM_DEPTH || masked) { stuck = true; return; }
        const inner = text(doc, xs);
        if (inner === null) { stuck = true; return; }
        run(inner, dictOf(doc, xs.dict.get(PDFName.of('Resources'))) ?? res, mul(fm, ctm), null, [...chain, xs], state());
      }
    }
  };

  const parts = look(doc, page.node.get(PDFName.of('Contents')));
  const list = parts instanceof PDFArray ? parts.asArray() : parts ? [parts] : [];
  const srcs = list.map(p => text(doc, p));
  if (srcs.some(s => s === null)) return { ...none, stuck: true };
  const src = srcs.join('\n'), edits: [number, number, string][] = [];
  run(src, page.node.Resources(), [1, 0, 0, 1, 0, 0], edits, []);
  if (stuck) return { content: null, removed: removedN, stuck: true, text: textHit };
  if (!edits.length) return none;
  edits.sort((x, y) => x[0] - y[0]);
  let out = '', from = 0;
  for (const [a, b, put] of edits) { if (a < from) continue; out += src.slice(from, a) + ' ' + (put ? `${put} ` : ''); from = b; }
  out += src.slice(from);
  return { content: Uint8Array.from(out, c => c.charCodeAt(0) & 255), removed: removedN, stuck: false };
}
