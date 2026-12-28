// Text out of files, with where each piece is (page, slide, cell or line): for the kit (kit/src/read.ts), and through it
// the folder search. No window needed.
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../formats/zip';
import { decodeText } from '../formats/registry';
import { namedLetter } from '../text/entities';
import { t } from '../i18n/say';
import { odfUnits } from './odf-units';

export interface Unit { where: string; page?: number; text: string }

/** A unit's place as shown to the person. The places are kept in English in the index (it lasts across language
 *  changes); "Page 3", "Slide 2", "Paragraph 4", "Line 9", "Note" and "File name" are put in the chosen language here.
 *  A sheet's "name · A1" is the file's own words and stays as it is. */
export function whereLabel(where: string): string {
  const m = /^(Page|Slide|Paragraph|Line) (\d+)$/.exec(where);
  if (m) {
    const n = m[2];
    return m[1] === 'Page' ? t('Page {n}', { n }) : m[1] === 'Slide' ? t('Slide {n}', { n }) : m[1] === 'Paragraph' ? t('Paragraph {n}', { n }) : t('Line {n}', { n });
  }
  /* (a Word file's headers, footers, footnotes and comments: round 3, T1-2) */
  const other: Record<string, () => string> = { 'Note': () => t('Note'), 'File name': () => t('File name'), 'Header': () => t('Header'), 'Footer': () => t('Footer'), 'Footnotes': () => t('Footnotes'), 'Comments': () => t('Comments') };
  return other[where]?.() ?? where;
}
export const MAX_TEXT = 2_000_000;
// a file in a searched folder may be anyone's: the parts read are unpacked only when their declared size is sane, so a
// small Office file that claims gigabytes is skipped instead of filling memory while the index is built
const MB = 1024 * 1024;
const unzipParts = (bytes: Uint8Array, want: (name: string) => boolean) => safeUnzip(bytes, { want, maxEntry: 64 * MB, maxTotal: 256 * MB, maxFiles: 5000 });

const entities = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (m, h) => safeChar(parseInt(h, 16), m)).replace(/&#(\d+);/g, (m, d) => safeChar(Number(d), m)).replace(/&amp;/g, '&');
const safeChar = (c: number, m: string) => (c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : m);
/** Text of Office XML: a paragraph end is a line end; a tab, or a line break inside a paragraph, is a space (so the
 *  paragraphs are numbered as Word numbers them, and "Invoice<tab>Total" is found as "Invoice Total"). */
const xmlText = (xml: string) => entities(xml.replace(/<\/w:p>|<\/a:p>/g, '\n').replace(/<(?:w:tab|w:br|w:cr|a:br)\b[^>]*\/>/g, ' ').replace(/<[^>]+>/g, ''));
/** An attribute of one tag, whatever the order its attributes are written in. */
const attr = (tag: string, name: string) => new RegExp(`\\s${name.replace(':', '\\:')}="([^"]*)"`).exec(tag)?.[1];
const str = (z: Record<string, Uint8Array>, k: string) => strFromU8(z[k] ?? new Uint8Array());

/** A part's path in the package from a relationship's target, relative to `base` ("../" steps up a folder). */
const partPath = (base: string, target: string) => {
  const out: string[] = [];
  for (const seg of (target.startsWith('/') ? target.slice(1) : base + target).split('/')) { if (seg === '..') out.pop(); else if (seg !== '.') out.push(seg); }
  return out.join('/');
};
/** The parts that a part points to by relationship type (its last word: "notesSlide", "comments"). */
const linked = (z: Record<string, Uint8Array>, part: string, type: string) => {
  const dir = part.slice(0, part.lastIndexOf('/') + 1), relsPart = `${dir}_rels/${part.slice(dir.length)}.rels`;
  return [...str(z, relsPart).matchAll(/<Relationship\b[^>]*>/g)].filter(m => (attr(m[0], 'Type') ?? '').endsWith(`/${type}`)).map(m => partPath(dir, attr(m[0], 'Target') ?? '')).filter(k => z[k]);
};
/** The parts a package's main part points to, by relationship id, as paths in the package. */
function rels(z: Record<string, Uint8Array>, relsPart: string, base: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of str(z, relsPart).matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], 'Id'), target = attr(m[0], 'Target');
    if (id && target) out.set(id, target.startsWith('/') ? target.slice(1) : base + target);
  }
  return out;
}

/** `printed`: only what a slide shows, without its speaker notes. */
export function textUnits(name: string, bytes: Uint8Array, printed = false): Unit[] {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  let total = 0;
  const keep = (u: Unit) => { if (total > MAX_TEXT || !u.text.trim()) return false; total += u.text.length; return true; };
  if (ext === 'docx') {
    const z = unzipParts(bytes, n => /^word\/(?:document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/.test(n));
    const paras = xmlText(str(z, 'word/document.xml')).split('\n');
    const out = paras.map((t, i) => ({ where: `Paragraph ${i + 1}`, text: t })).filter(keep);
    /* words only in a header, footer, footnote or comment are found too, each set as one piece (round 3, T1-2) */
    const of = (re: RegExp) => [...new Set(Object.keys(z).filter(k => re.test(k)).sort().map(k => xmlText(str(z, k)).replace(/\s+/g, ' ').trim()))].join(' ');
    for (const [where, re] of [['Header', /^word\/header/], ['Footer', /^word\/footer/], ['Footnotes', /^word\/(?:foot|end)notes/], ['Comments', /^word\/comments/]] as const) {
      const u = { where, text: of(re) }; if (keep(u)) out.push(u);
    }
    return out;
  }
  if (ext === 'pptx') {
    const z = unzipParts(bytes, n => /^ppt\/(?:slides\/(?:_rels\/)?slide\d+\.xml(?:\.rels)?|notesSlides\/notesSlide\d+\.xml)$/.test(n) || n === 'ppt/presentation.xml' || n === 'ppt/_rels/presentation.xml.rels');
    // slides are numbered as the deck shows them (its slide list), not by their part names, which a program that
    // reorders slides keeps
    const byId = rels(z, 'ppt/_rels/presentation.xml.rels', 'ppt/');
    const listed = [...str(z, 'ppt/presentation.xml').matchAll(/<p:sldId\b[^>]*>/g)].map(m => byId.get(attr(m[0], 'r:id') ?? '')).filter((k): k is string => !!k && !!z[k]);
    const parts = Object.keys(z).filter(k => /^ppt\/slides\/slide\d+\.xml$/.test(k));
    const partNo = (k: string) => Number(k.match(/slide(\d+)/)![1]);
    // with no slide list to go by, the part names are all there is
    const order: [string, number][] = listed.length ? [...new Set(listed)].map((k, i) => [k, i + 1]) : parts.sort((a, b) => partNo(a) - partNo(b)).map(k => [k, partNo(k)]);
    /* a slide's speaker notes are part of its words (its slide-number field left out; round 3, T1-2) */
    const notes = (k: string) => linked(z, k, 'notesSlide').map(n => xmlText(str(z, n).replace(/<a:fld\b[^>]*type="slidenum"[\s\S]*?<\/a:fld>/g, ''))).join(' ');
    return order.map(([k, n]) => ({ where: `Slide ${n}`, page: n, text: `${xmlText(str(z, k))} ${printed ? '' : notes(k)}`.replace(/\s*\n+\s*/g, ' ').trim() })).filter(keep);
  }
  if (ext === 'xlsx' || ext === 'xlsm') {
    const z = unzipParts(bytes, n => n === 'xl/sharedStrings.xml' || n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || /^xl\/(?:worksheets\/(?:_rels\/)?sheet\d+\.xml(?:\.rels)?|comments\d*\.xml)$/.test(n));
    /* a string's words are the <t> of each of its runs; a reading guide (<rPh>, the kana Japanese Excel adds above
       kanji) is not part of them. An empty item (<si/>) still holds its place in the list. */
    const strText = (xml: string) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => entities(m[1])).join('');
    const shared = [...str(z, 'xl/sharedStrings.xml').matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map(m => strText(m[1] ?? ''));
    // each sheet's name from the workbook, found through the relationship that points to its part
    const byId = rels(z, 'xl/_rels/workbook.xml.rels', 'xl/');
    const names = new Map<string, string>();
    // (a workbook with no relationships part names its sheets in the order of their parts)
    [...str(z, 'xl/workbook.xml').matchAll(/<sheet\b[^>]*>/g)].forEach((m, i) => {
      const part = byId.size ? byId.get(attr(m[0], 'r:id') ?? '') : `xl/worksheets/sheet${i + 1}.xml`;
      if (part) names.set(part, entities(attr(m[0], 'name') ?? ''));
    });
    const sheets = [...names.keys()].filter(k => z[k]);
    for (const k of Object.keys(z).filter(k => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort()) if (!sheets.includes(k)) sheets.push(k);
    const out: Unit[] = [];
    for (const k of sheets) {
      const sheet = names.get(k) ?? 'Sheet';
      for (const c of str(z, k).matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = attr(c[1], 'r'), type = attr(c[1], 't');
        /* an inline string (t="inlineStr") is every run of its <is>, as a shared one is */
        const is = type === 'inlineStr' ? /<is\b[^>]*>([\s\S]*?)<\/is>/.exec(c[2] ?? '')?.[1] : undefined;
        const v = is !== undefined ? null : /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? '')?.[1];
        if ((is === undefined && v == null) || !ref) continue;
        const text = is !== undefined ? strText(is) : type === 's' ? shared[Number(v)] ?? '' : xmlText(v!);
        const u = { where: `${sheet} · ${ref}`, text };
        if (keep(u)) out.push(u);
      }
      /* a cell's comment is found at its cell (round 3, T1-2) */
      for (const part of linked(z, k, 'comments')) for (const c of str(z, part).matchAll(/<comment\b([^>]*)>([\s\S]*?)<\/comment>/g)) {
        const ref = attr(c[1], 'ref'), u = { where: `${sheet} · ${ref ?? ''}`, text: xmlText(c[2]).replace(/\s+/g, ' ').trim() };
        if (ref && keep(u)) out.push(u);
      }
    }
    return out;
  }
  if (ext === 'odt' || ext === 'ods' || ext === 'odp') return odfUnits(str(unzipParts(bytes, n => n === 'content.xml'), 'content.xml'), ext, entities).filter(keep);
  // plain text formats, in the encoding their byte-order mark (or UTF-16 pattern) says
  const text = decodeText(bytes.subarray(0, MAX_TEXT));
  if (ext === 'html' || ext === 'htm' || ext === 'xhtml') return htmlUnits(text).filter(keep);
  if (ext === 'xml') return xmlWords(text).map((t, i) => ({ where: `Paragraph ${i + 1}`, text: t })).filter(keep);
  return text.split(/\r?\n/).map((t, i) => ({ where: `Line ${i + 1}`, text: t })).filter(keep);
}

/** The words of an XML file without its tags, comments, scripts and styles, entities decoded, one piece per block. */
function xmlWords(src: string): string[] {
  /* (the words in an XML file's CDATA sections are its text: kept, as escaped text, before the tags go; round 3, T93-1) */
  const blocks = src.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, c: string) => c.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'))
    .replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<\/?(?:p|div|br|li|tr|td|th|h[1-6]|table|section|article|header|footer|blockquote|pre|dt|dd|title)\b[^>]*>/gi, '\n');
  return pieces(entities(blocks.replace(/<[^>]*>/g, ' ')));
}
const pieces = (text: string) => text.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);

const BLOCK = /^(?:p|div|br|li|tr|td|th|h[1-6]|table|section|article|header|footer|blockquote|pre|dt|dd|title)$/;
const WESTERN = new TextDecoder('windows-1252');
/** Letters written as &name; or &#number;, as a browser reads them. */
const htmlLetters = (s: string) => !s.includes('&') ? s : s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z][a-z0-9]*))(;?)/gi, (m, hex?: string, dec?: string, name?: string, end?: string) => {
  /* (without its ; only the old names count, also at the beginning of a longer word: the mark holds the end) */
  if (name) return (end ? namedLetter(name) : namedLetter(`${name}\u0001`)?.replace(/\u0001;$/, '')) ?? m;
  const n = hex ? parseInt(hex, 16) : Number(dec);
  return n >= 0x80 && n < 0xa0 ? WESTERN.decode(new Uint8Array([n])) : safeChar(n, '\ufffd');
});
/** A web page's words without its tags, comments, scripts and styles, one piece per block (paragraph, heading, list item,
 *  cell). Read once from start to end, so a page made to be slow is not. */
export function htmlUnits(src: string): Unit[] {
  const out: string[] = [];
  for (let i = 0; i < src.length;) {
    const lt = src.indexOf('<', i); if (lt < 0) { out.push(src.slice(i)); break; }
    if (lt > i) out.push(src.slice(i, lt));
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt + 4); if (e < 0) break; out.push(' '); i = e + 3; continue; }
    const c = src[lt + 1] ?? '';
    if (!/[a-z/!?]/i.test(c)) { out.push('<'); i = lt + 1; continue; }
    /* (a > inside a quoted value does not end the tag) */
    let k = lt + 1, q = '', eq = false; const quotes = /[a-z]/i.test(c);
    for (; k < src.length; k++) { const x = src[k]; if (q) { if (x === q) q = ''; } else if (x === '>') break; else if (eq && quotes && (x === '"' || x === "'")) { q = x; eq = false; } else if (x === '=') eq = true; else if (!/\s/.test(x)) eq = false; }
    if (k >= src.length) break;
    const name = /^\/?([a-z][a-z0-9]*)/i.exec(src.slice(lt + 1, Math.min(k, lt + 20)))?.[1].toLowerCase() ?? ''; i = k + 1;
    if (BLOCK.test(name)) out.push('\n');
    else if (c !== '/' && /^(script|style|template)$/.test(name)) { const end = new RegExp(`</${name}\\s*>`, 'gi'); end.lastIndex = i; if (!end.exec(src)) break; out.push(' '); i = end.lastIndex; }
  }
  /* (a & written as &lt; is put back after the tags went, so <b> written as text stays) */
  return pieces(htmlLetters(out.join(''))).map((text, n) => ({ where: `Paragraph ${n + 1}`, text }));
}
