// Saving a Word or Excel file back without losing what PDFBrick does not edit. An Office file is a zip of parts; the
// writers (docx-io.ts, sheet-io.ts) make a whole new file from what PDFBrick understood. Here that new file is laid
// into the original package instead: only the parts PDFBrick edits are replaced, and every other part (comments,
// headers and footers, footnotes, charts, tables, macros, custom XML…) goes back byte for byte, with the
// relationships and content types kept consistent. In Excel, a cell that was not changed keeps its exact original
// XML, so its borders, number formats and rich text stay as Excel wrote them.
import { setSmartWords } from './smartart';
import { addInto, afterBreak, around, atBreaks, bookmarksBack, fontsOf, styleFonts, breaksBack, marksIn, marksNow, ownMarks, bodyBlocks, blocksOf, childrenOf, floatBack, headingWords, numbersBack, numbersOf, joinParas, endsInWords, listBack, mendBookmarks, parasIn, plainText, sectionEnds, tocBack } from './docx-keep';
import { inlineBack } from './docx-inline';
import { storeAnswers } from './docx-forms';
import { docxToHtml, htmlToDocx } from './docx-io';
import { showIn } from './pptx-timing';
import { bytesKey, keepOwnShapes, ownLooks, OWN_REL, relKeyed } from './pptx-keep';
import { readSources } from './sources';
import { strFromU8, strToU8 } from 'fflate';
import { safeUnzip } from '../formats/zip';
import { zip } from '../rebuild/ooxml';
import { samePicture, shownAs } from './shown-pictures';
import { metafileSvg } from './metafile';
import { readXlsx, key, shiftFormula, shiftRefs, typedLook, datedIn, lineMoves, type CutMove, type LineMove, type Move, type Sheet } from './sheet-io';
import { moveRules, type CfRule } from './sheet-cf';
import { replaceSparks, sparksExt } from './sheet-spark';
import { Err, mapRefs, renameRefs, parseRef, inexactFormula } from './formula';
import { bookCalc } from './book-calc';

type Parts = Record<string, Uint8Array>;
const txt = (p: Parts, n: string) => (p[n] ? strFromU8(p[n]) : '');
const set = (p: Parts, n: string, s: string) => { p[n] = strToU8(s); };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A character by its number; a number no character has stays written as it was. */
/* (only characters XML 1.0 allows: no NUL or other control character, no half of a surrogate pair) */
export const cp = (n: number, as: string) => (Number.isInteger(n) && (n === 9 || n === 10 || n === 13 || n >= 0x20) && n <= 0x10ffff && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : as);
const unesc = (s: string) => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (_m, e: string) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' } as Record<string, string>)[e.toLowerCase()] ?? (e[1] === 'x' || e[1] === 'X' ? cp(parseInt(e.slice(2), 16), _m) : cp(Number(e.slice(1)), _m)));
/** An attribute's value from a tag, in either kind of quotes, with its character references read. */
const attr = (tag: string, name: string) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag); return m ? unesc(m[1] ?? m[2]) : undefined; };

/** The relationships of a part, in order. */
type Rel = { id: string; type: string; target: string; mode?: string; xml: string };
function rels(xml: string): Rel[] {
  /* written either way: <Relationship …/> or <Relationship …></Relationship> */
  return [...xml.matchAll(/<Relationship\b[^>]*?(?:\/>|>[\s\S]*?<\/Relationship>)/g)].map(m => ({ id: attr(m[0], 'Id') ?? '', type: attr(m[0], 'Type') ?? '', target: attr(m[0], 'Target') ?? '', mode: attr(m[0], 'TargetMode'), xml: m[0] }));
}
const relsXml = (list: Rel[]) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(r => r.xml).join('')}</Relationships>`;
const relXml = (id: string, type: string, target: string, mode?: string) => `<Relationship Id="${esc(id)}" Type="${esc(type)}" Target="${esc(target)}"${mode ? ` TargetMode="${esc(mode)}"` : ''}/>`;
const ofType = (r: Rel, end: string) => r.type.endsWith(`/${end}`);
/* a link a part already has (same kind, same address) is that one again: saving again and again never adds a copy */
const sameLink = (list: Rel[], x: Rel) => (x.mode === 'External' ? list.find(o => o.mode === 'External' && o.type === x.type && o.target === x.target) : undefined);
/* a part's relationships without the links nothing in it points at any more */
const usedLinks = (list: Rel[], xml: string) => { const u = new Set([...xml.matchAll(/\b(?:r:[\w]+|o:relid)="([^"]+)"/g)].map(m => m[1])); return list.filter(r => !(r.mode === 'External' && ofType(r, 'hyperlink') && !u.has(r.id))); };
/** A part's name from a relationship target, relative to the folder of the part that holds the relationship. */
function resolve(from: string, target: string) {
  if (target.startsWith('/')) return target.slice(1);
  const out = from.split('/').slice(0, -1);
  for (const s of target.split('/')) { if (s === '..') out.pop(); else if (s !== '.') out.push(s); }
  return out.join('/');
}
/** A relationship target from the part `from` to the part `to` (both full names in the package). */
function relative(from: string, to: string) {
  const a = from.split('/').slice(0, -1), b = to.split('/');
  let i = 0; while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/');
}
const relsOf = (part: string) => { const i = part.lastIndexOf('/'); return `${part.slice(0, i + 1)}_rels/${part.slice(i + 1)}.rels`; };

/** Content types: an Override for each listed part, a Default for each listed extension. */
function addTypes(ct: string, overrides: [string, string][], defaults: [string, string][]) {
  for (const [ext, type] of defaults) if (!new RegExp(`<Default\\b[^>]*Extension="${ext.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`, 'i').test(ct)) ct = ct.replace(/<Types\b[^>]*>/, m => `${m}<Default Extension="${ext}" ContentType="${type}"/>`);
  for (const [part, type] of overrides) if (!ct.includes(`PartName="/${part}"`)) ct = ct.replace('</Types>', () => `<Override PartName="/${part}" ContentType="${type}"/></Types>`);
  return ct;
}
const dropType = (ct: string, part: string) => ct.replace(new RegExp(`<Override\\b[^>]*PartName="/${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*/>`), '');
const IMAGE_TYPES: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp' };

/** Every part of a package as it is stored, so nothing is decompressed and changed by accident. */
function pack(parts: Parts): Uint8Array {
  const order = ['[Content_Types].xml', ...Object.keys(parts).filter(n => n !== '[Content_Types].xml')];
  return zip(Object.fromEntries(order.filter(n => parts[n]).map(n => [n, parts[n]])));
}

// ================================================================ Word
const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS_ATTR = /\sxmlns(?::[\w.-]+)?\s*=\s*(?:"[^"]*"|'[^']*')/g;
/** The original's root element, with any namespace the new body uses that it does not declare added. */
function rootWith(orig: string, fresh: string) {
  const have = new Set([...orig.matchAll(NS_ATTR)].map(m => m[0].trim().split('=')[0].trim()));
  const add = [...fresh.matchAll(NS_ATTR)].map(m => m[0]).filter(d => !have.has(d.trim().split('=')[0].trim()));
  return add.length ? orig.replace(/\s*(\/?)>$/, `${add.join('')}$1>`) : orig;
}
/** The body's own last section (the one after the last paragraph), never an earlier section inside a paragraph, and
 *  whole even when it holds a tracked change of the page setup (a sectPr inside sectPrChange): its start and end. */
function lastSect(xml: string): { at: number; end: number; text: string } | null {
  const close = xml.lastIndexOf('</w:body>'); if (close < 0) return null;
  const before = xml.slice(0, close), end = before.trimEnd().length;
  if (before.slice(0, end).endsWith('/>')) { const at = before.lastIndexOf('<w:sectPr', end); return at >= 0 && !before.slice(at, end).includes('>' + '<') && /^<w:sectPr\b[^>]*\/>$/.test(before.slice(at, end)) ? { at, end, text: before.slice(at, end) } : null; }
  if (!before.slice(0, end).endsWith('</w:sectPr>')) return null;
  // walk back over the nested sections to the opening tag that matches this end
  let depth = 0;
  const tags = [...before.slice(0, end).matchAll(/<w:sectPr\b[^>]*?(\/?)>|<\/w:sectPr>/g)];
  for (let i = tags.length - 1; i >= 0; i--) {
    const tg = tags[i];
    if (tg[0].startsWith('</')) depth++;
    else if (!tg[1]) { depth--; if (depth === 0) return { at: tg.index!, end, text: before.slice(tg.index!, end) }; }
  }
  return null;
}
const tag = (xml: string, name: string) => new RegExp(`<w:${name}\\b(?:[^>]*\\/>|[^>]*>[\\s\\S]*?<\\/w:${name}>)`).exec(xml)?.[0];
/** The two papers PDFBrick lays out on: a page that reads as the same paper and way up was not changed here. */
const paperOf = (w: number, h: number) => `${Math.abs(Math.min(w, h) - 12240) < 120 ? 'letter' : 'a4'}${w > h ? '-land' : ''}`;

/** The body's sections as Word wrote them, in order (a tracked change's earlier settings are part of their section). */
function sectionsOf(xml: string): string[] {
  const out: string[] = []; let depth = 0, at = 0;
  for (const m of xml.matchAll(/<w:sectPr\b[^>]*?(\/?)>|<\/w:sectPr>/g)) {
    if (m[0].startsWith('</')) { if (depth && !--depth) out.push(xml.slice(at, m.index! + m[0].length)); }
    else if (m[1]) { if (!depth) out.push(m[0]); }
    else if (!depth++) at = m.index!;
  }
  return out;
}
/** A section's page numbers as the reader takes them: the first number, and a format Write has. */
const numOf = (sect: string) => { const g = tag(sect, 'pgNumType'), st = g ? attr(g, 'w:start') : undefined, f = g ? attr(g, 'w:fmt') : undefined; return { start: st && /^\d{1,4}$/.test(st) ? String(Number(st)) : '', fmt: f && /^(lowerRoman|upperRoman|lowerLetter|upperLetter)$/.test(f) ? f : '' }; };

/** A section as saved: the original's (columns, borders, footnote settings… stay), with the page size, margins and page
 *  numbers changed here, and the headers, footers and first-page setting PDFBrick wrote. `read`: the original section
 *  those were read from, when it is not the one written to (a last section that runs on from the one before it). */
function sectionInto(orig: string | undefined, fresh: string, read = orig): string {
  if (!orig || /^<w:sectPr\b[^>]*\/>$/.test(orig)) return fresh;
  // a tracked change of the page setup (the earlier settings, a sectPr of their own) is kept as it is, at the end
  const now = (x: string) => x.replace(/<w:sectPrChange\b[\s\S]*<\/w:sectPrChange>/, '');
  const change = /<w:sectPrChange\b[\s\S]*<\/w:sectPrChange>/.exec(orig)?.[0] ?? '';
  orig = now(orig);
  const was = now(read && !/^<w:sectPr\b[^>]*\/>$/.test(read) ? read : orig);
  const refs = [...fresh.matchAll(/<w:(?:header|footer)Reference\b[^>]*\/>/g)].map(m => m[0]).join('');
  let inner = orig.replace(/^<w:sectPr\b[^>]*>|<\/w:sectPr>$/g, '').replace(/<w:(?:header|footer)Reference\b[^>]*\/>/g, '').replace(/<w:titlePg\b[^>]*\/>/g, '');
  const before = (names: string, x: string) => { const at = inner.search(new RegExp(`<w:(?:${names})\\b`)); inner = at < 0 ? `${inner}${x}` : `${inner.slice(0, at)}${x}${inner.slice(at)}`; };
  const oSz = tag(orig, 'pgSz'), wSz = tag(was, 'pgSz'), fSz = tag(fresh, 'pgSz'), oMar = tag(orig, 'pgMar'), wMar = tag(was, 'pgMar'), fMar = tag(fresh, 'pgMar');
  const n = (t: string | undefined, a: string) => Number(t ? attr(t, `w:${a}`) : NaN);
  // the page: kept as it was unless its paper, way up or margin was changed here
  if (fSz && (!wSz || paperOf(n(wSz, 'w'), n(wSz, 'h')) !== paperOf(n(fSz, 'w'), n(fSz, 'h')))) { if (oSz) inner = inner.replace(oSz, () => fSz); else before('pgMar|paperSrc|pgBorders|lnNumType|pgNumType|cols|formProt|vAlign|noEndnote|textDirection|bidi|rtlGutter|docGrid|printerSettings', fSz); }
  /* (each side on its own, against what the reader made of it: the first section's are kept within bounds) */
  const most = wSz ? Math.min(n(wSz, 'w'), n(wSz, 'h')) / 60 : 144;
  const sameSide = (a: string) => { const o = Math.round(Math.abs(n(wMar, a)) / 20), f = n(fMar, a) / 20; return Number.isFinite(o) && [Math.max(18, Math.min(most, o)), Math.min(300, o)].some(v => Math.abs(v - f) < 0.6); };
  const moved = fMar ? ['top', 'right', 'bottom', 'left'].filter(a => !wMar || !sameSide(a)) : [];
  if (fMar && moved.length) {
    if (oMar) inner = inner.replace(oMar, () => moved.reduce((t, a) => t.replace(new RegExp(`\\sw:${a}="[^"]*"`), () => ` w:${a}="${attr(fMar, `w:${a}`)}"`), oMar));
    else before('paperSrc|pgBorders|lnNumType|pgNumType|cols|formProt|vAlign|noEndnote|textDirection|bidi|rtlGutter|docGrid|printerSettings', fMar);
  }
  // header and footer distances: the original's (PDFBrick does not change them), PDFBrick's when it had none
  if (fMar && /<w:pgMar\b/.test(inner)) for (const a of ['header', 'footer']) { const v = attr(fMar, `w:${a}`); if (v) inner = inner.replace(/<w:pgMar\b[^>]*\/>/, m => (new RegExp(`\\sw:${a}=`).test(m) ? m : m.replace(/\/>$/, () => ` w:${a}="${v}"/>`))); }
  // page numbers: where they start and how they look, when changed here (chapter numbering stays)
  const wNum = numOf(was), fNum = numOf(fresh);
  if (wNum.start !== fNum.start || wNum.fmt !== fNum.fmt) {
    const oNum = tag(inner, 'pgNumType') ?? '', rest = [...oNum.matchAll(/\sw:(\w+)="[^"]*"/g)].filter(m => m[1] !== 'start' && m[1] !== 'fmt').map(m => m[0]).join('');
    if (oNum) inner = inner.replace(oNum, '');
    if (fNum.fmt || fNum.start || rest) before('cols|formProt|vAlign|noEndnote|textDirection|bidi|rtlGutter|docGrid|printerSettings', `<w:pgNumType${fNum.fmt ? ` w:fmt="${fNum.fmt}"` : ''}${fNum.start ? ` w:start="${fNum.start}"` : ''}${rest}/>`);
  }
  // the first page's own header: in the schema's place, before what comes after it
  if (/<w:titlePg\b/.test(fresh)) before('textDirection|bidi|rtlGutter|docGrid|printerSettings', '<w:titlePg/>');
  return `${/^<w:sectPr\b[^>]*>/.exec(orig)![0]}${refs}${inner}${change}</w:sectPr>`;
}

/** The works cited, written into the original's own part: a source not changed here stays whole (its kind, journal,
 *  pages, web address…); one changed here has only its author, title, year and publisher written new. */
function sourcesInto(orig: string, fresh: string): string {
  const ns = /<(?:([\w.-]+):)?Sources\b[^>]*>/.exec(orig); if (!ns || !/\sxmlns:b=/.test(ns[0]) || ns[1] !== 'b') return fresh;
  const list = (x: string) => new Map([...x.matchAll(/<b:Source>[\s\S]*?<\/b:Source>/g)].map(m => [/<b:Tag>([\s\S]*?)<\/b:Tag>/.exec(m[0])?.[1].trim() ?? '', m[0]]));
  const read = (x: string) => new Map(readSources({ 'customXml/item1.xml': strToU8(x) }, strFromU8).map(s => [s.tag, s]));
  const oXml = list(orig), fXml = list(fresh), was = read(orig), now = read(fresh);
  const top = (x: string, name: string) => (childrenOf(x.replace(/^<b:Source>|<\/b:Source>$/g, '')).find(k => k.startsWith(`<b:${name}>`)) ?? '');
  const items = [...fXml].map(([k, f]) => {
    const o = oXml.get(k), a = was.get(k), b = now.get(k); if (!o || !a || !b) return f;
    let out = o;
    for (const [field, name] of [['author', 'Author'], ['title', 'Title'], ['year', 'Year'], ['publisher', 'Publisher']] as const) {
      if ((a[field] ?? '') === (b[field] ?? '')) continue;
      const had = top(out, name), next = top(f, name);
      out = had ? out.replace(had, () => next) : out.replace('</b:Source>', () => `${next}</b:Source>`);
    }
    return out;
  });
  const end = orig.lastIndexOf('</b:Sources>'), at = ns.index + ns[0].length;
  return end < at ? fresh : `${orig.slice(0, at)}${items.join('')}${orig.slice(end)}`;
}

const BETWEEN = /^<w:(?:altChunk|bookmarkStart|bookmarkEnd)\b/;
/** The new Word file (from htmlToDocx) laid into the original one: its body, list numbering, new styles, pictures,
 *  headers and footers go in; footnotes, comments, settings, the theme and every other part stay. `keep`: headers and
 *  footers not changed here (the new file's part name → the original's), which stay exactly as they were. */
export function mergeDocx(original: Uint8Array, fresh: Uint8Array, keep: Record<string, string> = {}, keepNotes?: { footnote: Map<string, string>; endnote: Map<string, string> }, more: { /** headers and footers changed here: the new file's part name → the original's it was changed from */ from?: Record<string, string>; /** the spelling language set here */ lang?: string } = {}): Uint8Array {
  const O = safeUnzip(original), F = safeUnzip(fresh);
  const mainRel = rels(txt(O, '_rels/.rels')).find(r => ofType(r, 'officeDocument'));
  const main = mainRel ? resolve('', mainRel.target) : 'word/document.xml';
  if (!O[main] || !F['word/document.xml']) return fresh;
  const out: Parts = { ...O };
  const lower = new Set(Object.keys(out).map(n => n.toLowerCase()));
  const relPart = relsOf(main), oRels = rels(txt(O, relPart)), fRels = rels(txt(F, 'word/_rels/document.xml.rels'));
  let body = txt(F, 'word/document.xml'), ct = txt(O, '[Content_Types].xml');
  /* the original body's blocks, for those the new body marks as not changed */
  /* (a section's end in a paragraph says which section it is) */
  let sectAt = 0;
  const oBlocks = bodyBlocks(txt(O, main)).map(b => (/^<w:p\b/.test(b) && /<w:sectPr\b/.test(b) ? b.replace(/<w:sectPr\b/, () => `<w:sectPr w:pbs="${sectAt++}"`) : b)), keptBlocks = [...body.matchAll(/<!--PB[KXA]:([\d-]+)(?::\w+)?-->/g)].map(m => blocksOf(oBlocks, m[1]) ?? '').join('');
  const fCt = txt(F, '[Content_Types].xml');
  /* the file read and written with nothing changed: what a changed paragraph and the comments are compared with */
  let untouched: Parts | null = null;
  const asRead = (): Parts => {
    if (untouched) return untouched;
    const d = docxToHtml(original), p = d.page;
    return untouched = safeUnzip(htmlToDocx(d.html, { w: p.w, h: p.h, margin: p.margin, sides: p.sides, numbers: p.numbers, notes: p.notes, track: p.track, comments: p.comments, sects: p.sects, styles: p.styles, sources: p.sources, lang: p.lang }, '', { keep: true, rewrite: true, ...(d.bases ? { bases: d.bases } : {}) }));
  };
  /* comments none of which was added, changed or taken out: their parts stay as the file has them, and the text points at
     them by the numbers they have there */
  const oldComments = ((): Map<string, string> | null => {
    const part = oRels.find(r => ofType(r, 'comments')), had = part ? txt(O, resolve(main, part.target)) : ''; if (!had || !F['word/comments.xml']) return null;
    const list = (z: Parts) => {
      const was = new Map([...(/<!--PBI:([\s\S]*?)-->/.exec(txt(z, 'word/document.xml'))?.[1] ?? '').matchAll(/<w:commentReference w:was="([^"]*)" w:id="([^"]*)"\/>/g)].map(m => [m[2], m[1]])), para = new Map<string, string>();
      const said = [...txt(z, 'word/comments.xml').matchAll(/<w:comment\b[^>]*?\bw:id="([^"]*)"[\s\S]*?<\/w:comment>/g)].map(m => { const id = was.get(m[1]) ?? `new ${m[1]}`; for (const q of m[0].matchAll(/\bw14:paraId="([^"]*)"/g)) para.set(q[1], id); return `${id}|${m[0].replace(/^(<w:comment\b[^>]*?)\sw:id="[^"]*"/, '$1').replace(/\sw14:paraId="[^"]*"/g, '')}`; });
      const more = [...txt(z, 'word/commentsExtended.xml').matchAll(/<w15:commentEx\b[^>]*>/g)].map(m => m[0].replace(/(w15:paraId(?:Parent)?=")([^"]*)"/g, (_w, a: string, id: string) => `${a}${para.get(id) ?? ''}"`));
      return { was, n: said.length, all: [...said.sort(), ...more.sort()].join('\n') };
    };
    try { const now = list(F); if (now.n !== (had.match(/<w:comment\s/g) ?? []).length) return null; return list(asRead()).all === now.all ? now.was : null; } catch { return null; }
  })();
  if (oldComments) body = body.replace(/(<w:comment(?:Reference|RangeStart|RangeEnd)\b[^>]*?\sw:id=")([^"]*)"/g, (m, a: string, id: string) => (oldComments.has(id) ? `${a}${oldComments.get(id)}"` : m));
  const keepRels = [...oRels], newTypes: [string, string][] = [], newDefaults: [string, string][] = [];
  let n = 0;
  const ids = new Set(oRels.map(r => r.id));
  const nextId = () => { let id: string; do id = `rIdPB${++n}`; while (ids.has(id)); ids.add(id); return id; };
  /* a part of the new file put into the package under a name not taken (whatever its letter case), with the parts it
     points at (a header's pictures) copied the same way; returns its name */
  const copied = new Map<string, string>();
  const same = (a: Uint8Array, b: Uint8Array) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
  const copy = (src: string, wanted: string): string => {
    if (copied.has(src)) return copied.get(src)!;
    /* a picture the file already has, byte for byte, is that part again: saving twice never adds a copy */
    if (IMAGE_TYPES[src.split('.').pop()!.toLowerCase()] && F[src]) {
      const had = Object.keys(O).find(k => /^word\/media\//i.test(k) && same(O[k], F[src]));
      if (had) { copied.set(src, had); return had; }
    }
    let name = wanted;
    for (let k = 1; lower.has(name.toLowerCase()); k++) { const dot = wanted.lastIndexOf('.'); name = `${wanted.slice(0, dot)}-pb${k}${wanted.slice(dot)}`; }
    lower.add(name.toLowerCase()); copied.set(src, name);
    out[name] = F[src];
    /* its content type as the new file states it (comments, their replies' links, a header…) */
    const type = new RegExp(`<Override\\b[^>]*PartName="/${src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`).exec(fCt)?.[0];
    if (type && attr(type, 'ContentType')) newTypes.push([name, attr(type, 'ContentType')!]);
    const ext = name.split('.').pop()!.toLowerCase();
    if (IMAGE_TYPES[ext]) newDefaults.push([ext, IMAGE_TYPES[ext]]);
    const own = rels(txt(F, relsOf(src)));
    if (own.length) set(out, relsOf(name), relsXml(own.map(r => {
      if (r.mode === 'External') return { ...r, xml: relXml(r.id, r.type, r.target, r.mode) };
      const to = copy(resolve(src, r.target), resolve(name, r.target));
      return { ...r, xml: relXml(r.id, r.type, relative(name, to)) };
    })));
    return name;
  };
  /* the new notes laid into the original notes part: its separator notes stay, its other notes are replaced by the
     text's notes as they are now (renumbered after the separators' ids), their pictures and links added to its
     relationships; `noteIds` maps the new file's ids to the ones used, for the marks in the body */
  /* (the body's kept blocks count too: the new drawings are numbered above every one of the original's) */
  const maxDoc = Math.max(0, ...Object.entries(O).filter(([k]) => /^word\/.*\.xml$/.test(k) && (k !== main || keptBlocks)).flatMap(([, v]) => [...strFromU8(v).matchAll(/<wp:docPr\b[^>]*\bid="(\d+)"/g)].map(m => Number(m[1]))));
  const shiftIds = (x: string) => (maxDoc ? x.replace(/(<(?:wp:docPr|pic:cNvPr)\b[^>]*\bid=")(\d+)"/g, (_, a, i) => `${a}${Number(i) + maxDoc}"`) : x);
  const noteIds = { footnote: new Map<string, string>(), endnote: new Map<string, string>() }, notesParts: string[] = [];
  /* the notes written new (not kept from the original), whose list numbers move with the new file's */
  const freshNoteXml = new Set<string>(), wholeNew = new Set<string>(), mark = (x: string) => { const y = shiftIds(x); freshNoteXml.add(y); return y; };
  const notesInto = (kind: 'footnote' | 'endnote', oPart: string, fPart: string) => {
    const have = txt(O, oPart), fresh = txt(F, fPart);
    const seps = [...have.matchAll(new RegExp(`<w:${kind}\\b[^>]*\\bw:type="(?:separator|continuationSeparator|continuationNotice)"[^>]*>[\\s\\S]*?</w:${kind}>`, 'g'))].map(m => m[0]);
    /* (a file whose notes have no line above them gets Word's usual one) */
    if (!seps.length) seps.push(...[...fresh.matchAll(new RegExp(`<w:${kind}\\b[^>]*\\bw:type="(?:separator|continuationSeparator)"[^>]*>[\\s\\S]*?</w:${kind}>`, 'g'))].map(m => m[0]));
    let next = Math.max(0, ...seps.map(x => Number(attr(x, 'w:id')) || 0)) + 1;
    const oR = rels(txt(O, relsOf(oPart))), fR = rels(txt(F, relsOf(fPart))), rn = new Map<string, string>(), add: Rel[] = [];
    const taken = new Set(oR.map(x => x.id));
    for (const x of fR) {
      const had = sameLink(oR, x); if (had) { rn.set(x.id, had.id); continue; }
      let id: string, k = 0; do id = `rIdPBn${++k}`; while (taken.has(id)); taken.add(id); rn.set(x.id, id);
      if (x.mode === 'External') add.push({ ...x, id, xml: relXml(id, x.type, x.target, x.mode) });
      else { const to = copy(resolve(fPart, x.target), resolve(oPart, x.target)); add.push({ ...x, id, xml: relXml(id, x.type, relative(oPart, to)) }); }
    }
    // the original's notes by their ids, for notes not changed here (kept as they were, formatting and all)
    const oNotes = new Map([...have.matchAll(new RegExp(`<w:${kind}\\b(?![^>]*\\bw:type=)[^>]*>[\\s\\S]*?</w:${kind}>`, 'g'))].map(m => [attr(m[0], 'w:id') ?? '', m[0]]));
    const items = [...fresh.matchAll(new RegExp(`<w:${kind}\\b(?![^>]*\\bw:type=)[^>]*>[\\s\\S]*?</w:${kind}>`, 'g'))].map(m => {
      const fid = attr(m[0], 'w:id') ?? '', id = String(next++); noteIds[kind].set(fid, id);
      const kept = keepNotes?.[kind].get(fid), was = kept !== undefined ? oNotes.get(kept) : undefined;
      if (was) return was.replace(/\bw:id="[^"]*"/, () => `w:id="${id}"`);
      return mark(m[0].replace(/\bw:id="[^"]*"/, () => `w:id="${id}"`).replace(/\b(r:(?:id|embed|link))="([^"]+)"/g, (w, a, x) => (rn.has(x) ? `${a}="${rn.get(x)}"` : w)));
    });
    const root = new RegExp(`<w:${kind}s\\b[^>]*>`).exec(have)?.[0] ?? `<w:${kind}s xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">`;
    notesParts.push(oPart);
    set(out, oPart, `${XML_DECL}${rootWith(root, new RegExp(`<w:${kind}s\\b[^>]*>`).exec(fresh)?.[0] ?? '')}${seps.join('')}${items.join('')}</w:${kind}s>`);
    { const all = usedLinks([...oR, ...add], txt(out, oPart)); if (all.length !== oR.length || add.length) set(out, relsOf(oPart), relsXml(all)); }
  };
  /* a part of the new file put in place of the original's part of the same kind (its root's namespaces kept and
     added to, its pictures and links added to the original part's relationships) */
  const replaceInto = (oPart: string, fPart: string) => {
    const have = txt(O, oPart), fresh = txt(F, fPart), root = /^(?:<\?xml[^>]*\?>\s*)?(<[\w:.-]+\b[^>]*>)/.exec(have)?.[1], froot = /^(?:<\?xml[^>]*\?>\s*)?(<([\w:.-]+)\b[^>]*>)/.exec(fresh);
    if (!root || !froot) { out[oPart] = F[fPart]; return; }
    const oR = rels(txt(O, relsOf(oPart))), fR = rels(txt(F, relsOf(fPart))), rn = new Map<string, string>(), taken = new Set(oR.map(x => x.id)), add: Rel[] = [];
    for (const x of fR) {
      const had = sameLink(oR, x); if (had) { rn.set(x.id, had.id); continue; }
      let id: string, k = 0; do id = `rIdPBc${++k}`; while (taken.has(id)); taken.add(id); rn.set(x.id, id);
      if (x.mode === 'External') add.push({ ...x, id, xml: relXml(id, x.type, x.target, x.mode) });
      else { const to = copy(resolve(fPart, x.target), resolve(oPart, x.target)); add.push({ ...x, id, xml: relXml(id, x.type, relative(oPart, to)) }); }
    }
    const inner = shiftIds(fresh.slice(fresh.indexOf(froot[1]) + froot[1].length).replace(new RegExp(`</${froot[2]}>\\s*$`), '')).replace(/\b(r:(?:id|embed|link))="([^"]+)"/g, (w, a, x) => (rn.has(x) ? `${a}="${rn.get(x)}"` : w));
    set(out, oPart, `${XML_DECL}${rootWith(root, froot[1])}${inner}</${/^<([\w:.-]+)/.exec(root)![1]}>`);
    notesParts.push(oPart); wholeNew.add(oPart);
    { const all = usedLinks([...oR, ...add], txt(out, oPart)); if (all.length !== oR.length || add.length) set(out, relsOf(oPart), relsXml(all)); }
  };
  const rename = new Map<string, string>();
  const oByPart = (part: string) => oRels.find(r => r.mode !== 'External' && resolve(main, r.target) === part);
  for (const r of fRels) {
    if (ofType(r, 'styles') || ofType(r, 'numbering') || ofType(r, 'settings')) continue;
    const src = r.mode === 'External' ? '' : resolve('word/document.xml', r.target);
    // a header or footer not changed here: the original's part, as it was
    const kept = src && keep[src] && O[keep[src]] ? oByPart(keep[src]) : undefined;
    if (kept) { rename.set(r.id, kept.id); continue; }
    // footnotes and endnotes: one part of each per document, so the notes go into the original's own
    const noteKind = ofType(r, 'footnotes') ? 'footnote' : ofType(r, 'endnotes') ? 'endnote' : '';
    const oNotes = noteKind ? oRels.find(x => ofType(x, `${noteKind}s`)) : undefined;
    if (noteKind && oNotes) { notesInto(noteKind, resolve(main, oNotes.target), src); continue; }
    // comments and their replies' links: one part each per document, so the new ones replace the original's
    const single = ofType(r, 'comments') ? 'comments' : ofType(r, 'commentsExtended') ? 'commentsExtended' : '';
    if (single && oldComments) continue;
    const oSingle = single ? oRels.find(x => ofType(x, single)) : undefined;
    if (single && oSingle) { replaceInto(resolve(main, oSingle.target), src); continue; }
    /* the works cited: an original that keeps its own sources part keeps it (Word's Source Manager is its home) */
    { const oSrc = r.type.endsWith('/customXml') ? Object.keys(O).find(k => /^customXml\/item(?!Props)[^/]*\.xml$/i.test(k) && strFromU8(O[k]).includes('officeDocument/2006/bibliography')) : undefined;
      /* (its sources, the original's and those added here, written into its own part) */
      if (oSrc) { if (src && F[src] && strFromU8(F[src]).includes('officeDocument/2006/bibliography')) set(out, oSrc, sourcesInto(strFromU8(O[oSrc]), strFromU8(F[src]))); continue; } }
    const had = sameLink(oRels, r); if (had) { rename.set(r.id, had.id); continue; }
    const id = nextId(); rename.set(r.id, id);
    if (r.mode === 'External') { keepRels.push({ ...r, id, xml: relXml(id, r.type, r.target, r.mode) }); continue; }
    const name = copy(src, resolve(main, r.target));
    if (ofType(r, 'header') || ofType(r, 'footer')) newTypes.push([name, `application/vnd.openxmlformats-officedocument.wordprocessingml.${ofType(r, 'header') ? 'header' : 'footer'}+xml`]);
    if (noteKind) newTypes.push([name, `application/vnd.openxmlformats-officedocument.wordprocessingml.${noteKind}s+xml`]);
    keepRels.push({ ...r, id, target: relative(main, name), xml: relXml(id, r.type, relative(main, name)) });
  }
  body = body.replace(/\b(r:(?:id|embed|link|pict))="([^"]+)"/g, (m, a, id) => (rename.has(id) ? `${a}="${rename.get(id)}"` : m));

  /* the original's comments are replaced by the text's as they are now: the parts that point at the old ones (ids for
     co-authoring, the people who wrote them) go, and when no comment is left every comment part goes, so a deleted
     comment's words are not left in the file; marks of old comments in kept notes and headers go too */
  const freshComments = fRels.some(r => ofType(r, 'comments'));
  const gone = oldComments ? /^$/ : freshComments ? /\/(commentsIds|commentsExtensible|people)$/ : /\/(comments|commentsExtended|commentsIds|commentsExtensible|people)$/;
  for (let i = keepRels.length - 1; i >= 0; i--) if (gone.test(keepRels[i].type) && !rename.has(keepRels[i].id) && oRels.includes(keepRels[i])) {
    const part = resolve(main, keepRels[i].target);
    delete out[part]; delete out[relsOf(part)]; ct = dropType(ct, part); keepRels.splice(i, 1);
  }
  /* pictures the text no longer shows: their relationships go, and their parts when nothing else points at them */
  {
    const used = new Set([...`${body}${keptBlocks}`.matchAll(/\b(?:r:(?:id|embed|link|pict)|o:relid)="([^"]+)"/g)].map(m => m[1]));
    for (let i = keepRels.length - 1; i >= 0; i--) {
      const r = keepRels[i]; if (!ofType(r, 'image') || r.mode === 'External' || used.has(r.id)) continue;
      keepRels.splice(i, 1);
      const part = resolve(main, r.target);
      const elsewhere = keepRels.some(k => k.mode !== 'External' && resolve(main, k.target) === part) || Object.keys(out).some(n => n.endsWith('.rels') && n !== relPart && rels(txt(out, n)).some(k => k.mode !== 'External' && resolve(n.replace(/_rels\/([^/]+)\.rels$/, '$1'), k.target) === part));
      if (!elsewhere) { delete out[part]; ct = dropType(ct, part); }
    }
  }
  const stripComments = (x: string) => x.replace(/<w:commentRange(?:Start|End)\b[^>]*\/>/g, '').replace(/<w:r\b(?:(?!<\/w:r>)[\s\S])*?<w:commentReference\b[^>]*\/>(?:(?!<\/w:r>)[\s\S])*?<\/w:r>/g, '').replace(/<w:commentReference\b[^>]*\/>/g, '');
  const cleanKept = () => {
    for (const n of notesParts) if (!wholeNew.has(n)) set(out, n, txt(out, n).replace(/<w:(footnote|endnote)\b(?![^>]*\bw:type=)[^>]*>[\s\S]*?<\/w:\1>/g, note => (freshNoteXml.has(note) ? note : stripComments(note))));
    for (const k of Object.values(keep)) if (out[k] && /<w:comment(?:Reference|RangeStart)\b/.test(txt(out, k))) set(out, k, stripComments(txt(out, k)));
  };
  body = body.replace(/(<w:(footnote|endnote)Reference\b[^>]*\bw:id=")([^"]*)(")/g, (w, a, k: 'footnote' | 'endnote', id, b) => (noteIds[k].has(id) ? `${a}${noteIds[k].get(id)}${b}` : w));
  /* blocks with note or comment marks or a page break (S, C): Word's own with the numbers those have now; kept while they
     have the same marks, else written new with Word's settings round them */
  const other = new Set<number>(), after = new Set<string>();
  { const map = /<!--PBI:([\s\S]*?)-->/.exec(body); if (map) { body = body.replace(map[0], ''); marksNow(oBlocks, map[1]); } }
  body = body.replace(/<!--PB([KX]):([\d-]+)-->(?:<!--PB([SC])-->)?([\s\S]*?)<!--\/PB\1-->/g, (_m, k: string, at: string, kind: string | undefined, made: string) => {
    if (kind === 'C') after.add(at); else other.add(Number(at.split('-')[0]));
    const orig = kind && k === 'K' ? blocksOf(oBlocks, at) : undefined, to = orig !== undefined && marksIn(orig) !== marksIn(made) ? 'X' : k;
    return `<!--PB${to}:${at}-->${made}<!--/PB${to}-->`;
  });
  // drawing ids are unique across the document's parts (Word repairs a file where two are the same)
  /* the parts the new file brought (headers, footers) and the notes laid into the original's notes part: their
     drawing ids and list numbers are moved the same way as the body's */
  const newParts = () => [...new Set([...copied.values(), ...notesParts])].filter(n => /\.xml$/.test(n) && !/\/_rels\//.test(n) && out[n] && !/(styles|numbering|settings)\.xml$/.test(n));
  if (maxDoc) { body = shiftIds(body); for (const n of newParts()) if (!notesParts.includes(n)) set(out, n, shiftIds(txt(out, n))); }

  // styles: the original's stay as they are; styles only the new body uses are added, based on the original's own
  // default paragraph style (Normal in English Word, Standard in German…)
  const oStylesRel = oRels.find(r => ofType(r, 'styles')), fStyles = txt(F, 'word/styles.xml');
  if (oStylesRel) {
    const part = resolve(main, oStylesRel.target), have = txt(O, part);
    const sids = new Set([...have.matchAll(/<w:style\b[^>]*\bw:styleId="([^"]+)"/g)].map(m => m[1]));
    const dflt = /<w:style\b(?=[^>]*\bw:type="paragraph")(?=[^>]*\bw:default="(?:1|true|on)")[^>]*\bw:styleId="([^"]+)"/.exec(have)?.[1] ?? 'Normal';
    const add = [...fStyles.matchAll(/<w:style\b[^>]*\bw:styleId="([^"]+)"[\s\S]*?<\/w:style>/g)]
      .filter(m => !sids.has(m[1]) && !/\bw:default="1"/.test(m[0].slice(0, m[0].indexOf('>'))))
      .map(m => m[0].replace(/(<w:(?:basedOn|next) w:val=")Normal(")/g, `$1${dflt}$2`)).join('');
    let styles = add ? have.replace('</w:styles>', () => `${add}</w:styles>`) : have;
    /* the language the document is checked in, when another was chosen here */
    const dflts = /<w:rPrDefault\b[^>]*>[\s\S]*?<\/w:rPrDefault>/.exec(styles)?.[0], lang = dflts ? tag(dflts, 'lang') : undefined, now = more.lang && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(more.lang) ? more.lang : '';
    if (dflts && lang && now && (attr(lang, 'w:val') ?? '').split('-')[0] !== now.split('-')[0]) styles = styles.replace(dflts, () => dflts.replace(lang, () => (/\sw:val="/.test(lang) ? lang.replace(/\sw:val="[^"]*"/, () => ` w:val="${now}"`) : lang.replace(/\/>$/, () => ` w:val="${now}"/>`))));
    if (styles !== have) set(out, part, styles);
    if (dflt !== 'Normal') body = body.replace(/(<w:pStyle w:val=")Normal(")/g, `$1${dflt}$2`);
  } else if (fStyles) {
    const name = copy('word/styles.xml', 'word/styles.xml'), id = nextId();
    keepRels.push({ id, type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles', target: relative(main, name), xml: relXml(id, 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles', relative(main, name)) });
    newTypes.push([name, 'application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml']);
  }

  // list numbering: the new body's lists are added after the original's, with numbers of their own
  const fNum = txt(F, 'word/numbering.xml'), oNumRel = oRels.find(r => ofType(r, 'numbering'));
  /* the numbered paragraphs written new go back into the file's own lists first (those that were in one) */
  if (oNumRel && /\sw:pbf="/.test(body)) {
    const st = oRels.find(r => ofType(r, 'styles')), N = numbersOf(txt(O, resolve(main, oNumRel.target)), st ? txt(O, resolve(main, st.target)) : ''), taken = new Set<number>();
    body = body.replace(/<!--PB([KX]):([\d-]+)-->([\s\S]*?)<!--\/PB\1-->/g, (m, k: string, at: string, made: string) => {
      const [a, b = a] = at.split('-').map(Number); for (let i = a; i <= b; i++) taken.add(i);
      return k === 'K' ? m : `<!--PBX:${at}-->${numbersBack(made, parasIn(oBlocks.slice(a, b + 1).join('')), N)}<!--/PBX-->`;
    });
    /* (those in a block that could not be marked, by their words) */
    const rest = oBlocks.flatMap((b, i) => (taken.has(i) ? [] : parasIn(b))), kept: string[] = [], open = body.replace(/<!--PB([KX]):[\d-]+-->[\s\S]*?<!--\/PB\1-->/g, m => `<!--PBH:${kept.push(m) - 1}-->`);
    body = numbersBack(open, rest, N, true).replace(/<!--PBH:(\d+)-->/g, (_m, i: string) => kept[Number(i)]);
  }
  if (fNum && (/<w:numId\b/.test(body) || newParts().some(n => /<w:numId\b/.test(txt(out, n))))) {
    if (oNumRel) {
      const part = resolve(main, oNumRel.target); let have = txt(O, part);
      const maxOf = (s: string, re: RegExp) => Math.max(0, ...[...s.matchAll(re)].map(m => Number(m[1])));
      const aOff = maxOf(have, /w:abstractNumId="(\d+)"/g) + 1, nOff = maxOf(have, /<w:num\b[^>]*w:numId="(\d+)"/g);
      /* only the lists the new text uses go in (not those of blocks put back as Word wrote them), so saving again and
         again does not add the same lists each time; a list just as one added by an earlier save, which nothing in
         the file uses any more, is that one again */
      const refs = (x: string) => [...x.matchAll(/<w:numId w:val="(\d+)"/g)].map(m => m[1]);
      const keptOut = (x: string) => x.replace(/<!--PBK:([\d-]+)-->[\s\S]*?<!--\/PBK-->/g, '');
      const usedF = new Set([...refs(keptOut(body)), ...newParts().filter(n => !notesParts.includes(n) || wholeNew.has(n)).flatMap(n => refs(txt(out, n))), ...[...freshNoteXml].flatMap(refs)]);
      const fNums = [...fNum.matchAll(/<w:num\b[\s\S]*?<\/w:num>/g)].map(m => m[0]).filter(x => usedF.has(/w:numId="(\d+)"/.exec(x)?.[1] ?? ''));
      const absOf = (x: string) => /<w:abstractNumId w:val="(\d+)"/.exec(x)?.[1] ?? '', usedA = new Set(fNums.map(absOf));
      const fAbs = new Map([...fNum.matchAll(/<w:abstractNum\b[\s\S]*?<\/w:abstractNum>/g)].map(m => [/w:abstractNumId="(\d+)"/.exec(m[0])?.[1] ?? '', m[0]] as const).filter(([i]) => usedA.has(i)));
      /* (the file's lists nothing uses now: not the body as it will be, a header, a footer, a note, a comment or a style) */
      const final = body.replace(/<!--PBK:([\d-]+)-->([\s\S]*?)<!--\/PBK-->/g, (_m, at: string, made: string) => blocksOf(oBlocks, at) ?? made);
      const inUse = new Set([...refs(final.replace(/<w:numId w:pbo=/g, '<w:numId w:val=')), ...Object.keys(out).filter(n => /^word\/[^/]+\.xml$/.test(n) && n !== part && n !== main).flatMap(n => refs(txt(out, n)))]);
      const hNums = [...have.matchAll(/<w:num\b[\s\S]*?<\/w:num>/g)].map(m => m[0]), hAbs = new Map([...have.matchAll(/<w:abstractNum\b[\s\S]*?<\/w:abstractNum>/g)].map(m => [/w:abstractNumId="(\d+)"/.exec(m[0])?.[1] ?? '', m[0]] as const));
      const bare = (x: string) => x.replace(/\sw:(?:abstractNumId|numId)="\d+"/, '').replace(/<w:abstractNumId w:val="\d+"\/>/, '');
      const reuse = new Map<string, string>(), taken = new Set<string>();
      for (const fn of fNums) {
        const fa = fAbs.get(absOf(fn)); if (!fa) continue;
        const hit = hNums.find(hn => {
          const id = /w:numId="(\d+)"/.exec(hn)?.[1] ?? '', a = absOf(hn), ha = hAbs.get(a);
          return !!ha && !inUse.has(id) && !taken.has(id) && hNums.filter(x => absOf(x) === a).length === 1 && bare(hn) === bare(fn) && bare(ha) === bare(fa);
        });
        if (hit) { const id = /w:numId="(\d+)"/.exec(hit)![1]; taken.add(id); reuse.set(/w:numId="(\d+)"/.exec(fn)![1], id); }
      }
      const addN = fNums.filter(x => !reuse.has(/w:numId="(\d+)"/.exec(x)![1])), addA = new Set(addN.map(absOf));
      const abs = [...fAbs].filter(([i]) => addA.has(i)).map(([, x]) => x.replace(/w:abstractNumId="(\d+)"/, (_, i) => `w:abstractNumId="${Number(i) + aOff}"`)).join('');
      const nums = addN.map(x => x.replace(/w:numId="(\d+)"/, (_, i) => `w:numId="${Number(i) + nOff}"`).replace(/<w:abstractNumId w:val="(\d+)"/, (_, i) => `<w:abstractNumId w:val="${Number(i) + aOff}"`)).join('');
      // the schema's order: every abstractNum, then every num, then numIdMacAtCleanup
      const firstNum = have.search(/<w:num\b/);
      if (firstNum >= 0) have = `${have.slice(0, firstNum)}${abs}${have.slice(firstNum)}`;
      else have = have.replace(/(<w:numIdMacAtCleanup\b|<\/w:numbering>)/, m => `${abs}${m}`);
      have = have.replace(/(<w:numIdMacAtCleanup\b|<\/w:numbering>)/, m => `${nums}${m}`);
      if (abs || nums) set(out, part, have);
      const renum = (x: string) => x.replace(/(<w:numId w:val=")(\d+)(")/g, (_, a, i, b) => `${a}${reuse.get(i) ?? Number(i) + nOff}${b}`);
      body = renum(body);
      // a kept note keeps the original's numbers: only the new parts and the new notes move
      for (const n of newParts()) if (!notesParts.includes(n)) set(out, n, renum(txt(out, n)));
      for (const n of notesParts) if (wholeNew.has(n)) set(out, n, renum(txt(out, n))); else set(out, n, txt(out, n).replace(/<w:(footnote|endnote)\b(?![^>]*\bw:type=)[^>]*>[\s\S]*?<\/w:\1>/g, note => (freshNoteXml.has(note) ? renum(note) : note)));
    } else {
      const name = copy('word/numbering.xml', 'word/numbering.xml'), id = nextId();
      keepRels.push({ id, type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering', target: relative(main, name), xml: relXml(id, 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering', relative(main, name)) });
      newTypes.push([name, 'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml']);
    }
  }

  // settings of the whole document the new file states: odd and even pages with headers of their own, and Track
  // Changes switched on. Each is put in the original's settings in the schema's place, or taken out
  const fSet = txt(F, 'word/settings.xml'), oSetRel = oRels.find(r => ofType(r, 'settings'));
  const FLAGS: [string, RegExp][] = [
    ['trackRevisions', /<w:(?:doNotTrackMoves|doNotTrackFormatting|documentProtection|autoFormatOverride|styleLockTheme|styleLockQFSet|defaultTabStop|autoHyphenation|consecutiveHyphenLimit|hyphenationZone|doNotHyphenateCaps|showEnvelope|summaryLength|clickAndTypeStyle|defaultTableStyle|evenAndOddHeaders|bookFold|drawingGrid|displayHorizontalDrawingGrid|displayVerticalDrawingGrid|doNotUseMarginsForDrawingGridOrigin|doNotShadeFormData|noPunctuationKerning|characterSpacingControl|printTwoOnOne|strictFirstAndLastChars|noLineBreaks|savePreviewPicture|doNotValidateAgainstSchema|saveInvalidXml|ignoreMixedContent|alwaysShowPlaceholderText|doNotDemarcateInvalidXml|saveXmlDataOnly|useXSLTWhenSaving|saveThroughXslt|showXMLTags|alwaysMergeEmptyNamespace|updateFields|hdrShapeDefaults|footnotePr|endnotePr|compat|docVars|rsids|mathPr|attachedSchema|themeFontLang|clrSchemeMapping|doNotIncludeSubdocsInStats|doNotAutoCompressPictures|forceUpgrade|captions|readModeInkLockDown|smartTagType|schemaLibrary|shapeDefaults|doNotEmbedSmartTags|decimalSymbol|listSeparator)\b/],
    ['evenAndOddHeaders', /<w:(?:bookFold|drawingGrid|displayHorizontalDrawingGrid|displayVerticalDrawingGrid|doNotUseMarginsForDrawingGridOrigin|doNotShadeFormData|noPunctuationKerning|characterSpacingControl|printTwoOnOne|strictFirstAndLastChars|noLineBreaks|savePreviewPicture|doNotValidateAgainstSchema|saveInvalidXml|ignoreMixedContent|alwaysShowPlaceholderText|doNotDemarcateInvalidXml|saveXmlDataOnly|useXSLTWhenSaving|saveThroughXslt|showXMLTags|alwaysMergeEmptyNamespace|updateFields|hdrShapeDefaults|footnotePr|endnotePr|compat|docVars|rsids|mathPr|attachedSchema|themeFontLang|clrSchemeMapping|doNotIncludeSubdocsInStats|doNotAutoCompressPictures|forceUpgrade|captions|readModeInkLockDown|smartTagType|schemaLibrary|shapeDefaults|doNotEmbedSmartTags|decimalSymbol|listSeparator)\b/],
  ];
  if (oSetRel) {
    const part = resolve(main, oSetRel.target); let st = txt(O, part); const was = st;
    for (const [name, after] of FLAGS) {
      const want = new RegExp(`<w:${name}\\b`).test(fSet), had = new RegExp(`<w:${name}\\b(?![^>]*w:val="(?:0|false|off)")`).test(st);
      if (had && !want) st = st.replace(new RegExp(`<w:${name}\\b[^>]*/>`, 'g'), '');
      if (!had && want) { st = st.replace(new RegExp(`<w:${name}\\b[^>]*/>`, 'g'), ''); const at = st.search(after); st = at < 0 ? st.replace('</w:settings>', () => `<w:${name}/></w:settings>`) : `${st.slice(0, at)}<w:${name}/>${st.slice(at)}`; }
    }
    if (st !== was) set(out, part, st);
  } else if (fSet) {
    const name = copy('word/settings.xml', 'word/settings.xml'), id = nextId();
    keepRels.push({ id, type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings', target: relative(main, name), xml: relXml(id, 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings', relative(main, name)) });
    newTypes.push([name, 'application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml']);
  }

  /* a contents goes back as Word wrote it while the headings it lists are the file's own; else it is a block changed here */
  const tocs = new Map<string, string>(); let heads: string[] | null = null;
  body = body.replace(/<!--PBK:([\d-]+)-->([\s\S]*?)<!--\/PBK-->/g, (m, at: string, made: string) => {
    if (!/<w:instrText\b[^>]*>\s*TOC\b/.test(made)) return m;
    const orig = blocksOf(oBlocks, at), toc = orig && tocBack(orig, made, () => { try { return heads ??= headingWords(docxToHtml(original).html); } catch { return heads = []; } });
    if (!toc) return `<!--PBX:${at}-->${made}<!--/PBX-->`;
    tocs.set(at, toc); return m;
  });
  /* which of the original's blocks are still in the body (kept, changed or added beside): read before the kept ones are
     put back and their marks go, so a kept block is never joined into a changed one before it */
  const marked = new Set([...body.matchAll(/<!--PB[KXA]:(\d+(?:-\d+)?)/g)].flatMap(m => { const [a, b = a] = m[1].split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, k) => a + k); }));
  /* the blocks not changed here: back as Word wrote them (their styles, borders, text boxes, bookmarks and links) */
  /* what was added here next to a kept block: into it, where it is a content control that can hold it */
  body = body.replace(/<!--PBK:(\d+)-->([\s\S]*?)<!--\/PBK--><!--PBA:\1:end-->([\s\S]*?)<!--\/PBA-->|<!--PBA:(\d+):start-->([\s\S]*?)<!--\/PBA--><!--PBK:\4-->([\s\S]*?)<!--\/PBK-->/g,
    (m, i1?: string, _k1?: string, a1?: string, i2?: string, a2?: string) => {
      const i = i1 ?? i2!, extra = a1 ?? a2!, into = addInto(oBlocks[Number(i)], extra, !!i1);
      return into ?? m;
    });
  body = body.replace(/<!--PBA:[\d-]+:\w+-->|<!--\/PBA-->/g, '');
  /* text Word brings in from another file inside this one (altChunk), and the ends of bookmarks that stand between blocks,
     are not shown here: each goes back after the block it came after, or after the nearest one before that is still there */
  if (keptBlocks) oBlocks.forEach((b, i) => {
    if (!BETWEEN.test(b)) return;
    let at = -1, best = -1;
    for (const m of body.matchAll(/<!--PB([KX]):([\d-]+)-->[\s\S]*?<!--\/PB\1-->/g)) { const last = Number(m[2].split('-').pop()); if (last < i && last > best) { best = last; at = m.index! + m[0].length; } }
    if (at < 0) at = (/<w:body\b[^>]*>/.exec(body)?.index ?? 0) + (/<w:body\b[^>]*>/.exec(body)?.[0].length ?? 0);
    /* (two in a row keep their order) */
    for (let one; BETWEEN.test(body.slice(at, at + 40)) && (one = childrenOf(body.slice(at, at + 2000))[0]);) at += one.length;
    body = body.slice(0, at) + b + body.slice(at);
  });
  body = body.replace(/<!--PBK:([\d-]+)-->([\s\S]*?)<!--\/PBK-->/g, (_m, at: string, made: string) => { const x = tocs.get(at) ?? blocksOf(oBlocks, at) ?? made; return after.has(at) ? afterBreak(x, false) : x; });
  /* (a picture written here is the original's while it is the same image) */
  const bytesOf = (r: Rel | undefined) => (r && r.mode !== 'External' ? out[resolve(main, r.target)] ?? O[resolve(main, r.target)] : undefined);
  const sameImage = (oId: string, fId: string) => {
    return samePicture(bytesOf(oRels.find(r => r.id === oId)), bytesOf(keepRels.find(r => r.id === fId)));
  };
  /* the blocks changed here: what held them in the file laid back around them (a content control; a table's own look) */
  /* (whether Write shows an original picture at all: PNG, JPEG, and what a PNG was made of) */
  const shows = (oId: string) => { const r = oRels.find(q => q.id === oId); return /\.(png|jpe?g)$/i.test(r?.target ?? '') || !!shownAs(bytesOf(r)); };
  /* a paragraph joined here into the one before it (no longer marked anywhere, its text in the joined one): what it
     held that Write does not show goes into the joined one */
  const textIn = (x: string) => [...x.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g)].map(m => m[1]).join('');
  /* the file read and written with nothing changed, worked out only when a paragraph was changed: each of Word's
     paragraphs with how it is written then */
  let wasRead: { of: Map<string, string>; key: (x: string) => string } | null = null;
  /* a piece of XML with what its numbers stand for: a link's address, a picture's size and content */
  const keyed = (at: Parts, list: Rel[], base: string) => (x: string) => x
    .replace(/\b(r:(?:id|embed|link))="([^"]+)"/g, (_w, a: string, id: string) => { const r = list.find(q => q.id === id), b = r && r.mode !== 'External' ? at[resolve(base, r.target)] : undefined; return `${a}="${!r ? '' : r.mode === 'External' ? r.target : bytesKey(b)}"`; })
    .replace(/(<w:(?:footnoteReference|endnoteReference|comment\w+)\b[^>]*?\bw:id=")[^"]*"/g, '$1"').replace(/<w:id w:val="[^"]*"\/>|<!--PBF:[\d.]+-->/g, '').replace(/(<(?:wp:docPr|pic:cNvPr)\b)[^>]*?(\/?>)/g, '$1$2');
  const readBack = () => {
    if (!wasRead) {
      const of = new Map<string, string>(); let key = (x: string) => x;
      try {
        const Z = asRead();
        for (const m of txt(Z, 'word/document.xml').matchAll(/<!--PBX:([\d-]+)-->([\s\S]*?)<!--\/PBX-->/g)) {
          let a = parasIn(blocksOf(oBlocks, m[1]) ?? ''); const b = parasIn(m[2]);
          if (a.length === 1 && b.length > 1) a = atBreaks(a[0]);
          if (a.length === b.length) a.forEach((o, i) => of.set(o, b[i]));
        }
        key = keyed(Z, rels(txt(Z, 'word/_rels/document.xml.rels')), 'word/document.xml');
      } catch { /* a file that cannot be read again: the paragraphs are as written */ }
      wasRead = { of, key };
    }
    return wasRead;
  };
  const inline = (made: string, orig: string): string => {
    const r = readBack(), was = r.of.get(orig);
    return was ? inlineBack(made, was, orig, keyed(out, keepRels, main), r.key, plainText) : made;
  };
  /* (which numbering it is in is told by the kind of number and its level) */
  const flat = (x: string) => x.replace(/<w:numPr><w:ilvl w:val="(\d+)"\/><w:numId\b[^>]*?\sw:pbf="(\w+)"\/><\/w:numPr>/, '<w:numPr w:pbf="$1:$2"/>').replace(/(<w:bookmark(?:Start|End)\b[^>]*?)\sw:id="[^"]*"/g, '$1');
  const asWas = (made: string, orig: string) => { const r = readBack(), was = r.of.get(orig); return was && !/\sw:pbr=/.test(orig) && flat(keyed(out, keepRels, main)(made)) === flat(r.key(was)) ? orig : undefined; };
  body = body.replace(/<!--PBX:([\d-]+)-->([\s\S]*?)<!--\/PBX-->/g, (_m, at: string, made0: string) => {
    const made = after.has(at) ? afterBreak(made0, true) : made0;
    /* (a page break written here as "page break before" is not put back as well; a note or comment mark neither lost nor
       twice) */
    const one = (x: string) => x.replace(/<w:br\b[^>]*\sw:pbr="own"[^>]*\/>/g, ''), whole = (f: (i?: typeof inline) => string) => { const a = f(inline), was = marksIn(made); if (marksIn(a) === was) return one(a); const b = f(); return one(marksIn(b) === was ? b : made); };
    try {
      /* a list changed here: what floats beside its items goes back to them */
      if (at.includes('-')) { const [a, b] = at.split('-').map(Number); return whole(i => listBack(made, oBlocks.slice(a, b + 1), { same: sameImage, shows, inline: i, ...(i ? { asWas } : {}) })); }
      let orig = oBlocks[Number(at)];
      if (orig && /^<w:p\b/.test(orig)) {
        const joined = [orig], now = textIn(made);
        for (let i = Number(at) + 1; i < oBlocks.length && !marked.has(i) && /^<w:p\b/.test(oBlocks[i]); i++) {
          const t = textIn(oBlocks[i]); if (t.trim() && !now.includes(t.trim())) break;
          joined.push(oBlocks[i]); marked.add(i);
        }
        orig = joinParas(joined);
      }
      return whole(i => around(made, orig, { same: sameImage, shows, inline: i }));
    } catch { return made; }
  });
  body = body.replace(/<!--PBF:[\d.]+-->/g, '');
  /* (two tables side by side would join, and the body cannot end on one: an empty paragraph between, as written new) */
  if (keptBlocks) body = body.replace(/<\/w:tbl>(?=\s*(?:<w:tbl\b|<w:sectPr\b|<\/w:body>))/g, '</w:tbl><w:p/>');
  body = ownMarks(breaksBack(body, other), oBlocks);
  body = bookmarksBack(sectionEnds(body, endsInWords(oBlocks)), oBlocks);
  // the sections: the original's settings, with the page, headers, footers and page numbers as saved here. Each is
  body = storeAnswers(mendBookmarks(body), out);
  { const at = (k: string) => { const r = oRels.find(q => ofType(q, k)); return r ? txt(O, resolve(main, r.target)) : ''; }, fonts = fontsOf(at('styles'), at('theme')); body = styleFonts(body, fonts); for (const n of Object.keys(out)) if (/^word\/(header|footer|footnotes|endnotes|comments)\d*\.xml$/.test(n) && out[n] !== O[n]) set(out, n, styleFonts(txt(out, n), fonts)); }
  // marked with the section it was read from (PBS); the last one always goes into the original's last
  const oDoc = txt(O, main), oSects = sectionsOf(oDoc), from = (x: string) => { const k = /<!--PBS:(\d+)-->/.exec(x)?.[1]; return k === undefined ? undefined : oSects[Number(k)]; };
  const plain = (x: string) => x.replace(/<!--PBS:\d+-->/, '');
  const used = new Set([...body.matchAll(/<!--PBS:(\d+)-->/g)].map(m => Number(m[1]))), there = new Set([...body.matchAll(/<w:sectPr w:pbs="(\d+)"/g)].map(m => Number(m[1])));
  /* sections that run on on the same page (columns) are one in Write, written as the first of them; each keeps its own
     settings, with the paper, margins and (the first) headers as changed here */
  const last = (k: number) => { let e = k; while (there.has(e) && e + 1 < oSects.length) e++; return e; };
  const bare = (x: string) => x.replace(/^<w:sectPr\b[^>]*>/, '').replace(/<w:(?:(?:header|footer)Reference|titlePg)\b[^>]*\/>/g, ''), refsIn = (x: string) => [...x.matchAll(/<w:(?:header|footer)Reference\b[^>]*\/>/g)].map(m => m[0]), sorted = (x: string) => [...refsIn(x).map(r => `${attr(r, 'w:type') ?? ''} ${attr(r, 'r:id') ?? ''}${/^<w:h/.test(r) ? 'h' : 'f'}`), /<w:titlePg\b(?![^>]*w:val="(?:0|false|off)")/.test(x) ? 't' : ''].sort().join();
  for (const m of [...body.matchAll(/<w:sectPr><!--PBS:(\d+)-->[\s\S]*?<\/w:sectPr>/g)]) for (let k = Number(m[1]), e = last(k), j = k; j < e; j++) {
    const o = oSects[j], now = sectionInto(o, plain(m[0]), oSects[k]);
    const next = j === k ? (bare(now) === bare(o) && sorted(now) === sorted(o) ? o : now) : bare(now) === bare(o) ? o : now.replace(/<w:(?:(?:header|footer)Reference|titlePg)\b[^>]*\/>/g, '').replace(/^<w:sectPr\b[^>]*>/, w => w + refsIn(o).join(''));
    body = body.replace(new RegExp(`<w:sectPr w:pbs="${j}"[^>]*?(?:/>|>[\\s\\S]*?</w:sectPr>)`), () => next);
  }
  body = body.replace(/(<w:sectPr) w:pbs="\d+"/g, '$1');
  const fSect = lastSect(body);
  if (fSect) body = `${body.slice(0, fSect.at)}${sectionInto(lastSect(oDoc)?.text, plain(fSect.text), from(fSect.text))}${body.slice(fSect.end)}`;
  body = body.replace(/<w:sectPr><!--PBS:(\d+)-->[\s\S]*?<\/w:sectPr>/g, (m, k: string) => {
    const i = last(Number(k)), next = oSects[i + 1];
    /* (the one after it, which ran on in other columns, is now part of it: its columns would be put on that text too) */
    const merged = next && !used.has(i + 1) && /<w:type\b[^>]*w:val="continuous"/.test(next) && tag(next, 'cols') !== tag(oSects[i], 'cols');
    const out = sectionInto(oSects[i], plain(m), oSects[Number(k)]);
    return merged ? out.replace(tag(out, 'cols') ?? '', '') : out;
  });
  // the original's document element keeps its namespace declarations, with those the new body needs added
  const oRoot = /<w:document\b[^>]*>/.exec(oDoc)?.[0], fRoot = /<w:document\b[^>]*>/.exec(body)?.[0];
  if (oRoot && fRoot) body = body.replace(fRoot, () => rootWith(oRoot, fRoot));
  /* (no two drawings share an id: Word reads that as damage) */
  {
    const ids = [...body.matchAll(/<wp:docPr\b[^>]*\bid="(\d+)"/g)].map(m => Number(m[1]));
    if (new Set(ids).size < ids.length) {
      const seen = new Set<number>();
      let top = Math.max(0, ...ids, ...Object.entries(out).filter(([k]) => /^word\/.*\.xml$/.test(k) && k !== main).flatMap(([, v]) => [...strFromU8(v).matchAll(/<wp:docPr\b[^>]*\bid="(\d+)"/g)].map(m => Number(m[1]))));
      body = body.replace(/(<wp:docPr\b[^>]*\bid=")(\d+)"/g, (m, a: string, i: string) => { if (!seen.has(Number(i))) { seen.add(Number(i)); return m; } return `${a}${++top}"`; });
    }
  }
  body = body.replace(/<w:numPr w:pbf="[^"]*"\/>/g, '').replace(/<w:numId w:pbo="/g, '<w:numId w:val="').replace(/(<w:numId w:val="\d+")(?: w:pbl="[^"]*")? w:pbf="\w+"/g, '$1');
  set(out, main, body);
  cleanKept();
  /* headers and footers changed here: what floats in them (a logo beside the words, a text box) goes back as Word had it,
     with the pictures it points at */
  for (const [src, was] of Object.entries(more.from ?? {})) {
    const name = copied.get(src); if (!name || !out[name] || !O[was]) continue;
    const now = txt(out, name), inner = /^((?:<\?xml[^>]*\?>\s*)?<w:(hdr|ftr)\b[^>]*>)([\s\S]*)<\/w:\2>\s*$/, a = inner.exec(now), b = inner.exec(txt(O, was));
    if (!a || !b) continue;
    const oR = rels(txt(O, relsOf(was))), nR = rels(txt(out, relsOf(name)));
    /* (the original's own ids, kept apart from the new part's) */
    const theirs = childrenOf(b[3].replace(/\b(r:(?:id|embed|link|pict)|o:relid)="([^"]+)"/g, '$1="was_$2"')), mine = childrenOf(a[3]);
    const bytes = (base: string, list: Rel[], id: string) => { const r = list.find(q => q.id === id); return r && r.mode !== 'External' ? out[resolve(base, r.target)] ?? O[resolve(base, r.target)] : undefined; };
    const pics = {
      same: (o: string, n2: string) => { const p = bytes(was, oR, o.replace(/^was_/, '')), q = bytes(name, nR, n2); return samePicture(p, q); },
      shows: (o: string) => { const id = o.replace(/^was_/, ''); return /\.(png|jpe?g)$/i.test(oR.find(r => r.id === id)?.target ?? '') || !!shownAs(bytes(was, oR, id)); },
    };
    let done: string;
    try {
      const kind = (k: string) => /^<([\w:]+)/.exec(k)?.[1] ?? '', pairs = mine.length === theirs.length && mine.every((k, i) => kind(k) === kind(theirs[i]));
      done = pairs ? mine.map((k, i) => around(k, theirs[i], pics)).join('') : floatBack(a[3], joinParas(theirs.filter(k => kind(k) === 'w:p')), pics);
    } catch { continue; }
    const used = new Set([...done.matchAll(/"was_([^"]+)"/g)].map(m => m[1])), add = oR.filter(r => used.has(r.id));
    if (add.length !== used.size) continue;
    const root = (x: string) => x.slice(x.indexOf('<w:'));
    set(out, name, `${XML_DECL}${rootWith(root(a[1]), root(b[1]))}${done}</w:${a[2]}>`);
    if (add.length) set(out, relsOf(name), relsXml([...nR, ...add.map(r => ({ ...r, id: `was_${r.id}`, xml: relXml(`was_${r.id}`, r.type, r.mode === 'External' ? r.target : relative(name, resolve(was, r.target)), r.mode) }))]));
  }
  for (const n2 of copied.values()) if (/\.xml$/.test(n2) && out[n2] && txt(out, n2).includes('<!--PBF:')) set(out, n2, txt(out, n2).replace(/<!--PBF:[\d.]+-->/g, ''));
  /* pictures the body as saved does not show (a picture taken away from a changed paragraph, or written here and gone
     back to the original's own), and headers and footers no section uses any more (one changed here is a part of its
     own, and the words taken out of it are not left in the file): their relationships go, and their parts when nothing
     else points at them */
  {
    const shown = new Set([...body.matchAll(/\b(?:r:(?:id|embed|link|pict)|o:relid)="([^"]+)"/g)].map(m => m[1]));
    const drop = (part: string) => {
      const elsewhere = keepRels.some(k => k.mode !== 'External' && resolve(main, k.target) === part) || Object.keys(out).some(n => n.endsWith('.rels') && n !== relPart && rels(txt(out, n)).some(k => k.mode !== 'External' && resolve(n.replace(/_rels\/([^/]+)\.rels$/, '$1'), k.target) === part));
      if (elsewhere || !out[part]) return;
      const own = out[relsOf(part)] ? rels(txt(out, relsOf(part))).filter(k => k.mode !== 'External' && ofType(k, 'image')).map(k => resolve(part, k.target)) : [];
      delete out[part]; delete out[relsOf(part)]; ct = dropType(ct, part);
      for (const p of new Set(own)) drop(p);
    };
    for (let i = keepRels.length - 1; i >= 0; i--) {
      const r = keepRels[i]; if (!['image', 'header', 'footer'].some(k => ofType(r, k)) || r.mode === 'External' || shown.has(r.id)) continue;
      keepRels.splice(i, 1);
      drop(resolve(main, r.target));
    }
  }
  /* (links the body no longer points at go: one written again for a kept paragraph, or left by an earlier save) */
  set(out, relPart, relsXml(usedLinks(keepRels, body)));
  set(out, '[Content_Types].xml', addTypes(ct, newTypes, newDefaults));
  return pack(out);
}

// ================================================================ Excel
/** Keys sorted, so two styles that mean the same compare equal however they were made. */
const stable = (v: unknown): string => (v && typeof v === 'object' ? `{${Object.keys(v as object).sort().map(k => `${k}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}` : JSON.stringify(v) ?? '');
const sameMap = <V>(a: Map<string | number, V> | undefined, b: Map<string | number, V> | undefined) => {
  const A = a ?? new Map(), B = b ?? new Map();
  if (A.size !== B.size) return false;
  for (const [k, v] of A) if (stable(v) !== stable(B.get(k))) return false;
  return true;
};
const MAIN_NS = /^(?:http:\/\/schemas\.openxmlformats\.org\/spreadsheetml\/2006\/main|http:\/\/purl\.oclc\.org\/ooxml\/spreadsheetml\/main)$/;
/** A part written with a prefix for Excel's own namespace (<x:worksheet>, as .NET tools write) as the same part
 *  without it, so it reads as Excel writes it. Anything else is returned as it was. */
function unprefix(xml: string): string {
  const root = /<([\w.-]+):(worksheet|workbook)\b[^>]*>/.exec(xml);
  if (!root || /\sxmlns\s*=/.test(root[0])) return xml;
  const p = root[1], ns = attr(root[0], `xmlns:${p}`);
  if (!ns || !MAIN_NS.test(ns)) return xml;
  return xml.replace(new RegExp(`<(/?)${p}:`, 'g'), '<$1').replace(new RegExp(`\\sxmlns:${p}\\s*=\\s*("[^"]*"|'[^']*')`), ' xmlns=$1');
}

/** Cells of a sheet's XML by reference, with their rows' opening tags. */
function cellsOf(sheet: string) {
  const data = /<sheetData\b[^>]*\/>|<sheetData\b[^>]*>([\s\S]*?)<\/sheetData>/.exec(sheet);
  const rows = new Map<number, string>(), cells = new Map<string, { xml: string; row: number; col: number }>();
  let rn = 0;
  for (const r of (data?.[1] ?? '').matchAll(/<row\b([^>]*?)(\/>|>([\s\S]*?)<\/row>)/g)) {
    rn = Number(attr(r[0], 'r')) || rn + 1;
    /* (its own attributes in its own order; its number last when it had none) */
    const own = r[1].replace(/\sspans="[^"]*"/, '');
    rows.set(rn, /\sr="[^"]*"/.test(own) ? `<row${own.replace(/\sr="[^"]*"/, ` r="${rn}"`)}>` : `<row${own} r="${rn}">`);
    for (const c of (r[3] ?? '').matchAll(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)) {
      const m = /^([A-Z]+)(\d+)$/.exec(attr(c[0], 'r') ?? ''); if (!m) continue;
      const col = colNum(m[1]);
      cells.set(`${Number(m[2]) - 1},${col}`, { xml: c[0], row: Number(m[2]), col });
    }
  }
  return { rows, cells, block: data?.[0] ?? '' };
}

/** The new workbook's styles laid into the original's: each font, fill, border, number format and cell format the
 *  original already has is used as it is, so saving again and again does not make the list grow. Returns the styles
 *  part and the index each of the new file's cell formats has in it. */
function mergeStyles(oStyles: string, fStyles: string): { xml: string; xf: number[] } {
  const items = (s: string, box: string, item: string) => {
    const m = new RegExp(`<${box}\\b[^>]*?(?:/>|>([\\s\\S]*?)</${box}>)`).exec(s);
    return { whole: m?.[0], list: m?.[1] ? [...m[1].matchAll(new RegExp(`<${item}\\b[^>]*?(?:/>|>[\\s\\S]*?</${item}>)`, 'g'))].map(x => x[0]) : [] };
  };
  const norm = (e: string) => e.replace(/\s+/g, ' ').replace(/\s*\/>/g, '/>');
  let xml = oStyles;
  const maps: Record<string, number[]> = {};
  for (const [box, item] of [['fonts', 'font'], ['fills', 'fill'], ['borders', 'border']] as const) {
    const o = items(xml, box, item), f = items(fStyles, box, item), all = [...o.list];
    maps[box] = f.list.map(e => { const i = all.findIndex(x => norm(x) === norm(e)); if (i >= 0) return i; all.push(e); return all.length - 1; });
    if (all.length === o.list.length) continue;
    const made = `<${box} count="${all.length}">${all.join('')}</${box}>`;
    xml = o.whole ? xml.replace(o.whole, () => made) : xml.replace(/<cellStyleXfs\b|<cellXfs\b/, m => `${made}${m}`);
  }
  // number formats of its own (164 and up): the original's when it has the same code, else a number it does not use
  const oF = items(xml, 'numFmts', 'numFmt'), fF = items(fStyles, 'numFmts', 'numFmt'), fmtMap = new Map<number, number>();
  let top = Math.max(163, ...oF.list.map(e => Number(attr(e, 'numFmtId')) || 0));
  const addF: string[] = [];
  for (const e of fF.list) {
    const id = Number(attr(e, 'numFmtId')), code = attr(e, 'formatCode'), had = oF.list.find(x => attr(x, 'formatCode') === code);
    if (had) { fmtMap.set(id, Number(attr(had, 'numFmtId'))); continue; }
    fmtMap.set(id, ++top); addF.push(e.replace(/numFmtId="\d+"/, `numFmtId="${top}"`));
  }
  if (addF.length) {
    const made = `<numFmts count="${oF.list.length + addF.length}">${[...oF.list, ...addF].join('')}</numFmts>`;
    xml = oF.whole ? xml.replace(oF.whole, () => made) : xml.replace(/<styleSheet\b[^>]*>/, m => `${m}${made}`);
  }
  const oX = items(xml, 'cellXfs', 'xf'), fX = items(fStyles, 'cellXfs', 'xf'), all = [...oX.list];
  const xf = fX.list.map(e => {
    const moved = e.replace(/fontId="(\d+)"/, (_, i) => `fontId="${maps.fonts?.[Number(i)] ?? i}"`).replace(/fillId="(\d+)"/, (_, i) => `fillId="${maps.fills?.[Number(i)] ?? i}"`)
      .replace(/borderId="(\d+)"/, (_, i) => `borderId="${maps.borders?.[Number(i)] ?? i}"`).replace(/numFmtId="(\d+)"/, (_, i) => `numFmtId="${fmtMap.get(Number(i)) ?? i}"`).replace(/xfId="\d+"/, 'xfId="0"');
    const i = all.findIndex(x => norm(x) === norm(moved)); if (i >= 0) return i;
    all.push(moved); return all.length - 1;
  });
  if (all.length !== oX.list.length) {
    const made = `<cellXfs count="${all.length}">${all.join('')}</cellXfs>`;
    xml = oX.whole ? xml.replace(oX.whole, () => made) : xml.replace('</styleSheet>', () => `${made}</styleSheet>`);
  }
  return { xml, xf };
}

const SHEET_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml';
const SHEET_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet';
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** How the workbook's sheets changed: renamed (old name → new), removed (old names), rows and columns moved (by the
 *  new name). Used to keep every formula and reference PDFBrick does not edit pointing at the same cells. */
type Changes = { rename: Map<string, string>; removed: Set<string>; /** the tables that were on the removed sheets */ tables: string[]; moves: Map<string, LineMove[]>; names: string[]; any: boolean };
/** A formula from the file (no "="), its references to sheets and cells kept on the same cells. `home`: the sheet the
 *  formula is on (its new name), for references with no sheet named. */
function fixRefs(f: string, home: string | undefined, ch: Changes): string {
  if (!ch.any || !f) return f;
  let x = `=${f}`;
  if (ch.rename.size) x = renameRefs(x, n => ch.rename.get(n.toLowerCase()));
  /* (a table that went with its sheet: Excel does not open a formula naming a table that is not there) */
  if (ch.tables.some(n => x.toLowerCase().includes(`${n}[`))) return '#REF!';
  if (ch.removed.size) x = mapRefs(x, r => (r.sheet !== undefined && ch.removed.has(r.sheet.toLowerCase()) ? '#REF!' : undefined));
  for (const [sheet, moves] of ch.moves) for (const m of moves) x = shiftRefs(x, { target: sheet, home: home ?? '\u0000', row: m.row, at: m.at, d: m.d, sheets: ch.names });
  return x.slice(1);
}
/** fixRefs on formula text inside XML (escaped). */
const fixXml = (t: string, home: string | undefined, ch: Changes) => (ch.any ? esc(fixRefs(unesc(t), home, ch)).replace(/"/g, '&quot;') : t);

/** The workbook as edited (`book`, written as `fresh` by writeXlsx) laid into its original file. Cells not changed
 *  keep their original XML; changed and new cells come from the new file; sheets added, renamed or removed in
 *  PDFBrick are added, renamed or removed. A sheet is matched to the original by Sheet.from (set when the file was
 *  opened), else by its name. Returns the original bytes when nothing changed. */
/** The cell-metadata number (cm) a workbook's metadata part gives spilled answers (Excel's dynamic arrays), with the
 *  part as it must be to have one: the mark is added (type, future metadata and cell entry) when it is missing. */
export function dynamicMark(xml: string): { xml: string; index: number } {
  const types = [...xml.matchAll(/<metadataType\b[^>]*>/g)].map(m => /\sname="([^"]*)"/.exec(m[0])?.[1] ?? '');
  let t = types.indexOf('XLDAPR') + 1;
  if (!t) {
    t = types.length + 1;
    const add = '<metadataType name="XLDAPR" minSupportedVersion="120000" copy="1" pasteAll="1" pasteValues="1" merge="1" splitFirst="1" rowColShift="1" clearFormats="1" clearComments="1" assign="1" coerce="1" cellMeta="1"/>';
    xml = /<metadataTypes\b[^>]*\/>/.test(xml) ? xml.replace(/<metadataTypes\b[^>]*\/>/, `<metadataTypes count="1">${add}</metadataTypes>`)
      : /<\/metadataTypes>/.test(xml) ? xml.replace(/<metadataTypes\b[^>]*>/, `<metadataTypes count="${t}">`).replace('</metadataTypes>', `${add}</metadataTypes>`)
        : xml.replace(/(<metadata\b[^>]*>)/, `$1<metadataTypes count="1">${add}</metadataTypes>`);
  }
  const fm = /<futureMetadata\b[^>]*\bname="XLDAPR"[^>]*>([\s\S]*?)<\/futureMetadata>/.exec(xml);
  let v = fm ? [...fm[1].matchAll(/<bk\b[\s\S]*?<\/bk>/g)].findIndex(b => /fDynamic="(1|true)"/.test(b[0])) : -1;
  const BK = '<bk><extLst><ext uri="{bdbb8cdc-fa1e-496e-a857-3c3f30c029c3}"><xda:dynamicArrayProperties xmlns:xda="http://schemas.microsoft.com/office/spreadsheetml/2017/dynamicarray" fDynamic="1" fCollapsed="0"/></ext></extLst></bk>';
  if (v < 0) {
    if (fm) { v = (fm[1].match(/<bk\b/g) ?? []).length; xml = xml.replace(fm[0], () => fm[0].replace(/count="\d+"/, `count="${v + 1}"`).replace('</futureMetadata>', `${BK}</futureMetadata>`)); }
    else { v = 0; const at = after(xml, /<\/(?:metadataTypes|metadataStrings|mdxMetadata|futureMetadata)>/g); xml = `${xml.slice(0, at)}<futureMetadata name="XLDAPR" count="1">${BK}</futureMetadata>${xml.slice(at)}`; }
  }
  const cm = /<cellMetadata\b[^>]*>([\s\S]*?)<\/cellMetadata>/.exec(xml);
  const bks = cm ? [...cm[1].matchAll(/<bk\b[\s\S]*?<\/bk>/g)].map(b => b[0]) : [];
  const have = bks.findIndex(b => new RegExp(`<rc\\b(?=[^>]*\\bt="${t}")(?=[^>]*\\bv="${v}")[^>]*/>`).test(b) && (b.match(/<rc\b/g) ?? []).length === 1);
  if (have >= 0) return { xml, index: have + 1 };
  const row = `<bk><rc t="${t}" v="${v}"/></bk>`;
  if (cm) xml = xml.replace(cm[0], () => cm[0].replace(/<cellMetadata\b[^>]*>/, `<cellMetadata count="${bks.length + 1}">`).replace('</cellMetadata>', () => `${row}</cellMetadata>`));
  else { const at = after(xml, /<\/(?:metadataTypes|metadataStrings|mdxMetadata|futureMetadata)>/g); xml = `${xml.slice(0, at)}<cellMetadata count="1">${row}</cellMetadata>${xml.slice(at)}`; }
  return { xml, index: bks.length + 1 };
}
/** Where the last of these closing tags ends: the parts of a metadata part come in a fixed order. */
function after(xml: string, re: RegExp): number {
  let at = -1; for (const m of xml.matchAll(re)) at = m.index! + m[0].length;
  return at >= 0 ? at : xml.search(/<\/metadata>/);
}

/** Whether cells of a sheet have notes or links in the Excel file it came from (`box`: where the cells are now): they stay
 *  on that sheet when the cells are pasted on another one. */
export function notesIn(original: Uint8Array, book: Sheet[], sh: Sheet, box: CutMove['cut']): boolean {
  const O = safeUnzip(original), wbRel = rels(txt(O, '_rels/.rels')).find(r => ofType(r, 'officeDocument')), wbPart = wbRel ? resolve('', wbRel.target) : 'xl/workbook.xml';
  const sheets = [...unprefix(txt(O, wbPart)).matchAll(/<sheet\b[^>]*\/>/g)].map(m => m[0]);
  const named = sheets.findIndex(x => (attr(x, 'name') ?? '').toLowerCase() === sh.name.toLowerCase()), at = sheets[sh.from ?? (named >= 0 ? named : book.indexOf(sh))];
  const rel = at && rels(txt(O, relsOf(wbPart))).find(r => r.id === attr(at, 'r:id')); if (!rel) return false;
  const part = resolve(wbPart, rel.target), beside = rels(txt(O, relsOf(part))).filter(r => ofType(r, 'comments') || ofType(r, 'threadedComment')).map(r => unprefix(txt(O, resolve(part, r.target))));
  for (const x of [unprefix(txt(O, part)), ...beside]) for (const m of x.matchAll(/<(?:hyperlink|comment|threadedComment)\b[^>]*?\sref="([A-Z]+\d+)/g)) {
    const c = parseRef(followRef(m[1], sh.moves ?? [])); if (c && c.r >= box.r1 && c.r <= box.r2 && c.c >= box.c1 && c.c <= box.c2) return true;
  }
  return false;
}
/** Every part that the package's relationships lead to. */
function reached(p: Parts): Set<string> {
  const seen = new Set<string>(), todo = rels(txt(p, '_rels/.rels')).filter(r => r.mode !== 'External').map(r => resolve('', r.target));
  for (let n = todo.pop(); n !== undefined; n = todo.pop()) {
    if (seen.has(n)) continue; seen.add(n);
    for (const r of rels(txt(p, relsOf(n)))) if (r.mode !== 'External') todo.push(resolve(n, r.target));
  }
  return seen;
}
/** The shared words no sheet left in the file uses are emptied (each keeps its number): a removed sheet's text is not
 *  left behind in the file. */
function dropWords(out: Parts, wbPart: string, wbRels: Rel[], parts: string[]) {
  const rel = wbRels.find(r => ofType(r, 'sharedStrings')), name = rel ? resolve(wbPart, rel.target) : ''; if (!name || !out[name]) return;
  const used = new Set<number>();
  for (const p of parts) for (const m of unprefix(txt(out, p)).matchAll(/<c\b[^>]*\st=["']s["'][^>]*(?<!\/)>([\s\S]*?)<\/c>/g)) { const n = /<v\b[^>]*>\s*(\d+)\s*<\/v>/.exec(m[1]); if (n) used.add(Number(n[1])); }
  let k = -1; set(out, name, txt(out, name).replace(/<si\b[^>]*?(?:\/>|>[\s\S]*?<\/si>)/g, si => (used.has(++k) ? si : '<si><t/></si>')));
}
/** The sheets are in another order, or some came or went: the one Excel opens on is still the one it was (or the first
 *  that shows), and only that one is marked as picked. Two marked are a group in Excel, and what is typed goes into both. */
function frontSheet(out: Parts, wb: string, position: Map<number, number>, parts: string[], book: Sheet[]): string {
  const was = position.get(Number(/<workbookView\b[^>]*\sactiveTab="(\d+)"/.exec(wb)?.[1] ?? 0));
  const at = was !== undefined && !book[was].hidden ? was : Math.max(0, book.findIndex(s => !s.hidden));
  parts.forEach((p, i) => {
    const x = txt(out, p), y = x.replace(/(<(?:[\w-]+:)?sheetView\b[^>]*?)\stabSelected="[^"]*"/g, '$1');
    const z = i === at ? y.replace(/<(?:[\w-]+:)?sheetView\b/, m => `${m} tabSelected="1"`) : y; if (z !== x) set(out, p, z);
  });
  wb = wb.replace(/(<workbookView\b[^>]*?)\sactiveTab="\d+"/g, '$1');
  if (!at) return wb;
  return /<workbookView\b/.test(wb) ? wb.replace(/<workbookView\b/, m => `${m} activeTab="${at}"`) : wb.replace(/<bookViews\s*\/>/, '').replace(/<sheets\b/, m => `<bookViews><workbookView activeTab="${at}"/></bookViews>${m}`);
}
/** What in the Excel file a workbook came from stands in the way of changing its sheets: its structure is locked with a
 *  password (no sheet may be moved, added or removed), or the sheet cannot be taken out without breaking what Excel
 *  keeps beside it (a pivot table on it or made from it, slicers, macros). */
export function sheetHeld(original: Uint8Array, book: Sheet[], sh: Sheet): 'locked' | 'pivot' | 'macros' | undefined {
  const O = safeUnzip(original), wbRel = rels(txt(O, '_rels/.rels')).find(r => ofType(r, 'officeDocument')), wbPart = wbRel ? resolve('', wbRel.target) : 'xl/workbook.xml';
  const wb = unprefix(txt(O, wbPart)), list = rels(txt(O, relsOf(wbPart)));
  if (/<workbookProtection\b[^>]*\slockStructure=["'](?:1|true)["']/.test(wb)) return 'locked';
  if (list.some(r => ofType(r, 'vbaProject'))) return 'macros';
  const sheets = [...wb.matchAll(/<sheet\b[^>]*\/>/g)].map(m => m[0]), at = sh.from === undefined ? (book.some(s => s.from !== undefined) ? undefined : sheets[book.indexOf(sh)]) : sheets[sh.from];
  /* (a sheet made here holds nothing of the file's) */
  if (!at) return undefined;
  const names = Object.keys(O); if (names.some(n => /^xl\/(slicerCaches|timelineCaches)\//i.test(n))) return 'pivot';
  const rel = list.find(r => r.id === attr(at, 'r:id')), part = rel ? resolve(wbPart, rel.target) : '', mine = attr(at, 'name')!.toLowerCase();
  const beside = rels(txt(O, relsOf(part))); if (beside.some(r => ofType(r, 'pivotTable'))) return 'pivot';
  const tables = beside.filter(r => ofType(r, 'table')).map(r => (attr(/<(?:[\w-]+:)?table\b[^>]*>/.exec(txt(O, resolve(part, r.target)))?.[0] ?? '', 'displayName') ?? '').toLowerCase());
  for (const n of names) if (/pivotCacheDefinition[^/]*\.xml$/i.test(n)) {
    const s = /<(?:[\w-]+:)?worksheetSource\b[^>]*>/.exec(txt(O, n))?.[0]; if (!s) continue;
    if ((attr(s, 'sheet') ?? '').toLowerCase() === mine || tables.includes((attr(s, 'name') ?? '-').toLowerCase())) return 'pivot';
  }
  return undefined;
}
export function mergeXlsx(original: Uint8Array, fresh: Uint8Array, book: Sheet[]): Uint8Array {
  const O = safeUnzip(original), F = safeUnzip(fresh);
  const wbRel = rels(txt(O, '_rels/.rels')).find(r => ofType(r, 'officeDocument'));
  const wbPart = wbRel ? resolve('', wbRel.target) : 'xl/workbook.xml';
  if (!O[wbPart] || !F['xl/workbook.xml']) return fresh;
  const was = readXlsx(original, O);
  const out: Parts = { ...O };
  let ct = txt(O, '[Content_Types].xml'), wb = unprefix(txt(O, wbPart));
  const wbRelPart = relsOf(wbPart), oRels = rels(txt(O, wbRelPart));
  const entry = (w: string) => [...w.matchAll(/<sheet\b[^>]*\/>/g)].map(m => ({ xml: m[0], name: attr(m[0], 'name') ?? '', rid: attr(m[0], 'r:id') ?? '', id: Number(attr(m[0], 'sheetId')) || 0 }));
  const oSheets = entry(wb), fSheets = entry(txt(F, 'xl/workbook.xml')), fRels = rels(txt(F, 'xl/_rels/workbook.xml.rels'));
  const oPartOf = (rid: string) => resolve(wbPart, oRels.find(r => r.id === rid)?.target ?? '');
  const fPartOf = (rid: string) => resolve('xl/workbook.xml', fRels.find(r => r.id === rid)?.target ?? '');
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

  // nothing changed at all: the original file exactly
  const unchanged = book.length === was.length && book.every((s, i) => (s.from === undefined || s.from === i) && stable(s.filter ?? null) === stable(was[i].filter ?? null) && stable(s.protect ?? null) === stable(was[i].protect ?? null) && stable(s.cf ?? null) === stable(was[i].cf ?? null) && stable(s.valid ?? null) === stable(was[i].valid ?? null) && stable(s.tables ?? null) === stable(was[i].tables ?? null) && stable(s.pivots ?? null) === stable(was[i].pivots ?? null) && stable(s.print ?? null) === stable(was[i].print ?? null) && stable([...(s.merges ?? [])].sort()) === stable([...(was[i].merges ?? [])].sort()) && s.name === was[i].name && !s.moves?.length && sameMap(s.cells, was[i].cells) && sameMap(s.styles, was[i].styles) && sameMap(s.colW as Map<number, unknown>, was[i].colW as Map<number, unknown>) && stable(s.rowH ?? []) === stable(was[i].rowH ?? []) && stable(s.split) === stable(was[i].split) && !!s.freeze === !!was[i].freeze && !!s.hidden === !!was[i].hidden && stable(s.hiddenRows ?? []) === stable(was[i].hiddenRows ?? []) && stable(s.hiddenCols ?? []) === stable(was[i].hiddenCols ?? []) && stable(s.names ?? {}) === stable(was[i].names ?? {}) && stable(s.sparks ?? []) === stable(was[i].sparks ?? []));
  if (unchanged && !book.some(b => b.charts?.length)) return original;

  // which original sheet each sheet came from
  const usedO = new Set<number>(), fromOf: number[] = [];
  const byFrom = book.some(s => s.from !== undefined);
  book.forEach((sh, i) => {
    let oi = byFrom ? (sh.from !== undefined && sh.from < oSheets.length && !usedO.has(sh.from) ? sh.from : -1) : oSheets.findIndex((o, j) => !usedO.has(j) && same(o.name, sh.name));
    // without Sheet.from: a renamed sheet at the same place, when no other sheet has its name
    if (oi < 0 && !byFrom && i < oSheets.length && !usedO.has(i) && !book.some(b => same(b.name, oSheets[i].name))) oi = i;
    fromOf[i] = oi; if (oi >= 0) usedO.add(oi);
  });
  /* the file's own answers, as PDFBrick works them out (only looked at for a formula that is an error now) */
  let wasCalc: ReturnType<typeof bookCalc> | undefined;
  const ch: Changes = { rename: new Map(), removed: new Set(), tables: [], moves: new Map(), names: book.map(s => s.name), any: false };
  book.forEach((sh, i) => { const oi = fromOf[i]; if (oi >= 0 && oSheets[oi].name !== sh.name) ch.rename.set(oSheets[oi].name.toLowerCase(), sh.name); if (oi >= 0 && lineMoves(sh.moves).length) ch.moves.set(sh.name, lineMoves(sh.moves)); });
  oSheets.forEach((o, j) => { if (!usedO.has(j)) { ch.removed.add(o.name.toLowerCase()); ch.tables.push(...(was[j]?.tables ?? []).map(tb => tb.name.toLowerCase())); } });
  ch.any = !!(ch.rename.size || ch.removed.size || ch.moves.size);
  /* (no cell of the workbook changed, a column width or a style only: no formula's answer can have changed, and the
     answers Excel saved stay) */
  const answers = ch.any || book.some((sh, i) => fromOf[i] < 0 || !sameMap(sh.cells, was[fromOf[i]].cells));

  // styles: the original's, with what the new cells need added; a workbook without any gets PDFBrick's
  const stRel = oRels.find(r => ofType(r, 'styles')), stPart = stRel ? resolve(wbPart, stRel.target) : '';
  const styles = stPart && O[stPart] ? mergeStyles(txt(O, stPart), txt(F, 'xl/styles.xml')) : null;
  const keptRels = [...oRels], ids = new Set(oRels.map(r => r.id));
  const newId = () => { let n = 0, id: string; do id = `rIdPB${++n}`; while (ids.has(id)); ids.add(id); return id; };
  if (styles) set(out, stPart, styles.xml);
  else if (F['xl/styles.xml']) {
    let name = 'xl/styles.xml'; for (let n = 1; out[name]; n++) name = `xl/stylesPB${n}.xml`;
    out[name] = F['xl/styles.xml']; const id = newId();
    keptRels.push({ id, type: `${R_NS}/styles`, target: relative(wbPart, name), xml: relXml(id, `${R_NS}/styles`, relative(wbPart, name)) });
    ct = addTypes(ct, [[name, 'application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml']], []);
  }
  /* the new file's conditional-formatting looks, added once after the original's own (their number past them) */
  let dxfOff: number | null = null;
  const addDxfs = () => {
    if (dxfOff !== null) return dxfOff;
    if (!styles || !stPart) return (dxfOff = 0);
    const fresh = /<dxfs\b[^>]*>([\s\S]*?)<\/dxfs>/.exec(txt(F, 'xl/styles.xml'))?.[1] ?? '';
    let sx = txt(out, stPart);
    const m = /<dxfs\b[^>]*>([\s\S]*?)<\/dxfs>|<dxfs\b[^>]*\/>/.exec(sx), have = m?.[1] ?? '', n = (have.match(/<dxf\b/g) ?? []).length;
    const block = `<dxfs count="${n + (fresh.match(/<dxf\b/g) ?? []).length}">${have}${fresh}</dxfs>`;
    if (m) sx = sx.replace(m[0], () => block);
    else { const at = sx.search(/<(?:tableStyles|colors|extLst)\b|<\/styleSheet>/); sx = `${sx.slice(0, at)}${block}${sx.slice(at)}`; }
    set(out, stPart, sx);
    return (dxfOff = n);
  };
  // spilled answers (Excel's dynamic arrays): the new cells' cm="1" is pointed at the original's mark for them, which
  // is added when the original has none
  let cm = '1';
  if (F['xl/metadata.xml']) {
    const mRel = oRels.find(r => ofType(r, 'sheetMetadata')), mPart = mRel ? resolve(wbPart, mRel.target) : '';
    if (mPart && O[mPart]) { const d = dynamicMark(txt(O, mPart)); set(out, mPart, d.xml); cm = String(d.index); }
    else {
      let name = 'xl/metadata.xml'; for (let n = 1; out[name]; n++) name = `xl/metadataPB${n}.xml`;
      out[name] = F['xl/metadata.xml']; const id = newId();
      keptRels.push({ id, type: `${R_NS}/sheetMetadata`, target: relative(wbPart, name), xml: relXml(id, `${R_NS}/sheetMetadata`, relative(wbPart, name)) });
      ct = addTypes(ct, [[name, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheetMetadata+xml']], []);
    }
  }
  const restyle = (c: string) => { const x = styles ? c.replace(/\ss="(\d+)"/, (_, i) => ` s="${styles.xf[Number(i)] ?? 0}"`) : c; return cm === '1' ? x : x.replace(/(<c\b[^>]*?)\scm="1"/, `$1 cm="${cm}"`); };
  /* an original in the 1904 date system (old Mac workbooks): readXlsx moved its dates to the 1900 system PDFBrick
     works in, so a date written here is moved back, or it would show 4 years and a day later in Excel */
  const is1904 = /<(?:[\w-]+:)?workbookPr\b[^>]*\sdate1904="(?:1|true)"/.test(wb);
  /* (a formula in a General cell whose answer is a date, =DATE(2020,1,1) or =A1+1 from a date, is a date too) */
  const dateCalc = is1904 ? bookCalc(() => book) : null;
  const cellsFor = (sh: Sheet) => (c: string) => restyle(dateCalc ? to1904(c, sh, (r, cc) => dateCalc.fmtAt(sh.name, r, cc, sh.styles.get(key(r, cc))?.fmt) === 'date') : c);

  const order: string[] = [], position = new Map<number, number>(), partOf: string[] = [];
  /* sheets whose charts made in Sheets go into the file, once the original's charts have been fixed */
  const drawTo: { part: string; fresh: string }[] = [], tableTo: { part: string; fresh: string; sheet: Sheet }[] = [];
  /* sheets with pivot tables made in Sheets: their definitions and caches go into the file */
  const pivotTo: { part: string; fresh: string; sheet: Sheet }[] = [];
  let nextSheetId = Math.max(0, ...oSheets.map(s => s.id));
  const rNs = /\sxmlns:r\s*=/.test(/<workbook\b[^>]*>/.exec(wb)?.[0] ?? '') ? '' : ` xmlns:r="${R_NS}"`;
  book.forEach((sh, i) => {
    const f = fSheets[i]; if (!f) return;
    const fXml = txt(F, fPartOf(f.rid)), oi = fromOf[i];
    if (oi < 0) {
      // a sheet made in PDFBrick: its part as written, with its styles moved, under a name and id not taken
      let k = 0, part: string; do part = `xl/worksheets/sheetPB${++k}.xml`; while (out[part]);
      const rid = newId(); partOf[i] = part;
      set(out, part, fXml.replace(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g, cellsFor(sh)).replace(/<drawing\b[^>]*\/>/, '').replace(/<tableParts\b[\s\S]*?<\/tableParts>/, ''));
      if (sh.charts?.length) drawTo.push({ part, fresh: fPartOf(f.rid) });
      if (sh.tables?.length) tableTo.push({ part, fresh: fPartOf(f.rid), sheet: sh });
      if (sh.pivots?.some(pv => !pv.part)) pivotTo.push({ part, fresh: fPartOf(f.rid), sheet: sh });
      keptRels.push({ id: rid, type: SHEET_REL, target: relative(wbPart, part), xml: relXml(rid, SHEET_REL, relative(wbPart, part)) });
      ct = addTypes(ct, [[part, SHEET_TYPE]], []);
      order.push(`<sheet name="${esc(f.name)}" sheetId="${++nextSheetId}"${sh.hidden ? ' state="hidden"' : ''}${rNs} r:id="${rid}"/>`);
      return;
    }
    const o = oSheets[oi], oPart = oPartOf(o.rid), before = was[oi]; partOf[i] = oPart;
    // conditional formatting changed here: its looks are added to the original's (their numbers moved past its own)
    const cfChanged = stable(lineMoves(sh.moves).reduce((r, m) => moveRules(r, m.row, m.at, m.d), before.cf ?? [])) !== stable(sh.cf ?? []);
    const fx = cfChanged ? fXml.replace(/(<cfRule\b[^>]*\sdxfId=")(\d+)"/g, (_w, a, n) => `${a}${Number(n) + addDxfs()}"`) : fXml;
    set(out, oPart, mergeSheet(unprefix(txt(O, oPart)), fx, before, sh, cellsFor(sh), ch, cfChanged, answers, (r, c) => (wasCalc ??= bookCalc(() => was)).value(before.name, r, c) instanceof Err));
    moveAround(out, oPart, sh.moves ?? [], ch, sh.name);
    fixTables(out, oPart, sh, lineMoves(sh.moves), before);
    // pivot tables worked out again here: their place as now, and Excel refreshes them when it opens the file
    for (const pv of sh.pivots ?? []) if (pv.refreshed && pv.part && out[pv.part]) {
      set(out, pv.part, txt(out, pv.part).replace(/(<location\b[^>]*\sref=")[^"]*"/, `$1${pv.ref}"`));
      if (pv.cache && out[pv.cache]) set(out, pv.cache, txt(out, pv.cache).replace(/\srefreshOnLoad="[^"]*"/, '').replace(/<pivotCacheDefinition\b/, '<pivotCacheDefinition refreshOnLoad="1"'));
    }
    // an Excel pivot table laid out again here: its own definition leaves the sheet (the new one is written below)
    for (const pv of sh.pivots ?? []) if (pv.was && out[pv.was]) {
      const rp = relsOf(oPart), kept = rels(txt(out, rp)).filter(r => !(ofType(r, 'pivotTable') && resolve(oPart, r.target) === pv.was));
      set(out, rp, relsXml(kept)); delete out[pv.was]; delete out[relsOf(pv.was)];
      ct = ct.replace(new RegExp(`<Override\\s+PartName="/${pv.was.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*/>`), '');
    }
    if (sh.charts?.length) drawTo.push({ part: oPart, fresh: fPartOf(f.rid) });
    if (sh.tables?.some(t => !t.part)) tableTo.push({ part: oPart, fresh: fPartOf(f.rid), sheet: sh });
    if (sh.pivots?.some(pv => !pv.part)) pivotTo.push({ part: oPart, fresh: fPartOf(f.rid), sheet: sh });
    let e = o.name === f.name ? o.xml : o.xml.replace(/\sname\s*=\s*("[^"]*"|'[^']*')/, () => ` name="${esc(f.name)}"`);
    if (!!sh.hidden !== !!before.hidden) e = e.replace(/\sstate\s*=\s*("[^"]*"|'[^']*')/, '').replace(/\s*\/>$/, sh.hidden ? ' state="hidden"/>' : '/>');
    position.set(oi, order.length);
    order.push(e);
  });
  // sheets removed in PDFBrick: their parts go
  oSheets.forEach((o, j) => {
    if (usedO.has(j)) return;
    const part = oPartOf(o.rid);
    delete out[part]; delete out[relsOf(part)];
    ct = dropType(ct, part);
    const at = keptRels.findIndex(r => r.id === o.rid); if (at >= 0) keptRels.splice(at, 1);
  });
  // charts anywhere in the workbook (on any sheet, or on a chart sheet) follow the cells they are drawn from
  if (ch.any) for (const name of Object.keys(out)) if (/^xl\/charts\/chart[^/]*\.xml$/i.test(name)) {
    const x = txt(out, name), y = x.replace(/(<(?:[\w-]+:)?f>)([^<]*)(<\/(?:[\w-]+:)?f>)/g, (_w, a, f, b) => `${a}${fixXml(f, undefined, ch)}${b}`);
    if (y !== x) set(out, name, y);
  }
  for (const d of drawTo) ct = chartsInto(out, F, d.part, d.fresh, ct);
  for (const d of tableTo) ct = tablesInto(out, F, d.part, d.fresh, d.sheet, ct);
  /* pivot tables made in Sheets: each definition and its cache under names not taken, the sheet's relationship to
     it, and its cache listed in the workbook under a cache id not taken */
  if (pivotTo.length) {
    const taken = new Set(Object.keys(out).map(n => n.toLowerCase()));
    const free = (base: string) => { let k = 0, n: string; do n = `${base}PB${++k}.xml`; while (taken.has(n.toLowerCase())); taken.add(n.toLowerCase()); return n; };
    let cacheId = Math.max(0, ...[...wb.matchAll(/<(?:[\w-]+:)?pivotCache\b[^>]*\scacheId="(\d+)"/g)].map(m => Number(m[1])));
    const entries: string[] = [];
    for (const d of pivotTo) {
      const fRels = rels(txt(F, relsOf(d.fresh))), sRels = rels(txt(out, relsOf(d.part))), sIds = new Set(sRels.map(r => r.id));
      d.sheet.pivots!.forEach((pv, k) => {
        if (pv.part) return;
        const fr = fRels.find(r => r.id === `rIdPv${k + 1}`); if (!fr) return;
        const fTable = resolve(d.fresh, fr.target), fCacheRel = rels(txt(F, relsOf(fTable))).find(r => ofType(r, 'pivotCacheDefinition'));
        if (!F[fTable] || !fCacheRel) return;
        const fCache = resolve(fTable, fCacheRel.target), tPart = free('xl/pivotTables/pivotTable'), cPart = free('xl/pivotCache/pivotCacheDefinition');
        const id = ++cacheId;
        set(out, tPart, txt(F, fTable).replace(/\scacheId="\d+"/, ` cacheId="${id}"`));
        out[cPart] = F[fCache];
        set(out, relsOf(tPart), relsXml([{ id: 'rId1', type: `${R_NS}/pivotCacheDefinition`, target: relative(tPart, cPart), xml: relXml('rId1', `${R_NS}/pivotCacheDefinition`, relative(tPart, cPart)) }]));
        let rid = 'rIdPBpv1'; for (let n = 1; sIds.has(rid); n++) rid = `rIdPBpv${n + 1}`; sIds.add(rid);
        sRels.push({ id: rid, type: `${R_NS}/pivotTable`, target: relative(d.part, tPart), xml: relXml(rid, `${R_NS}/pivotTable`, relative(d.part, tPart)) });
        const wid = newId();
        keptRels.push({ id: wid, type: `${R_NS}/pivotCacheDefinition`, target: relative(wbPart, cPart), xml: relXml(wid, `${R_NS}/pivotCacheDefinition`, relative(wbPart, cPart)) });
        entries.push(`<pivotCache cacheId="${id}" r:id="${wid}"/>`);
        ct = addTypes(ct, [[tPart, 'application/vnd.openxmlformats-officedocument.spreadsheetml.pivotTable+xml'], [cPart, 'application/vnd.openxmlformats-officedocument.spreadsheetml.pivotCacheDefinition+xml']], []);
      });
      set(out, relsOf(d.part), relsXml(sRels));
    }
    if (entries.length) {
      const pfx = /<([\w-]+:)?workbook\b/.exec(wb)?.[1] ?? '';
      if (/<(?:[\w-]+:)?pivotCaches\b[^>]*>/.test(wb)) wb = wb.replace(/(<\/(?:[\w-]+:)?pivotCaches>)/, `${entries.join('').replace(/<pivotCache\b/g, () => `<${pfx}pivotCache`)}$1`);
      else {
        /* its place: after the calculation settings and the views, before what Excel lists after it */
        const block = `<${pfx}pivotCaches${rNs}>${entries.join('').replace(/<pivotCache\b/g, () => `<${pfx}pivotCache`)}</${pfx}pivotCaches>`;
        const after = wb.search(/<(?:[\w-]+:)?(?:smartTagPr|smartTagTypes|webPublishing|fileRecoveryPr|webPublishObjects|extLst)\b|<\/(?:[\w-]+:)?workbook>/);
        wb = `${wb.slice(0, after)}${block}${wb.slice(after)}`;
      }
    }
  }
  // the workbook: its sheet list in the new order; defined names of a sheet follow it (or go with it)
  wb = wb.replace(/<sheets\b[^>]*>[\s\S]*?<\/sheets>/, () => `<sheets>${order.join('')}</sheets>`);
  wb = mergeNames(wb, txt(F, 'xl/workbook.xml'), position, book, was, ch);
  wb = wb.replace(/<definedNames>\s*<\/definedNames>/, '');
  if (position.size !== oSheets.length || [...position].some(([a, b]) => a !== b)) wb = frontSheet(out, wb.replace(/\sfirstSheet="\d+"/g, ''), position, partOf, book);
  if (ch.removed.size) {
    /* what only the removed sheets had goes with them: their notes, pictures, charts, tables and words */
    const old = reached(O), left = reached({ ...out, [wbRelPart]: strToU8(relsXml(keptRels)) });
    for (const n of old) if (!left.has(n) && out[n]) { delete out[n]; delete out[relsOf(n)]; ct = dropType(ct, n); }
    dropWords(out, wbPart, keptRels, partOf);
    /* (the list of sheet names among the file's properties: Excel writes it again) */
    if (out['docProps/app.xml']) set(out, 'docProps/app.xml', txt(out, 'docProps/app.xml').replace(/<(HeadingPairs|TitlesOfParts)\b[^>]*>[\s\S]*?<\/\1>/g, ''));
    const ids = new Set(entry(wb).map(s => s.id));
    wb = wb.replace(/(<customWorkbookView\b[^>]*\sactiveSheetId=")(\d+)"/g, (_w, a, id) => `${a}${ids.has(Number(id)) ? id : [...ids][0]}"`);
  }
  // formulas are worked out again when Excel opens it, and the old calculation chain (a list Excel checks) goes
  const calc = keptRels.findIndex(r => ofType(r, 'calcChain'));
  if (calc >= 0) { const part = resolve(wbPart, keptRels[calc].target); delete out[part]; ct = dropType(ct, part); keptRels.splice(calc, 1); }
  if (/<calcPr\b/.test(wb)) wb = wb.replace(/<calcPr\b([^>]*?)(\/?)>/, (_, a, sl) => `<calcPr${a.replace(/\sfullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"${sl}>`);
  else {
    const ends = ['</sheets>', '</functionGroups>', '</externalReferences>', '</definedNames>'].map(e => { const i = wb.lastIndexOf(e); return i < 0 ? -1 : i + e.length; });
    const at = Math.max(...ends);
    if (at > 0) wb = `${wb.slice(0, at)}<calcPr fullCalcOnLoad="1"/>${wb.slice(at)}`;
  }
  set(out, wbPart, wb);
  set(out, wbRelPart, relsXml(keptRels));
  set(out, '[Content_Types].xml', ct);
  return pack(out);
}

/** The charts made in Sheets for a sheet, laid into the file: into the sheet's own drawing when it has one (its
 *  pictures and Excel's charts stay as they are), or into a drawing of their own. Returns the content types. */
function chartsInto(out: Parts, F: Parts, part: string, fresh: string, ct: string): string {
  const fDr = rels(txt(F, relsOf(fresh))).find(r => ofType(r, 'drawing'));
  if (!fDr) return ct;
  const fDrPart = resolve(fresh, fDr.target), fDrRels = rels(txt(F, relsOf(fDrPart)));
  const taken = new Set(Object.keys(out).map(n => n.toLowerCase()));
  const free = (base: string) => { let k = 0, n: string; do n = `${base}PB${++k}.xml`; while (taken.has(n.toLowerCase())); taken.add(n.toLowerCase()); return n; };
  const sRels = rels(txt(out, relsOf(part))), oDr = sRels.find(r => ofType(r, 'drawing'));
  const drPart = oDr ? resolve(part, oDr.target) : free('xl/drawings/drawing');
  const dRels = oDr ? rels(txt(out, relsOf(drPart))) : [];
  const ids = new Set(dRels.map(r => r.id));
  const newId = () => { let n = 0, id: string; do id = `rIdPB${++n}`; while (ids.has(id)); ids.add(id); return id; };
  const overrides: [string, string][] = [];
  // each chart part under a name not taken, with a relationship from the drawing
  const ridMap = new Map<string, string>();
  for (const r of fDrRels) {
    if (!ofType(r, 'chart')) continue;
    const name = free('xl/charts/chart'), id = newId();
    out[name] = F[resolve(fDrPart, r.target)];
    overrides.push([name, 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml']);
    dRels.push({ id, type: r.type, target: relative(drPart, name), xml: relXml(id, r.type, relative(drPart, name)) });
    ridMap.set(r.id, id);
  }
  let anchors = /<xdr:wsDr\b[^>]*>([\s\S]*)<\/xdr:wsDr>/.exec(txt(F, fDrPart))?.[1] ?? '';
  anchors = anchors.replace(/\sr:id="([^"]*)"/g, (m, id) => (ridMap.has(id) ? ` r:id="${ridMap.get(id)}"` : m));
  if (oDr && out[drPart]) {
    // into the sheet's drawing: after what is there, with shape ids not used yet, in the drawing's own prefixes
    const x = txt(out, drPart), root = /<((?:[\w-]+:)?)wsDr\b[^>]*>/.exec(x);
    if (!root) return ct;
    let top = Math.max(0, ...[...x.matchAll(/<(?:[\w-]+:)?cNvPr\b[^>]*\sid="(\d+)"/g)].map(m => Number(m[1])));
    anchors = anchors.replace(/(<xdr:cNvPr\b[^>]*\sid=")\d+"/g, (_m, a) => `${a}${++top}"`)
      .replace(/<xdr:absoluteAnchor>/g, `<xdr:absoluteAnchor xmlns:xdr="${XDR_NS}" xmlns:a="${A_NS}">`);
    const end = x.lastIndexOf(`</${root[1]}wsDr>`);
    set(out, drPart, x.slice(0, end) + anchors + x.slice(end));
  } else {
    set(out, drPart, txt(F, fDrPart).replace(/<xdr:wsDr\b([^>]*)>[\s\S]*<\/xdr:wsDr>/, (_m, a) => `<xdr:wsDr${a}>${anchors}</xdr:wsDr>`));
    overrides.push([drPart, 'application/vnd.openxmlformats-officedocument.drawing+xml']);
    // the sheet points at it, in the schema's place (before what must come after a drawing)
    const sids = new Set(sRels.map(r => r.id)); let n = 0, id: string; do id = `rIdPB${++n}`; while (sids.has(id));
    sRels.push({ id, type: `${R_NS}/drawing`, target: relative(part, drPart), xml: relXml(id, `${R_NS}/drawing`, relative(part, drPart)) });
    set(out, relsOf(part), relsXml(sRels));
    const sx = txt(out, part), pre = /<((?:[\w-]+:)?)worksheet\b/.exec(sx)?.[1] ?? '';
    const tag = `<${pre}drawing xmlns:r="${R_NS}" r:id="${id}"/>`;
    const after = sx.search(new RegExp(`<${pre}(legacyDrawing|legacyDrawingHF|drawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\\b`));
    const at = after >= 0 ? after : sx.lastIndexOf(`</${pre}worksheet>`);
    set(out, part, sx.slice(0, at) + tag + sx.slice(at));
  }
  set(out, relsOf(drPart), relsXml(dRels));
  return addTypes(ct, overrides, []);
}
const XDR_NS = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing', A_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';

/** Excel's defined names after sheets were renamed, moved, added or removed, or rows and columns moved. Names
 *  PDFBrick reads (its own model keeps them right) are written as PDFBrick has them, under the name as the file wrote
 *  it; the ones it does not read (print areas, print titles, a filter's range: _xlnm.*) follow their sheet: renamed,
 *  moved with its rows and columns, or gone with it. Nothing changed of that kind: the original's names stay exactly. */
function mergeNames(wb: string, fresh: string, position: Map<number, number>, book: Sheet[], was: Sheet[], ch: Changes): string {
  // an empty <definedNames/> is no list: one is made in its place when names are added
  if (/<definedNames\s*\/>/.test(wb)) wb = wb.replace(/<definedNames\s*\/>/, '');
  // sheets whose print area or repeated rows were changed here (by their place now): Excel's names for those come
  // from the new file
  const printed = new Set(book.map((s, i) => { const o = s.from ?? i; return stable([s.print?.area, s.print?.titles]) !== stable([was[o]?.print?.area, was[o]?.print?.titles]) ? i : -1; }).filter(i => i >= 0));
  const isPrint = (n: string) => /^_xlnm\.print_(area|titles)$/i.test(n);
  if (!/<definedNames>/.test(wb) && printed.size) {
    const add = [...fresh.matchAll(/<definedName\b[^>]*>[\s\S]*?<\/definedName>/g)].map(m => m[0]).filter(d => isPrint(attr(d, 'name') ?? '') && printed.has(Number(attr(d, 'localSheetId'))));
    if (add.length) { const at = Math.max(...['</sheets>', '</functionGroups>', '</externalReferences>'].map(e => { const i = wb.lastIndexOf(e); return i < 0 ? -1 : i + e.length; })); if (at > 0) wb = `${wb.slice(0, at)}<definedNames>${add.join('')}</definedNames>${wb.slice(at)}`; }
  }
  const block = /<definedNames>[\s\S]*?<\/definedNames>/.exec(wb)?.[0];
  if (!block) return wb;
  const ident = [...position].every(([a, b]) => a === b) && position.size === was.length && book.length === was.length;
  const namesChanged = book.some(s => { const i = s.from ?? book.indexOf(s); return stable(s.names ?? {}) !== stable(was[i]?.names ?? {}); });
  if (ident && !ch.any && !namesChanged && !printed.size) return wb;
  const items = (x: string) => [...x.matchAll(/<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/g)].map(m => ({ attrs: m[1], name: attr(m[0], 'name') ?? '', local: attr(m[0], 'localSheetId'), text: m[2] }));
  const out: string[] = [], orig = items(block);
  for (const d of orig) {
    if (!/^_xlnm\./i.test(d.name)) continue;
    let local = d.local;
    if (local !== undefined) { const p = position.get(Number(local)); if (p === undefined) continue; local = String(p); }
    if (isPrint(d.name) && local !== undefined && printed.has(Number(local))) continue;
    const home = local !== undefined ? book[Number(local)]?.name : undefined;
    const text = fixXml(d.text, home, ch);
    // a print area or title whose cells are all gone goes too
    if (/#REF!/.test(text) && !/#REF!/.test(d.text)) continue;
    out.push(`<definedName${d.attrs.replace(/\slocalSheetId="\d+"/, () => local !== undefined ? ` localSheetId="${local}"` : '')}>${text}</definedName>`);
  }
  for (const d of items(/<definedNames>[\s\S]*?<\/definedNames>/.exec(fresh)?.[0] ?? '')) {
    // Excel's own names (a filter's range) once: the original's, moved above, when it has one for that sheet
    if (/^_xlnm\./i.test(d.name) && out.some(o => attr(o, 'name')?.toLowerCase() === d.name.toLowerCase() && attr(o, 'localSheetId') === d.local)) continue;
    // the original's own name and attributes (its letter case, hidden, a comment) for a name that is still there
    const o = orig.find(x => same(x.name, d.name) && (x.local === undefined ? d.local === undefined : position.get(Number(x.local)) === Number(d.local)));
    const attrs = o ? o.attrs.replace(/\slocalSheetId="\d+"/, () => d.local !== undefined ? ` localSheetId="${d.local}"` : '') : d.attrs;
    out.push(`<definedName${attrs}>${d.text}</definedName>`);
  }
  return wb.replace(block, () => out.length ? `<definedNames>${out.join('')}</definedNames>` : '');
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// ---------------------------------------------------------------- rows and columns inserted or removed in PDFBrick
/* (kept on the sheet, Sheet.moves, in the order they were made, so Undo takes them back with the cells) */
const LAST = (row: boolean) => (row ? 1_048_575 : 16_383);
/** Where row or column n is after the moves: -1 when it was removed or pushed off the sheet (or, with `edge`, the
 *  line that took its place, for things such as a picture's corner that must stay somewhere). */
function moveLine(n: number, row: boolean, moves: LineMove[], edge = false): number {
  for (const m of moves) {
    if (m.row !== row) continue;
    if (m.d > 0) { if (n >= m.at) n++; } else if (n === m.at) { if (!edge) return -1; } else if (n > m.at) n--;
  }
  return n > LAST(row) ? (edge ? LAST(row) : -1) : n;
}
/** A span of rows or columns after the moves: it grows or shrinks with lines inserted or removed inside it, and stops
 *  at the sheet's edge; null when every line of it was removed. */
function moveSpan(lo: number, hi: number, row: boolean, moves: LineMove[]): [number, number] | null {
  for (const m of moves) {
    if (m.row !== row) continue;
    if (m.d > 0) { if (lo >= m.at) lo++; if (hi >= m.at) hi++; } else { const nl = lo > m.at ? lo - 1 : lo, nh = hi >= m.at ? hi - 1 : hi; if (nh < nl) return null; lo = nl; hi = nh; }
  }
  if (lo > LAST(row)) return null;
  return [lo, Math.min(hi, LAST(row))];
}
const colNum = (s: string) => [...s].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const colName = (n: number) => { let s = ''; for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
/** A cell or range reference (A1, $A$1:$C$9) after the moves: '' when all of it was removed. Whole rows or columns
 *  (A:A, 1:1) and anything else are returned as they were. */
export function moveRef(ref: string, moves: LineMove[]): string {
  const m = /^(\$?)([A-Z]{1,3})(\$?)(\d+)(?::(\$?)([A-Z]{1,3})(\$?)(\d+))?$/.exec(ref);
  if (!m || !moves.length) return ref;
  const rows = moveSpan(Number(m[4]) - 1, Number(m[8] ?? m[4]) - 1, true, moves), cols = moveSpan(colNum(m[2]), colNum(m[6] ?? m[2]), false, moves);
  if (!rows || !cols) return '';
  const one = `${m[1]}${colName(cols[0])}${m[3]}${rows[0] + 1}`;
  return rows[0] === rows[1] && cols[0] === cols[1] ? one : `${one}:${m[5] ?? ''}${colName(cols[1])}${m[7] ?? ''}${rows[1] + 1}`;
}
/** Where a cell of a sheet goes when a block of it is cut and pasted: with the block; null when it lay under the paste. */
function cutCell(r: number, c: number, m: CutMove): [number, number] | null {
  const inside = (y: number, x: number) => y >= m.cut.r1 && y <= m.cut.r2 && x >= m.cut.c1 && x <= m.cut.c2;
  if (inside(r, c)) return r + m.dr <= LAST(true) && c + m.dc <= LAST(false) ? [r + m.dr, c + m.dc] : null;
  return inside(r - m.dr, c - m.dc) ? null : [r, c];
}
/** A cell after the moves, sorted rows included: what sits on it (a note, a link) goes with it. */
function moveCell(r: number, c: number, moves: Move[]): [number, number] | null {
  for (const m of moves) {
    if ('sort' in m) { if (c >= m.c1 && c <= m.c2) r = m.sort.find(x => x[0] === r)?.[1] ?? r; if (r < 0) return null; continue; }
    if ('cut' in m) { const to = cutCell(r, c, m); if (!to) return null; [r, c] = to; continue; }
    const n = moveLine(m.row ? r : c, m.row, [m]); if (n < 0) return null;
    if (m.row) r = n; else c = n;
  }
  return [r, c];
}
/** The reference of a note or a link after the moves: cells of one row follow their row when it is sorted. */
function followRef(ref: string, moves: Move[]): string {
  for (const m of moves) {
    if ('row' in m) { ref = moveRef(ref, [m]); if (!ref) return ''; continue; }
    const x = /^([A-Z]{1,3})(\d+)(?::([A-Z]{1,3})(\d+))?$/.exec(ref);
    if ('cut' in m) {
      /* (a link over several cells goes when all of them do; one only partly cut or pasted over stays) */
      if (!x) continue;
      const a = cutCell(Number(x[2]) - 1, colNum(x[1]), m), b = x[3] ? cutCell(Number(x[4]) - 1, colNum(x[3]), m) : a;
      if (!a && !b) return '';
      if (a && b && b[0] - a[0] === Number(x[4] ?? x[2]) - Number(x[2]) && b[1] - a[1] === colNum(x[3] ?? x[1]) - colNum(x[1])) ref = `${colName(a[1])}${a[0] + 1}${x[3] ? `:${colName(b[1])}${b[0] + 1}` : ''}`;
      continue;
    }
    if (!x || (x[4] && x[4] !== x[2]) || colNum(x[1]) < m.c1 || colNum(x[3] ?? x[1]) > m.c2) continue;
    const to = m.sort.find(p => p[0] === Number(x[2]) - 1)?.[1];
    if (to === -1) return '';
    if (to !== undefined) ref = `${x[1]}${to + 1}${x[3] ? `:${x[3]}${to + 1}` : ''}`;
  }
  return ref;
}
const moveSqref = (sq: string, moves: LineMove[]) => sq.split(/\s+/).filter(Boolean).map(r => moveRef(r, moves)).filter(Boolean).join(' ');

/** The parts of a sheet's XML outside its cells that name cells: merged cells, links, conditional formatting and its
 *  rules, validation and its lists, the selection, a filter, Excel 2010's extra formatting. Items whose cells were all
 *  removed go; formulas in them follow renamed sheets and moved cells. */
function moveSheetRanges(xml: string, all: Move[], ch: Changes, home: string): string {
  const moves = lineMoves(all);
  if (all.length) {
    xml = xml.replace(/<(mergeCell|hyperlink)\b[^>]*?\sref="([^"]*)"[^>]*?(?:\/>|>[\s\S]*?<\/\1>)/g, (whole, t, ref) => {
      const n = t === 'hyperlink' ? followRef(ref, all) : moveRef(ref, moves);
      // a merge left with one cell is no merge (Excel repairs one)
      if (!n || (t === 'mergeCell' && !n.includes(':'))) return '';
      return whole.replace(`ref="${ref}"`, () => `ref="${n}"`);
    });
    xml = xml.replace(/<autoFilter\b([^>]*?)\sref="([^"]*)"/g, (whole, _a, ref) => { const n = moveRef(ref, moves); return n ? whole.replace(`ref="${ref}"`, () => `ref="${n}"`) : whole; });
    xml = xml.replace(/<(conditionalFormatting|dataValidation)\b[^>]*?\ssqref="([^"]*)"[^>]*?(?:\/>|>[\s\S]*?<\/\1>)/g, (whole, _t, sq) => { const n = moveSqref(sq, moves); return n ? whole.replace(`sqref="${sq}"`, () => `sqref="${n}"`) : ''; });
    xml = xml.replace(/<selection\b[^>]*\/>/g, sel => sel.replace(/\s(activeCell|sqref)="([^"]*)"/g, (_w, a, v) => { const n = a === 'sqref' ? moveSqref(v, moves) : moveRef(v, moves); return n ? ` ${a}="${n}"` : ''; }));
    // Excel 2010's formatting (data bars, icon sets) and validation, kept in extLst
    xml = xml.replace(/<((?:[\w-]+:)?conditionalFormatting|(?:[\w-]+:)?dataValidation)\b[^>]*>[\s\S]*?<\/\1>/g, block => {
      const sq = /<((?:[\w-]+:)?sqref)>([^<]*)<\/\1>/.exec(block); if (!sq || !/:/.test(block.slice(1, block.indexOf(' ')))) return block;
      const n = moveSqref(sq[2], moves); return n ? block.replace(sq[0], () => `<${sq[1]}>${n}</${sq[1]}>`) : '';
    });
    for (const [box, item] of [['mergeCells', 'mergeCell'], ['hyperlinks', 'hyperlink'], ['dataValidations', 'dataValidation']] as const) {
      xml = xml.replace(new RegExp(`<${box}\\b[^>]*>([\\s\\S]*?)</${box}>`), (whole, inner) => {
        const n = (inner.match(new RegExp(`<${item}\\b`, 'g')) ?? []).length;
        return n ? whole.replace(/\scount="\d+"/, () => ` count="${n}"`) : '';
      });
    }
  }
  if (ch.any) {
    // rules and lists are formulas: they follow their sheet's moved cells and renamed or removed sheets
    // (outside the cells: their own formulas are already where they belong, moved with them or written new)
    const fix = (part: string) => part.replace(/(<((?:[\w-]+:)?(?:formula|formula1|formula2|f))>)([^<]*)(<\/\2>)/g, (_w, a, _t, f, b) => `${a}${fixXml(f, home, ch)}${b}`);
    const sd = /<sheetData\b[\s\S]*?<\/sheetData>|<sheetData\b[^>]*\/>/.exec(xml);
    xml = sd ? `${fix(xml.slice(0, sd.index))}${sd[0]}${fix(xml.slice(sd.index + sd[0].length))}` : fix(xml);
    xml = xml.replace(/(<hyperlink\b[^>]*\slocation=")([^"]*)(")/g, (_w, a, l, b) => `${a}${fixXml(l, home, ch)}${b}`);
  }
  return xml;
}

/** The parts beside a sheet that name its cells or rows: tables, pictures and charts placed on it, cell notes and
 *  threaded comments. */
function moveAround(out: Parts, sheetPart: string, all: Move[], ch: Changes, home: string) {
  if (!all.length) return;
  for (const r of rels(txt(out, relsOf(sheetPart)))) {
    if (r.mode === 'External') continue;
    const part = resolve(sheetPart, r.target); let x = txt(out, part); if (!x) continue;
    if (ofType(r, 'drawing')) {
      const moves = lineMoves(all);
      x = x.replace(/<xdr:(from|to)>([\s\S]*?)<\/xdr:\1>/g, (_w, side, inner) => `<xdr:${side}>${inner
        .replace(/<xdr:col>(\d+)<\/xdr:col>/, (_: string, n: string) => `<xdr:col>${moveLine(Number(n), false, moves, true)}</xdr:col>`)
        .replace(/<xdr:row>(\d+)<\/xdr:row>/, (_: string, n: string) => `<xdr:row>${moveLine(Number(n), true, moves, true)}</xdr:row>`)}</xdr:${side}>`);
    } else if (ofType(r, 'comments')) {
      x = x.replace(/<comment\b[^>]*?\sref="([^"]*)"[\s\S]*?<\/comment>/g, (w, ref) => { const n = followRef(ref, all); return n ? w.replace(`ref="${ref}"`, () => `ref="${n}"`) : ''; });
    } else if (ofType(r, 'threadedComment')) {
      x = x.replace(/<threadedComment\b[^>]*?\sref="([^"]*)"[\s\S]*?<\/threadedComment>/g, (w, ref) => { const n = followRef(ref, all); return n ? w.replace(`ref="${ref}"`, () => `ref="${n}"`) : ''; });
    } else if (ofType(r, 'vmlDrawing')) {
      // a note's box: its cell (Row, Column) and its corners (Anchor: column, offset, row, offset, twice)
      x = x.replace(/<([\w-]+:)?shape\b[\s\S]*?<\/\1shape>/g, shape => {
        const row = /<([\w-]+:)?Row>(\d+)<\/\1Row>/.exec(shape), col = /<([\w-]+:)?Column>(\d+)<\/\1Column>/.exec(shape);
        if (!row || !col) return shape;
        const to = moveCell(Number(row[2]), Number(col[2]), all);
        if (!to) return '';
        const [nr, nc] = to, moves = lineMoves(all), sorted = nr - moveLine(Number(row[2]), true, moves), across = nc - moveLine(Number(col[2]), false, moves);
        return shape.replace(row[0], () => `<${row[1] ?? ''}Row>${nr}</${row[1] ?? ''}Row>`).replace(col[0], () => `<${col[1] ?? ''}Column>${nc}</${col[1] ?? ''}Column>`)
          .replace(/(<([\w-]+:)?Anchor>)([^<]*)(<\/\2Anchor>)/, (_w, open: string, _p, a: string, close: string) => `${open}${a.split(',').map((v, i) => (i % 2 ? v : String(Math.max(0, moveLine(Number(v.trim()), i % 4 === 2, moves, true) + (i % 4 === 2 ? sorted : across))))).join(', ')}${close}`);
      });
    } else if (ofType(r, 'pivotTable')) {
      x = x.replace(/(<location\b[^>]*\sref=")([^"]*)(")/, (w, a, ref, b) => { const n = moveRef(ref, lineMoves(all)); return n ? `${a}${n}${b}` : w; });
    } else continue;
    set(out, part, x);
  }
  void ch; void home;
}

/** A cell of the new file (written in the 1900 date system) for a workbook in the 1904 one: a date (a number formatted
 *  as a date, typed or a formula's saved answer, as readXlsx moved the dates it reads) goes back 1462 days. So does
 *  the answer of a formula that is a date by what it works out (`dated`: DATE, TODAY, EDATE, a date plus days) in a
 *  cell left General. */
function to1904(c: string, sh: Sheet, dated?: (r: number, c: number) => boolean): string {
  if (/^<c\b[^>]*\st="(?!n")/.test(c)) return c;
  const ref = parseRef(attr(c, 'r') ?? '');
  if (!ref) return c;
  const fmt = sh.styles.get(key(ref.r, ref.c))?.fmt;
  if (fmt !== 'date' && !(/<f\b/.test(c) && (!fmt || fmt === 'general') && dated?.(ref.r, ref.c))) return c;
  return c.replace(/<v>([^<]*)<\/v>/, (w, v) => { const n = Number(v); return v.trim() && Number.isFinite(n) && n >= 1462 ? `<v>${n - 1462}</v>` : w; });
}

/** One sheet: unchanged cells keep their original XML, everything else in the sheet (merged cells, conditional
 *  formatting, validation, drawings, tables, page setup) stays; changed and new cells come from the new file. */
/** A formula cell kept as the original had it, with its saved answer (<v>, which programs that do not work formulas
 *  out show) as the new file has it, when that differs: a cell it depends on was changed here. Without an answer in
 *  the new file, or with the same one, the cell as it was; and so too when the new answer is an error where the saved
 *  one was not and PDFBrick gets an error for the file as it was too (`unknown`: a formula it cannot work out, such as
 *  CELL or an add-in's, would otherwise lose Excel's answer). An error the change made, such as a 0 to divide by, is
 *  the answer now.
 *  A formula PDFBrick works out only approximately (a statistical distribution, BESSELJ) keeps Excel's answer while
 *  the new one is that answer to about eight digits: no cell it depends on changed, and Excel's is the exact one. */
const ANSWER = /<v\b[^>]*?\/>|<v\b[^>]*>([^<]*)<\/v>/;
function newAnswer(o: string, f: string | undefined, rough: boolean, unknown: () => boolean): string {
  if (!f || !/<f\b/.test(o) || /^<c\b[^>]*\scm="/.test(o)) return o;
  const fv = /<v\b[^>]*>([^<]*)<\/v>/.exec(f), head = /^<c\b[^>]*>/.exec(o)?.[0];
  if (!fv || !head || head.endsWith('/>')) return o;
  /* (an empty answer may be written <v/>, one with spaces at its ends <v xml:space="preserve">) */
  const om = ANSWER.exec(o), ov = om && [om[0], om[1] ?? ''], ft = attr(/^<c\b[^>]*>/.exec(f)?.[0] ?? '', 't') ?? 'n', ot = attr(head, 't') ?? 'n';
  if (ft === 'e' && ot !== 'e' && unknown()) return o;
  const near = ft === 'n' && !!ov?.[1].trim() && Number.isFinite(Number(ov[1])) && Math.abs(Number(ov?.[1]) - Number(fv[1])) <= (rough ? 1e-6 : 1e-9) * Math.max(1, Math.abs(Number(fv[1])));
  /* (text compared as it reads: &apos; and ' are the same answer) */
  if (ov && ft === ot && (ov[1] === fv[1] || unesc(ov[1]) === unesc(fv[1]) || near)) return o;
  const h = ft === ot ? head : /\st="[^"]*"/.test(head) ? head.replace(/\st="[^"]*"/, () => ft === 'n' ? '' : ` t="${ft}"`) : head.replace(/>$/, () => ` t="${ft}">`);
  const rest = o.slice(head.length);
  return h + (ov ? rest.replace(ov[0], () => fv[0]) : rest.replace(/(<f\b[^>]*\/>|<\/f>)/, m => `${m}${fv[0]}`));
}
function mergeSheet(oXml: string, fXml: string, before: Sheet, now: Sheet, restyle: (c: string) => string, ch: Changes, cfChanged = false, answers = true, unknown: (r: number, c: number) => boolean = () => true): string {
  const moves = lineMoves(now.moves), home = now.name;
  const O = cellsOf(oXml), F = cellsOf(fXml);
  const SHARED = /<f\b(?=[^>]*\bt="shared")[^>]*\bsi="(\d+)"/;
  // the original's cells where they are now (after rows and columns inserted or removed), and what they held
  const was = new Map<string, string>(), wasStyle = new Map<string, unknown>(), origAt = new Map<string, [number, number]>();
  const groups = new Map<string, string[]>(), masters = new Map<string, { text: string; r: number; c: number }>(), broken = new Set<string>();
  for (const [k, c] of O.cells) {
    const r = moveLine(c.row - 1, true, moves), col = moveLine(c.col, false, moves), si = SHARED.exec(c.xml)?.[1];
    if (si !== undefined) { const m = /<f\b[^>]*\bref="[^"]*"[^>]*>([^<]+)<\/f>/.exec(c.xml); if (m) masters.set(si, { text: unesc(m[1]), r: c.row - 1, c: c.col }); }
    if (r < 0 || col < 0) { if (si !== undefined) broken.add(si); continue; }
    const nk = `${r},${col}`;
    if (nk !== k && si !== undefined) broken.add(si);
    let x = nk === k ? c.xml : c.xml.replace(/\sr="[A-Z]+\d+"/, () => ` r="${colName(col)}${r + 1}"`);
    // a formula kept as it was (one PDFBrick shows only the value of) follows moved cells and renamed sheets
    if (ch.any && si === undefined) x = x.replace(/(<f\b(?:(?!\sref=)[^>])*)(?:\sref="([^"]*)")?([^>]*>)([^<]*)(<\/f>)/, (_w, a, ref, b, f, e) => `${a}${ref ? ` ref="${moveRef(ref, moves) || ref}"` : ''}${b}${fixXml(f, home, ch)}${e}`);
    was.set(nk, x); origAt.set(nk, [c.row - 1, c.col]);
    if (si !== undefined) { const g = groups.get(si); if (g) g.push(nk); else groups.set(si, [nk]); }
  }
  const before2 = new Map<string, string>();
  for (const [k, v] of before.cells) { const [r, c] = k.split(',').map(Number), nr = moveLine(r, true, moves), nc = moveLine(c, false, moves); if (nr >= 0 && nc >= 0) before2.set(`${nr},${nc}`, v); }
  for (const [k, v] of before.styles) { const [r, c] = k.split(',').map(Number), nr = moveLine(r, true, moves), nc = moveLine(c, false, moves); if (nr >= 0 && nc >= 0) wasStyle.set(`${nr},${nc}`, v); }
  const siOf = (k: string) => { const x = was.get(k); return x ? SHARED.exec(x)?.[1] : undefined; };
  // a cell whose value changed here but not its style keeps the original's style: what PDFBrick reads of a style is
  // less than Excel's (a turn of the text, its vertical place, wrapping), and the new file's has only what it read.
  // Not when the new value gave the cell a number format of its own (50% typed in a General cell is a percentage)
  const ownStyle = (k: string, x: string) => {
    const o = was.get(k);
    if (o === undefined || stable(wasStyle.get(k)) !== stable(now.styles.get(k)) || typedLook(now, k) || (datedIn(now, k) && !/^<c\b[^>]*?\ss="/.test(o))) return x;
    const s = /^<c\b[^>]*?\ss="(\d+)"/.exec(o)?.[1], open = /^<c\b[^>]*?(?=\/?>)/.exec(x)?.[0];
    if (open === undefined) return x;
    const bare = open.replace(/\ss="\d+"/, '');
    const put = s === undefined ? bare : /\sr="[^"]*"/.test(bare) ? bare.replace(/(\sr="[^"]*")/, `$1 s="${s}"`) : bare.replace(/^<c\b/, () => `<c s="${s}"`);
    return put + x.slice(open.length);
  };
  /* a formula PDFBrick cannot work out (REGEXEXTRACT, GROUPBY) that was only moved, or its references with it, keeps
     Excel's answer */
  const kept = (k: string): boolean => {
    const o = was.get(k), f = F.cells.get(k)?.xml, b = before2.get(k), at = origAt.get(k), error = /^<c\b[^>]*\st="e"/;
    if (!o || !f || !at || !b?.startsWith('=') || !error.test(f) || error.test(o)) return false;
    return (sameAt.has(k) || (siOf(k) === undefined && `=${fixRefs(b.slice(1), home, ch)}` === now.cells.get(k))) && unknown(...at);
  };
  const pick = new Map<string, string>(), sameAt = new Set<string>();
  for (const k of new Set([...was.keys(), ...F.cells.keys(), ...now.cells.keys(), ...before2.keys()])) {
    const same = (before2.get(k) ?? '') === (now.cells.get(k) ?? '') && stable(wasStyle.get(k)) === stable(now.styles.get(k));
    if (same) sameAt.add(k);
    if (same && was.has(k)) { const fc = F.cells.get(k)?.xml; pick.set(k, answers ? newAnswer(was.get(k)!, fc && restyle(fc), inexactFormula(now.cells.get(k) ?? ''), () => unknown(...origAt.get(k)!)) : was.get(k)!); continue; }
    if (same && !F.cells.has(k)) continue;
    if (kept(k)) { pick.set(k, was.get(k)!); continue; }
    const si = siOf(k); if (si !== undefined) broken.add(si);
    const f = F.cells.get(k); if (f) pick.set(k, ownStyle(k, restyle(f.xml))); else pick.delete(k);
  }
  // a spilled answer (a dynamic array) in the original: the cells it filled were its answer then, not cells of their
  // own. Its cell and its block are written as the new file has them (its answer now); what the new file leaves out
  // there is dropped, so no old value is left behind as if typed
  for (const [, c] of O.cells) {
    const m = /<f\b(?=[^>]*\bt="array")[^>]*\bref="([A-Z]+\d+)(?::([A-Z]+\d+))?"/.exec(c.xml);
    if (!m || !/^<c\b[^>]*\scm="/.test(c.xml)) continue;
    const a = parseRef(m[1]), b = parseRef(m[2] ?? m[1]); if (!a || !b) continue;
    const top = `${moveLine(a.r, true, moves)},${moveLine(a.c, false, moves)}`, whole = kept(top);
    for (let r = a.r; r <= Math.min(b.r, a.r + 1_000_000); r++) for (let cc = a.c; cc <= b.c; cc++) {
      const nr = moveLine(r, true, moves), nc = moveLine(cc, false, moves); if (nr < 0 || nc < 0) continue;
      const k = `${nr},${nc}`, f = F.cells.get(k);
      if (whole) { const o = was.get(k); if (o && (k === top || !now.cells.has(k))) pick.set(k, o); continue; }
      if (f) pick.set(k, restyle(f.xml)); else pick.delete(k);
    }
  }
  // a shared formula is one group: if one cell of it changed or moved, every cell of it is written out in full. A cell
  // PDFBrick has only the value of (a formula it does not work out, such as Table1[Price]*2) gets its formula from the
  // group's first cell, moved to its place, so it stays a formula
  for (const si of broken) for (const k of groups.get(si) ?? []) {
    const f = F.cells.get(k), m = masters.get(si), at = origAt.get(k);
    if (!f) { pick.delete(k); continue; }
    let x = ownStyle(k, restyle(f.xml));
    if (!/<f\b/.test(x) && sameAt.has(k) && m && at) {
      const text = fixRefs(shiftFormula(`=${m.text}`, at[0] - m.r, at[1] - m.c).slice(1), home, ch);
      x = /\/>$/.test(x) ? x.replace(/\s*\/>$/, () => `><f>${esc(text)}</f></c>`) : x.replace(/<c\b[^>]*>/, m => `${m}<f>${esc(text)}</f>`);
    }
    pick.set(k, x);
  }
  // rows keep their own settings (height, style), at their new numbers; hidden rows follow PDFBrick's
  const rowOpen = new Map<number, string>();
  for (const [rn, open] of O.rows) { const nr = moveLine(rn - 1, true, moves); if (nr >= 0) rowOpen.set(nr + 1, nr + 1 === rn ? open : open.replace(/\sr="\d+"/, ` r="${nr + 1}"`)); }
  const movedHidden = (before.hiddenRows ?? []).map(r => moveLine(r, true, moves)).filter(r => r >= 0).sort((a, b) => a - b);
  const hidChanged = stable(movedHidden) !== stable([...(now.hiddenRows ?? [])].sort((a, b) => a - b));
  const hid = new Set((now.hiddenRows ?? []).map(r => r + 1));
  /* the rows whose height was changed here */
  const wasTall = new Map((before.rowH ?? []).map(([r, h]) => [moveLine(r, true, moves), h])), isTall = new Map(now.rowH ?? []);
  const tall = new Map([...new Set([...wasTall.keys(), ...isTall.keys()])].filter(r => r >= 0 && wasTall.get(r) !== isTall.get(r)).map(r => [r + 1, isTall.get(r)]));
  const byRow = new Map<number, [number, string][]>();
  for (const [k, xml] of pick) { const i = k.indexOf(','), r = Number(k.slice(0, i)) + 1, c = Number(k.slice(i + 1)); const l = byRow.get(r); if (l) l.push([c, xml]); else byRow.set(r, [[c, xml]]); }
  const rowNums = [...new Set([...byRow.keys(), ...rowOpen.keys(), ...tall.keys(), ...(hidChanged ? hid : [])])].sort((a, b) => a - b);
  let maxR = 0, maxC = 0;
  const data = `<sheetData>${rowNums.map(r => {
    const list = (byRow.get(r) ?? []).sort((a, b) => a[0] - b[0]);
    if (list.length) { maxR = Math.max(maxR, r); maxC = Math.max(maxC, list[list.length - 1][0]); }
    let open = rowOpen.get(r) ?? F.rows.get(r) ?? `<row r="${r}">`;
    if (hidChanged) open = open.replace(/\shidden="[^"]*"/, '').replace(/>$/, hid.has(r) ? ' hidden="1">' : '>');
    if (tall.has(r)) { const h = tall.get(r); open = open.replace(/\s(?:ht|customHeight)="[^"]*"/g, '').replace(/>$/, h ? ` ht="${h}" customHeight="1">` : '>'); }
    // an empty row with nothing of its own (no height, style or hiding) is left out
    if (!list.length && !/\s(ht|s|hidden|customHeight|customFormat|outlineLevel)="/.test(open)) return '';
    return `${open}${list.map(x => x[1]).join('')}</row>`;
  }).join('')}</sheetData>`;
  let xml = O.block ? oXml.replace(O.block, () => data) : oXml.replace(/<\/worksheet>\s*$/, () => `${data}</worksheet>`);
  xml = moveSheetRanges(xml, now.moves ?? [], ch, home);
  // merged cells merged or unmerged in PDFBrick: the new file's list (the original's otherwise, moved above)
  const movedMerges = (before.merges ?? []).map(m => moveRef(m, moves)).filter(m => m.includes(':')).sort();
  if (stable(movedMerges) !== stable([...(now.merges ?? [])].sort())) xml = swapPart(xml, fXml, 'mergeCells');
  // an AutoFilter put on, taken off or filtered differently: the new file's
  const movedFilter = before.filter ? { ...before.filter, ref: moveRef(before.filter.ref, moves) } : undefined;
  if (stable(movedFilter ?? null) !== stable(now.filter ?? null)) xml = swapPart(xml, fXml, 'autoFilter');
  if (cfChanged) xml = mergeCf(xml, fXml, moves.reduce((r, m) => moveRules(r, m.row, m.at, m.d), before.cf ?? []), now.cf ?? []);
  // how it prints, changed here: only what was changed, in the original's own elements (its printer settings,
  // header and footer distances, copies… stay); an element the original lacks comes from the new file
  {
    const b = before.print ?? {}, n = now.print ?? {};
    const diff = (k: keyof NonNullable<Sheet['print']>) => stable(b[k] ?? null) !== stable(n[k] ?? null);
    const patch = (tag: string, attrs: Record<string, string | null>) => {
      /* a custom view's own print settings are set aside: the sheet's are the ones changed */
      const views = /<customSheetViews\b[\s\S]*?<\/customSheetViews>/.exec(xml)?.[0];
      if (views) xml = xml.replace(views, '\u0000CSV\u0000');
      const re = new RegExp(`<${tag}\\b[^>]*?/>|<${tag}\\b[^>]*>[\\s\\S]*?</${tag}>`);
      if (!re.test(xml)) { if (views) xml = xml.replace('\u0000CSV\u0000', () => views); xml = swapPart(xml, fXml, tag); return; }
      xml = xml.replace(re, el => {
        let open = /^<[^>]*?(?=\/?>)/.exec(el)![0];
        for (const [a, v] of Object.entries(attrs)) { open = open.replace(new RegExp(`\\s${a}="[^"]*"`), ''); if (v !== null) open += ` ${a}="${v}"`; }
        return el.replace(/^<[^>]*?(?=\/?>)/, () => open);
      });
      if (views) xml = xml.replace('\u0000CSV\u0000', () => views);
    };
    // page breaks and the header and footer: as they are now
    if (diff('breaks')) xml = swapPart(xml, fXml, 'rowBreaks');
    if (diff('colBreaks')) xml = swapPart(xml, fXml, 'colBreaks');
    if (diff('head') || diff('foot')) xml = swapPart(xml, fXml, 'headerFooter');
    if (diff('grid') || diff('center')) patch('printOptions', { gridLines: n.grid ? '1' : null, horizontalCentered: n.center ? '1' : null });
    if (diff('margins') && n.margins) patch('pageMargins', { left: String(n.margins[0]), right: String(n.margins[1]), top: String(n.margins[2]), bottom: String(n.margins[3]) });
    const PAPER_ID: Record<string, string> = { letter: '1', legal: '5', a3: '8', a4: '9' };
    const fit = n.fitW !== undefined || n.fitH !== undefined;
    if (diff('paper') || diff('land') || diff('scale') || diff('fitW') || diff('fitH')) {
      patch('pageSetup', { ...(diff('paper') ? { paperSize: n.paper ? PAPER_ID[n.paper] : null } : {}), ...(diff('land') ? { orientation: n.land ? 'landscape' : n.land === false ? 'portrait' : null } : {}),
        ...(diff('scale') || diff('fitW') || diff('fitH') ? { scale: !fit && n.scale ? String(Math.round(n.scale)) : null, fitToWidth: fit ? String(n.fitW ?? 1) : null, fitToHeight: fit ? String(n.fitH ?? 1) : null } : {}) });
      xml = xml.replace(/<pageSetUpPr\b([^>]*?)\/>/, (_w, a) => `<pageSetUpPr${a.replace(/\sfitToPage="[^"]*"/, '')}${fit ? ' fitToPage="1"' : ''}/>`);
      if (fit && !/<pageSetUpPr\b/.test(xml)) {
        if (/<sheetPr\b[^>]*\/>/.test(xml)) xml = xml.replace(/<sheetPr\b([^>]*)\/>/, '<sheetPr$1><pageSetUpPr fitToPage="1"/></sheetPr>');
        else if (/<sheetPr\b/.test(xml)) xml = xml.replace(/<\/sheetPr>/, '<pageSetUpPr fitToPage="1"/></sheetPr>');
        else xml = xml.replace(/(<worksheet\b[^>]*>)/, '$1<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>');
      }
    }
  }
  // protection taken off here (or put back): as it is now
  if (!before.protect?.off !== !now.protect?.off || !before.protect !== !now.protect) xml = swapPart(xml, fXml, 'sheetProtection');
  // data validation changed here: the new file's list
  if (stable(moves.reduce((v, m) => moveRules(v, m.row, m.at, m.d), before.valid ?? [])) !== stable(now.valid ?? [])) xml = swapPart(xml, fXml, 'dataValidations');
  // the used range
  const dim = maxR ? `<dimension ref="A1${maxR > 1 || maxC > 0 ? `:${colName(maxC)}${maxR}` : ''}"/>` : '<dimension ref="A1"/>';
  // (one written A1:A1 and A1 are the same range: the original's is kept)
  const span = (x: string) => { const r = /ref="([^"]*)"/.exec(x)?.[1] ?? ''; return r.includes(':') ? r : `${r}:${r}`; };
  xml = xml.replace(/<dimension\b[^>]*\/>/, d0 => (span(d0) === span(dim) ? d0 : dim));
  xml = mergeCols(xml, before, now, moves);
  // freezing panes changes only the pane: the view's other settings (right to left, gridlines, zoom) stay
  if (stable(before.split) !== stable(now.split) || !!before.freeze !== !!now.freeze) {
    const pane = /<pane\b[^>]*\/>/.exec(fXml)?.[0] ?? '';
    xml = xml.replace(/(<sheetView\b[^>]*?)(\/>|>([\s\S]*?)<\/sheetView>)/, (_w, open, _e, inner = '') => {
      const rest = (inner as string).replace(/<pane\b[^>]*\/>/g, '').replace(/<selection\b[^>]*\bpane="[^"]*"[^>]*\/>/g, '');
      return `${open}>${pane}${rest}</sheetView>`;
    });
  }
  // sparklines added or taken away here replace the sheet's own
  if (stable(before.sparks ?? []) !== stable(now.sparks ?? [])) xml = replaceSparks(xml, sparksExt(now.sparks, now.name));
  return xml;
}

/* what may follow sheetData in a worksheet, in the schema's order */
const SHEET_ORDER = ['sheetCalcPr', 'sheetProtection', 'protectedRanges', 'scenarios', 'autoFilter', 'sortState', 'dataConsolidate', 'customSheetViews', 'mergeCells', 'phoneticPr', 'conditionalFormatting', 'dataValidations', 'hyperlinks', 'printOptions', 'pageMargins', 'pageSetup', 'headerFooter', 'rowBreaks', 'colBreaks', 'customProperties', 'cellWatches', 'ignoredErrors', 'smartTags', 'drawing', 'legacyDrawing', 'legacyDrawingHF', 'drawingHF', 'picture', 'oleObjects', 'controls', 'webPublishItems', 'tableParts', 'extLst'];
/** A sheet's element of one kind (every one of them, as conditional formatting has several) replaced by the new
 *  file's, or put in the schema's place when the original had none, or taken out when the new file has none. */
function swapPart(xml: string, fXml: string, tag: string): string {
  // (a custom view keeps its own filter: it is set aside while the sheet's is swapped)
  const views = /<customSheetViews\b[\s\S]*?<\/customSheetViews>/.exec(xml)?.[0];
  if (views) return swapPart(xml.replace(views, '\u0000CSV\u0000'), fXml, tag).replace('\u0000CSV\u0000', () => views);
  const re = new RegExp(`<${tag}\\b(?:[^>]*?\\/>|[^>]*>[\\s\\S]*?<\\/${tag}>)`, 'g');
  const made = (fXml.match(re) ?? []).join('');
  const at = xml.search(re);
  if (at >= 0) { const rest = xml.replace(re, ''); return `${rest.slice(0, at)}${made}${rest.slice(at)}`; }
  if (!made) return xml;
  const after = SHEET_ORDER.slice(SHEET_ORDER.indexOf(tag) + 1);
  const end = /<\/sheetData>|<sheetData\b[^>]*\/>/.exec(xml), from = end ? end.index + end[0].length : 0;
  const tail = xml.slice(from), k = tail.search(new RegExp(`<(?:${after.join('|')})\\b|<\\/worksheet>`));
  return k < 0 ? xml : `${xml.slice(0, from + k)}${made}${xml.slice(from + k)}`;
}

/** Tables made here, laid into the original: each its own part (under a name and number not taken), linked from
 *  the sheet and listed in its tableParts. */
function tablesInto(out: Parts, F: Parts, part: string, fresh: string, sheet: Sheet, ct: string): string {
  const fRels = rels(txt(F, relsOf(fresh))), fSheet = txt(F, fresh);
  const fIds = [...fSheet.matchAll(/<tablePart\b[^>]*r:id="([^"]+)"/g)].map(m => m[1]);
  const taken = new Set(Object.keys(out).map(n => n.toLowerCase()));
  let topId = Math.max(0, ...Object.keys(out).filter(n => /^xl\/tables\/[^/]+\.xml$/i.test(n)).map(n => Number(/<table\b[^>]*?\sid="(\d+)"/.exec(txt(out, n))?.[1]) || 0));
  const sRels = rels(txt(out, relsOf(part))), sids = new Set(sRels.map(r => r.id)), add: string[] = [], overrides: [string, string][] = [];
  (sheet.tables ?? []).forEach((tb, k) => {
    if (tb.part) return;
    const rel = fRels.find(r => r.id === fIds[k]); if (!rel) return;
    const src = resolve(fresh, rel.target);
    let name: string, n = 0; do name = `xl/tables/tablePB${++n}.xml`; while (taken.has(name.toLowerCase())); taken.add(name.toLowerCase());
    set(out, name, txt(F, src).replace(/(<table\b[^>]*?\sid=")\d+"/, `$1${++topId}"`));
    overrides.push([name, 'application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml']);
    let id: string, m = 0; do id = `rIdPBt${++m}`; while (sids.has(id)); sids.add(id);
    sRels.push({ id, type: `${R_NS}/table`, target: relative(part, name), xml: relXml(id, `${R_NS}/table`, relative(part, name)) });
    add.push(`<tablePart r:id="${id}"/>`);
  });
  if (!add.length) return ct;
  set(out, relsOf(part), relsXml(sRels));
  let sx = txt(out, part);
  const rootR = /<(?:[\w-]+:)?worksheet\b[^>]*\sxmlns:r=/.test(sx) ? '' : ` xmlns:r="${R_NS}"`;
  const list = add.map(x => (rootR ? x.replace('<tablePart ', () => `<tablePart${rootR} `) : x)).join('');
  if (/<tableParts\b/.test(sx)) sx = sx.replace(/<tableParts\b[^>]*?(?:\/>|>([\s\S]*?)<\/tableParts>)/, (_w, inner = '') => { const all = `${inner}${list}`; return `<tableParts count="${(all.match(/<tablePart\b/g) ?? []).length}">${all}</tableParts>`; });
  else { const at = sx.search(/<extLst\b|<\/worksheet>/); sx = `${sx.slice(0, at)}<tableParts count="${add.length}">${list}</tableParts>${sx.slice(at)}`; }
  set(out, part, sx);
  return addTypes(ct, overrides, []);
}

/** Conditional formatting made or changed here: the new file's rules first; the original's rules of kinds PDFBrick does
 *  not draw (icon sets, dates) stay after them. */
function mergeCf(xml: string, fXml: string, was: CfRule[] = [], now: CfRule[] = []): string {
  const KN = /^(cellIs|containsText|notContainsText|beginsWith|endsWith|duplicateValues|uniqueValues|top10|aboveAverage|expression|colorScale|dataBar|containsBlanks|notContainsBlanks)$/;
  const RULE = /<(?:[\w-]+:)?cfRule\b(?:[^>]*\/>|[^>]*>[\s\S]*?<\/(?:[\w-]+:)?cfRule>)/g;
  const blocks = fXml.match(/<conditionalFormatting\b[^>]*>[\s\S]*?<\/conditionalFormatting>/g) ?? [];
  // the original's rules of the kinds read, in Excel's order (as they were read): a rule still the same here keeps its
  // own XML (data bar lengths, a look's borders and number format, theme colours…)
  const orig: string[] = [];
  for (const b of xml.match(/<conditionalFormatting\b[^>]*>[\s\S]*?<\/conditionalFormatting>/g) ?? []) for (const r of b.match(RULE) ?? []) if (KN.test(attr(r, 'type') ?? '')) orig.push(r);
  orig.sort((a, b) => (Number(attr(a, 'priority')) || 0) - (Number(attr(b, 'priority')) || 0));
  const pairable = orig.length === was.length, usedO = new Set<number>();
  let p = 0;
  const made = now.map((rule, i) => {
    const j = pairable ? was.findIndex((w, k) => !usedO.has(k) && stable(w) === stable(rule)) : -1;
    if (j >= 0) { usedO.add(j); return `<conditionalFormatting sqref="${rule.ref}">${orig[j].replace(/\spriority="\d+"/, ` priority="${++p}"`)}</conditionalFormatting>`; }
    const fresh = blocks[i] ?? '';
    return fresh.replace(/\spriority="\d+"/, ` priority="${++p}"`);
  });
  const fresh = made.join('');
  const kept: string[] = []; let first = -1;
  xml = xml.replace(/<conditionalFormatting\b[^>]*>[\s\S]*?<\/conditionalFormatting>/g, (block, at: number) => {
    if (first < 0) first = at;
    const open = /^<conditionalFormatting\b[^>]*>/.exec(block)![0];
    const rules = (block.match(RULE) ?? []).filter(r => !KN.test(attr(r, 'type') ?? '')).map(r => r.replace(/\spriority="\d+"/, ` priority="${++p}"`));
    if (rules.length) kept.push(`${open}${rules.join('')}</conditionalFormatting>`);
    return '';
  });
  const all = fresh + kept.join('');
  if (first >= 0) return `${xml.slice(0, first)}${all}${xml.slice(first)}`;
  return all ? swapPart(xml, all, 'conditionalFormatting') : xml;
}

/** Column widths and hidden columns: the original's <col> entries (with their styles, outline levels) kept, moved
 *  with inserted or removed columns, and changed only where PDFBrick changed them. */
function mergeCols(xml: string, before: Sheet, now: Sheet, moves: LineMove[]): string {
  const colMoves = moves.filter(m => !m.row);
  const bw = new Map<number, number>(), bh = new Set<number>();
  for (const [c, w] of before.colW) { const n = moveLine(c, false, colMoves); if (n >= 0) bw.set(n, w); }
  for (const c of before.hiddenCols ?? []) { const n = moveLine(c, false, colMoves); if (n >= 0) bh.add(n); }
  const nh = new Set(now.hiddenCols ?? []);
  const changed = new Set<number>();
  for (const c of new Set([...bw.keys(), ...now.colW.keys()])) if (bw.get(c) !== now.colW.get(c)) changed.add(c);
  for (const c of new Set([...bh, ...nh])) if (bh.has(c) !== nh.has(c)) changed.add(c);
  if (!colMoves.length && !changed.size) return xml;
  const block = /<cols\b[^>]*>[\s\S]*?<\/cols>/.exec(xml)?.[0];
  // ranges [min, max] (0-based) with the rest of their attributes
  let ranges = [...(block ?? '').matchAll(/<col\b[^>]*\/>/g)].map(m => ({ lo: Number(attr(m[0], 'min')) - 1, hi: Number(attr(m[0], 'max')) - 1, rest: m[0].replace(/^<col\b|\/>$/g, '').replace(/\s(min|max)="[^"]*"/g, '') })).filter(r => r.lo >= 0 && r.hi >= r.lo);
  ranges = ranges.flatMap(r => { const s = moveSpan(r.lo, r.hi, false, colMoves); return s ? [{ ...r, lo: s[0], hi: s[1] }] : []; });
  const widthXml = (px: number) => `${Math.max(2, (px - 5) / 7).toFixed(2)}`;
  for (const c of [...changed].sort((a, b) => a - b)) {
    // the column on its own, split out of the range it was in
    const at = ranges.findIndex(r => r.lo <= c && c <= r.hi);
    let rest = at >= 0 ? ranges[at].rest : '';
    if (at >= 0) { const r = ranges[at]; ranges.splice(at, 1, ...(r.lo < c ? [{ ...r, hi: c - 1 }] : []), ...(c < r.hi ? [{ ...r, lo: c + 1 }] : [])); }
    const w = now.colW.get(c);
    rest = rest.replace(/\s(width|customWidth|hidden)="[^"]*"/g, '');
    if (w !== undefined) rest += ` width="${widthXml(w)}" customWidth="1"`;
    else if (at < 0 && !nh.has(c)) continue;
    else if (!/\swidth=/.test(rest)) rest += ' width="9.14"';
    if (nh.has(c)) rest += ' hidden="1"';
    ranges.push({ lo: c, hi: c, rest });
  }
  ranges.sort((a, b) => a.lo - b.lo);
  const made = ranges.length ? `<cols>${ranges.map(r => `<col min="${r.lo + 1}" max="${r.hi + 1}"${r.rest}/>`).join('')}</cols>` : '';
  if (block) return xml.replace(block, () => made);
  return made ? xml.replace(/<sheetData\b/, () => `${made}<sheetData`) : xml;
}

/** A table after rows and columns moved and its header cells changed: its range, a column for each of its columns
 *  (added or taken out with columns inserted or removed inside it), and column names that match the header cells and
 *  are all different (Excel repairs a table where they are not). A table whose cells were all removed goes. */
function fixTables(out: Parts, sheetPart: string, sheet: Sheet, moves: LineMove[], before?: Sheet) {
  const sheetRels = rels(txt(out, relsOf(sheetPart)));
  for (const r of sheetRels) {
    if (!ofType(r, 'table')) continue;
    const part = resolve(sheetPart, r.target); let t = txt(out, part); if (!t) continue;
    const ref = /<table\b[^>]*?\sref="([^"]*)"/.exec(t)?.[1]; if (!ref) continue;
    // the table as Sheets has it now (by its part): taken off here, it goes; its cells and totals as they are now
    // (a table Sheets never read, such as one it could not take in, stays as the file has it)
    const mt = sheet.tables ? sheet.tables.find(x => x.part === part) : undefined, known = !!before?.tables?.some(x => x.part === part);
    const nref = known && !mt ? '' : mt?.ref ?? moveRef(ref, moves);
    if (!nref) {
      // the table's cells are gone: so is the table
      delete out[part];
      set(out, relsOf(sheetPart), relsXml(rels(txt(out, relsOf(sheetPart))).filter(x => x.id !== r.id)));
      let sx = txt(out, sheetPart).replace(new RegExp(`<tablePart\\b[^>]*r:id="${r.id}"[^>]*/>`), '');
      sx = sx.replace(/<tableParts\b[^>]*>([\s\S]*?)<\/tableParts>/, (w, inner) => { const n = (inner.match(/<tablePart\b/g) ?? []).length; return n ? w.replace(/\scount="\d+"/, () => ` count="${n}"`) : ''; });
      set(out, sheetPart, sx);
      set(out, '[Content_Types].xml', dropType(txt(out, '[Content_Types].xml'), part));
      continue;
    }
    const o = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(ref), n = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(nref); if (!o || !n) continue;
    if (mt && known) {
      // a total row and the banding as set here
      if (!!mt.totals !== /<table\b[^>]*\stotalsRowCount="[1-9]/.test(t)) t = t.replace(/\stotalsRow(Count|Shown)="[^"]*"/g, '').replace(/<table\b/, mt.totals ? '<table totalsRowCount="1"' : '<table totalsRowShown="0"');
      if (mt.style && attr(/<tableStyleInfo\b[^>]*>/.exec(t)?.[0] ?? '', 'name') !== mt.style) t = t.replace(/(<tableStyleInfo\b[^>]*\sname=")[^"]*"/, (_w, a) => `${a}${esc(mt.style!)}"`);
      const striped = !/<tableStyleInfo\b[^>]*\sshowRowStripes="(0|false)"/.test(t);
      if (striped !== (mt.stripes !== false)) {
        // set on the style info as it stands, or added there when the file left it out (read as on)
        const on = mt.stripes === false ? 0 : 1;
        t = /<tableStyleInfo\b[^>]*\sshowRowStripes="/.test(t) ? t.replace(/(<tableStyleInfo\b[^>]*\sshowRowStripes=")[^"]*"/, `$1${on}"`)
          : /<tableStyleInfo\b/.test(t) ? t.replace(/<tableStyleInfo\b/, () => `<tableStyleInfo showRowStripes="${on}"`)
          : t.replace(/(<extLst\b[\s\S]*)?<\/table>\s*$/, w => `<tableStyleInfo showRowStripes="${on}"/>${w}`);
      }
    }
    t = t.replace(/(<(?:table|autoFilter|sortState)\b[^>]*?\sref=")([^"]*)"/g, (w, a, x) => { const m = moveRef(x, moves); return m ? `${a}${m}"` : w; });
    if (mt && mt.ref !== moveRef(ref, moves)) {
      // made bigger or smaller here: its cells, and its filter's (the total row left out)
      const b = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(mt.ref)!;
      t = t.replace(/(<table\b[^>]*?\sref=")[^"]*"/, `$1${mt.ref}"`).replace(/(<autoFilter\b[^>]*?\sref=")[^"]*"/, `$1${b[1]}${b[2]}:${b[3]}${Number(b[4]) - (mt.totals ? 1 : 0)}"`);
    }
    const oc0 = colNum(o[1]), nc0 = colNum(n[1]), nc1 = colNum(n[3]);
    const cols = [...t.matchAll(/<tableColumn\b[^>]*?(?:\/>|>[\s\S]*?<\/tableColumn>)/g)].map(m => m[0]);
    let maxId = Math.max(0, ...cols.map(c => Number(attr(c, 'id')) || 0));
    const at = new Map<number, string>();
    cols.forEach((c, i) => { const to = moveLine(oc0 + i, false, moves); if (to >= nc0 && to <= nc1) at.set(to, c); });
    const header = /\sheaderRowCount="0"/.test(t) ? -1 : Number(n[2]) - 1, used = new Set<string>();
    const list: string[] = [];
    for (let c = nc0; c <= nc1; c++) {
      let col = at.get(c) ?? `<tableColumn id="${++maxId}" name="Column${c - nc0 + 1}"/>`;
      const v = header >= 0 ? sheet.cells.get(key(header, c)) : undefined;
      let name = v !== undefined && v.trim() && !v.startsWith('=') ? v.trim() : attr(col, 'name') ?? `Column${c - nc0 + 1}`;
      // every column's name its own (Excel adds a number to a repeated one)
      for (let k = 2; used.has(name.toLowerCase()); k++) name = `${name.replace(/\d+$/, '')}${k}`;
      used.add(name.toLowerCase());
      col = col.replace(/\sname="[^"]*"/, () => ` name="${esc(name)}"`);
      list.push(col);
    }
    t = t.replace(/<tableColumns\b[^>]*>[\s\S]*?<\/tableColumns>/, () => `<tableColumns count="${list.length}">${list.join('')}</tableColumns>`);
    set(out, part, t);
  }
}

// ================================================================ PowerPoint
/** The new PowerPoint file (from slidesToPptx, a slide per page) laid into the original one. A slide not changed here
 *  stays the original's own part, exactly (its animations, sounds, charts and all); a changed one keeps its layout,
 *  background, transition and speaker-notes part, gets the new shapes, and keeps the original objects PDFBrick does
 *  not read (charts, SmartArt, video, sound, embedded objects) where they were; its animations stay, less the steps
 *  of shapes deleted here. A new slide uses the original's blank layout. Slides taken out here
 *  leave the file, with their notes. Masters, layouts, the theme and everything else stay. */
export function mergePptx(original: Uint8Array, fresh: Uint8Array, pages: { slide?: string; changed: boolean; /** what of its show was changed here, and its rehearsed time */ show?: { builds?: boolean; transition?: boolean; secs?: number }; section?: string; /** words of its SmartArt changed here: the drawing part, the shape's model id and its paragraphs */ smart?: { part: string; id: string; lines: string[] }[]; /** the slide's charts read as ones that can be changed: box (pt) where PowerPoint's own is kept, none when it leaves */ charts?: { part: string; box?: [number, number, number, number] }[] }[], theme?: { head: string; body: string; accent: string }, masters: { src: string; paras: string }[] = [], /** animation steps that went with their shapes, added to */ told?: { lost: number }): Uint8Array {
  const O = safeUnzip(original), F = safeUnzip(fresh);
  const top = rels(txt(O, '_rels/.rels')).find(r => ofType(r, 'officeDocument'));
  const presPart = top ? resolve('', top.target) : 'ppt/presentation.xml';
  if (!O[presPart] || !F['ppt/presentation.xml']) return fresh;
  const out: Parts = { ...O };
  let ct = txt(O, '[Content_Types].xml');
  const pRelsPart = relsOf(presPart), pRels = rels(txt(O, pRelsPart)), keptRels = [...pRels];
  let pres = txt(O, presPart);
  const prefix = /<([\w-]+:)?presentation\b/.exec(pres)?.[1] ?? '';
  /* the prefix the file gives the relationships namespace (r: almost always) */
  const rp = new RegExp(`\\sxmlns:([\\w.-]+)="${R_NS.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}"`).exec(/<(?:[\w-]+:)?presentation\b[^>]*>/.exec(pres)?.[0] ?? '')?.[1] ?? 'r';
  /* the slides in order: sldIdLst's own (a section list names them too, by id only) */
  const sldList = /<((?:[\w-]+:)?)sldIdLst\b[^>]*>([\s\S]*?)<\/\1sldIdLst>/.exec(pres)?.[2] ?? '';
  const sldIds = [...sldList.matchAll(/<(?:[\w-]+:)?sldId\b[^>]*\/>/g)].map(m => ({ xml: m[0], rid: attr(m[0], `${rp}:id`) ?? '', id: Number(attr(m[0], 'id')) || 0 }));
  const partOf = (rid: string) => { const r = pRels.find(x => x.id === rid); return r ? resolve(presPart, r.target) : ''; };
  const origSlides = new Map(sldIds.map(s => [partOf(s.rid), s]).filter(([p]) => !!p && !!O[p as string]) as [string, typeof sldIds[number]][]);
  const taken = new Set(Object.keys(out).map(n => n.toLowerCase()));
  const free = (base: string, ext: string) => { let n = 0, name: string; do name = `${base}PB${++n}.${ext}`; while (taken.has(name.toLowerCase())); taken.add(name.toLowerCase()); return name; };
  const ridTaken = new Set(pRels.map(r => r.id));
  const newRid = () => { let n = 0, id: string; do id = `rIdPB${++n}`; while (ridTaken.has(id)); ridTaken.add(id); return id; };
  let maxId = Math.max(255, ...sldIds.map(s => s.id));
  // the layout a new slide uses: the original's blank one, else the one its first slide uses
  const layouts = Object.keys(O).filter(n => /^ppt\/slideLayouts\/[^/]+\.xml$/i.test(n));
  const firstLayout = [...origSlides.keys()].map(p => rels(txt(O, relsOf(p))).find(r => ofType(r, 'slideLayout'))).find(Boolean);
  const blank = layouts.find(n => /<(?:[\w-]+:)?sldLayout\b[^>]*\stype="blank"/.test(txt(O, n))) ?? (firstLayout ? resolve([...origSlides.keys()][0], firstLayout.target) : layouts[0]);
  /* (a new slide with a title, or a title and text: the original's layout of that kind, when it has one) */
  const layoutFor = (fx: string) => { const want = /<p:ph type="ctrTitle"/.test(fx) ? 'title' : /<p:ph type="title"/.test(fx) ? (/<p:ph(?: type="body")? idx="1"/.test(fx) ? 'obj' : 'titleOnly') : ''; return (want && layouts.find(n => new RegExp(`<(?:[\\w-]+:)?sldLayout\\b[^>]*\\stype="${want}"`).test(txt(O, n)))) || blank; };
  let notesMaster = Object.keys(O).find(n => /^ppt\/notesMasters\/[^/]+\.xml$/i.test(n));
  /* a deck with no notes master gets the new file's (and its theme) when notes are added here, so they are kept */
  const needMaster = () => {
    if (notesMaster || !F['ppt/notesMasters/notesMaster1.xml']) return notesMaster;
    const nm = free('ppt/notesMasters/notesMaster', 'xml'), th = free('ppt/theme/theme', 'xml');
    out[nm] = F['ppt/notesMasters/notesMaster1.xml']; out[th] = F['ppt/theme/theme2.xml'] ?? F['ppt/theme/theme1.xml'];
    set(out, relsOf(nm), relsXml([{ id: 'rId1', type: `${R_NS}/theme`, target: relative(nm, th), xml: relXml('rId1', `${R_NS}/theme`, relative(nm, th)) }]));
    overrides.push([nm, 'application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml'], [th, 'application/vnd.openxmlformats-officedocument.theme+xml']);
    const rid = newRid(); keptRels.push({ id: rid, type: `${R_NS}/notesMaster`, target: relative(presPart, nm), xml: relXml(rid, `${R_NS}/notesMaster`, relative(presPart, nm)) });
    /* its place in the presentation: right after the slide masters */
    pres = pres.replace(/(<\/(?:[\w-]+:)?sldMasterIdLst>)/, m => `${m}<${prefix}notesMasterIdLst><${prefix}notesMasterId ${rp}:id="${rid}"/></${prefix}notesMasterIdLst>`);
    notesMaster = nm;
    return nm;
  };

  /* a picture the package already has, byte for byte (saving twice never adds a copy), and the pictures and media the
     changed slides no longer use (gone at the end, when nothing else points at them) */
  const sameMedia = (b: Uint8Array | undefined) => {
    if (!b) return undefined;
    return Object.keys(out).find(n => /^ppt\/media\/[^/]+$/i.test(n) && out[n].length === b.length && out[n].every((v, k) => v === b[k]));
  };
  const leftMedia = new Set<string>();
  // first: where each page's slide goes (its original part, or a new one), so jumps between slides find them
  const used = new Set<string>();
  /* a slide shown twice (a copy made here) is a new part made from the original: its layout, background and the
     objects PDFBrick keeps come along (its notes and comments stay the first one's) */
  const plan = pages.map(pg => {
    const known = !!pg.slide && origSlides.has(pg.slide), o = known && !used.has(pg.slide!) ? pg.slide : undefined;
    if (o) used.add(o);
    return { orig: o, from: o ?? (known ? pg.slide : undefined), part: o ?? free('ppt/slides/slide', 'xml'), keep: !!o && !pg.changed };
  });
  const order: string[] = [], overrides: [string, string][] = [], added: { id: number; after: number }[] = [];
  const SLIDE_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml';
  /** A slide's speaker notes: the original's notes part with its words as they are now, or the new file's when it
   *  had none (its relationships, `finalRels`, gain the new part). */
  const notesOf = (part: string, fPart: string, fRels: Rel[], finalRels: Rel[], take: () => string) => {
    // speaker notes: the original's notes part with its words as they are now, or the new file's when it had none
    const fNotes = fRels.find(r => ofType(r, 'notesSlide')), oNotes = finalRels.find(r => ofType(r, 'notesSlide'));
    /* (the notes are the body's text; some programs leave its type out, some write two bodies) */
    /* (with no body, the plain text boxes are the notes: LibreOffice can write them so; pptx-io.ts reads them alike) */
    const bodies = (x: string) => {
      const all = [...x.matchAll(/<((?:[\w-]+:)?)sp\b[\s\S]*?<\/\1sp>/g)].map(m => m[0]).filter(sp => /<(?:[\w-]+:)?txBody\b/.test(sp)), ph = (sp: string) => /<(?:[\w-]+:)?ph\b[^>]*>/.exec(sp)?.[0];
      const placed = all.filter(sp => { const p = ph(sp); return !!p && (attr(p, 'type') ?? 'body') === 'body'; });
      return placed.length ? placed : all.filter(sp => !ph(sp));
    };
    const TX = /(<((?:[\w-]+:)?)txBody\b[^>]*>)([\s\S]*?)(<\/\2txBody>)/, P = /<((?:[\w-]+:)?)p\b(?:[^>]*\/>|[^>]*>[\s\S]*?<\/\1p>)/g;
    const list = (x: string) => bodies(x).flatMap(sp => TX.exec(sp)?.[3].match(P) ?? []);
    const said = (p: string) => [...p.matchAll(/<(?:[\w-]+:)?t>([^<]*)<\/(?:[\w-]+:)?t>/g)].map(m => unesc(m[1])).join('');
    const words = (x: string) => list(x).map(said).join('\n').trim();
    const fnx = fNotes ? txt(F, resolve(fPart, fNotes.target)) : '';
    if (oNotes) {
      const np = resolve(part, oNotes.target), nx = txt(out, np);
      if (words(nx) !== words(fnx)) {
        /* a paragraph whose words did not change stays as PowerPoint wrote it; a changed one takes the look of the one it
           stood in for */
        const was = list(nx), left = [...was];
        const fresh = list(fnx).map((p, k) => {
          const at = left.findIndex(q => said(q) === said(p)); if (at >= 0) return left.splice(at, 1)[0];
          const like = was[Math.min(k, was.length - 1)] ?? '', pPr = /<((?:[\w-]+:)?)pPr\b(?:[^>]*\/>|[^>]*>[\s\S]*?<\/\1pPr>)/.exec(like)?.[0] ?? '', rPr = /<((?:[\w-]+:)?)rPr\b(?:[^>]*\/>|[^>]*>[\s\S]*?<\/\1rPr>)/.exec(like)?.[0].replace(/<((?:[\w-]+:)?)hlink(?:Click|MouseOver)\b(?:[^>]*\/>|[^>]*>[\s\S]*?<\/\1hlink(?:Click|MouseOver)>)/g, '');
          const look = rPr ? p.replace(/<a:rPr\b[^>]*\/>/g, () => rPr) : p;
          return pPr ? look.replace(/^<a:p>/, () => `<a:p>${pPr}`) : look;
        }).join('') || '<a:p/>';
        let sx = nx;
        bodies(nx).forEach((body, k) => { sx = sx.replace(body, () => body.replace(TX, (_w, open, _p, inner, close) => {
          const keep = (/^\s*<(?:[\w-]+:)?bodyPr\b[^>]*?(?:\/>|>[\s\S]*?<\/(?:[\w-]+:)?bodyPr>)/.exec(inner)?.[0] ?? '<a:bodyPr/>') + (/<(?:[\w-]+:)?lstStyle\b[^>]*?(?:\/>|>[\s\S]*?<\/(?:[\w-]+:)?lstStyle>)/.exec(inner)?.[0] ?? '');
          return `${open}${keep}${k ? '<a:p/>' : fresh}${close}`;
        })); });
        /* a notes page with nowhere for the words gets the new file's place for them, or they were lost without a word */
        if (!bodies(nx).length && bodies(fnx).length) sx = nx.replace(/<\/(?:[\w-]+:)?spTree>/, m => `${bodies(fnx)[0].replace(/^<p:sp\b/, '<p:sp xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"').replace(/(<p:cNvPr id=")\d+"/, `$1${Math.max(1, ...[...nx.matchAll(/cNvPr\b[^>]*\sid="(\d{1,9})"/g)].map(q => Number(q[1]))) + 1}"`)}${m}`);
        set(out, np, sx);
      }
    } else if (fNotes && needMaster()) {
      const name = free('ppt/notesSlides/notesSlide', 'xml'), id = take();
      set(out, name, fnx);
      set(out, relsOf(name), relsXml([{ id: 'rId1', type: `${R_NS}/notesMaster`, target: relative(name, notesMaster!), xml: relXml('rId1', `${R_NS}/notesMaster`, relative(name, notesMaster!)) }, { id: 'rId2', type: `${R_NS}/slide`, target: relative(name, part), xml: relXml('rId2', `${R_NS}/slide`, relative(name, part)) }]));
      finalRels.push({ id, type: `${R_NS}/notesSlide`, target: relative(part, name), xml: relXml(id, `${R_NS}/notesSlide`, relative(part, name)) });
      overrides.push([name, 'application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml']);
    }
  };
  /* each changed slide of the file as it comes out written again unchanged: its shapes not changed here go back as
     PowerPoint wrote them (pptx-keep.ts) */
  const looks = ownLooks(original, [...new Set(plan.filter(p => !p.keep && p.from).map(p => p.from!))]);
  plan.forEach((pl, i) => {
    if (pl.keep) {
      /* the slide stays as it is; only its notes may have changed (they are a part of their own) */
      const fPart = `ppt/slides/slide${i + 1}.xml`, own = rels(txt(O, relsOf(pl.orig!))), list = [...own], have = new Set(own.map(r => r.id));
      const take = () => { let n = 0, id: string; do id = `rIdPBs${++n}`; while (have.has(id)); have.add(id); return id; };
      notesOf(pl.part, fPart, rels(txt(F, relsOf(fPart))), list, take);
      if (list.length !== own.length) set(out, relsOf(pl.part), relsXml(list));
      const show = pages[i]?.show; if (show?.builds || show?.transition || show?.secs) { const was = txt(O, pl.orig!), now = showIn(was, txt(F, fPart), show).xml; if (now !== was) set(out, pl.part, now); }
      order.push(origSlides.get(pl.orig!)!.xml); return;
    }
    const fPart = `ppt/slides/slide${i + 1}.xml`, fRels = rels(txt(F, relsOf(fPart)));
    const base = pl.from ? txt(O, pl.from) : '', fx = base ? keepOwnShapes(base, txt(F, fPart), looks.get(pl.from!), x => relKeyed(x, id => {
      const r = fRels.find(q => q.id === id); if (!r) return '';
      if (r.mode === 'External') return r.target;
      return ofType(r, 'slide') ? plan[Number(/slide(\d+)\.xml$/.exec(r.target)?.[1]) - 1]?.part ?? '' : bytesKey(F[resolve(fPart, r.target)]);
    })) : txt(F, fPart);
    const copy = !pl.orig && !!pl.from;
    let oRels = pl.from ? rels(txt(O, relsOf(pl.from))) : [];
    /* parts copied for this slide, by the relationship that names each */
    const copies = new Map<string, string>();
    if (copy) {
      oRels = oRels.filter(r => !ofType(r, 'notesSlide') && !/\/comments$|\/comment$/.test(r.type));
      /* a chart or SmartArt part belongs to one slide: the copy gets a copy of it */
      oRels = oRels.map(r => {
        if (r.mode === 'External' || !/\/(chart|diagram\w*)$/.test(r.type)) return r;
        const src = resolve(pl.from!, r.target), ext = src.split('.').pop() ?? 'xml', dot = src.lastIndexOf('.'), name = free(src.slice(0, dot).replace(/\d+$/, ''), ext);
        if (!O[src]) return r;
        copies.set(r.id, name);
        out[name] = O[src]; if (O[relsOf(src)]) out[relsOf(name)] = O[relsOf(src)];
        const ty = new RegExp(`<Override\\b[^>]*PartName="/${src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*ContentType="([^"]+)"`).exec(ct)?.[1];
        if (ty) overrides.push([name, ty]);
        const target = relative(pl.part, name);
        return { ...r, target, xml: relXml(r.id, r.type, target) };
      });
    }
    // the original's objects PDFBrick does not read, kept where they were (with what they point at)
    /* (with their places in the original's drawing order: `at`, each shape's id → the place of the shape holding it) */
    const kept: string[] = [], keptAt: number[] = [], at0 = new Map<string, number>();
    const tree = (x: string) => /<((?:[\w-]+:)?)spTree\b[^>]*>([\s\S]*)<\/\1spTree>/.exec(x);
    if (base) {
      const inner = tree(base)?.[2] ?? '';
      // the tree's own children, each whole (by counting their opening and closing tags)
      const kids: string[] = [];
      for (let k = 0; k < inner.length;) {
        const m = /<([\w-]+:)?([\w-]+)\b[^>]*?(\/?)>/g; m.lastIndex = k; const s0 = m.exec(inner); if (!s0) break;
        const name = `${s0[1] ?? ''}${s0[2]}`;
        if (s0[3]) { kids.push(inner.slice(s0.index, m.lastIndex)); k = m.lastIndex; continue; }
        let depth = 1; const re = new RegExp(`<(/?)${name.replace(/[-:]/g, c => `\\${c}`)}\\b[^>]*?(/?)>`, 'g'); re.lastIndex = m.lastIndex;
        let end = inner.length;
        for (let t = re.exec(inner); t; t = re.exec(inner)) { if (t[2]) continue; depth += t[1] ? -1 : 1; if (!depth) { end = re.lastIndex; break; } }
        kids.push(inner.slice(s0.index, end)); k = end;
      }
      /* a picture PDFBrick cannot show (TIFF, a drawing it cannot read) or one only linked */
      const odd = (x: string) => [...x.matchAll(/<(?:[\w-]+:)?blip\b[^>]*>/g)].some(m => { const e = attr(m[0], 'r:embed'), r = e ? oRels.find(q => q.id === e) : undefined; return !e || !r || !(/\.(png|jpe?g|gif|bmp|webp|svg)$/i.test(r.target) || (/\.[ew]m[fz]$/i.test(r.target) && !!O[resolve(pl.from!, r.target)] && !!metafileSvg(O[resolve(pl.from!, r.target)]))); });
      const frames = (x: string) => [...x.matchAll(/<((?:[\w-]+:)?)graphicFrame\b[\s\S]*?<\/\1graphicFrame>/g)].some(m => !/<(?:[\w-]+:)?tbl\b/.test(m[0]));
      const media = (x: string) => /<(?:[\w-]+:)?(videoFile|audioFile|wavAudioFile|quickTimeFile|AlternateContent|contentPart)\b|<p14:media\b/.test(x);
      /* (pptx-io keptWhole reads the same ones as kept, so they are neither lost nor doubled) */
      /* charts read as ones that can be changed: PowerPoint's own kept (where it now is) while it is not changed;
         one changed or deleted here leaves (a changed one is written again from its numbers) */
      const read = new Map((pages[i]?.charts ?? []).map(c => [c.part, c.box] as const));
      const origRels = rels(txt(O, relsOf(pl.from!)));
      kids.forEach((el, k) => { for (const m of el.matchAll(/<(?:[\w-]+:)?cNvPr\b[^>]*\sid="(\d+)"/g)) if (!at0.has(m[1])) at0.set(m[1], k); });
      for (const [k, el] of kids.entries()) {
        const n = /^<(?:[\w-]+:)?([\w-]+)/.exec(el)?.[1] ?? '';
        if (n === 'graphicFrame' && read.size) {
          const rid = /<(?:[\w-]+:)?chart\b[^>]*\sr:id="([^"]+)"/.exec(el)?.[1], r = rid ? origRels.find(q => q.id === rid) : undefined;
          const part = r ? resolve(pl.from!, r.target) : '';
          if (part && read.has(part)) {
            const box = read.get(part); if (!box) continue;
            const [bx, by, bw, bh] = box.map(v => Math.round(v * 12700));
            kept.push(el.replace(/<((?:[\w-]+:)?)xfrm\b[^>]*>[\s\S]*?<\/\1xfrm>/, (m, pf) => `${m.slice(0, m.indexOf('>') + 1)}<a:off x="${bx}" y="${by}"/><a:ext cx="${bw}" cy="${bh}"/></${pf}xfrm>`)); keptAt.push(k);
            continue;
          }
        }
        const unread = (n === 'graphicFrame' && !/<(?:[\w-]+:)?tbl\b/.test(el)) || (n === 'pic' && (media(el) || odd(el))) || n === 'AlternateContent' || n === 'contentPart' || (n === 'grpSp' && (media(el) || frames(el) || odd(el)));
        if (unread) { kept.push(el); keptAt.push(k); }
      }
    }
    // their ids above the new shapes' (each shape's id is the slide's own)
    /* (a kept one keeps its own id, which its animations name, unless a new shape has it) */
    const idsIn = (x: string) => [...x.matchAll(/<(?:[\w-]+:)?cNvPr\b[^>]*\sid="(\d+)"/g)].map(m => Number(m[1])), usedIds = new Set(idsIn(fx));
    let top = Math.max(1, ...usedIds, ...idsIn(base));
    const keptEls = kept.map(el => el.replace(/(<(?:[\w-]+:)?cNvPr\b[^>]*\sid=")(\d+)"/g, (_w, a, n) => { const v = usedIds.has(Number(n)) ? ++top : Number(n); usedIds.add(v); return `${a}${v}"`; }));
    const keptIds = new Set(kept.flatMap(el => [...el.matchAll(/\sr:(?:id|embed|link|dm|lo|qs|cs|pict)="([^"]+)"/g)].map(m => m[1])));
    /* and what the shapes put back as PowerPoint wrote them use */
    for (const m of fx.matchAll(new RegExp(`="${OWN_REL}([^"]+)"`, 'g'))) keptIds.add(m[1]);
    /* and what the slide itself uses, outside its shapes: the picture behind it, a sound of its animations or transition */
    if (base) for (const m of base.replace(tree(base)?.[0] ?? '', () => '').matchAll(/\s[\w-]+:(?:id|embed|link|pict)="([^"]+)"/g)) keptIds.add(m[1]);
    /* SmartArt's drawing is named by its data part (dataModelExt relId), not by the slide's shapes */
    for (const el of kept) for (const m of el.matchAll(/\sr:dm="([^"]+)"/g)) {
      const r = oRels.find(q => q.id === m[1]), dx = r ? txt(O, resolve(pl.from!, r.target)) : '';
      const ext = /<(?:[\w-]+:)?dataModelExt\b[^>]*\srelId="([^"]+)"/.exec(dx)?.[1]; if (ext) keptIds.add(ext);
    }
    /* (a data part that does not name its drawing, as some tools write it: the slide's drawings stay with its SmartArt) */
    if (kept.some(el => /\sr:dm="/.test(el))) for (const r of oRels) if (/\/diagramDrawing$/.test(r.type)) keptIds.add(r.id);
    // relationships: the layout, the notes and what the kept objects use from the original; the new shapes' own
    const relIds = new Set<string>(), finalRels: Rel[] = [];
    // (a relationship the old shapes used goes with them; the rest stay: the layout, notes, comments, tags…)
    const shapeRel = /\/(image|hyperlink|media|video|audio|chart|oleObject|package|slide|diagram\w*|ink|control)$/;
    for (const r of oRels) if (!shapeRel.test(r.type) || keptIds.has(r.id)) { finalRels.push(r); relIds.add(r.id); }
      else if (pl.orig && r.mode !== 'External') leftMedia.add(resolve(pl.from!, r.target));
    /* (a copy nothing on the slide uses, its chart changed or deleted here, is not left behind) */
    for (const [id, name] of copies) if (!relIds.has(id)) { delete out[name]; delete out[relsOf(name)]; const k = overrides.findIndex(q => q[0] === name); if (k >= 0) overrides.splice(k, 1); }
    const rn = new Map<string, string>();
    const take = () => { let n = 0, id: string; do id = `rIdPBs${++n}`; while (relIds.has(id)); relIds.add(id); return id; };
    for (const r of fRels) {
      if (ofType(r, 'slideLayout')) { const lay = layoutFor(fx); if (!pl.from && lay) { const id = take(); rn.set(r.id, id); finalRels.push({ id, type: r.type, target: relative(pl.part, lay), xml: relXml(id, r.type, relative(pl.part, lay)) }); } continue; }
      if (ofType(r, 'notesSlide')) continue;
      /* (a picture or link whose shape went back as PowerPoint wrote it: the original's relationship is used) */
      if (base && shapeRel.test(r.type) && !fx.includes(`="${r.id}"`)) continue;
      const id = take(); rn.set(r.id, id);
      if (r.mode === 'External') { finalRels.push({ ...r, id, xml: relXml(id, r.type, r.target, r.mode) }); continue; }
      if (ofType(r, 'slide')) { const k = Number(/slide(\d+)\.xml$/.exec(r.target)?.[1]) - 1, to = plan[k]?.part; if (to) finalRels.push({ id, type: r.type, target: relative(pl.part, to), xml: relXml(id, r.type, relative(pl.part, to)) }); continue; }
      /* a chart made here: a chart part of its own (with any parts it uses), as PowerPoint keeps them */
      if (ofType(r, 'chart')) {
        const src = resolve(fPart, r.target), name = free('ppt/charts/chart', 'xml');
        out[name] = F[src]; overrides.push([name, 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml']);
        finalRels.push({ id, type: r.type, target: relative(pl.part, name), xml: relXml(id, r.type, relative(pl.part, name)) });
        continue;
      }
      // a picture: copied under a name not taken (one the file already has, byte for byte, is that part again)
      const src = resolve(fPart, r.target), ext = src.split('.').pop() ?? 'png', name = sameMedia(F[src]) ?? free('ppt/media/image', ext);
      if (!out[name]) out[name] = F[src];
      if (IMAGE_TYPES[ext]) ct = addTypes(ct, [], [[ext, IMAGE_TYPES[ext]]]);
      finalRels.push({ id, type: r.type, target: relative(pl.part, name), xml: relXml(id, r.type, relative(pl.part, name)) });
    }
    const freshTree = (tree(fx)?.[2] ?? '').replace(/(\s[\w-]+:(?:id|embed|link|pict))="([^"]+)"/g, (w, a, x) => (x.startsWith(OWN_REL) ? `${a}="${x.slice(OWN_REL.length)}"` : rn.has(x) ? `${a}="${rn.get(x)}"` : w));
    if (base) {
      // the original slide with its shapes replaced (its background, transition and colour mapping stay)
      const t0 = tree(base)!;
      /* (spliced, never a replacement string: a $ in the slide's text must stay a $) */
      const at = base.indexOf(t0[0]);
      /* the shapes written here and those kept, in the original's drawing order: each new shape after the one before it */
      /* (a shape read from the slide keeps its name there: "Title 1", "Oval 4") */
      const names = new Map([...t0[2].matchAll(/<(?:[\w-]+:)?cNvPr\b[^>]*>/g)].map(m => [/\sid="(\d+)"/.exec(m[0])?.[1] ?? '', /\sname="([^"]*)"/.exec(m[0])?.[1]] as const).filter((e): e is [string, string] => !!e[0] && e[1] !== undefined));
      const named = (e: string) => e.replace(/<(?:[\w-]+:)?cNvPr\b[^>]*>/g, tag => { const nm = names.get(/\sid="(\d+)"/.exec(tag)?.[1] ?? ''); return nm === undefined ? tag : tag.replace(/\sname="[^"]*"/, () => ` name="${nm}"`); });
      const mine = childrenOf(freshTree.replace(/<\/?p:/g, m => m.replace('p:', () => t0[1]))), lead = mine.filter(e => /^<(?:[\w-]+:)?(nvGrpSpPr|grpSpPr)\b/.test(e)), shapes = mine.filter(e => !lead.includes(e)).map(named);
      let prev = -1;
      const zOf = shapes.map(e => { const id = /<(?:[\w-]+:)?cNvPr\b[^>]*\sid="(\d+)"/.exec(e)?.[1], z = id !== undefined ? at0.get(id) : undefined; if (z !== undefined) prev = z; return z ?? prev + 0.5; });
      const laid: string[] = [...lead];
      for (let a = 0, b = 0; a < shapes.length || b < keptEls.length;) laid.push(b >= keptEls.length || (a < shapes.length && zOf[a] < keptAt[b]) ? shapes[a++] : keptEls[b++]);
      let sx = `${base.slice(0, at)}<${t0[1]}spTree>${laid.join('')}</${t0[1]}spTree>${base.slice(at + t0[0].length)}`;
      const shown = showIn(sx, fx, pages[i]?.show ?? {}); sx = shown.xml; if (told) told.lost += shown.lost;
      /* the background chosen here (a colour), replacing the slide's; a colour taken away goes, a picture or the
         theme's background stays */
      const fBg = /<p:bg>[\s\S]*?<\/p:bg>/.exec(fx)?.[0], bBg = new RegExp(`<${t0[1]}bg\\b[\\s\\S]*?<\\/${t0[1]}bg>`).exec(sx);
      if (fBg) { const mine = fBg.replace(/<\/?p:/g, m => m.replace('p:', () => t0[1])); sx = bBg ? `${sx.slice(0, bBg.index)}${mine}${sx.slice(bBg.index + bBg[0].length)}` : sx.replace(new RegExp(`<${t0[1]}cSld\\b[^>]*>`), m => `${m}${mine}`); }
      else if (bBg && /<(?:[\w-]+:)?solidFill\b/.test(bBg[0]) && !/<(?:[\w-]+:)?blipFill\b/.test(bBg[0])) sx = `${sx.slice(0, bBg.index)}${sx.slice(bBg.index + bBg[0].length)}`;
      /* hidden in the show or not, as set here */
      const hide = /<p:sld\b[^>]*\sshow="0"/.test(fx);
      sx = sx.replace(/<((?:[\w-]+:)?)sld\b[^>]*>/, m => { const clean = m.replace(/\sshow="[^"]*"/, ''); return hide ? clean.replace(/>$/, ' show="0">').replace(/\/ show="0">$/, ' show="0"/>') : clean; });
      if (!new RegExp(`xmlns:a=`).test(/<(?:[\w-]+:)?sld\b[^>]*>/.exec(sx)?.[0] ?? '')) sx = sx.replace(/<((?:[\w-]+:)?)sld\b/, `<$1sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"`);
      if (!/xmlns:r=/.test(/<(?:[\w-]+:)?sld\b[^>]*>/.exec(sx)?.[0] ?? '')) sx = sx.replace(/<((?:[\w-]+:)?)sld\b/, `<$1sld xmlns:r="${R_NS}"`);
      set(out, pl.part, sx);
      if (copy) overrides.push([pl.part, SLIDE_TYPE]);
    } else {
      set(out, pl.part, fx.replace(tree(fx)![0], () => `<p:spTree>${freshTree}</p:spTree>`));
      overrides.push([pl.part, SLIDE_TYPE]);
    }
    notesOf(pl.part, fPart, fRels, finalRels, take);
    set(out, relsOf(pl.part), relsXml(finalRels));
    if (pl.orig) order.push(origSlides.get(pl.orig)!.xml);
    else {
      const rid = newRid(); keptRels.push({ id: rid, type: `${R_NS}/slide`, target: relative(presPart, pl.part), xml: relXml(rid, `${R_NS}/slide`, relative(presPart, pl.part)) });
      /* slide ids run up to 2147483647: past it, the first free one from 256 */
      let id = ++maxId; if (id > 2147483647) { const have = new Set([...sldIds.map(x => x.id), ...added.map(a => a.id)]); id = 256; while (have.has(id)) id++; }
      added.push({ id, after: order.length ? Number(attr(order[order.length - 1], 'id')) || 0 : 0 });
      order.push(`<${prefix}sldId id="${id}" ${rp}:id="${rid}"/>`);
    }
  });
  // SmartArt's words changed here go into the diagram's data and its drawing (a copied slide's own copies)
  pages.forEach((pg, i) => {
    const part = plan[i]?.part; if (!pg.smart?.length || !part) return;
    const rl = rels(txt(out, relsOf(part))), was = pg.slide ? rels(txt(O, relsOf(pg.slide))) : [];
    for (const s of pg.smart) {
      const rid = was.find(r => /\/diagramDrawing$/.test(r.type) && resolve(pg.slide!, r.target) === s.part)?.id, to = rl.find(r => r.id === rid); if (!to) continue;
      const drawing = resolve(part, to.target), datas = rl.filter(r => /\/diagramData$/.test(r.type)).map(r => resolve(part, r.target)), data = datas.find(d => txt(out, d).includes(`relId="${rid}"`)) ?? (datas.length === 1 ? datas[0] : '');
      const got = data && out[drawing] ? setSmartWords(txt(out, data), txt(out, drawing), s.id, s.lines) : null;
      if (got) { set(out, data, got.data); set(out, drawing, got.drawing); }
    }
  });
  // slides taken out here: their parts and notes go, and what only they used (their charts, comments, pictures)
  const gone = new Set<string>(), goneRids = new Set<string>(), goneIds = new Set<number>(), maybe = new Set<string>();
  for (const [part, s] of origSlides) {
    if (used.has(part)) continue;
    gone.add(part); goneRids.add(s.rid); goneIds.add(s.id);
    const own = rels(txt(O, relsOf(part)));
    const notes = own.filter(r => ofType(r, 'notesSlide')).map(r => resolve(part, r.target));
    for (const r of own) if (r.mode !== 'External' && !ofType(r, 'notesSlide') && !ofType(r, 'slideLayout') && !ofType(r, 'slide')) maybe.add(resolve(part, r.target));
    for (const p of [part, ...notes]) { delete out[p]; delete out[relsOf(p)]; ct = dropType(ct, p); }
    const at = keptRels.findIndex(r => r.id === s.rid); if (at >= 0) keptRels.splice(at, 1);
  }
  if (gone.size) {
    /* a link on another slide to a slide taken out goes (its words stay), so no relationship points at nothing */
    for (const name of Object.keys(out)) {
      const m = /^(ppt\/(?:slides|notesSlides)\/)_rels\/([^/]+)\.rels$/.exec(name); if (!m) continue;
      const part = m[1] + m[2], list = rels(txt(out, name)), dead = list.filter(r => r.mode !== 'External' && ofType(r, 'slide') && gone.has(resolve(part, r.target)));
      if (!dead.length || !out[part]) continue;
      set(out, name, relsXml(list.filter(r => !dead.includes(r))));
      let x = txt(out, part);
      for (const r of dead) { const id = r.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); x = x.replace(new RegExp(`<((?:[\\w-]+:)?)hlink(?:Click|Hover)\\b[^>]*\\s[\\w-]+:id="${id}"[^>]*?(?:/>|>[\\s\\S]*?</\\1hlink(?:Click|Hover)>)`, 'g'), ''); }
      set(out, part, x);
    }
    /* custom shows and sections lose the slides taken out (an empty custom show goes) */
    pres = pres.replace(/<((?:[\w-]+:)?)custShow\b[^>]*>[\s\S]*?<\/\1custShow>/g, show => {
      const left = show.replace(/<(?:[\w-]+:)?sld\b[^>]*\/>/g, sl => (goneRids.has(attr(sl, `${rp}:id`) ?? '') ? '' : sl));
      return /<(?:[\w-]+:)?sld\b/.test(left) ? left : '';
    }).replace(/<((?:[\w-]+:)?)custShowLst\b[^>]*>\s*<\/\1custShowLst>/, '');
    pres = pres.replace(/<(?:[\w-]+:)?sldId\b[^>]*\/>/g, t => (!t.includes(`${rp}:id=`) && goneIds.has(Number(attr(t, 'id'))) ? '' : t));
    /* what only the slides taken out used: gone too, with what it used in turn (a chart's own workbook) */
    const refs = () => { const all = new Set<string>(); for (const name of Object.keys(out)) { const m = /^(.*?)_rels\/([^/]+)\.rels$/.exec(name); if (!m) continue; const from = m[1] + m[2]; for (const r of rels(txt(out, name))) if (r.mode !== 'External') all.add(resolve(from, r.target)); } return all; };
    for (let round = 0; round < 3 && maybe.size; round++) {
      const still = refs(), next = new Set<string>();
      for (const p of maybe) {
        if (still.has(p) || !out[p] || p === presPart) continue;
        for (const r of rels(txt(out, relsOf(p)))) if (r.mode !== 'External') next.add(resolve(p, r.target));
        delete out[p]; delete out[relsOf(p)]; ct = dropType(ct, p);
      }
      maybe.clear(); for (const p of next) maybe.add(p);
    }
  }
  /* a new slide joins the section of the slide before it (or the first section) */
  if (added.length && /<(?:[\w-]+:)?sectionLst\b/.test(pres)) {
    for (const a of added) {
      const re = a.after ? new RegExp(`(<((?:[\\w-]+:)?)sldId\\b[^>]*\\sid="${a.after}"[^>]*/>)`) : null;
      const sec = /<((?:[\w-]+:)?)sectionLst\b[\s\S]*?<\/\1sectionLst>/.exec(pres)?.[0] ?? '';
      const pfx = /<((?:[\w-]+:)?)sldId\b/.exec(sec)?.[1] ?? 'p14:';
      let next = sec;
      if (re && re.test(sec)) next = sec.replace(re, m => `${m}<${pfx}sldId id="${a.id}"/>`);
      else next = sec.replace(/<((?:[\w-]+:)?)sldIdLst\s*\/>|<((?:[\w-]+:)?)sldIdLst\b[^>]*>/, m => (m.endsWith('/>') ? `${m.slice(0, -2)}><${pfx}sldId id="${a.id}"/></${/<((?:[\w-]+:)?)/.exec(m)![1]}sldIdLst>` : `${m}<${pfx}sldId id="${a.id}"/>`));
      if (sec) pres = pres.replace(sec, () => next);
    }
  }
  pres = pres.replace(/<((?:[\w-]+:)?)sldIdLst\b[^>]*>[\s\S]*?<\/\1sldIdLst>|<(?:[\w-]+:)?sldIdLst\b[^>]*\/>/, () => `<${prefix}sldIdLst>${order.join('')}</${prefix}sldIdLst>`);
  /* a design chosen here: its fonts and accent colour in the themes the file's masters use */
  if (theme && /^#[0-9A-Fa-f]{6}$/.test(theme.accent) && /^[\w ]{1,40}$/.test(theme.head) && /^[\w ]{1,40}$/.test(theme.body)) {
    const themes = new Set<string>();
    for (const name of Object.keys(out)) { const m = /^(ppt\/slideMasters\/)_rels\/([^/]+)\.rels$/.exec(name); if (!m) continue; for (const r of rels(txt(out, name))) if (ofType(r, 'theme')) themes.add(resolve(m[1] + m[2], r.target)); }
    for (const part of themes) {
      if (!out[part]) continue;
      const tx = txt(out, part)
        .replace(/(<(?:[\w-]+:)?majorFont\b[^>]*>\s*<(?:[\w-]+:)?latin\b[^>]*\stypeface=")[^"]*"/, (_m, a) => `${a}${theme.head}"`)
        .replace(/(<(?:[\w-]+:)?minorFont\b[^>]*>\s*<(?:[\w-]+:)?latin\b[^>]*\stypeface=")[^"]*"/, (_m, a) => `${a}${theme.body}"`)
        .replace(/<((?:[\w-]+:)?)accent1>[\s\S]*?<\/\1accent1>/, (_m, p) => `<${p}accent1><${p}srgbClr val="${theme.accent.slice(1).toUpperCase()}"/></${p}accent1>`);
      set(out, part, tx);
    }
  }
  /* a text on the slide master or a layout typed here: its paragraphs in that shape (its box, list style kept) */
  for (const m of masters) {
    const mm = /^(ppt\/slide(?:Masters|Layouts)\/[\w.-]+\.xml)#(\d+)$/.exec(m.src); if (!mm || !out[mm[1]] || !m.paras) continue;
    const part = txt(out, mm[1]), idRe = new RegExp(`<(?:[\\w-]+:)?cNvPr\\b[^>]*\\sid="${mm[2]}"`, 'g');
    /* (only a shape whose id is its own in the part) */
    const hits = [...part.matchAll(idRe)]; if (hits.length !== 1) continue;
    const at = hits[0], close = /<\/(?:[\w-]+:)?sp>/g; close.lastIndex = at.index!;
    const endM = close.exec(part); if (!endM) continue;
    const end = endM.index;
    const span = part.slice(at.index, end), tb = /<((?:[\w-]+:)?)txBody\b[^>]*>([\s\S]*?)<\/\1txBody>/.exec(span); if (!tb) continue;
    /* (the DrawingML prefix the part uses: the new paragraphs written with it) */
    const dm = /<((?:[\w-]+:)?)bodyPr\b/.exec(tb[2]); if (!dm) continue;
    const a = dm[1], paras = a === 'a:' ? m.paras : m.paras.replace(/<(\/?)a:/g, `<$1${a}`);
    const pRe = new RegExp(`<${a}p\\b[^>]*\\/>|<${a}p\\b[^>]*>[\\s\\S]*?<\\/${a}p>`, 'g');
    const keep = tb[2].replace(pRe, '');
    const body = `${tb[0].slice(0, tb[0].indexOf('>') + 1)}${keep}${paras}</${tb[1]}txBody>`;
    set(out, mm[1], part.slice(0, at.index!) + span.replace(tb[0], () => body) + part.slice(end));
  }
  /* the slide size set here */
  const fSz = /<p:sldSz\b[^>]*\/>/.exec(txt(F, 'ppt/presentation.xml'))?.[0];
  if (fSz) { const cx = attr(fSz, 'cx'), cy = attr(fSz, 'cy'); pres = pres.replace(/<((?:[\w-]+:)?)sldSz\b[^>]*\/>/, (m, p) => `<${p}sldSz cx="${cx}" cy="${cy}"${/\stype="/.test(m) && attr(m, 'cx') === cx && attr(m, 'cy') === cy ? ` type="${attr(m, 'type')}"` : ''}/>`); }
  /* the deck's sections as they are here, by the slides' final ids */
  /* (only when the caller says where sections are: every page carries its section, or none) */
  /* (one section PowerPoint named itself is not read as a section: it stays) */
  const named = [...pres.matchAll(/<(?:[\w-]+:)?section\b[^>]*>/g)].map(m => attr(m[0], 'name') ?? '');
  if (pages.some(p => p.section) || (pages.some(p => 'section' in p) && named.some(v => v !== 'Default Section'))) {
    const ids = order.map(o => Number(attr(o, 'id')) || 0), groups: { name: string; ids: number[] }[] = [];
    pages.forEach((p, i) => { if (ids[i] === undefined) return; if (p.section || !groups.length) groups.push({ name: p.section || 'Default Section', ids: [] }); groups[groups.length - 1].ids.push(ids[i]); });
    const esc = (v: string) => v.replace(/[\u0000-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
    const guid = (k: number) => `{${(0x2B3C4D5E + k).toString(16).toUpperCase().padStart(8, '0')}-0000-4000-8000-${String(k).padStart(12, '0')}}`;
    const lst = pages.some(p => p.section) ? `<p14:sectionLst xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main">${groups.map((g, k) => `<p14:section name="${esc(g.name)}" id="${guid(k)}"><p14:sldIdLst>${g.ids.map(i => `<p14:sldId id="${i}"/>`).join('')}</p14:sldIdLst></p14:section>`).join('')}</p14:sectionLst>` : '';
    const ext = /<((?:[\w-]+:)?)ext\b[^>]*\{521415D9-36F7-43E2-AB2F-B90AF26B5E84\}[^>]*>[\s\S]*?<\/\1ext>/.exec(pres);
    const mine = lst ? `<${prefix}ext uri="{521415D9-36F7-43E2-AB2F-B90AF26B5E84}">${lst}</${prefix}ext>` : '';
    if (ext) pres = `${pres.slice(0, ext.index)}${mine}${pres.slice(ext.index + ext[0].length)}`;
    else if (mine) {
      const el = new RegExp(`<${prefix}extLst\\b[^>]*>`).exec(pres);
      pres = el ? pres.replace(el[0], m => `${m}${mine}`) : pres.replace(new RegExp(`</${prefix}presentation>\\s*$`), m => `<${prefix}extLst>${mine}</${prefix}extLst>${m}`);
    }
    pres = pres.replace(new RegExp(`<${prefix}extLst>\\s*</${prefix}extLst>`), '');
  }
  set(out, presPart, pres);
  set(out, pRelsPart, relsXml(keptRels));
  if (leftMedia.size) {
    const still = new Set<string>();
    for (const name of Object.keys(out)) { const m = /^(.*?)_rels\/([^/]+)\.rels$/.exec(name); if (!m) continue; for (const r of rels(txt(out, name))) if (r.mode !== 'External') still.add(resolve(m[1] + m[2], r.target)); }
    for (const p of leftMedia) if (/^ppt\/media\//i.test(p) && out[p] && !still.has(p)) { delete out[p]; ct = dropType(ct, p); }
  }
  set(out, '[Content_Types].xml', addTypes(ct, overrides, []));
  return pack(out);
}
