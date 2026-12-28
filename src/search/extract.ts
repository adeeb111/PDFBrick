// Text out of files, with where each piece is (page, slide, cell or line): for the kit (kit/src/read.ts), and through it
// the folder search. No window needed.
import { strFromU8 } from 'fflate';
import { safeUnzip, TooBig } from '../formats/zip';
import { decodeText, readText } from '../formats/registry';
import { namedLetter } from '../text/entities';
import { t } from '../i18n/say';
import { colName, odfUnits } from './odf-units';

export interface Unit { where: string; page?: number; text: string; /** in a chart, a diagram, a sheet's text box or its header, or on the slide master: not in the text itself */ drawn?: true }

/** A unit's place as shown to the person. The places are kept in English in the index (it lasts across language
 *  changes); "Page 3", "Slide 2", "Paragraph 4", "Line 9", "Note" and "File name" are put in the chosen language here.
 *  A sheet's "name · A1" is the file's own words and stays as it is. */
export function whereLabel(where: string): string {
  const m = /^(Page|Slide|Paragraph|Line) (\d+)$/.exec(where);
  if (m) {
    const n = m[2];
    return m[1] === 'Page' ? t('Page {n}', { n }) : m[1] === 'Slide' ? t('Slide {n}', { n }) : m[1] === 'Paragraph' ? t('Paragraph {n}', { n }) : t('Line {n}', { n });
  }
  /* (what is written beside a PDF's page: its notes, and what is ticked in its form) */
  const beside = /^Page (\d+), (comments|form)$/.exec(where);
  if (beside) return `${t('Page {n}', { n: beside[1] })} · ${beside[2] === 'form' ? t('Form') : t('Comments')}`;
  /* (a Word file's headers, footers, footnotes and comments: round 3, T1-2) */
  const other: Record<string, () => string> = { 'Note': () => t('Note'), 'File name': () => t('File name'), 'Header': () => t('Header'), 'Footer': () => t('Footer'), 'Footnotes': () => t('Footnotes'), 'Comments': () => t('Comments') };
  return other[where]?.() ?? where;
}
export const MAX_TEXT = 2_000_000;
/** The most pieces of one file: a small Word file can hold millions of paragraphs, a gigabyte in memory. */
export const MAX_UNITS = 300_000;
// a file in a searched folder may be anyone's: the parts read are unpacked only when their declared size is sane, so a
// small Office file that claims gigabytes is skipped instead of filling memory while the index is built
const MB = 1024 * 1024;
/** What `textUnits` tells of its reading: there is more than is read; the file ends too soon; its charts, comments and
 *  the like are too large to unpack (the text itself is read); formulas whose answers the file does not keep. */
export interface Told { cut?: boolean; short?: boolean; extra?: boolean; sums?: number; /** what is read although the file does not show it: hidden words, slides, sheets */ hidden?: Set<'words' | 'slides' | 'sheets'> }
/** The parts asked for. One too large to unpack that is not the text itself (`extra`) does not keep the text from being read. */
const unzipParts = (bytes: Uint8Array, want: (name: string) => boolean, extra?: RegExp, told: Told = {}) => {
  const get = (want: (name: string) => boolean) => safeUnzip(bytes, { want, maxEntry: 64 * MB, maxTotal: 256 * MB });
  try { return get(want); } catch (e) { if (!extra || !(e instanceof TooBig)) throw e; const z = get(n => want(n) && !extra.test(n)); told.extra = true; return z; }
};
/** Whether an XML part has its end: its first element is closed. */
const whole = (xml: string) => {
  const root = /<([A-Za-z_][\w:.-]*)[^>]*?(\/?)>/.exec(xml.slice(0, 20_000).replace(/<!--[\s\S]*?-->/g, '')), end = xml.slice(-400).replace(/<!--[\s\S]*?-->/g, '').trimEnd();
  return !root || (root[2] ? end.endsWith('/>') : end.replace(/\s+>$/, '>').endsWith(`</${root[1]}>`));
};

const entities = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (m, h) => safeChar(parseInt(h, 16), m)).replace(/&#(\d+);/g, (m, d) => safeChar(Number(d), m)).replace(/&amp;/g, '&');
const safeChar = (c: number, m: string) => (c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : m);
/** The words of Office XML, a paragraph at a time, with its number as Word counts them. Only what stands in text elements
 *  (<w:t>, <a:t>, <t>) is words: not places in numbers, a field's code, or what was deleted or moved away with changes
 *  tracked. Of a thing written in two ways (a shape for newer and older programs) the first counts. A text box's own
 *  paragraphs come after the paragraph it hangs on, with its number. A tab, or a line break inside a paragraph, is a
 *  space ("Invoice<tab>Total" is found as "Invoice Total"). `say` returns false to stop. */
const SKIP = new Set(['Fallback', 'moveFrom', 'tabs', 'rPh']);
function paragraphs(xml: string, say: (text: string, no: number) => boolean, /** also without a slide's number */ noNumber = false) {
  let para = '', no = 1, skip = '', deep = 0, held: string[] = []; const out: string[] = [];
  for (let i = xml.indexOf('<'); i >= 0;) {
    const gt = xml.indexOf('>', i); if (gt < 0) break;
    const shut = xml.charCodeAt(i + 1) === 47, alone = xml.charCodeAt(gt - 1) === 47; let s = i + (shut ? 2 : 1), e = s;
    for (; e < gt; e++) { const c = xml.charCodeAt(e); if (c === 58) s = e + 1; else if (c <= 32 || c === 47) break; }
    const name = xml.slice(s, e), open = !shut && !alone; let next = gt + 1;
    if (skip) { if (name === skip) deep += shut ? -1 : open ? 1 : 0; if (!deep) skip = ''; }
    else if (open && (SKIP.has(name) || (noNumber && name === 'fld' && xml.slice(e, gt).includes('type="slidenum"')))) { skip = name; deep = 1; }
    else if (name === 't') { if (open) { let to = xml.indexOf('<', next); if (xml.startsWith('<![CDATA[', to)) { const end = xml.indexOf(']]>', to); if (end < 0) break; para += xml.slice(to + 9, end); to = end + 3; } else para += entities(xml.slice(next, to < 0 ? undefined : to)); next = to < 0 ? xml.length : to; } }
    else if (name === 'tab' || name === 'br' || name === 'cr' || name === 'ptab') { if (!shut) para += ' '; }
    else if (name === 'noBreakHyphen') { if (!shut) para += '-'; }
    else if (name === 'txbxContent') { if (open) { out.push(para); para = ''; } else if (shut && out.length) { if (para) held.push(para); para = out.pop()!; } }
    else if (name === 'p' && shut) {
      if (out.length) held.push(para);
      else { if (!say(para, no)) return; for (const h of held) if (!say(h, no)) return; held = []; no++; }
      para = '';
    }
    i = xml.indexOf('<', next);
  }
  for (const x of [...out, para, ...held]) if (x && !say(x, no)) return;
}
/** The same as one text, a line a paragraph. */
const xmlText = (xml: string, noNumber = false) => { const l: string[] = []; let n = 0; paragraphs(xml, x => { l.push(x); return (n += x.length + 1) < MAX_TEXT; }, noNumber); return l.join('\n'); };
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
/** A chart's words: its titles, its categories and the names of its rows of numbers (the numbers are not words). */
function chartWords(xml: string): string {
  const names = [...xml.matchAll(/<(?:\w+:)?(strCache|strLit|multiLvlStrCache|strDim|tx)\b[^>]*>([\s\S]*?)<\/(?:\w+:)?\1>/g)].flatMap(m => [...m[2].matchAll(/<(?:\w+:)?(?:v|pt)\b[^>]*>([^<]+)</g)].map(v => entities(v[1])));
  return [...new Set([...xmlText(xml).split('\n'), ...names].map(oneLine).filter(Boolean))].join(' ');
}
/** An attribute of one tag, whatever the order its attributes are written in. */
const attr = (tag: string, name: string) => new RegExp(`\\s${name.replace(':', '\\:')}="([^"]*)"`).exec(tag)?.[1];
const str = (z: Record<string, Uint8Array>, k: string) => bare(strFromU8(z[k] ?? new Uint8Array()));
/** XML without its comments and notes to programs (<!-- -->, <? ?>): nothing in them is words of the document. */
function bare(xml: string): string {
  if (!xml.includes('<!--') && xml.indexOf('<?', 2) < 0) return xml;
  let out = '', from = 0;
  for (let i = xml.indexOf('<'); i >= 0; i = xml.indexOf('<', i + 1)) {
    const c = xml[i + 1], end = c === '?' ? '?>' : c !== '!' ? '' : xml.startsWith('<!--', i) ? '-->' : xml.startsWith('<![CDATA[', i) ? ']]>' : ''; if (!end) continue;
    const to = xml.indexOf(end, i + 2); if (to < 0) { if (end !== ']]>') { out += xml.slice(from, i); from = xml.length; } break; }
    if (end !== ']]>') { out += xml.slice(from, i); from = to + end.length; } i = to + end.length - 1;
  }
  return out + xml.slice(from);
}
/** The part of the XML in which such an element can still be closed. (Looked for past its last end, each one that is
 *  never closed would be searched to the end of the file, again and again.) */
const closed = (xml: string, name: string) => { const all = [...new Set([...xml.slice(0, 20_000).matchAll(/<(\w+:)/g)].map(m => m[1])), '']; return xml.slice(0, Math.max(0, ...all.map(p => { const i = xml.lastIndexOf(`</${p}${name}>`); return i < 0 ? 0 : i + p.length + name.length + 3; }))); };

/** A part's path in the package from a relationship's target, relative to `base` ("../" steps up a folder). */
const partPath = (base: string, target: string) => {
  const out: string[] = [];
  for (const seg of (target.startsWith('/') ? target.slice(1) : base + target).split('/')) { if (seg === '..') out.pop(); else if (seg !== '.') out.push(seg); }
  return out.join('/');
};
/** What a part points to: each relationship's id, its kind (the type's last word: "notesSlide", "comments") and its part. */
const relsOf = (z: Record<string, Uint8Array>, part: string) => {
  const dir = part.slice(0, part.lastIndexOf('/') + 1), relsPart = `${dir}_rels/${part.slice(dir.length)}.rels`;
  return [...str(z, relsPart).matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)].map(m => ({ id: attr(m[0], 'Id') ?? '', type: (attr(m[0], 'Type') ?? '').split('/').pop()!, part: partPath(dir, entities(attr(m[0], 'Target') ?? '')) }));
};
const linked = (z: Record<string, Uint8Array>, part: string, ...types: string[]) => relsOf(z, part).filter(r => types.includes(r.type) && z[r.part]).map(r => r.part);
/** The words of the charts and diagrams a part shows. */
const drawnIn = (z: Record<string, Uint8Array>, part: string, only?: (id: string) => boolean) => relsOf(z, part).filter(r => z[r.part] && (!only || only(r.id))).map(r => (/^chart(Ex)?$/.test(r.type) ? chartWords(str(z, r.part)) : r.type === 'diagramData' ? oneLine(xmlText(str(z, r.part))) : '')).filter(Boolean).join(' ');

/** `printed`: only what a slide shows itself, without its speaker notes, comments, charts and diagrams. `told.cut` is set
 *  when there is more in the file than is read. */
export function textUnits(name: string, bytes: Uint8Array, printed = false, told: Told = {}): Unit[] {
  const ext = name.toLowerCase().split('.').pop() ?? '', out: Unit[] = [];
  let total = 0;
  /* (false: there is room for no more) */
  const add = (u: Unit) => { if (!u.text.trim()) return true; if (total >= MAX_TEXT || out.length >= MAX_UNITS) { told.cut = true; return false; } if (u.text.length > MAX_TEXT - total) { told.cut = true; u = { ...u, text: u.text.slice(0, MAX_TEXT - total) }; } total += u.text.length; out.push(u); return true; };
  const hidden = (what: 'words' | 'slides' | 'sheets') => (told.hidden ??= new Set()).add(what);
  const addAll = (list: Iterable<Unit>) => { for (const u of list) if (!add(u)) break; return out; };
  if (ext === 'docx') {
    const z = unzipParts(bytes, n => /^word\/(?:(?:document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml|charts\/chart[^/]*\.xml|diagrams\/data[^/]*\.xml)$/.test(n), /^word\/(charts|diagrams)\//, told);
    const body = str(z, 'word/document.xml'); if (!whole(body)) told.short = true;
    /* (hidden letters; webHidden is only for the web view, and shows on paper) */
    if (/<w:vanish(?:\s*\/>|\s(?![^>]*w:val="(?:0|false|off)"))/.test(body.includes('<w:vanish') ? body.replace(/<w:pPr>[\s\S]*?<\/w:pPr>/g, '') : '')) hidden('words');
    paragraphs(body, (text, no) => add({ where: `Paragraph ${no}`, text }));
    /* words only in a header, footer, footnote or comment, in a chart or a diagram are found too, each set as one piece */
    const of = (re: RegExp, words: (xml: string) => string = xmlText) => [...new Set(Object.keys(z).filter(k => re.test(k)).sort().map(k => oneLine(words(str(z, k)))).filter(Boolean))].join(' ');
    for (const [where, re] of [['Header', /^word\/header/], ['Footer', /^word\/footer/], ['Footnotes', /^word\/(?:foot|end)notes/], ['Comments', /^word\/comments/]] as const) add({ where, text: of(re, x => xmlText(x)) });
    add({ where: 'Charts', text: of(/^word\/charts/, chartWords), drawn: true }); add({ where: 'Diagrams', text: of(/^word\/diagrams/, x => xmlText(x)), drawn: true });
    return out;
  }
  if (ext === 'pptx') {
    const z = unzipParts(bytes, n => /^ppt\/(?:(?:slides|slideLayouts|slideMasters)\/(?:_rels\/)?[^/]+\.xml(?:\.rels)?|(?:notesSlides|charts|comments)\/[^/]+\.xml|diagrams\/data[^/]*\.xml)$/.test(n) || n === 'ppt/presentation.xml' || n === 'ppt/_rels/presentation.xml.rels', /^ppt\/(charts|diagrams|notesSlides|comments)\//, told);
    // slides are numbered as the deck shows them (its slide list), not by their part names, which a program that
    // reorders slides keeps
    const byId = new Map(relsOf(z, 'ppt/presentation.xml').map(r => [r.id, r.part]));
    const listed = [...str(z, 'ppt/presentation.xml').matchAll(/<p:sldId\b[^>]*>/g)].map(m => byId.get(attr(m[0], 'r:id') ?? '')).filter((k): k is string => !!k && !!z[k]);
    const parts = Object.keys(z).filter(k => /^ppt\/slides\/slide\d+\.xml$/.test(k));
    const partNo = (k: string) => Number(k.match(/slide(\d+)/)![1]);
    // with no slide list to go by, the part names are all there is
    const order: [string, number][] = listed.length ? [...new Set(listed)].map((k, i) => [k, i + 1]) : parts.sort((a, b) => partNo(a) - partNo(b)).map(k => [k, partNo(k)]);
    /* a slide's charts, diagrams, speaker notes and comments are part of its words (its slide-number field left out; round 3, T1-2) */
    const more = (k: string) => [drawnIn(z, k), ...linked(z, k, 'notesSlide').map(n => xmlText(str(z, n), true)), ...linked(z, k, 'comments').map(n => { const x = str(z, n); return `${xmlText(x)} ${[...x.matchAll(/<p:text>([^<]*)</g)].map(m => entities(m[1])).join(' ')}`; })].map(x => x.trim()).filter(Boolean).join(' ');
    /* (one slide at a time: past the limit the others are not made at all) */
    addAll((function* () { for (const [k, n] of order) { const xml = str(z, k); if (!whole(xml)) told.short = true; if (/<p:sld\b[^>]*\sshow="(?:0|false)"/.test(xml)) hidden('slides'); yield { where: `Slide ${n}`, page: n, text: `${xmlText(xml)} ${printed ? '' : more(k)}`.replace(/\s*\n+\s*/g, ' ').trim() }; } })());
    /* what the slides' layouts and masters write on every slide (not the "Click to add title" of an empty place) */
    if (!printed) { const layouts = new Set(order.flatMap(([k]) => linked(z, k, 'slideLayout'))), behind = new Set([...layouts, ...[...layouts].flatMap(l => linked(z, l, 'slideMaster'))]); add({ where: 'Slide master', text: [...new Set([...behind].flatMap(k => [...str(z, k).matchAll(/<p:sp>[\s\S]*?<\/p:sp>|<p:sp [\s\S]*?<\/p:sp>/g)].filter(m => !/<p:ph\b/.test(m[0])).map(m => oneLine(xmlText(m[0])))))].filter(Boolean).join(' '), drawn: true }); }
    return out;
  }
  if (ext === 'xlsx' || ext === 'xlsm') {
    const z = unzipParts(bytes, n => n === 'xl/sharedStrings.xml' || n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || /^xl\/(?:(?:worksheets|chartsheets|drawings)\/(?:_rels\/)?[^/]+\.xml(?:\.rels)?|(?:comments\/)?comments?\d*\.xml|charts\/chart[^/]*\.xml|diagrams\/data[^/]*\.xml)$/.test(n), /^xl\/(drawings|comments|charts|diagrams)/, told);
    /* a string's words are the <t> of each of its runs; a reading guide (<rPh>, the kana Japanese Excel adds above
       kanji) is not part of them. An empty item (<si/>) still holds its place in the list. (Some programs write every
       name with a prefix: <x:c>.) */
    const strText = (xml: string) => [...xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map(m => entities(m[1])).join('');
    const shared = [...closed(str(z, 'xl/sharedStrings.xml'), 'si').matchAll(/<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)].map(m => strText(m[1] ?? ''));
    // each sheet's name from the workbook, found through the relationship that points to its part
    const byId = new Map(relsOf(z, 'xl/workbook.xml').map(r => [r.id, r.part]));
    const names = new Map<string, string>();
    // (a workbook with no relationships part names its sheets in the order of their parts)
    [...str(z, 'xl/workbook.xml').matchAll(/<(?:\w+:)?sheet\b[^>]*>/g)].forEach((m, i) => {
      const part = byId.size ? byId.get(/\s\w+:id="([^"]*)"/.exec(m[0])?.[1] ?? '') : `xl/worksheets/sheet${i + 1}.xml`;
      if (part) names.set(part, entities(attr(m[0], 'name') ?? '')); if (/^(very)?hidden$/i.test(attr(m[0], 'state') ?? '')) hidden('sheets');
    });
    const sheets = [...names.keys()].filter(k => z[k]);
    for (const k of Object.keys(z).filter(k => /^xl\/worksheets\/[^/]+\.xml$/.test(k)).sort()) if (!sheets.includes(k)) sheets.push(k);
    for (const k of sheets) {
      const sheet = names.get(k) ?? 'Sheet', xml = str(z, k); if (!whole(xml)) told.short = true;
      /* where a cell is: its r (B3), or, where the file leaves that out (it may), the next column of its row, and a row
         with none is the one after the row before (sheet-io.ts reads them so too) */
      let row = 0, col = 0;
      for (const c of closed(xml, 'c').matchAll(/<(?:\w+:)?(?:row\b([^>]*)>|c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>))/g)) {
        if (c[1] !== undefined) { row = Number(attr(c[1], 'r')) || row + 1; col = 0; continue; }
        const said = attr(c[2], 'r'), at = /^([A-Z]{1,3})(\d+)$/.exec(said ?? ''), type = attr(c[2], 't'), inner = c[3] ?? '';
        if (at) { col = [...at[1]].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0); row = Number(at[2]); } else col++;
        /* an inline string (t="inlineStr") is every run of its <is>, as a shared one is */
        const is = type === 'inlineStr' ? /<(?:\w+:)?is\b[^>]*>([\s\S]*?)<\/(?:\w+:)?is>/.exec(inner)?.[1] : undefined;
        const v = is !== undefined ? null : /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(inner)?.[1];
        if (is === undefined && !v) { if (type !== 'str' && /<(?:\w+:)?f[\s>/]/.test(inner)) told.sums = (told.sums ?? 0) + 1; continue; }
        if (!add({ where: `${sheet} · ${said ?? `${colName(col - 1)}${row || 1}`}`, text: is !== undefined ? strText(is) : type === 's' ? shared[Number(v)] ?? '' : type === 'b' ? (v!.trim() === '1' ? 'TRUE' : 'FALSE') : entities(v!) })) return out;
      }
      /* a cell's comment is found at its cell (round 3, T1-2) */
      for (const part of linked(z, k, 'comments')) for (const c of closed(str(z, part), 'comment').matchAll(/<(?:\w+:)?comment\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?comment>/g)) { const ref = attr(c[1], 'ref'); if (ref) add({ where: `${sheet} · ${ref}`, text: oneLine(xmlText(c[2])) }); }
      if (printed) continue;
      /* a text box, a chart or a diagram at the cell its corner lies on */
      for (const d of linked(z, k, 'drawing')) for (const a of str(z, d).matchAll(/<(?:\w+:)?(twoCellAnchor|oneCellAnchor|absoluteAnchor)\b[\s\S]*?<\/(?:\w+:)?\1>/g)) {
        const at = /<(?:\w+:)?col>(\d+)<[\s\S]*?<(?:\w+:)?row>(\d+)</.exec(a[0]), ids = new Set([...a[0].matchAll(/\s\w+:(?:id|dm)="([^"]*)"/g)].map(m => m[1]));
        add({ where: `${sheet} · ${at ? `${colName(Math.min(Number(at[1]), 16383))}${Number(at[2]) + 1}` : 'A1'}`, text: oneLine(`${xmlText(a[0])} ${drawnIn(z, d, id => ids.has(id))}`), drawn: true });
      }
      /* (their codes, &C for the middle and the like, are not words) */
      for (const w of ['Header', 'Footer']) add({ where: `${sheet} · ${w}`, text: [...new Set([...xml.matchAll(new RegExp(`<(?:\\w+:)?(?:odd|even|first)${w}>([^<]*)<`, 'g'))].map(m => oneLine(entities(m[1]).replace(/&(?:"[^"]*"|K[0-9A-F]{6}|K\d\d[+-]\d{3}|\d+|[A-Z])/gi, ' ').replace(/&&/g, '&'))))].filter(Boolean).join(' '), drawn: true });
    }
    return out;
  }
  if (ext === 'odt' || ext === 'ods' || ext === 'odp') { const xml = str(unzipParts(bytes, n => n === 'content.xml'), 'content.xml'); if (!whole(xml)) told.short = true; return addAll(odfUnits(xml, ext, entities)); }
  // plain text formats, in the encoding their byte-order mark (or UTF-16 pattern) says
  const page = /^(?:x?html?|xml)$/.test(ext), part = bytes.subarray(0, MAX_TEXT), text = page ? markupText(part) : decodeText(part);
  if (bytes.length > MAX_TEXT) told.cut = true;
  if (page) { if (ext === 'xml' && !told.cut && !whole(text)) told.short = true; return addAll(ext === 'xml' ? xmlWords(text).map((t, i) => ({ where: `Paragraph ${i + 1}`, text: t })) : htmlUnits(text, told)); }
  /* (lines ended the old Mac way, with a carriage return alone) */
  let no = 0; for (const m of (text.includes('\n') ? text : text.replace(/\r/g, '\n')).matchAll(/([^\n]*)(?:\n|$)/g)) if (!add({ where: `Line ${++no}`, text: m[1].replace(/\r$/, '') })) break;
  return out;
}
/** A web page or XML that is not in Unicode: in the letters it says it is written in. */
export function markupText(b: Uint8Array): string {
  const r = readText(b), said = /<\?xml[^>]*\sencoding\s*=\s*["']([\w-]+)|<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(r.text.slice(0, 4096)), as = said?.[1] ?? said?.[2];
  if (!as || /^utf/i.test(as) || (r.enc !== 'windows-1252' && !/^iso-2022/i.test(as))) return r.text;
  try { return new TextDecoder(as).decode(b); } catch { return r.text; }
}

/** The words of an XML file without its tags, comments, scripts and styles, entities decoded, one piece per block. */
function xmlWords(src: string): string[] {
  /* (the words in an XML file's CDATA sections are its text: kept, as escaped text, before the tags go; round 3, T93-1) */
  const blocks = undeclared(src).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, c: string) => c.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'))
    .replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<\/?(?:p|div|br|li|tr|td|th|h[1-6]|table|section|article|header|footer|blockquote|pre|dt|dd|title)\b[^>]*>/gi, '\n');
  return pieces(entities(blocks.replace(/<[^>]*>/g, ' ')));
}
/** Without a DOCTYPE's own list ("<!DOCTYPE svg [ … ]>", as Illustrator writes): its > are not the end of a tag. */
const undeclared = (s: string) => {
  const at = /^[\s\S]{0,4000}?<!DOCTYPE\b[^>[]*\[/i.exec(s); if (!at) return s;
  let i = at[0].length, q = ''; for (; i < s.length; i++) { const c = s[i]; if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (s.startsWith('<!--', i)) { const e = s.indexOf('-->', i); if (e < 0) return s; i = e + 2; } else if (c === ']') break; }
  const e = s.indexOf('>', i); return i < s.length && e >= 0 ? s.slice(0, s.search(/<!DOCTYPE/i)) + s.slice(e + 1) : s;
};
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
 *  cell). Read once from start to end, so a page made to be slow is not. One that ends inside a tag, a comment or a
 *  script is told as `short`. */
export function htmlUnits(src: string, told: Told = {}): Unit[] {
  const out: string[] = []; src = undeclared(src);
  for (let i = 0; i < src.length;) {
    const lt = src.indexOf('<', i); if (lt < 0) { out.push(src.slice(i)); break; }
    if (lt > i) out.push(src.slice(i, lt));
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt + 4); if (e < 0) { told.short = true; break; } out.push(' '); i = e + 3; continue; }
    const c = src[lt + 1] ?? '';
    if (!/[a-z/!?]/i.test(c)) { out.push('<'); i = lt + 1; continue; }
    /* (a > inside a quoted value does not end the tag) */
    let k = lt + 1, q = '', eq = false; const quotes = /[a-z]/i.test(c);
    for (; k < src.length; k++) { const x = src[k]; if (q) { if (x === q) q = ''; } else if (x === '>') break; else if (eq && quotes && (x === '"' || x === "'")) { q = x; eq = false; } else if (x === '=') eq = true; else if (!/\s/.test(x)) eq = false; }
    if (k >= src.length) { told.short = true; break; }
    const name = /^\/?([a-z][a-z0-9]*)/i.exec(src.slice(lt + 1, Math.min(k, lt + 20)))?.[1].toLowerCase() ?? ''; i = k + 1;
    if (BLOCK.test(name)) out.push('\n');
    else if (c !== '/' && /^(script|style|template)$/.test(name)) { const end = new RegExp(`</${name}\\s*>`, 'gi'); end.lastIndex = i; if (!end.exec(src)) { told.short = true; break; } out.push(' '); i = end.lastIndex; }
  }
  /* (a & written as &lt; is put back after the tags went, so <b> written as text stays) */
  return pieces(htmlLetters(out.join(''))).map((text, n) => ({ where: `Paragraph ${n + 1}`, text }));
}
