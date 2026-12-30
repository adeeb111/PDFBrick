// Secure Export: a copy without the things that leak — metadata, scripts, attachments, comments,
// hidden layers, hidden text, PDFBrick's editable data, earlier versions — then checked again.
import { DATA_KEYS, ART_KEYS } from '../draw/pdf';
import { PDFDocument, PDFName, PDFSignature, PDFDict, PDFArray, PDFRef, PDFRawStream, PDFStream, PDFHexString, PDFString, decodePDFRawStream, PDFNull, PDFNumber, type PDFContext, type PDFPage } from 'pdf-lib';
import { collectGarbage } from '../core/gc';
import { tokens, scanPage } from '../core/content';
import { visibleBox } from '../core/page-size';
import { showsOn } from '../core/form-flatten';
import { redactPageText } from './redact-text';
import { inlineImageEnd } from '../core/inline-image';
import { stripJpegMeta, stripJp2Meta } from '../formats/photo-meta';
import { t, tn } from '../i18n/i18n';

export interface CleanOptions {
  metadata: boolean; scripts: boolean; attachments: boolean; comments: boolean; layers: boolean;
  hiddenText: boolean; pdfbrick: boolean; forms: boolean;
  /** bookmarks, and the alternate text of pictures and parts (what screen readers read out) */
  bookmarks?: boolean;
}
export const CLEAN_DEFAULTS: CleanOptions = { metadata: true, scripts: true, attachments: true, comments: false, layers: true, hiddenText: true, pdfbrick: true, forms: false, bookmarks: false };

const latin = (b: Uint8Array) => new TextDecoder('latin1').decode(b);
const enc = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0) & 255);

/** A name as written in page content, with its #xx escapes undone (/L#61yer is /Layer). */
const unescapeName = (n: string) => n.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

/** Takes out what is drawn on switched-off layers: /OC /Name BDC … EMC, with whatever marked content is nested in it. A
 *  name may be written with #xx escapes, the tag too. A property list written in the content itself (<< … >> BDC) cannot
 *  name a layer (it holds no references), so readers never hide it. A layer that is never closed (a damaged stream) is
 *  left in place: the rest of the page is not cut with it. */
export function withoutLayers(s: string, offNames: Set<string>): string {
  const open: { off: boolean; at: number }[] = [], cuts: [number, number][] = [];
  let names: { v: string; at: number }[] = [];
  for (const tk of tokens(s)) {
    if (tk.t === 'name') { names.push({ v: unescapeName(tk.v), at: tk.at! }); continue; }
    if (tk.t !== 'op') { if (tk.t === 'num') names = []; continue; }
    if (tk.v === 'BDC' || tk.v === 'BMC') { const [tag, n] = names.slice(-2); open.push({ off: tk.v === 'BDC' && names.length >= 2 && tag.v === 'OC' && offNames.has(n.v), at: tag?.at ?? tk.at! }); }
    else if (tk.v === 'EMC') { const o = open.pop(); if (o?.off) { while (cuts.length && cuts[cuts.length - 1][0] >= o.at) cuts.pop(); cuts.push([o.at, tk.end!]); } }
    names = [];
  }
  let out = '', from = 0;
  for (const [a, b] of cuts) { out += s.slice(from, a); from = b; }
  return out + s.slice(from);
}

/** Removes text drawn invisibly (render mode 3) and marked content of switched-off layers (`offNames`, by their
 *  unescaped names). `altText` also takes alternate and actual text out of the marked content's own property lists.
 *  `text` says whether any invisible text was removed (the report names only what was). */
function cleanStream(src: string, offNames: Set<string>, hiddenText: boolean, onDo?: OnDo, altText = false, clear?: ClearOf): { s: string; text: boolean } {
  let s = altText ? withoutInlineAlt(src) : src;
  if (offNames.size) s = withoutLayers(s, offNames);
  if (!hiddenText) return { s, text: false };
  const t = withoutInvisibleText(s, 0, onDo, clear);
  /* a part renamed to its copy without text is not text removed from this stream (the copy is counted) */
  return { s: t, text: onDo && t !== s ? withoutInvisibleText(s, 0, undefined, clear) !== s : t !== s };
}

/** Takes /Alt, /ActualText and /E (with their text) out of the property lists written in page content
 *  (/Span << /ActualText (…) >> BDC): what a screen reader or a copy reads instead of what is drawn. `drop` is
 *  given each such string as written, and says whether it goes (all go by default). */
export function withoutInlineAlt(src: string, drop: (written: string) => boolean = () => true): string {
  const out: string[] = [];
  let i = 0, kept = 0, depth = 0;
  const skipString = (k: number) => {
    if (src[k] === '(') { let d = 0; for (; k < src.length; k++) { const c = src[k]; if (c === '\\') { k++; continue; } if (c === '(') d++; else if (c === ')' && --d === 0) return k + 1; } return src.length; }
    const e = src.indexOf('>', k); return e < 0 ? src.length : e + 1;
  };
  while (i < src.length) {
    const c = src[i];
    if (c === '%') { while (i < src.length && src[i] !== '\n' && src[i] !== '\r') i++; continue; }
    if (c === '(' || (c === '<' && src[i + 1] !== '<')) { i = skipString(i); continue; }
    if (c === '<' && src[i + 1] === '<') { depth++; i += 2; continue; }
    if (c === '>' && src[i + 1] === '>') { depth = Math.max(0, depth - 1); i += 2; continue; }
    if (c === 'B' && src.startsWith('BI', i) && /[\s]/.test(src[i + 2] ?? ' ') && (i === 0 || /[\s]/.test(src[i - 1]))) {
      i = inlineImageEnd(src, i + 2); continue;
    }
    if (c === '/' && depth > 0) {
      let j = i + 1; while (j < src.length && !/[\s/<>[\]()%{}]/.test(src[j])) j++;
      const name = unescapeName(src.slice(i + 1, j));
      let k = j; while (k < src.length && /\s/.test(src[k])) k++;
      if ((name === 'ActualText' || name === 'Alt' || name === 'E') && (src[k] === '(' || (src[k] === '<' && src[k + 1] !== '<'))) {
        const end = skipString(k);
        if (!drop(src.slice(k, end))) { i = end; continue; }
        out.push(src.slice(kept, i), ' ');
        kept = i = end;
        continue;
      }
      i = j; continue;
    }
    i++;
  }
  out.push(src.slice(kept));
  return out.join('');
}

/** Called for each `/Name Do` with the text render mode at that point; a new name returned replaces the old one. */
export type OnDo = (name: string, tr: number) => string | null;
/** What a named graphics state says of how see-through fills (ca) and outlines (CA) are; nothing where it does not say. */
export type ClearOf = (name: string) => { ca?: number; CA?: number } | undefined;
/** Added to the text render mode of a part drawn wholly see-through: its text cannot be seen, whatever its own mode. */
const CLEAR = 100;

/** Removes only the text that is drawn invisibly (render mode 3 or 7), wherever the mode was set: the mode is part of
 *  the graphics state, so it can be set before BT and is saved and restored by q and Q. Visible text in the same
 *  block stays (an earlier version dropped whole BT…ET blocks, taking visible words with it, and missed `3 Tr` set
 *  before BT and `3.0 Tr`). `startTr` is the mode the stream starts in: a reused part (form XObject) inherits the
 *  mode of the page that draws it. `onDo` sees each `/Name Do` with the mode there, and may rename it.
 *
 *  `clear` tells the see-through settings of a graphics state (gs): text painted with none of its colour is invisible too. */
export function withoutInvisibleText(src: string, startTr = 0, onDo?: OnDo, clear?: ClearOf): string {
  const out: string[] = [];
  let i = 0, opStart = 0, tr = startTr % CLEAR, ca = startTr >= CLEAR ? 0 : 1, CA = ca;
  const stack: [number, number, number][] = [];
  /* (0 fills, 1 outlines, 2 does both; 4, 5 and 6 are the same and also cut to the letters) */
  const unseen = () => tr === 3 || tr === 7 || (tr % 4 === 0 ? ca === 0 : tr % 4 === 1 ? CA === 0 : ca === 0 && CA === 0);
  const operands: string[] = [];
  let nameAt = 0;   /* where the last /Name operand starts */
  const ws = (c: string) => c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f' || c === '\0';
  const delim = (c: string) => ws(c) || '()<>[]{}/%'.includes(c);
  let kept = 0;   /* where the part not yet copied starts */
  while (i < src.length) {
    const c = src[i];
    if (ws(c)) { i++; continue; }
    if (c === '%') { while (i < src.length && src[i] !== '\n' && src[i] !== '\r') i++; continue; }
    const tokStart = i;
    if (c === '(') { let depth = 0; for (; i < src.length; i++) { const d = src[i]; if (d === '\\') { i++; continue; } if (d === '(') depth++; else if (d === ')' && --depth === 0) { i++; break; } } operands.push(''); }
    else if (c === '<' && src[i + 1] === '<') { i += 2; operands.push('<<'); }
    else if (c === '>' && src[i + 1] === '>') { i += 2; operands.push('>>'); }
    else if (c === '<') { const e = src.indexOf('>', i); i = e < 0 ? src.length : e + 1; operands.push(''); }
    else if (c === '[' || c === ']' || c === '{' || c === '}') { i++; operands.push(c); }
    else if (c === '/') { i++; while (i < src.length && !delim(src[i])) i++; operands.push(src.slice(tokStart, i)); nameAt = tokStart; }
    else {
      while (i < src.length && !delim(src[i])) i++;
      const w = src.slice(tokStart, i);
      if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) { operands.push(w); if (operands.length === 1) opStart = tokStart; continue; }
      // an operator
      if (operands.length === 0) opStart = tokStart;
      if (w === 'BI') {   /* inline image: skip to EI standing on its own, never reading the picture as operators */
        i = inlineImageEnd(src, i);
      } else if (w === 'q') stack.push([tr, ca, CA]);
      else if (w === 'Q') [tr, ca, CA] = stack.pop() ?? [0, 1, 1];
      else if (w === 'gs' && clear) { const g = clear(unescapeName((operands[operands.length - 1] ?? '').slice(1))); ca = g?.ca ?? ca; CA = g?.CA ?? CA; }
      else if (w === 'Tr') tr = Math.round(Number(operands[operands.length - 1] ?? 0));
      else if (w === 'Do' && onDo && operands[operands.length - 1]?.startsWith('/')) {
        const name = operands[operands.length - 1], renamed = onDo(name.slice(1), ca === 0 && CA === 0 ? tr + CLEAR : tr);
        if (renamed !== null) { out.push(src.slice(kept, nameAt), `/${renamed}`); kept = nameAt + name.length; }
      }
      else if ((w === 'Tj' || w === 'TJ' || w === "'" || w === '"') && unseen()) {
        // drop the operator and its operands; ' and " also move to the next line, which is kept as T*
        out.push(src.slice(kept, opStart));
        out.push(w === "'" || w === '"' ? ' T* ' : ' ');
        kept = i;
      }
      operands.length = 0; opStart = i;
      continue;
    }
    if (operands.length === 1) opStart = tokStart;
  }
  out.push(src.slice(kept));
  return out.join('');
}

const RISKY = new Set(['/JavaScript', '/Launch', '/SubmitForm', '/ImportData', '/GoToE', '/GoToR', '/Movie', '/Sound', '/RichMediaExecute', '/Rendition']);
/** Comments that hold a sound, a movie or other media (with its data), and the actions that play them. */
const MEDIA_ANNOTS = new Set(['/Sound', '/Movie', '/Screen', '/RichMedia', '/3D']);
const MEDIA_ACTIONS = new Set(['/Movie', '/Sound', '/RichMediaExecute', '/Rendition', '/GoTo3DView']);

/** True when an action, or any after it in its /Next chain, plays media. */
function mediaAction(a: unknown, ctx: PDFContext, seen = new Set<unknown>()): boolean {
  if (a instanceof PDFRef) a = ctx.lookup(a);
  if (seen.has(a)) return false;
  seen.add(a);
  if (a instanceof PDFArray) return a.asArray().some(x => mediaAction(x, ctx, seen));
  if (!(a instanceof PDFDict)) return false;
  return MEDIA_ACTIONS.has(a.get(PDFName.of('S'))?.toString() ?? '') || mediaAction(a.get(PDFName.of('Next')), ctx, seen);
}

/** Every dictionary in the file: each object's own, and those written inline inside it (an annotation, a bookmark,
 *  a form field or an action may be written straight into the array or dictionary that holds it, with no object of
 *  its own). Listed first, so the caller may change them as it goes. */
export function everyDict(ctx: PDFContext): PDFDict[] {
  const out: PDFDict[] = [], seen = new Set<unknown>();
  /* (however deep one is written in another: what was not looked at would stay in a clean copy, unsaid) */
  for (const [, obj] of ctx.enumerateIndirectObjects()) for (const todo: unknown[] = [obj instanceof PDFStream ? obj.dict : obj]; todo.length;) {
    const o = todo.pop();
    if (!(o instanceof PDFDict || o instanceof PDFArray) || seen.has(o)) continue;
    seen.add(o);
    if (o instanceof PDFDict) out.push(o);
    todo.push(...(o instanceof PDFDict ? o.values() : o.asArray()).filter(v => v instanceof PDFDict || v instanceof PDFArray).reverse());
  }
  return out;
}

const textOf = (o: unknown) => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : '');

/** True when an action, or any action after it in its /Next chain, runs code, opens other files, plays media or
 *  sends data; a link to a javascript:, vbscript: or data: address counts as code (the address is decoded first: it
 *  may be written in hex or UTF-16, and a browser ignores tabs and line breaks inside it: java\tscript:). */
function riskyAction(a: unknown, ctx: PDFContext, seen = new Set<unknown>()): boolean {
  if (a instanceof PDFRef) a = ctx.lookup(a);
  if (seen.has(a)) return false;
  seen.add(a);
  if (a instanceof PDFArray) return a.asArray().some(x => riskyAction(x, ctx, seen));
  if (!(a instanceof PDFDict)) return false;
  const S = a.get(PDFName.of('S'))?.toString() ?? '';
  if (RISKY.has(S) || a.get(PDFName.of('JS'))) return true;
  if (S === '/URI' && /^(javascript|vbscript|data):/.test(textOf(a.lookup(PDFName.of('URI'))).replace(/[\s\x00-\x1f]+/g, '').toLowerCase())) return true;
  return riskyAction(a.get(PDFName.of('Next')), ctx, seen);
}

/** The layers hidden in the default view: those in /OFF, or, when /BaseState is /OFF, every layer not in /ON; and
 *  a layer whose own usage says it starts hidden on screen (/Usage /View /ViewState /OFF) when the file has no
 *  default view or that view applies usage on viewing (/AS with the /View event). */
export function hiddenLayers(oc: PDFDict, ctx: PDFContext): Set<string> {
  const d = oc.lookup(PDFName.of('D'));
  const refs = (k: string, from: PDFDict | undefined) => { const a = from?.lookup(PDFName.of(k)); return a instanceof PDFArray ? a.asArray().filter((r): r is PDFRef => r instanceof PDFRef).map(r => r.toString()) : []; };
  const dd = d instanceof PDFDict ? d : undefined;
  let off: Set<string>;
  if (dd?.get(PDFName.of('BaseState'))?.toString() === '/OFF') {
    const on = new Set(refs('ON', dd));
    off = new Set(refs('OCGs', oc).filter(r => !on.has(r)));
  } else off = new Set(refs('OFF', dd));
  const byUsage = new Set<string>();
  const as = dd?.lookup(PDFName.of('AS'));
  if (as instanceof PDFArray) for (const e of as.asArray()) {
    const ed = e instanceof PDFRef ? ctx.lookup(e) : e;
    if (ed instanceof PDFDict && ed.get(PDFName.of('Event'))?.toString() === '/View') for (const r of refs('OCGs', ed)) byUsage.add(r);
  }
  for (const [ref, o] of ctx.enumerateIndirectObjects()) {
    if (!(o instanceof PDFDict) || o.get(PDFName.of('Type'))?.toString() !== '/OCG') continue;
    const usage = o.lookup(PDFName.of('Usage')), view = usage instanceof PDFDict ? usage.lookup(PDFName.of('View')) : undefined;
    const state = view instanceof PDFDict ? view.get(PDFName.of('ViewState'))?.toString() : undefined;
    if (state === '/OFF' && (!dd || byUsage.has(ref.toString()))) off.add(ref.toString());
  }
  return off;
}

/** Whether optional content (a layer, or a membership dictionary that combines layers) is hidden in the default
 *  view. A membership dictionary follows its /VE expression, else its /P rule over its /OCGs (AnyOn by default).
 *  `lost` is called when it is nested too deep to follow: it then counts as shown. */
function isHidden(o: unknown, off: Set<string>, ctx: PDFContext, lost: () => void, depth = 0): boolean {
  if (depth > 20) { lost(); return false; }
  const ref = o instanceof PDFRef ? o.toString() : '';
  const d = o instanceof PDFRef ? ctx.lookup(o) : o;
  if (!(d instanceof PDFDict)) return false;
  if (d.get(PDFName.of('Type'))?.toString() !== '/OCMD') return !!ref && off.has(ref);
  const on = (x: unknown): boolean => !isHidden(x, off, ctx, lost, depth + 1);
  const ve = d.lookup(PDFName.of('VE'));
  if (ve instanceof PDFArray) {
    const evalVe = (e: unknown, k: number): boolean => {
      if (k > 20) { lost(); return true; }
      const v = e instanceof PDFRef ? ctx.lookup(e) : e;
      if (!(v instanceof PDFArray)) return on(e);
      const op = v.get(0)?.toString(), args = v.asArray().slice(1);
      if (op === '/Not') return !evalVe(args[0], k + 1);
      if (op === '/And') return args.every(a => evalVe(a, k + 1));
      return args.some(a => evalVe(a, k + 1));
    };
    return !evalVe(ve, 0);
  }
  const g = d.get(PDFName.of('OCGs')), list = g instanceof PDFArray ? g.asArray() : g ? [g] : [];
  if (!list.length) return false;
  const states = list.map(on);
  switch (d.get(PDFName.of('P'))?.toString()) {
    case '/AllOn': return !states.every(Boolean);
    case '/AnyOff': return !states.some(s => !s);
    case '/AllOff': return !states.every(s => !s);
    default: return !states.some(Boolean);
  }
}

/** The file without what is on its hidden layers, for reading the words a person sees; the same bytes when it has none. */
export async function withoutHiddenLayers(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false }), oc = doc.catalog.lookup(PDFName.of('OCProperties'));
  if (!(oc instanceof PDFDict)) return bytes;
  const r = await secureClean(bytes, { metadata: false, scripts: false, attachments: false, comments: false, layers: true, hiddenText: false, pdfbrick: false, forms: false });
  return r.words ? r.out : bytes;
}

/** Takes out of every list of a page's parts (/XObject) the pictures and reused parts whose name no content writes:
 *  the original of a part whose hidden text was taken out, or a picture deleted from the page, would stay in the copy.
 *  Nothing is taken out when some content cannot be read. */
function dropUndrawn(doc: PDFDocument): void {
  const drawn = new Set<string>(), read = (st: unknown) => { for (const m of latin(decodePDFRawStream(st as PDFRawStream).decode()).matchAll(/\/([^\s/<>[\](){}%]+)/g)) drawn.add(m[1].replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))); };
  const lists = new Set<PDFDict>(), list = (res: unknown) => { const xo = res instanceof PDFDict ? res.lookup(PDFName.of('XObject')) : undefined; if (xo instanceof PDFDict) lists.add(xo); };
  try {
    for (const p of doc.getPages()) {
      list(p.node.Resources());
      const c = p.node.lookup(PDFName.of('Contents'));
      for (const st of c instanceof PDFArray ? c.asArray().map(r => doc.context.lookup(r)) : [c]) if (st) { if (!(st instanceof PDFRawStream)) return; read(st); }
    }
    for (const [, st] of doc.context.enumerateIndirectObjects()) {
      if (!(st instanceof PDFRawStream) || st.dict.get(PDFName.of('Subtype'))?.toString() === '/Image') continue;
      const type = st.dict.get(PDFName.of('Type'))?.toString();
      if (type === '/ObjStm' || type === '/XRef' || type === '/Metadata' || type === '/EmbeddedFile') continue;
      if (st.dict.get(PDFName.of('Subtype'))?.toString() === '/Form' || st.dict.get(PDFName.of('PatternType'))) { list(st.dict.lookup(PDFName.of('Resources'))); read(st); }
    }
    for (const [, f] of doc.context.enumerateIndirectObjects()) if (f instanceof PDFDict && f.get(PDFName.of('Subtype'))?.toString() === '/Type3') {
      const cp = f.lookup(PDFName.of('CharProcs')); list(f.lookup(PDFName.of('Resources')));
      if (cp instanceof PDFDict) for (const k of cp.keys()) { const g = cp.lookup(k); if (g instanceof PDFRawStream) read(g); }
    }
  } catch { return; }
  for (const xo of lists) for (const k of xo.keys()) if (!drawn.has(k.decodeText())) xo.delete(k);
}

/** Where a photo is written inside page content (BI … ID data EI), it keeps its camera details like any other: the content
 *  with them taken out of each, or null when there was nothing to take out. */
export function cleanInlinePhotos(src: string): string | null {
  let out = '', from = 0; const re = /(?:^|\s)BI(?=\s)/g;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    const at = m.index + m[0].length, end = inlineImageEnd(src, at), id = /[\s\]>)]ID\s/g; id.lastIndex = at;
    const d = id.exec(src); if (!d || d.index > end) continue;
    const head = src.slice(at, d.index + 1), data = d.index + d[0].length;
    if (!/\/(?:F|Filter)\s*\[?\s*\/DCT(?:Decode)?(?![A-Za-z])/.test(head) || !src.startsWith('\xff\xd8', data)) { re.lastIndex = Math.max(at, end); continue; }
    const stop = data + src.slice(data, end).replace(/\s*EI$/, '').length, photo = enc(src.slice(data, stop)), clean = stripJpegMeta(photo);
    if (clean !== photo) { out += src.slice(from, at) + head.replace(/(\/(?:L|Length)\s+)\d+/, `$1${clean.length}`) + src.slice(at + head.length, data) + latin1(clean); from = stop; }
    re.lastIndex = Math.max(at, end);
  }
  return from ? out + src.slice(from) : null;
}
/** Every stream that is content: what the pages are drawn with, reused parts, patterns and letters that are drawings. */
function contentStreams(doc: PDFDocument): [PDFRef, PDFRawStream][] {
  const ctx = doc.context, refs = new Set<PDFRef>(), out: [PDFRef, PDFRawStream][] = [], add = (r: unknown) => { if (r instanceof PDFRef) refs.add(r); };
  for (const p of doc.getPages()) { const c = p.node.get(PDFName.of('Contents')), l = p.node.lookup(PDFName.of('Contents')); if (l instanceof PDFArray) l.asArray().forEach(add); else add(c); }
  for (const [ref, o] of ctx.enumerateIndirectObjects()) {
    if (o instanceof PDFRawStream && (o.dict.get(PDFName.of('Subtype'))?.toString() === '/Form' || o.dict.lookup(PDFName.of('PatternType'))?.toString() === '1')) refs.add(ref);
    const cp = o instanceof PDFDict && o.get(PDFName.of('Subtype'))?.toString() === '/Type3' ? o.lookup(PDFName.of('CharProcs')) : undefined;
    if (cp instanceof PDFDict) for (const [, g] of cp.entries()) add(g);
  }
  for (const r of refs) { const s = ctx.lookup(r); if (s instanceof PDFRawStream) out.push([r, s]); }
  return out;
}
/** What of a file, beside its properties, says who made it, where or when: for a check, in plain English words. */
export function otherDetails(doc: PDFDocument): string[] {
  const ctx = doc.context, out: string[] = [], cat = doc.catalog; let parts = cat.get(PDFName.of('PieceInfo')) ? 1 : 0, photos = 0, names = 0, signed = 0;
  for (const d of everyDict(ctx)) {
    if (d !== cat && ['Metadata', 'PieceInfo'].some(k => d.get(PDFName.of(k)))) parts++;
    if (d.has(PDFName.of('ByteRange')) && d.has(PDFName.of('Contents'))) signed++;
  }
  for (const [, o] of ctx.enumerateIndirectObjects()) {
    if (!(o instanceof PDFRawStream)) continue;
    const f = o.dict.lookup(PDFName.of('Filter')), l = f instanceof PDFArray ? f.asArray() : [f], kind = String(l[l.length - 1]);
    if (kind !== '/DCTDecode' && kind !== '/JPXDecode') continue;
    try {
      let b = o.contents;
      if (l.length > 1) { const outer = o.dict.clone(ctx); outer.set(PDFName.of('Filter'), ctx.obj(l.slice(0, -1) as PDFName[])); outer.delete(PDFName.of('DecodeParms')); b = decodePDFRawStream(PDFRawStream.of(outer, o.contents)).decode(); }
      if ((kind === '/DCTDecode' ? stripJpegMeta(b) : stripJp2Meta(b).out) !== b) photos++;
    } catch { /* (a picture that cannot be read) */ }
  }
  for (const [, s] of contentStreams(doc)) try { if (cleanInlinePhotos(latin1(decodePDFRawStream(s).decode()))) photos++; } catch { /* (content that cannot be read) */ }
  for (const p of doc.getPages()) {
    const an = p.node.lookup(PDFName.of('Annots')); if (!(an instanceof PDFArray)) continue;
    for (let i = 0; i < an.size(); i++) { const a = an.lookup(i); if (a instanceof PDFDict && !['/Link', '/Widget', '/Popup'].includes(String(a.get(PDFName.of('Subtype')))) && COMMENT_SAYS.some(k => a.get(PDFName.of(k)))) names++; }
  }
  const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
  if (parts) out.push(`metadata in ${n(parts, 'picture or other part', 'pictures or other parts')}`);
  if (photos) out.push(`camera details in ${n(photos, 'photo')}`);
  if (names) out.push(`the name or date of ${n(names, 'comment')}`);
  if (signed) out.push(`the signer of ${n(signed, 'signature')}`);
  return out;
}
/* what a comment says of who wrote it and when (its number is one of a kind, and its subject is typed by the person) */
const COMMENT_SAYS = ['T', 'M', 'CreationDate', 'Subj', 'NM'];
const latin1 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };

/** Takes out the letters of a page that stand wholly outside its visible area. True when any went; 'unread' when there
 *  may be some that cannot be followed (in a reused part, or a font whose widths are not given). */
function pastTheEdge(doc: PDFDocument, page: PDFPage): boolean | 'unread' {
  const b = visibleBox(page), out = (g: { x: number; y: number; w: number; h: number }) => g.x >= b.x + b.width || g.y >= b.y + b.height || g.x + g.w <= b.x || g.y + g.h <= b.y;
  let r: ReturnType<typeof redactPageText>;
  try { r = redactPageText(doc, page, [], { goes: out }); } catch { r = null; }
  /* (nothing to say of a page that shows all of itself) */
  if (!r) { const m = page.getMediaBox(); return b.width < m.width - 1 || b.height < m.height - 1 ? 'unread' : false; }
  if (!r.removed) return false;
  page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(r.content)));
  return true;
}

/** Whether a comment or a field's box is drawn wholly see-through. */
const seeThrough = (d: PDFDict) => { const v = d.lookup(PDFName.of('CA')); return v instanceof PDFNumber && v.asNumber() === 0; };
/** Whether its box has no size, or stands wholly outside what the page shows. */
function nowhere(d: PDFDict, page: PDFPage): boolean {
  const r = d.lookup(PDFName.of('Rect')); if (!(r instanceof PDFArray) || r.size() < 4) return false;
  const n = [0, 1, 2, 3].map(i => { const v = r.lookup(i); return v instanceof PDFNumber ? v.asNumber() : NaN; }); if (n.some(Number.isNaN)) return false;
  const [x, X] = [Math.min(n[0], n[2]), Math.max(n[0], n[2])], [y, Y] = [Math.min(n[1], n[3]), Math.max(n[1], n[3])];
  /* (a note's icon has a size of its own) */
  if (X - x < 0.01 && Y - y < 0.01) return String(d.get(PDFName.of('Subtype'))) !== '/Text';
  let b: ReturnType<typeof visibleBox>; try { b = visibleBox(page); } catch { return false; }
  return x >= b.x + b.width || y >= b.y + b.height || X <= b.x || Y <= b.y;
}

/** The file without the words nobody sees on its pages (invisible, wholly see-through, outside the page, on a hidden
 *  layer), for a copy made of what a page says. The words under a scan are its text, and stay. The same bytes when there are none. */
export async function onlySeen(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false }), scans = new Set<number>();
  doc.getPages().forEach((p, i) => { try { const s = scanPage(doc, p), b = visibleBox(p), W = p.getRotation().angle % 180 ? b.height : b.width; if (s.invisibleText && s.images.some(m => m.w > W * 0.5)) scans.add(i); } catch { scans.add(i); } });
  const r = await secureClean(bytes, { metadata: false, scripts: false, attachments: false, comments: false, layers: true, hiddenText: true, pdfbrick: false, forms: false }, undefined, scans);
  return r.words ? r.out : bytes;
}

export async function secureClean(bytes: Uint8Array, o: CleanOptions, flattenForms?: (b: Uint8Array) => Promise<Uint8Array>, /** scans (pages from 0) whose invisible text is their words, and stays */ scans?: Set<number>): Promise<{ out: Uint8Array; /** whether words that do not show were taken out of the pages */ words: boolean; removed: string[]; /** what was to be removed but could not be followed: still in the copy */ left: string[] }> {
  let input = bytes, words = false;
  const removed: string[] = [], left: string[] = [];
  if (o.forms && flattenForms) { input = await flattenForms(bytes); removed.push(t('Form fields flattened into the pages')); }
  const doc = await PDFDocument.load(input, { updateMetadata: false });
  const ctx = doc.context, cat = doc.catalog;
  const drop = (d: PDFDict, key: string, what: string) => { if (d.get(PDFName.of(key))) { d.delete(PDFName.of(key)); removed.push(what); } };

  if (o.metadata) {
    if (ctx.trailerInfo.Info) { ctx.trailerInfo.Info = ctx.register(ctx.obj({})); removed.push(t('Document properties (title, author, programs, dates)')); }
    drop(cat, 'Metadata', t('XMP metadata (including edit history)'));
    drop(cat, 'PieceInfo', t('Private application data'));
    // and from every other object: pictures and reused parts carry their own XMP (camera owner, author) and private
    // application data too
    let parts = 0;
    // (an article thread carries properties of its own, written like the document's: title, author, subject, keywords,
    // dates; a page, the date it was last changed)
    const threads = cat.lookup(PDFName.of('Threads'));
    if (threads instanceof PDFArray) for (let i = 0; i < threads.size(); i++) {
      const th = threads.lookup(i);
      if (th instanceof PDFDict && th.get(PDFName.of('I'))) { th.delete(PDFName.of('I')); parts++; }
    }
    for (const p of doc.getPages()) p.node.delete(PDFName.of('LastModified'));
    for (const [, obj] of ctx.enumerateIndirectObjects()) {
      const d = obj instanceof PDFDict ? obj : obj instanceof PDFStream ? obj.dict : null;
      if (!d || d === cat) continue;
      let hit = false;
      for (const k of ['Metadata', 'PieceInfo']) if (d.get(PDFName.of(k))) { d.delete(PDFName.of(k)); hit = true; }
      if (hit && !(d.get(PDFName.of('Type'))?.toString() === '/Page')) parts++;
    }
    if (parts) removed.push(tn(parts, 'Metadata or private data in {n} picture or other part', 'Metadata or private data in {n} pictures or other parts'));
    // a JPEG or JPEG 2000 photo keeps its own camera details inside the picture data (place, camera serial number, date, a small
    // copy of the photo): taken out without decoding the picture, which stays exactly as it was
    let photos = 0, unsure = 0;
    const DCT = PDFName.of('DCTDecode'), JPX = PDFName.of('JPXDecode');
    const strip = (kind: unknown, b: Uint8Array) => { if (kind === DCT) return stripJpegMeta(b); const r = stripJp2Meta(b); if (!r.sure) unsure++; return r.out; };
    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFRawStream)) continue;
      const f = obj.dict.get(PDFName.of('Filter')), only = f instanceof PDFArray && f.size() === 1 ? f.get(0) : f;
      if (only !== DCT && only !== JPX) {
        // one wrapped in other filters (ASCII85, Flate …): unwrapped, cleaned and kept as a plain picture
        const kind = f instanceof PDFArray && f.size() ? f.get(f.size() - 1) : undefined;
        if (!(f instanceof PDFArray) || (kind !== DCT && kind !== JPX)) continue;
        const parms = obj.dict.lookup(PDFName.of('DecodeParms')), outer = obj.dict.clone(ctx);
        outer.set(PDFName.of('Filter'), ctx.obj(f.asArray().slice(0, -1)));
        if (parms instanceof PDFArray) outer.set(PDFName.of('DecodeParms'), ctx.obj(parms.asArray().slice(0, -1)));
        let jpeg: Uint8Array;
        try { jpeg = decodePDFRawStream(PDFRawStream.of(outer, obj.contents)).decode(); } catch { if (kind === JPX) unsure++; continue; }
        const clean = strip(kind, jpeg);
        if (clean === jpeg) continue;
        const dict = obj.dict.clone(ctx);
        dict.set(PDFName.of('Filter'), kind);
        if (parms instanceof PDFArray) { const last = parms.get(parms.size() - 1); if (last && last !== PDFNull) dict.set(PDFName.of('DecodeParms'), last); else dict.delete(PDFName.of('DecodeParms')); }
        else dict.delete(PDFName.of('DecodeParms'));
        dict.set(PDFName.of('Length'), PDFNumber.of(clean.length));
        ctx.assign(ref, PDFRawStream.of(dict, clean)); photos++;
        continue;
      }
      const clean = strip(only, obj.contents);
      if (clean !== obj.contents) { ctx.assign(ref, PDFRawStream.of(obj.dict, clean)); photos++; }
    }
    for (const [ref, s] of contentStreams(doc)) {
      let clean: string | null = null; try { clean = cleanInlinePhotos(latin1(decodePDFRawStream(s).decode())); } catch { /* (content that cannot be read) */ }
      if (clean === null) continue;
      const ns = ctx.flateStream(enc(clean));
      for (const [k, v] of s.dict.entries()) if (!['/Filter', '/DecodeParms', '/Length'].includes(k.toString())) ns.dict.set(k, v);
      ctx.assign(ref, ns); photos++;
    }
    /* (a signature says who signed, when and where, and holds their certificate; in a copy that is changed it does not count) */
    let signatures = 0;
    for (const d of everyDict(ctx)) {
      if (d.has(PDFName.of('ByteRange')) && d.has(PDFName.of('Contents'))) { for (const k of d.keys()) if (k !== PDFName.of('Type')) d.delete(k); signatures++; }
    }
    if (signatures) {
      for (const d of everyDict(ctx)) { const v = d.lookup(PDFName.of('V')); if (d.lookup(PDFName.of('FT')) === PDFName.of('Sig') && v instanceof PDFDict && !v.has(PDFName.of('Contents'))) d.delete(PDFName.of('V')); }
      for (const k of ['Perms', 'DSS']) cat.delete(PDFName.of(k));
      removed.push(tn(signatures, 'The signer\u2019s details in {n} signature, which does not count in a changed copy', 'The signers\u2019 details in {n} signatures, which do not count in a changed copy'));
    }
    if (photos) removed.push(tn(photos, 'Camera details in {n} photo (place, camera, serial number, date)', 'Camera details in {n} photos (place, camera, serial number, date)'));
    if (unsure) left.push(tn(unsure, 'Details inside {n} JPEG 2000 picture that could not be read through (they may say who made it, where and when)', 'Details inside {n} JPEG 2000 pictures that could not be read through (they may say who made them, where and when)'));
  }
  // page thumbnails are pictures of the pages as they were when the thumbnail was made, before any redaction
  let thumbs = 0;
  for (const p of doc.getPages()) if (p.node.get(PDFName.of('Thumb'))) { p.node.delete(PDFName.of('Thumb')); thumbs++; }
  /* pages kept to one side: a form's templates for pages it can add, and pages listed by name only. No page shows them */
  const kept = cat.lookup(PDFName.of('Names'));
  if (kept instanceof PDFDict && ['Templates', 'Pages'].map(k => kept.delete(PDFName.of(k))).some(Boolean)) removed.push(t('Hidden page templates'));
  if (thumbs) removed.push(tn(thumbs, '{n} page thumbnail (small pictures of the pages as they once were)', '{n} page thumbnails (small pictures of the pages as they once were)'));
  if (o.scripts) {
    let n = 0;
    drop(cat, 'OpenAction', t('Action that runs on opening')); drop(cat, 'AA', t('Document event actions'));
    const names = cat.lookup(PDFName.of('Names'));
    if (names instanceof PDFDict && names.get(PDFName.of('JavaScript'))) { names.delete(PDFName.of('JavaScript')); n++; }
    // (inline dictionaries too: a comment, bookmark or field written straight into its list carries actions as well)
    for (const obj of everyDict(ctx)) {
      // actions that run code, open other files (embedded or on disk), play media or send data, anywhere in the
      // chain of actions that follow one another (/Next)
      const a = obj.get(PDFName.of('A'));
      if (a && riskyAction(a, ctx)) { obj.delete(PDFName.of('A')); n++; }
      if (obj.get(PDFName.of('AA'))) { obj.delete(PDFName.of('AA')); n++; }
      if (obj.get(PDFName.of('JS'))) { obj.delete(PDFName.of('JS')); n++; }
    }
    // a 3D model's own script, run when the model is shown
    for (const [, obj] of ctx.enumerateIndirectObjects()) {
      const d = obj instanceof PDFDict ? obj : obj instanceof PDFStream ? obj.dict : undefined;
      if (d?.get(PDFName.of('OnInstantiate'))) { d.delete(PDFName.of('OnInstantiate')); n++; }
    }
    // XFA forms carry their own scripts
    const af = cat.lookup(PDFName.of('AcroForm'));
    if (af instanceof PDFDict && af.get(PDFName.of('XFA'))) { af.delete(PDFName.of('XFA')); n++; }
    if (n) removed.push(tn(n, '{n} script, launch or media action', '{n} script, launch or media actions'));
  }
  if (o.attachments) {
    const names = cat.lookup(PDFName.of('Names'));
    if (names instanceof PDFDict) drop(names, 'EmbeddedFiles', t('Attached files'));
    drop(cat, 'AF', t('Associated files'));
    // files can also be associated with a page, a comment, a picture or a part of the document's structure
    let af = 0;
    for (const d of everyDict(ctx)) if (d !== cat && d.get(PDFName.of('AF'))) { d.delete(PDFName.of('AF')); af++; }
    if (af) removed.push(tn(af, '{n} file associated with pages or parts of them', '{n} files associated with pages or parts of them'));
    // sounds, movies and other media are files carried in the PDF too: the actions that play them go, so nothing
    // keeps the media in the file once their comments are removed below
    for (const obj of everyDict(ctx)) {
      for (const k of ['A', 'OpenAction']) if (obj.get(PDFName.of(k)) && mediaAction(obj.get(PDFName.of(k)), ctx)) obj.delete(PDFName.of(k));
      const aa = obj.lookup(PDFName.of('AA'));
      if (aa instanceof PDFDict) for (const [k, v] of aa.entries()) if (mediaAction(v, ctx)) aa.delete(k);
    }
  }
  if (o.hiddenText) {
    /* text wholly outside the visible page (its crop box) is in the file, and any program that reads it shows it */
    let past = 0; const unread: number[] = [];
    doc.getPages().forEach((p, i) => {
      const off = pastTheEdge(doc, p);
      if (off === 'unread') unread.push(i + 1); else if (off) { past++; words = true; }
    });
    const list = (l: number[]) => `${l.slice(0, 8).join(', ')}${l.length > 8 ? '…' : ''}`;
    if (past) removed.push(tn(past, 'Text outside the visible area of {n} page', 'Text outside the visible area of {n} pages'));
    if (unread.length) left.push(tn(unread.length, 'Page {pages}: there may be text outside its visible area', 'Pages {pages}: there may be text outside their visible area', { pages: list(unread) }));
    /* an answer in a field that shows neither on the screen nor on paper; flattened, the field goes whole */
    if (!o.forms) {
      const shows = new Map<PDFDict, boolean>();
      for (const p of doc.getPages()) { const l = p.node.lookup(PDFName.of('Annots')); if (l instanceof PDFArray) for (let i = 0; i < l.size(); i++) { const a = l.lookup(i); if (a instanceof PDFDict) shows.set(a, shows.get(a) || !nowhere(a, p)); } }
      let n = 0;
      try {
        for (const f of doc.getForm().getFields()) {
          const ws = f.acroField.getWidgets(), num = (d: PDFDict) => { const v = d.lookup(PDFName.of('F')); return v instanceof PDFNumber ? v.asNumber() : 0; };
          /* (nor one with no size, or outside its page; a signature often has none) */
          if (!ws.length || ws.some(w => (showsOn(num(w.dict), 'screen') || showsOn(num(w.dict), 'paper')) && (f instanceof PDFSignature || shows.get(w.dict) !== false))) continue;
          let had = false;
          for (const d of [f.acroField.dict, ...ws.map(w => w.dict)]) for (const k of ['V', 'DV', 'RV', 'AP']) if (d.has(PDFName.of(k))) { if (k !== 'AP') had = true; d.delete(PDFName.of(k)); }
          if (had) n++;
        }
      } catch { /* a form that cannot be read */ }
      if (n) removed.push(tn(n, 'The answer in {n} hidden form field', 'The answers in {n} hidden form fields'));
    }
  }
  // flattened forms keep no form: fields the flattening did not draw (hidden ones) and every field's value would
  // otherwise stay in the copy
  if (o.forms) {
    let widgets = 0;
    for (const p of doc.getPages()) {
      const annots = p.node.lookup(PDFName.of('Annots'));
      if (!(annots instanceof PDFArray)) continue;
      for (let i = annots.size() - 1; i >= 0; i--) {
        const a = annots.lookup(i);
        if (a instanceof PDFDict && a.get(PDFName.of('Subtype'))?.toString() === '/Widget') { annots.remove(i); widgets++; }
      }
    }
    if (cat.get(PDFName.of('AcroForm'))) { cat.delete(PDFName.of('AcroForm')); removed.push(widgets ? tn(widgets, 'The form and its answers ({n} field not drawn on the pages)', 'The form and its answers ({n} fields not drawn on the pages)') : t('The form and its answers')); }
  }
  if (o.bookmarks) {
    if (cat.get(PDFName.of('Outlines'))) { cat.delete(PDFName.of('Outlines')); removed.push(t('Bookmarks')); }
    if (cat.get(PDFName.of('PageMode'))?.toString() === '/UseOutlines') cat.delete(PDFName.of('PageMode'));
    // alternate text, actual text and expansions of pictures and parts of the structure, and the parts' own titles
    let alt = 0;
    /* (a list of a page's named properties may be written straight into its resources, with no object of its own) */
    for (const d of everyDict(ctx)) {
      let hit = false;
      for (const k of ['Alt', 'ActualText', 'E']) { const v = d.get(PDFName.of(k)); if (v instanceof PDFString || v instanceof PDFHexString || v instanceof PDFRef) { d.delete(PDFName.of(k)); hit = true; } }
      if (d.get(PDFName.of('Type'))?.toString() === '/StructElem' && d.get(PDFName.of('T'))) { d.delete(PDFName.of('T')); hit = true; }
      if (hit) alt++;
    }
    if (alt) removed.push(tn(alt, 'Alternate text of {n} picture or part', 'Alternate text of {n} pictures or parts'));
  }
  // annotations: comments go when asked; file attachments always go with attachments; a comment flagged hidden (or
  // not to be shown) goes with the hidden content, as a reader does not show it but its words are in the file; the
  // comments kept lose who wrote them and when, with the metadata
  let annRemoved = 0, mediaRemoved = 0, hiddenComments = 0, signed = 0;
  const HIDDEN = 2, NO_VIEW = 32;
  for (const p of doc.getPages()) {
    const annots = p.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    for (let i = annots.size() - 1; i >= 0; i--) {
      const a = annots.lookup(i);
      const st = a instanceof PDFDict ? a.get(PDFName.of('Subtype'))?.toString() ?? '' : '';
      const isComment = st && !['/Link', '/Widget'].includes(st);
      const flags = a instanceof PDFDict ? a.lookup(PDFName.of('F')) : undefined;
      const unseen = isComment && st !== '/Popup' && ((flags instanceof PDFNumber && (flags.asNumber() & (HIDDEN | NO_VIEW)) !== 0) || seeThrough(a as PDFDict) || nowhere(a as PDFDict, p));
      if (o.attachments && MEDIA_ANNOTS.has(st)) { annots.remove(i); mediaRemoved++; }
      else if ((o.comments && isComment) || (o.attachments && st === '/FileAttachment')) { annots.remove(i); annRemoved++; }
      else if (o.hiddenText && unseen) {
        /* (its pop-up note goes with it) */
        const pop = (a as PDFDict).get(PDFName.of('Popup'));
        annots.remove(i); hiddenComments++;
        if (pop) for (let j = annots.size() - 1; j >= 0; j--) if (annots.get(j) === pop) { annots.remove(j); if (j < i) i--; }
      } else if (o.metadata && isComment && a instanceof PDFDict) {
        let hit = false;
        for (const k of COMMENT_SAYS) if (a.get(PDFName.of(k))) { a.delete(PDFName.of(k)); hit = true; }
        if (hit && st !== '/Popup') signed++;
      }
    }
  }
  if (annRemoved) removed.push(tn(annRemoved, '{n} comment or attachment icon', '{n} comments or attachment icons'));
  if (hiddenComments) removed.push(tn(hiddenComments, '{n} hidden comment', '{n} hidden comments'));
  if (signed) removed.push(tn(signed, 'Author and date of {n} comment', 'Author and date of {n} comments'));
  if (mediaRemoved) removed.push(tn(mediaRemoved, '{n} sound, movie or other media', '{n} sounds, movies or other media'));
  // hidden layers and hidden text inside the page content
  let offRefs = new Set<string>();
  const oc = cat.lookup(PDFName.of('OCProperties'));
  if (o.layers && oc instanceof PDFDict) offRefs = hiddenLayers(oc, ctx);
  /* (a membership can hide its part while every layer is on: shown only when another is off, "not A") */
  let tooDeep = false; const lost = () => { tooDeep = true; };
  const rules = o.layers && oc instanceof PDFDict ? ctx.enumerateIndirectObjects().filter(([r, d]) => d instanceof PDFDict && String(d.get(PDFName.of('Type'))) === '/OCMD' && isHidden(r, offRefs, ctx, lost)).length : 0;
  const shut = offRefs.size || rules, hidden = (v: unknown) => shut > 0 && isHidden(v, offRefs, ctx, lost);
  if (shut) {
    // pictures and reused drawings on a hidden layer (their own /OC entry) are emptied wherever they are drawn, and
    // comments on one are removed: once the layers are gone, a reader would show them
    for (const [ref, obj] of [...ctx.enumerateIndirectObjects()]) {
      if (obj instanceof PDFRawStream && obj.dict.get(PDFName.of('OC')) && hidden(obj.dict.get(PDFName.of('OC')))) {
        ctx.assign(ref, ctx.stream('', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 0, 0] }));
      }
    }
    for (const p of doc.getPages()) {
      const annots = p.node.lookup(PDFName.of('Annots'));
      if (!(annots instanceof PDFArray)) continue;
      for (let i = annots.size() - 1; i >= 0; i--) {
        const a = annots.lookup(i);
        if (a instanceof PDFDict && a.get(PDFName.of('OC')) && hidden(a.get(PDFName.of('OC')))) annots.remove(i);
      }
    }
  }
  /** The names a content stream uses for hidden optional content (layers, or memberships that are hidden). */
  const offNamesOf = (props: unknown) => {
    const names = new Set<string>();
    if (props instanceof PDFDict) for (const [k, v] of props.entries()) if (hidden(v)) names.add(k.decodeText());
    return names;
  };
  if (shut || o.hiddenText || o.bookmarks) {
    let changed = 0, unread = 0;
    // a reused part drawn while text is invisible (3 Tr, then /Fx Do) inherits that mode, so its text is invisible
    // there too. It is drawn instead from a copy without that text; where the same part is drawn visibly it stays.
    const hiddenCopies = new Map<string, PDFRef>();
    const clearIn = (resources: unknown): ClearOf => name => {
      const gs = resources instanceof PDFDict ? resources.lookup(PDFName.of('ExtGState')) : undefined, g = gs instanceof PDFDict ? gs.lookup(PDFName.of(name)) : undefined;
      if (!(g instanceof PDFDict)) return undefined;
      const n = (k: string) => { const v = g.lookup(PDFName.of(k)); return v instanceof PDFNumber ? v.asNumber() : undefined; };
      return { ca: n('ca'), CA: n('CA') };
    };
    const formOf = (ref: unknown) => { const f = ref instanceof PDFRef ? ctx.lookup(ref) : undefined; return f instanceof PDFRawStream && f.dict.get(PDFName.of('Subtype'))?.toString() === '/Form' ? f : null; };
    const onDoIn = (resources: unknown, depth: number): OnDo => (raw, tr) => {
      if (tr !== 3 && tr !== 7 && tr < CLEAR || depth > 8 || !(resources instanceof PDFDict)) return null;
      const xo = resources.lookup(PDFName.of('XObject')), name = raw.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
      const ref = xo instanceof PDFDict ? xo.get(PDFName.of(name)) : undefined, form = formOf(ref);
      if (!(xo instanceof PDFDict) || !(ref instanceof PDFRef) || !form) return null;
      const kind = `${ref.toString()} ${tr}`;
      let copy = hiddenCopies.get(kind);
      if (!copy) {
        let src: string;
        try { src = latin(decodePDFRawStream(form).decode()); } catch { return null; }
        const cleaned = withoutInvisibleText(src, tr, onDoIn(form.dict.lookup(PDFName.of('Resources')), depth + 1), clearIn(form.dict.lookup(PDFName.of('Resources')) ?? resources));
        if (cleaned === src) return null;
        const ns = ctx.flateStream(enc(cleaned));
        for (const [k, v] of form.dict.entries()) if (!['/Filter', '/DecodeParms', '/Length'].includes(k.toString())) ns.dict.set(k, v);
        copy = ctx.register(ns);
        hiddenCopies.set(kind, copy);
      }
      let n = 1, fresh = `${name}H${n}`;
      while (xo.get(PDFName.of(fresh)) && xo.get(PDFName.of(fresh)) !== copy) fresh = `${name}H${++n}`;
      xo.set(PDFName.of(fresh), copy);
      return fresh.replace(/[^!-~]|[#()<>[\]{}/%]/g, c => `#${c.charCodeAt(0).toString(16).padStart(2, '0')}`);
    };
    for (const [at, p] of doc.getPages().entries()) {
      const offNames = offNamesOf(p.node.Resources()?.lookup(PDFName.of('Properties')));
      const c = p.node.get(PDFName.of('Contents'));
      const refs = c instanceof PDFArray ? c.asArray() : [c];
      const src = refs.map(r => { const s = r instanceof PDFRef ? ctx.lookup(r) : r; return s instanceof PDFRawStream ? latin(decodePDFRawStream(s).decode()) : ''; }).join('\n');
      const cleaned = cleanStream(src, offNames, o.hiddenText && !scans?.has(at), onDoIn(p.node.Resources(), 0), !!o.bookmarks, clearIn(p.node.Resources()));
      if (cleaned.s !== src) p.node.set(PDFName.of('Contents'), ctx.register(ctx.flateStream(enc(cleaned.s))));
      if (cleaned.text) changed++;
    }
    // reused content (form XObjects: logos, stamps, imported pages) is cleaned the same way as the pages
    const copies = new Set([...hiddenCopies.values()].map(r => r.toString()));
    // (so are the patterns a page is filled with, and fonts whose letters are drawings of their own, Type 3)
    const letters = new Map<unknown, unknown>();
    for (const [, f] of ctx.enumerateIndirectObjects()) {
      const cp = f instanceof PDFDict && f.get(PDFName.of('Subtype'))?.toString() === '/Type3' ? f.lookup(PDFName.of('CharProcs')) : undefined;
      if (f instanceof PDFDict && cp instanceof PDFDict) for (const [, g] of cp.entries()) letters.set(g instanceof PDFRef ? ctx.lookup(g) : g, f.lookup(PDFName.of('Resources')));
    }
    for (const [ref, obj] of [...ctx.enumerateIndirectObjects()]) {
      if (!(obj instanceof PDFRawStream) || !(obj.dict.get(PDFName.of('Subtype'))?.toString() === '/Form' || obj.dict.lookup(PDFName.of('PatternType'))?.toString() === '1' || letters.has(obj))) continue;
      const props = obj.dict.lookup(PDFName.of('Resources')) ?? letters.get(obj);
      const pr = props instanceof PDFDict ? props.lookup(PDFName.of('Properties')) : undefined;
      const offNames = offNamesOf(pr);
      let src: string;
      try { src = latin(decodePDFRawStream(obj).decode()); } catch { unread++; continue; }
      /* (a scan's words are often in a reused part) */
      const cleaned = cleanStream(src, offNames, o.hiddenText && !scans?.size, copies.has(ref.toString()) ? undefined : onDoIn(props, 0), !!o.bookmarks, clearIn(props));
      if (cleaned.s === src) continue;
      const ns = ctx.flateStream(enc(cleaned.s));
      for (const [k, v] of obj.dict.entries()) if (!['/Filter', '/DecodeParms', '/Length'].includes(k.toString())) ns.dict.set(k, v);
      ctx.assign(ref, ns);
      if (cleaned.text) changed++;
    }
    if (unread) left.push(tn(unread, '{n} reused part of the pages that could not be read: it may hold hidden text', '{n} reused parts of the pages that could not be read: they may hold hidden text'));
    changed += hiddenCopies.size;
    words ||= changed > 0 || shut > 0;
    /* (a layer's name can say what is on it, and no list shows the names once the layers are gone) */
    if (shut) for (const [, d] of ctx.enumerateIndirectObjects()) if (d instanceof PDFDict && String(d.get(PDFName.of('Type'))) === '/OCG') d.set(PDFName.of('Name'), PDFString.of(''));
    if (shut) { cat.delete(PDFName.of('OCProperties')); removed.push(tn(shut, '{n} hidden layer', '{n} hidden layers')); }
    if (changed && o.hiddenText) removed.push(tn(changed, 'Invisible text in {n} page or reused part (note: this also removes OCR text layers)', 'Invisible text in {n} pages or reused parts (note: this also removes OCR text layers)'));
  }
  if (tooDeep) left.push(t('What is shown only by a rule about layers that is too deep to follow: it may have been hidden'));
  if (o.pdfbrick) { for (const k of DATA_KEYS) drop(cat, k, 'PDFBrick editable drawing data (the drawings stay on the pages)'); for (const k of ART_KEYS) cat.delete(PDFName.of(k)); }
  dropUndrawn(doc);
  const gone = collectGarbage(doc);
  if (gone) removed.push(tn(gone, '{n} unused object, including earlier versions of changed content', '{n} unused objects, including earlier versions of changed content'));
  // the file is written fresh with a new document ID, so it cannot be matched to the original by its ID
  const r = crypto.getRandomValues(new Uint8Array(16)), h = PDFHexString.of([...r].map(b => b.toString(16).padStart(2, '0')).join(''));
  ctx.trailerInfo.ID = ctx.obj([h, h]);
  // earlier versions are named only when the file had them (changes saved on top of the original)
  /* (looked for in pieces: the whole file as one text is twice its size again) */
  let saves = 0;
  for (let i = 0, PIECE = 4 << 20, LAP = 64; i < bytes.length; i += PIECE) for (const m of latin(bytes.subarray(i, i + PIECE + LAP)).matchAll(/startxref\s+\d+\s+%%EOF/g)) if (m.index! < PIECE) saves++;
  removed.push(saves > 1 ? tn(saves - 1, '{n} earlier saved version and the document ID (the file is written fresh, in one piece, with a new ID)', '{n} earlier saved versions and the document ID (the file is written fresh, in one piece, with a new ID)') : t('The document ID (the file is written fresh with a new ID)'));
  // the programs named in the properties are left as they were unless properties are removed
  if (o.metadata) { doc.setProducer(''); doc.setCreator(''); }
  return { out: await doc.save({ useObjectStreams: true, updateFieldAppearances: false }), words, removed, left };
}
