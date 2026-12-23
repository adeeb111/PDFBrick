// Redaction that takes out only the letters under the marks. The page's content is read operator by operator; a
// text-showing operator that draws a glyph under a mark is written again without that glyph (a gap of its width in
// its place, so the letters after it stay where they were), and the words a marked span says it stands for
// (/ActualText, which Chrome writes around each Bangla or Hindi cluster) are emptied with it. Every other byte of the
// page stays as it was: its other words, their order, their fonts and their marks for reading. A page drawn in a way
// this cannot follow (a font whose glyph widths are not given, text in a form drawn by the page) is left to PDFium.
import { inlineImageEnd } from '../core/inline-image';
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFRef, PDFStream, PDFRawStream, PDFString, decodePDFRawStream, type PDFPage } from 'pdf-lib';
import { fontInfo, type FontInfo } from '../text/glyph-map';
import { plainContents } from '../inspect/stream';

type M = [number, number, number, number, number, number];
type Box = { x: number; y: number; w: number; h: number };
const mul = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const apply = (m: M, x: number, y: number) => ({ x: x * m[0] + y * m[2] + m[4], y: x * m[1] + y * m[3] + m[5] });

const look = (doc: PDFDocument, o: unknown) => (o instanceof PDFRef ? doc.context.lookup(o) : o);
const asDict = (doc: PDFDocument, o: unknown) => { const v = look(doc, o); return v instanceof PDFDict ? v : v instanceof PDFStream ? v.dict : undefined; };
function streamBytes(doc: PDFDocument, o: unknown): Uint8Array | null {
  const v = look(doc, o);
  if (v instanceof PDFRawStream) { try { return decodePDFRawStream(v).decode(); } catch { return null; } }
  if (v instanceof PDFStream) { try { return plainContents(v); } catch { return null; } }
  return null;
}

/* tokens with where they start and end in the content */
type Tok = { t: 'num'; v: number; a: number; b: number } | { t: 'name'; v: string; a: number; b: number } | { t: 'op'; v: string; a: number; b: number }
  | { t: 'str'; v: number[]; a: number; b: number } | { t: '['; a: number; b: number } | { t: ']'; a: number; b: number } | { t: 'dict'; a: number; b: number };
function* tokens(s: string): Generator<Tok> {
  let i = 0;
  const n = s.length;
  while (i < n) {
    const c = s[i], a = i;
    if (c === '%') { while (i < n && s[i] !== '\n' && s[i] !== '\r') i++; continue; }
    if (c <= ' ') { i++; continue; }
    if (c === '(') {
      const out: number[] = []; let depth = 1; i++;
      while (i < n && depth) {
        const ch = s[i];
        if (ch === '\\') {
          const e = s[i + 1]; i += 2;
          if (e >= '0' && e <= '7') { let o = e; while (o.length < 3 && s[i] >= '0' && s[i] <= '7') o += s[i++]; out.push(parseInt(o, 8) & 255); }
          else if (e === '\r') { if (s[i] === '\n') i++; }
          else if (e !== '\n') out.push(({ n: 10, r: 13, t: 9, b: 8, f: 12 } as Record<string, number>)[e] ?? e.charCodeAt(0));
          continue;
        }
        if (ch === '(') depth++; else if (ch === ')') { depth--; if (!depth) { i++; break; } }
        /* (a line break in a string is one byte: CR LF, or CR alone, is a newline) */
        if (ch === '\r') { out.push(10); i += s[i + 1] === '\n' ? 2 : 1; continue; }
        out.push(ch.charCodeAt(0) & 255); i++;
      }
      yield { t: 'str', v: out, a, b: i }; continue;
    }
    if (c === '<' && s[i + 1] === '<') {
      /* (a dictionary, nested ones and strings inside it skipped over whole) */
      let depth = 0;
      while (i < n) {
        if (s[i] === '<' && s[i + 1] === '<') { depth++; i += 2; continue; }
        if (s[i] === '>' && s[i + 1] === '>') { depth--; i += 2; if (!depth) break; continue; }
        if (s[i] === '(') { let d = 1; i++; while (i < n && d) { if (s[i] === '\\') i += 2; else { if (s[i] === '(') d++; else if (s[i] === ')') d--; i++; } } continue; }
        if (s[i] === '<') { while (i < n && s[i] !== '>') i++; i++; continue; }
        if (s[i] === '%') { while (i < n && s[i] !== '\n' && s[i] !== '\r') i++; continue; }
        i++;
      }
      yield { t: 'dict', a, b: i }; continue;
    }
    if (c === '<') {
      let j = i + 1, h = '';
      while (j < n && s[j] !== '>') { if (/[0-9a-fA-F]/.test(s[j])) h += s[j]; j++; }
      if (h.length % 2) h += '0';
      const out: number[] = []; for (let k = 0; k < h.length; k += 2) out.push(parseInt(h.slice(k, k + 2), 16));
      i = j + 1; yield { t: 'str', v: out, a, b: i }; continue;
    }
    if (c === '[') { i++; yield { t: '[', a, b: i }; continue; }
    if (c === ']') { i++; yield { t: ']', a, b: i }; continue; }
    if (c === '{' || c === '}' || c === ')' || c === '>') { i++; continue; }
    if (c === '/') { let j = i + 1; while (j < n && !/[\s/[\]<>(){}%]/.test(s[j])) j++; yield { t: 'name', v: s.slice(i + 1, j), a, b: j }; i = j; continue; }
    let j = i; while (j < n && !/[\s/[\]<>(){}%]/.test(s[j])) j++;
    /* (a byte read as white space by the pattern but not by the test above, such as 0xA0, is stepped over: else the
       scan would never move on) */
    if (j === i) { i++; continue; }
    const w = s.slice(i, j); i = j;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) { yield { t: 'num', v: parseFloat(w), a, b: j }; continue; }
    if (w === 'BI') { i = inlineImageEnd(s, i); continue; }
    yield { t: 'op', v: w, a, b: j };
  }
}

const hex = (codes: number[]) => `<${codes.map(c => c.toString(16).padStart(2, '0')).join('')}>`;
const fmt = (v: number) => (Math.round(v * 1000) / 1000).toString();

/* where a marked span's words for its glyphs are (/ActualText, /Alt, /E) in its property list: each value's place */
function wordsIn(src: string, from: number, to: number): [number, number][] {
  const out: [number, number][] = [], re = /\/(ActualText|Alt|E)(?=[\s(<])\s*/g;
  re.lastIndex = from;
  for (let m = re.exec(src); m && m.index < to; m = re.exec(src)) {
    const a = m.index + m[0].length;
    let b = a;
    if (src[a] === '(') {
      /* (balanced brackets, escapes skipped, as the string itself is read) */
      let depth = 0;
      for (; b < to; b++) { if (src[b] === '\\') { b++; continue; } if (src[b] === '(') depth++; else if (src[b] === ')' && !--depth) { b++; break; } }
    } else if (src[a] === '<' && src[a + 1] !== '<') { b = src.indexOf('>', a) + 1; if (!b) continue; }
    else continue;
    out.push([a, b]);
  }
  return out;
}

/* whether a form draws text, in itself or in a form it draws (or cannot be read to tell) */
function formHasText(doc: PDFDocument, xs: PDFStream, depth: number): boolean {
  if (depth > 4) return true;
  const inner = streamBytes(doc, xs);
  if (!inner) return true;
  const src = new TextDecoder('latin1').decode(inner);
  if (/\b(Tj|TJ)\b|[)>\]]\s*["']/.test(src)) return true;
  const res = asDict(doc, xs.dict.get(PDFName.of('Resources')));
  for (const m of src.matchAll(/\/([^\s/[\]<>(){}%]+)\s+Do\b/g)) {
    const x = look(doc, asDict(doc, res?.get(PDFName.of('XObject')))?.get(PDFName.of(m[1])));
    if (x instanceof PDFStream && x.dict.get(PDFName.of('Subtype'))?.toString() === '/Form' && formHasText(doc, x, depth + 1)) return true;
  }
  return false;
}

/* a page's own copy of its named property lists, without the words of those a glyph that went was in */
function ownProperties(doc: PDFDocument, page: Pick<PDFPage, 'node'>, names: Set<string>) {
  const res = page.node.Resources();
  if (!res) return;
  const mine = res.clone(doc.context), props = asDict(doc, mine.get(PDFName.of('Properties')));
  if (!props) return;
  const copy = props.clone(doc.context);
  for (const n of names) {
    const d = asDict(doc, copy.get(PDFName.of(n)));
    if (!d) continue;
    const own = d.clone(doc.context);
    for (const k of ['ActualText', 'Alt', 'E']) if (own.has(PDFName.of(k))) own.set(PDFName.of(k), PDFString.of(''));
    copy.set(PDFName.of(n), doc.context.register(own));
  }
  mine.set(PDFName.of('Properties'), copy);
  page.node.set(PDFName.of('Resources'), mine);
}

/** Each font's widths, by its name in a resources list (for redact-vector, which looks at what paints the letters). */
export function fontWidths(doc: PDFDocument): (res: PDFDict | undefined, name: string) => FontInfo | null {
  const fonts = new Map<PDFDict, FontInfo | null>();
  return (res, name) => {
    const fd = asDict(doc, asDict(doc, res?.get(PDFName.of('Font')))?.get(PDFName.of(name)));
    if (!fd) return null;
    if (!fonts.has(fd)) { let f: FontInfo | null = null; try { f = fontInfo(doc, fd, true); } catch { f = null; } fonts.set(fd, f); }
    return fonts.get(fd)!;
  };
}

/** A page's content with the glyphs whose middle is inside a mark taken out (marks in PDF space). Null when the page
 *  draws text this cannot follow; else the new content and how many glyphs went. `past.goes`: which glyphs go, in place
 *  of those under the marks (a reused part with such text is not followed; one without is left as it is). */
export function redactPageText(doc: PDFDocument, page: Pick<PDFPage, 'node'>, marks: Box[], past?: { goes: (glyph: Box) => boolean; from?: M; depth?: number }): { content: Uint8Array; removed: number } | null {
  const fonts = new Map<PDFDict, FontInfo | null>();
  const parts = look(doc, page.node.get(PDFName.of('Contents')));
  const list = parts instanceof PDFArray ? parts.asArray() : parts ? [parts] : [];
  const bytes = list.map(p => streamBytes(doc, p));
  if (bytes.some(b => !b)) return null;
  /* (the streams together, as the page draws them: one content) */
  const src = bytes.map(b => new TextDecoder('latin1').decode(b!)).join('\n');
  const res = page.node.Resources();
  const fontOf = (name: string) => {
    const fd = asDict(doc, asDict(doc, res?.get(PDFName.of('Font')))?.get(PDFName.of(name)));
    if (!fd) return null;
    if (!fonts.has(fd)) { let f: FontInfo | null = null; try { f = fontInfo(doc, fd, true); } catch { f = null; } fonts.set(fd, f); }
    return fonts.get(fd)!;
  };
  /* (a glyph under a mark: most of its width across inside it, and a good part of its height: a sign standing past a
     word's box, or a reader's text drawn a point high, goes with its word; the next line's letters do not) */
  const under = (g: Box) => past ? past.goes(g) : marks.some(b => {
    const ox = Math.min(g.x + g.w, b.x + b.w) - Math.max(g.x, b.x), oy = Math.min(g.y + g.h, b.y + b.h) - Math.max(g.y, b.y);
    return (g.w < 0.01 ? g.x >= b.x && g.x <= b.x + b.w : ox >= g.w * 0.4) && oy >= Math.min(g.h * 0.25, b.h * 0.5);
  });
  /* (whether a box lies on a mark at all) */
  const touches = (g: Box) => marks.some(b => Math.min(g.x + g.w, b.x + b.w) > Math.max(g.x, b.x) && Math.min(g.y + g.h, b.y + b.h) > Math.max(g.y, b.y));
  /* edits: [from, to, text] in the content */
  const edits: [number, number, string][] = [];
  let ctm: M = past?.from ?? [1, 0, 0, 1, 0, 0], tm: M = [1, 0, 0, 1, 0, 0], tlm: M = [1, 0, 0, 1, 0, 0];
  let font: FontInfo | null = null, unknownFont = false, size = 0, tc = 0, tw = 0, th = 1, tl = 0, rise = 0, removed = 0;
  const stack: { ctm: M; font: FontInfo | null; unknownFont: boolean; size: number; tc: number; tw: number; th: number; tl: number; rise: number }[] = [];
  /* marked spans open, with where an /ActualText string is in each, and whether a glyph inside went */
  const spans: { at: [number, number][]; prop: string | null; hit: boolean }[] = [];
  /* named property lists (/Span /P0 BDC) a glyph that went was in: the page gets its own copy, without their words */
  const props = new Set<string>();
  let args: Tok[] = [], arr: Tok[] | null = null, arrStart = 0, failed = false;
  /* one string's glyphs: kept, or a gap of their width; true when any went */
  const showOne = (codes: number[], out: (string | number)[]) => {
    const f = font!;
    let keep: number[] = [], any = false;
    for (let k = 0; k < codes.length; k += f.twoByte ? 2 : 1) {
      const code = f.twoByte ? (codes[k] << 8) | (codes[k + 1] ?? 0) : codes[k], w = f.width(code);
      const trm = mul(mul([size * th, 0, 0, size, 0, rise], tm), ctm);
      /* (the glyph's box, from a fifth of the size below the baseline to four fifths above, as it stands on the page) */
      const corners = [[0, -0.2], [w / 1000, -0.2], [0, 0.8], [w / 1000, 0.8]].map(([x, y]) => apply(trm, x, y));
      const gx = Math.min(...corners.map(p => p.x)), gy = Math.min(...corners.map(p => p.y));
      const glyph = { x: gx, y: gy, w: Math.max(...corners.map(p => p.x)) - gx, h: Math.max(...corners.map(p => p.y)) - gy };
      const adv = ((w / 1000) * size + tc + (!f.twoByte && code === 32 ? tw : 0)) * th;
      if (under(glyph)) {
        any = true; removed++;
        if (keep.length) { out.push(hex(keep)); keep = []; }
        /* (the gap, in thousandths of the size, as a TJ number: minus its width) */
        out.push(size * th ? -(adv / (size * th)) * 1000 : 0);
        for (const s of spans) s.hit = true;
      } else keep.push(...(f.twoByte ? [codes[k], codes[k + 1]].filter(x => x !== undefined) : [codes[k]]));
      tm = mul([1, 0, 0, 1, adv, 0], tm);
    }
    if (keep.length) out.push(hex(keep));
    return any;
  };
  /* (neighbouring numbers written as one: a gap keeps only its whole width, never the width of each letter that went,
     which with the font would narrow down what was there) */
  const write = (out: (string | number)[]) => {
    const merged: (string | number)[] = [];
    for (const x of out) { const last = merged[merged.length - 1]; if (typeof x === 'number' && typeof last === 'number') merged[merged.length - 1] = last + x; else merged.push(x); }
    return merged.some(x => typeof x === 'string') ? `[${merged.map(x => (typeof x === 'number' ? fmt(x) : x)).join(' ')}] TJ` : '';
  };
  /* the gap at the end of a text operator, not yet written, in text space along the line: one removed run of letters
     can span several operators, and is written once, before the next letters kept on the same line (a move to another
     line, Td, T* or Tm, starts from the line and not from where the text got to, so there it is not needed at all) */
  let pending = 0;
  const textOp = (from: number, to: number, pre: string, strs: (number[] | number)[]) => {
    /* (text before any font is chosen, or in one that cannot be followed: the page is not followed) */
    if (!font) { failed = true; return; }
    const out: (string | number)[] = []; let any = false;
    if (pending) {
      if (!(size * th)) { failed = true; return; }
      out.push(-(pending / (size * th)) * 1000); pending = 0;
    }
    const carried = out.length > 0;
    for (const p of strs) {
      if (typeof p === 'number') { tm = mul([1, 0, 0, 1, (-p / 1000) * size * th, 0], tm); out.push(p); }
      else any = showOne(p, out) || any;
    }
    if (!any && !carried) return;
    if (any) {
      /* (the gap after the last letters kept waits for the next ones) */
      while (typeof out[out.length - 1] === 'number') pending += (-(out.pop() as number) / 1000) * size * th;
    }
    edits.push([from, to, pre + write(out)]);
  };
  for (const tk of tokens(src)) {
    if (tk.t === '[') { arr = []; arrStart = tk.a; continue; }
    if (tk.t === ']') { if (arr) args.push({ t: 'dict', a: arrStart, b: tk.b, ...{ items: arr } } as unknown as Tok); arr = null; continue; }
    if (arr) { arr.push(tk); continue; }
    if (tk.t !== 'op') { args.push(tk); continue; }
    const op = tk.v, a = args, from = a.length ? a[0].a : tk.a; args = [];
    const n = (k: number) => { const x = a[a.length - k]; return x && x.t === 'num' ? x.v : 0; };
    switch (op) {
      case 'q': stack.push({ ctm, font, unknownFont, size, tc, tw, th, tl, rise }); break;
      case 'Q': { const s = stack.pop(); if (s) ({ ctm, font, unknownFont, size, tc, tw, th, tl, rise } = s); break; }
      case 'cm': ctm = mul([n(6), n(5), n(4), n(3), n(2), n(1)], ctm); break;
      case 'BT': case 'ET': tm = [1, 0, 0, 1, 0, 0]; tlm = tm; pending = 0; break;
      case 'Tf': { const nm = a[a.length - 2]; font = nm?.t === 'name' ? fontOf(nm.v) : null; unknownFont = !font; size = n(1); break; }
      case 'Tc': tc = n(1); break;
      case 'Tw': tw = n(1); break;
      case 'Tz': th = n(1) / 100; break;
      case 'TL': tl = n(1); break;
      case 'Ts': rise = n(1); break;
      case 'Td': tlm = mul([1, 0, 0, 1, n(2), n(1)], tlm); tm = tlm; pending = 0; break;
      case 'TD': tl = -n(1); tlm = mul([1, 0, 0, 1, n(2), n(1)], tlm); tm = tlm; pending = 0; break;
      case 'Tm': tlm = [n(6), n(5), n(4), n(3), n(2), n(1)]; tm = tlm; pending = 0; break;
      case 'T*': tlm = mul([1, 0, 0, 1, 0, -tl], tlm); tm = tlm; pending = 0; break;
      case 'Tj': { const s = a[a.length - 1]; if (s?.t === 'str') textOp(from, tk.b, '', [s.v]); break; }
      case "'": case '"': {
        let pre = 'T* ';
        /* (the spacing as the page wrote it, not rounded: it goes on for the text after) */
        if (op === '"') { tw = n(3); tc = n(2); const w = a[a.length - 3], c = a[a.length - 2]; pre = `${w ? src.slice(w.a, w.b) : '0'} Tw ${c ? src.slice(c.a, c.b) : '0'} Tc T* `; }
        tlm = mul([1, 0, 0, 1, 0, -tl], tlm); tm = tlm; pending = 0;
        const s = a[a.length - 1]; if (s?.t === 'str') textOp(from, tk.b, pre, [s.v]);
        break;
      }
      case 'TJ': {
        const list = (a[a.length - 1] as unknown as { items?: Tok[] })?.items;
        if (list) textOp(from, tk.b, '', list.map(x => (x.t === 'num' ? x.v : x.t === 'str' ? x.v : 0)));
        break;
      }
      case 'BDC': {
        /* (where the span's /ActualText string is, to empty it if a glyph inside goes) */
        const d = a.find(x => x.t === 'dict'), nm = a[a.length - 1];
        spans.push({ at: d ? wordsIn(src, d.a, d.b) : [], prop: !d && nm?.t === 'name' ? nm.v : null, hit: false }); break;
      }
      case 'BMC': spans.push({ at: [], prop: null, hit: false }); break;
      case 'EMC': { const s = spans.pop(); if (s?.hit) { for (const [f, t] of s.at) edits.push([f, t, '()']); if (s.prop) props.add(s.prop); } break; }
      case 'Do': {
        /* (a form drawn by the page with text in it, under a mark: not followed) */
        const nm = a[a.length - 1];
        const xs = nm?.t === 'name' ? look(doc, asDict(doc, res?.get(PDFName.of('XObject')))?.get(PDFName.of(nm.v))) : null;
        /* (one that draws text where a mark is: a stamp elsewhere on the page is left alone) */
        if (xs instanceof PDFStream && formHasText(doc, xs, 0)) {
          const bb = look(doc, xs.dict.get(PDFName.of('BBox'))), mx = look(doc, xs.dict.get(PDFName.of('Matrix')));
          const box = bb instanceof PDFArray ? bb.asArray().map(v => (look(doc, v) as { asNumber?: () => number })?.asNumber?.() ?? 0) : null;
          const fm = (mx instanceof PDFArray ? mx.asArray().map(v => (look(doc, v) as { asNumber?: () => number })?.asNumber?.() ?? 0) : [1, 0, 0, 1, 0, 0]) as M;
          if (past) {
            const own = asDict(doc, xs.dict.get(PDFName.of('Resources'))) ?? res, node = { get: () => xs, Resources: () => own, set: () => {} } as unknown as PDFPage['node'];
            const inside = (past.depth ?? 0) < 8 ? redactPageText(doc, { node }, marks, { goes: past.goes, from: mul(fm, ctm), depth: (past.depth ?? 0) + 1 }) : null;
            if (!inside || inside.removed) failed = true;
          } else if (!box || box.length < 4) failed = true;
          else {
            const pts = [[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]].map(([x, y]) => apply(mul(fm, ctm), x, y));
            const x0 = Math.min(...pts.map(p => p.x)), y0 = Math.min(...pts.map(p => p.y));
            if (touches({ x: x0, y: y0, w: Math.max(...pts.map(p => p.x)) - x0, h: Math.max(...pts.map(p => p.y)) - y0 })) failed = true;
          }
        }
        break;
      }
    }
    if (failed) return null;
  }
  /* (a span still open at the end) */
  for (const s of spans) if (s.hit) { for (const [f, t] of s.at) edits.push([f, t, '()']); if (s.prop) props.add(s.prop); }
  if (props.size) ownProperties(doc, page, props);
  edits.sort((x, y) => x[0] - y[0]);
  let out = '', at = 0;
  for (const [f, t, w] of edits) { if (f < at) continue; out += src.slice(at, f) + w; at = t; }
  out += src.slice(at);
  const content = new Uint8Array(out.length);
  for (let k = 0; k < out.length; k++) content[k] = out.charCodeAt(k) & 255;
  return { content, removed };
}

/** Takes out of page `page`'s fonts those its content no longer chooses (Tf), in its own content or in a reused part
 *  that uses the page's fonts: a font only the removed words were set in still holds their letters (its glyphs and the
 *  list naming them), and is then left for the save to drop. The page gets its own copy of its resources first. A page
 *  that cannot be read whole keeps every font. The fonts let go are added to `letGo`. */
export function dropUnusedFonts(doc: PDFDocument, page: PDFPage, letGo?: Set<PDFRef | PDFDict>): number {
  const res = page.node.Resources(), fonts = asDict(doc, res?.get(PDFName.of('Font')));
  if (!res || !fonts) return 0;
  /* (a font named from a graphics state, rare, is not followed: every font stays) */
  const gs = asDict(doc, res.get(PDFName.of('ExtGState')));
  if (gs?.entries().some(([, v]) => asDict(doc, v)?.has(PDFName.of('Font')))) return 0;
  const used = new Set<string>();
  let whole = true;
  /* a font counts as used where it draws a letter: a font chosen (Tf) whose words all went draws nothing */
  const read = (src: string, own: PDFDict | undefined, depth: number, chain: unknown[]) => {
    let last = '', font = '', shown = false;
    const stack: string[] = [];
    for (const tk of tokens(src)) {
      if (tk.t === 'name') { last = tk.v; continue; }
      if (tk.t === 'str') { if (tk.v.length) shown = true; continue; }
      if (tk.t !== 'op') continue;
      const op = tk.v;
      if (op === 'q') stack.push(font);
      else if (op === 'Q') font = stack.pop() ?? font;
      else if (op === 'Tf' && last) font = last;
      else if ((op === 'Tj' || op === 'TJ' || op === "'" || op === '"') && shown && font) used.add(font);
      else if (op === 'Do' && last) {
        const xs = look(doc, asDict(doc, own?.get(PDFName.of('XObject')))?.get(PDFName.of(last)));
        /* (a part with resources of its own uses its own fonts) */
        if (xs instanceof PDFStream && xs.dict.get(PDFName.of('Subtype'))?.toString() === '/Form' && !asDict(doc, xs.dict.get(PDFName.of('Resources'))) && !chain.includes(xs)) {
          const inner = streamBytes(doc, xs);
          if (!inner || depth > 8) whole = false; else read(new TextDecoder('latin1').decode(inner), own, depth + 1, [...chain, xs]);
        }
      }
      last = ''; shown = false;
    }
  };
  const parts = look(doc, page.node.get(PDFName.of('Contents')));
  for (const p of parts instanceof PDFArray ? parts.asArray() : parts ? [parts] : []) {
    const b = streamBytes(doc, p);
    if (!b) return 0;
    read(new TextDecoder('latin1').decode(b), res, 0, []);
  }
  /* (a comment's or field's look with no resources of its own may use the page's) */
  const annots = look(doc, page.node.get(PDFName.of('Annots')));
  if (annots instanceof PDFArray) for (const a of annots.asArray()) {
    const ap = asDict(doc, asDict(doc, a)?.get(PDFName.of('AP')));
    for (const [, v] of ap?.entries() ?? []) {
      const looks = look(doc, v), list = looks instanceof PDFStream ? [looks] : looks instanceof PDFDict ? looks.entries().map(([, x]) => look(doc, x)) : [];
      for (const s of list) if (s instanceof PDFStream && !asDict(doc, s.dict.get(PDFName.of('Resources')))) { const b = streamBytes(doc, s); if (!b) whole = false; else read(new TextDecoder('latin1').decode(b), res, 0, [s]); }
    }
  }
  if (!whole) return 0;
  const gone = fonts.keys().filter(k => !used.has(k.asString().slice(1)));
  if (!gone.length) return 0;
  /* (a name still chosen with nothing drawn in it points at a plain standard font, which holds no letters of its own,
     so no reader finds the font missing) */
  const mine = res.clone(doc.context), own = fonts.clone(doc.context), plain = doc.context.register(doc.context.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica' }));
  /* (a font written in the list itself is let go as that dictionary: a list the page inherits or shares names it so too) */
  for (const k of gone) { const was = fonts.get(k); if (was instanceof PDFRef || was instanceof PDFDict) letGo?.add(was); own.set(k, plain); }
  mine.set(PDFName.of('Font'), own);
  page.node.set(PDFName.of('Resources'), mine);
  return gone.length;
}
