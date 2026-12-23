// A small PDF content-stream reader: finds where pictures are drawn (and counts what else is
// there) by following the graphics state. Used by Rebuild (pictures in Word/PowerPoint) and
// PDF Detective (hidden or off-page content).
import { visibleBox } from './page-size';
import { PDFDocument, PDFName, PDFDict, PDFRef, PDFArray, PDFRawStream, PDFStream, PDFNumber, type PDFPage } from 'pdf-lib';
import { displayMatrix } from '../draw/pdf';
import { collectGarbage } from './gc';
import { inlineImageEnd } from './inline-image';
import { decodeWhole } from '../inspect/stream';

export type M = [number, number, number, number, number, number];
const mul = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const inv = (m: M): M => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
const apply = (m: M, x: number, y: number) => ({ x: x * m[0] + y * m[2] + m[4], y: x * m[1] + y * m[3] + m[5] });

export interface PlacedImage { name: string; ref: PDFRef | null; x: number; y: number; w: number; h: number; filter: string; pxW: number; pxH: number;
  /** how it is placed: from the picture's unit square (its bottom left corner at 0,0) to the displayed page, so a turned or mirrored picture is known as one */ m: M;
  /** the reused drawings (form XObjects) it is inside, outermost first, by the name each is drawn with */ within: string[] }
export interface PageScan { images: PlacedImage[]; textOps: number; invisibleText: number; whiteText: number; offPage: number; ops: number; forms: number; strokes: number; thinStrokes: number;
  /** reused drawings not looked inside (nested past FORM_DEPTH): what they draw is not counted */ cut: number }

/** How deep reused drawings inside one another are followed. */
const FORM_DEPTH = 24;
/** Listed as the drawing a picture is inside when it is drawn by a comment's or field's look (its appearance), not by
 *  the page: no name in the page's own list. */
export const IN_APPEARANCE = '\u0000AP';

export type Tok = ({ t: 'num'; v: number } | { t: 'name'; v: string } | { t: 'op'; v: string } | { t: 'other' }) & { at?: number; end?: number };

/** The content read as tokens: strings, comments and the data of inline pictures are stepped over, never read as operators. */
export function* tokens(s: string): Generator<Tok> {
  let i = 0;
  const n = s.length;
  while (i < n) {
    const c = s[i];
    if (c === '%') { while (i < n && s[i] !== '\n' && s[i] !== '\r') i++; continue; }
    if (c <= ' ') { i++; continue; }
    /* (a string's place is given, for a reader that needs its bytes) */
    if (c === '(') { const at = i; let depth = 1; i++; while (i < n && depth) { if (s[i] === '\\') i += 2; else { if (s[i] === '(') depth++; else if (s[i] === ')') depth--; i++; } } yield { t: 'other', at, end: i }; continue; }
    if (c === '<' && s[i + 1] === '<') { i += 2; yield { t: 'other' }; continue; }
    if (c === '>' && s[i + 1] === '>') { i += 2; yield { t: 'other' }; continue; }
    if (c === '<') { const at = i; while (i < n && s[i] !== '>') i++; i++; yield { t: 'other', at, end: i }; continue; }
    if (c === '[' || c === ']' || c === '{' || c === '}') { i++; yield { t: 'other' }; continue; }
    if (c === '/') { let j = i + 1; while (j < n && !/[\s/[\]<>(){}%]/.test(s[j])) j++; yield { t: 'name', v: s.slice(i + 1, j), at: i, end: j }; i = j; continue; }
    let j = i; while (j < n && !/[\s/[\]<>(){}%]/.test(s[j])) j++;
    // a stray ')' or '>' is not a token: step over it, or the scan would never move on
    if (j === i) { i++; yield { t: 'other' }; continue; }
    const w = s.slice(i, j); i = j;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) { yield { t: 'num', v: parseFloat(w) }; continue; }
    if (w === 'BI') { i = inlineImageEnd(s, i); yield { t: 'op', v: 'BI', at: j - 2, end: i }; continue; }
    yield { t: 'op', v: w, at: j - w.length, end: j };
  }
}

/** A stream's content as text ('' when it cannot be unpacked). */
export function streamText(doc: PDFDocument, obj: unknown): string {
  return readStream(doc, obj) ?? '';
}

/** The decoded text of a content stream (or of several), or null when any part cannot be decoded (a filter pdf-lib
 *  does not know): a writer must then leave the stream as it is, not replace it with what little it could read. */
function readStream(doc: PDFDocument, obj: unknown): string | null {
  const o = obj instanceof PDFRef ? doc.context.lookup(obj) : obj;
  if (o instanceof PDFArray) { const parts = o.asArray().map(x => readStream(doc, x)); return parts.some(p => p === null) ? null : parts.join('\n'); }
  /* (unpacked with a ceiling: a stream that would grow past 256 MB, as an LZW or Flate one made to can, is left as it is) */
  if (o instanceof PDFRawStream) { try { return new TextDecoder('latin1').decode(decodeWhole(o, 256 << 20)); } catch { return null; } }
  /* (one drawn since the file was read is packed only when it is saved) */
  if (o instanceof PDFStream) { const w = o as unknown as { getContents(): Uint8Array; getUnencodedContents?(): Uint8Array }; try { return new TextDecoder('latin1').decode(w.getUnencodedContents?.() ?? w.getContents()); } catch { return null; } }
  return '';
}

const lookupDict = (doc: PDFDocument, o: unknown): PDFDict | undefined => { const v = o instanceof PDFRef ? doc.context.lookup(o) : o; return v instanceof PDFDict ? v : undefined; };

/** The short filter names an inline picture may use, by their full names. */
const INLINE_FILTERS: Record<string, string> = { AHx: 'ASCIIHexDecode', A85: 'ASCII85Decode', LZW: 'LZWDecode', Fl: 'FlateDecode', RL: 'RunLengthDecode', CCF: 'CCITTFaxDecode', DCT: 'DCTDecode' };

/** Reads one page. Image boxes come back in displayed page space (top-left origin, y down, points). Inline pictures
 *  are listed too, with no ref. */
export function scanPage(doc: PDFDocument, page: PDFPage): PageScan {
  const out: PageScan = { images: [], textOps: 0, invisibleText: 0, whiteText: 0, offPage: 0, ops: 0, forms: 0, strokes: 0, thinStrokes: 0, cut: 0 };
  const toDisplay = inv(displayMatrix(page));
  /* (displayed space is the crop box, as readers show it: a picture past the crop box is off the page) */
  const { width: W, height: H } = visibleBox(page), rot = page.getRotation().angle % 180 !== 0;
  const DW = rot ? H : W, DH = rot ? W : H;
  const resources = page.node.Resources();
  /** A picture drawn into the unit square under the matrix: its box on the displayed page, or off the page. */
  const placed = (im: Omit<PlacedImage, 'x' | 'y' | 'w' | 'h' | 'm'>, ctm: M) => {
    const full = mul(ctm, toDisplay);
    const pts = [apply(full, 0, 0), apply(full, 1, 0), apply(full, 0, 1), apply(full, 1, 1)];
    const x1 = Math.min(...pts.map(p => p.x)), x2 = Math.max(...pts.map(p => p.x)), y1 = Math.min(...pts.map(p => p.y)), y2 = Math.max(...pts.map(p => p.y));
    if (x2 < 0 || y2 < 0 || x1 > DW || y1 > DH) out.offPage++; else out.images.push({ ...im, x: x1, y: y1, w: x2 - x1, h: y2 - y1, m: full });
  };
  /* (a size may be kept as an object of its own, or be missing in a damaged file) */
  const size = (d: PDFDict, k: string) => { const v = d.lookup(PDFName.of(k)); return v instanceof PDFNumber ? v.asNumber() : 0; };
  const run = (src: string, res: PDFDict | undefined, ctm0: M, within: string[], chain: unknown[] = []) => {
    let ctm = ctm0;
    const stack: { ctm: M; tr: number; white: boolean; lw: number }[] = [];
    let tr = 0, white = false, lw = 1;
    const nums: number[] = [];
    let name = '';
    for (const tk of tokens(src)) {
      if (tk.t === 'num') { nums.push(tk.v); continue; }
      if (tk.t === 'name') { name = tk.v; continue; }
      if (tk.t === 'other') { continue; }
      out.ops++;
      // an operator takes the operands before it: a name is used once, so a bare Do later does not reuse it
      const op = tk.v, a = nums.splice(0), lastName = name;
      name = '';
      if (op === 'q') stack.push({ ctm, tr, white, lw });
      else if (op === 'Q') { const s = stack.pop(); if (s) ({ ctm, tr, white, lw } = s); }
      else if (op === 'w' && a.length) lw = a[a.length - 1];
      // a stroke thinner than a quarter point on the page (0 is the thinnest the printer can make) may vanish or break
      else if (op === 'S' || op === 's' || op === 'B' || op === 'B*' || op === 'b' || op === 'b*') { out.strokes++; if (lw * Math.sqrt(Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2])) < 0.25) out.thinStrokes++; }
      else if (op === 'cm' && a.length >= 6) ctm = mul(a.slice(-6) as M, ctm);
      else if (op === 'Tr' && a.length) tr = a[a.length - 1];
      else if (op === 'g' || op === 'rg' || op === 'k') white = op === 'k' ? a.every(v => v === 0) : a.length > 0 && a.every(v => v >= 0.97);
      // a fill colour in the current colour space: 1 value grey, 3 RGB, 4 CMYK (a pattern, with no values, is not white);
      // choosing a colour space resets the colour to black
      else if (op === 'sc' || op === 'scn') white = a.length === 4 ? a.every(v => v === 0) : (a.length === 1 || a.length === 3) && a.every(v => v >= 0.97);
      else if (op === 'cs') white = false;
      else if (op === 'Tj' || op === 'TJ' || op === "'" || op === '"') { out.textOps++; if (tr === 3 || tr === 7) out.invisibleText++; else if (white) out.whiteText++; }
      else if (op === 'BI' && tk.at !== undefined && tk.end !== undefined) {
        // an inline picture (BI <dictionary> ID <data> EI), common in scans and printer output: placed like an image
        // XObject, with its size and filter from the dictionary's short or long keys
        const head = src.slice(tk.at + 2, tk.end).split(/\sID[\s]/)[0];
        const num = (re: RegExp) => Number(re.exec(head)?.[1] ?? 0);
        const fm = /\/(?:F|Filter)\s*(\[[^\]]*\]|\/[\w.]+)/.exec(head)?.[1] ?? '';
        const f = [...fm.matchAll(/\/([\w.]+)/g)].pop()?.[1] ?? '';
        placed({ name: 'inline', ref: null, filter: INLINE_FILTERS[f] ?? f, pxW: num(/\/(?:W|Width)\s+(\d+)/), pxH: num(/\/(?:H|Height)\s+(\d+)/), within }, ctm);
      }
      else if (op === 'Do' && lastName) {
        const xo = lookupDict(doc, lookupDict(doc, res?.get(PDFName.of('XObject')))?.get(PDFName.of(lastName)));
        const ref = lookupDict(doc, res?.get(PDFName.of('XObject')))?.get(PDFName.of(lastName));
        const stream = ref instanceof PDFRef ? doc.context.lookup(ref) : null;
        const dict = stream instanceof PDFStream ? stream.dict : xo;
        const sub = dict?.get(PDFName.of('Subtype'))?.toString();
        if (sub === '/Image') {
          const f = dict!.get(PDFName.of('Filter'));
          placed({ name: lastName, ref: ref instanceof PDFRef ? ref : null, filter: (f instanceof PDFArray ? f.get(f.size() - 1) : f)?.toString().slice(1) ?? '', pxW: size(dict!, 'Width'), pxH: size(dict!, 'Height'), within }, ctm);
        } else if (sub === '/Form' && stream && chain.includes(stream)) {
          /* (a drawing that draws itself: followed once) */
        } else if (sub === '/Form' && stream && within.length >= FORM_DEPTH) out.cut++;
        else if (sub === '/Form' && stream) {
          out.forms++;
          const mx = dict!.lookup(PDFName.of('Matrix')), ns = mx instanceof PDFArray ? mx.asArray().map((_, k) => { const v = mx.lookup(k); return v instanceof PDFNumber ? v.asNumber() : NaN; }) : [];
          const mtx = ns.length === 6 && ns.every(Number.isFinite) ? ns as M : undefined;
          run(streamText(doc, stream), lookupDict(doc, dict!.get(PDFName.of('Resources'))) ?? res, mtx ? mul(mtx, ctm) : ctm, [...within, lastName], [...chain, stream]);
        }
      }
    }
  };
  run(streamText(doc, page.node.get(PDFName.of('Contents'))), resources, [1, 0, 0, 1, 0, 0], []);
  // what comments, stamps and field boxes draw (their normal look), placed in their boxes as a reader places them
  const nums = (o: unknown) => (o instanceof PDFArray ? o.asArray().map((_, k) => { const v = o.lookup(k); return v instanceof PDFNumber ? v.asNumber() : NaN; }) : []);
  const annots = page.node.lookup(PDFName.of('Annots'));
  if (annots instanceof PDFArray) for (let k = 0; k < annots.size(); k++) {
    const a = annots.lookup(k);
    if (!(a instanceof PDFDict)) continue;
    /* (hidden, or never shown on screen) */
    const f = a.lookup(PDFName.of('F'));
    if (f instanceof PDFNumber && (f.asNumber() & 34)) continue;
    const ap = a.lookup(PDFName.of('AP'));
    let look: unknown = ap instanceof PDFDict ? ap.lookup(PDFName.of('N')) : undefined;
    if (look instanceof PDFDict) { const st = a.get(PDFName.of('AS')); look = st instanceof PDFName ? look.lookup(st) : undefined; }
    if (!(look instanceof PDFStream)) continue;
    const r = nums(a.lookup(PDFName.of('Rect'))), bb = nums(look.dict.lookup(PDFName.of('BBox'))), mx = nums(look.dict.lookup(PDFName.of('Matrix')));
    if (r.length !== 4 || bb.length !== 4 || ![...r, ...bb].every(Number.isFinite)) continue;
    const m: M = mx.length === 6 && mx.every(Number.isFinite) ? mx as M : [1, 0, 0, 1, 0, 0];
    const c = [apply(m, bb[0], bb[1]), apply(m, bb[2], bb[1]), apply(m, bb[0], bb[3]), apply(m, bb[2], bb[3])];
    const bx = Math.min(...c.map(p => p.x)), by = Math.min(...c.map(p => p.y)), bw = Math.max(...c.map(p => p.x)) - bx, bh = Math.max(...c.map(p => p.y)) - by;
    const rx = Math.min(r[0], r[2]), ry = Math.min(r[1], r[3]), rw = Math.abs(r[2] - r[0]), rh = Math.abs(r[3] - r[1]);
    if (!(bw > 0 && bh > 0)) continue;
    const fit: M = [rw / bw, 0, 0, rh / bh, rx - bx * rw / bw, ry - by * rh / bh];
    run(streamText(doc, look), lookupDict(doc, look.dict.get(PDFName.of('Resources'))), mul(m, fit), [IN_APPEARANCE], [look]);
  }
  return out;
}

/** The content stream with every text object (BT … ET) taken out: the page's art without its words. */
export function withoutTextBlocks(src: string): string {
  let out = '', from = 0, bt = -1;
  for (const tk of tokens(src)) {
    if (tk.t !== 'op') continue;
    if (tk.v === 'BT' && bt < 0) bt = tk.at!;
    else if (tk.v === 'ET' && bt >= 0) { out += src.slice(from, bt); from = tk.end!; bt = -1; }
  }
  // a BT with no ET (a cut-off stream) is dropped to the end, not kept
  return out + src.slice(from, bt >= 0 ? bt : undefined);
}

/** A copy of the PDF where pages (and their form XObjects and tiling patterns) draw no text. Used for look-alike backgrounds. */
export async function stripText(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const enc = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0) & 255);
  // a page colour's fills are listed in the catalog by reference: they stay as their own streams, first, so the
  // listing still matches the page (changing or removing the colour later finds them)
  const colour = doc.catalog.lookup(PDFName.of('PDFBrickPageColor'));
  const fills = new Set(colour instanceof PDFArray ? colour.asArray().map(String) : []);
  for (const page of doc.getPages()) {
    const now = page.node.get(PDFName.of('Contents'));
    const list = now instanceof PDFArray ? now.asArray() : now ? [now] : [];
    const own = list.filter(r => !fills.has(String(r)));
    // a stream that cannot be decoded is left whole: its words stay, but its pictures and lines are not wiped
    const src = readStream(doc, doc.context.obj(own));
    if (src === null) continue;
    page.node.set(PDFName.of('Contents'), doc.context.obj([...list.filter(r => fills.has(String(r))), doc.context.register(doc.context.flateStream(enc(withoutTextBlocks(src))))]));
  }
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    /* form XObjects, and tiling patterns, whose cells are drawn by their own content stream */
    const tiling = obj instanceof PDFRawStream && obj.dict.get(PDFName.of('PatternType')) instanceof PDFNumber && (obj.dict.get(PDFName.of('PatternType')) as PDFNumber).asNumber() === 1;
    if (obj instanceof PDFRawStream && (obj.dict.get(PDFName.of('Subtype'))?.toString() === '/Form' || tiling)) {
      const text = readStream(doc, obj);
      if (text === null) continue;
      const nd = obj.dict.clone(doc.context);
      nd.delete(PDFName.of('Filter')); nd.delete(PDFName.of('DecodeParms')); nd.delete(PDFName.of('Length'));
      const fs = doc.context.flateStream(enc(withoutTextBlocks(text)), {});
      for (const [k, v] of nd.entries()) fs.dict.set(k, v);
      doc.context.assign(ref, fs);
    }
  }
  // the replaced streams still hold the words: they are dropped, so the copy does not carry the text it took out
  collectGarbage(doc);
  return doc.save();
}
