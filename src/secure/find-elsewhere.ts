// Mark all finds words in the page text as PDFium reads it. Two things it cannot mark are said instead: the same word
// split over two lines, hyphenated, or written with joined letters (a ligature), which the page search misses; and the
// word in places that are not page text at all (bookmarks, comments, form answers, alternate text, properties), which
// redacting the page does not touch.
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFString, PDFHexString, PDFRawStream, PDFRef, PDFStream, PDFContentStream } from 'pdf-lib';
import { decodeWhole } from '../inspect/stream';
import { withoutInlineAlt } from './clean';
import { safeUnzip } from '../formats/zip';
import { namedBy } from './redact-orphans';
import { unicodeTable } from '../text/tounicode';
import { t } from '../i18n/i18n';

/** Text reduced to what a reader sees as the word: no line breaks or spaces, no hyphen at a line end, no accents
 *  or marks a ligature leaves behind, joined letters (fi) written out, lower case. */
export function skeleton(s: string): string {
  return s.normalize('NFKC').toLowerCase()
    .replace(/[-‐­￾]\s*[\r\n]+/g, '')
    .replace(/[­￾´˜ˆ¨`]/g, '')
    .replace(/\p{M}/gu, '')
    /* letters with no width (they split a word unseen), and the curly and straight forms of a quote or a dash */
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g, '')
    .replace(/[\u2018\u2019\u201a\u201b\u2032\u02bc]/g, "'").replace(/[\u201c-\u201f\u2033]/g, '"').replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, '');
}

const count = (hay: string, needle: string) => { let n = 0; for (let i = hay.indexOf(needle); needle && i >= 0; i = hay.indexOf(needle, i + needle.length)) n++; return n; };

/** How many times the words appear in a page's text once line breaks, hyphens and ligatures are set aside. */
export const looseCount = (pageText: string, words: string) => Math.max(count(skeleton(pageText), skeleton(words)),
  /* (Arabic and Hebrew are often read in the order they are drawn, from the left: the page is looked at that way round too) */
  RTL.test(words) ? count(skeleton([...pageText].reverse().join('')), skeleton(words)) : 0);
/** A letter of a script written from the right. */
export const RTL = /[\u0590-\u08ff\ufb1d-\ufefc]/;

/** What Redact looks for outside the page text: words typed (found whatever their case, spacing, hyphens or joined
 *  letters) or a pattern (e-mail addresses and the like). */
export type Wanted = string | RegExp;

const MASK = '███';
const latin = (b: Uint8Array) => new TextDecoder('latin1').decode(b);
const enc = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0) & 255);
const isText = (o: unknown): o is PDFString | PDFHexString => o instanceof PDFString || o instanceof PDFHexString;

/** A place holding text: an entry of a dictionary, or an item of a list. */
type Kind = 'properties' | 'bookmarks' | 'alt' | 'comments' | 'form' | 'fileNames' | 'other';
type Slot = { kind: Kind; holder: PDFDict | PDFArray; key: string | number; owner: PDFDict };
const kindName = (k: Kind) => ({ properties: t('document properties'), bookmarks: t('bookmarks'), alt: t('alternate text of pictures or parts'), comments: t('comments'), form: t('form answers'), fileNames: t('names of attached files'), other: t('links, scripts and other names') })[k];
const read = (s: Slot) => (s.holder instanceof PDFDict ? s.holder.lookup(PDFName.of(s.key as string)) : s.holder.lookup(s.key as number));
const write = (s: Slot, v: PDFHexString) => { if (s.holder instanceof PDFDict) s.holder.set(PDFName.of(s.key as string), v); else s.holder.set(s.key as number, v); };

/** Every dictionary in the file: the objects, and those written inside another (a file's description may be kept in the
 *  list of attachments itself). */
function* everyDict(doc: PDFDocument): Generator<PDFDict> {
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    const todo: unknown[] = [o instanceof PDFStream ? o.dict : o];
    for (let n = 0; todo.length && n < 1e6; n++) {
      const x = todo.pop();
      if (x instanceof PDFDict) { if (!(o instanceof PDFStream && x === o.dict)) yield x; for (const [, v] of x.entries()) if (v instanceof PDFDict || v instanceof PDFArray) todo.push(v); }
      else if (x instanceof PDFArray) for (const v of x.asArray()) if (v instanceof PDFDict || v instanceof PDFArray) todo.push(v);
    }
  }
}

/** Every place outside the page text where words can be read: the document's properties, bookmark titles, the
 *  alternate text, actual text, expansion and title of pictures and parts of the structure, comments (their text,
 *  author, subject and name), form fields (name, tooltip, answer, default and choices) and the names and descriptions of
 *  attached files. */
function eachPlace(doc: PDFDocument, visit: (s: Slot) => void) {
  const ctx = doc.context, info = ctx.lookup(ctx.trailerInfo.Info);
  /* the dates are not words anyone wrote, and a number pattern (phone, card) would match their digits */
  if (info instanceof PDFDict) for (const [k] of info.entries()) if (!['CreationDate', 'ModDate'].includes(k.decodeText())) visit({ kind: 'properties', holder: info, key: k.decodeText(), owner: info });
  const list = (kind: Kind, a: unknown, owner: PDFDict, depth = 0) => {
    if (!(a instanceof PDFArray) || depth > 2) return;
    for (let i = 0; i < a.size(); i++) { const x = a.lookup(i); if (x instanceof PDFArray) list(kind, x, owner, depth + 1); else visit({ kind, holder: a, key: i, owner }); }
  };
  for (const o of [...everyDict(doc)]) {
    if (o === info) continue;
    const st = o.get(PDFName.of('Subtype'))?.toString(), type = o.get(PDFName.of('Type'))?.toString();
    const on = (kind: Kind, ...keys: string[]) => { for (const k of keys) if (o.get(PDFName.of(k))) visit({ kind, holder: o, key: k, owner: o }); };
    if (!st && o.get(PDFName.of('Title')) && (o.get(PDFName.of('Parent')) || o.get(PDFName.of('Dest')) || o.get(PDFName.of('A')))) on('bookmarks', 'Title');
    on('alt', 'Alt', 'ActualText', 'E');
    if (type === '/StructElem') on('alt', 'T');
    const field = !!o.get(PDFName.of('FT')) || (!!o.get(PDFName.of('T')) && (!!o.get(PDFName.of('Kids')) || !!o.get(PDFName.of('Parent'))) && type !== '/StructElem' && (!st || st === '/Widget'));
    if (st && st !== '/Widget' && (type === '/Annot' || o.get(PDFName.of('Rect')))) on('comments', 'Contents', 'RC', 'T', 'Subj', 'NM');
    /* (a field box's own name, which an app may have made of the words it holds) */
    if (st === '/Widget') on('form', 'NM');
    if (field) {
      on('form', 'T', 'TU', 'TM', 'V', 'DV');
      list('form', o.lookup(PDFName.of('V')), o); list('form', o.lookup(PDFName.of('DV')), o); list('form', o.lookup(PDFName.of('Opt')), o);
    }
    /* a field box's captions (a button's words, as it rests, is rolled over and is pressed): a reader draws the box again
       from them once its drawing goes */
    const mk = st === '/Widget' || field ? o.lookup(PDFName.of('MK')) : undefined;
    if (mk instanceof PDFDict) for (const k of ['CA', 'RC', 'AC']) if (mk.get(PDFName.of(k))) visit({ kind: 'form', holder: mk, key: k, owner: o });
    if (type === '/Filespec' || o.get(PDFName.of('EF'))) on('fileNames', 'F', 'UF', 'Desc');
    /* scripts written as text, web addresses of links, layer names and page label prefixes (a string /P is only ever
       a label's prefix: elsewhere /P points at a page or a parent) */
    if (isText(o.lookup(PDFName.of('JS')))) on('other', 'JS');
    if (o.get(PDFName.of('S'))?.toString() === '/URI') on('other', 'URI');
    if (type === '/OCG') on('other', 'Name');
    if (isText(o.lookup(PDFName.of('P')))) on('other', 'P');
  }
  // the titles and authors of article threads
  const threads = doc.catalog.lookup(PDFName.of('Threads'));
  if (threads instanceof PDFArray) for (let i = 0; i < threads.size(); i++) {
    const th = threads.lookup(i), inf = th instanceof PDFDict ? th.lookup(PDFName.of('I')) : undefined;
    if (inf instanceof PDFDict) for (const [k] of inf.entries()) visit({ kind: 'other', holder: inf, key: k.decodeText(), owner: inf });
  }
  // the attached files' names as the document's list of attachments gives them, and the names of places in the
  // document that links open (named destinations)
  const names = doc.catalog.lookup(PDFName.of('Names'));
  const walk = (kind: Kind, n: unknown, depth: number) => {
    if (!(n instanceof PDFDict) || depth > 30) return;
    const ns = n.lookup(PDFName.of('Names'));
    if (ns instanceof PDFArray) for (let i = 0; i < ns.size(); i += 2) visit({ kind, holder: ns, key: i, owner: n });
    const kids = n.lookup(PDFName.of('Kids'));
    if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) walk(kind, kids.lookup(i), depth + 1);
  };
  if (names instanceof PDFDict) { walk('fileNames', names.lookup(PDFName.of('EmbeddedFiles')), 0); walk('other', names.lookup(PDFName.of('Dests')), 0); }
}

/** Scripts kept as streams and a form's XFA data (its answers as XML), as text, each with a way to write it again. */
function eachScript(doc: PDFDocument, visit: (text: string, put: (s: string) => void) => void, onlyXfa = false) {
  const ctx = doc.context;
  const at = (holder: PDFDict | PDFArray, key: PDFName | number, xml: boolean) => {
    const raw = holder instanceof PDFDict ? holder.get(key as PDFName) : holder.get(key as number), o = raw instanceof PDFRef ? ctx.lookup(raw) : raw;
    if (!(o instanceof PDFRawStream)) return;
    let b: Uint8Array; try { b = decodeWhole(o); } catch { return; }
    const utf16 = b[0] === 0xfe && b[1] === 0xff;
    const text = xml ? new TextDecoder().decode(b) : utf16 ? new TextDecoder('utf-16be').decode(b.subarray(2)) : latin(b);
    visit(text, s => {
      const bytes = xml || utf16 ? (xml ? new TextEncoder().encode(s) : Uint8Array.from([0xfe, 0xff, ...s.split('').flatMap(c => { const u = c.charCodeAt(0); return [u >> 8, u & 255]; })])) : enc(s);
      const ns = ctx.flateStream(bytes);
      for (const [k, v] of o.dict.entries()) if (!['/Filter', '/DecodeParms', '/Length'].includes(k.toString())) ns.dict.set(k, v);
      if (raw instanceof PDFRef) ctx.assign(raw, ns); else if (holder instanceof PDFDict) holder.set(key as PDFName, ctx.register(ns)); else holder.set(key as number, ctx.register(ns));
    });
  };
  if (!onlyXfa) for (const o of [...everyDict(doc)]) if (o.get(PDFName.of('JS'))) at(o, PDFName.of('JS'), false);
  const af = doc.catalog.lookup(PDFName.of('AcroForm')), xfa = af instanceof PDFDict ? af.get(PDFName.of('XFA')) : undefined;
  const list = xfa instanceof PDFRef ? ctx.lookup(xfa) : xfa;
  if (list instanceof PDFArray) { for (let i = 1; i < list.size(); i += 2) at(list, i, true); }
  else if (af instanceof PDFDict && xfa) at(af, PDFName.of('XFA'), true);
}

/** How a font's codes read: one or two bytes each, and the letters its own table gives them. */
type Letters = { two: boolean; map: Map<number, string> };
/** The strings drawn by a content stream, joined without spaces: a word drawn in pieces (kerned) is still found. Each is
 *  read with the letters its font gives (`fontOf`, asked with the name Tf sets; '' before any), else as written, which
 *  is enough for simple fonts. */
export function drawnText(src: string, fontOf: (name: string) => Letters | null = () => null): string {
  const out: string[] = [], kept: (Letters | null)[] = [], alone = (i: number, n: number) => (i === 0 || DELIM.test(src[i - 1])) && (i + n >= src.length || DELIM.test(src[i + n]));
  let font = fontOf(''), name = '';
  const say = (s: string) => {
    if (!font) { out.push(contentString(s)); return; }
    const b = contentBytes(s), step = font.two ? 2 : 1;
    let x = '';
    for (let k = 0; k + step <= b.length; k += step) { const c = font.two ? (b[k] << 8) | b[k + 1] : b[k]; x += font.map.get(c) ?? (font.two ? '' : String.fromCharCode(c)); }
    out.push(x);
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '%') { while (i < src.length && src[i] !== '\n' && src[i] !== '\r') i++; continue; }
    if (c === '(') {
      let depth = 1, j = i + 1;
      for (; j < src.length && depth; j++) { if (src[j] === '\\') j++; else if (src[j] === '(') depth++; else if (src[j] === ')') depth--; }
      say(src.slice(i, j)); i = j - 1;
    } else if (c === '<' && src[i + 1] !== '<') {
      const j = src.indexOf('>', i);
      if (j < 0) break;
      say(src.slice(i, j + 1)); i = j;
    } else if (c === '<') i++;
    else if (c === '/') { let j = i + 1; while (j < src.length && !DELIM.test(src[j])) j++; name = src.slice(i + 1, j).replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))); i = j - 1; }
    else if (c === 'T' && src[i + 1] === 'f' && alone(i, 2)) { font = fontOf(name); i++; }
    else if (c === 'q' && alone(i, 1)) { if (kept.length < 1000) kept.push(font); }
    else if (c === 'Q' && alone(i, 1) && kept.length) font = kept.pop()!;
  }
  return out.join('');
}

/** What any stream of the file draws, read with the fonts of the list it draws from: its own, or that of the page (or the
 *  hidden page template) whose content it is. Most Office and browser PDFs write glyph numbers, which say nothing as
 *  written. A font name found in none of these is read as each font the file lists under it. */
function drawnBy(doc: PDFDocument): (o: PDFRawStream) => string {
  const ctx = doc.context, N = PDFName.of, look = (o: unknown) => (o instanceof PDFRef ? ctx.lookup(o) : o);
  const dict = (o: unknown) => { const v = look(o); return v instanceof PDFDict ? v : v instanceof PDFStream ? v.dict : undefined; };
  const lists = new Map<unknown, PDFDict>(), named = new Map<string, Set<PDFDict>>(), read = new Map<PDFDict, Letters | null>();
  const letters = (f: PDFDict): Letters | null => {
    if (read.has(f)) return read.get(f)!;
    let l: Letters | null = null;
    const u = look(f.get(N('ToUnicode')));
    if (u instanceof PDFRawStream) { try { const map = unicodeTable(latin(decodeWhole(u, 64 << 20))); if (map.size) l = { two: f.get(N('Subtype'))?.toString() === '/Type0', map }; } catch { /* a table that cannot be read says nothing */ } }
    read.set(f, l);
    return l;
  };
  for (const d of everyDict(doc)) {
    let res: PDFDict | undefined;
    for (let up: PDFDict | undefined = d, n = 0; up && !res && n < 50; up = dict(up.get(N('Parent'))), n++) { res = dict(up.get(N('Resources'))); if (!d.has(N('Contents'))) break; }
    const fonts = dict((res ?? d).get(N('Font')));
    for (const [k, v] of fonts?.entries() ?? []) { const f = dict(v); if (f) named.set(k.decodeText(), (named.get(k.decodeText()) ?? new Set()).add(f)); }
    if (!res) continue;
    const c = look(d.get(N('Contents')));
    for (const x of c instanceof PDFArray ? c.asArray().map(look) : [c]) if (x instanceof PDFStream) lists.set(x, res);
    for (const [, v] of dict(d.get(N('CharProcs')))?.entries() ?? []) lists.set(look(v), res);
  }
  return o => {
    const src = latin(decodeWhole(o)), own = dict((dict(o.dict.get(N('Resources'))) ?? lists.get(o))?.get(N('Font')));
    let most = 1;
    const once = (k: number) => drawnText(src, name => {
      const mine = name ? dict(own?.get(N(name))) : undefined;
      if (mine) return letters(mine);
      /* (no font set yet, as in the later parts of a page's content: any of the list's) */
      const l = (name ? [...(named.get(name) ?? [])] : (own?.entries() ?? []).map(([, v]) => dict(v)).filter((f): f is PDFDict => !!f)).map(letters).filter((x): x is Letters => !!x);
      most = Math.max(most, Math.min(l.length, 40));
      return l[Math.min(k, l.length - 1)] ?? null;
    });
    const out = [once(0)];
    for (let k = 1; k < most; k++) out.push(once(k));
    /* (and as written, for a table that says other letters than the codes are) */
    if (own || most > 1) out.push(drawnText(src));
    return out.join('\n');
  };
}

/** What each comment, stamp or field box draws (its appearance streams, as drawnText reads them), with its owner. */
function eachAppearance(doc: PDFDocument, visit: (owner: PDFDict, text: string) => void) {
  const ctx = doc.context, drawn = drawnBy(doc), read = (o: unknown) => { try { return o instanceof PDFRawStream ? drawn(o) : ''; } catch { return ''; } };
  for (const o of [...everyDict(doc)]) {
    const ap = o.lookup(PDFName.of('AP'));
    if (!(ap instanceof PDFDict)) continue;
    const parts: string[] = [];
    for (const k of ['N', 'D', 'R']) {
      const v = ap.lookup(PDFName.of(k));
      if (v instanceof PDFRawStream) parts.push(read(v));
      else if (v instanceof PDFDict) for (const [, x] of v.entries()) parts.push(read(x instanceof PDFRef ? ctx.lookup(x) : x));
    }
    visit(o, parts.join('\n'));
  }
}

/** Every content stream (pages, reused parts) with its text decoded: their own lists of properties can hold actual and
 *  alternate text too. */
function eachContent(doc: PDFDocument, visit: (src: string, put: (s: string) => void) => void) {
  const ctx = doc.context, decode = (s: PDFRawStream) => { try { return latin(decodeWhole(s)); } catch { return null; } };
  for (const p of doc.getPages()) {
    const c = p.node.get(PDFName.of('Contents')), refs = c instanceof PDFArray ? c.asArray() : c ? [c] : [];
    /* a stream drawn in this session (Redact's black boxes) is not read from the file: its own operators are taken */
    const parts = refs.map(r => (r instanceof PDFRef ? ctx.lookup(r) : r)).map(s => (s instanceof PDFRawStream ? decode(s) : s instanceof PDFContentStream ? latin(s.getUnencodedContents()) : null));
    if (parts.some(x => x === null)) {
      /* (one part that cannot be read does not hide the others: each is looked at on its own) */
      parts.forEach((src, k) => { const r = refs[k]; if (src !== null) visit(src, s => { const next = ctx.flateStream(enc(s)); if (r instanceof PDFRef) ctx.assign(r, next); else if (c instanceof PDFArray) c.set(k, ctx.register(next)); }); });
      continue;
    }
    visit(parts.join('\n'), s => p.node.set(PDFName.of('Contents'), ctx.register(ctx.flateStream(enc(s)))));
  }
  for (const [ref, o] of [...ctx.enumerateIndirectObjects()]) {
    if (!(o instanceof PDFRawStream) || o.dict.get(PDFName.of('Subtype'))?.toString() !== '/Form') continue;
    const src = decode(o);
    if (src === null) continue;
    visit(src, s => {
      const ns = ctx.flateStream(enc(s));
      for (const [k, v] of o.dict.entries()) if (!['/Filter', '/DecodeParms', '/Length'].includes(k.toString())) ns.dict.set(k, v);
      ctx.assign(ref, ns);
    });
  }
}

/** The XMP metadata streams (the document's, and those of pictures and parts), with their owners. */
function eachXmp(doc: PDFDocument, visit: (text: string, owner: PDFDict) => void) {
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    const d = o instanceof PDFDict ? o : o instanceof PDFStream ? o.dict : null, x = d?.lookup(PDFName.of('Metadata'));
    if (d && x instanceof PDFRawStream) { let s: string; try { s = new TextDecoder().decode(decodeWhole(x)); } catch { s = latin(x.contents); }
      /* (a letter may be written as its number, &#101;: the words are looked for in both; the names of its elements
         and attributes, xmp:MetadataDate, pdf:Producer, are the format's own and not looked in) */
      s = s.replace(/<[/?!]?[\w:.-]*/g, '<').replace(/[\w:.-]+(\s*=\s*["'])/g, '$1');
      const plain = unescape(s); visit(plain === s ? s : `${s}\n${plain}`, d); }
  }
}

/** The bytes a (literal) or <hex> string of a content stream stands for. */
function contentBytes(s: string): Uint8Array {
  let bytes: number[];
  if (s.startsWith('<')) { const h = s.slice(1, -1).replace(/\s/g, ''); bytes = (h.length % 2 ? `${h}0` : h).match(/../g)?.map(x => parseInt(x, 16)) ?? []; }
  else {
    bytes = [];
    const b = s.slice(1, -1), esc: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12 };
    for (let i = 0; i < b.length; i++) {
      if (b[i] !== '\\') { bytes.push(b.charCodeAt(i) & 255); continue; }
      const c = b[++i];
      if (c === undefined) break;
      if (c in esc) bytes.push(esc[c]);
      else if (/[0-7]/.test(c)) { const m = /^[0-7]{1,3}/.exec(b.slice(i))![0]; bytes.push(parseInt(m, 8) & 255); i += m.length - 1; }
      else if (c === '\r' || c === '\n') { if (c === '\r' && b[i + 1] === '\n') i++; }
      else bytes.push(c.charCodeAt(0) & 255);
    }
  }
  return Uint8Array.from(bytes);
}
/** Text written in a content stream: a (literal) or <hex> string, UTF-16 when it starts with its byte order mark. */
export function contentString(s: string): string {
  const u = contentBytes(s);
  return u[0] === 0xfe && u[1] === 0xff ? new TextDecoder('utf-16be').decode(u.subarray(2)) : latin(u);
}

/** The actual, alternate and expansion texts written in a content stream's own property lists. */
function inlineTexts(src: string): string[] {
  const out: string[] = [];
  withoutInlineAlt(src, x => { out.push(contentString(x)); return false; });
  return out;
}

/** A place's text as it is looked in: a comment's rich text (/RC, XHTML) also without its tags and entities, so words
 *  styled in pieces (Jane <b>Roe</b>) are found. */
const seen = (slot: Slot, text: string) => (slot.key === 'RC' && text.includes('<') ? `${text}\n${unescape(text.replace(/<[^>]*>/g, ''))}` : text);
const hit = (s: string, w: Wanted) => (typeof w === 'string' ? !!skeleton(w) && skeleton(s).includes(skeleton(w)) : new RegExp(w.source, w.flags.replace('g', '')).test(s));
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A word (or words) as a pattern that matches only whole words: no letter or digit right before or after it. */
export function wholeWord(w: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])${w.trim().split(/\s+/).map(escape).join('\\s+')}(?![\\p{L}\\p{N}])`, 'iu');
}

/** An attached file's words, and whether some of it could not be read as text here (a PDF, a picture, a locked file). Office
 *  files and other zips are unpacked, and zips inside them, two deep. */
function attachedText(b: Uint8Array, deep = 0): { text: string; unread: boolean } {
  if (!latin(b.subarray(0, 8)).startsWith('PK')) { const s = plainText(b); return { text: s ?? '', unread: s === null }; }
  if (deep > 2) return { text: '', unread: true };
  try {
    const z = safeUnzip(b, { maxEntry: 64 * 1024 * 1024, maxTotal: 256 * 1024 * 1024 }), names = Object.keys(z);
    /* (a part that is not text, a picture in a document, is passed over; a file that is one in a plain zip cannot be) */
    const office = names.includes('[Content_Types].xml') || names.includes('mimetype'), out = [names.join('\n')];
    let unread = false;
    for (const n of names) {
      if (n.endsWith('/')) continue;
      const x = attachedText(z[n], deep + 1);
      /* (a zip or a PDF inside an Office file is a file of its own, not one of its parts: it cannot be passed over) */
      if (x.unread && (!office || latin(z[n].subarray(0, 2)) === 'PK' || latin(z[n].subarray(0, 5)) === '%PDF-')) unread = true;
      out.push(x.text);
      if (/\.(xml|rels|x?html?)$/i.test(n)) out.push(unescape(x.text.replace(/<\/(?:w:p|a:p|si|text:p|p)>/g, '\n').replace(/<[^>]*>/g, '')));
    }
    return { text: out.join('\n'), unread };
  } catch { return { text: '', unread: true }; }
}
const unescape = (s: string) => s.replace(/&#(x?)([0-9a-f]+);/gi, (w, h, n) => { const c = parseInt(n, h ? 16 : 10); return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : w; }).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
/** Bytes as text in the encoding they are in, or null when they are not text. */
function plainText(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  if (latin(b.subarray(0, 5)) === '%PDF-' || b.subarray(0, 65536).includes(0)) return null;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}
/** The attached files that hold any of the words, and those that could not be read to tell. Redact does not change
 *  attached files. */
export function inAttached(doc: PDFDocument, wanted: Wanted[]): { holding: string[]; unread: string[] } {
  const words = wanted.filter(w => typeof w !== 'string' || w.trim()), out = { holding: [] as string[], unread: [] as string[] };
  if (!words.length) return out;
  const ctx = doc.context, names = new Map<unknown, string>(), xfa = new Set<unknown>();
  for (const o of everyDict(doc)) {
    const ef = o.lookup(PDFName.of('EF')); if (!(ef instanceof PDFDict)) continue;
    const n = [o.lookup(PDFName.of('UF')), o.lookup(PDFName.of('F'))].find(isText)?.decodeText() ?? '';
    for (const [, v] of ef.entries()) names.set(v instanceof PDFRef ? ctx.lookup(v) : v, n);
  }
  /* (a form's own XFA parts are often marked as embedded files: no attachment, and not read here) */
  const af = doc.catalog.lookup(PDFName.of('AcroForm')), x = af instanceof PDFDict ? af.lookup(PDFName.of('XFA')) : undefined;
  if (x instanceof PDFArray) for (let i = 0; i < x.size(); i++) xfa.add(x.lookup(i));
  for (const [, o] of ctx.enumerateIndirectObjects()) {
    if (!(o instanceof PDFRawStream) || (!names.has(o) && o.dict.get(PDFName.of('Type'))?.toString() !== '/EmbeddedFile')) continue;
    const name = names.get(o) || t('Attached file');
    let x = { text: '', unread: true }; try { x = attachedText(decodeWhole(o)); } catch { /* not readable */ }
    if (words.some(w => hit(x.text, w))) out.holding.push(name);
    else if (x.unread && !xfa.has(o)) out.unread.push(name);
  }
  return { holding: [...new Set(out.holding)], unread: [...new Set(out.unread)] };
}

/** Where else in the file the words are, outside the page text: kinds of place, each named once. The words are what
 *  Redact takes out (blankElsewhere): words typed, and the patterns chosen (an email address, a phone number), each
 *  looked for. The content of attached files is looked at too (as text), though Redact cannot change it. */
export async function foundElsewhere(bytes: Uint8Array, wanted: Wanted | Wanted[]): Promise<string[]> {
  const words = (Array.isArray(wanted) ? wanted : [wanted]).filter(w => typeof w !== 'string' || skeleton(w));
  if (!words.length) return [];
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true, throwOnInvalidObject: false });
  const any = (s: string) => words.some(w => hit(s, w));
  const found = new Set<string>();
  eachPlace(doc, s => { const v = read(s); if (isText(v) && any(seen(s, v.decodeText()))) found.add(kindName(s.kind)); });
  eachXmp(doc, x => { if (any(x)) found.add(t('document properties')); });
  eachContent(doc, src => { if (inlineTexts(src).some(any)) found.add(t('alternate text of pictures or parts')); });
  eachScript(doc, x => { if (any(x)) found.add(kindName('other')); });
  eachAppearance(doc, (o, x) => { if (any(x)) found.add(kindName(o.get(PDFName.of('Subtype'))?.toString() === '/Widget' ? 'form' : 'comments')); });
  if (inAttached(doc, words).holding.length) found.add(t('attached files'));
  return [...found];
}

/** A button field's state given another name, in the field, its boxes and what they draw. */
function renameState(doc: PDFDocument, field: PDFDict, from: PDFName, to: PDFName) {
  const kids = field.lookup(PDFName.of('Kids')), all = [field, ...(kids instanceof PDFArray ? kids.asArray().map(k => (k instanceof PDFRef ? doc.context.lookup(k) : k)) : [])];
  for (const d of all) {
    if (!(d instanceof PDFDict)) continue;
    for (const k of ['V', 'DV', 'AS']) if (d.get(PDFName.of(k)) === from) d.set(PDFName.of(k), to);
    const ap = d.lookup(PDFName.of('AP'));
    if (ap instanceof PDFDict) for (const k of ['N', 'D', 'R']) { const s = ap.lookup(PDFName.of(k)); const v = s instanceof PDFDict ? s.get(from) : undefined; if (s instanceof PDFDict && v) { s.delete(from); s.set(to, v); } }
  }
}

/** The words taken out of every place outside the page text that Redact changes (eachPlace, the XMP metadata, and the
 *  actual and alternate text in content streams): each one found is replaced by a black bar; text where the words are
 *  found only once line breaks or joined letters are set aside is replaced whole. A comment or form field changed
 *  loses its drawn appearance, which shows the old text (the reader draws it again from the new text); metadata
 *  holding the words goes whole. Returns how many places changed. */
export function blankElsewhere(doc: PDFDocument, wanted: Wanted[], cleaned?: Set<string>, opts: { scripts?: boolean } = {}): number {
  let n = 0;
  const words = wanted.filter(w => typeof w !== 'string' || w.trim());
  const any = (s: string) => words.some(w => hit(s, w));
  const redraw = new Set<PDFDict>(), /* one new name for a name wherever it is: the answer and the list of choices stay the same word */ renamed = new Map<PDFName, PDFName>();
  /* a named destination given a new name: the links and bookmarks that open it by that name follow it */
  const destNames = new Map<string, PDFHexString>();
  eachPlace(doc, slot => {
    /* (a script written as text is code: left alone when scripts are) */
    if (opts.scripts === false && slot.kind === 'other' && slot.key === 'JS') return;
    const v = read(slot);
    /* (a tick box's or option's answer is a name, the same one its boxes and their looks use: all renamed) */
    if (v instanceof PDFName && slot.kind === 'form' && any(v.decodeText())) {
      n++; cleaned?.add(kindName('form'));
      const to = renamed.get(v) ?? PDFName.of(`Redacted${renamed.size + 1}`); renamed.set(v, to);
      if (slot.holder instanceof PDFDict) renameState(doc, slot.owner, v, to); else slot.holder.set(slot.key as number, to);
      return;
    }
    if (!isText(v)) return;
    const was = v.decodeText();
    let s = was;
    for (const w of words) {
      const re = typeof w === 'string' ? new RegExp(w.trim().split(/\s+/).map(escape).join('\\s+'), 'giu') : new RegExp(w.source, w.flags.includes('g') ? w.flags : `${w.flags}g`);
      s = s.replace(re, MASK);
      if (hit(seen(slot, s), w)) s = MASK;
    }
    if (s === was) return;
    if (slot.kind === 'other' && slot.holder instanceof PDFArray && typeof slot.key === 'number' && slot.key % 2 === 0) {
      const to = PDFHexString.fromText(`${s} ${destNames.size + 1}`);
      destNames.set(was, to); write(slot, to); n++; cleaned?.add(kindName(slot.kind));
      return;
    }
    write(slot, PDFHexString.fromText(s));
    n++; cleaned?.add(kindName(slot.kind));
    /* any matched text of a comment or field makes its drawing go: a stamp can draw its author ("APPROVED by …"), so a
       look that might show the words is never kept (round 2, CODE-2) */
    if (slot.kind === 'comments' || slot.kind === 'form') redraw.add(slot.owner);
  });
  // what a changed comment or field draws is its old text: the drawing goes, for it and each of its boxes, and a
  // form asks the reader to draw its fields again
  const af = doc.catalog.lookup(PDFName.of('AcroForm'));
  for (const d of redraw) {
    const kids = d.lookup(PDFName.of('Kids')), boxes = [d, ...(kids instanceof PDFArray ? kids.asArray().map(k => (k instanceof PDFRef ? doc.context.lookup(k) : k)) : [])];
    for (const b of boxes) if (b instanceof PDFDict) b.delete(PDFName.of('AP'));
    if (af instanceof PDFDict && d.get(PDFName.of('Subtype'))?.toString() !== '/Text') af.set(PDFName.of('NeedAppearances'), doc.context.obj(true));
  }
  if (destNames.size) for (const o of [...everyDict(doc)]) for (const k of ['Dest', 'D']) {
    const v = o.get(PDFName.of(k)), to = isText(v) ? destNames.get(v.decodeText()) : undefined;
    if (to) o.set(PDFName.of(k), to);
  }
  eachXmp(doc, (x, owner) => { if (any(x)) { owner.delete(PDFName.of('Metadata')); n++; cleaned?.add(t('document properties')); } });
  eachContent(doc, (src, put) => {
    if (!inlineTexts(src).some(any)) return;
    put(withoutInlineAlt(src, x => any(contentString(x))));
    n++; cleaned?.add(kindName('alt'));
  });
  if (opts.scripts !== false) eachScript(doc, (src, put) => {
    let s = src;
    for (const w of words) {
      const re = typeof w === 'string' ? new RegExp(w.trim().split(/\s+/).map(escape).join('\\s+'), 'giu') : new RegExp(w.source, w.flags.includes('g') ? w.flags : `${w.flags}g`);
      s = s.replace(re, '***');
    }
    /* (found only once spacing or joined letters are set aside: the script or data goes whole) */
    if (any(s)) s = '';
    if (s !== src) { put(s); n++; cleaned?.add(kindName('other')); }
  });
  // a comment, stamp or field box whose drawing shows the words loses the drawing (the reader draws a field again)
  eachAppearance(doc, (o, x) => {
    if (!any(x)) return;
    o.delete(PDFName.of('AP')); n++; cleaned?.add(kindName(o.get(PDFName.of('Subtype'))?.toString() === '/Widget' ? 'form' : 'comments'));
    if (af instanceof PDFDict && o.get(PDFName.of('Subtype'))?.toString() === '/Widget') af.set(PDFName.of('NeedAppearances'), doc.context.obj(true));
  });
  return n;
}

/** The answers of form fields Redact removed, in the form's XFA data too (a form made for both kinds of reader keeps
 *  each answer there as well): each element holding just one of `values` is emptied to ***, as Mark all does. With
 *  `check`, nothing is changed and the count is of those still there. */
export function xfaAnswers(doc: PDFDocument, values: string[], check = false): number {
  const want = new Set(values.map(skeleton).filter(v => v.length >= 3));
  if (!want.size) return 0;
  const un = (x: string) => x.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x?)([0-9a-f]+);/gi, (_, h, d) => String.fromCodePoint(parseInt(d, h ? 16 : 10))).replace(/&amp;/g, '&');
  let n = 0;
  eachScript(doc, (src, put) => {
    let k = 0;
    const out = src.replace(/>([^<]+)</g, (m, body: string) => (want.has(skeleton(un(body))) ? (k++, '>***<') : m));
    n += k;
    if (k && !check) put(out);
  }, true);
  return n;
}

/** Whether any of the words are still in a place outside the page text that Redact changes (the check after
 *  redacting). */
export function leftElsewhere(doc: PDFDocument, wanted: Wanted[]): boolean {
  let left = false;
  const words = wanted.filter(w => typeof w !== 'string' || w.trim());
  const any = (s: string) => words.some(w => hit(s, w));
  eachPlace(doc, s => { const v = read(s); if ((isText(v) || (v instanceof PDFName && s.kind === 'form')) && any(seen(s, v.decodeText()))) left = true; });
  eachXmp(doc, x => { if (any(x)) left = true; });
  eachContent(doc, src => { if (inlineTexts(src).some(any)) left = true; });
  eachScript(doc, x => { if (any(x)) left = true; });
  eachAppearance(doc, (_, x) => { if (any(x)) left = true; });
  return left;
}

/** The kinds of place (as foundElsewhere names them) that Redact itself cleans: all but the content of attached
 *  files. */
export const cleanedByRedact = () => [t('bookmarks'), t('alternate text of pictures or parts'), t('comments'), t('form answers'), t('document properties'), t('names of attached files'), t('links, scripts and other names')];

/** The PDF's own words, written bare in the file: the word found as one of these is not left text. */
const SYNTAX = new Set(['obj', 'endobj', 'stream', 'endstream', 'xref', 'trailer', 'startxref', 'true', 'false', 'null']);
const DELIM = /[\s()<>[\]{}/%]/;
/** Whether `w` is written in the raw file other than as the PDF's own syntax: inside a name (/Length, /Filter,
 *  /Metadata, a dictionary's key or a value such as /FlateDecode) or a keyword (endstream) it is not counted. */
function inRaw(raw: string, w: string): boolean {
  for (let i = raw.indexOf(w); w && i >= 0; i = raw.indexOf(w, i + 1)) {
    let a = i, b = i + w.length;
    while (a > 0 && !DELIM.test(raw[a - 1])) a--;
    while (b < raw.length && !DELIM.test(raw[b])) b++;
    if (raw[a - 1] === '/' || SYNTAX.has(raw.slice(a, b))) continue;
    return true;
  }
  return false;
}

/** Of words still shown on a page that was not marked, those the file also holds where they are not seen (PB-A09): each
 *  place a word is in is looked at on its own, as being shown on one page says nothing of a second copy. `drawn`: in a
 *  drawing no page draws (and which ones); `data`: as a whole word in any other text of the file. What the pages draw
 *  is not looked at, nor are the places foundElsewhere has checked already. */
export function hiddenCopies(doc: PDFDocument, words: string[]): { drawn: Set<string>; data: Set<string>; undrawn: Set<PDFRef> } {
  const out = { drawn: new Set<string>(), data: new Set<string>(), undrawn: new Set<PDFRef>() };
  if (!words.length) return out;
  const ctx = doc.context, drawn = drawnBy(doc), whole = words.map(w => [w, wholeWord(w)] as const), shown = new Set<unknown>([...namedBy(doc).keys()].map(r => (r instanceof PDFRef ? ctx.lookup(r) : r)));
  for (const p of doc.getPages()) { const c = p.node.lookup(PDFName.of('Contents')); shown.add(c); if (c instanceof PDFArray) for (let i = 0; i < c.size(); i++) shown.add(c.lookup(i)); }
  eachAppearance(doc, o => { const ap = o.lookup(PDFName.of('AP')); if (ap instanceof PDFDict) for (const [, v] of ap.entries()) { const s = v instanceof PDFRef ? ctx.lookup(v) : v; shown.add(s); if (s instanceof PDFDict) for (const [, x] of s.entries()) shown.add(x instanceof PDFRef ? ctx.lookup(x) : x); } });
  /* (the places looked at one by one elsewhere: their texts are not counted again here) */
  const known = new Set<unknown>(); eachPlace(doc, s => { known.add(read(s)); });
  for (const w of appData(doc, words)) out.data.add(w);
  for (const [ref, o] of ctx.enumerateIndirectObjects()) {
    const todo: unknown[] = [o instanceof PDFStream ? o.dict : o];
    for (let n = 0; todo.length && n < 1e6; n++) {
      const x = todo.pop();
      if (isText(x)) { if (!known.has(x)) for (const [w, re] of whole) if (hit(x.decodeText(), re)) out.data.add(w); }
      else if (x instanceof PDFDict) for (const [, v] of x.entries()) todo.push(v);
      else if (x instanceof PDFArray) todo.push(...x.asArray());
    }
    if (!(o instanceof PDFRawStream) || shown.has(o)) continue;
    const form = o.dict.get(PDFName.of('Subtype'))?.toString() === '/Form' || o.dict.has(PDFName.of('PatternType'));
    if (!form) continue;
    /* (a drawing's letters can be set one by one, with no spaces to tell whole words by) */
    let text: string; try { text = drawn(o); } catch { continue; }
    for (const w of words) if (hit(text, w)) { out.drawn.add(w); out.undrawn.add(ref); }
  }
  return out;
}

/** Takes a form's hidden page templates out when one holds any of the words: no page shows them, so what they hold cannot
 *  be marked. Looked at before the save lets go of fonts no page uses, without which they could not be read. */
export function dropTemplates(doc: PDFDocument, words: Wanted[]): boolean {
  const names = doc.catalog.lookup(PDFName.of('Names')), look = (o: unknown) => (o instanceof PDFRef ? doc.context.lookup(o) : o);
  if (!(names instanceof PDFDict) || !words.length) return false;
  const drawn = drawnBy(doc);
  let found = false;
  const walk = (n: unknown, depth: number) => {
    if (!(n instanceof PDFDict) || depth > 30 || found) return;
    const own = n.lookup(PDFName.of('Names')), kids = n.lookup(PDFName.of('Kids'));
    if (own instanceof PDFArray) for (let i = 1; i < own.size(); i += 2) {
      const p = own.lookup(i), c = p instanceof PDFDict ? p.lookup(PDFName.of('Contents')) : undefined, parts: PDFRawStream[] = [];
      for (const x of c instanceof PDFArray ? c.asArray().map(look) : [c]) if (x instanceof PDFRawStream) parts.push(x);
      /* (one that cannot be read is not kept on trust) */
      try { const text = parts.map(drawn).join(''); if (words.some(w => hit(text, w))) found = true; } catch { found = true; }
    }
    if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) walk(kids.lookup(i), depth + 1);
  };
  walk(names.lookup(PDFName.of('Templates')), 0);
  if (found) names.delete(PDFName.of('Templates'));
  return found;
}

/** The names a PDF is written with, and the ones Office apps give to their styles: a word that is one of these is not text left behind. */
const USUAL_NAMES = new Set(('Type Subtype Page Pages Catalog Font Name Names Title Author Subject Keywords Creator Producer Contents Parent Kids Count Rect Border Color Length Filter Image Form Group Pattern Shading Function Encoding Differences Metadata Outlines First Last Next Prev Dest Action Link Text Widget Annot Annots Root Info Size Index Order Matrix Resources Rotate Unknown Trapped True False None Normal Body Table Heading Head Header Footer List Label Span Figure Caption Formula Note Reference Quote Code Document Part Section Sect Article Index Private Artifact Attached Bottom Left Right Top Center Layout Placement Block Inline Start After Before Width Height Scope Column Row Summary Standard Bold Italic Regular Roman Times Courier Helvetica Arial Symbol Print View Design Usage Export Identity Adobe Registry Ordering Supplement Default Redacted Process Colorants Separation Black Cyan Magenta Yellow Perceptual Intent Mask Decode Predictor Colors Columns Rows Interpolate Marked Suspects Language Data Object Stream').toLowerCase().split(' '));
/** Where a font's own name stands: "Georgia" there is the typeface, not the person. */
const FONT_NAMES = new Set(['BaseFont', 'FontName']);
/** The words a name of the file's own is made of (/ZorblatValue: Zorblat, Value). Not what a part is listed under (/F1). */
const nameWords = (n: string) => n.replace(/^[A-Z]{6}\+/, '').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').split(/[^\p{L}\p{M}\p{N}']+/u).filter(Boolean);

/** The comments in a content stream (% to the end of the line), outside its strings. */
function commentsIn(src: string): string[] {
  const out: string[] = [];
  if (!src.includes('%')) return out;
  for (let i = 0; i < src.length; i++) {
    if (src[i] === '(') { let depth = 1; for (i++; i < src.length && depth; i++) { if (src[i] === '\\') i++; else if (src[i] === '(') depth++; else if (src[i] === ')') depth--; } i--; }
    else if (src[i] === '%') { const from = i; while (i < src.length && src[i] !== '\n' && src[i] !== '\r') i++; out.push(src.slice(from, i)); }
  }
  return out;
}

/** A picture, a font program, an attached file or the XMP: looked at elsewhere, or not text. */
function notText(o: PDFRawStream): boolean {
  const d = o.dict, sub = d.get(PDFName.of('Subtype'))?.toString() ?? '', type = d.get(PDFName.of('Type'))?.toString();
  return sub === '/Image' || type === '/EmbeddedFile' || type === '/Metadata' || ['Length1', 'Length2', 'Length3'].some(k => d.has(PDFName.of(k))) || ['/Type1C', '/CIDFontType0C', '/OpenType'].includes(sub);
}
/** The words (three letters or more; three only as a whole word) in what the file holds and no page draws as text: data an
 *  app kept for itself in a stream of its own, a comment in the page content, a name (/Ann#20Lee). */
function appData(doc: PDFDocument, words: string[]): Set<string> {
  const found = new Set<string>(), real = words.filter(w => skeleton(w).length >= 3).map(w => ({ w, k: skeleton(w), whole: wholeWord(w) }));
  if (!real.length) return found;
  const look = (text: string) => { const s = skeleton(text); for (const { w, k, whole } of real) if (!found.has(w) && s.includes(k) && (k.length > 3 || whole.test(text))) found.add(w); };
  const names = new Set<string>(), content = new Set<unknown>();
  for (const p of doc.getPages()) { const c = p.node.lookup(PDFName.of('Contents')); content.add(c); if (c instanceof PDFArray) for (let i = 0; i < c.size(); i++) content.add(c.lookup(i)); }
  /* (a form's XFA is looked in by foundElsewhere, as its answers are) */
  const af = doc.catalog.lookup(PDFName.of('AcroForm')), xfa = af instanceof PDFDict ? af.lookup(PDFName.of('XFA')) : undefined, known = new Set<unknown>(xfa instanceof PDFArray ? xfa.asArray().map(x => doc.context.lookup(x)) : [xfa]);
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    const todo: unknown[] = [o instanceof PDFStream ? o.dict : o];
    for (let n = 0; todo.length && n < 1e6; n++) {
      const x = todo.pop();
      if (x instanceof PDFName) names.add(x.decodeText());
      else if (x instanceof PDFDict) for (const [k, v] of x.entries()) { names.add(k.decodeText()); if (!FONT_NAMES.has(k.decodeText())) todo.push(v); }
      else if (x instanceof PDFArray) todo.push(...x.asArray());
    }
    if (!(o instanceof PDFRawStream) || notText(o)) continue;
    const d = o.dict, sub = d.get(PDFName.of('Subtype'))?.toString(), type = d.get(PDFName.of('Type'))?.toString();
    let src: string; try { src = latin(decodeWhole(o)); } catch { continue; }
    if (content.has(o) || sub === '/Form' || d.has(PDFName.of('PatternType')) || sub === '/Type3') { for (const c of commentsIn(src)) look(c); continue; }
    /* (a font's own tables and a colour profile hold names of their makers, never the document's words) */
    if (known.has(o) || src.includes('begincmap') || src.slice(36, 40) === 'acsp' || type === '/XRef' || type === '/ObjStm') continue;
    const b = enc(src);
    for (const as of ['utf-8', 'utf-16be', 'utf-16le']) look(new TextDecoder(as).decode(b));
    look(src);
  }
  for (const n of names) { const ws = nameWords(n).filter(x => !USUAL_NAMES.has(x.toLowerCase())), whole = skeleton(ws.join('')); for (const { w, k } of real) if (k.length > 3 && (whole === k || ws.some(x => skeleton(x) === k))) found.add(w); }
  return found;
}

/** Past this size the file's raw bytes are not read as one text (its streams and strings still are). */
const RAW_MAX = 64 << 20;

/** The words (of those given) still written in the file's data: drawn by any stream (the strings it draws, as written),
 *  held in any string of any object or in an app's own data (appData), or, for words of six letters or more with a letter in
 *  them, in the file's raw bytes (as text, or as the UTF-16 a PDF string may hold; shorter ones, or numbers, would be found by chance in packed
 *  data and in the file's own numbers). Pictures, font programs, attached files and XMP are not read here (the last two
 *  are looked at by inAttached and foundElsewhere). */
export async function inFileData(bytes: Uint8Array, words: string[]): Promise<string[]> {
  const wanted = words.filter(w => skeleton(w));
  if (!wanted.length) return [];
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true, throwOnInvalidObject: false });
  const found = appData(doc, wanted), drawn = drawnBy(doc), xmp: string[] = [];
  const look = (text: string) => { const k = skeleton(text); for (const w of wanted) if (k.includes(skeleton(w))) found.add(w); };
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    /* (strings anywhere: in the object, in a stream's dictionary, in lists and dictionaries inside them) */
    const todo: unknown[] = [o instanceof PDFStream ? o.dict : o];
    for (let n = 0; todo.length && n < 1e6; n++) {
      const x = todo.pop();
      if (isText(x)) look(x.decodeText());
      else if (x instanceof PDFDict) for (const [, v] of x.entries()) todo.push(v);
      else if (x instanceof PDFArray) todo.push(...x.asArray());
    }
    if (!(o instanceof PDFRawStream)) continue;
    if (o.dict.get(PDFName.of('Type'))?.toString() === '/Metadata') xmp.push(latin(o.contents));
    if (notText(o)) continue;
    try { look(drawn(o)); } catch { /* not a stream that can be read */ }
  }
  const long = wanted.filter(w => skeleton(w).length >= 6 && /\p{L}/u.test(w) && !found.has(w));
  if (long.length && bytes.length <= RAW_MAX) {
    /* (the XMP is looked at, as words, by foundElsewhere: its own element names are not looked for here) */
    let all = latin(bytes);
    for (const x of xmp) { const at = x.length > 16 ? all.indexOf(x) : -1; if (at >= 0) all = all.slice(0, at) + ' '.repeat(x.length) + all.slice(at + x.length); }
    const raw = all.toLowerCase(), hexRaw = raw.replace(/\s+/g, '');
    const utf16 = (w: string) => [...w].map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
    for (const w of long) if (inRaw(raw, w.toLowerCase()) || hexRaw.includes(utf16(w.toLowerCase())) || hexRaw.includes(utf16(w).toLowerCase())) found.add(w);
  }
  return wanted.filter(w => found.has(w));
}
