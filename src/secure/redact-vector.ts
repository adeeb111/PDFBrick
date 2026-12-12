// Drawings under redaction marks: lines, shapes, a drawn signature, words turned into outlines, a shading. Each part of
// a path (a subpath) with a point inside a mark is looked at: one lying wholly inside a mark is taken out of the page's
// content (a shape left with no part is taken out with its paint), one running past a mark's edge cannot be cut
// cleanly, and the page is then made a picture instead. A part with no point inside any mark (a page's background, a
// table's line across the mark) shows nothing that cannot be seen around the mark, and stays. Drawings inside reused
// parts (form XObjects) are not cut: one under a mark makes the page a picture. The same reading is the check after
// redacting: anything it would still take out, or could not, means the redaction failed.
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFNumber, PDFRef, PDFStream, PDFRawStream, type PDFPage } from 'pdf-lib';
import { tokens, type M } from '../core/content';
import { decodeWhole } from '../inspect/stream';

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
  if (v instanceof PDFStream) { try { return new TextDecoder('latin1').decode((v as unknown as { getContents(): Uint8Array }).getContents()); } catch { return null; } }
  return null;
}

/** How far inside a mark a point must be to count (a point on its edge, like the corner of the black box, shows nothing). */
const EPS = 0.05;
const PAINT = new Set(['S', 's', 'f', 'F', 'f*', 'B', 'B*', 'b', 'b*', 'n']);
const BUILD = new Set(['m', 'l', 'c', 'v', 'y', 're', 'h']);
/** Work past which a page is not read further (a file made to take forever): it is made a picture. */
const MAX_OPS = 3_000_000, FORM_DEPTH = 12;

export interface VectorResult {
  /** the page's new content, when parts were taken out */
  content: Uint8Array | null;
  /** parts of paths, and shadings, taken out */
  removed: number;
  /** a drawing under a mark that cannot be taken out here: the page must be made a picture */
  stuck: boolean;
}

/** Reads page `page`'s drawings against the marks (`marks` in shown space, `toShown` from the page's own space to it). */
export function vectorUnder(doc: PDFDocument, page: PDFPage, marks: Box[], toShown: M): VectorResult {
  const none: VectorResult = { content: null, removed: 0, stuck: false };
  if (!marks.length) return none;
  const inside = (p: P) => marks.some(b => p.x > b.x + EPS && p.x < b.x + b.w - EPS && p.y > b.y + EPS && p.y < b.y + b.h - EPS);
  const within = (b: Box, p: P) => p.x >= b.x - EPS && p.x <= b.x + b.w + EPS && p.y >= b.y - EPS && p.y <= b.y + b.h + EPS;
  /* (a mark's own black box: each corner on one of its corners) */
  const ownBox = (pts: P[]) => marks.some(b => pts.length >= 4 && pts.every(p => [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].some(([x, y]) => Math.abs(p.x - x) <= EPS && Math.abs(p.y - y) <= EPS)));
  /** none: no point inside a mark; all: every point inside one mark; mixed: across a mark's edge */
  const kind = (pts: P[]): 'none' | 'all' | 'mixed' => !pts.some(inside) || ownBox(pts) ? 'none' : marks.some(b => pts.every(p => within(b, p))) ? 'all' : 'mixed';
  const overlaps = (r: Box) => marks.some(b => Math.min(r.x + r.w, b.x + b.w) - Math.max(r.x, b.x) > EPS && Math.min(r.y + r.h, b.y + b.h) - Math.max(r.y, b.y) > EPS);
  const boxOf = (pts: P[]): Box => { const xs = pts.map(p => p.x), ys = pts.map(p => p.y), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; };
  const { width: W, height: H } = page.getCropBox(), rot = page.getRotation().angle % 180 !== 0;
  const whole: Box = { x: -1e6, y: -1e6, w: 2e6 + (rot ? H : W), h: 2e6 + (rot ? W : H) };
  let ops = 0, stuck = false, removedN = 0;

  /** Reads one content stream. `edit` only for the page's own content; inside a reused part anything under a mark
   *  makes the page stuck. */
  const run = (src: string, res: PDFDict | undefined, ctm0: M, edits: [number, number][] | null, chain: unknown[]) => {
    let ctm = ctm0, clip: Box = whole;
    const stack: { ctm: M; clip: Box }[] = [];
    type Sub = { a: number; b: number; pts: P[]; moved: boolean };
    let subs: Sub[] = [], pathAt = -1, clipping = false, odd = false, closed = false, prevEnd = 0, lastName = '';
    const nums: number[] = [];
    const sub = () => subs[subs.length - 1];
    const add = (pts: P[], at: number, end: number, moved: boolean) => {
      if (pathAt < 0) pathAt = at;
      /* (after h or re a line starts a new part, from where the last one began) */
      if (moved || !subs.length || closed) subs.push({ a: at, b: end, pts: [], moved });
      closed = false;
      sub().pts.push(...pts); sub().b = end;
    };
    for (const tk of tokens(src)) {
      if (stuck) return;
      if (tk.t === 'num') { nums.push(tk.v); continue; }
      if (tk.t === 'name') { lastName = tk.v; continue; }
      if (tk.t !== 'op') continue;
      if (++ops > MAX_OPS) { stuck = true; return; }
      const op = tk.v, a = nums.splice(0), at = prevEnd, end = tk.end ?? prevEnd, name = lastName;
      prevEnd = end; lastName = '';
      const pt = (k: number) => apply(mul(ctm, toShown), a[k], a[k + 1]);
      if (BUILD.has(op)) {
        if (op === 'm' && a.length >= 2) add([pt(a.length - 2)], at, end, true);
        else if (op === 'l' && a.length >= 2) add([pt(a.length - 2)], at, end, false);
        else if ((op === 'v' || op === 'y') && a.length >= 4) add([pt(a.length - 4), pt(a.length - 2)], at, end, false);
        else if (op === 'c' && a.length >= 6) add([pt(a.length - 6), pt(a.length - 4), pt(a.length - 2)], at, end, false);
        else if (op === 're' && a.length >= 4) {
          const [x, y, w, h] = a.slice(-4);
          add([apply(mul(ctm, toShown), x, y), apply(mul(ctm, toShown), x + w, y), apply(mul(ctm, toShown), x + w, y + h), apply(mul(ctm, toShown), x, y + h)], at, end, true);
          closed = true;
        } else if (op === 'h' && subs.length) { sub().b = end; closed = true; }
        continue;
      }
      if (op === 'W' || op === 'W*') { clipping = true; continue; }
      if (PAINT.has(op)) {
        const parts = subs.filter(s => s.pts.length), kinds = parts.map(s => kind(s.pts));
        if (clipping && parts.length) {
          const b = boxOf(parts.flatMap(s => s.pts)), x = Math.max(clip.x, b.x), y = Math.max(clip.y, b.y);
          clip = { x, y, w: Math.max(0, Math.min(clip.x + clip.w, b.x + b.w) - x), h: Math.max(0, Math.min(clip.y + clip.h, b.y + b.h) - y) };
        }
        /* (a path only cutting what comes after, n, draws nothing itself) */
        if (op !== 'n' && kinds.some(k => k !== 'none')) {
          if (!edits || clipping || odd || kinds.includes('mixed')) stuck = true;
          else {
            const keep = parts.filter((_, k) => kinds[k] === 'none');
            /* (a part after one taken out that does not start with its own move would start from nowhere) */
            if (parts.some((s, k) => k > 0 && kinds[k - 1] === 'all' && kinds[k] === 'none' && !s.moved)) stuck = true;
            else if (!keep.length) { edits.push([pathAt, end]); removedN += parts.length; }
            else parts.forEach((s, k) => { if (kinds[k] === 'all') { edits.push([s.a, s.b]); removedN++; } });
          }
        }
        subs = []; pathAt = -1; clipping = false; odd = false; closed = false;
        continue;
      }
      /* (any other operator in the middle of a path: the path cannot be cut safely) */
      if (pathAt >= 0) odd = true;
      if (op === 'q') stack.push({ ctm, clip });
      else if (op === 'Q') { const s = stack.pop(); if (s) ({ ctm, clip } = s); }
      else if (op === 'cm' && a.length >= 6) ctm = mul(a.slice(-6) as M, ctm);
      else if (op === 'BT' || op === 'ET') { /* text is redact-text's */ }
      else if (op === 'sh' && name) {
        /* a shading paints all that the clip leaves: gone when that lies inside a mark; a plain gradient (axial or
           radial) across a mark's edge shows only what is seen around it; any other kind there (a mesh can hold a
           picture) makes the page a picture */
        if (!overlaps(clip)) continue;
        const corners = [{ x: clip.x, y: clip.y }, { x: clip.x + clip.w, y: clip.y }, { x: clip.x, y: clip.y + clip.h }, { x: clip.x + clip.w, y: clip.y + clip.h }];
        if (edits && marks.some(b => corners.every(p => within(b, p)))) { edits.push([at, end]); removedN++; continue; }
        const sd = dictOf(doc, dictOf(doc, res?.get(PDFName.of('Shading')))?.get(PDFName.of(name))), type = sd?.lookup(PDFName.of('ShadingType'));
        if (!(type instanceof PDFNumber && (type.asNumber() === 2 || type.asNumber() === 3))) stuck = true;
      } else if (op === 'Do' && name) {
        const ref = dictOf(doc, res?.get(PDFName.of('XObject')))?.get(PDFName.of(name)), xs = look(doc, ref);
        if (!(xs instanceof PDFStream) || xs.dict.get(PDFName.of('Subtype'))?.toString() !== '/Form' || chain.includes(xs)) continue;
        const mx = numbers(doc, xs.dict.get(PDFName.of('Matrix'))), fm = (mx.length === 6 && mx.every(Number.isFinite) ? mx : [1, 0, 0, 1, 0, 0]) as M;
        const bb = numbers(doc, xs.dict.get(PDFName.of('BBox'))), m = mul(mul(fm, ctm), toShown);
        /* (a part drawn away from every mark is not read: it is cut to its own box) */
        if (bb.length === 4 && bb.every(Number.isFinite) && !overlaps(boxOf([apply(m, bb[0], bb[1]), apply(m, bb[2], bb[1]), apply(m, bb[0], bb[3]), apply(m, bb[2], bb[3])]))) continue;
        if (chain.length >= FORM_DEPTH) { stuck = true; return; }
        const inner = text(doc, xs);
        if (inner === null) { stuck = true; return; }
        run(inner, dictOf(doc, xs.dict.get(PDFName.of('Resources'))) ?? res, mul(fm, ctm), null, [...chain, xs]);
      }
    }
  };

  const parts = look(doc, page.node.get(PDFName.of('Contents')));
  const list = parts instanceof PDFArray ? parts.asArray() : parts ? [parts] : [];
  const srcs = list.map(p => text(doc, p));
  if (srcs.some(s => s === null)) return { ...none, stuck: true };
  const src = srcs.join('\n'), edits: [number, number][] = [];
  run(src, page.node.Resources(), [1, 0, 0, 1, 0, 0], edits, []);
  if (stuck) return { content: null, removed: removedN, stuck: true };
  if (!edits.length) return none;
  edits.sort((x, y) => x[0] - y[0]);
  let out = '', from = 0;
  for (const [a, b] of edits) { if (a < from) continue; out += src.slice(from, a) + ' '; from = b; }
  out += src.slice(from);
  return { content: Uint8Array.from(out, c => c.charCodeAt(0) & 255), removed: removedN, stuck: false };
}
