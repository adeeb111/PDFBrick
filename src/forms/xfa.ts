/* XFA forms and FDF files.
   XFA is an older form format (an XML form inside the PDF). A "static" XFA form also has ordinary fields under it,
   which most readers show; Acrobat shows the XML one, with its own copy of the answers. A "dynamic" one has no
   ordinary fields: only Acrobat draws it. Its answers (the "datasets" part) can still be read out.
   FDF is the older form-data file (PDF syntax, not XML). */
import { PDFDocument, PDFDict, PDFArray, PDFName, PDFRawStream, PDFString, PDFHexString, type PDFObject } from 'pdf-lib';
import { parseSafeXml } from '../formats/zip';
import { decodeCapped } from '../inspect/stream';
import type { Answers } from './data';

export type XfaKind = 'none' | 'static' | 'dynamic';

/* text as its first bytes say it is written: UTF-16 with its mark (or with XML's first "<" two bytes wide), else UTF-8 */
function unpack(b: Uint8Array): string {
  const le = (b[0] === 0xFF && b[1] === 0xFE) || (b[0] === 0x3C && b[1] === 0), be = (b[0] === 0xFE && b[1] === 0xFF) || (b[0] === 0 && b[1] === 0x3C);
  return new TextDecoder(le ? 'utf-16le' : be ? 'utf-16be' : 'utf-8').decode(b);
}

/** The XFA's XML parts by name (template, datasets…), or a single part named "xdp". */
export function xfaParts(doc: PDFDocument): Map<string, string> {
  const out = new Map<string, string>(), acro = doc.catalog.lookup(PDFName.of('AcroForm'));
  const x = acro instanceof PDFDict ? acro.lookup(PDFName.of('XFA')) : undefined;
  /* (all the parts together are kept to a limit, not only each one) */
  let room = 64 << 20;
  const text = (o: PDFObject | undefined) => { if (!(o instanceof PDFRawStream)) return ''; const b = decodeCapped(o, Math.min(room, 32 << 20)).bytes; room -= b.length; return unpack(b); };
  if (x instanceof PDFArray) for (let i = 0; i + 1 < x.size(); i += 2) { const n = x.lookup(i); out.set(n instanceof PDFString || n instanceof PDFHexString ? n.decodeText() : String(i), text(x.lookup(i + 1))); }
  else if (x) out.set('xdp', text(x));
  return out;
}

/** Whether the form is XFA, and of which kind. */
export function xfaKind(doc: PDFDocument): XfaKind {
  const acro = doc.catalog.lookup(PDFName.of('AcroForm'));
  if (!(acro instanceof PDFDict) || !acro.get(PDFName.of('XFA'))) return 'none';
  const fields = acro.lookup(PDFName.of('Fields'));
  const needs = doc.catalog.get(PDFName.of('NeedsRendering'))?.toString() === 'true';
  return needs || !(fields instanceof PDFArray) || fields.size() === 0 ? 'dynamic' : 'static';
}

/** The answers kept in an XFA form's datasets: each filled element by its path below the data root ("form1.Name"). */
export function xfaAnswers(doc: PDFDocument): Answers {
  const parts = xfaParts(doc), all = [...parts.values()].join('\n');
  const m = /<((?:[\w.-]+:)?)datasets\b[\s\S]*?<\/\1datasets>/.exec(parts.get('datasets') ?? all);
  if (!m) return {};
  let xml: Document;
  try { xml = parseSafeXml(m[0]); } catch { return {}; }
  const data = [...xml.getElementsByTagName('*')].find(e => e.localName === 'data');
  const out: Answers = {};
  /* names as XFA writes them: a repeated element is numbered from its second ([1], [2]…) */
  const walk = (el: Element, path: string, depth = 0) => {
    /* (no form is nested this deep) */
    if (depth > 200) return;
    const kids = [...el.children].filter(c => c.localName !== 'dataDescription');
    const ownText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim());
    /* (an answer left empty is one too: put back, it empties the field; formatted text is one answer, with its tags) */
    if (!kids.length || kids.some(k => k.namespaceURI === 'http://www.w3.org/1999/xhtml' || (ownText && /^(body|p|span|b|i|u|br|sub|sup)$/.test(k.localName)))) { out[path] = el.textContent?.trim() ?? ''; return; }
    if (ownText) out[path] = [...el.childNodes].filter(n => n.nodeType === 3 || n.nodeType === 4).map(n => n.textContent).join('').trim();
    const seen = new Map<string, number>();
    for (const k of kids) { const n = seen.get(k.localName) ?? 0; seen.set(k.localName, n + 1); walk(k, `${path}.${k.localName}${n ? `[${n}]` : ''}`, depth + 1); }
  };
  if (data) { const seen = new Map<string, number>(); for (const k of [...data.children]) { const n = seen.get(k.localName) ?? 0; seen.set(k.localName, n + 1); walk(k, `${k.localName}${n ? `[${n}]` : ''}`); } }
  return out;
}

// ---------------------------------------------------------------- FDF

/* a string as FDF writes it: plain ASCII as is (escaped), anything else as UTF-16 with its byte-order mark */
const fdfString = (s: string) => /^[\x20-\x7e\r\n\t]*$/.test(s) ? `(${s.replace(/[\\()]/g, m => `\\${m}`).replace(/\r/g, '\\r').replace(/\n/g, '\\n').replace(/\t/g, '\\t')})` : `<FEFF${[...s].flatMap(c => { const u = c.codePointAt(0)!; return u > 0xFFFF ? [0xD800 + ((u - 0x10000) >> 10), 0xDC00 + ((u - 0x10000) & 0x3FF)] : [u]; }).map(u => u.toString(16).padStart(4, '0').toUpperCase()).join('')}>`;
/* a name as FDF writes it: anything but plain letters as #xx of its UTF-8 bytes */
const fdfName = (s: string) => `/${[...new TextEncoder().encode(s)].map(b => (b > 0x20 && b < 0x7f && !'#/()<>[]{}%'.includes(String.fromCharCode(b)) ? String.fromCharCode(b) : `#${b.toString(16).padStart(2, '0').toUpperCase()}`)).join('')}`;

export type FdfKind = { kind: 'text' | 'check' | 'radio' | 'choice'; on?: string; multi?: boolean };

/** Answers as an FDF file (one field each, by full name). With the fields' kinds, as other PDF programs expect: a box
 *  or a radio button's answer as a name (/Yes, /Off), a list with several chosen as an array, a text's line breaks
 *  as carriage returns. */
export function toFdf(a: Answers, file = '', kinds: Record<string, FdfKind> = {}): string {
  const value = (k: string, v: string) => {
    const f = kinds[k];
    if (f?.kind === 'check') return v.trim() && !/^(no|false|off|0)$/i.test(v.trim()) ? fdfName(/^(yes|true|on|1|x|checked)$/i.test(v.trim()) ? f.on || 'Yes' : v.trim()) : '/Off';
    if (f?.kind === 'radio') return v.trim() ? fdfName(v.trim()) : '/Off';
    if (f?.kind === 'choice' && v.includes('\n')) return `[${v.split('\n').map(fdfString).join(' ')}]`;
    if (!f && v.includes('\n')) return `[${v.split('\n').map(fdfString).join(' ')}]`;
    return fdfString(v.replace(/\r?\n/g, '\r'));
  };
  const fields = Object.entries(a).map(([k, v]) => `<< /T ${fdfString(k)} /V ${value(k, v)} >>`).join('\n');
  return `%FDF-1.2\n%âãÏÓ\n1 0 obj\n<< /FDF << /Fields [\n${fields}\n]${file ? ` /F ${fdfString(file)}` : ''} >> >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`;
}

type V = string | number | V[] | { [k: string]: V } | { name: string } | { ref: number };
const isDict = (v: V | undefined): v is { [k: string]: V } => !!v && typeof v === 'object' && !Array.isArray(v) && !('name' in v && typeof v.name === 'string' && Object.keys(v).length === 1) && !('ref' in v && Object.keys(v).length === 1);

/** Answers from an FDF file: each field's /T and /V, nested fields (/Kids) as dotted names, fields kept as objects of
 *  their own followed. */
export function readFdf(bytes: Uint8Array): Answers {
  /* (some programs write the whole file two bytes a letter; a letter past the first 256 is written as PDF writes it) */
  const wide = (bytes[0] === 0xFE && bytes[1] === 0xFF) || (bytes[0] === 0xFF && bytes[1] === 0xFE);
  const s = wide ? unpack(bytes).replace(/\(((?:\\[\s\S]|[^\\()])*)\)/g, (all, x: string) => (/[^\0-\x7f]/.test(x) ? `<FEFF${[...x.replace(/\\([\\()])/g, '$1')].flatMap(c => c.split('')).map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')}>` : all)) : new TextDecoder('latin1').decode(bytes);
  const start = s.indexOf('%FDF');
  if (start < 0 || s.slice(0, start).replace(/^ï»¿/, '').trim()) throw new Error('not an FDF file');
  let i = 0, depth = 0;
  const ws = () => { while (i < s.length) { if (/\s/.test(s[i])) i++; else if (s[i] === '%') { while (i < s.length && s[i] !== '\n' && s[i] !== '\r') i++; } else break; } };
  const cut = () => new Error('the file is cut off or damaged');
  const str = (): string => {
    let out = '', d = 0; i++;
    for (; ; i++) {
      if (i >= s.length) throw cut();
      const c = s[i];
      if (c === '\\') { const n = s[++i]; const map: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }; if (map[n]) out += map[n]; else if (/[0-7]/.test(n)) { let o = n; while (o.length < 3 && /[0-7]/.test(s[i + 1])) o += s[++i]; out += String.fromCharCode(parseInt(o, 8) & 255); } else if (n === '\r' || n === '\n') { if (n === '\r' && s[i + 1] === '\n') i++; } else out += n ?? ''; continue; }
      if (c === '(') d++;
      if (c === ')') { if (!d) { i++; break; } d--; }
      out += c;
    }
    return decodeBytes(out);
  };
  const hex = (): string => { const e = s.indexOf('>', i); if (e < 0) throw cut(); const h = s.slice(i + 1, e).replace(/\s/g, ''); i = e + 1; let raw = ''; for (let k = 0; k < h.length; k += 2) raw += String.fromCharCode(parseInt((h.slice(k, k + 2) + '0').slice(0, 2), 16) || 0); return decodeBytes(raw); };
  const value = (): V => {
    ws();
    if (i >= s.length) throw cut();
    if (++depth > 200) throw cut();
    try {
      const c = s[i];
      if (c === '(') return str();
      if (c === '<' && s[i + 1] === '<') { i += 2; const d: Record<string, V> = {}; for (ws(); !(s[i] === '>' && s[i + 1] === '>'); ws()) { if (i >= s.length) throw cut(); const k = value(); const v = value(); if (k && typeof k === 'object' && 'name' in k && typeof k.name === 'string') d[k.name] = v; } i += 2; return d; }
      if (c === '<') return hex();
      if (c === '[') { i++; const a: V[] = []; for (ws(); s[i] !== ']'; ws()) { if (i >= s.length) throw cut(); a.push(value()); } i++; return a; }
      if (c === '/') { let j = i + 1; while (j < s.length && !/[\s/[\]()<>{}%]/.test(s[j])) j++; const raw = s.slice(i + 1, j).replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))); i = j; return { name: utf8(raw) }; }
      /* a number, or a reference "n g R" */
      const m = /^(\d+)\s+(\d+)\s+R(?![^\s/[\]()<>{}%])/.exec(s.slice(i, i + 40));
      if (m) { i += m[0].length; return { ref: +m[1] }; }
      let j = i; while (j < s.length && !/[\s/[\]()<>{}%]/.test(s[j])) j++;
      const tok = s.slice(i, j); i = Math.max(j, i + 1);
      return tok;
    } finally { depth--; }
  };
  /* objects of their own, by number */
  const objs = new Map<number, number>();
  for (const m of s.matchAll(/(?:^|\s)(\d+)\s+\d+\s+obj\b/g)) objs.set(+m[1], m.index! + m[0].length);
  const seen = new Set<number>();
  const deref = (v: V | undefined): V | undefined => {
    let k = 0;
    while (v && typeof v === 'object' && !Array.isArray(v) && 'ref' in v && typeof v.ref === 'number' && k++ < 32) {
      const at = objs.get(v.ref); if (at === undefined || seen.has(v.ref)) return undefined;
      i = at; v = value();
    }
    return v;
  };
  /* the form data: the catalog's /FDF (the trailer's /Root), else the first object that has one */
  let fdf: V | undefined;
  /* (the word on a line of its own: an answer may hold it too) */
  const tr = [...s.matchAll(/(?<=^|[\r\n])[ \t]*trailer(?=[\s<])/g)].pop()?.index ?? -1;
  if (tr >= 0) { i = s.indexOf('trailer', tr) + 7; const t = value(); if (isDict(t)) { const root = deref((t as Record<string, V>).Root); if (isDict(root)) fdf = deref((root as Record<string, V>).FDF); } }
  let broke: unknown = null;
  if (!isDict(fdf)) for (const at of objs.values()) { i = at; let o: V; try { o = value(); } catch (e) { broke ??= e; continue; } if (isDict(o) && (o as Record<string, V>).FDF) { fdf = deref((o as Record<string, V>).FDF); break; } }
  if (!isDict(fdf)) { if (broke) throw broke; return {}; }
  const out: Answers = {};
  const text = (v: V | undefined): string | undefined => { v = deref(v); return typeof v === 'string' ? v : Array.isArray(v) ? v.map(text).filter((x): x is string => x !== undefined).join('\n') : v && typeof v === 'object' && 'name' in v && typeof v.name === 'string' ? v.name : undefined; };
  const walk = (list: V | undefined, prefix: string, level = 0) => {
    list = deref(list);
    if (!Array.isArray(list) || level > 50) return;
    for (const item of list) {
      const f = deref(item);
      if (!isDict(f)) continue;
      const d = f as Record<string, V>, tt = deref(d.T), t = typeof tt === 'string' ? tt : '', name = prefix && t ? `${prefix}.${t}` : t || prefix;
      const v = text(d.V);
      if (v !== undefined && name) out[name] = v.replace(/\r\n?/g, '\n');
      if (d.Kids) walk(d.Kids, name, level + 1);
    }
  };
  walk((fdf as Record<string, V>).Fields, '');
  return out;
}

/* PDFDocEncoding's letters where it differs from Latin-1 (0x18–0x1F, 0x80–0xA0) */
const DOC: Record<number, string> = { 0x18: '˘', 0x19: 'ˇ', 0x1A: 'ˆ', 0x1B: '˙', 0x1C: '˝', 0x1D: '˛', 0x1E: '˚', 0x1F: '˜', 0x80: '•', 0x81: '†', 0x82: '‡', 0x83: '…', 0x84: '—', 0x85: '–', 0x86: 'ƒ', 0x87: '⁄', 0x88: '‹', 0x89: '›', 0x8A: '−', 0x8B: '‰', 0x8C: '„', 0x8D: '“', 0x8E: '”', 0x8F: '‘', 0x90: '’', 0x91: '‚', 0x92: '™', 0x93: 'ﬁ', 0x94: 'ﬂ', 0x95: 'Ł', 0x96: 'Œ', 0x97: 'Š', 0x98: 'Ÿ', 0x99: 'Ž', 0x9A: 'ı', 0x9B: 'ł', 0x9C: 'œ', 0x9D: 'š', 0x9E: 'ž', 0xA0: '€' };

/* PDF text bytes as a string: UTF-16 with its byte-order mark, UTF-8 with its mark, else PDFDocEncoding */
function decodeBytes(raw: string): string {
  const b = Uint8Array.from(raw, c => c.charCodeAt(0) & 255);
  if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b.subarray(2));
  if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return new TextDecoder().decode(b.subarray(3));
  return [...b].map(c => DOC[c] ?? String.fromCharCode(c)).join('');
}
/* a name's bytes as UTF-8 where they are, else as they are */
function utf8(raw: string): string {
  if (!/[\x80-\xff]/.test(raw)) return raw;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(raw, c => c.charCodeAt(0) & 255)); } catch { return raw; }
}
