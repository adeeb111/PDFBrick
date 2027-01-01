// Word files ↔ PDFBrick documents. The document body is HTML (the same rich text the editor uses);
// this turns it into WordprocessingML and back. Covers what everyday documents use: headings and
// styles, fonts and sizes, bold/italic/underline/strike, colour and highlight, alignment, spacing,
// bullets and numbering, tables with shading, pictures and page breaks.
import { isBold } from './bold';
import { dayOf, formatOf } from './docx-forms';
import { kindOf, listKeys, listMark, planLists, type FileList, type Level, type Planned } from './docx-lists';
import { markOriginal, fingerprintMarked, fingerprint, lookOf, lookXml } from './docx-keep';
import { strFromU8 } from 'fflate';
import { safeUnzip, parseSafeXml } from '../formats/zip';
import { x, XML, zip, coreProps, imageSize, fromBase64, toBase64, wordLang, EMU } from '../rebuild/ooxml';
export { wordLang };
import { isPageNumberPart } from './pagenum';
import { sanitizeHtml } from '../text/sanitize';
import { STYLES } from '../text/word';
import { chartPart, readSpec } from './chart-part';
import { chartSpecFromXml, chartSvg } from './chart';
import { t } from '../i18n/i18n';
import { shownAs } from './shown-pictures';
import { mathHtml, equationXml, storeOmml } from './omml';
import { sourcesXml, SOURCES_PROPS, readSources } from './sources';
import { HF_KEYS, PAGE_FMTS, type HFSet, type DNoteText, type DComment, type DSect, type DStyle, type DSource, type PageFmt } from '../draw/model';
// elements found by their local name, whatever namespace prefix the file uses (some XML parsers do not match '*'
// or a namespace given this way); Word and PowerPoint reuse no local name across the namespaces read here
const byLocal = (el: Document | Element, n: string) => [...el.getElementsByTagName('*')].filter(e => e.localName === n);

const TW = (pt: number) => Math.round(pt * 20);
const px = (v: string) => (v.endsWith('px') ? parseFloat(v) : v.endsWith('pt') ? parseFloat(v) : NaN);
/* a length in points: em by the text's size, % of the text's width */
const length = (v: string, size: number, width: number) => { const n = px(v); return Number.isFinite(n) ? n : /^-?[\d.]+r?em$/.test(v) ? parseFloat(v) * size : /^-?[\d.]+%$/.test(v) ? parseFloat(v) * width / 100 : 0; };
/* a tracked change of formatting: what the words looked like before it (data-was): b, i, u, s; with *, also their colour
   (c=RRGGBB), size (z=12), highlight (h=RRGGBB) and font (f=name) as they were */
export function wasOf(v: string) {
  const list = v.split(',').filter(Boolean), val = (k: string, ok: RegExp) => { const x = list.find(q => q.startsWith(`${k}=`))?.slice(2); return x && ok.test(x) ? x : ''; };
  let font = ''; try { font = decodeURIComponent(val('f', /^[^<>"';{}]{1,200}$/)).replace(/[<>"';{}\\]/g, ''); } catch { /* none */ }
  return { full: list.includes('*'), b: list.includes('b'), i: list.includes('i'), u: list.includes('u'), s: list.includes('s'), color: val('c', /^[0-9A-Fa-f]{6}$/), size: Number(val('z', /^\d{1,3}(\.\d+)?$/)) || 0, hl: val('h', /^[0-9A-Fa-f]{6}$/), font };
}
/* letters Word draws in a run's complex-script formatting (Arabic, Hebrew, Indic, Thai, Myanmar, Ethiopic, Khmer and
   the like), and in its East Asian font; a piece of them is those letters with the marks and spaces between them */
const COMPLEX_SCRIPT = /[\u0590-\u08FF\u0900-\u0DFF\u0E00-\u0FFF\u1000-\u109F\u1200-\u139F\u1780-\u18AF]/;
/* letters of the scripts written right to left (Hebrew, Arabic, Syriac, Thaana, N'Ko and their presentation forms) */
const RTL_SCRIPT = /[\u0590-\u07FF\u0860-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/, RTL_RUN = /[\u0590-\u07FF\u0860-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]+/g;
/* a piece from the right in a text of both: its letters, with the spaces and signs between them */
const RTL_PIECE = /([\u0590-\u07FF\u0860-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF](?:[\u0590-\u07FF\u0860-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF\u200c-\u200f\s\p{P}]*[\u0590-\u07FF\u0860-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF])?)/u;
/* text that starts from the right, by its first letter */
const fromRight = (s: string) => RTL_SCRIPT.test(/\p{L}/u.exec(s)?.[0] ?? '');
const COMPLEX_PIECE = /[\u0590-\u08FF\u0900-\u0DFF\u0E00-\u0FFF\u1000-\u109F\u1200-\u139F\u1780-\u18AF](?:[\u0590-\u08FF\u0900-\u0DFF\u0E00-\u0FFF\u1000-\u109F\u1200-\u139F\u1780-\u18AF\u200c\u200d\s]*[\u0590-\u08FF\u0900-\u0DFF\u0E00-\u0FFF\u1000-\u109F\u1200-\u139F\u1780-\u18AF])?/g;
const EAST_SCRIPT = /[\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;
const EAST_PIECE = /[\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\u3000-\u303F\uFF00-\uFFEF]+/g;
const LANG_OK = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/;
/* Word's field instructions kept as they are: a reference to a bookmark that is not a heading's, a table of contents */
const REF_OK = /^(?:PAGEREF|REF) [\p{L}_][\p{L}\p{M}\p{N}_.-]{0,39}(?: \\[a-zA-Z*#](?: (?:"[^"<>]{0,40}"|\w{1,20}))?){0,6}$/u;
/* a figure's or table's number (SEQ Figure …): Word counts it again when the file is opened */
const SEQ_OK = /^SEQ [\p{L}_][\p{L}\p{M}\p{N}_.-]{0,39}(?: \\[a-zA-Z*#](?: (?:"[^"<>]{0,40}"|\w{1,20}))?){0,6}$/u;
const TOC_OK = /^TOC(?: \\[a-zA-Z](?: (?:"[^"<>]{0,200}"|[\w-]{1,40}))?){0,14}$/;
const CITE_OK = /^CITATION [^\s"\\]{1,40}(?: \\[a-zA-Z]+(?: (?:"[^"<>]{0,200}"|[\w.-]{1,20}))?){0,30}$/;
const hex = (c: string) => {
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+)(%?))?/.exec(c);
  /* a see-through colour is written as it looks on white paper (Word has no see-through text colour) */
  const a = m?.[4] === undefined ? 1 : Math.min(1, Number(m[4]) / (m[5] ? 100 : 1));
  if (m) return a === 0 ? '' : [m[1], m[2], m[3]].map(v => Math.round(255 - (255 - Math.min(255, Number(v))) * a).toString(16).padStart(2, '0')).join('').toUpperCase();
  const h = /^#([0-9a-f]{6})$/i.exec(c.trim()); return h ? h[1].toUpperCase() : '';
};
// the first real font of a CSS font list: Word has no font named "monospace" or "serif", so a list of only those
// gives Word the font PDFBrick uses for them
const GENERIC: Record<string, string> = { monospace: 'Noto Sans Mono', 'ui-monospace': 'Noto Sans Mono', serif: 'Noto Serif', 'sans-serif': 'Noto Sans', 'system-ui': 'Noto Sans', 'ui-sans-serif': 'Noto Sans', 'ui-serif': 'Noto Serif', cursive: '', fantasy: '' };
const firstFont = (f: string) => {
  const names = f.split(',').map(s => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
  return names.find(n => !(n.toLowerCase() in GENERIC)) ?? GENERIC[names[0]?.toLowerCase() ?? ''] ?? '';
};
/** How tracked changes look on the page: an insertion underlined, a deletion struck through, both in one colour. */
/** How an equation shows in Write: in Word's maths font where there is one, slanted as Word sets letters in maths. */
export const EQ_STYLE = "font-family:'Cambria Math','STIX Two Math',serif";
/** Whether text is a real date (2026-02-30 is not). */
/** A form field's words as they stand (words deleted while tracking changes left out). */
export const fieldText = (el: Element) => { const c = el.cloneNode(true) as Element; c.querySelectorAll('del[data-rev]').forEach(d => d.remove()); return c.textContent ?? ''; };
/** A check box field is ticked: by its box character, else by the state it was read with. */
export const ticked = (el: HTMLElement) => { const t = fieldText(el); return /[\u2612\u2611]/.test(t) ? true : /\u2610/.test(t) ? false : el.dataset.ccOn === '1'; };
export const realDate = (d: string) => { if (!/^\d{4}-\d\d-\d\d$/.test(d)) return false; const [y, m, dd] = d.split('-').map(Number), r = new Date(Date.UTC(y, m - 1, dd)); return r.getUTCFullYear() === y && r.getUTCMonth() === m - 1 && r.getUTCDate() === dd; };
/** How a form field (content control) shows in Write: a light grey ground, as Word shades them. */
export const CC_BG = 'background-color:#EEF1F6';
/* Word's underlines of another kind and the browser's (the rest of Word's kinds show as the nearest) */
const U_CSS: Record<string, string> = { double: 'double', dotted: 'dotted', dottedHeavy: 'dotted', dash: 'dashed', dashedHeavy: 'dashed', dashLong: 'dashed', dashLongHeavy: 'dashed', dotDash: 'dashed', dotDotDash: 'dashed', wave: 'wavy', wavyHeavy: 'wavy', wavyDouble: 'wavy' };
const CSS_U: Record<string, string> = { double: 'double', dotted: 'dotted', dashed: 'dash', wavy: 'wave' };
/* Word's highlighter colours by name, and back: a background of one of them is written as Word's own highlight (what
   its highlighter makes), any other colour as shading */
const HL: Record<string, string> = { yellow: '#FFFF00', green: '#00FF00', cyan: '#00FFFF', magenta: '#FF00FF', blue: '#0000FF', red: '#FF0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#C0C0C0', black: '#000000' };
const HL_NAME = new Map(Object.entries(HL).map(([n, c]) => [c.slice(1), n]));
/* a highlight before the underline, shading after it, as Word's schema orders a run's settings */
const hlXml = (c: string | undefined) => (c && HL_NAME.has(c.toUpperCase()) ? `<w:highlight w:val="${HL_NAME.get(c.toUpperCase())}"/>` : '');
const shdXml = (c: string | undefined) => (c && !HL_NAME.has(c.toUpperCase()) ? `<w:shd w:val="clear" w:color="auto" w:fill="${c}"/>` : '');
export const REV_INS = 'color:#B42318;text-decoration-line:underline', REV_DEL = 'color:#B42318;text-decoration-line:line-through';
/** The tracked changes of a whole paragraph, list item or table row (put in, taken out), as data-mk holds them: a line
 *  for each, "ins|2026-01-31T09:00:00Z|Name". */
export const markText = (kind: 'ins' | 'del', when: string, who: string) => `${kind}|${when}|${who}`;
export const marksOf = (s: string | undefined) => (s ?? '').split('\n').flatMap(l => { const m = /^(ins|del)\|(\d{4}-\d\d-\d\dT[\d:.]+Z?)?\|(.*)$/.exec(l); return m ? [{ kind: m[1] as 'ins' | 'del', when: m[2] || new Date().toISOString().replace(/\.\d+Z$/, 'Z'), who: m[3] || 'PDFBrick' }] : []; });
/** How the words a comment is on look: a soft yellow. */
export const COMMENT_BG = 'background-color:#FFF3C4';
const HEAD: Record<string, string> = { title: 'Title', subtitle: 'Subtitle', h1: 'Heading1', h2: 'Heading2', h3: 'Heading3', quote: 'Quote', intense: 'IntenseQuote', code: 'Code', nospacing: 'NoSpacing' };

// ---------------------------------------------------------------- HTML → .docx
/** Pictures Word cannot take (WebP, GIF, SVG and others) are turned into PNG first, so none is dropped. */
export async function picturesForWord(html: string): Promise<string> {
  if (typeof document === 'undefined' || !/<img/i.test(html)) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const img of doc.querySelectorAll('img')) {
    const src = img.getAttribute('src') || '';
    if (/^data:image\/(png|jpeg);base64,/.test(src)) continue;
    try {
      const el = new Image(); el.crossOrigin = 'anonymous'; el.src = src; await el.decode();
      const c = document.createElement('canvas'); c.width = el.naturalWidth; c.height = el.naturalHeight;
      c.getContext('2d')!.drawImage(el, 0, 0); img.setAttribute('src', c.toDataURL('image/png'));
    } catch { /* a picture that cannot be read (a link that is not reachable) is left out, as before */ }
  }
  return doc.body.innerHTML;
}

/** Where each header and footer goes in a Word file PDFBrick writes (office/package.ts keeps the original's part in
 *  its place while it is unchanged). */
/** A later section's own header or footer part: by its section's id, so saving again finds the same part. */
export const hfFileOf = (sid: string, k: (typeof HF_KEYS)[number]) => `${/eader$/.test(k) ? 'header' : 'footer'}-${sid}-${k}.xml`;
export const HF_FILE: Record<(typeof HF_KEYS)[number], string> = { header: 'header1.xml', footer: 'footer1.xml', firstHeader: 'header2.xml', firstFooter: 'footer2.xml', evenHeader: 'header3.xml', evenFooter: 'footer3.xml' };
const FIELD_RUN = (instr: string, show: string, rp: string, del = false) => `<w:r>${rp}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${rp}<w:${del ? 'delInstrText' : 'instrText'} xml:space="preserve"> ${instr} </w:${del ? 'delInstrText' : 'instrText'}></w:r><w:r>${rp}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${rp}<w:${del ? 'delText' : 't'}>${show}</w:${del ? 'delText' : 't'}></w:r><w:r>${rp}<w:fldChar w:fldCharType="end"/></w:r>`;

/** The empty paragraph a table needs after it: only before another table (two would join) or at the end (a cell
 *  ends with a paragraph); otherwise the paragraph after it is the one there, so saving again adds none. */
const sep = (el: Element) => { const nx = el.nextElementSibling; return !nx || nx.tagName === 'TABLE' ? '<w:p/>' : ''; };
export function htmlToDocx(html: string, page: { w: number; h: number; margin: number; sides?: [number, number, number]; numbers?: boolean; hf?: HFSet; notes?: DNoteText[]; track?: boolean; comments?: DComment[]; pageStart?: number; pageFmt?: PageFmt; sects?: Record<string, DSect>; styles?: DStyle[]; sources?: DSource[]; lang?: string }, title: string, opts: { /** blocks not changed since the file was read are marked to go back as Word wrote them (saving into the original) */ keep?: boolean; /** every block read from the file is marked as changed (to see how each is written when nothing is) */ rewrite?: boolean; /** the original's paragraph styles as read (ImportedDoc.bases): a paragraph's formatting that only repeats its style is not written on it */ bases?: Record<string, string> } = {}): Uint8Array {
  /* the text's width: between the left margin and the right one */
  const textWidth = page.w - page.margin - (page.sides?.[1] ?? page.margin);
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const links: { rid: string; url: string }[] = [];
  const restarts: { id: number; abs: number; lvl: number; start: number }[] = [];
  /* numbered lists whose numbers are written another way ((1), Article 1, 1.1), and those that go on: all their levels */
  const ownNums: { lv: (Level | undefined)[] }[] = [];
  const media: { name: string; bytes: Uint8Array; rid: string }[] = [];
  /* pictures of the headers and footers (their relationships are in the header's or footer's own part) */
  const hfMedia: typeof media = [];
  const charts: { rid: string; name: string; xml: string }[] = [];
  /* comments: the words each is on, in order, and Word's number for each comment on words still in the text (and
     each reply to one) */
  const cSpans = new Map<string, HTMLElement[]>();
  for (const sp of doc.querySelectorAll<HTMLElement>('span[data-c]')) { const l = cSpans.get(sp.dataset.c!); if (l) l.push(sp); else cSpans.set(sp.dataset.c!, [sp]); }
  /* each comment is anchored at its own words, or at those of the nearest comment above it that has words (a reply,
     a reply to a reply); one with no words left in the text at all is kept as a mark at the start of the document */
  const byId = new Map((page.comments ?? []).map(c => [c.id, c]));
  const anchorOf = (id: string) => { const seen = new Set<string>(); let at: string | undefined = id; while (at && !cSpans.has(at) && !seen.has(at)) { seen.add(at); at = byId.get(at)?.parent; } return at && cSpans.has(at) ? at : ''; };
  const cNum = new Map<string, number>();
  for (const c of page.comments ?? []) cNum.set(c.id, cNum.size);
  const unanchored = (page.comments ?? []).filter(c => !anchorOf(c.id)).map(c => c.id);
  /* footnotes and endnotes by their id, and those the text refers to, in order (Word's ids 1, 2…) */
  const noteText = new Map((page.notes ?? []).map(n => [n.id, n])), usedFoot: DNoteText[] = [], usedEnd: DNoteText[] = [];
  /* revision ids start high, so they do not meet the ids of revisions kept from the original in its notes and headers */
  let pid = 1, revId = 900_000, bmId = 800_000, inBody = true;
  /* tracked changes holding whole paragraphs: each run in them is marked */
  type Rev = { k: 'ins' | 'del'; who: string; when: string };
  const outerRev: Rev[] = [];
  /* a run inside tracked changes: each change around it, outermost first (Word's own way: an insertion deleted later
     is <w:ins><w:del>); a link or a field keeps its place outside them, as the file format requires */
  const wrap = (r: R, xml: string) => [...outerRev, ...(r.rev ?? [])].reduceRight((inner, v) => `<w:${v.k} w:id="${revId++}" w:author="${x(v.who)}" w:date="${v.when}">${inner}</w:${v.k}>`, xml);
  /* a whole paragraph or table row that was put in or taken out (data-mk): its own end is marked too, or accepting or
     rejecting would leave an empty paragraph, bullet or row behind */
  const endMark = (el: HTMLElement) => marksOf(el.dataset.mk).map(m => `<w:${m.kind} w:id="${revId++}" w:author="${x(m.who)}" w:date="${m.when}"/>`).join('');
  /* (the paragraph after a table that was put in was put in with it) */
  const after = (el: HTMLElement) => { const s = sep(el), rows = el.nextElementSibling ? [...el.querySelectorAll<HTMLElement>('tr')] : []; return s && rows.length && rows.every(r => marksOf(r.dataset.mk).some(m => m.kind === 'ins')) ? `<w:p><w:pPr><w:rPr>${endMark(rows[0])}</w:rPr></w:pPr></w:p>` : s; };
  const isDel = (r: R) => !!r.del || outerRev.some(v => v.k === 'del');
  type R = { fmt?: { who: string; when: string; was: string }; rev?: Rev[]; del?: boolean; b?: boolean; i?: boolean; u?: boolean; uk?: string; s?: boolean; /** a double strike */ ds?: boolean; color?: string; size?: number; font?: string; hl?: string; sup?: boolean; sub?: boolean; caps?: boolean; small?: boolean; /** the file's character style */ rs?: string; lang?: string };
  const wasXml = (v: string) => { const o = wasOf(v); return `<w:rPr>${o.font ? `<w:rFonts w:ascii="${x(o.font)}" w:hAnsi="${x(o.font)}" w:cs="${x(o.font)}"/>` : ''}${o.b ? '<w:b/>' : ''}${o.i ? '<w:i/>' : ''}${o.s ? '<w:strike/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}${o.size ? `<w:sz w:val="${Math.round(o.size * 2)}"/>` : ''}${hlXml(o.hl)}${o.u ? '<w:u w:val="single"/>' : ''}${shdXml(o.hl)}</w:rPr>`; };
  const rpr = (r: R, rtl = false) => `<w:rPr>${r.rs && opts.keep ? `<w:rStyle w:val="${r.rs}"/>` : ''}${r.font ? `<w:rFonts w:ascii="${x(r.font)}" w:hAnsi="${x(r.font)}" w:cs="${x(r.font)}" w:eastAsia="${x(r.font)}"/>` : ''}${r.b ? '<w:b/><w:bCs/>' : ''}${r.i ? '<w:i/><w:iCs/>' : ''}${r.caps ? '<w:caps/>' : ''}${r.small ? '<w:smallCaps/>' : ''}${r.s ? (r.ds ? '<w:dstrike/>' : '<w:strike/>') : ''}${r.color ? `<w:color w:val="${r.color}"/>` : ''}${r.size ? `<w:sz w:val="${Math.round(r.size * 2)}"/><w:szCs w:val="${Math.round(r.size * 2)}"/>` : ''}${hlXml(r.hl)}${r.u ? `<w:u w:val="${(r.uk && CSS_U[r.uk]) || 'single'}"/>` : ''}${shdXml(r.hl)}${r.sup ? '<w:vertAlign w:val="superscript"/>' : r.sub ? '<w:vertAlign w:val="subscript"/>' : ''}${rtl ? '<w:rtl/>' : ''}${r.lang ? `<w:lang w:val="${r.lang}" w:eastAsia="${r.lang}" w:bidi="${r.lang}"/>` : ''}${r.fmt ? `<w:rPrChange w:id="${revId++}" w:author="${x(r.fmt.who)}" w:date="${r.fmt.when}">${wasXml(r.fmt.was)}</w:rPrChange>` : ''}</w:rPr>`;
  const styleOf = (el: HTMLElement, base: R): R => {
    const r = { ...base }, st = el.style, t = el.tagName;
    if (t === 'B' || t === 'STRONG' || parseInt(st.fontWeight) >= 600 || st.fontWeight === 'bold') r.b = true;
    if (st.fontWeight === 'normal' || st.fontWeight === '400') r.b = false;
    if (t === 'I' || t === 'EM' || st.fontStyle === 'italic') r.i = true;
    const lines = st.textDecoration + st.textDecorationLine;
    if (t === 'U' || /underline/.test(lines)) r.u = true;
    /* (a double line through, with no underline beside it, is Word's double strike, not the kind of an underline) */
    const dstrike = st.textDecorationStyle === 'double' && /line-through/.test(lines) && !/underline/.test(lines);
    if (st.textDecorationStyle && CSS_U[st.textDecorationStyle] && !dstrike) r.uk = st.textDecorationStyle;
    if (t === 'S' || t === 'STRIKE' || t === 'DEL' || /line-through/.test(lines)) { r.s = true; r.ds = dstrike; }
    if (t === 'SUP' || st.verticalAlign === 'super') r.sup = true;
    if (t === 'SUB' || st.verticalAlign === 'sub') r.sub = true;
    if (st.color) r.color = hex(st.color) || r.color;
    if (st.backgroundColor && el.tagName === 'SPAN') r.hl = hex(st.backgroundColor) || r.hl;
    if (st.fontSize && !Number.isNaN(px(st.fontSize))) r.size = px(st.fontSize);
    if (st.fontFamily) r.font = firstFont(st.fontFamily) || r.font;
    if (st.textTransform === 'uppercase') r.caps = true;
    if (st.fontVariantCaps === 'small-caps' || st.fontVariant === 'small-caps') r.small = true;
    /* a tracked change of formatting: written back as Word's, with what it was */
    if (t === 'SPAN' && el.dataset.rev === 'fmt') r.fmt = { who: el.dataset.author || 'PDFBrick', when: el.dataset.date && /^\d{4}-\d\d-\d\dT[\d:.]+Z?$/.test(el.dataset.date) ? el.dataset.date : new Date().toISOString().replace(/\.\d+Z$/, 'Z'), was: el.dataset.was ?? '' };
    /* the file's character style (while the words still have its look), and the language of the words */
    if (t === 'SPAN' && el.dataset.rs && /^[\w-]{1,80}$/.test(el.dataset.rs) && el.getAttribute('style')) r.rs = el.dataset.rs;
    if (t === 'SPAN' && LANG_OK.test(el.getAttribute('lang') ?? '')) r.lang = el.getAttribute('lang')!;
    return r;
  };
  const runs = (node: Node, r: R): string => {
    // an empty paragraph (<p><br></p>) is an empty paragraph in Word, not one holding a line break (two lines high)
    if (node.childNodes.length === 1 && (node.firstChild as Element | null)?.tagName === 'BR' && /^(P|H[1-6]|LI|TD|TH|DIV)$/.test((node as Element).tagName ?? '')) return '';
    let out = '';
    for (const n of node.childNodes) {
      // a tab character goes back to Word as a real tab (Word lines it up on its tab stops)
      /* (words in a right-to-left script: Word's right-to-left run, drawn in its complex-script font; beside other letters
         each has runs of its own, as Word writes them) */
      if (n.nodeType === 3) { const all = (n as Text).data, tt = isDel(r) ? 'w:delText' : 'w:t', right = RTL_SCRIPT.test(all), mixed = right && /\p{L}/u.test(all.replace(RTL_RUN, '')); for (const t of mixed ? all.split(RTL_PIECE) : [all]) if (t) out += wrap(r, `<w:r>${rpr(r, right && (!mixed || RTL_SCRIPT.test(t)))}${t.split('\t').map(part => (part ? `<${tt} xml:space="preserve">${x(part)}</${tt}>` : '')).join('<w:tab/>')}</w:r>`); continue; }
      if (n.nodeType !== 1) continue;
      const el = n as HTMLElement;
      /* (the browser's own at the end of a line of words: it shows nothing, and Word would add an empty line) */
      if (el.tagName === 'BR' && /^(P|H[1-6]|LI|TD|TH)$/.test(el.parentElement?.tagName ?? '')) { const beside = (q: Node | null, k: 'previousSibling' | 'nextSibling') => { while (q && q.nodeType === 3 && !(q as Text).data.trim()) q = q[k]; return q; }, a = beside(el.previousSibling, 'previousSibling'), b = beside(el.nextSibling, 'nextSibling'); if (a && a.nodeName !== 'BR' && (!b || /^(UL|OL)$/.test(b.nodeName))) continue; }
      if (el.tagName === 'BR') { out += wrap(r, '<w:r><w:br/></w:r>'); continue; }
      if (el.tagName === 'IMG') { const im = image(el as HTMLImageElement); if (im) out += wrap(r, im); continue; }
      // a tracked change: Word's own insertion or deletion, with its author and date (the colour shown is not written)
      if ((el.tagName === 'INS' || el.tagName === 'DEL') && el.dataset.rev) {
        const kind = el.tagName === 'INS' ? 'ins' : 'del', base: R = { ...r, ...(kind === 'del' ? { del: true } : {}) };
        const plain = { ...styleOf(el, base) }; delete plain.color; delete plain.u; delete plain.s;
        const who = el.dataset.author || 'PDFBrick', when = el.dataset.date && /^\d{4}-\d\d-\d\dT[\d:.]+Z?$/.test(el.dataset.date) ? el.dataset.date : new Date().toISOString().replace(/\.\d+Z$/, 'Z');
        out += runs(el, { ...base, rev: [...(r.rev ?? []), { k: kind, who, when }], color: r.color, u: r.u, s: r.s, ...('b' in plain ? { b: plain.b } : {}), ...('i' in plain ? { i: plain.i } : {}) });
        continue;
      }
      // the words a comment is on: its start before the first of them, its end and mark after the last (a reply is on
      // the same words as the comment it answers); the yellow that shows them is not written
      if (el.tagName === 'SPAN' && el.dataset.c && cSpans.has(el.dataset.c) && inBody) {
        const ids = (page.comments ?? []).filter(c => anchorOf(c.id) === el.dataset.c).map(c => c.id);
        const first = cSpans.get(el.dataset.c)![0] === el, last = cSpans.get(el.dataset.c)!.at(-1) === el;
        out += (first ? ids.map(i => `<w:commentRangeStart w:id="${cNum.get(i)}"/>`).join('') : '') + runs(el, r)
          + (last ? ids.map(i => `<w:commentRangeEnd w:id="${cNum.get(i)}"/><w:r><w:rPr><w:rStyle w:val="CommentReference"/></w:rPr><w:commentReference w:id="${cNum.get(i)}"/></w:r>`).join('') : '');
        continue;
      }
      /* a citation: Word's CITATION field, showing what is shown here */
      if (el.tagName === 'SPAN' && el.dataset.cite && CITE_OK.test(el.dataset.cite)) { out += wrap(r, FIELD_RUN(x(el.dataset.cite), x(el.textContent || '(?)'), rpr(styleOf(el, r)), isDel(r))); continue; }
      /* an equation: as Word wrote it while it shows the same, else made from what is shown */
      if (el.tagName === 'SPAN' && el.dataset.eq !== undefined) { out += wrap(r, equationXml(el)); continue; }
      /* a content control (Word's form fields): text, a drop-down list, a date or a check box, with its title and tag */
      if (el.tagName === 'SPAN' && el.dataset.cc && /^(text|drop|date|check)$/.test(el.dataset.cc)) {
        const k = el.dataset.cc, base = { ...r }; delete base.hl;
        /* (a date is saved as its words show it; else the date it had) */
        const shown = fieldText(el).trim(), shownDate = realDate(shown) ? shown : dayOf(shown, el.dataset.ccFmt ?? '') ?? (el.dataset.ccOn && realDate(el.dataset.ccOn) ? el.dataset.ccOn : ''), date = formatOf(el.dataset.ccFmt ?? '');
        const items = (el.dataset.ccItems ?? '').split('|').map(v => v.trim()).filter(Boolean).slice(0, 100);
        const kind = k === 'drop' ? `<w:dropDownList>${items.map(v => `<w:listItem w:displayText="${x(v)}" w:value="${x(v)}"/>`).join('')}</w:dropDownList>`
          : k === 'date' ? `<w:date${shownDate ? ` w:fullDate="${shownDate}T00:00:00Z"` : ''}><w:dateFormat w:val="${x(date.fmt.length < 40 ? date.fmt : 'yyyy-MM-dd')}"/><w:lid w:val="${LANG_OK.test(date.lid) ? x(date.lid) : 'en-US'}"/><w:storeMappedDataAs w:val="dateTime"/><w:calendar w:val="gregorian"/></w:date>`
          : k === 'check' ? `<w14:checkbox><w14:checked w14:val="${ticked(el) ? 1 : 0}"/><w14:checkedState w14:val="2612" w14:font="MS Gothic"/><w14:uncheckedState w14:val="2610" w14:font="MS Gothic"/></w14:checkbox>` : '<w:text/>';
        const title = (el.dataset.ccTitle ?? '').slice(0, 64), tag = (el.dataset.ccTag ?? '').slice(0, 64);
        out += `<w:sdt><w:sdtPr>${title ? `<w:alias w:val="${x(title)}"/>` : ''}${tag ? `<w:tag w:val="${x(tag)}"/>` : ''}<w:id w:val="${1 + Math.floor(Math.random() * 2_000_000_000)}"/>${kind}</w:sdtPr><w:sdtContent>${runs(el, base) || wrap(base, `<w:r>${rpr(base)}<w:t xml:space="preserve"> </w:t></w:r>`)}</w:sdtContent></w:sdt>`;
        continue;
      }
      // a footnote's or endnote's mark: Word numbers it itself
      if (el.dataset.fn && el.tagName === 'SUP' && !inBody) continue;
      if (el.dataset.fn && el.tagName === 'SUP') {
        const n = noteText.get(el.dataset.fn);
        if (n) { const list = n.end ? usedEnd : usedFoot; if (!list.includes(n)) list.push(n); const kind = n.end ? 'endnote' : 'footnote'; out += wrap(r, `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:${kind}Reference w:id="${list.indexOf(n) + 1}"/></w:r>`); }
        continue;
      }
      // the page number and the number of pages: fields Word fills in
      /* a cross-reference: Word's REF (the heading's words) or PAGEREF (its page) field to the heading's bookmark */
      /* (one whose heading was deleted stays the words it shows: Word would write an error in its place) */
      if (el.dataset.xref && /^_Ref\w{1,36}$/.test(el.dataset.xref) && doc.body.querySelector(`[data-hid="${el.dataset.xref}"]`)) { out += wrap(r, FIELD_RUN(`${el.dataset.show === 'page' ? 'PAGEREF' : 'REF'} ${el.dataset.xref} \\h`, x(el.textContent || '#'), rpr(styleOf(el, r)), isDel(r))); continue; }
      /* a reference to another bookmark (a figure, a numbered paragraph): its field, while the bookmark is in the text */
      if (el.dataset.ref && SEQ_OK.test(el.dataset.ref)) { out += wrap(r, FIELD_RUN(x(el.dataset.ref), x(el.textContent || '1'), rpr(styleOf(el, r)), isDel(r))); continue; }
      if (el.dataset.ref && REF_OK.test(el.dataset.ref) && inBody) {
        const to = el.dataset.ref.split(' ')[1];
        if (doc.body.querySelector(`[data-bm~="${to}"], [data-hid="${to}"]`)) { out += wrap(r, FIELD_RUN(x(el.dataset.ref), x(el.textContent || '#'), rpr(styleOf(el, r)), isDel(r))); continue; }
      }
      if (/^(page|pages|secpages)$/.test(el.dataset.field ?? '')) { out += wrap(r, FIELD_RUN(({ page: 'PAGE', pages: 'NUMPAGES' } as Record<string, string>)[el.dataset.field!] ?? 'SECTIONPAGES', '1', rpr(styleOf(el, r)), isDel(r))); continue; }
      // a link stays a link in Word (styled as Word shows links): #name goes to a place in the document, anything
      // else (a web page, a mail address, a file next to the document) is an outside link; script links are dropped
      const href = el.tagName === 'A' ? (el.getAttribute('href') ?? '').trim() : '';
      if (href && !/^(javascript|vbscript|data):/i.test(href)) {
        const look = runs(el, { ...styleOf(el, r), color: r.color ?? '0563C1', u: true });
        if (href.startsWith('#')) { if (href.length > 1) { out += `<w:hyperlink w:anchor="${x(href.slice(1))}">${look}</w:hyperlink>`; continue; } }
        else { const rid = `rIdLink${links.length + 1}`; links.push({ rid, url: href }); out += `<w:hyperlink r:id="${rid}">${look}</w:hyperlink>`; continue; }
      }
      if (/^(P|H1|H2|H3|DIV|UL|OL|TABLE|BLOCKQUOTE|PRE)$/.test(el.tagName)) continue; /* blocks inside inline content are handled by the caller */
      out += runs(el, styleOf(el, r));
    }
    return out;
  };
  const image = (img: HTMLImageElement) => {
    const m = /^data:image\/(png|jpeg);base64,(.*)$/.exec(img.getAttribute('src') || '');
    if (!m) return '';
    const bytes = fromBase64(m[2]); if (!bytes) return '';
    const sz = imageSize(bytes);
    // a width of 50% is half the text width, not 50 points
    const maxW = textWidth, sw = img.style.width, w = Math.min(maxW, /%$/.test(sw) ? (maxW * parseFloat(sw)) / 100 : parseFloat(sw) || sz.w * 0.75), h = w * (sz.h / Math.max(1, sz.w));
    const n = media.length + hfMedia.length + 1, name = `image${n}.${m[1] === 'png' ? 'png' : 'jpeg'}`, rid = `rIdImg${n}`, id = pid++;
    media.push({ name, bytes, rid });
    /* a picture text flows round (left or right of the column): Word's square wrapping, anchored to its paragraph */
    const wrap = img.dataset.wrap === 'left' || img.dataset.wrap === 'right' ? img.dataset.wrap : '';
    const open = wrap ? `<wp:anchor distT="0" distB="76200" distL="${wrap === 'right' ? 114300 : 0}" distR="${wrap === 'left' ? 114300 : 0}" simplePos="0" relativeHeight="${251658240 + id}" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:align>${wrap}</wp:align></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="${EMU(w)}" cy="${EMU(h)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapSquare wrapText="bothSides"/>` : `<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${EMU(w)}" cy="${EMU(h)}"/>`;
    /* a floating picture from the file, still floating as read: marked, so saving into the file puts Word's own back
       (its position and wrapping), scaled when resized here */
    const fl = opts.keep ? /^(float|left|right|inline|ole):(\d+)$/.exec(img.dataset.fl ?? '') : null, readW = fl ? Number(fl[2]) : 0;
    const mark = fl && (img.dataset.wrap ?? '') === (fl[1] === 'left' || fl[1] === 'right' ? fl[1] : '') ? `<!--PBF:${readW > 0 && /px$/.test(sw) ? +(parseFloat(sw) / readW).toFixed(4) : readW > 0 && /%$/.test(sw) ? +(w / readW).toFixed(4) : 1}-->` : '';
    const pictureRun = `<w:r>${mark}<w:drawing>${open}<wp:docPr id="${id}" name="Picture ${id}"/>${wrap ? '<wp:cNvGraphicFramePr/>' : ''}<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${EMU(w)}" cy="${EMU(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>${wrap ? '</wp:anchor>' : '</wp:inline>'}</w:drawing></w:r>`;
    /* a chart made here: Word's own chart with its numbers, so it can be changed there; the picture of it beside it, for
       programs that do not draw charts (and for this one, which shows the picture) */
    const spec = inBody && !mark ? readSpec(img.dataset.chart) : null;
    if (spec) {
      const cn = charts.length + 1, cid = pid++; charts.push({ rid: `rIdChart${cn}`, name: `chart${cn}.xml`, xml: chartPart(spec) });
      return `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing>${open}<wp:docPr id="${cid}" name="Chart ${cn}"${spec.title ? ` descr="${x(spec.title)}"` : ''}/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rIdChart${cn}"/></a:graphicData></a:graphic></wp:${wrap ? 'anchor' : 'inline'}></w:drawing></mc:Choice><mc:Fallback>${pictureRun.replace(/^<w:r>|<\/w:r>$/g, '')}</mc:Fallback></mc:AlternateContent></w:r>`;
    }
    return pictureRun;
  };
  // paragraph properties in the order Word's file format sets: style, page break, numbering, direction, spacing,
  // indents, alignment. num: the list numbering; fallback: the style when the element names none; indent: a left
  // indent (points) when the element has none of its own
  /* read from the file, and not a new paragraph made with Enter after one that was (it takes that one's mark with it) */
  const fromFile = (el: HTMLElement) => { const at = el.closest('[data-ox]'); return !!at && at.previousElementSibling?.getAttribute('data-ox') !== at.getAttribute('data-ox'); };
  const ppr = (el: HTMLElement, num = '', fallback = '', indent = 0) => {
    /* (a body paragraph read from a style of the file's own goes back with that style) */
    /* (and a heading of level 4 to 9, shown here as level 3, with its own) */
    const kept = (!el.dataset.style || el.dataset.style === 'normal' || (el.dataset.style === 'h3' && opts.keep)) && el.dataset.pstyle && /^[\w-]{1,80}$/.test(el.dataset.pstyle) ? el.dataset.pstyle : '';
    const st = el.style, s = kept || (el.dataset.style ? HEAD[el.dataset.style] : '') || (el.tagName === 'H1' ? 'Heading1' : el.tagName === 'H2' ? 'Heading2' : el.tagName === 'H3' ? 'Heading3' : '') || fallback;
    // a right-to-left paragraph: Word's right and left are its end and start, so text set right needs no alignment
    /* (typed here, with no direction set: the way Write shows it, by its first letter; one read from a file keeps the file's) */
    const dir = el.closest('[dir]')?.getAttribute('dir'), rtl = dir ? dir.toLowerCase() === 'rtl' : !fromFile(el) && (inBody || !opts.keep) && fromRight(el.textContent ?? '');
    const jc = rtl ? ({ center: 'center', justify: 'both', left: 'right' } as Record<string, string>)[st.textAlign] : ({ center: 'center', right: 'right', justify: 'both' } as Record<string, string>)[st.textAlign];
    const size = px(st.fontSize) || 11, len = (v: string) => length(v, size, textWidth);
    const sp = [st.marginTop && `w:before="${TW(Math.max(0, len(st.marginTop)))}"`, st.marginBottom && `w:after="${TW(Math.max(0, len(st.marginBottom)))}"`, st.lineHeight && !Number.isNaN(Number(st.lineHeight)) && `w:line="${Math.round(Number(st.lineHeight) * 240)}" w:lineRule="auto"`].filter(Boolean).join(' ');
    // a left indent and a first-line indent (or a hanging one, written as a negative text-indent)
    const left = st.marginLeft ? len(st.marginLeft) : indent, first = st.textIndent ? len(st.textIndent) : 0;
    const ind = left || first ? `<w:ind${left ? ` w:left="${TW(left)}"` : ''}${first > 0 ? ` w:firstLine="${TW(first)}"` : first < 0 ? ` w:hanging="${TW(-first)}"` : ''}/>` : '';
    return `<w:pPr>${s ? `<w:pStyle w:val="${s}"/>` : ''}${el.dataset.break && !(opts.keep && el.dataset.sect && inBody) ? '<w:pageBreakBefore/>' : ''}${num}${rtl ? '<w:bidi/>' : ''}${sp ? `<w:spacing ${sp}/>` : ''}${ind}${jc ? `<w:jc w:val="${jc}"/>` : ''}${el.dataset.mk ? `<w:rPr>${endMark(el)}</w:rPr>` : ''}</w:pPr>`;
  };
  const BLOCK = /^(P|H1|H2|H3|H4|H5|H6|DIV|UL|OL|LI|TABLE|BLOCKQUOTE|PRE|SECTION|ARTICLE|HEADER|FOOTER|MAIN|ASIDE|FIGURE|NAV)$/;
  const hasBlock = (el: Element) => [...el.children].some(c => BLOCK.test(c.tagName));
  const some = (nodes: Node[]) => nodes.some(n => n.nodeType === 1 || (n.nodeType === 3 && (n as Text).data.trim()));
  const FMTS = ['bullet', 'decimal', 'lowerLetter', 'upperLetter', 'lowerRoman', 'upperRoman'];
  /* each list as planned (docx-lists.ts), so the file counts what the page shows; one numbering in the file for each */
  const plans = new WeakMap<Node, Map<Element, Planned>>(), ids = new Map<FileList, number>();
  const planOf = (el: Element): Planned => { const root = el.getRootNode() as Document | DocumentFragment | Element, m = plans.get(root) ?? planLists(root as ParentNode); plans.set(root, m); return m.get(el) ?? planLists({ querySelectorAll: () => [el] } as unknown as ParentNode).get(el)!; };
  const listOf = (el: HTMLElement): string => {
    /* (in a file made new, a list is at the level it is shown at; saved into its own file it keeps the file's) */
    const { list, lvl: own } = planOf(el), up = opts.keep ? 0 : Math.min(list.deeper ?? 0, 9 - list.lv.length), lvl = own + up;
    const lv = up ? [...Array<undefined>(up).fill(undefined), ...list.lv.map(l => l && { ...l, text: l.text.replace(/%([1-9])/g, (_m, k: string) => `%${Number(k) + up}`) })] : list.lv, def = lv[lvl]!, kind = kindOf(def.fmt); let num = ids.get(list);
    if (num === undefined) {
      if (kind === 'bullet' && !list.key && !list.tree) num = 1;
      else {
        num = 7 + restarts.length; const plain = !list.key && !list.tree && def.text === `%${lvl + 1}.`, f = FMTS.indexOf(kind), top = plain ? lvl : lv.findIndex(l => l);
        if (!plain) ownNums.push({ lv });
        restarts.push({ id: num, abs: !plain ? 11 + ownNums.length : lvl ? 6 + f : f, lvl: top, start: lv[top]!.start });
      }
      ids.set(list, num);
    }
    let out = ''; const as = { num, kind, ...(list.key ? { key: list.key } : {}) };
    for (const li of el.children) out += li.tagName === 'LI' ? item(li as HTMLElement, lvl, as) : blocks({ childNodes: [li] } as unknown as Element, lvl, as);
    return out;
  };
  // a list item: its first paragraph carries the number; paragraphs, tables and lists after it in the same item stay
  // in the item (indented under it, no number of their own)
  /* a heading a cross-reference points at carries its bookmark (each name once in the document; ids above the range
     Word's own bookmarks and comments use in the parts kept from an original file) */
  const marked = new Set<string>();
  const mark = (el: HTMLElement, content: string) => {
    const hid = /^H[1-3]$/.test(el.tagName) && /^_Ref\w{1,36}$/.test(el.dataset.hid ?? '') ? el.dataset.hid! : '';
    /* (and the paragraph's other bookmarks as read) */
    const names = [hid, ...(el.dataset.bm ?? '').split(' ').filter(n => /^[\p{L}_][\p{L}\p{M}\p{N}_.-]{0,39}$/u.test(n))].filter(n => n && !marked.has(n));
    for (const n of names) { marked.add(n); const id = bmId++; content = `<w:bookmarkStart w:id="${id}" w:name="${n}"/>${content}<w:bookmarkEnd w:id="${id}"/>`; }
    return content;
  };
  const onlyLists = (li: HTMLElement) => [...li.childNodes].every(n => (n.nodeType === 1 && /^(UL|OL)$/.test((n as HTMLElement).tagName)) || (n.nodeType === 3 && !(n.textContent ?? '').trim()));
  const item = (li: HTMLElement, level: number, list: { num: number; kind?: string; key?: string }): string => {
    /* (what held a list that was moved out, Shift+Tab: no item of its own) */
    if (li.style.listStyleType === 'none' && !li.childNodes.length) return '';
    let out = '', first = true, pend: Node[] = [];
    const numPr = `<w:numPr><w:ilvl w:val="${Math.min(level, 8)}"/><w:numId w:val="${list.num}"${opts.keep && inBody && list.kind ? `${list.key ? ` w:pbl="${list.key}"` : ''} w:pbf="${list.kind}"` : ''}/></w:numPr>`;
    const para = (el: HTMLElement, content: string) => { out += `<w:p>${ppr(el, first ? numPr : '', 'ListParagraph', first ? 0 : 18 + Math.min(level, 8) * 18)}${content}</w:p>`; first = false; };
    const flush = (force = false) => { if (some(pend) || (force && first)) { const c = runs({ childNodes: pend } as unknown as Node, styleOf(li, {})); para(li, first ? mark(li, c) : c); } pend = []; };
    for (const n of li.childNodes) {
      const el = n as HTMLElement;
      if (n.nodeType !== 1 || !BLOCK.test(el.tagName)) { pend.push(n); continue; }
      /* (the line break the browser leaves before a list in an item is no line of the item) */
      if (/^(UL|OL)$/.test(el.tagName) && pend.length > 1 && some(pend)) { const at = pend.findLastIndex(q => q.nodeType !== 3 || !!(q as Text).data.trim()); if (at > 0 && (pend[at] as HTMLElement).tagName === 'BR') pend.splice(at, 1); }
      flush(el.tagName === 'TABLE');
      /* an item that is only a list inside it (a level-2 heading in Word's outline numbering) gives no empty numbered
         paragraph of its own: the inner list's first item is the next number down */
      if (el.tagName === 'UL' || el.tagName === 'OL') { if (first && !onlyLists(li)) para(li, ''); first = false; out += listOf(el); }
      else if (el.tagName === 'TABLE') out += table(el as HTMLTableElement) + after(el);
      else if (hasBlock(el)) { if (first) para(li, ''); out += blocks(el); }
      else para(el, mark(el, runs(el, styleOf(el, styleOf(li, {})))));
    }
    flush(true);
    return out;
  };
  // block content as paragraphs and tables; text and inline elements side by side make one paragraph. dflt: the
  // style of paragraphs that name none (a quote's paragraphs are quotes)
  /* blocks read from the original and not changed since (their fingerprint is as it was): marked, so saving into the
     original puts Word's own XML back in their place */
  const kept = new Map<Element, Element[]>(), keptAll = new Set<Element>();
  const changed = new Map<Element, { i: string; els: Element[] }>(), changedAll = new Set<Element>(), wrapped = new Set<string>();
  const added = new Map<Element, { i: string; at: string; els: Element[] }>(), addedAll = new Set<Element>();
  if (opts.keep) {
    const groups: { i: string; f: string; els: Element[] }[] = [];
    for (const e of [...doc.body.children]) {
      const m = /^(\d+(?:-\d+)?):(\w+)$/.exec(e.getAttribute('data-ox') ?? '');
      if (!m) continue;
      const last = groups[groups.length - 1];
      if (last && last.i === m[1] && last.els[last.els.length - 1].nextElementSibling === e) last.els.push(e); else groups.push({ i: m[1], f: m[2], els: [e] });
    }
    const seen = new Set<string>();
    const keep = (g: { i: string }, els: Element[]) => { seen.add(g.i); kept.set(els[0], els); els.forEach(e => keptAll.add(e)); };
    if (!opts.rewrite) for (const g of groups) {
      if (seen.has(g.i)) continue;
      g.f = g.f.replace(/^[SC]/, '');
      if (fingerprint(g.els) === g.f) { keep(g, g.els); continue; }
      /* a paragraph split with Enter: the new one carries the same mark; the part still as read is kept */
      for (let k = g.els.length - 1; k > 0; k--) {
        /* (what was added goes with it: into the block, where it is a content control that can hold it) */
        if (fingerprint(g.els.slice(0, k)) === g.f) { keep(g, g.els.slice(0, k)); const x = g.els.slice(k); added.set(x[0], { i: g.i, at: 'end', els: x }); x.forEach(e => addedAll.add(e)); break; }
        if (fingerprint(g.els.slice(g.els.length - k)) === g.f) { keep(g, g.els.slice(g.els.length - k)); const x = g.els.slice(0, g.els.length - k); added.set(x[0], { i: g.i, at: 'start', els: x }); x.forEach(e => addedAll.add(e)); break; }
      }
    }
    /* the other blocks read from the file, changed here: marked too, so what held them in the file (a content control,
       a table's own look) is laid back around them as written new (not a list, nor a section's start) */
    /* (blocks added here between two of one block's parts go with them: a paragraph typed inside a content control) */
    let cur: { i: string; els: Element[] } | null = null, pend: Element[] = [];
    const close = () => { if (cur && !seen.has(cur.i) && !wrapped.has(cur.i)) { wrapped.add(cur.i); changed.set(cur.els[0], cur); cur.els.forEach(e => changedAll.add(e)); } cur = null; pend = []; };
    for (const e of [...doc.body.children]) {
      const i = /^(\d+(?:-\d+)?):/.exec(e.getAttribute('data-ox') ?? '')?.[1];
      if (keptAll.has(e) || (e as HTMLElement).dataset?.sect) { close(); continue; }
      if (!i) { if (cur) pend.push(e); continue; }
      if (cur && cur.i === i) { cur.els.push(...pend, e); pend = []; continue; }
      close(); cur = { i, els: [e] };
    }
    close();
    /* (a kept heading's bookmark is in the file already: a copy of that heading made here does not take its name) */
    for (const e of keptAll) for (const h of [e, ...e.querySelectorAll<HTMLElement>('[data-hid],[data-bm]')] as HTMLElement[]) for (const n of [h.dataset?.hid, ...(h.dataset?.bm ?? '').split(' ')]) if (n) marked.add(n);
  }
  /* written into the original: what only repeats a paragraph's style (as read) is left to the file's own style, so
     paragraphs written here carry no formatting of their own that they did not have */
  if (opts.bases) for (const el of doc.body.querySelectorAll<HTMLElement>('p[data-style],h1[data-style],h2[data-style],h3[data-style],h4[data-style],h5[data-style],h6[data-style]')) {
    if (keptAll.has(el)) continue;
    const base = opts.bases[`${el.dataset.style}|${el.dataset.style === 'normal' ? el.dataset.pstyle ?? '' : ''}`];
    if (!base) continue;
    /* (through an element of its own, so shorthands such as margin are compared side by side) */
    const b = doc.createElement('p'); b.setAttribute('style', base);
    for (const k of [...Array(b.style.length).keys()].map(i => b.style.item(i))) {
      const v = b.style.getPropertyValue(k).trim(), mine = el.style.getPropertyValue(k).trim();
      if (mine && (mine === v || (k === 'color' && hex(mine) === hex(v)))) el.style.removeProperty(k);
    }
  }
  /* the headings' bookmarks a contents links to: those they have, or new ones (a heading kept as Word wrote it takes none) */
  const tocNames: string[] = [];
  if (doc.body.querySelector('div[data-toc]')) {
    const heads = [...doc.body.querySelectorAll<HTMLElement>('h1,h2,h3')].filter(h => !h.closest('[data-toc]') && (h.textContent ?? '').trim());
    const top = (h: Element) => { let e = h; while (e.parentElement && e.parentElement !== doc.body) e = e.parentElement; return e; };
    let free = 910_000_000;
    heads.forEach(h => {
      let name = (h.dataset.bm ?? '').split(' ').find(n => /^_Toc\w{1,30}$/.test(n));
      if (!name && !keptAll.has(top(h))) { while (html.includes(`_Toc${free}`)) free++; name = `_Toc${free++}`; h.dataset.bm = `${h.dataset.bm ?? ''} ${name}`.trim(); }
      tocNames.push(name ?? '');
    });
  }
  /* S: a block with note or comment marks or a page break in it; C: one a page break before it starts (docx-keep.ts) */
  const looksOf = (el: Element) => { const k = /:([SC])/.exec(el.getAttribute('data-ox') ?? '')?.[1]; return k ? `<!--PB${k}-->` : ''; };
  const blocks = (parent: Element, level = 0, list?: { num: number; kind?: string }, dflt = ''): string => {
    let out = '', pend: Node[] = [];
    const flush = () => { if (some(pend)) out += `<w:p>${dflt ? `<w:pPr><w:pStyle w:val="${dflt}"/></w:pPr>` : ''}${runs({ childNodes: pend } as unknown as Node, {})}</w:p>`; pend = []; };
    for (const n of parent.childNodes) {
      const el = n as HTMLElement, t = el.tagName;
      if (parent === doc.body && keptAll.has(el)) {
        const g = kept.get(el); if (!g) continue;
        flush(); out += `<!--PBK:${/^[\d-]+/.exec(el.getAttribute('data-ox')!)![0]}-->${looksOf(el)}${blocks({ childNodes: g } as unknown as Element, level, list, dflt)}<!--/PBK-->`;
        continue;
      }
      if (parent === doc.body && addedAll.has(el)) {
        const g = added.get(el); if (!g) continue;
        flush(); out += `<!--PBA:${g.i}:${g.at}-->${blocks({ childNodes: g.els } as unknown as Element, level, list, dflt)}<!--/PBA-->`;
        continue;
      }
      if (parent === doc.body && changedAll.has(el)) {
        const g = changed.get(el); if (!g) continue;
        flush(); out += `<!--PBX:${g.i}-->${looksOf(el)}${blocks({ childNodes: g.els } as unknown as Element, level, list, dflt)}<!--/PBX-->`;
        continue;
      }
      /* a tracked change holding whole paragraphs: each of them, with every run in it marked */
      if (n.nodeType === 1 && (t === 'INS' || t === 'DEL') && el.dataset.rev && hasBlock(el)) {
        flush();
        outerRev.push({ k: t === 'INS' ? 'ins' : 'del', who: el.dataset.author || 'PDFBrick', when: el.dataset.date && /^\d{4}-\d\d-\d\dT[\d:.]+Z?$/.test(el.dataset.date) ? el.dataset.date : new Date().toISOString().replace(/\.\d+Z$/, 'Z') });
        try { out += blocks(el, level, list, dflt); } finally { outerRev.pop(); }
        continue;
      }
      if (n.nodeType !== 1 || !BLOCK.test(t)) { if (n.nodeType === 1 || n.nodeType === 3) pend.push(n); continue; }
      flush();
      // a section on other paper starts here: the section before it ends with a paragraph holding its settings
      // (an empty paragraph just before it carries them, as Word's own section breaks do, so nothing is added each save)
      /* (a paragraph split with Enter carries its section's start too: the same section, read from the file, starts once) */
      const before = el.previousElementSibling as HTMLElement | null, again = !!el.dataset.sid && before?.dataset.sid === el.dataset.sid && before?.dataset.sect === el.dataset.sect;
      if (parent === doc.body && el.dataset.sect && /^(a4|letter)(-land)?$/.test(el.dataset.sect) && !again) {
        const sp = sectionEnd(el.dataset.sect, el.dataset.sid), empty = /<w:p>(?:<w:pPr>((?:(?!<\/w:pPr>)[\s\S])*)<\/w:pPr>)?<\/w:p>$/.exec(out);
        out = empty ? `${out.slice(0, empty.index)}<w:p><w:pPr>${empty[1] ?? ''}${sp}</w:pPr></w:p>` : `${out}<w:p>${opts.keep ? '<!--PBE-->' : ''}<w:pPr>${sp}</w:pPr></w:p>`;
      }
      /* (a paragraph that is only the place a section starts, before a list or a table: not a blank line of its own) */
      if (el.dataset.so && el.dataset.sect && parent === doc.body && !el.querySelector('img') && !(el.textContent ?? '').trim() && el.nextElementSibling) continue;
      if (t === 'DIV' && el.dataset.toc) out += toc(el);
      else if (t === 'DIV' && el.dataset.txbx) out += textBox(el);
      else if (t === 'UL' || t === 'OL') out += listOf(el);
      else if (t === 'LI') out += item(el, level, list ?? { num: 1 });
      else if (t === 'TABLE') out += table(el as HTMLTableElement) + after(el);
      else if (hasBlock(el)) out += blocks(el, level, list, t === 'BLOCKQUOTE' ? 'Quote' : dflt);
      else out += `<w:p>${ppr(el, '', t === 'BLOCKQUOTE' ? 'Quote' : dflt)}${mark(el, runs(el, styleOf(el, {})))}</w:p>`;
    }
    flush();
    return out;
  };
  // a table of contents: Word's TOC field over the headings (levels 1 to 3, as links), its entries as laid out last
  // (Word brings them up to date when asked: Update field)
  const toc = (el: HTMLElement): string => {
    // its entries: rows (words, page) as laid out, or lines read from a Word file
    const rows = [...el.querySelectorAll<HTMLTableRowElement>('tr')];
    const lines: HTMLElement[] = rows.length ? rows : [...el.querySelectorAll<HTMLElement>('p')];
    /* each entry goes to its heading (Word's _Toc bookmark), while there is one for each */
    const to = tocNames.length === lines.length ? tocNames : [];
    const entry = (p: HTMLElement, at: number) => { const c0 = (p as HTMLTableRowElement).cells?.[0], lvl = Math.min(9, Math.round((parseFloat(c0 ? c0.style.paddingLeft : p.style.marginLeft) || 0) / 16) + 1), [words, num] = c0 ? [c0.textContent ?? '', (p as HTMLTableRowElement).cells[1]?.textContent ?? ''] : ((t: string) => { const at = t.lastIndexOf('\t'); return at < 0 ? [t, ''] : [t.slice(0, at), t.slice(at + 1)]; })(p.textContent ?? ''); const [a, z] = to[at] ? [`<w:hyperlink w:anchor="${to[at]}" w:history="1">`, '</w:hyperlink>'] : ['', '']; return `<w:p><w:pPr><w:pStyle w:val="TOC${lvl}"/><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${TW(textWidth)}"/></w:tabs></w:pPr>${a}<w:r><w:t xml:space="preserve">${x(words ?? '')}</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>${x(num ?? '')}</w:t></w:r>${z}</w:p>`; };
    const instr = TOC_OK.test(el.dataset.instr ?? '') ? el.dataset.instr! : 'TOC \\o "1-3" \\h \\z \\u';
    const begin = `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${x(instr)} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`;
    if (!lines.length) return `<w:p>${begin}<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`;
    const body = lines.map(entry);
    body[0] = body[0].replace(/(<\/w:pPr>)/, m => m + begin);
    body[body.length - 1] = body[body.length - 1].replace(/<\/w:p>$/, '<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>');
    return body.join('');
  };
  // a text box (read from Word, or kept from one): Word's own text box, in line with the text, growing to fit its words
  const textBox = (el: HTMLElement): string => {
    const inner = blocks(el) || '<w:p/>', textW = textWidth, sw = parseFloat(el.style.width);
    const w = Math.min(textW, Number.isFinite(sw) && sw > 20 ? sw : textW), h = Math.max(24, (inner.match(/<w:p[ >]/g) ?? []).length * 16 + 10), id = pid++;
    /* its fill and outline as shown (read from Word's box, or the editor's own light outline) */
    const hex = (v: string) => { const h = /^#([0-9a-f]{6})$/i.exec(v.trim())?.[1]; if (h) return h.toUpperCase(); const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(v.trim()); return m && (m[4] === undefined || Number(m[4]) > 0) ? [m[1], m[2], m[3]].map(n => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('').toUpperCase() : null; };
    const bg = hex(el.style.backgroundColor), bs = el.style.borderTopStyle, bc = hex(el.style.borderTopColor), bw = parseFloat(el.style.borderTopWidth);
    const fillXml = bg ? `<a:solidFill><a:srgbClr val="${bg}"/></a:solidFill>` : '<a:noFill/>';
    const ln = bs === 'none' || bs === 'hidden' || bw === 0 ? '<a:ln><a:noFill/></a:ln>' : `<a:ln w="${Number.isFinite(bw) && bw > 0 ? EMU(Math.min(12, bw)) : 9525}"><a:solidFill><a:srgbClr val="${bc ?? '8E95A1'}"/></a:solidFill></a:ln>`;
    return `<w:p><w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${EMU(w)}" cy="${EMU(h)}"/><wp:docPr id="${id}" name="Text Box ${id}"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:cNvSpPr txBox="1"/><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${EMU(w)}" cy="${EMU(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${fillXml}${ln}</wps:spPr><wps:txbx><w:txbxContent>${inner}</w:txbxContent></wps:txbx><wps:bodyPr rot="0" vert="horz" wrap="square" lIns="76200" tIns="50800" rIns="76200" bIns="50800" anchor="t"><a:spAutoFit/></wps:bodyPr></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing></mc:Choice></mc:AlternateContent></w:r></w:p>`;
  };
  const table = (t: HTMLTableElement) => {
    const cols = Math.max(...[...t.rows].map(r => [...r.cells].reduce((a, c) => a + c.colSpan, 0)), 1);
    const W = textWidth;
    // each column as wide as its cell on the first row says (% or px), the rest shared equally
    const first = [...(t.rows[0]?.cells ?? [])], set: (number | null)[] = [];
    for (const c of first) { const w = c.style.width, v = /%$/.test(w) ? (W * parseFloat(w)) / 100 : /px$/.test(w) ? parseFloat(w) * 0.75 : NaN; for (let k = 0; k < c.colSpan; k++) set.push(Number.isFinite(v) ? v / c.colSpan : null); }
    while (set.length < cols) set.push(null);
    const known = set.reduce<number>((a, v) => a + (v ?? 0), 0), unknown = set.filter(v => v === null).length;
    const widths = set.map(v => v ?? Math.max(18, (W - known) / Math.max(1, unknown))), scale = W / widths.reduce((a, b) => a + b, 0);
    const colW = widths.map(v => v * scale), spanW = (from: number, n: number) => colW.slice(from, from + n).reduce((a, b) => a + b, 0);
    // each side as the cell shows it (a side the user took off is written as none)
    const side = ({ sd, b }: { sd: string; b: string }) => (!b || /none/.test(b) ? `<w:${sd} w:val="nil"/>` : `<w:${sd} w:val="single" w:sz="4" w:color="${hex(b.replace(/^.*?(rgb|#)/, '$1')) || '000000'}"/>`);
    const border = (c: HTMLElement) => {
      const sides = (['top', 'left', 'bottom', 'right'] as const).map(sd => { const b = c.style.getPropertyValue(`border-${sd}`) || c.style.border; return { sd, b }; });
      /* (a table of the file's own: the sides not set on the cell are left to the table, not written as the light grid
         they show here) */
      const set = opts.keep && t.dataset.grid && c.dataset.bd ? sides.filter(q => new RegExp(`(^|;)${q.sd}:`).test(c.dataset.bd!)) : sides;
      if (set !== sides && set.length) return `<w:tcBorders>${set.map(side).join('')}</w:tcBorders>`;
      if (sides.every(q => !q.b || /none/.test(q.b))) return c.dataset.bd ? `<w:tcBorders>${sides.map(q => `<w:${q.sd} w:val="nil"/>`).join('')}</w:tcBorders>` : '';
      return `<w:tcBorders>${sides.map(side).join('')}</w:tcBorders>`;
    };
    // a cell spanning rows: Word keeps a continuation cell in each row below (vMerge), or every later cell shifts left
    const below: { left: number; span: number }[] = []; /* per grid column: rows still covered from above */
    const cellXml = (c: HTMLTableCellElement, col: number) => `<w:tc><w:tcPr><w:tcW w:w="${TW(spanW(col, c.colSpan))}" w:type="dxa"/>${c.colSpan > 1 ? `<w:gridSpan w:val="${c.colSpan}"/>` : ''}${c.rowSpan > 1 ? '<w:vMerge w:val="restart"/>' : ''}${border(c)}${hex(c.style.backgroundColor) ? `<w:shd w:val="clear" w:color="auto" w:fill="${hex(c.style.backgroundColor)}"/>` : ''}</w:tcPr>${(c.querySelector('p,ul,ol,h1,h2,h3,table,blockquote,div,pre') ? blocks(c) : `<w:p><w:pPr>${c.dataset.pstyle && /^[\w-]{1,80}$/.test(c.dataset.pstyle) ? `<w:pStyle w:val="${c.dataset.pstyle}"/>` : ''}<w:spacing w:before="0" w:after="0"/></w:pPr>${runs(c, styleOf(c, { color: hex(c.style.color) || undefined, b: isBold(c.style.fontWeight) }))}</w:p>`) || '<w:p/>'}</w:tc>`;
    const cont = (span: number, col: number) => `<w:tc><w:tcPr><w:tcW w:w="${TW(spanW(col, span))}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}<w:vMerge/></w:tcPr><w:p/></w:tc>`;
    const rows = [...t.rows].map((tr, ri) => {
      let out = '', col = 0;
      /* the heading row repeated on each page, and a row's height (at least) */
      const hpx = parseFloat(tr.style.height), heads = Math.max(0, Math.min(10, Number(t.dataset.repeat) || 0));
      /* (in the schema's order: trHeight, then tblHeader) */
      const trPr = `${hpx > 0 ? `<w:trHeight w:val="${TW(hpx * 0.75)}"${tr.dataset.hrule === 'exact' ? ' w:hRule="exact"' : ''}/>` : ''}${ri < heads ? '<w:tblHeader/>' : ''}${endMark(tr)}`;
      if (trPr) out += `<w:trPr>${trPr}</w:trPr>`;
      const take = () => { while (below[col]?.left > 0) { const b = below[col]; out += cont(b.span, col); b.left--; col += b.span; } };
      for (const c of [...tr.cells]) {
        take();
        out += cellXml(c, col);
        if (c.rowSpan > 1) below[col] = { left: c.rowSpan - 1, span: c.colSpan };
        col += c.colSpan;
      }
      take();
      return `<w:tr>${out}</w:tr>`;
    }).join('');
    /* Header row and Banded rows (Table Design), as Word's own table style options: written for a table made here or
       one whose options were changed here (a table of the file's own keeps its own: office/docx-keep.ts) */
    const look = t.dataset.header !== undefined || t.dataset.banded !== undefined ? lookXml({ firstRow: t.dataset.header !== '0', lastRow: false, firstColumn: false, lastColumn: false, noHBand: t.dataset.banded === '0', noVBand: true }) : '';
    return `<w:tbl><w:tblPr>${t.dataset.tstyle && /^[\w-]{1,80}$/.test(t.dataset.tstyle) ? `<w:tblStyle w:val="${t.dataset.tstyle}"/>` : ''}${t.dataset.fit === 'contents' ? '<w:tblW w:w="0" w:type="auto"/>' : `<w:tblW w:w="${TW(W)}" w:type="dxa"/>`}<w:tblLayout w:type="${t.dataset.fit === 'contents' ? 'autofit' : 'fixed'}"/>${look}</w:tblPr><w:tblGrid>${colW.map(w => `<w:gridCol w:w="${TW(w)}"/>`).join('')}</w:tblGrid>${rows}</w:tbl>`;
  };
  // sections: each one's page size, the first's settings marked where the headers' references go
  const PAPERS: Record<string, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };
  /* each section's paper and the id of its own settings; its sectPr is written once the headers are known */
  const secList: { size: [number, number]; sid?: string }[] = [{ size: [page.w, page.h] }];
  const pgXml = (z: [number, number]) => `<w:pgSz w:w="${TW(z[0])}" w:h="${TW(z[1])}"${z[0] > z[1] ? ' w:orient="landscape"' : ''}/>`;
  const sectionEnd = (next: string, sid?: string) => {
    const [paperName, land] = next.split('-'), base = PAPERS[paperName] ?? PAPERS.a4, z: [number, number] = land ? [base[1], base[0]] : [base[0], base[1]];
    const xml = `\u0000S${secList.length - 1}\u0000`;
    secList.push({ size: z, ...(sid && /^[\w-]{1,40}$/.test(sid) ? { sid } : {}) });
    return xml;
  };
  let body0 = blocks(doc.body) || '<w:p/>';
  /* comments whose words are gone: a mark at the start of the document, so their words are not lost */
  if (unanchored.length) {
    const marks = unanchored.map(i => `<w:commentRangeStart w:id="${cNum.get(i)}"/><w:commentRangeEnd w:id="${cNum.get(i)}"/><w:r><w:rPr><w:rStyle w:val="CommentReference"/></w:rPr><w:commentReference w:id="${cNum.get(i)}"/></w:r>`).join('');
    const m = /^<w:p>(<w:pPr>(?:(?!<\/w:pPr>)[\s\S])*<\/w:pPr>)?/.exec(body0);
    body0 = m ? `${m[0]}${marks}${body0.slice(m[0].length)}` : `<w:p>${marks}</w:p>${body0}`;
  }
  /* note marks belong to the body: one in a header or a note is left out (it would point at no note) */
  inBody = false;
  // headers and footers: each its own part, with its own pictures and links
  const hf = page.hf ?? {}, hfParts: { key: (typeof HF_KEYS)[number]; file: string; xml: string; rels: string; sec: number; rid: string }[] = [];
  /* the first section's headers, then those of each later section that has its own (the others go on with the
     headers of the section before, as Word's "link to previous") */
  const ownHf = (i: number) => (i ? (secList[i].sid ? page.sects?.[secList[i].sid!]?.hf : undefined) : page.hf);
  for (let si = 0; si < secList.length; si++) for (const k of HF_KEYS) {
    const p = ownHf(si)?.[k]; if (!p) continue;
    const m0 = media.length, l0 = links.length;
    const part = blocks(new DOMParser().parseFromString(`<body>${p.html}</body>`, 'text/html').body) || '<w:p/>';
    const own = media.splice(m0), ownLinks = links.splice(l0);
    const file = si ? hfFileOf(secList[si].sid!, k) : HF_FILE[k];
    hfParts.push({ key: k, file, sec: si, rid: si ? `rIdHF${si}_${k}` : `rIdHF_${k}`, xml: part, rels: `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${own.map(m => `<Relationship Id="${m.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join('')}${ownLinks.map(l => `<Relationship Id="${l.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${x(l.url)}" TargetMode="External"/>`).join('')}</Relationships>` });
    hfMedia.push(...own);
  }
  // the notes, each a paragraph or more starting with its number mark; Word keeps its separator lines as notes -1 and 0
  const noteParts: { kind: 'footnote' | 'endnote'; xml: string; rels: string }[] = [];
  for (const [kind, list] of [['footnote', usedFoot], ['endnote', usedEnd]] as const) {
    if (!list.length) continue;
    const m0 = media.length, l0 = links.length;
    const items = list.map((n, i) => {
      const body = blocks(new DOMParser().parseFromString(`<body>${n.html}</body>`, 'text/html').body) || '<w:p/>';
      const mark = `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:${kind}Ref/></w:r><w:r><w:t xml:space="preserve"> </w:t></w:r>`;
      const first = body.replace(/^<w:p>(?:<w:pPr>[\s\S]*?<\/w:pPr>)?/, m => `${m}${mark}`).replace(/^<w:p\/>/, () => `<w:p>${mark}</w:p>`);
      return `<w:${kind} w:id="${i + 1}">${first}</w:${kind}>`;
    }).join('');
    const own = media.splice(m0), ownLinks = links.splice(l0); hfMedia.push(...own);
    const sep = `<w:${kind} w:type="separator" w:id="-1"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:separator/></w:r></w:p></w:${kind}><w:${kind} w:type="continuationSeparator" w:id="0"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:continuationSeparator/></w:r></w:p></w:${kind}>`;
    noteParts.push({ kind, xml: `${sep}${items}`, rels: `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${own.map(m => `<Relationship Id="${m.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join('')}${ownLinks.map(l => `<Relationship Id="${l.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${x(l.url)}" TargetMode="External"/>`).join('')}</Relationships>` });
  }
  // comments.xml: each comment's text, its first paragraph starting with Word's comment mark, its last one carrying
  // the paraId that replies and the resolved flag (commentsExtended.xml) point at
  let commentsXml = '', commentsEx = '', commentsRels = '';
  if (cNum.size) {
    const m0 = media.length, l0 = links.length, pid = (i: number) => (0x10000000 + i * 7919).toString(16).toUpperCase().padStart(8, '0');
    const list = (page.comments ?? []).filter(c => cNum.has(c.id));
    commentsXml = list.map(c => {
      const n = cNum.get(c.id)!;
      let body = blocks(new DOMParser().parseFromString(`<body>${c.html}</body>`, 'text/html').body) || '<w:p/>';
      const mark = '<w:r><w:rPr><w:rStyle w:val="CommentReference"/></w:rPr><w:annotationRef/></w:r>';
      body = body.replace(/^<w:p\/>/, '<w:p></w:p>').replace(/^(<w:p>(?:<w:pPr>[\s\S]*?<\/w:pPr>)?)/, `$1${mark}`);
      const lastP = body.lastIndexOf('<w:p>');
      if (lastP >= 0) body = `${body.slice(0, lastP)}<w:p w14:paraId="${pid(n)}" w14:textId="77777777">${body.slice(lastP + 5)}`;
      const who = c.author || 'PDFBrick', initials = who.split(/\s+/).map(w => w[0] ?? '').join('').slice(0, 8);
      return `<w:comment w:id="${n}" w:author="${x(who)}"${c.date ? ` w:date="${x(c.date)}"` : ''} w:initials="${x(initials)}">${body}</w:comment>`;
    }).join('');
    commentsEx = list.map(c => `<w15:commentEx w15:paraId="${pid(cNum.get(c.id)!)}"${c.parent && cNum.has(c.parent) ? ` w15:paraIdParent="${pid(cNum.get(c.parent)!)}"` : ''} w15:done="${c.done ? 1 : 0}"/>`).join('');
    const own = media.splice(m0), ownLinks = links.splice(l0); hfMedia.push(...own);
    commentsRels = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${own.map(m => `<Relationship Id="${m.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join('')}${ownLinks.map(l => `<Relationship Id="${l.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${x(l.url)}" TargetMode="External"/>`).join('')}</Relationships>`;
  }
  // page numbers alone, when there is no footer of its own
  const numFooter = !!page.numbers && !hf.footer;
  const refsOf = (si: number) => [...hfParts.filter(p => p.sec === si).map(p => `<w:${p.key.toLowerCase().endsWith('header') ? 'header' : 'footer'}Reference w:type="${p.key.startsWith('first') ? 'first' : p.key.startsWith('even') ? 'even' : 'default'}" r:id="${p.rid}"/>`), si === 0 && numFooter ? `<w:footerReference w:type="default" r:id="rIdFt"/>` : ''].join('');
  /* each section's settings: its own, or those of the section before it */
  const eff: { m: [number, number, number, number]; hf: HFSet }[] = [];
  const sectXml = (si: number) => {
    const o = si && secList[si].sid ? page.sects?.[secList[si].sid!] : undefined;
    const [mt, mr, mb] = page.sides ?? [page.margin, page.margin, page.margin];
    const m: [number, number, number, number] = o?.margins ?? eff[si - 1]?.m ?? [page.margin, mt, mr, mb], h = (si ? o?.hf ?? eff[si - 1]?.hf : hf) ?? {};
    eff[si] = { m, hf: h };
    const mar = `<w:pgMar w:top="${TW(m[1])}" w:right="${TW(m[2])}" w:bottom="${TW(m[3])}" w:left="${TW(m[0])}" w:header="${TW(h.top ?? m[1] / 2)}" w:footer="${TW(h.bottom ?? m[3] / 2)}" w:gutter="0"/>`;
    const start = si ? o?.start : page.pageStart, fmt = si ? o?.fmt : page.pageFmt;
    const num = start !== undefined || (fmt && fmt !== 'decimal') ? `<w:pgNumType${fmt && fmt !== 'decimal' ? ` w:fmt="${fmt}"` : ''}${start !== undefined ? ` w:start="${start}"` : ''}/>` : '';
    /* (written into the original: which of its sections this is) */
    const was = !opts.keep ? '' : si ? /^s(\d+)$/.exec(secList[si].sid ?? '')?.[1] ?? '' : '0';
    return `<w:sectPr>${was ? `<!--PBS:${was}-->` : ''}${refsOf(si)}${pgXml(secList[si].size)}${mar}${num}${(si ? o?.hf : hf)?.titlePg ? '<w:titlePg/>' : ''}</w:sectPr>`;
  };
  const allSects = secList.map((_, si) => sectXml(si));
  const body = body0.replace(/\u0000S(\d+)\u0000/g, (_, k) => allSects[Number(k)] ?? '');
  /* which of the original's notes and comments each number written here is, for the blocks put back as Word wrote them */
  const from = (k: string, l: [string, number][]) => l.map(([id, n]) => { const o = /^[fec](-?\d+)$/.exec(id)?.[1]; return o === undefined ? '' : `<w:${k}Reference w:was="${o}" w:id="${n}"/>`; }).join('');
  const marks = opts.keep ? `<!--PBI:${from('footnote', usedFoot.map((n, i) => [n.id, i + 1]))}${from('endnote', usedEnd.map((n, i) => [n.id, i + 1]))}${from('comment', [...cNum])}-->` : '';
  const sect = allSects[allSects.length - 1];
  const NS = 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"';
  const sty = (id: string, name: string, css: string, extra = '') => {
    const d = document.createElement('p'); d.setAttribute('style', css);
    const r = styleOf(d, {}); const s = d.style;
    // the schema's order: keepNext, then spacing, then jc, then outlineLvl
    const keep = /<w:keepNext\/>/.test(extra) ? '<w:keepNext/>' : '', outline = /<w:outlineLvl\b[^>]*\/>/.exec(extra)?.[0] ?? '';
    return `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr>${keep}<w:spacing w:before="${TW(px(s.marginTop) || 0)}" w:after="${TW(px(s.marginBottom) || 0)}"/>${s.textAlign === 'center' ? '<w:jc w:val="center"/>' : ''}${outline}</w:pPr>${rpr(r)}</w:style>`;
  };
  /* the table styles named in the text or the headers (their look is written on the cells), so no name points at nothing */
  const named = [html, ...[page.hf, ...Object.values(page.sects ?? {}).map(s => s.hf)].flatMap(h => HF_KEYS.map(k => h?.[k]?.html ?? '')), ...(page.notes ?? []).map(n => n.html)].join('');
  const tableStyles = [...new Set([...named.matchAll(/data-tstyle="([\w-]{1,80})"/g)].map(m => m[1]))];
  const styles = `${XML}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:eastAsia="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="${LANG_OK.test(page.lang ?? '') ? wordLang(page.lang!) : 'en-US'}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${STYLES.filter(s => HEAD[s.id]).map(s => sty(HEAD[s.id], s.label.replace(/^Heading (\d)$/, 'heading $1'), s.css, /^h\d$/.test(s.id) ? `<w:keepNext/><w:outlineLvl w:val="${Number(s.id[1]) - 1}"/>` : '')).join('')}${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => `<w:style w:type="paragraph" w:styleId="TOC${i}"><w:name w:val="toc ${i}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="39"/><w:pPr><w:spacing w:after="100"/><w:ind w:left="${(i - 1) * 220}"/></w:pPr></w:style>`).join('')}<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0"/><w:contextualSpacing/></w:pPr></w:style>${(page.styles ?? []).filter(st => /^[\w-]{1,80}$/.test(st.id) && !/^TOC[1-9]$/.test(st.id) && !['Normal', 'ListParagraph', ...Object.values(HEAD)].includes(st.id)).map(st => sty(st.id, x(st.name), st.css)).join('')}${tableStyles.map(id => `<w:style w:type="table" w:customStyle="1" w:styleId="${id}"><w:name w:val="${id.replace(/([a-z])(?=[A-Z0-9])/g, '$1 ')}"/><w:uiPriority w:val="39"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>`).join('')}</w:styles>`;
  const lvl = (i: number, fmt: string, text: string) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${360 + i * 360}" w:hanging="360"/></w:pPr>${fmt === 'bullet' ? '<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/></w:rPr>' : ''}</w:lvl>`;
  // flat: the same kind of number at every level (for a numbered list inside another list)
  const abs = (id: number, fmt: string, flat = false) => `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="hybridMultilevel"/>${Array.from({ length: 9 }, (_, i) => fmt === 'bullet' ? lvl(i, 'bullet', ['•', '◦', '▪'][i % 3]) : lvl(i, i === 0 || flat ? fmt : ['lowerLetter', 'lowerRoman'][i % 2], `%${i + 1}.`)).join('')}</w:abstractNum>`;
  const fmts = ['bullet', 'decimal', 'lowerLetter', 'upperLetter', 'lowerRoman', 'upperRoman'];
  const numbering = `${XML}<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${fmts.map((f, i) => abs(i, f)).join('')}${fmts.map((f, i) => abs(6 + i, f, true)).join('')}${ownNums.map((o, i) => `<w:abstractNum w:abstractNumId="${12 + i}"><w:multiLevelType w:val="multilevel"/>${Array.from({ length: 9 }, (_, k) => { const l = o.lv[k]; return l ? lvl(k, l.fmt, l.fmt === 'bullet' ? ['•', '◦', '▪'][k % 3] : x(l.text)).replace('<w:start w:val="1"/>', `<w:start w:val="${l.start}"/>`) : lvl(k, 'decimal', `%${k + 1}.`); }).join('')}</w:abstractNum>`).join('')}${fmts.map((_, i) => `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${i}"/></w:num>`).join('')}${restarts.map(r => `<w:num w:numId="${r.id}"><w:abstractNumId w:val="${r.abs}"/><w:lvlOverride w:ilvl="${r.lvl}"><w:startOverride w:val="${r.start}"/></w:lvlOverride></w:num>`).join('')}</w:numbering>`;
  const files: Record<string, string | Uint8Array> = {
    '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>${numFooter ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : ''}${hfParts.map(p => `<Override PartName="/word/${p.file}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${p.file.startsWith('header') ? 'header' : 'footer'}+xml"/>`).join('')}${hf.evenOdd || page.track ? '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' : ''}${noteParts.map(n => `<Override PartName="/word/${n.kind}s.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${n.kind}s+xml"/>`).join('')}${commentsXml ? '<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/><Override PartName="/word/commentsExtended.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml"/>' : ''}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'docProps/core.xml': coreProps(title),
    'word/document.xml': `${XML}<w:document ${NS} mc:Ignorable="w14"><w:body>${marks}${body}${sect}</w:body></w:document>`,
    'word/styles.xml': styles, 'word/numbering.xml': numbering,
    'word/_rels/document.xml.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdSt" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdNum" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>${numFooter ? '<Relationship Id="rIdFt" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' : ''}${hfParts.map(p => `<Relationship Id="${p.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${p.file.startsWith('header') ? 'header' : 'footer'}" Target="${p.file}"/>`).join('')}${hf.evenOdd || page.track ? '<Relationship Id="rIdSet" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' : ''}${noteParts.map(n => `<Relationship Id="rIdNotes_${n.kind}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${n.kind}s" Target="${n.kind}s.xml"/>`).join('')}${commentsXml ? '<Relationship Id="rIdComments" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/><Relationship Id="rIdCommentsEx" Type="http://schemas.microsoft.com/office/2011/relationships/commentsExtended" Target="commentsExtended.xml"/>' : ''}${media.map(m => `<Relationship Id="${m.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join('')}${links.map(l => `<Relationship Id="${l.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${x(l.url)}" TargetMode="External"/>`).join('')}</Relationships>`,
  };
  for (const p of hfParts) { files[`word/${p.file}`] = `${XML}<w:${p.file.startsWith('header') ? 'hdr' : 'ftr'} ${NS}>${p.xml}</w:${p.file.startsWith('header') ? 'hdr' : 'ftr'}>`; files[`word/_rels/${p.file}.rels`] = p.rels; }
  if (commentsXml) {
    files['word/comments.xml'] = `${XML}<w:comments ${NS}>${commentsXml}</w:comments>`;
    files['word/_rels/comments.xml.rels'] = commentsRels;
    files['word/commentsExtended.xml'] = `${XML}<w15:commentsEx xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" mc:Ignorable="w15">${commentsEx}</w15:commentsEx>`;
  }
  for (const n of noteParts) { files[`word/${n.kind}s.xml`] = `${XML}<w:${n.kind}s ${NS}>${n.xml}</w:${n.kind}s>`; files[`word/_rels/${n.kind}s.xml.rels`] = n.rels; }
  // the schema's order: trackRevisions comes before evenAndOddHeaders
  const evenOdd = eff.some(e => e.hf.evenOdd);
  if (evenOdd || page.track) files['word/settings.xml'] = `${XML}<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${page.track ? '<w:trackRevisions/>' : ''}${evenOdd ? '<w:evenAndOddHeaders/>' : ''}</w:settings>`;
  for (const m of hfMedia) files[`word/media/${m.name}`] = m.bytes;
  if (numFooter) files['word/footer1.xml'] = `${XML}<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;
  for (const m of media) files[`word/media/${m.name}`] = m.bytes;
  for (const c of charts) {
    files[`word/charts/${c.name}`] = c.xml;
    files['[Content_Types].xml'] = (files['[Content_Types].xml'] as string).replace('</Types>', () => `<Override PartName="/word/charts/${c.name}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>`);
    files['word/_rels/document.xml.rels'] = (files['word/_rels/document.xml.rels'] as string).replace('</Relationships>', () => `<Relationship Id="${c.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="charts/${c.name}"/></Relationships>`);
  }
  /* the works cited, where Word's Source Manager and bibliography find them */
  if (page.sources?.length) {
    files['customXml/item1.xml'] = sourcesXml(page.sources);
    files['customXml/itemProps1.xml'] = SOURCES_PROPS;
    files['customXml/_rels/item1.xml.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXmlProps" Target="itemProps1.xml"/></Relationships>`;
    files['[Content_Types].xml'] = (files['[Content_Types].xml'] as string).replace('</Types>', '<Override PartName="/customXml/itemProps1.xml" ContentType="application/vnd.openxmlformats-officedocument.customXmlProperties+xml"/></Types>');
    files['word/_rels/document.xml.rels'] = (files['word/_rels/document.xml.rels'] as string).replace('</Relationships>', '<Relationship Id="rIdSources" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXml" Target="../customXml/item1.xml"/></Relationships>');
  }
  /* (floating pictures are marked in the body, the headers and the footers; notes are written as they are) */
  for (const [k, v] of Object.entries(files)) if (!/^word\/(document|header|footer)[^/]*\.xml$/.test(k) && typeof v === 'string' && v.includes('<!--PBF:')) files[k] = v.replace(/<!--PBF:[\d.]+-->/g, '');
  return zip(files);
}

// ---------------------------------------------------------------- .docx → HTML
export interface ImportedDoc { html: string; /** each paragraph style's look from the style alone (style|own style): see htmlToDocx's opts.bases */ bases?: Record<string, string>; page: { w: number; h: number; margin: number; sides?: [number, number, number]; numbers?: boolean; hf?: HFSet; notes?: DNoteText[]; track?: boolean; pageStart?: number; pageFmt?: PageFmt; sects?: Record<string, DSect>; styles?: DStyle[]; sources?: DSource[]; comments?: DComment[]; /** the language the document is checked in (en, fr…) */ lang?: string } }

// symbol fonts: the characters they show for their codes (the common ticks, boxes, bullets, arrows and Greek letters)
const WINGDINGS: Record<number, string> = { 0x6C: '\u25CF', 0x6E: '\u25A0', 0x6F: '\u25A1', 0x71: '\u2751', 0x76: '\u2756', 0xA1: '\u25CB', 0xA7: '\u25AA', 0xA8: '\u25FB', 0xD8: '\u27A2', 0xE0: '\u2192', 0xE8: '\u2794', 0xFB: '\u2718', 0xFC: '\u2714', 0xFD: '\u2612', 0xFE: '\u2611' };
const SYMBOL: Record<number, string> = { 0xA3: '\u2264', 0xA5: '\u221E', 0xAC: '\u2190', 0xAE: '\u2192', 0xB0: '\u00B0', 0xB1: '\u00B1', 0xB3: '\u2265', 0xB4: '\u00D7', 0xB7: '\u2022', 0xB9: '\u2260', 0xD6: '\u221A', 0x22: '\u2200', 0x24: '\u2203', 0x27: '\u220D', 0x2A: '\u2217', 0x2D: '\u2212', 0x40: '\u2245', 0x5C: '\u2234', 0x5E: '\u22A5', 0x7E: '\u223C', 0xA2: '\u2032', 0xA4: '\u2044', 0xAB: '\u2194', 0xAD: '\u2191', 0xAF: '\u2193', 0xB2: '\u2033', 0xB5: '\u221D', 0xB6: '\u2202', 0xB8: '\u00F7', 0xBA: '\u2261', 0xBB: '\u2248', 0xBC: '\u2026', 0xC4: '\u2297', 0xC5: '\u2295', 0xC6: '\u2205', 0xC7: '\u2229', 0xC8: '\u222A', 0xC9: '\u2283', 0xCA: '\u2287', 0xCC: '\u2282', 0xCD: '\u2286', 0xCE: '\u2208', 0xCF: '\u2209', 0xD0: '\u2220', 0xD1: '\u2207', 0xD5: '\u220F', 0xD7: '\u22C5', 0xD8: '\u00AC', 0xD9: '\u2227', 0xDA: '\u2228', 0xDB: '\u21D4', 0xDC: '\u21D0', 0xDD: '\u21D1', 0xDE: '\u21D2', 0xDF: '\u21D3', 0xE5: '\u2211', 0xF2: '\u222B' };
const GREEK_UP = '\u0391\u0392\u03A7\u0394\u0395\u03A6\u0393\u0397\u0399\u03D1\u039A\u039B\u039C\u039D\u039F\u03A0\u0398\u03A1\u03A3\u03A4\u03A5\u03C2\u03A9\u039E\u03A8\u0396';
const GREEK_LO = '\u03B1\u03B2\u03C7\u03B4\u03B5\u03C6\u03B3\u03B7\u03B9\u03D5\u03BA\u03BB\u03BC\u03BD\u03BF\u03C0\u03B8\u03C1\u03C3\u03C4\u03C5\u03D6\u03C9\u03BE\u03C8\u03B6';
export function symChar(font: string, hex: string): string {
  let c = parseInt(hex, 16);
  if (!Number.isFinite(c)) return '';
  // codes from F000 are a symbol font's own; Wingdings is the one most documents use for them
  const own = c >= 0xF000 && c <= 0xF0FF;
  if (own) c -= 0xF000;
  if (/wingdings/i.test(font) || (own && !/^symbol$/i.test(font.trim()) && WINGDINGS[c])) return WINGDINGS[c] ?? '\u25A1';
  if (/^symbol$/i.test(font.trim())) return SYMBOL[c] ?? (c >= 0x41 && c <= 0x5A ? GREEK_UP[c - 0x41] : c >= 0x61 && c <= 0x7A ? GREEK_LO[c - 0x61] : String.fromCharCode(c));
  return String.fromCharCode(c);
}

/** Word's own charts as they come into a PDF: each drawn one (an SVG), how many as a simpler kind (a ring as a pie), and
 *  how many could not be drawn (their numbers are not in the file, or a kind this engine does not know). */
export interface ChartsDrawn { svgs: string[]; simpler: number; missed: number }
/** The picture a chart has in the page until its own is made (sanitizeHtml lets only PNG and JPEG through). */
export const chartMark = (n: number) => `data:image/png;base64,wordchart${n}`;
/** `charts`: for a PDF, Word's charts are drawn from their numbers and counted here. Without it they are not shown, and
 *  saving back keeps them as Word wrote them. */
export function docxToHtml(bytes: Uint8Array, charts?: ChartsDrawn): ImportedDoc {
  const z = safeUnzip(bytes);
  /** Other _Ref bookmarks on a heading, to the one Write keeps for it. */
  const refAlias = new Map<string, string>();
  // the body is the document: without it this is not a Word file (or it is damaged), never a blank page
  if (!z['word/document.xml']) throw new Error(t('it has no document body (word/document.xml): it is damaged or not a Word file'));
  const read = (p: string) => (z[p] ? strFromU8(z[p]) : '');
  const xml = (p: string) => parseSafeXml(read(p) || '<x/>');
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const doc = xml('word/document.xml'), rels = xml('word/_rels/document.xml.rels'), num = xml('word/numbering.xml'), stylesX = xml('word/styles.xml');
  const attr = (el: Element | null | undefined, name: string) => (el?.getAttributeNS(W, name) || el?.getAttribute(`w:${name}`)) ?? null;
  const rAttr = (el: Element | null | undefined, name: string) => (el?.getAttributeNS(RNS, name) || el?.getAttribute(`r:${name}`)) ?? null;
  const kid = (el: Element | null | undefined, name: string) => (el ? [...el.children].find(c => c.localName === name) ?? null : null);
  /* a paragraph's or a row's own tracked change, for data-mk */
  const mkOf = (pr: Element | null) => { const l = [...(pr?.children ?? [])].filter(c => c.localName === 'ins' || c.localName === 'del').map(c => markText(c.localName as 'ins' | 'del', attr(c, 'date') ?? '', (attr(c, 'author') ?? '').replace(/\s+/g, ' '))); return l.length ? ` data-mk="${esc(l.join('\n')).replace(/"/g, '&quot;')}"` : ''; };
  const kids = (el: Element, name: string) => [...el.children].filter(c => c.localName === name);
  const relsOf = (r: Document) => new Map([...r.getElementsByTagName('Relationship')].map(e => [e.getAttribute('Id')!, e.getAttribute('Target')!]));
  /* the relationships of the part being read: the body's, or a header's or footer's while that is read */
  let rel = relsOf(rels);
  // the theme's colours, for text coloured by theme (accent1, text 1…) with no colour of its own written
  const theme = new Map<string, string>();
  /* (a damaged theme is only colours and fonts lost: the document still opens) */
  let themeDoc: Document | null = null;
  try { if (z['word/theme/theme1.xml']) themeDoc = xml('word/theme/theme1.xml'); } catch { /* without it */ }
  if (themeDoc) for (const e of themeDoc.getElementsByTagName('*')) {
    const c = byLocal(e, 'srgbClr')[0]?.getAttribute('val') ?? byLocal(e, 'sysClr')[0]?.getAttribute('lastClr');
    if (c && /^(dk1|lt1|dk2|lt2|accent[1-6]|hlink|folHlink)$/.test(e.localName)) theme.set(e.localName, c);
  }
  /* the theme's fonts: body (minor) and headings (major), for text set in "the theme's font" */
  const themeFont: Record<string, string> = {};
  if (themeDoc) { const td = themeDoc; for (const k of ['minorFont', 'majorFont']) { const f = byLocal(byLocal(td, k)[0] ?? td.createElement('x'), 'latin')[0]?.getAttribute('typeface'); if (f) themeFont[k] = f; } }
  const fontOf = (rf: Element | null): string | null => { if (!rf) return null; const own = attr(rf, 'ascii') ?? attr(rf, 'hAnsi'); if (own) return own; const th = attr(rf, 'asciiTheme') ?? attr(rf, 'hAnsiTheme'); return th ? themeFont[/^major/.test(th) ? 'majorFont' : 'minorFont'] ?? null : null; };
  /* the document's own defaults (docDefaults): its body font, and the spacing after each paragraph and between lines */
  const dDef = byLocal(stylesX, 'docDefaults')[0], dRpr = dDef ? byLocal(dDef, 'rPrDefault')[0] : undefined, dPpr = dDef ? byLocal(dDef, 'pPrDefault')[0] : undefined;
  /* (first the font of Word's Normal style: a letter in Georgia is in Georgia, whatever the theme says) */
  const normal = byLocal(stylesX, 'style').find(s => attr(s, 'type') === 'paragraph' && attr(s, 'default') === '1');
  const docFont = fontOf(kid(kid(normal, 'rPr'), 'rFonts')) ?? fontOf(dRpr ? byLocal(dRpr, 'rFonts')[0] ?? null : null) ?? themeFont.minorFont ?? null;
  const dSp = dPpr ? byLocal(dPpr, 'spacing')[0] : undefined;
  const bases = new Map<string, string>();
  /* the document's language: words in another carry theirs */
  const docLang = dRpr ? attr(byLocal(dRpr, 'lang')[0], 'val') ?? '' : '';
  /* a theme colour made lighter or darker (themeTint, themeShade: how much of the colour stays) */
  const tinted = (c: string, e: Element | null) => {
    const part = (n: string) => { const v = attr(e, n); return v && /^[0-9A-Fa-f]{1,2}$/.test(v) ? parseInt(v, 16) / 255 : null; }, ti = part('themeTint'), sh = part('themeShade');
    if (ti === null && sh === null) return c;
    return [0, 2, 4].map(i => { let v = parseInt(c.slice(i, i + 2), 16); if (ti !== null) v = 255 - (255 - v) * ti; if (sh !== null) v *= sh; return Math.round(v).toString(16).padStart(2, '0'); }).join('').toUpperCase();
  };
  const themeName = (n: string) => ({ text1: 'dk1', dark1: 'dk1', background1: 'lt1', light1: 'lt1', text2: 'dk2', dark2: 'dk2', background2: 'lt2', light2: 'lt2', hyperlink: 'hlink', followedHyperlink: 'folHlink' } as Record<string, string>)[n] ?? n;
  /* a DrawingML colour (a shape's fill or outline): its own, or the theme's made lighter or darker (lumMod, lumOff) */
  const dmlColor = (fill: Element | undefined): string | null => {
    const c = fill ? [...fill.children].find(e => /^(srgbClr|schemeClr|sysClr)$/.test(e.localName)) : undefined; if (!c) return null;
    const v = c.localName === 'srgbClr' ? c.getAttribute('val') : c.localName === 'sysClr' ? c.getAttribute('lastClr') : theme.get(({ tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' } as Record<string, string>)[c.getAttribute('val') ?? ''] ?? c.getAttribute('val') ?? '');
    if (!v || !/^[0-9A-Fa-f]{6}$/.test(v)) return null;
    const num = (n: string) => { const e = [...c.children].find(k => k.localName === n); return e ? Number(e.getAttribute('val')) / 100000 : null; }, mod = num('lumMod'), off = num('lumOff');
    if (mod === null && off === null) return v.toUpperCase();
    /* (in HSL: the lightness scaled and moved, as Office does) */
    const [r, g, b] = [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l0 = (mx + mn) / 2, d = mx - mn;
    const sat = d ? d / (1 - Math.abs(2 * l0 - 1)) : 0, hue = !d ? 0 : mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    const l = Math.min(1, Math.max(0, l0 * (mod ?? 1) + (off ?? 0))), ch = (1 - Math.abs(2 * l - 1)) * sat, xx = ch * (1 - Math.abs((hue % 2) - 1)), m = l - ch / 2;
    const [r1, g1, b1] = hue < 1 ? [ch, xx, 0] : hue < 2 ? [xx, ch, 0] : hue < 3 ? [0, ch, xx] : hue < 4 ? [0, xx, ch] : hue < 5 ? [xx, 0, ch] : [ch, 0, xx];
    return [r1, g1, b1].map(k => Math.round((k + m) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  };
  /* a text box's fill and outline, as its shape has them (Word's newer shape, else its older VML one); what the file
     leaves to the shape's style stays the editor's own light outline */
  const boxLook = (box: Element): string => {
    let sh: Element | null = box.parentElement; while (sh && sh.localName !== 'wsp' && sh.localName !== 'shape') sh = sh.parentElement;
    let fill: string | null | undefined, line: string | null | undefined, lw = 0.75;
    if (sh?.localName === 'wsp') {
      const sp = [...sh.children].find(e => e.localName === 'spPr'), f = sp ? [...sp.children].find(e => /^(noFill|solidFill)$/.test(e.localName)) : undefined, ln = sp ? [...sp.children].find(e => e.localName === 'ln') : undefined;
      if (f) fill = f.localName === 'noFill' ? null : dmlColor(f) ?? undefined;
      const lf = ln ? [...ln.children].find(e => /^(noFill|solidFill)$/.test(e.localName)) : undefined;
      if (lf) line = lf.localName === 'noFill' ? null : dmlColor(lf) ?? undefined;
      if (ln?.getAttribute('w')) lw = Math.max(0.25, Math.min(12, Number(ln.getAttribute('w')) / 12700 || 0.75));
    } else if (sh?.localName === 'shape') {
      const hex = (v: string | null) => (v && /^#?[0-9A-Fa-f]{6}$/.test(v.trim()) ? v.trim().replace('#', '').toUpperCase() : undefined);
      if (/^(f|false)$/i.test(sh.getAttribute('filled') ?? '')) fill = null; else fill = hex(sh.getAttribute('fillcolor'));
      if (/^(f|false)$/i.test(sh.getAttribute('stroked') ?? '')) line = null; else line = hex(sh.getAttribute('strokecolor'));
      const sw = /^([\d.]+)pt$/.exec(sh.getAttribute('strokeweight') ?? ''); if (sw) lw = Math.max(0.25, Math.min(12, Number(sw[1])));
    }
    const edge = line === null ? 'border:none' : `border:${+lw.toFixed(2)}px solid #${line ?? '8E95A1'}`;
    return `${edge}${fill ? `;background-color:#${fill}` : ''}`;
  };
  // numbering: numId → level → format, first number and number text; a list's own start (startOverride) wins
  type Lvl = { fmt: string; start: number; text: string };
  const lvlOf = (l: Element): Lvl => ({ fmt: attr(kid(l, 'numFmt'), 'val') ?? 'decimal', start: Number(attr(kid(l, 'start'), 'val') ?? 1) || 0, text: attr(kid(l, 'lvlText'), 'val') ?? '' });
  const absLvls = new Map<string, Lvl[]>();
  for (const a of byLocal(num, 'abstractNum')) { const ls: Lvl[] = []; for (const l of kids(a, 'lvl')) ls[Number(attr(l, 'ilvl') ?? ls.length)] = lvlOf(l); absLvls.set(attr(a, 'abstractNumId')!, ls); }
  const numLvls = new Map<string, Lvl[]>();
  for (const n of byLocal(num, 'num')) {
    const ls = [...(absLvls.get(attr(kid(n, 'abstractNumId'), 'val') ?? '') ?? [])];
    for (const o of kids(n, 'lvlOverride')) {
      const i = Number(attr(o, 'ilvl') ?? 0), full = kid(o, 'lvl'), so = attr(kid(o, 'startOverride'), 'val');
      if (full) ls[i] = lvlOf(full);
      if (so !== null) ls[i] = { ...(ls[i] ?? { fmt: 'decimal', text: `%${i + 1}.` }), start: Number(so) || 0 };
    }
    numLvls.set(attr(n, 'numId')!, ls);
  }
  // styles: which are headings, and what a style gives its text (through the styles it is based on)
  const styleName = new Map<string, string>(), styleEl = new Map<string, Element>();
  for (const s of byLocal(stylesX, 'style')) { const id = attr(s, 'styleId'); if (id) { styleEl.set(id, s); styleName.set(id, (attr(kid(s, 'name'), 'val') ?? '').toLowerCase()); } }
  const ownStyle = (sid: string) => { const n = styleName.get(sid) ?? sid.toLowerCase(); return /^heading 1|^heading1/.test(n) ? 'h1' : /^heading 2|^heading2/.test(n) ? 'h2' : /^heading [3-9]|^heading[3-9]/.test(n) ? 'h3' : n === 'title' ? 'title' : n === 'subtitle' ? 'subtitle' : /quote/.test(n) ? (/intense/.test(n) ? 'intense' : 'quote') : n === 'no spacing' ? 'nospacing' : n === 'code' ? 'code' : 'normal'; };
  // a style and the ones it is based on, nearest first
  const chain = (sid: string | null) => { const out: string[] = []; for (let id = sid; id && !out.includes(id) && out.length < 20; id = attr(kid(styleEl.get(id), 'basedOn'), 'val')) out.push(id); return out; };
  // a custom style based on a heading is that heading (Chapter Head based on Heading 1 is a heading)
  // …but a style kept out of the outline (Word's TOC Heading, outline level 10) is not a heading, whatever it is based on
  const outOfOutline = (id: string) => attr(kid(kid(styleEl.get(id), 'pPr'), 'outlineLvl'), 'val') === '9' || styleName.get(id) === 'toc heading';
  const styleId = (sid: string | null) => { for (const id of chain(sid)) { if (outOfOutline(id)) return 'normal'; const o = ownStyle(id); if (o !== 'normal') return o; } return 'normal'; };
  const isDefault = (id: string) => attr(styleEl.get(id), 'default') === '1' || id === 'Normal' || id === 'DefaultParagraphFont';
  // the run formatting a paragraph style gives, from the style itself up to the built-in style PDFBrick shows in its own way
  const styleRpr = (sid: string | null) => { const out: Element[] = []; for (const id of chain(sid)) { if (isDefault(id) || ownStyle(id) !== 'normal') break; const r = kid(styleEl.get(id), 'rPr'); if (r) out.push(r); } return out; };
  const charRpr = (sid: string | null) => chain(sid).filter(id => !isDefault(id)).map(id => kid(styleEl.get(id), 'rPr')).filter((r): r is Element => !!r);
  // numbering linked to a paragraph style (Word's way of numbering a style)
  const styleNumPr = (sid: string | null) => { for (const id of chain(sid)) { const n = kid(kid(styleEl.get(id), 'pPr'), 'numPr'); if (n) return n; } return null; };
  const css = (id: string) => STYLES.find(s => s.id === id)?.css ?? STYLES[0].css;
  const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
  // a picture by its relationship id; width in points when the file gives one
  const picture = (rid: string | null, w: number, wrap = '', held = '') => {
    const target = rid ? rel.get(rid) : null, data = target ? z[`word/${target.replace(/^\.?\//, '')}`] ?? z[target.replace(/^\//, '')] : null;
    // PNG and JPEG as they are; the other kinds (GIF, BMP, WebP, SVG, Windows drawings) as the PNG made of them before
    const kind = target ? (/\.png$/i.test(target) ? 'png' : /\.jpe?g$/i.test(target) ? 'jpeg' : '') : '', drawn = data && !kind ? shownAs(data) : null;
    if (!data || !target || !(kind || drawn)) return '';
    const fl = wrap ? `float:${wrap};margin:${wrap === 'left' ? '0 9px 6px 0' : '0 0 6px 9px'}` : '';
    return `<img src="${drawn ?? `data:image/${kind};base64,${toBase64(data)}`}"${wrap ? ` data-wrap="${wrap}"` : ''}${held ? ` data-fl="${held}:${Math.round(w)}"` : ''}${w || fl ? ` style="${[w ? `width:${Math.round(w)}px` : '', fl].filter(Boolean).join(';')}"` : ''}>`;
  };
  /** One of Word's own charts, drawn from the numbers kept in it, as wide as Word has it (never wider than a page). One in
   *  a header, a footer or a note is not drawn. */
  const wordChart = (chart: Element, ext: Element | undefined, wrap: string): string => {
    const target = rel.get(rAttr(chart, 'id') ?? ''), part = target ? z[`word/${target.replace(/^\.?\//, '')}`] ?? z[target.replace(/^\//, '')] : undefined;
    const spec = part ? chartSpecFromXml(strFromU8(part)) : null; if (!spec || rel !== bodyRel) { charts!.missed++; return ''; }
    const w0 = Number(ext?.getAttribute('cx')) / 12700 || 440, h0 = Number(ext?.getAttribute('cy')) / 12700 || w0 * 0.6, w = Math.max(80, Math.min(600, w0)), h = Math.max(60, h0 * w / w0);
    const n = charts!.svgs.push(chartSvg(spec.type, spec.data, spec.title, w, h, spec.opts)) - 1; if (spec.was) charts!.simpler++;
    return `<img alt="${esc(spec.title).replace(/"/g, '&quot;')}" src="${chartMark(n)}" style="width:${Math.round(w)}px${wrap ? `;float:${wrap};margin:${wrap === 'left' ? '0 9px 6px 0' : '0 0 6px 9px'}` : ''}">`;
  };
  const runHtml = (r: Element, inherited: Element[]): string => {
    const own = kid(r, 'rPr');
    // the run's own formatting first, then its character style's, then its paragraph style's
    const prs = [...(own ? [own] : []), ...charRpr(attr(kid(own, 'rStyle'), 'val')), ...inherited];
    const get = (n: string) => { for (const p of prs) { const e = kid(p, n); if (e) return e; } return null; };
    const on = (n: string) => { const e = get(n); return !!e && attr(e, 'val') !== '0' && attr(e, 'val') !== 'false'; };
    // hidden text (Word's "hidden" font setting) stays hidden; the opening note says the file has it
    if (on('vanish')) return '';
    let s = '';
    // a text box in the run (Word's own, or an older VML one; Word writes both, the newer first): its text is read as
    // a bordered block after the paragraph it is anchored in, where it can be read and edited
    /* every box in the run (two side by side, a group of them), each once: Word's older copy of them (the Fallback)
       is left out, and a box inside a box is read with the box it is in */
    const up = (e: Element, name: string) => { for (let a = e.parentElement; a && a !== r; a = a.parentElement) if (a.localName === name) return true; return false; };
    const boxes = byLocal(r, 'txbxContent').filter(b => !up(b, 'Fallback') && !up(b, 'txbxContent'));
    if (boxes.length) {
      const ext = byLocal(r, 'extent')[0], w = ext && boxes.length === 1 ? Number(ext.getAttribute('cx')) / 12700 : 0;
      const made = boxes.map(box => {
        /* the box's own boxes go inside it, after the paragraph they are in */
        const outer = pendingBoxes; pendingBoxes = [];
        try { return `<div data-txbx="1" style="${boxLook(box)};padding:4px 6px;margin:6px 0${w > 20 ? `;width:${Math.round(w)}px` : ''}">${bodyHtml(box)}</div>`; } finally { pendingBoxes = outer; }
      });
      pendingBoxes.push(...made);
      return '';
    }
    /* a chart with a picture of it beside it (as Write saves one): the picture is shown, with the chart's numbers */
    /* any other choice of two (mc:AlternateContent, as LibreOffice writes every picture and Word a picture with
       effects): the newer one when it holds a picture, else the older copy (Fallback) when that holds one; else it is
       not shown (the opening note says so) and saving back puts it back as written */
    const altPic = (c: Element) => {
      if (byLocal(c, 'chart').length) { const fb = kid(c, 'Fallback'); return fb && byLocal(fb, 'blip').length ? fb : charts ? kid(c, 'Choice') : null; }
      const ch = kid(c, 'Choice'), fb = kid(c, 'Fallback');
      if (ch && byLocal(ch, 'pic').some(p => byLocal(p, 'blip').length)) return ch;
      return fb && (byLocal(fb, 'blip').length || byLocal(fb, 'imagedata').length) ? fb : null;
    };
    const parts = [...r.children].flatMap(c => { const alt = c.localName === 'AlternateContent' ? altPic(c) : null; return alt ? [...alt.children] : [c]; });
    for (const c of parts) {
      if (c.localName === 't' || c.localName === 'delText') s += esc(c.textContent ?? '');
      // a tab stays a tab (kept as written, four spaces wide), not a fixed space
      else if (c.localName === 'tab') s += '<span style="white-space:pre">\t</span>';
      else if (c.localName === 'br') s += attr(c, 'type') === 'page' ? '' : '<br>';
      // a carriage return is a line break; a non-breaking hyphen and an optional one keep their places; a symbol (a
      // tick from a symbol font) becomes the character it shows
      else if (c.localName === 'cr') s += '<br>';
      else if (c.localName === 'noBreakHyphen') s += '\u2011';
      else if (c.localName === 'softHyphen') s += '\u00AD';
      else if (c.localName === 'sym') s += esc(symChar(attr(c, 'font') ?? '', attr(c, 'char') ?? ''));
      /* words with a phonetic guide over them (furigana, pinyin): the words are kept, the guide is not (the opening
         note says so) */
      else if (c.localName === 'ruby') { const base = kid(c, 'rubyBase'); if (base) s += esc(byLocal(base, 't').map(e => e.textContent ?? '').join('')); }
      // a footnote's or endnote's mark: numbered in order (the note's text is read after the body)
      else if ((c.localName === 'footnoteReference' || c.localName === 'endnoteReference') && attr(c, 'id') !== null) {
        const end = c.localName === 'endnoteReference', id = `${end ? 'e' : 'f'}${attr(c, 'id')}`;
        if (!noteRefs.includes(id)) noteRefs.push(id);
        s += `<sup data-fn="${id}">${noteRefs.filter(x => x[0] === id[0]).indexOf(id) + 1}</sup>`;
      }
      else if (c.localName === 'drawing') {
        const blip = byLocal(c, 'blip')[0], ext = byLocal(c, 'extent')[0];
        /* a picture the text flows round (square, tight or through wrapping): on the left or the right of the
           column, by its alignment or by which half its position is in */
        const anc = byLocal(c, 'anchor')[0];
        let wrap = '';
        if (anc && ['wrapSquare', 'wrapTight', 'wrapThrough'].some(k => byLocal(anc, k).length)) {
          const ph = byLocal(anc, 'positionH')[0], al = byLocal(ph ?? anc, 'align')[0]?.textContent?.trim(), off = Number(byLocal(ph ?? anc, 'posOffset')[0]?.textContent ?? 0);
          wrap = al === 'right' || al === 'outside' ? 'right' : al ? 'left' : off > 2_743_200 ? 'right' : 'left';
        }
        /* (a floating picture, or one in a shape or group, is marked with its wrapping and width as read: saved back
           unchanged, it goes back as Word had it) */
        const uri = byLocal(c, 'graphicData')[0]?.getAttribute('uri') ?? '', 
          /* (one cropped, turned or mirrored in Word is shown whole here: marked too) */
          plainPic = /\/picture$/.test(uri) && !byLocal(c, 'srcRect').some(e => ['l', 't', 'r', 'b'].some(k => Number(e.getAttribute(k)))) && !byLocal(c, 'xfrm').some(e => ['rot', 'flipH', 'flipV'].some(k => !/^(|0|false)$/.test(e.getAttribute(k) ?? '')));
        const alt = c.parentElement?.localName === 'Fallback' ? c.parentElement.parentElement! : null, target = alt ? rel.get(rAttr(byLocal(alt, 'chart')[0], 'id') ?? '') : undefined, part = target ? z[`word/${target.replace(/^\.?\//, '')}`] ?? z[target.replace(/^\//, '')] : undefined;
        const spec = part ? chartSpecFromXml(strFromU8(part)) : null;
        /* (one of a choice of two, not a chart's: marked too, so saving back puts back both as written) */
        const inAlt = !spec && /^(Choice|Fallback)$/.test(c.parentElement?.localName ?? '');
        let pic = picture(rAttr(blip, 'embed'), ext ? Number(ext.getAttribute('cx')) / 12700 : 0, wrap, spec ? '' : anc ? wrap || 'float' : plainPic && !inAlt ? '' : 'inline');
        /* (its picture is a kind that cannot be shown: the chart is drawn from its own numbers) */
        if (spec && !pic && !charts) { const w = Math.min(600, Number(ext?.getAttribute('cx')) / 12700 || 440), h = Number(ext?.getAttribute('cy')) / 12700 || w * 0.6; pic = `<img src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(chartSvg(spec.type, spec.data, spec.title, Math.max(80, w), Math.max(60, h), spec.opts))}" style="width:${Math.round(w)}px">`; }
        if (spec && pic) pic = pic.replace('<img ', () => `<img alt="${esc(spec.title).replace(/"/g, '&quot;')}" data-chart="${esc(JSON.stringify(spec)).replace(/"/g, '&quot;')}" `);
        const own = charts && !pic ? byLocal(c, 'chart')[0] ?? (alt ? byLocal(alt, 'chart')[0] : undefined) : undefined; if (own) pic = wordChart(own, ext, wrap);
        s += pic;
      } else if (c.localName === 'pict' || c.localName === 'object') {
        // a picture as older Word versions and converters write it (VML): its size is in the shape's style
        const im = byLocal(c, 'imagedata')[0], shape = im?.parentElement;
        const m = /(?:^|;)\s*width:\s*([\d.]+)(pt|px|in)?/i.exec(shape?.getAttribute('style') ?? '');
        const w = m ? Number(m[1]) * (m[2] === 'in' ? 72 : m[2] === 'px' ? 0.75 : 1) : 0;
        /* (an embedded object's picture: marked, so saving back keeps the object itself) */
        s += picture(rAttr(im, 'id'), w, '', c.localName === 'object' ? 'ole' : c.parentElement?.localName === 'Fallback' ? 'inline' : '');
      }
    }
    if (!s || (!prs.length && !(docFont && docFont !== 'Calibri'))) return s;
    const st: string[] = [];
    /* Word gives Arabic, Hebrew, Bengali and the like their own bold, slant, size and font (bCs, iCs, szCs, cs), and
       Chinese, Japanese and Korean their own font; words mixed with Latin letters take the usual ones */
    const said = r.textContent ?? '', latin = /\p{Script=Latin}/u.test(said);
    const complex = !latin && (!!kid(own, 'rtl') || !!kid(own, 'cs') || COMPLEX_SCRIPT.test(said)), east = !latin && !complex && EAST_SCRIPT.test(said);
    const cs = (n: string) => (complex && get(`${n}Cs`) ? `${n}Cs` : n);
    /* (a run with no font of its own takes the document's, when that is not Write's own default, Calibri) */
    const fonts = get('rFonts'), font = (complex ? attr(fonts, 'cs') : east ? attr(fonts, 'eastAsia') : null) || fontOf(fonts) || (docFont && docFont !== 'Calibri' ? docFont : null);
    // single quotes: the style attribute itself is in double quotes
    if (font) st.push(`font-family:'${font.replace(/['"\\<>;]/g, '')}', 'Noto Sans', 'Noto Sans Bengali', 'Noto Sans Arabic', 'Noto Sans Devanagari'`);
    const sz = attr(get(cs('sz')), 'val'); if (sz) st.push(`font-size:${Number(sz) / 2}px`);
    const cEl = get('color'), tc = attr(cEl, 'themeColor'), col0 = attr(cEl, 'val');
    const thm = tc ? theme.get(themeName(tc)) : undefined, col = col0 && col0 !== 'auto' ? col0 : thm ? tinted(thm, cEl) : null; if (col) st.push(`color:#${col}`);
    const hl = attr(get('highlight'), 'val'), shd = attr(get('shd'), 'fill');
    if (hl && HL[hl]) st.push(`background-color:${HL[hl]}`); else if (shd && shd !== 'auto') st.push(`background-color:#${shd}`);
    if (on(cs('b'))) st.push('font-weight:700'); if (on(cs('i'))) st.push('font-style:italic'); if (on('caps')) st.push('text-transform:uppercase'); else if (on('smallCaps')) st.push('font-variant-caps:small-caps');
    const dstrike = !on('strike') && on('dstrike');
    const deco = [on('u') && attr(get('u'), 'val') !== 'none' ? 'underline' : '', on('strike') ? 'line-through' : ''].filter(Boolean).join(' ');
    if (deco) st.push(`text-decoration-line:${deco}`);
    /* (an underline of another kind: double, dotted, dashed, wavy) */
    const uk = on('u') ? U_CSS[attr(get('u'), 'val') ?? ''] : undefined; if (uk) st.push(`text-decoration-style:${uk}`);
    /* a double strike has a span of its own, so its double line does not change the kind of an underline; it is
       written back as Word's double strike */
    if (dstrike) s = `<span style="text-decoration-line:line-through;text-decoration-style:double">${s}</span>`;
    const va = attr(get('vertAlign'), 'val');
    if (va === 'superscript') s = `<sup>${s}</sup>`; else if (va === 'subscript') s = `<sub>${s}</sub>`;
    /* words of another script inside a run with Latin letters: each piece in its own script's bold, slant, size and font,
       as Word draws them letter by letter */
    if (latin) {
      const lf = fontOf(fonts) || (docFont && docFont !== 'Calibri' ? docFont : null), latinSz = attr(get('sz'), 'val');
      const own2 = (re: RegExp, st2: string[], lg = '') => { if (st2.length || lg) s = s.split(/(<[^>]*>)/).map((bit, k) => (k % 2 ? bit : bit.replace(re, w => `<span${lg ? ` lang="${lg}"` : ''}${st2.length ? ` style="${st2.join(';')}"` : ''}>${w}</span>`))).join(''); };
      if (COMPLEX_SCRIPT.test(said)) {
        const cf = attr(fonts, 'cs'), csz = attr(get('szCs'), 'val'), st2: string[] = [];
        if (cf && cf !== lf) st2.push(`font-family:'${cf.replace(/['"\\<>;&]/g, '')}', 'Noto Sans', 'Noto Sans Bengali', 'Noto Sans Arabic', 'Noto Sans Devanagari'`);
        if (csz && csz !== latinSz) st2.push(`font-size:${Number(csz) / 2}px`);
        if (get('bCs') && on('bCs') !== on('b')) st2.push(`font-weight:${on('bCs') ? 700 : 400}`);
        if (get('iCs') && on('iCs') !== on('i')) st2.push(`font-style:${on('iCs') ? 'italic' : 'normal'}`);
        /* (and their language, Word's w:bidi, where it is not the document's) */
        const cl = attr(kid(own, 'lang'), 'bidi') ?? '';
        own2(COMPLEX_PIECE, st2, LANG_OK.test(cl) && cl !== docLang ? cl : '');
      }
      if (EAST_SCRIPT.test(said)) {
        const ef = attr(fonts, 'eastAsia');
        own2(EAST_PIECE, ef && ef !== lf ? [`font-family:'${ef.replace(/['"\\<>;&]/g, '')}', 'Noto Sans'`] : []);
      }
    }
    /* the file's character style by name, and the words' language where it is not the document's */
    const rs = attr(kid(own, 'rStyle'), 'val'), ln = attr(get('lang'), complex ? 'bidi' : east ? 'eastAsia' : 'val') ?? '';
    const more = `${rs && /^[\w-]{1,80}$/.test(rs) && !isDefault(rs) && !/^(Hyperlink|CommentReference|FootnoteReference|EndnoteReference)$/.test(rs) ? ` data-rs="${rs}"` : ''}${kid(own, 'lang') && LANG_OK.test(ln) && ln !== docLang ? ` lang="${ln}"` : ''}`;
    s = st.length || more ? `<span${more}${st.length ? ` style="${st.join(';')}"` : ''}>${s}</span>` : s;
    /* a tracked change of formatting (Word's rPrChange): who, when, and the bold, italic, underline and strike it had */
    const was = kid(own, 'rPrChange');
    if (was && s) {
      /* (as the words looked: the formatting they had, then their character style's, then their paragraph style's) */
      const old = kid(was, 'rPr'), olds = [...(old ? [old] : []), ...charRpr(attr(kid(old, 'rStyle'), 'val')), ...inherited];
      const then = (n: string) => { for (const p of olds) { const e = kid(p, n); if (e) return e; } return null; };
      const had = (n: string) => { const e = then(n); return !!e && !/^(0|false|none)$/.test(attr(e, 'val') ?? ''); };
      const oc = then('color'), ov = attr(oc, 'val'), ot = theme.get(themeName(attr(oc, 'themeColor') ?? '')), ocol = ov && ov !== 'auto' ? ov : ot ? tinted(ot, oc) : '';
      const oh = HL[attr(then('highlight'), 'val') ?? '']?.slice(1) ?? attr(then('shd'), 'fill') ?? '', oz = Number(attr(then('sz'), 'val')) / 2, of = fontOf(then('rFonts')) ?? (docFont && docFont !== 'Calibri' ? docFont : '');
      const toks = ['*', had('b') && 'b', had('i') && 'i', had('u') && 'u', (had('strike') || had('dstrike')) && 's', /^[0-9A-Fa-f]{6}$/.test(ocol) && `c=${ocol}`, oz > 0 && `z=${oz}`, /^[0-9A-Fa-f]{6}$/.test(oh) && `h=${oh}`, of && `f=${encodeURIComponent(of).replace(/'/g, '%27')}`].filter(Boolean).join(',');
      const who = attr(was, 'author') ?? '', when = attr(was, 'date') ?? '';
      s = `<span data-rev="fmt" data-was="${toks}"${who ? ` data-author="${esc(who).replace(/"/g, '&quot;')}"` : ''}${when ? ` data-date="${esc(when).replace(/"/g, '&quot;')}"` : ''}>${s}</span>`;
    }
    return s;
  };
  // a page break at the end of a paragraph, waiting for the paragraph after it
  let breakNext = false;
  const takeBreak = () => { const b = breakNext; breakNext = false; return b; };
  // a paragraph's text: its runs, and the runs inside links, content controls, fields, right-to-left groups and
  // tracked insertions or moves (deleted and moved-away text is left out)
  /* a contents block being read, and one entry of it as a line (its words, then its page number) */
  let tocOpen: object | null = null;
  /* the paragraphs inside a contents field (or Word's own contents control), with the field's code. Only those in Word's
     "toc 1" to "toc 9" styles and of a contents made from headings are the contents block: the same styles on other lines
     are only a look, and a list of figures (\c) has captions, not headings */
  const tocFields = new Map<Element, { i: string }>(), inBodyOf = byLocal(doc, 'body')[0];
  if (inBodyOf) {
    const open: { i: string }[] = [], isToc = (f: { i: string }) => /^\s*TOC\b/.test(f.i), paraOf = (e: Element) => { let x: Element | null = e; while (x && x.localName !== 'p') x = x.parentElement; return x; };
    for (const e of inBodyOf.getElementsByTagName('*')) {
      if (e.localName === 'p') { const f = open.find(isToc); if (f && !tocFields.has(e)) tocFields.set(e, f); }
      else if (e.localName === 'fldChar') { const k = attr(e, 'fldCharType'); if (k === 'begin') open.push({ i: '' }); else if (k === 'end') open.pop(); }
      else if (e.localName === 'instrText' && open.length) { const f = open[open.length - 1], p = paraOf(e); f.i += e.textContent ?? ''; if (p && isToc(f) && !tocFields.has(p)) tocFields.set(p, f); }
      else if (e.localName === 'fldSimple' && /^\s*TOC\b/.test(attr(e, 'instr') ?? '')) { const p = paraOf(e); if (p) tocFields.set(p, { i: attr(e, 'instr')! }); }
      else if (e.localName === 'docPartGallery' && attr(e, 'val') === 'Table of Contents') { let s: Element | null = e; while (s && s.localName !== 'sdt') s = s.parentElement; const f = { i: '' }; if (s) for (const p of s.getElementsByTagName('*')) if (p.localName === 'p') tocFields.set(p, f); }
    }
  }
  const tocLineOf = (c: Element) => { const f = c.localName === 'p' && /^toc [1-9]$/.test(styleName.get(attr(kid(kid(c, 'pPr'), 'pStyle'), 'val') ?? '') ?? '') ? tocFields.get(c) : undefined; return f && !/\\c\b/.test(f.i) ? f : undefined; };
  const tocLine = (p: Element) => { const lvl = Number(/(\d)$/.exec(styleName.get(attr(kid(kid(p, 'pPr'), 'pStyle'), 'val') ?? '') ?? '')?.[1] ?? 1); return `<p data-style="normal" style="${css('normal')};margin:0 0 2px ${(lvl - 1) * 16}px">${(() => {
    /* its words and its page number, apart at the last tab (Word's dotted leader); the field codes are not text */
    const all = [...p.getElementsByTagName('*')].filter(e => e.localName === 't' || e.localName === 'tab' && e.parentElement?.localName === 'r').map(e => (e.localName === 'tab' ? '\t' : e.textContent ?? '')).join('');
    const at = all.lastIndexOf('\t'), words = (at < 0 ? all : all.slice(0, at)).replace(/\t/g, ' ').trim(), num = at < 0 ? '' : all.slice(at + 1).trim();
    return `${esc(words)}${num ? `<span style="white-space:pre">\t</span>${esc(num)}` : ''}`;
  })()}</p>`; };
  /* text boxes met in the paragraph being read, put after it; a box inside a box is read with its outer one */
  let pendingBoxes: string[] = [];
  /* comments open where the text is being read, and those found anywhere */
  let openComments: string[] = [];
  const commented = new Set<string>();
  /* (a comment on a place, not on words: its mark with no start and end around it, as LibreOffice writes one) */
  const ranged = new Set(byLocal(doc, 'commentRangeStart').map(e => attr(e, 'id')));
  /* (the comment opened first is the outer one, as it is written back) */
  const wrapComments = (h: string) => { if (!h) return h; for (const id of [...openComments].reverse()) { if (!/^-?\d+$/.test(id)) continue; commented.add(id); h = `<span data-c="c${id}" style="${COMMENT_BG}">${h}</span>`; } return h; };
  /* footnotes and endnotes referred to in the text, in the order of their marks */
  const noteRefs: string[] = [];
  // fields: the page number and the number of pages become fields PDFBrick fills in on each page; any other field
  // shows the result Word saved with it
  /* PAGE, NUMPAGES; and a cross-reference to a heading's bookmark (REF or PAGEREF _Ref…): xref:name:text or :page */
  const fieldOf = (instr: string) => { const ref = /^\s*(PAGEREF|REF)\s+(_Ref\w{1,36})\b/i.exec(instr); /* (a REF that shows a paragraph's number or position, or a note's number, \\r \\n \\w \\p \\f, stays the text Word showed) */
    /* a citation (CITATION Tag …): kept as one, showing the words Word showed */
    const plain = instr.trim().replace(/\s+/g, ' ').replace(/^[a-z]+/i, w => w.toUpperCase());
    if (CITE_OK.test(plain)) return `cite:${plain}`;
    /* a reference to any other bookmark, or one showing a paragraph's number: kept as Word's field */
    if (REF_OK.test(plain) && (!ref || /\\[rnwpfd]\b/i.test(instr))) return `ref:${plain}`;
    if (SEQ_OK.test(plain)) return `ref:${plain}`;
    return ref && !/\\[rnwpfd]\b/i.test(instr) ? `xref:${ref[2]}:${/^PAGEREF$/i.test(ref[1]) ? 'page' : 'text'}` : /^\s*PAGE\b/i.test(instr) ? 'page' : /^\s*NUMPAGES\b/i.test(instr) ? 'pages' : /^\s*SECTIONPAGES\b/i.test(instr) ? 'secpages' : ''; };
  const fieldSpan = (f: string, shown = '#') => { if (f.startsWith('cite:')) return `<span data-cite="${esc(f.slice(5)).replace(/"/g, '&quot;')}">${esc(shown || '(?)')}</span>`; if (f.startsWith('ref:')) return `<span data-ref="${esc(f.slice(4)).replace(/"/g, '&quot;')}">${esc(shown || '#')}</span>`; const x = /^xref:(_Ref\w{1,36}):(page|text)$/.exec(f); return x ? `<span data-xref="${x[1]}" data-show="${x[2]}">${esc(shown || '#')}</span>` : `<span data-field="${f}">${inText && /^\w{1,12}$/.test(shown.trim()) ? shown.trim() : '#'}</span>`; };
  /* (in the text itself a page number shows the page Word had it on, until the document is laid out here) */
  let inText = true;
  const inlineHtml = (parent: Element, inherited: Element[]): string => {
    let out = '';
    /* a field written over several runs: begin, its instruction, separate, the result Word showed, end */
    let fld: { depth: number; instr: string; result: boolean; ours: string; shown?: string } | null = null;
    /* a comment on a place in the paragraph: it goes on the words right after it (before it, at the paragraph's end),
       so it stays in its paragraph when saved back */
    let point: string[] = [];
    const onPoint = (h: string) => { if (!h || !point.length) return h; for (const id of [...point].reverse()) h = `<span data-c="c${id}" style="${COMMENT_BG}">${h}</span>`; point = []; return h; };
    for (const c of parent.children) {
      const n = c.localName;
      // comments: the words between a comment's start and end are marked with its id (across paragraphs too)
      if (n === 'commentRangeStart') { const id = attr(c, 'id'); if (id !== null && !openComments.includes(id)) openComments.push(id); continue; }
      if (n === 'commentRangeEnd') { const id = attr(c, 'id'); openComments = openComments.filter(x => x !== id); continue; }
      /* an equation (Office Math): shown as text with its raised and lowered parts, its own XML kept with it */
      if (n === 'oMath' || n === 'oMathPara') { const h = mathHtml(c); if (h) out += `<span data-eq="${storeOmml(new XMLSerializer().serializeToString(c))}" style="${EQ_STYLE}">${h}</span>`; continue; }
      if (n === 'r') {
        const type = attr(kid(c, 'fldChar'), 'fldCharType');
        if (type === 'begin') { if (fld) fld.depth++; else fld = { depth: 0, instr: '', result: false, ours: '' }; continue; }
        /* a cross-reference keeps the words Word showed for it (written out at its end) */
        if (fld && fld.depth === 0 && type === 'separate') { fld.result = true; fld.ours = fieldOf(fld.instr); if (/^(xref|cite|ref):/.test(fld.ours) || (inText && fld.ours)) fld.shown = ''; else if (fld.ours) out += fieldSpan(fld.ours); continue; }
        if (fld && type === 'end') { if (fld.depth) fld.depth--; else { if (fld.shown !== undefined) out += fieldSpan(fld.ours, fld.shown); else if (!fld.result && fieldOf(fld.instr)) out += fieldSpan(fieldOf(fld.instr)); fld = null; } continue; }
        if (fld?.shown !== undefined && fld.depth === 0) { fld.shown += byLocal(c, 't').map(e => e.textContent ?? '').join(''); continue; }
        if (fld && !fld.result) { if (fld.depth === 0) fld.instr += byLocal(c, 'instrText').map(e => e.textContent ?? '').join(''); continue; }
        if (fld?.ours) continue;
        // a comment's own mark (the run Word shows its reference in) is not text
        if (kid(c, 'commentReference')) { const id = attr(kid(c, 'commentReference'), 'id'); if (id !== null) { if (!ranged.has(id) && !commented.has(id) && /^-?\d+$/.test(id)) point.push(id); commented.add(id); } continue; }
        out += onPoint(wrapComments(runHtml(c, inherited)));
        continue;
      }
      if (n === 'fldSimple' && fieldOf(attr(c, 'instr') ?? '')) { out += fieldSpan(fieldOf(attr(c, 'instr') ?? ''), byLocal(c, 't').map(e => e.textContent ?? '').join('')); continue; }
      if (fld && (!fld.result || fld.ours)) continue;
      else if (n === 'hyperlink') {
        // a link to a web page or mail address comes in as a link, one to a bookmark too; others as their text
        const url = rel.get(rAttr(c, 'id') || [...c.attributes].find(a => a.localName === 'id' || a.name.endsWith(':id'))?.value || '') ?? '', text = inlineHtml(c, inherited);
        /* (a link to a bookmark in the document stays one) */
        const to = attr(c, 'anchor');
        out += /^(https?:|mailto:)/i.test(url) ? `<a href="${esc(url).replace(/"/g, '&quot;')}">${text}</a>` : to && /^[\p{L}_][\p{L}\p{M}\p{N}_.-]{0,39}$/u.test(to) ? `<a href="#${esc(to)}">${text}</a>` : text;
      }
      else if (n === 'sdt') {
        const content = kid(c, 'sdtContent'); if (!content) continue;
        const inner = inlineHtml(content, inherited), pr = kid(c, 'sdtPr');
        /* a form field Word's reader fills in: its kind, choices, date and title come too, so it stays one */
        const dd = kid(pr, 'dropDownList') ?? kid(pr, 'comboBox'), dt = kid(pr, 'date'), cb = pr ? [...pr.children].find(e => e.localName === 'checkbox') : undefined;
        const kind = dd ? 'drop' : dt ? 'date' : cb ? 'check' : kid(pr, 'text') || kid(pr, 'richText') || kid(pr, 'showingPlcHdr') ? 'text' : '';
        if (!kind || !pr) { out += inner; continue; }
        const q = (v: string) => esc(v).replace(/"/g, '&quot;');
        const items = dd ? kids(dd, 'listItem').map(e => (attr(e, 'displayText') ?? attr(e, 'value') ?? '').replace(/\|/g, '/')).filter(Boolean).slice(0, 100).join('|') : '';
        const on = cb ? ([...cb.children].find(e => e.localName === 'checked')?.getAttributeNS('http://schemas.microsoft.com/office/word/2010/wordml', 'val') ?? [...cb.children].find(e => e.localName === 'checked')?.getAttribute('w14:val')) === '1' ? '1' : '0'
          : dt ? (/^(\d{4}-\d\d-\d\d)/.exec(attr(dt, 'fullDate') ?? '')?.[1] ?? '') : '';
        const title = attr(kid(pr, 'alias'), 'val') ?? '', tag = attr(kid(pr, 'tag'), 'val') ?? '', fmt0 = dt ? (attr(kid(dt, 'dateFormat'), 'val') ?? '').slice(0, 40) : '', lid = attr(kid(dt, 'lid'), 'val') ?? '';
        /* (the language its month and day names are in, when it has any and they are not English) */
        const fmt = /MMM|ddd/.test(fmt0) && lid && !/^en\b/.test(lid) ? `${fmt0}@@${lid}` : fmt0;
        out += `<span data-cc="${kind}"${items ? ` data-cc-items="${q(items)}"` : ''}${on ? ` data-cc-on="${q(on)}"` : ''}${title ? ` data-cc-title="${q(title.slice(0, 64))}"` : ''}${tag ? ` data-cc-tag="${q(tag.slice(0, 64))}"` : ''}${fmt ? ` data-cc-fmt="${q(fmt)}"` : ''} style="${CC_BG}">${inner || '&nbsp;'}</span>`;
      }
      // tracked changes: what was put in and what was taken out, with who and when (Accept or Reject in Write)
      else if (/^(ins|moveTo|del|moveFrom)$/.test(n)) {
        const inner = inlineHtml(c, inherited); if (!inner) continue;
        const tag = /^(ins|moveTo)$/.test(n) ? 'ins' : 'del', who = attr(c, 'author') ?? '', when = attr(c, 'date') ?? '';
        out += `<${tag} data-rev="1"${who ? ` data-author="${esc(who).replace(/"/g, '&quot;')}"` : ''}${when ? ` data-date="${esc(when).replace(/"/g, '&quot;')}"` : ''} style="${tag === 'ins' ? REV_INS : REV_DEL}">${inner}</${tag}>`;
      }
      else if (/^(smartTag|fldSimple|dir|bdo|customXml)$/.test(n)) out += inlineHtml(c, inherited);
    }
    if (point.length && out) { const ids = point; point = []; for (const id of ids.reverse()) out = `<span data-c="c${id}" style="${COMMENT_BG}">${out}</span>`; }
    return out;
  };
  type Para = { html: string; list?: { id: string; /** its level in its numbering */ lvl: number; /** how deep it is shown, when deeper than that */ deep?: number; heading?: string; pstyle?: string; /** its bookmarks */ bm?: string } };
  const paraHtml = (p: Element, breakBefore: boolean): Para => {
    const pr = kid(p, 'pPr'), psid = attr(kid(pr, 'pStyle'), 'val'), sid = styleId(psid);
    const jc = attr(kid(pr, 'jc'), 'val'), bidi = !!kid(pr, 'bidi') && attr(kid(pr, 'bidi'), 'val') !== '0';
    // Word's left and right are a paragraph's start and end: in a right-to-left paragraph the start is on the right
    const end = jc === 'right' || jc === 'end';
    const align = jc === 'center' ? 'center' : jc === 'both' ? 'justify' : bidi ? (end ? 'left' : 'right') : end ? 'right' : '';
    const inner = inlineHtml(p, styleRpr(psid));
    // a page break with words before it in the paragraph starts the next paragraph on a new page; one before any
    // words starts this one there
    const pageBr = [...byLocal(p, 'br')].find(b => attr(b, 'type') === 'page');
    const wordsFirst = !!pageBr && byLocal(p, 't').some(t => (t.textContent ?? '').trim() && (t.compareDocumentPosition(pageBr) & 4));
    const brk = takeBreak() || breakBefore || !!kid(pr, 'pageBreakBefore') || (!!pageBr && !wordsFirst);
    if (wordsFirst) breakNext = true;
    // numbering of its own, or from its style; numId 0 is Word's way of switching numbering off for one paragraph
    const numPr: Element | null = kid(pr, 'numPr') ?? styleNumPr(psid);
    const numId = numPr ? attr(kid(numPr, 'numId'), 'val') ?? attr(kid(styleNumPr(psid), 'numId'), 'val') : null;
    const lvl = Number(attr(kid(numPr, 'ilvl'), 'val') ?? attr(kid(styleNumPr(psid), 'ilvl'), 'val') ?? 0) || 0;
    // lists made with Word's "List Bullet" / "List Number" styles carry their numbering in the style
    const sname = styleName.get(psid ?? '') ?? '';
    if (!numPr && /^list (bullet|number)/.test(sname)) { numLvls.set('__' + sname, [{ fmt: /bullet/.test(sname) ? 'bullet' : 'decimal', start: 1, text: '%1.' }]); return { html: inner || '<br>', list: { id: '__' + sname, lvl: 0, deep: Number(/(\d)$/.exec(sname)?.[1] ?? 1) - 1 } }; }
    /* Word's "List Number 2" to 5 (and List Bullet) each have a list of their own, of one level set further in */
    const deep = lvl === 0 ? Number(/^list (?:bullet|number) ([2-5])$/.exec(sname)?.[1] ?? 1) - 1 : 0;
    const tag = /^h\d$/.test(sid) ? sid : sid === 'title' ? 'h1' : 'p';
    // the paragraph's own spacing and indents, over its style's (twentieths of a point)
    const sp = kid(pr, 'spacing'), ind = kid(pr, 'ind'), tw = (v: string | null) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) / 20 : null);
    const own: string[] = [];
    /* spacing not set on the paragraph comes from its style, then from the document's defaults (Word's own rule) */
    const sSp = [...chain(psid)].map(id => kid(kid(styleEl.get(id), 'pPr'), 'spacing')).find(Boolean) ?? null;
    const pick = (k: string) => attr(sp, k) ?? attr(sSp, k) ?? (dSp ? attr(dSp, k) : null);
    const bf = tw(pick('before')), af = tw(pick('after')), ln = pick('line'), rule = attr(sp, 'lineRule') ?? attr(sSp, 'lineRule') ?? (dSp ? attr(dSp, 'lineRule') : null);
    if (bf !== null) own.push(`margin-top:${bf}px`); if (af !== null) own.push(`margin-bottom:${af}px`);
    if (ln && (!rule || rule === 'auto') && Number(ln) > 0) own.push(`line-height:${+(Number(ln) / 240).toFixed(2)}`);
    const left = tw(attr(ind, 'left') ?? attr(ind, 'start')), first = tw(attr(ind, 'firstLine')), hang = tw(attr(ind, 'hanging'));
    if (!numPr || numId === '0') { if (left) own.push(`margin-left:${left}px`); if (first) own.push(`text-indent:${first}px`); else if (hang) own.push(`text-indent:-${hang}px`); }
    const style = css(sid) + (align ? `;text-align:${align}` : '') + (own.length ? `;${own.join(';')}` : '');
    /* what the paragraph looks like from its style alone (no formatting of its own): saved back into the file, what
       matches it is left to the style */
    {
      const bpick = (k: string) => attr(sSp, k) ?? (dSp ? attr(dSp, k) : null), bb = tw(bpick('before')), ba = tw(bpick('after')), bl = bpick('line'), br = attr(sSp, 'lineRule') ?? (dSp ? attr(dSp, 'lineRule') : null);
      const base = [css(sid), bb !== null ? `margin-top:${bb}px` : '', ba !== null ? `margin-bottom:${ba}px` : '', bl && (!br || br === 'auto') && Number(bl) > 0 ? `line-height:${+(Number(bl) / 240).toFixed(2)}` : ''].filter(Boolean).join(';');
      /* (only where saving writes the style that was read: a heading in a style of the file's own is written as Word's
         heading, so its spacing is not that style's) */
      const writes = sid === 'normal' ? (psid && psid !== 'Normal' ? psid : 'Normal') : HEAD[sid] ?? '';
      const k = `${sid}|${sid === 'normal' && psid && psid !== 'Normal' ? psid : ''}`;
      if ((psid ?? 'Normal') !== writes) bases.set(k, ''); else bases.set(k, bases.has(k) && bases.get(k) !== base ? '' : base);
    }
    const sectMark = pendingSect && !numPr ? ` data-sect="${pendingSect}"${pendingSid ? ` data-sid="${pendingSid}"` : ''}` : '';
    if (sectMark) { pendingSect = ''; pendingSid = ''; }
    /* a style of the file's own that Write shows as body text (Contents heading, a house style) is kept by name, so
       saving writes it back instead of plain body text */
    const own2 = (sid === 'normal' || (sid === 'h3' && /^heading ?[4-9]/.test(styleName.get(psid ?? '') ?? ''))) && psid && psid !== 'Normal' && /^[\w-]{1,80}$/.test(psid) ? ` data-pstyle="${psid}"` : '';
    /* a heading a cross-reference points at: its bookmark (Word's _Ref…) */
    const refs = tag !== 'p' ? byLocal(p, 'bookmarkStart').map(b => attr(b, 'name') ?? '').filter(n => /^_Ref\w{1,36}$/.test(n)) : [], hid = refs[0];
    /* a heading Word gave more than one (one for its words, one for its page): references to the others point at the first */
    for (const other of refs.slice(1)) refAlias.set(other, hid!);
    /* the paragraph's other bookmarks (links in the document go to them), by name */
    const bms = [...new Set(byLocal(p, 'bookmarkStart').map(b => attr(b, 'name') ?? '').filter(n => n !== hid && !refs.includes(n) && n !== '_GoBack' && /^[\p{L}_][\p{L}\p{M}\p{N}_.-]{0,39}$/u.test(n)))].slice(0, 200);
    const html = `<${tag} data-style="${sid}"${hid ? ` data-hid="${hid}"` : ''}${bms.length ? ` data-bm="${bms.join(' ')}"` : ''}${own2}${bidi ? ' dir="rtl"' : ''}${brk || sectMark ? ' data-break="1"' : ''}${sectMark}${mkOf(kid(pr, 'rPr'))} style="${style}">${inner || '<br>'}</${tag}>`;
    if (!numPr || !numId || numId === '0') return { html };
    // a heading tied to outline numbering that shows no number (LibreOffice's way) is a plain heading
    if (numLvls.get(numId)?.[Math.min(8, lvl)]?.fmt === 'none') return { html };
    // a numbered heading stays a heading (in the outline), its number written before its text
    /* (a list item in a style of the file's own keeps it) */
    return { html: tag !== 'p' ? html : inner || '<br>', list: { id: numId, lvl: Math.min(8, lvl), ...(deep ? { deep } : {}), heading: tag !== 'p' ? tag : undefined, ...(bms.length ? { bm: bms.join(' ') } : {}), ...(own2 && !/^list/i.test(styleName.get(psid!) ?? '') ? { pstyle: psid! } : {}) } };
  };
  // table rows and cells, also those inside content controls (a repeating section holds its rows in one)
  const flat = (el: Element, name: string): Element[] => [...el.children].flatMap(c => c.localName === name ? [c] : c.localName === 'sdt' ? (kid(c, 'sdtContent') ? flat(kid(c, 'sdtContent')!, name) : []) : c.localName === 'customXml' ? flat(c, name) : []);
  const tableHtml = (t: Element): string => {
    // cells merged down (vMerge): the first carries a rowspan, so the rows below keep their columns; a row that starts
    // or ends short of the grid (gridBefore, gridAfter) keeps its cells under their own columns
    type Cell = { tc: Element | null; pr: Element | null; col: number; span: number; cont: boolean };
    const trs = flat(t, 'tr'), at = trs.map(tr => {
      const trPr = kid(tr, 'trPr'), before = Number(attr(kid(trPr, 'gridBefore'), 'val') ?? 0) || 0, after = Number(attr(kid(trPr, 'gridAfter'), 'val') ?? 0) || 0;
      let col = 0; const cells: Cell[] = [];
      if (before > 0) { cells.push({ tc: null, pr: null, col, span: before, cont: false }); col += before; }
      for (const tc of flat(tr, 'tc')) { const pr = kid(tc, 'tcPr'), span = Number(attr(kid(pr, 'gridSpan'), 'val') ?? 1) || 1, vm = kid(pr, 'vMerge'); cells.push({ tc, pr, col, span, cont: !!vm && attr(vm, 'val') !== 'restart' }); col += span; }
      if (after > 0) cells.push({ tc: null, pr: null, col, span: after, cont: false });
      return cells;
    });
    const down = (ri: number, col: number) => { let n = 1; while (at[ri + n]?.some(c => c.col === col && c.cont)) n++; return n; };
    // the column widths Word set (tblGrid), as shares of the table on its first row, so narrow columns stay narrow
    const tg = kid(t, 'tblGrid'), grid = (tg ? kids(tg, 'gridCol') : []).map(g => Number(attr(g, 'w')) || 0), gsum = grid.reduce((a, b) => a + b, 0);
    const widthOf = (col: number, span: number) => (gsum ? `;width:${+((grid.slice(col, col + span).reduce((a, b) => a + b, 0) / gsum) * 100).toFixed(2)}%` : '');
    /* the file's own table style, kept by name (its borders and shading come back in Word) */
    const ts = attr(kid(kid(t, 'tblPr'), 'tblStyle'), 'val');
    /* the heading row repeated on each page (tblHeader on the first row), and rows' heights */
    /* (the leading rows marked, each one on: tblHeader w:val="0" is off) */
    const isHead = (tr: Element | undefined) => { const e = kid(kid(tr, 'trPr'), 'tblHeader'); return !!e && !/^(0|false|off)$/i.test(attr(e, 'val') ?? ''); };
    let repeat = 0; while (repeat < Math.min(10, trs.length) && isHead(trs[repeat])) repeat++;
    /* Word's Header row and Banded rows options, said only when off (a table shows them on unless told) */
    const lk = kid(kid(t, 'tblPr'), 'tblLook'), look = lk ? lookOf(n => attr(lk, n)) : undefined;
    const opts = `${look && !look.firstRow ? ' data-header="0"' : ''}${look?.noHBand ? ' data-banded="0"' : ''}`;
    /* a height Word works out itself (auto) is no height; an exact one is kept as exact */
    const rowH = (ri: number) => { const e = kid(kid(trs[ri], 'trPr'), 'trHeight'), h = Number(attr(e, 'val')), rule = attr(e, 'hRule'); return rule !== 'auto' && h > 0 && h < 20_000 ? `${rule === 'exact' ? ' data-hrule="exact"' : ''} style="height:${+(h / 15).toFixed(1)}px"` : ''; };
    const tp = kid(t, 'tblPr'), lay = attr(kid(tp, 'tblLayout'), 'type'), auto = lay === 'autofit' || (!lay && attr(kid(tp, 'tblW'), 'type') === 'auto');
    /* a table in a header or footer is printed as it is, never worked in here: with no lines of its own it shows none (the
       light grid is to work in) */
    const lines = (e: Element | null | undefined) => { const b = kid(e ?? null, 'tblBorders'); return b ? [...b.children].some(q => !/^(nil|none)$/.test(attr(q, 'val') ?? 'nil')) : undefined; };
    const usual = [...styleEl.entries()].find(([, s]) => attr(s, 'type') === 'table' && /^(1|true|on)$/.test(attr(s, 'default') ?? ''))?.[0] ?? null;
    const bare = /^(hdr|ftr)$/.test(t.ownerDocument.documentElement.localName) && !(lines(tp) ?? chain(ts ?? usual).map(s => lines(kid(styleEl.get(s), 'tblPr'))).find(v => v !== undefined));
    return `<table data-style="grid" data-grid="#8E95A1"${ts && /^[\w-]{1,80}$/.test(ts) ? ` data-tstyle="${ts}"` : ''}${repeat ? ` data-repeat="${repeat}"` : ''}${opts}${auto ? ' data-fit="contents"' : ''} style="border-collapse:collapse;width:100%"><tbody>${at.map((row, ri) => `<tr${rowH(ri)}${mkOf(kid(trs[ri], 'trPr'))}>${row.map(({ tc, pr, col, span, cont }) => {
      if (cont) return '';
      // the empty space before or after a short row: an empty cell with no border
      if (!tc) return `<td${span > 1 ? ` colspan="${span}"` : ''} style="padding:2px 5px${ri === 0 ? widthOf(col, span) : ''}"><br></td>`;
      const fill = attr(kid(pr, 'shd'), 'fill'), rs = kid(pr, 'vMerge') ? down(ri, col) : 1;
      // the cell's own borders, side by side (a side set to none or nil has none)
      const tb = kid(pr, 'tcBorders'), bd = tb ? (['top', 'right', 'bottom', 'left'] as const).map(sd => { const e = kid(tb, sd) ?? (sd === 'left' ? kid(tb, 'start') : sd === 'right' ? kid(tb, 'end') : undefined); if (!e) return ''; const v = attr(e, 'val'), c = attr(e, 'color'); return `${sd}:${!v || /^(nil|none)$/.test(v) ? 'none' : c && /^[0-9A-Fa-f]{6}$/.test(c) ? `#${c.toUpperCase()}` : '#000000'}`; }).filter(Boolean).join(';') : '';
      return `<td${span > 1 ? ` colspan="${span}"` : ''}${rs > 1 ? ` rowspan="${rs}"` : ''}${bd ? ` data-bd="${bd}"` : ''}${fill && fill !== 'auto' && /^[0-9A-Fa-f]{6}$/.test(fill) ? ` data-shade="#${fill}"` : ''} style="border:${bare ? 'none' : '0.75px solid #8E95A1'};padding:2px 5px;vertical-align:top${bd ? bd.split(';').map(q => { const [k, v] = q.split(':'); return `;border-${k}:${v === 'none' ? 'none' : `0.75px solid ${v}`}`; }).join('') : ''}${fill && fill !== 'auto' ? `;background-color:#${fill}` : ''}${ri === 0 ? widthOf(col, span) : ''}">${bodyHtml(tc)}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table>`;
  };
  // sections: a section break inside the body is a paragraph's sectPr; the page that follows starts on a new page
  // unless the next section says it runs on (continuous)
  const body = byLocal(doc, 'body')[0];
  /* a page break in the middle of a paragraph's words: read as two paragraphs, the second on the new page (Write starts
     pages at paragraphs). The first part is a new element; both are the file's one block */
  const splitFirst = new Set<Element>(), splitRest = new Set<Element>(), atBreak = new Set<Element>();
  for (const p of body ? kids(body, 'p') : []) {
    if (kid(kid(p, 'pPr'), 'numPr')) continue;
    /* (several breaks: a part for each) */
    for (let first = true; ; first = false) {
    const words = byLocal(p, 't').filter(x => (x.textContent ?? '').trim());
    const br = kids(p, 'r').flatMap(r => kids(r, 'br')).find(b => attr(b, 'type') === 'page' && words.some(w => w.compareDocumentPosition(b) & 4) && words.some(w => b.compareDocumentPosition(w) & 4));
    if (!br) break;
    const run = br.parentElement!, head = p.cloneNode(false) as Element, pr = kid(p, 'pPr');
    if (pr) { const c = pr.cloneNode(true) as Element; for (const s of kids(c, 'sectPr')) s.remove(); head.append(c); kid(pr, 'pageBreakBefore')?.remove(); }
    while (p.firstChild && p.firstChild !== run) { const n = p.firstChild; if (n === pr) { p.removeChild(n); continue; } head.append(n); }
    const r1 = run.cloneNode(false) as Element, rp = kid(run, 'rPr'); if (rp) r1.append(rp.cloneNode(true));
    for (const n of [...run.childNodes]) { if (n === br) break; if (n !== rp) r1.append(n); }
    head.append(r1); br.remove();
    const W = p.namespaceURI, pr2 = pr ?? doc.createElementNS(W, 'w:pPr');
    pr2.append(doc.createElementNS(W, 'w:pageBreakBefore')); p.prepend(pr2);
    body!.insertBefore(head, p); (first ? splitFirst : splitRest).add(head); splitRest.add(p); atBreak.add(head).add(p);
    }
  }
  /* a drop cap is a paragraph of its own in Word (a frame holding the letter) before the paragraph it starts: its letter
     is read as the start of that paragraph, in the paragraph's size (the opening note names drop caps as left out).
     Both are written new */
  const dropGone = new Set<Element>(), dropCap = new Set<Element>();
  for (const p of body ? kids(body, 'p') : []) {
    if (!/^(drop|margin)$/.test(attr(kid(kid(p, 'pPr'), 'framePr'), 'dropCap') ?? '')) continue;
    const next = p.nextElementSibling;
    if (next?.localName !== 'p' || kid(kid(p, 'pPr'), 'sectPr')) continue;
    const runs = [...p.children].filter(c => c.localName !== 'pPr'), at = kid(next, 'pPr')?.nextSibling ?? next.firstChild;
    for (const r of runs) {
      for (const rp of byLocal(r, 'rPr')) for (const x of [...rp.children]) if (/^(sz|szCs|position)$/.test(x.localName)) x.remove();
      next.insertBefore(r, at);
    }
    dropGone.add(p); splitFirst.add(next); dropCap.add(next);
  }
  const sects = body ? byLocal(body, 'sectPr') : [];
  const breaksAfter = new Set<Element>(sects.filter((s, i) => s.parentElement?.localName === 'pPr' && attr(kid(sects[i + 1], 'type'), 'val') !== 'continuous').map(s => s.parentElement!.parentElement!));
  // a section on another paper or the other way up starts with a mark the layout reads (data-sect="letter-land"):
  // it starts a new page of that size
  const sectPaper = (sp: Element | null | undefined) => { const g = kid(sp, 'pgSz'), w = Number(attr(g, 'w')) / 20, h = Number(attr(g, 'h')) / 20; return g && w > 0 && h > 0 ? `${Math.abs(Math.min(w, h) - 612) < 6 ? 'letter' : 'a4'}${w > h ? '-land' : ''}` : ''; };
  /* every section that starts a new page is marked (its paper, and the id its own settings are kept under) */
  const sectAfter = new Map<Element, { paper: string; sid: string }>(), sidOf = new Map<Element, string>();
  sects.forEach((sp, i) => {
    const next = sects[i + 1]; if (sp.parentElement?.localName !== 'pPr' || !next) return;
    if (attr(kid(next, 'type'), 'val') === 'continuous' && !(sectPaper(next) && sectPaper(next) !== sectPaper(sp))) return;
    const sid = `s${i + 1}`; sidOf.set(next, sid);
    sectAfter.set(sp.parentElement.parentElement!, { paper: sectPaper(next) || sectPaper(sects[0]) || 'a4', sid });
  });
  /* a paragraph that ends a section the next one goes on from on the same page (columns): Write shows no break there, and
     the paragraph goes back into the file with the section's settings in it */
  const runsOn = new Set<Element>(sects.flatMap(s => { const p = s.parentElement?.parentElement; return p?.localName === 'p' && p.parentElement === body && !sectAfter.has(p) && !breaksAfter.has(p) ? [p] : []; }));
  let pendingSect = '', pendingSid = '';
  // list numbers go on across the document for one list (numId), as Word counts them, also after a paragraph between
  const counters = new Map<string, number>();
  /* how a list writes its numbers, when not "1.": kept for one that shows its own number only ("(1)", "Article 1") */
  /* (or with the numbers of the levels above it, "1.1": those stay as %1, %2, its own is %n; not when a level above is a bullet) */
  const lvtOf = (text: string | undefined, lvl: number, all: (Lvl | undefined)[] = []) => {
    const own = `%${lvl + 1}`, ups = [...(text ?? '').matchAll(/%(\d)/g)].map(m => Number(m[1])).filter(k => k !== lvl + 1);
    return text && text !== `${own}.` && text.split(own).length === 2 && text.split('%').length === 2 + ups.length && ups.every(k => k > 0 && k <= lvl && !/^(bullet|none)$/.test(all[k - 1]?.fmt ?? 'none')) && text.length < 40 ? ` data-lvt="${esc(text.replace(own, '%n')).replace(/"/g, '&quot;')}"` : '';
  };
  /* a list says which of the file's it is, so it goes on where the file does (docx-lists.ts) */
  const keys = listKeys(z['word/numbering.xml'] ? strFromU8(z['word/numbering.xml']) : '');
  const rsOf = (id: string, lvl: number, l: Lvl | undefined) => { const key = keys.get(id); return key && l ? ` data-rs="${esc(listMark(key, lvl, { fmt: l.fmt, start: l.start, text: kindOf(l.fmt) === 'bullet' ? '' : l.text.slice(0, 80) })).replace(/"/g, '&quot;')}"` : ''; };
  /* the lists with such levels: a list inside one says which number of the levels above it belongs to */
  const joined = new Set([...numLvls].filter(([, l]) => l.some((x, i) => x && [...x.text.matchAll(/%(\d)/g)].some(m => Number(m[1]) !== i + 1))).map(([id]) => id));
  const NUM_CSS: Record<string, string> = { lowerLetter: 'lower-alpha', upperLetter: 'upper-alpha', lowerRoman: 'lower-roman', upperRoman: 'upper-roman' };
  const bodyHtml = (parent: Element): string => {
    let out = '', open: { id: string; lvl: number; tag: string }[] = [], brk = false;
    /* a whole list not changed here goes back as Word wrote it too: its paragraphs from the first to the last */
    let list: { at: number; from: number; to: number; ok: boolean; soft: boolean } | null = null, mark = -1;
    const close = (to: number) => {
      /* (a block that ends a list starts after the list's end) */
      const atEnd = mark >= 0 && mark === out.length;
      while (open.length > to) out += `</li></${open.pop()!.tag}>`;
      if (!open.length && list) {
        if (list.ok) {
          const a = `<!--ox:${list.from}-${list.to}${list.soft ? 'S' : ''}-->`, b = '<!--/ox-->';
          out = `${out.slice(0, list.at)}${a}${out.slice(list.at)}${b}`;
        }
        list = null;
      }
      if (atEnd) mark = out.length;
    };
    const pageBreak = () => { if (brk || pendingSect) { out += `<p data-style="normal" data-break="1"${pendingSect ? ` data-sect="${pendingSect}" data-so="1"` : ''}${pendingSect && pendingSid ? ` data-sid="${pendingSid}"` : ''} style="${css('normal')}"><br></p>`; brk = false; pendingSect = ''; pendingSid = ''; } };
    /* a block of the body that can go back into the file as Word wrote it, while it is not changed here (not a list
       item, nor one holding a section's end: those are written new; one with comment or note marks or a page break goes
       back with its marks numbered as they are now, see marksNow in docx-keep.ts; its own
       "page break before" is kept, but not a break carried over from the block before it; a content control around
       blocks goes back whole, with its settings) */
    const isPageBr = (e: Element) => e.localName === 'br' && attr(e, 'type') === 'page';
    const noted = (c: Element) => openComments.length > 0 || breakNext || atBreak.has(c) || [...c.getElementsByTagName('*')].some(e => /^(commentRangeStart|commentRangeEnd|commentReference|footnoteReference|endnoteReference)$/.test(e.localName) || isPageBr(e));
    /* (and only a block whole in itself: no comment running into it from before, no field that starts in it and ends in
       another block, or the other way round. Half a bookmark is fine: one left without its other half is mended when the
       file is saved, see mendBookmarks) */
    let fieldDepth = 0;
    const whole = (c: Element) => {
      if (fieldDepth) return false;
      let f = 0;
      for (const e of c.getElementsByTagName('*')) {
        if (e.localName === 'fldChar') { const t = attr(e, 'fldCharType'); if (t === 'begin') f++; else if (t === 'end') { f--; if (f < 0) return false; } }
      }
      return !f;
    };
    const fieldsIn = (c: Element) => { for (const e of c.getElementsByTagName('*')) if (e.localName === 'fldChar') { const t = attr(e, 'fldCharType'); fieldDepth = Math.max(0, fieldDepth + (t === 'begin' ? 1 : t === 'end' ? -1 : 0)); } };
    /* (a paragraph told to have no number, as Word writes on a heading without one, is no list item) */
    const numbered = (e: Element) => e.localName === 'numPr' && attr(kid(e, 'numId'), 'val') !== '0';
    const keepable = (c: Element) => parent === body && (atBreak.has(c) ? !dropCap.has(c) : !splitFirst.has(c) && !splitRest.has(c)) && whole(c) && /^(p|tbl|sdt|customXml)$/.test(c.localName) && !tocLineOf(c)
      && !(breakNext && byLocal(c, 'pageBreakBefore').length)
      && ![...c.getElementsByTagName('*')].some(e => (e.localName === 'sectPr' && !runsOn.has(c)) || (c.localName === 'p' && numbered(e)) || (c.localName !== 'p' && isPageBr(e)));
    /* (a list's paragraph: the same, without text boxes or a page break of its own) */
    const listKeepable = (c: Element) => parent === body && whole(c)
      && ![...c.getElementsByTagName('*')].some(e => (e.localName === 'sectPr' && !runsOn.has(c)) || /^(pageBreakBefore|txbxContent|pict|object|AlternateContent)$/.test(e.localName) || (e.localName === 'br' && /^page$/.test(attr(e, 'type') ?? '')));
    /* paragraphs one field runs over (a contents, a list of figures), from the one it begins in to the one it ends in: not
       changed here, they go back together as Word wrote them */
    const runs = new Map<Element, Element>();
    if (parent === body) {
      let from: Element | null = null, deep = 0, ok = true;
      for (const c of parent.children) {
        const all = [...c.getElementsByTagName('*')], was = deep;
        for (const e of all) if (e.localName === 'fldChar') { const t = attr(e, 'fldCharType'); deep = Math.max(0, deep + (t === 'begin' ? 1 : t === 'end' ? -1 : 0)); }
        if (!was && !deep) continue;
        if (!was) { from = c; ok = true; }
        ok &&= c.localName === 'p' && !splitFirst.has(c) && !splitRest.has(c) && !dropGone.has(c) && !all.some(e => /^(commentRangeStart|commentRangeEnd|commentReference|footnoteReference|endnoteReference|sectPr)$/.test(e.localName) || numbered(e) || (e.localName === 'br' && /^page$/.test(attr(e, 'type') ?? '')));
        if (!deep && from) { if (ok) runs.set(from, c); from = null; }
      }
    }
    let index = -1, field: { at: number; from: number; end: Element } | null = null;
    for (const c of parent.children) {
      if (!splitRest.has(c)) index++;
      if (dropGone.has(c)) continue;
      const runTo = runs.get(c);
      if (runTo && !brk && !breakNext && !pendingSect && !open.length && !openComments.length && !fieldDepth) field = { at: out.length, from: index, end: runTo };
      /* (anything but a paragraph between a list's items: the list is written new, so nothing of it is lost; a table, a
         content control or the last section ends the list, so it is not between them) */
      if (list && !/^(p|tbl|sdt|customXml|sectPr)$/.test(c.localName)) list.ok = false;
      mark = keepable(c) && !brk && !pendingSect ? out.length : -1;
      const carried = breakNext, soft = noted(c);
      try {
      // a table of contents (paragraphs in Word's "toc 1" to "toc 9" styles): one contents block, made again from the
      // headings with their page numbers when the document is laid out
      /* (a line without such a style between them is the same contents': a second one after it was filled in as well when a
         heading changed. Not the paragraph its field ends in, which may be the text after it) */
      const tocStyle = tocLineOf(c) ?? (tocOpen && tocFields.get(c) === tocOpen && c.nextElementSibling && tocFields.get(c.nextElementSibling) === tocOpen ? tocOpen : undefined);
      if (tocStyle) { close(0); if (tocOpen !== tocStyle) {
        /* its own settings (which levels, which styles), as Word's field has them */
        const ins = byLocal(c, 'instrText').map(e => e.textContent ?? '').join('').trim().replace(/\s+/g, ' '), own = /^TOC\b[^]*?(?= (?:HYPERLINK|PAGEREF)\b|$)/.exec(ins)?.[0] ?? '';
        out += `<div data-toc="1"${TOC_OK.test(own) ? ` data-instr="${esc(own).replace(/"/g, '&quot;')}"` : ''}>${tocLine(c)}</div>`; tocOpen = tocStyle; } else out = out.replace(/<\/div>$/, () => `${tocLine(c)}</div>`); continue; }
      tocOpen = null;
      /* a comment starting or ending between paragraphs or tables (on a whole table) */
      if (c.localName === 'commentRangeStart') { const id = attr(c, 'id'); if (id !== null && !openComments.includes(id)) openComments.push(id); continue; }
      if (c.localName === 'commentRangeEnd') { const id = attr(c, 'id'); openComments = openComments.filter(x => x !== id); continue; }
      if (c.localName === 'p') {
        const starts = !open.length, ok = listKeepable(c) && !(starts && (brk || pendingSect));
        const r = paraHtml(c, brk && !open.length);
        if (r.list) {
          const { id, lvl } = r.list, at = r.list.deep ?? lvl, lv = numLvls.get(id)?.[lvl], fmt = lv?.fmt ?? 'decimal', tag = fmt === 'bullet' ? 'ul' : 'ol';
          const n = counters.get(`${id}:${lvl}`) ?? lv?.start ?? 1;
          counters.set(`${id}:${lvl}`, n + 1);
          // a deeper level starts again after an item above it
          for (let k = lvl + 1; k < 9; k++) counters.delete(`${id}:${k}`);
          const lt = NUM_CSS[fmt];
          if (open.length > at + 1) close(at + 1);
          // another list at the same level is a list of its own
          if (open.length === at + 1 && open[at].id !== id) close(at);
          /* (nor does a level whose numbers name those above stand under another list's) */
          if (at && joined.has(id)) { const k = open.findIndex(o => o.id !== id); if (k >= 0) close(k); }
          if (open.length === at + 1) out += '</li>';
          else if (!open.length) pageBreak();
          if (!open.length) list = { at: out.length, from: index, to: index, ok, soft };
          else if (list) { list.to = index; list.ok &&= ok; list.soft ||= soft; }
          while (open.length < at + 1) {
            const k = open.length, first = k === at, all = numLvls.get(id) ?? [];
            open.push({ id, lvl, tag });
            /* (a level above, opened only to hold this one: at the number it is at) */
            const up = !first && at === lvl && joined.has(id) && all[k] && !/^(bullet|none)$/.test(all[k].fmt) ? all[k] : undefined;
            if (up) { const at0 = Math.max(1, (counters.get(`${id}:${k}`) ?? up.start + 1) - 1), css0 = NUM_CSS[up.fmt]; open[k].tag = 'ol'; out += `<ol${at0 !== 1 ? ` start="${at0}"` : ''}${css0 ? ` style="list-style-type:${css0}"` : ''}${lvtOf(up.text, k, all)}${rsOf(id, k, up)}><li style="list-style-type:none">`; continue; }
            out += `<${tag}${first && tag === 'ol' && n !== 1 ? ` start="${n}"` : ''}${lt ? ` style="list-style-type:${lt}"` : ''}${first && tag === 'ol' ? lvtOf(lv?.text, lvl, all) : ''}${first ? rsOf(id, lvl, lv) : ''}>`; if (!first) out += '<li>';
          }
          out += `<li${r.list.pstyle ? ` data-pstyle="${r.list.pstyle}"` : ''}${r.list.bm ? ` data-bm="${r.list.bm}"` : ''}${mkOf(kid(kid(c, 'pPr'), 'rPr'))}>${r.html}`;
        } else {
          close(0); brk = false;
          /* a paragraph holding only text boxes is not a paragraph of its own (the boxes go after it); keeping it
             would add an empty line each time the file is saved here and read again */
          const empty = !/data-break|<img\b/.test(r.html) && !r.html.replace(/<[^>]+>/g, '').replace(/&nbsp;|\s|\u200b/g, '');
          /* (nor is an empty paragraph that only ends a section: Word shows it as the section break itself) */
          const bare = (pendingBoxes.length && empty) || (sectAfter.has(c) && empty);
          if (!bare) out += r.html;
        }
        if (pendingBoxes.length) { close(0); out += pendingBoxes.join(''); pendingBoxes = []; }
        if (breaksAfter.has(c)) brk = true;
        if (sectAfter.has(c)) { pendingSect = sectAfter.get(c)!.paper; pendingSid = sectAfter.get(c)!.sid; }
      } else if (c.localName === 'tbl') { close(0); pageBreak(); out += tableHtml(c); }
      else if (c.localName === 'sdt' || c.localName === 'customXml') { close(0); pageBreak(); const content = c.localName === 'sdt' ? kid(c, 'sdtContent') : c; if (content) out += bodyHtml(content); }
      } finally {
        if (parent === body) fieldsIn(c);
        /* (only a block that came out whole, not opening a list) */
        if (mark >= 0 && !open.length && out.length > mark) out = `${out.slice(0, mark)}<!--ox:${index}${carried ? 'C' : soft ? 'S' : ''}-->${out.slice(mark)}<!--/ox-->`;
        if (field?.end === c) {
          if (!open.length && out.length > field.at) { out = `${out.slice(0, field.at)}<!--ox:${field.from}-${index}-->${out.slice(field.at)}<!--/ox-->`; tocOpen = null; }
          field = null;
        }
      }
    }
    close(0);
    return out;
  };
  // the page as the first section has it (later sections of another size are named when the file opens)
  const sect = sects[0] ?? null;
  const pg = kid(sect, 'pgSz'), mar = kid(sect, 'pgMar');
  const w = pg ? Number(attr(pg, 'w')) / 20 : 595.28, h = pg ? Number(attr(pg, 'h')) / 20 : 841.89, margin = mar ? Math.round(Number(attr(mar, 'left') ?? 1440) / 20) : 72;
  // wide margins are kept as they are, up to a third of the page on each side (2.5 inches stays 2.5 inches)
  const most = Number.isFinite(w) && Number.isFinite(h) ? Math.min(w, h) / 3 : 144;
  const tw20 = (v: string | null) => (v !== null && Number.isFinite(Number(v)) ? Math.max(0, Math.min(300, Number(v) / 20)) : null);
  const bodyRel = rel; let mainHtml = fingerprintMarked(sanitizeHtml(markOriginal(body ? bodyHtml(body) : ''), true));
  inText = false;
  /* a page break at the very end of the body never carries into a header or note read after it */
  const fresh = () => { breakNext = false; pendingSect = ''; pendingSid = ''; counters.clear(); };
  // headers and footers, as the first section has them: the usual ones, the first page's and the even pages'
  const partOf = (r: Element | undefined) => { const tg = r ? bodyRel.get(rAttr(r, 'id') ?? '') : undefined; return tg ? (tg.startsWith('/') ? tg.slice(1) : `word/${tg.replace(/^\.?\//, '')}`) : null; };
  // the first section's, as its first pages print them; a first section with none of its own (a cover) takes the
  // last section's, the body's own
  const hasHf = (sc: Element | null | undefined) => !!sc && (kids(sc, 'headerReference').length > 0 || kids(sc, 'footerReference').length > 0);
  /* (a first section with none of its own takes the last's, unless later sections are kept with their own) */
  const hfSect = (hasHf(sects[0]) || sidOf.size ? sects[0] : sects[sects.length - 1]) ?? null;
  let numbers = false;
  /** A section's headers and footers, as its references name them; `base`: those it goes on with where it has none */
  const hfOf = (sc: Element | null, base: HFSet | undefined, first: boolean): HFSet => {
    const out: HFSet = {};
    const refOf = (kind: 'header' | 'footer', type: string) => (sc ? kids(sc, `${kind}Reference`) : []).find(r => (attr(r, 'type') ?? 'default') === type);
    for (const k of HF_KEYS) {
      const kind = /eader$/.test(k) ? 'header' : 'footer', type = k.startsWith('first') ? 'first' : k.startsWith('even') ? 'even' : 'default';
      const ref = refOf(kind, type);
      if (!ref) { if (base?.[k]) out[k] = base[k]; continue; }
      const part = partOf(ref); if (!part || !z[part]) continue;
      const root = xml(part).documentElement;
      const name = part.split('/').pop()!, folder = part.slice(0, part.length - name.length);
      rel = relsOf(xml(`${folder}_rels/${name}.rels`)); fresh();
      let html: string;
      try { html = sanitizeHtml(bodyHtml(root), true); } finally { rel = bodyRel; }
      // a footer that only holds the page number (no other words) is PDFBrick's page numbers
      const words = html.replace(/<span\b[^>]*data-field="page"[^>]*>[\s\S]*?<\/span>/g, '').replace(/<[^>]+>/g, '').replace(/&nbsp;|\s/g, '');
      if (first && k === 'footer' && !words && /data-field="page"/.test(html) && isPageNumberPart(read(part))) { numbers = true; continue; }
      out[k] = { html, part };
    }
    const on = (e: Element | undefined) => !!e && attr(e, 'val') !== '0' && attr(e, 'val') !== 'false';
    if (HF_KEYS.some(k => out[k])) {
      if (on(kid(sc, "titlePg") ?? undefined)) out.titlePg = true;
      const even = byLocal(xml('word/settings.xml'), 'evenAndOddHeaders')[0];
      if (on(even)) out.evenOdd = true;
      const sm = kid(sc, 'pgMar'), top = tw20(attr(sm, 'header')), bottom = tw20(attr(sm, 'footer'));
      if (top !== null) out.top = top; if (bottom !== null) out.bottom = bottom;
    }
    return out;
  };
  const hf: HFSet = hfOf(hfSect, undefined, true);
  /* later sections that start a new page: their own margins, headers and page numbers, where they differ */
  const pgNum = (sc: Element | null | undefined) => { const e = kid(sc, 'pgNumType'), st = Number(attr(e, 'start')), f = attr(e, 'fmt'); return { ...(e && attr(e, 'start') !== null && Number.isInteger(st) && st >= 0 && st <= 9999 ? { start: st } : {}), ...(f && PAGE_FMTS.includes(f as PageFmt) ? { fmt: f as PageFmt } : {}) }; };
  const marOf = (sc: Element | null | undefined): [number, number, number, number] | undefined => { const g = kid(sc, 'pgMar'); if (!g) return undefined; const v = (k: string) => { const n = Number(attr(g, k)); return Number.isFinite(n) ? Math.max(0, Math.min(300, Math.round(Math.abs(n) / 20))) : 72; }; return [v('left'), v('top'), v('right'), v('bottom')]; };
  const sectsOut: Record<string, DSect> = {};
  { let prevHf: HFSet = hf, prevMar = marOf(sects[0]);
    sects.forEach((sc, i) => {
      if (!i) return;
      const mm = marOf(sc), sid = sidOf.get(sc);
      /* (a section with a first page of its own but no headers of its own: those before, with its first page) */
      const firstOwn = !hasHf(sc) && !!kid(sc, 'titlePg') && !/^(0|false)$/.test(attr(kid(sc, 'titlePg'), 'val') ?? '');
      const own = hasHf(sc) ? hfOf(sc, prevHf, false) : firstOwn && HF_KEYS.some(k => prevHf[k]) ? { ...prevHf, titlePg: true } : undefined;
      if (own) prevHf = own;
      if (!sid) { prevMar = mm ?? prevMar; return; }
      const d: DSect = { ...pgNum(sc) };
      if (mm && (!prevMar || mm.some((v, k) => v !== prevMar![k]))) d.margins = mm;
      if (own) d.hf = own;
      prevMar = mm ?? prevMar;
      if (Object.keys(d).length) sectsOut[sid] = d;
    }); }
  const first = pgNum(sects[0]);
  /* the works the file cites (Word's sources) */
  const sources = readSources(z, strFromU8);
  // Word's Track Changes switched on in the file
  const trackEl = byLocal(xml('word/settings.xml'), 'trackRevisions')[0], track = !!trackEl && !/^(0|false|off)$/.test(attr(trackEl, 'val') ?? '');
  // the notes' text, from footnotes.xml and endnotes.xml (with their own pictures and links)
  const notes: DNoteText[] = [];
  for (const kind of ['footnote', 'endnote'] as const) {
    const ids = noteRefs.filter(x => x[0] === kind[0]); if (!ids.length) continue;
    const relEntry = [...rels.getElementsByTagName('Relationship')].find(e => (e.getAttribute('Type') ?? '').endsWith(`/${kind}s`));
    const tg = relEntry?.getAttribute('Target'); if (!tg) continue;
    const part = tg.startsWith('/') ? tg.slice(1) : `word/${tg.replace(/^\.?\//, '')}`; if (!z[part]) continue;
    const els = new Map(byLocal(xml(part), kind).map(e => [attr(e, 'id') ?? '', e]));
    const name = part.split('/').pop()!, folder = part.slice(0, part.length - name.length);
    rel = relsOf(xml(`${folder}_rels/${name}.rels`));
    try { for (const id of ids) { const e = els.get(id.slice(1)); fresh(); if (e) notes.push({ id, html: sanitizeHtml(bodyHtml(e), true), ...(kind === 'endnote' ? { end: true } : {}), orig: id.slice(1) }); } } finally { rel = bodyRel; }
  }
  // comments: their text from comments.xml, with replies and resolved ones from commentsExtended.xml (Word 2013 on)
  const comments: DComment[] = [];
  const relTo = (end: string) => { const e = [...rels.getElementsByTagName('Relationship')].find(r => (r.getAttribute('Type') ?? '').endsWith(end)); const tg = e?.getAttribute('Target'); return tg ? (tg.startsWith('/') ? tg.slice(1) : `word/${tg.replace(/^\.?\//, '')}`) : ''; };
  const cPart = relTo('/comments');
  if (cPart && z[cPart] && commented.size) {
    const ex = new Map<string, { parent?: string; done?: boolean }>();
    const exPart = relTo('/commentsExtended');
    if (exPart && z[exPart]) for (const e of byLocal(xml(exPart), 'commentEx')) { const g = (n: string) => e.getAttributeNS('http://schemas.microsoft.com/office/word/2012/wordml', n) ?? e.getAttribute(`w15:${n}`); const pid = g('paraId'); if (pid) ex.set(pid, { parent: g('paraIdParent') ?? undefined, done: g('done') === '1' }); }
    const byPara = new Map<string, string>();
    const name = cPart.split('/').pop()!, folder = cPart.slice(0, cPart.length - name.length);
    rel = relsOf(xml(`${folder}_rels/${name}.rels`));
    try {
      const all = byLocal(xml(cPart), 'comment');
      // a comment's id goes with its last paragraph's paraId (which replies and the resolved flag point at)
      for (const c of all) { const ps = kids(c, 'p'), last = ps[ps.length - 1], pid = last ? (last.getAttributeNS('http://schemas.microsoft.com/office/word/2010/wordml', 'paraId') ?? last.getAttribute('w14:paraId')) : null; if (pid) byPara.set(pid, attr(c, 'id') ?? ''); }
      for (const c of all) {
        const id = attr(c, 'id') ?? '';
        const ps = kids(c, 'p'), last = ps[ps.length - 1], pid = last ? (last.getAttributeNS('http://schemas.microsoft.com/office/word/2010/wordml', 'paraId') ?? last.getAttribute('w14:paraId')) : null;
        const info = pid ? ex.get(pid) : undefined, parent = info?.parent ? byPara.get(info.parent) : undefined;
        // a comment on words in the text, or a reply to one
        if (!commented.has(id) && parent === undefined) continue;
        fresh();
        comments.push({ id: `c${id}`, author: attr(c, 'author') ?? '', html: sanitizeHtml(bodyHtml(c), true), ...(attr(c, 'date') ? { date: attr(c, 'date')! } : {}), ...(parent !== undefined ? { parent: `c${parent}` } : {}), ...(info?.done ? { done: true } : {}) });
      }
    } finally { rel = bodyRel; }
  }
  /* the top, right and bottom margins when one differs from the left (each kept within the same bounds) */
  const side = (k: string) => { const v = mar ? Number(attr(mar, k)) : NaN; return Number.isFinite(v) ? Math.max(18, Math.min(most, Math.round(Math.abs(v) / 20))) : null; };
  const left = Math.max(18, Math.min(most, margin)), sides = [side('top') ?? left, side('right') ?? left, side('bottom') ?? left] as [number, number, number];
  /* a reply is on its comment's words (Word writes its range there too): shown with the comment, not as words of its own */
  const replyOf = new Map(comments.filter(c => c.parent).map(c => [c.id, c.parent!]));
  if (replyOf.size && /data-c="/.test(mainHtml)) {
    const d = new DOMParser().parseFromString(`<body>${mainHtml}</body>`, 'text/html');
    const all = [...d.querySelectorAll<HTMLElement>('span[data-c]')], shown = new Set(all.map(sp => sp.dataset.c ?? ''));
    /* (a reply to a reply: on the words of the first comment up its thread that has words) */
    const upHas = (id: string) => { const seen = new Set<string>(); for (let at = replyOf.get(id); at && !seen.has(at); at = replyOf.get(at)) { seen.add(at); if (shown.has(at)) return true; } return false; };
    for (const sp of all) if (upHas(sp.dataset.c ?? '')) sp.replaceWith(...sp.childNodes);
    mainHtml = d.body.innerHTML;
  }
  if (refAlias.size) mainHtml = mainHtml.replace(/(<span data-xref=")([^"]+)(")/g, (all, a: string, id: string, z: string) => (refAlias.has(id) ? a + refAlias.get(id)! + z : all));
  if (/data-xref=/.test(mainHtml)) {
    /* a reference to a bookmark that is not on a heading (a table, a figure) shows the words Word showed and stays Word's
       field: Write's own cross-references point at headings only */
    const marks = new Set([...mainHtml.matchAll(/\sdata-bm="([^"]+)"/g)].flatMap(m => m[1].split(' ')));
    const hids = new Set([...mainHtml.matchAll(/<h[1-3]\b[^>]*\sdata-hid="([^"]+)"/g)].map(m => m[1]));
    mainHtml = mainHtml.replace(/<span data-xref="([^"]+)" data-show="(page|text)">([^<]*)<\/span>/g, (all, id: string, kind: string, shown: string) => (hids.has(id) ? all : marks.has(id) ? `<span data-ref="${kind === 'page' ? 'PAGEREF' : 'REF'} ${id} \\h">${shown}</span>` : shown));
  }
  /* the file's own paragraph styles the text uses, with their look, so they can be put on other paragraphs here */
  /* (the body, the headers and footers, the notes and the comments) */
  const everywhere = [mainHtml, ...[hf, ...Object.values(sectsOut).map(s => s.hf)].flatMap(h => HF_KEYS.map(k => h?.[k]?.html ?? '')), ...notes.map(n => n.html), ...comments.map(c => c.html)].join('');
  const ownStyles: DStyle[] = [];
  for (const id of new Set([...everywhere.matchAll(/data-pstyle="([\w-]{1,80})"/g)].map(m => m[1]))) {
    const el = styleEl.get(id); if (!el || ownStyle(id) !== 'normal') continue;
    const ids = chain(id).filter(c => !isDefault(c));
    const rp = (n: string) => { for (const c of ids) { const e = kid(kid(styleEl.get(c), 'rPr'), n); if (e) return e; } return null; };
    const pp = (n: string) => { for (const c of ids) { const e = kid(kid(styleEl.get(c), 'pPr'), n); if (e) return e; } return null; };
    const on = (n: string) => { const e = rp(n); return !!e && !/^(0|false)$/.test(attr(e, 'val') ?? ''); };
    const st: string[] = [];
    const font = attr(rp('rFonts'), 'ascii'), sz = Number(attr(rp('sz'), 'val')), col = attr(rp('color'), 'val'), jc = attr(pp('jc'), 'val'), sp = pp('spacing');
    const fnt = font?.replace(/[;:"'<>{}()\\]/g, '').trim();
    if (fnt) st.push(`font-family:${/\s/.test(fnt) ? `'${fnt}'` : fnt}`);
    if (sz > 0) st.push(`font-size:${sz / 2}px`);
    if (col && /^[0-9A-Fa-f]{6}$/.test(col)) st.push(`color:#${col}`);
    if (on('b')) st.push('font-weight:700'); if (on('i')) st.push('font-style:italic');
    if (jc === 'center' || jc === 'right' || jc === 'both') st.push(`text-align:${jc === 'both' ? 'justify' : jc}`);
    const b4 = Number(attr(sp, 'before')), af = Number(attr(sp, 'after'));
    if (b4 >= 0 && attr(sp, 'before') !== null) st.push(`margin-top:${+(b4 / 20).toFixed(1)}px`);
    if (af >= 0 && attr(sp, 'after') !== null) st.push(`margin-bottom:${+(af / 20).toFixed(1)}px`);
    ownStyles.push({ id, name: (attr(kid(el, 'name'), 'val') ?? id).slice(0, 60), css: st.join(';') });
  }
  return { html: mainHtml, bases: Object.fromEntries([...bases].filter(([, v]) => v)), page: { w, h, margin: left, ...(sides.some(v => v !== left) ? { sides } : {}), ...(numbers ? { numbers } : {}), ...(HF_KEYS.some(k => hf[k]) ? { hf } : {}), ...(notes.length ? { notes } : {}), ...(track ? { track } : {}), ...(comments.length ? { comments } : {}), ...(first.start !== undefined ? { pageStart: first.start } : {}), ...(first.fmt ? { pageFmt: first.fmt } : {}), ...(Object.keys(sectsOut).length ? { sects: sectsOut } : {}), ...(ownStyles.length ? { styles: ownStyles } : {}), ...(sources.length ? { sources } : {}), ...(/^[a-z]{2,3}(-|$)/.test(docLang) ? { lang: docLang.split('-')[0] } : {}) } };
}
