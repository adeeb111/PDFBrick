// Presentations: each slide is a PDF page with PDFBrick drawings on it (text boxes, shapes, lines,
// tables, pictures). These turn that into a PowerPoint file and back, keeping things editable.
import { isBold } from './bold';
import { cleanSrc } from '../draw/clean-pics';
import { strFromU8 } from 'fflate';
import { safeUnzip, parseSafeXml } from '../formats/zip';
import { x, EMU, XML, zip, wordLang, coreProps, imageSize, fromBase64, toBase64 } from '../rebuild/ooxml';
import { bbOf, uid, emptyPage, type DPage, type DFrame, type DBox, type DPic, type TransitionKind } from '../draw/model';
import { smartWords, boxWords } from './smartart';
import { boxInk, pageInk, linkRoute } from '../draw/display';
import { chartFromXml, chartSpecFromXml, chartSvg } from './chart';
import { readSpec, chartPart, type ChartSpec } from './chart-part';
import { timingXml, transitionXml } from './pptx-timing';
import { bytesKey, relKeyed, setOwnLook } from './pptx-keep';
import { sanitizeHtml } from '../text/sanitize';
import { cssStack } from '../text/fonts';
import { t } from '../i18n/i18n';
import { metafileUrl } from './metafile';
// elements found by their local name, whatever namespace prefix the file uses (some XML parsers do not match '*'
// or a namespace given this way); Word and PowerPoint reuse no local name across the namespaces read here
const byLocal = (el: Document | Element, n: string) => [...el.getElementsByTagName('*')].filter(e => e.localName === n);

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const hex6 = (c?: string) => (c ?? '').replace('#', '').toUpperCase().slice(0, 6) || '000000';
/** a see-through shape's opacity (0 to 1) as PowerPoint writes it on a colour; none when solid */
const alphaXml = (op?: number) => (op !== undefined && op < 1 ? `<a:alpha val="${Math.round(Math.max(0, op) * 100000)}"/>` : '');
/** a colour, with its alpha when see-through (a solid one is written as before) */
const srgb = (val: string, op?: number) => { const a = alphaXml(op); return a ? `<a:srgbClr val="${val}">${a}</a:srgbClr>` : `<a:srgbClr val="${val}"/>`; };
let pen: CanvasRenderingContext2D | null | undefined;
/** A CSS colour as RRGGBB, or '' for none. One seen through is mixed with the white under it (PowerPoint's text and
 *  fills are written solid). */
const rgbHex = (c: string): string => {
  const m = /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+)(%?))?/.exec(c);
  if (m) { const a = m[4] === undefined ? 1 : Math.min(1, Number(m[4]) / (m[5] ? 100 : 1)); return a === 0 ? '' : [m[1], m[2], m[3]].map(v => Math.round(Number(v) * a + 255 * (1 - a)).toString(16).padStart(2, '0')).join('').toUpperCase(); }
  if (/^#[0-9a-f]{6}$/i.test(c)) return c.slice(1).toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(c)) return [...c.slice(1)].map(v => v + v).join('').toUpperCase();
  /* (a colour by its name: the browser knows them) */
  if (!/^[a-z]+$/i.test(c) || /^(transparent|inherit|initial|unset|currentcolor)$/i.test(c)) return '';
  try { pen ??= document.createElement('canvas').getContext('2d'); if (!pen) return ''; pen.fillStyle = '#010203'; pen.fillStyle = c; const v = String(pen.fillStyle); return /^#[0-9a-f]{6}$/i.test(v) && v !== '#010203' ? v.slice(1).toUpperCase() : ''; } catch { return ''; }
};

/** A CSS font size in points, within PowerPoint's 1 to 4000. On a page 1 CSS px is 1 pt (as frames are drawn); em, rem
 *  and % are against the size around it. Sizes given by name (small, large) are left to the size around them. */
function fontPt(v: string, around: number | undefined): number | undefined {
  const m = /^\s*([\d.]+)\s*(px|pt|em|rem|%)?\s*$/i.exec(v ?? ''); if (!m) return around;
  const n = Number(m[1]), u = (m[2] ?? 'px').toLowerCase(), base = around ?? 18;
  const pt = u === 'em' || u === 'rem' ? n * base : u === '%' ? (n / 100) * base : n;
  return Number.isFinite(pt) && pt > 0 ? Math.min(4000, Math.max(1, pt)) : around;
}

/** A piece of a text box: its paragraphs and their height, then the table or picture that follows them. */
interface Part { paras: string; h: number; el?: HTMLTableElement | HTMLImageElement }
/** The largest text size set in an element, or the size around it. */
const largest = (el: Element, around = 18) => Math.max(0, ...[el, ...el.querySelectorAll('[style*="font-size"]')].map(e => ((e as HTMLElement).style?.fontSize ? fontPt((e as HTMLElement).style.fontSize, around) ?? 0 : 0))) || around;
/** About how high a text stands in a width (letters half as wide as they are high). */
const textHeight = (words: string, size: number, w: number) => words.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil((l.length * size * 0.5) / Math.max(size, w))), 0) * size * 1.2;

/* how words are struck, raised or lowered, and spaced, by their tag or their style */
const struck = (tag: string, s: CSSStyleDeclaration) => (/line-through/.test(s.textDecorationLine) ? (s.textDecorationStyle === 'double' ? 'dbl' : 'sng') : /^(S|STRIKE|DEL)$/.test(tag) ? 'sng' : undefined);
const raised = (tag: string, s: CSSStyleDeclaration) => (tag === 'SUP' || s.verticalAlign === 'super' ? 30000 : tag === 'SUB' || s.verticalAlign === 'sub' ? -25000 : undefined);
const spacingOf = (s: CSSStyleDeclaration) => (s.letterSpacing === 'normal' ? 0 : /^-?[\d.]+(px|pt)$/.test(s.letterSpacing) ? parseFloat(s.letterSpacing) : undefined);

/** HTML paragraphs → DrawingML paragraphs. link: gives the relationship id for a web or mail link (the slide's own list of links); without it links are text.
 *  cut: a text box of this width taken apart at its tables and pictures, which PowerPoint keeps as objects of their own. */
function htmlParas(html: string, cut?: { w: number; parts: Part[] }, link?: (url: string) => string): string {
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  let paras: string[] = [], height = 0;
  const split = (el?: HTMLTableElement | HTMLImageElement) => { cut!.parts.push({ paras: paras.join(''), h: height, ...(el ? { el } : {}) }); paras = []; height = 0; };
  type St = { b?: boolean; i?: boolean; u?: boolean; /** struck through, once or twice */ s?: 'sng' | 'dbl'; /** raised or lowered */ up?: 30000 | -25000; /** letter spacing in points */ spc?: number; size?: number; color?: string; font?: string; rid?: string; jump?: boolean; fld?: string };
  const runs = (nodes: Iterable<Node>, st: St): string => {
    let out = '';
    for (const n of nodes) {
      if (n.nodeType === 3) { const t = (n as Text).data, tag = st.fld ? `a:fld id="${st.fld === 'slidenum' ? '{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}' : '{5BCAD085-E8A6-8845-BD4E-CB4CCA059FC4}'}" type="${st.fld}"` : 'a:r'; if (t) out += `<${tag}><a:rPr lang="en-US"${st.size ? ` sz="${Math.round(st.size * 100)}"` : ''} b="${st.b ? 1 : 0}" i="${st.i ? 1 : 0}"${st.u ? ' u="sng"' : ''}${st.s ? ` strike="${st.s}Strike"` : ''}${st.up ? ` baseline="${st.up}"` : ''}${st.spc ? ` spc="${Math.round(st.spc * 100)}"` : ''} dirty="0">${st.color ? `<a:solidFill><a:srgbClr val="${st.color}"/></a:solidFill>` : ''}${st.font ? `<a:latin typeface="${x(st.font)}"/><a:cs typeface="${x(st.font)}"/>` : ''}${st.rid ? `<a:hlinkClick r:id="${st.rid}"${st.jump ? ' action="ppaction://hlinksldjump"' : ''}/>` : ''}</a:rPr><a:t>${x(t)}</a:t></${tag.split(' ')[0]}>`; continue; }
      if (n.nodeType !== 1) continue;
      const el = n as HTMLElement, s = el.style, t = el.tagName;
      if (t === 'BR') { out += '<a:br/>'; continue; }
      // lists and other blocks inside a line are paragraphs of their own (walk takes them)
      if (BLOCKS.test(t)) continue;
      // a web or mail link stays a link in PowerPoint
      const href = t === 'A' ? el.getAttribute('href') ?? '' : '';
      /* (a jump to another slide too: #page=3) */
      const mine = !!link && (/^(https?:|mailto:)/i.test(href) || /^#page=\d+$/.test(href)), rid = mine ? link!(href) || undefined : st.rid, jump = mine ? href.startsWith('#') && !!rid : st.jump;
      /* (a slide number or date that PowerPoint keeps up to date stays one) */
      const fd = el.dataset.field, fld = fd === 'page' ? 'slidenum' : fd && /^datetime\d{0,2}$/.test(fd) ? fd : st.fld;
      out += runs(el.childNodes, { rid, jump, fld, b: st.b || t === 'B' || t === 'STRONG' || isBold(s.fontWeight), i: st.i || t === 'I' || t === 'EM' || s.fontStyle === 'italic', u: st.u || t === 'U' || /underline/.test(s.textDecorationLine), s: struck(t, s) ?? st.s, up: raised(t, s) ?? st.up, spc: spacingOf(s) ?? st.spc, size: s.fontSize ? fontPt(s.fontSize, st.size) : st.size, color: rgbHex(s.color) || st.color, font: s.fontFamily ? s.fontFamily.split(',')[0].replace(/["']/g, '').trim() : st.font });
    }
    return out;
  };
  // a list's own bullet (list-style-type: "►") goes out as that character
  /* (a numbered list: its kind of number, and the number it starts at) */
  /* (what stands round the number, "a)" or "(a)", is in data-lvt, as for a Word file's lists) */
  const roundOf = (el: HTMLElement) => ({ '%n)': 'ParenR', '(%n)': 'ParenBoth', '%n': 'Plain' } as Record<string, string>)[el.dataset.lvt ?? ''] ?? 'Period';
  const numberOf = (el: HTMLElement) => { const n = Number(el.getAttribute('start')); return `1${({ 'lower-alpha': 'alphaLc', 'upper-alpha': 'alphaUc', 'lower-roman': 'romanLc', 'upper-roman': 'romanUc' } as Record<string, string>)[el.style.listStyleType] ?? 'arabic'}${roundOf(el)}${Number.isInteger(n) && n > 1 && n < 32768 ? `" startAt="${n}` : ''}`; };
  const bulletOf = (el: HTMLElement) => /^\s*["'](.+?)\s*["']\s*$/.exec(el.style.listStyleType)?.[1] || '•';
  // one paragraph: el gives its alignment and look, nodes its text; lvl and bullet when it is a list item
  const para = (el: HTMLElement, list: Iterable<Node>, bullet?: string, lvl = 0, around?: St) => {
    const nodes = [...list], pics = cut ? nodes.flatMap(n => (n.nodeType !== 1 ? [] : (n as Element).tagName === 'IMG' ? [n as HTMLImageElement] : [...(n as Element).querySelectorAll('img')])) : [];
    /* (a line that is only a picture is no line of text) */
    if (pics.length && !nodes.some(n => (n.textContent ?? '').trim())) { for (const p of pics) split(p); return; }
    const s = el.style, algn = ({ center: 'ctr', right: 'r', justify: 'just' } as Record<string, string>)[s.textAlign];
    const bu = bullet === undefined ? '<a:buNone/>' : !/^1\w+(Period|ParenR|ParenBoth|Plain)("|$)/.test(bullet) ? `<a:buChar char="${x(bullet || '•')}"/>` : `<a:buAutoNum type="${bullet.slice(1)}"/>`;
    const size = s.fontSize ? fontPt(s.fontSize, around?.size) : around?.size;
    // the height this paragraph takes, from its largest text, so a table after it is placed below it
    if (cut) height += textHeight(nodes.map(n => ((n as Element).tagName === 'BR' ? '\n' : n.textContent ?? '')).join('').replace(/\n$/, ''), largest(el, size ?? 18), cut.w - (bullet === undefined ? 0 : 22 * (lvl + 1)));
    const marL = 285750 * (lvl + 1);
    paras.push(`<a:p><a:pPr${bullet !== undefined ? ` marL="${marL}"${lvl ? ` lvl="${Math.min(8, lvl)}"` : ''} indent="-285750"` : ''}${algn ? ` algn="${algn}"` : ''}${(el.closest('[dir]')?.getAttribute('dir') ?? '').toLowerCase() === 'rtl' ? ' rtl="1"' : ''}>${bu}</a:pPr>${runs(nodes, { ...around, size, color: rgbHex(s.color) || around?.color, b: isBold(s.fontWeight) || around?.b, i: s.fontStyle === 'italic' || around?.i, font: s.fontFamily ? s.fontFamily.split(',')[0].replace(/["']/g, '').trim() || around?.font : around?.font })}</a:p>`);
    for (const p of pics) split(p);
  };
  const some = (nodes: Node[]) => nodes.some(n => n.nodeType === 1 || (n.nodeType === 3 && (n as Text).data.trim()));
  // text beside blocks (typed straight into the frame, or around a pasted paragraph) is a paragraph of its own; each
  // block inside a DIV is its own paragraph. bullet and lvl: the list being walked
  const walk = (parent: HTMLElement, bullet?: string, lvl = -1) => {
    let pend: Node[] = [];
    const flush = () => { if (some(pend)) para(parent, pend); pend = []; };
    for (const n of parent.childNodes) {
      const el = n as HTMLElement, t = el.tagName;
      if (n.nodeType !== 1 || !BLOCKS.test(t)) { if (n.nodeType === 1 || n.nodeType === 3) pend.push(n); continue; }
      flush();
      if (t === 'UL' || t === 'OL') { walk(el, t === 'UL' ? bulletOf(el) : numberOf(el), lvl + 1); continue; }
      if (t === 'TABLE' && cut) { split(el as HTMLTableElement); continue; }
      if (t === 'TABLE') { for (const r of (el as HTMLTableElement).rows) para(el, [document.createTextNode([...r.cells].map(c => c.textContent?.trim()).join('   '))]); continue; }
      if (t === 'LI') {
        // the item's own text, then its sub-lists one level down
        // (paragraphs inside the item, as pasted from web pages, are its lines)
        const own: Node[] = [];
        for (const c of el.childNodes) {
          if (c.nodeType === 1 && /^(UL|OL)$/.test((c as Element).tagName)) continue;
          if (c.nodeType === 1 && BLOCKS.test((c as Element).tagName)) { if (some(own)) own.push(document.createElement('br')); own.push(...c.childNodes); } else own.push(c);
        }
        para(el, own, bullet ?? '•', Math.max(0, lvl));
        for (const sub of el.children) if (sub.tagName === 'UL' || sub.tagName === 'OL') walk(sub as HTMLElement, sub.tagName === 'UL' ? bulletOf(sub as HTMLElement) : numberOf(sub as HTMLElement), Math.max(0, lvl) + 1);
        continue;
      }
      if ([...el.children].some(c => BLOCKS.test(c.tagName))) { walk(el, bullet, lvl); continue; }
      para(el, el.childNodes);
    }
    flush();
  };
  walk(d.body);
  if (cut) { if (paras.length) split(); return ''; }
  return paras.join('') || '<a:p><a:endParaRPr lang="en-US"/></a:p>';
}
const BLOCKS = /^(P|H1|H2|H3|H4|H5|H6|DIV|UL|OL|LI|TABLE|BLOCKQUOTE|PRE|SECTION|ARTICLE|HEADER|FOOTER|MAIN|ASIDE|FIGURE|NAV)$/;

const LINE = 'w="6350"><a:solidFill><a:srgbClr val="9AA3AF"/></a:solidFill>';
/* the parts of a table its PowerPoint style can mark */
const TABLE_LOOK = ['firstRow', 'firstCol', 'lastRow', 'lastCol', 'bandRow', 'bandCol'];
/** A table's PowerPoint style as read (data-tstyle: its id, then the parts it marks), when it has one. */
const tableStyleOf = (t: HTMLTableElement) => { const v = (t.dataset.tstyle ?? '').split(' '); return /^\{[0-9A-Fa-f-]{36}\}$/.test(v[0]) ? { id: v[0], look: v.slice(1).filter(a => TABLE_LOOK.includes(a)) } : null; };
/** An HTML table → a real PowerPoint table, keeping each cell's bold, text colour, fill and links. Every row holds one
 *  cell per column: cells covered by a cell above that spans rows (vMerge) or beside one that spans columns (hMerge),
 *  and empty cells at the end of a short row. */
function htmlTable(t: HTMLTableElement, w: number, link?: (url: string) => string): { xml: string; h: number } {
  if (!(w >= 20)) w = 400;
  const rows = [...t.rows];
  // the grid: which column each cell starts in, with rows covered from above
  const below: { left: number; span: number }[] = [];
  const laid = rows.map(r => {
    const cells: ({ c: HTMLTableCellElement; col: number } | { cover: 'v' | 'h' | 'vh'; col: number })[] = [];
    let col = 0;
    const take = () => { while (below[col]?.left > 0) { const b = below[col]; for (let k = 0; k < b.span; k++) cells.push({ cover: k ? 'vh' : 'v', col: col + k }); b.left--; col += b.span; } };
    for (const c of r.cells) {
      take();
      const span = Math.max(1, c.colSpan);
      cells.push({ c, col });
      for (let k = 1; k < span; k++) cells.push({ cover: 'h', col: col + k });
      if (c.rowSpan > 1) below[col] = { left: c.rowSpan - 1, span };
      col += span;
    }
    take();
    return cells;
  });
  const n = Math.max(1, ...laid.map(r => r.length));
  // column widths from the first row (px or %), the rest shared equally
  const want: (number | null)[] = Array(n).fill(null), was = (t.dataset.cols ?? '').split(' ').map(Number).filter(v => v > 0); let col = 0;
  for (const c of rows[0]?.cells ?? []) {
    const sw = c.style.width, v = parseFloat(sw), span = Math.max(1, c.colSpan);
    /* (a cell over several columns shares its width between them as the file did: data-cols) */
    if (v > 0) { const mine = was.length === n ? was.slice(col, col + span) : [], all = mine.reduce((a, b) => a + b, 0), W = sw.endsWith('%') ? w * v / 100 : v; for (let k = 0; k < span && col + k < n; k++) want[col + k] = all > 0 ? W * mine[k] / all : W / span; }
    col += span;
  }
  const fixed = want.reduce<number>((a, v) => a + (v ?? 0), 0), free = want.filter(v => v === null).length;
  const scale = fixed > w ? w / fixed : 1, rest = free ? Math.max(0, w - fixed * scale) / free : 0;
  const cols = want.map(v => v === null ? rest : v * scale);
  const empty = (a = '') => `<a:tc${a}><a:txBody><a:bodyPr/><a:lstStyle/><a:p/></a:txBody><a:tcPr/></a:tc>`;
  /* a table with a PowerPoint style keeps it: its cells set only what is their own (a fill), the style draws the rest */
  const ts = tableStyleOf(t);
  let h = 0;
  const body = laid.map(r => {
    let cells = '';
    /* a row as high as its tallest cell's text, with PowerPoint's cell margins */
    const rh = Math.max(22, ...r.map(cell => ('cover' in cell || cell.c.rowSpan > 1 ? 0 : textHeight(htmlText(cell.c.innerHTML), largest(cell.c), cols.slice(cell.col, cell.col + Math.max(1, cell.c.colSpan)).reduce((a, b) => a + b, 0) - 14.4) + 7.2)));
    h += rh;
    for (const cell of r) {
      if ('cover' in cell) { cells += empty(cell.cover === 'h' ? ' hMerge="1"' : cell.cover === 'v' ? ' vMerge="1"' : ' hMerge="1" vMerge="1"'); continue; }
      const c = cell.c, span = Math.max(1, c.colSpan), bold = c.tagName === 'TH' || isBold(c.style.fontWeight), colr = rgbHex(c.style.color), fill = rgbHex(c.style.backgroundColor);
      const inner = c.querySelector('p,ul,ol,h1,h2,h3,div') ? c.innerHTML : `<p>${c.innerHTML}</p>`;
      const al = ({ center: 'ctr', right: 'r' } as Record<string, string>)[c.style.textAlign];
      let paras = htmlParas(inner, undefined, link);
      if (bold) paras = paras.replace(/ b="0"/g, ' b="1"');
      else if (ts) paras = paras.replace(/(<a:rPr\b[^>]*?) b="0"/g, '$1').replace(/(<a:rPr\b[^>]*?) i="0"/g, '$1');
      if (colr) paras = paras.replace(/<a:rPr([^>]*)>(?!<a:solidFill>)/g, `<a:rPr$1><a:solidFill><a:srgbClr val="${colr}"/></a:solidFill>`);
      if (al) paras = paras.replace(/<a:pPr(?![^>]*algn)/g, () => `<a:pPr algn="${al}"`);
      cells += `<a:tc${span > 1 ? ` gridSpan="${span}"` : ''}${c.rowSpan > 1 ? ` rowSpan="${c.rowSpan}"` : ''}><a:txBody><a:bodyPr/><a:lstStyle/>${paras}</a:txBody>${ts ? `<a:tcPr>${fill ? `<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>` : ''}</a:tcPr>` : `<a:tcPr><a:lnL ${LINE}</a:lnL><a:lnR ${LINE}</a:lnR><a:lnT ${LINE}</a:lnT><a:lnB ${LINE}</a:lnB>${fill ? `<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>` : '<a:noFill/>'}</a:tcPr>`}</a:tc>`;
    }
    for (let k = r.length; k < n; k++) cells += empty();
    return `<a:tr h="${EMU(rh)}">${cells}</a:tr>`;
  }).join('');
  return { xml: `<a:tbl>${ts ? `<a:tblPr${ts.look.map(a => ` ${a}="1"`).join('')}><a:tableStyleId>${ts.id}</a:tableStyleId></a:tblPr>` : '<a:tblPr/>'}<a:tblGrid>${cols.map(c => `<a:gridCol w="${EMU(c)}"/>`).join('')}</a:tblGrid>${body}</a:tbl>`, h };
}

/** A text box's words, a line per paragraph. */
function htmlText(html: string): string {
  const plain = html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(td|th)>\s*(?=<t[dh]\b)/gi, '\t').replace(/<\/(p|div|li|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, '');
  /* (every entity a page can hold, decoded by the parser) */
  const words = plain.includes('&') ? new DOMParser().parseFromString(`<body><pre>\n${plain.replace(/</g, '&lt;')}</pre></body>`, 'text/html').body.textContent ?? '' : plain;
  return words.replace(/\u00a0/g, ' ').replace(/\n{2,}/g, '\n').trim();
}

/** A text typed on the slide master or a layout, as the paragraphs that go into its shape there. */
/* (runs with no look of their own take the master's: plain bold and italic are not written) */
export const masterParas = (html: string): string => htmlParas(html).replace(/(<a:rPr\b[^>]*?) b="0"/g, '$1').replace(/(<a:rPr\b[^>]*?) i="0"/g, '$1');

/** The names of the footer's boxes in the file, so they are known again when it is opened. */
const FOOT_T = 'PDFBrick Footer', FOOT_N = 'PDFBrick Slide Number', FOOT_D = 'PDFBrick Date';

/** The layout a slide's placeholders ask for: 1 title slide, 2 title and content, 3 title only, 4 blank. */
const layoutOf = (ph: string[]) => (ph.includes('ctrTitle') ? 1 : ph.some(q => /^title/.test(q)) ? (ph.some(q => /^(body|obj)/.test(q)) ? 2 : 3) : 4);

/** The parts of these items drawn one after the other at one place, so they can be a group: joined into the part at
 *  `at`, with the box round them (in EMU). Null when something else lies between them, over or under one of them, and
 *  the order it is seen in would change. */
export function groupParts(parts: { item: string; xml: string }[], has: Set<string>): { at: number; x: number; y: number; w: number; h: number } | null {
  const mine = parts.flatMap((q, k) => (has.has(q.item) ? [k] : [])); if (mine.length < 2) return null;
  const boxes = (xml: string) => [...xml.matchAll(/<a:off x="(-?\d+)" y="(-?\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/>/g)].map(m => m.slice(1).map(Number));
  const hit = (a: string, b: string) => boxes(a).some(([x1, y1, w1, h1]) => boxes(b).some(([x2, y2, w2, h2]) => x1 < x2 + w2 && x2 < x1 + w1 && y1 < y2 + h2 && y2 < y1 + h1));
  const lo = mine[0], hi = mine[mine.length - 1], others = parts.slice(lo, hi + 1).map((_, k) => lo + k).filter(k => !mine.includes(k));
  /* up to the last one's place: nothing between may lie over an earlier one; down to the first one's: nor under a later */
  const up = !others.some(o => mine.some(m => m < o && hit(parts[m].xml, parts[o].xml))), down = !up && !others.some(o => mine.some(m => m > o && hit(parts[m].xml, parts[o].xml)));
  if (!up && !down) return null;
  const xml = mine.map(k => parts[k].xml).join(''), all = boxes(xml); if (!all.length) return null;
  const x0 = Math.min(...all.map(b => b[0])), y0 = Math.min(...all.map(b => b[1])), joined = { item: parts[up ? hi : lo].item, xml };
  const rest = parts.flatMap((q, k) => (k === (up ? hi : lo) ? [joined] : mine.includes(k) ? [] : [q]));
  parts.splice(0, parts.length, ...rest);
  return { at: parts.indexOf(joined), x: x0, y: y0, w: Math.max(...all.map(b => b[0] + b[2])) - x0, h: Math.max(...all.map(b => b[1] + b[3])) - y0 };
}

/** The parts cut from a picture's left, top, right and bottom, as fractions of it. */
type Crop = [number, number, number, number];
/* A picture cropped or turned in PowerPoint is drawn that way for the page (picturesToPng). What it was made from is
   kept, by the picture made: saved back it is the file's own picture again, with its crop, its turn and all of it. */
type Made = { src: string; crop?: Crop; turn?: number; w: number; h: number; bw: number; bh: number };
const madeFrom = new Map<string, Made[]>();
/* (the same for a picture just read and not drawn yet: how the slide shows it) */
const asRead = new WeakMap<DPic, { crop?: Crop; turn?: number }>();
const srcKey = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return `${s.length}:${h >>> 0}`; };
/** A picture as the file has it: the whole of it, how it is cropped and turned, and its box before the turn. */
function asInFile(im: DPic): { src: string; crop?: Crop; turn?: number; x: number; y: number; w: number; h: number } {
  const read = asRead.get(im); if (read) return { ...im, ...read };
  const all = madeFrom.size ? madeFrom.get(srcKey(im.src)) : undefined; if (!all) return im;
  const near = (a: number, b: number) => Math.abs(a - b) < 0.01, m = all.find(o => near(o.bw, im.w) && near(o.bh, im.h)) ?? all[0];
  /* (made larger or smaller here: a picture turned askew and then stretched one way is no longer a turned box) */
  const kx = im.w / m.bw, ky = im.h / m.bh, turn = ((m.turn ?? 0) % 360 + 360) % 360, even = Math.abs(kx - ky) < 0.005, side = turn % 180 === 90;
  if (!even && turn % 90) return im;
  const w = m.w * (near(m.bw, im.w) && near(m.bh, im.h) ? 1 : side ? ky : kx), h = m.h * (near(m.bw, im.w) && near(m.bh, im.h) ? 1 : side ? kx : ky);
  return { src: m.src, crop: m.crop, turn: m.turn, x: im.x + im.w / 2 - w / 2, y: im.y + im.h / 2 - h / 2, w, h };
}

/* A slide's or its notes' text says the language its spelling is checked in, as Write's does (docx-io.ts); in text, " is written &quot; */
const inLang = (xml: string, spell?: string) => (spell && spell !== 'off' && spell !== 'en' ? xml.replace(/ lang="en-US"/g, ` lang="${wordLang(spell)}"`) : xml);
/* the language most of a slide's text is in, when it is one that can be chosen here other than English (nothing said is English) */
const spellOf = (d: Document | Element): string | undefined => {
  const n = new Map<string, number>(); for (const r of byLocal(d, 'rPr')) { const l = (r.getAttribute('lang') ?? '').slice(0, 2).toLowerCase(); const long = [...(r.parentNode?.childNodes ?? [])].find(c => (c as Element).localName === 't')?.textContent?.trim().length; if (l && long) n.set(l, (n.get(l) ?? 0) + long); }
  const top = [...n].sort((a, b) => b[1] - a[1])[0]?.[0]; return top && /^(fr|es|ar|bn|de|pt|it)$/.test(top) ? top : undefined;
};

export function slidesToPptx(pages: DPage[], size: { w: number; h: number }, title: string, backgrounds: (Uint8Array | null)[] = [], /** the highest shape id of the slide each page came from: new shapes get ids above it */ above: number[] = []): Uint8Array {
  const files: Record<string, string | Uint8Array> = {};
  let img = 0; const inFile = new Map<string, string>();
  pages.forEach((all, i) => {
    const rels = [`<Relationship Id="rIdL" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout${layoutOf(all.frames.filter(f => f.ph && !/^(LY|KP)/.test(f.id)).map(f => f.ph!))}.xml"/>`];
    // the notes layer (sticky notes and what was put on that layer) becomes the slide's speaker notes, not part of it
    const off = (l?: string) => l === 'notes', gone = new Set(all.boxes.filter(b => off(b.layer)).map(b => b.id));
    const said = [...all.notes.map(n => n.text), ...all.boxes.filter(b => off(b.layer)).map(b => b.text), ...all.texts.filter(t => off(t.layer)).map(t => t.text),
      ...all.frames.filter(f => off(f.layer)).map(f => htmlText(f.html)), ...all.tables.filter(t => off(t.layer)).map(t => t.rows.map(r => r.join('\t')).join('\n'))].map(s => s.trim()).filter(Boolean);
    const p: DPage = { ...all, notes: [], boxes: all.boxes.filter(b => !gone.has(b.id)), texts: all.texts.filter(t => !off(t.layer)), frames: all.frames.filter(f => !off(f.layer)),
      tables: all.tables.filter(t => !off(t.layer)), pics: all.pics.filter(q => !off(q.layer)), ink: all.ink.filter(k => !off(k.layer)), links: all.links.filter(l => !gone.has(l.a) && !gone.has(l.b)) };
    if (said.length) {
      rels.push(`<Relationship Id="rIdN" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${i + 1}.xml"/>`);
      const paras = said.join('\n').split('\n').map(l => `<a:p><a:r><a:rPr lang="en-US"/><a:t>${x(l)}</a:t></a:r></a:p>`).join('');
      files[`ppt/notesSlides/notesSlide${i + 1}.xml`] = inLang(`${XML}<p:notes ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${paras}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`, all.spell);
      files[`ppt/notesSlides/_rels/notesSlide${i + 1}.xml.rels`] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="../notesMasters/notesMaster1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${i + 1}.xml"/></Relationships>`;
    }
    /* each shape with the item it draws: an item read from PowerPoint keeps its shape's id, so the slide's animations
       still find it; new ones get ids not taken */
    const parts: { item: string; xml: string; layer?: number }[] = [], ids = new Map<string, number[]>(), given = new Set<number>([1]);
    let top = Math.max(1, above[i] ?? 1, ...Object.values(all.spids ?? {}), ...(all.groups ?? []).map(g => g.sp ?? 0)), now = '';
    if (top > 2 ** 31 - 100000) top = 1;
    const newId = () => { let n = 0; const was = all.spids?.[now]; if (was && !given.has(was) && !ids.get(now)?.length) n = was; else { do n = ++top; while (given.has(n)); } given.add(n); if (now) ids.set(now, [...(ids.get(now) ?? []), n]); return n; };
    /* (each kind of item is drawn in its own layer, in its own order: `layer` says which one a shape is in) */
    let layer = 0;
    const add = (item: string, xml: () => string) => { now = item; const s = xml(); now = ''; if (s) parts.push({ item, xml: s, layer }); };
    const xfrm = (X: number, Y: number, W: number, H: number) => `<a:xfrm><a:off x="${EMU(X)}" y="${EMU(Y)}"/><a:ext cx="${EMU(Math.max(1, W))}" cy="${EMU(Math.max(1, H))}"/></a:xfrm>`;
    const pic = (src: string, X: number, Y: number, W: number, H: number, alt = '', href?: string, how: { crop?: Crop; turn?: number } = {}) => {
      src = cleanSrc(src); const m = /^data:image\/(png|jpeg);base64,(.*)$/.exec(src); if (!m) return '';
      /* (a picture's link goes back as PowerPoint's own: a web address, or a jump to a slide of this deck) */
      const go = href ? /^#page=(\d+)$/.exec(href) : null, hrid = !href || (go && (Number(go[1]) < 1 || Number(go[1]) > pages.length)) || (!go && !/^(https?:\/\/|mailto:)[^\s"<>]+$/i.test(href)) ? '' : `rIdP${rels.length}`;
      if (hrid) rels.push(go ? `<Relationship Id="${hrid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slide${go[1]}.xml"/>` : `<Relationship Id="${hrid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${x(href!)}" TargetMode="External"/>`);
      const data = fromBase64(m[2]); if (!data) return '';
      /* (a picture that is on many slides, a logo for one, is in the file once) */
      const name = inFile.get(src) ?? `image${img + 1}.${m[1]}`, rid = `rIdI${++img}`;
      if (!inFile.has(src)) { inFile.set(src, name); files[`ppt/media/${name}`] = data; }
      rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${name}"/>`);
      return `<p:pic><p:nvPicPr><p:cNvPr id="${newId()}" name="Picture"${alt ? ` descr="${x(alt)}"` : ''}${hrid ? `><a:hlinkClick r:id="${hrid}"${go ? ' action="ppaction://hlinksldjump"' : ''}/></p:cNvPr>` : '/>'}<p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/>${how.crop ? `<a:srcRect${(['l', 't', 'r', 'b'] as const).map((a, k) => (how.crop![k] ? ` ${a}="${Math.round(how.crop![k] * 100000)}"` : '')).join('')}/>` : ''}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${how.turn ? xfrm(X, Y, W, H).replace('<a:xfrm>', `<a:xfrm rot="${Math.round(how.turn * 60000)}">`) : xfrm(X, Y, W, H)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
    };
    const bg = backgrounds[i];
    if (bg) add('', () => pic(`data:image/${bg[0] === 0x89 ? 'png' : 'jpeg'};base64,${toBase64(bg)}`, 0, 0, size.w, size.h));
    /* the slide's background: PowerPoint's own, not a shape (known by its id, whatever its slide's size: as a shape it
       would lie over the master's) */
    const bgc = p.covers.find(c => c.id.startsWith('CV:bg'));
    const bgXml = bgc ? `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${hex6(bgc.fill)}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` : '';
    layer++;
    for (const c of p.covers) if (c !== bgc) add(c.id, () => `<p:sp><p:nvSpPr><p:cNvPr id="${newId()}" name="Cover"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(c.x, c.y, c.w, c.h)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${hex6(c.fill)}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`);
    layer++;
    for (const im of p.pics) add(im.id, () => { const o = asInFile(im); return pic(o.src, o.x, o.y, o.w, o.h, '', im.href, o); });
    layer++;
    for (const b of p.boxes) {
      const bb = bbOf(b), geom = b.shape === 'circle' || b.shape === 'stamp' ? 'ellipse' : b.shape === 'cloud' ? 'cloud' : b.shape === 'diamond' ? 'diamond' : b.shape === 'slant' ? 'parallelogram' : 'roundRect';
      /* corners as round as they are drawn here (6 pt): PowerPoint's own are a sixth of the shorter side, a lot on a large box */
      const side = Math.min(b.w, b.h), round = geom === 'roundRect' && side > 36 && b.shape !== 'router' ? `<a:avLst><a:gd name="adj" fmla="val ${Math.round((6 / side) * 100000)}"/></a:avLst>` : '<a:avLst/>';
      // a box that jumps to a page jumps to that slide in PowerPoint too
      const go = typeof b.go === 'number' && b.go >= 1 && b.go <= pages.length ? `rIdGo${rels.length}` : '';
      if (go) rels.push(`<Relationship Id="${go}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slide${b.go}.xml"/>`);
      const lines = [...(b.text || ' ').split('\n'), ...Object.entries(b.props ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`)];
      /* text too long for its shape is made smaller in it, as PowerPoint does, not run over its edges */
      const fs = b.fs ?? 11, need = textHeight(lines.join('\n'), fs, b.w - 7.2) + 7.2, fit = need > b.h ? ` fontScale="${Math.max(25, Math.floor((b.h / need) * 100)) * 1000}"` : '';
      add(b.id, () => `<p:sp><p:nvSpPr><p:cNvPr id="${newId()}" name="${x(b.text || 'Shape')}">${go ? `<a:hlinkClick r:id="${go}" action="ppaction://hlinksldjump"/>` : ''}</p:cNvPr><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(bb.left, bb.top, b.w, b.h)}<a:prstGeom prst="${geom}">${round}</a:prstGeom>${b.fill && b.fill !== 'none' ? `<a:solidFill><a:srgbClr val="${hex6(b.fill)}">${alphaXml(b.op)}</a:srgbClr></a:solidFill>` : b.fill || b.icon ? '<a:noFill/>' : `<a:solidFill><a:srgbClr val="FFFFFF">${alphaXml(b.op)}</a:srgbClr></a:solidFill>`}<a:ln w="19050"><a:solidFill><a:srgbClr val="${hex6(b.color ?? '#1F5FD6')}">${alphaXml(b.op)}</a:srgbClr></a:solidFill></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="45720" tIns="45720" rIns="45720" bIns="45720" anchor="ctr"><a:normAutofit${fit}/></a:bodyPr><a:lstStyle/>${lines.map((l, li) => `<a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="${Math.round((b.fs ?? 11) * (li >= (b.text || ' ').split('\n').length ? 85 : 100))}" b="${b.b === false || li >= (b.text || ' ').split('\n').length ? 0 : 1}"><a:solidFill><a:srgbClr val="${hex6(boxInk(b, pageInk(p)))}"/></a:solidFill></a:rPr><a:t>${x(l)}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp>`);
    }
    layer++;
    for (const l of p.links) {
      const r = linkRoute(p, l); if (!r || r.pts.length < 2) continue;
      for (let k = 0; k < r.pts.length - 1; k++) {
        const a = r.pts[k], z = r.pts[k + 1], last = k === r.pts.length - 2;
        const flipH = z.x < a.x, flipV = z.y < a.y;
        add(l.id, () => `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${newId()}" name="Line"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm${flipH ? ' flipH="1"' : ''}${flipV ? ' flipV="1"' : ''}><a:off x="${EMU(Math.min(a.x, z.x))}" y="${EMU(Math.min(a.y, z.y))}"/><a:ext cx="${EMU(Math.abs(z.x - a.x))}" cy="${EMU(Math.abs(z.y - a.y))}"/></a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="${EMU(l.width ?? 1.5)}"><a:solidFill>${srgb(hex6(l.color ?? pageInk(p)), l.op)}</a:solidFill>${l.dash ? `<a:prstDash val="${l.dash === 'dot' ? 'sysDot' : 'dash'}"/>` : ''}${last && (l.arrow === 'to' || l.arrow === 'both') ? '<a:tailEnd type="triangle"/>' : ''}</a:ln></p:spPr></p:cxnSp>`);
      }
      // the link's label ("10 Gb/s") goes out as a small text box on the middle of the line, as Draw shows it
      const label = l.label;
      if (label?.trim()) {
        const k = Math.floor((r.pts.length - 1) / 2), a = r.pts[k], z = r.pts[k + 1], mx = (a.x + z.x) / 2, my = (a.y + z.y) / 2;
        const lw = Math.min(240, Math.max(30, label.length * 6 + 10)), lh = 16;
        add(l.id, () => `<p:sp><p:nvSpPr><p:cNvPr id="${newId()}" name="${x(label)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(mx - lw / 2, my - lh / 2, lw, lh)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></p:spPr><p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="900"><a:solidFill><a:srgbClr val="16181D"/></a:solidFill></a:rPr><a:t>${x(label)}</a:t></a:r></a:p></p:txBody></p:sp>`);
      }
    }
    /* a placeholder read from PowerPoint stays one (a title stays the slide's title) */
    const phXml = (f: DFrame) => { const m = f.ph ? /^([a-zA-Z]+)(?::(\d+))?$/.exec(f.ph) : null; return m ? `<p:ph${m[1] === 'obj' ? '' : ` type="${m[1]}"`}${m[2] ? ` idx="${m[2]}"` : ''}/>` : ''; };
    /* (a frame with a fill or an outline is a shape of that size: it is not made as high as its words) */
    const textFrame = (f: DFrame, paras: string) => `<p:sp><p:nvSpPr><p:cNvPr id="${newId()}" name="${f.ph ? 'Placeholder' : f.id.startsWith('FT:n') ? FOOT_N : f.id.startsWith('FT:t') ? FOOT_T : f.id.startsWith('FT:d') ? FOOT_D : 'Text'}"/><p:cNvSpPr${f.ph ? '><a:spLocks noGrp="1"/></p:cNvSpPr>' : ' txBox="1"/>'}<p:nvPr>${phXml(f)}</p:nvPr></p:nvSpPr><p:spPr>${xfrm(f.x, f.y, f.w, f.h)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${f.fill ? `<a:solidFill><a:srgbClr val="${hex6(f.fill)}"/></a:solidFill>` : '<a:noFill/>'}${f.border ? `<a:ln w="9525"><a:solidFill><a:srgbClr val="${hex6(f.border)}"/></a:solidFill></a:ln>` : ''}</p:spPr><p:txBody>${f.fill || f.border ? '<a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0"/>' : '<a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0"><a:spAutoFit/></a:bodyPr>'}<a:lstStyle/>${paras}</p:txBody></p:sp>`;
    // a table inside a text frame goes out as a real PowerPoint table, below whatever text comes before it
    const link = (url: string) => {
      const rid = `rIdH${rels.length}`, go = /^#page=(\d+)$/.exec(url);
      if (go) { const n = Number(go[1]); if (n < 1 || n > pages.length) return ''; rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slide${n}.xml"/>`); return rid; }
      rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${x(url)}" TargetMode="External"/>`); return rid;
    };
    /* (a new slide's prompts never clicked are not slide text: PowerPoint does not keep them either) */
    /* (marked as prompts; in projects from before the mark, known by their words and look) */
    const unfilled = (html: string) => {
      const words = html.replace(/<[^>]+>/g, '').trim();
      return /<p\b[^>]*\sdata-prompt=/.test(html) || words === t('Click to add a title') || (words === t('Subtitle') && html.includes('margin:0;text-align:center;color:#'));
    };
    const frame = (f: DFrame): string => {
      if (unfilled(f.html)) return '';
      /* a chart put in from Excel: PowerPoint's own chart, with its numbers, so it can be changed there */
      const only = /^\s*(?:<p\b[^>]*>)?\s*<img\b[^>]*\bdata-chart="([^"]*)"[^>]*>\s*(?:<\/p>)?\s*$/.exec(f.html);
      const spec = only ? readSpec(only[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')) : null;
      const chart = (spec: ChartSpec, X: number, Y: number, W: number, H: number, alt: string) => {
        const n = Object.keys(files).filter(k => /^ppt\/charts\/chart\d+\.xml$/.test(k)).length + 1, rid = `rIdC${n}`;
        files[`ppt/charts/chart${n}.xml`] = chartPart(spec);
        rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${n}.xml"/>`);
        return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${newId()}" name="Chart ${n}"${alt ? ` descr="${x(alt)}"` : ''}/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${EMU(X)}" y="${EMU(Y)}"/><a:ext cx="${EMU(Math.max(20, W))}" cy="${EMU(Math.max(20, H))}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${rid}"/></a:graphicData></a:graphic></p:graphicFrame>`;
      };
      if (spec) return chart(spec, f.x, f.y, f.w, f.h || f.w * 0.6, spec.title);
      const parts: Part[] = []; htmlParas(f.html, { w: f.w, parts }, link);
      if (!parts.some(p => p.el)) return textFrame(f, htmlParas(f.html, undefined, link));
      /* text, tables and pictures one below the other, as they stand in the box */
      let out = '', y = f.y, first = true;
      for (const p of parts) {
        if (p.paras) { out += textFrame({ ...f, y, h: p.h, ...(first ? {} : { ph: undefined }) }, p.paras); first = false; y += p.h; }
        if (!p.el) continue;
        if (p.el.tagName === 'IMG') {
          const im = p.el as HTMLImageElement, src = im.getAttribute('src') ?? '', b64 = /^data:image\/(?:png|jpeg);base64,(.*)$/.exec(src)?.[1];
          const data = b64 ? fromBase64(b64) : null, own = data ? imageSize(data) : { w: 10, h: 6 };
          const set = im.style.width || im.getAttribute('width') || '', v = parseFloat(set), w = Math.min(f.w, set.endsWith('%') ? (f.w * v) / 100 : v > 0 ? v : own.w), tall = parseFloat(im.style.height);
          const h = /px$/.test(im.style.height) && tall > 0 ? tall : (w * own.h) / Math.max(1, own.w), al = (im.closest('[style*="text-align"]') as HTMLElement | null)?.style.textAlign;
          const X = f.x + (al === 'center' ? (f.w - w) / 2 : al === 'right' ? f.w - w : 0), sp1 = readSpec(im.dataset.chart), alt = im.getAttribute('alt') ?? '';
          out += sp1 ? chart(sp1, X, y, w, h, alt) : pic(src, X, y, w, h, alt);
          y += h; continue;
        }
        const { xml, h } = htmlTable(p.el as HTMLTableElement, f.w, link);
        out += `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${newId()}" name="Table"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${EMU(f.x)}" y="${EMU(y)}"/><a:ext cx="${EMU(f.w)}" cy="${EMU(h)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">${xml}</a:graphicData></a:graphic></p:graphicFrame>`;
        y += h;
      }
      return out;
    };
    layer++;
    for (const f of p.frames) add(f.id, () => frame(f));
    layer++;
    for (const t of p.texts) add(t.id, () => `<p:sp><p:nvSpPr><p:cNvPr id="${newId()}" name="Text"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(t.x, t.y - (t.size ?? 12), Math.max(40, t.text.length * (t.size ?? 12) * 0.6), (t.size ?? 12) * 1.4 * t.text.split('\n').length)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0"/><a:lstStyle/>${t.text.split('\n').map(l => `<a:p><a:r><a:rPr lang="en-US" sz="${Math.round((t.size ?? 12) * 100)}"${t.b ? ' b="1"' : ''}><a:solidFill>${srgb(hex6(t.color ?? pageInk(p)), t.op)}</a:solidFill>${t.mono ? '<a:latin typeface="Consolas"/>' : ''}</a:rPr><a:t>${x(l)}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp>`);
    layer++;
    for (const tb of p.tables) {
      const rh = (tb.fs ?? 10) * 2.1, w = tb.cols.reduce((a, b) => a + b, 0);
      add(tb.id, () => `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${newId()}" name="Table"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${EMU(tb.x)}" y="${EMU(tb.y)}"/><a:ext cx="${EMU(w)}" cy="${EMU(rh * tb.rows.length)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="${tb.header ? 1 : 0}"/><a:tblGrid>${tb.cols.map(c => `<a:gridCol w="${EMU(c)}"/>`).join('')}</a:tblGrid>${tb.rows.map((r, ri) => `<a:tr h="${EMU(rh)}">${r.map(c => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="${Math.round((tb.fs ?? 10) * 100)}"${tb.header && ri === 0 ? ' b="1"' : ''}/><a:t>${x(c)}</a:t></a:r></a:p></a:txBody><a:tcPr><a:lnL w="6350"><a:solidFill><a:srgbClr val="9AA3AF"/></a:solidFill></a:lnL><a:lnR w="6350"><a:solidFill><a:srgbClr val="9AA3AF"/></a:solidFill></a:lnR><a:lnT w="6350"><a:solidFill><a:srgbClr val="9AA3AF"/></a:solidFill></a:lnT><a:lnB w="6350"><a:solidFill><a:srgbClr val="9AA3AF"/></a:solidFill></a:lnB>${tb.header && ri === 0 ? '<a:solidFill><a:srgbClr val="EEF1F5"/></a:solidFill>' : '<a:noFill/>'}</a:tcPr></a:tc>`).join('')}</a:tr>`).join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`);
    }
    layer++;
    for (const k of p.ink) {
      if (k.pts.length < 2) continue;
      const xs = k.pts.map(q => q[0]), ys = k.pts.map(q => q[1]), X = Math.min(...xs), Y = Math.min(...ys), W = Math.max(1, Math.max(...xs) - X), H = Math.max(1, Math.max(...ys) - Y);
      const path = k.pts.map((q, j) => `<a:${j ? 'lnTo' : 'moveTo'}><a:pt x="${EMU(q[0] - X)}" y="${EMU(q[1] - Y)}"/></a:${j ? 'lnTo' : 'moveTo'}>`).join('');
      add(k.id, () => `<p:sp><p:nvSpPr><p:cNvPr id="${newId()}" name="Ink"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(X, Y, W, H)}<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${EMU(W)}" h="${EMU(H)}" fill="none">${path}</a:path></a:pathLst></a:custGeom><a:noFill/><a:ln w="${EMU(k.kind === 'hl' ? 12 : (k.pts[0][2] || 2))}" cap="rnd"><a:solidFill><a:srgbClr val="${hex6(k.col)}">${alphaXml((k.kind === 'hl' ? 0.35 : 1) * (k.op ?? 1))}</a:srgbClr></a:solidFill><a:round/>${k.kind === 'arrow' ? '<a:tailEnd type="triangle"/>' : ''}</a:ln></p:spPr></p:sp>`);
    }
    /* shapes read from a PowerPoint slide go back in the order the slide drew them, each kind keeping its own order
       (as set here); new ones go on top of their kind */
    if (all.zs) {
      const zOf = (q: { item: string; layer?: number }) => (q.layer ? all.zs![q.item] ?? Infinity : -Infinity);
      const lanes = new Map<number, typeof parts>(); for (const q of parts) (lanes.get(q.layer ?? 0) ?? lanes.set(q.layer ?? 0, []).get(q.layer ?? 0)!).push(q);
      const heads = [...lanes.values()], merged: typeof parts = [];
      while (heads.some(l => l.length)) { let best = -1; heads.forEach((l, k) => { if (l.length && (best < 0 || zOf(l[0]) < zOf(heads[best][0]))) best = k; }); merged.push(heads[best].shift()!); }
      parts.splice(0, parts.length, ...merged);
    }
    /* items that are one group, and the pieces one animated shape became, go out as a PowerPoint group */
    const animated = new Set((all.builds ?? []).flatMap(b => [...b.ids, ...(b.out ?? [])])), bySp = new Map<number, string[]>(), together = [...(all.groups ?? [])];
    for (const [item, n] of Object.entries(all.spids ?? {})) if (animated.has(item)) bySp.set(n, [...(bySp.get(n) ?? []), item]);
    for (const [n, items] of bySp) if (items.length > 1 && !together.some(g => items.some(q => g.items.includes(q)))) together.push({ items, sp: n });
    for (const g of together) {
      const has = new Set(g.items); for (const l of p.links) if (has.has(l.a) && has.has(l.b)) has.add(l.id);
      const box = groupParts(parts, has); if (!box) continue;
      /* (the group takes the id its animations name; a shape that had it gets another) */
      let gid = g.sp ?? 0;
      if (gid && given.has(gid)) { const n = ++top; given.add(n); const at = parts[box.at]; at.xml = at.xml.replace(`<p:cNvPr id="${gid}"`, `<p:cNvPr id="${n}"`); for (const [k, v] of ids) ids.set(k, v.map(q => (q === gid ? n : q))); }
      else if (!gid) gid = ++top;
      given.add(gid);
      const at = parts[box.at], place = `<a:off x="${box.x}" y="${box.y}"/><a:ext cx="${box.w}" cy="${box.h}"/><a:chOff x="${box.x}" y="${box.y}"/><a:chExt cx="${box.w}" cy="${box.h}"/>`;
      at.xml = `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${gid}" name="Group ${gid}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm>${place}</a:xfrm></p:grpSpPr>${at.xml}</p:grpSp>`;
      /* (what a click does to all of it, it does to the group) */
      const drawn = g.items.filter(q => ids.has(q)).length;
      if ((all.builds ?? []).every(b => [b.ids, b.out ?? []].every(l => { const n = g.items.filter(q => ids.has(q) && l.includes(q)).length; return !n || n === drawn; }))) for (const q of has) if (ids.has(q)) ids.set(q, [gid]);
    }
    const sp = parts.map(q => q.xml).join(''), words = new Set([...sp.matchAll(/<p:sp><p:nvSpPr><p:cNvPr id="(\d+)"(?:(?!<\/p:sp>)[\s\S])*?<p:txBody>/g)].map(m => Number(m[1])));
    const show = transitionXml(all.transition, all.secs) + timingXml(all.builds, q => ids.get(q) ?? (all.spids?.[q] ? [all.spids[q]] : []), words);
    files[`ppt/slides/slide${i + 1}.xml`] = inLang(`${XML}<p:sld ${NS}${all.hidden ? ' show="0"' : ''}><p:cSld>${bgXml}<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${sp}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${show}</p:sld>`, all.spell);
    files[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`;
  });
  return packPptx(files, pages.length, size, title, pages.map(q => q.section), pages[0]?.theme);
}

/** The deck's sections (PowerPoint 2010's p14:sectionLst): each named section and the slides in it, from the slide
 *  that starts it to the next one. Slides before the first named one are in a section of their own. */
function sectionsXml(names: (string | undefined)[], n: number): string {
  if (!names.some(Boolean)) return '';
  const groups: { name: string; ids: number[] }[] = [];
  for (let i = 0; i < n; i++) { if (names[i] || !groups.length) groups.push({ name: names[i] || 'Default Section', ids: [] }); groups[groups.length - 1].ids.push(256 + i); }
  const guid = (k: number) => `{${(0x1A2B3C4D + k).toString(16).toUpperCase().padStart(8, '0')}-0000-4000-8000-${String(k).padStart(12, '0')}}`;
  return `<p:extLst><p:ext uri="{521415D9-36F7-43E2-AB2F-B90AF26B5E84}"><p14:sectionLst xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main">${groups.map((g, k) => `<p14:section name="${x(g.name)}" id="${guid(k)}"><p14:sldIdLst>${g.ids.map(id => `<p14:sldId id="${id}"/>`).join('')}</p14:sldIdLst></p14:section>`).join('')}</p14:sectionLst></p:ext></p:extLst>`;
}
/** The layouts a new deck offers in PowerPoint. */
const LAYOUTS = [['title', 'Title Slide'], ['obj', 'Title and Content'], ['titleOnly', 'Title Only'], ['blank', 'Blank']] as const;
/** Wraps slides with the parts every .pptx needs (master, layouts, theme). */
function packPptx(files: Record<string, string | Uint8Array>, n: number, size: { w: number; h: number }, title: string, sections: (string | undefined)[] = [], theme?: DPage['theme']): Uint8Array {
  const slides = Array.from({ length: n }, (_, i) => `slide${i + 1}.xml`);
  // speaker notes need a notes master (with a theme of its own)
  const notes = Object.keys(files).filter(k => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(k));
  const cx = Math.max(914400, Math.min(51206400, EMU(size.w))), cy = Math.max(914400, Math.min(51206400, EMU(size.h)));
  files['ppt/presentation.xml'] = `${XML}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdM"/></p:sldMasterIdLst>${notes.length ? '<p:notesMasterIdLst><p:notesMasterId r:id="rIdNM"/></p:notesMasterIdLst>' : ''}<p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rIdS${i + 1}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/>${sectionsXml(sections, n)}</p:presentation>`;
  files['ppt/_rels/presentation.xml.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdM" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/><Relationship Id="rIdT" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>${notes.length ? '<Relationship Id="rIdNM" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="notesMasters/notesMaster1.xml"/>' : ''}${slides.map((s, i) => `<Relationship Id="rIdS${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/${s}"/>`).join('')}</Relationships>`;
  /* a place for a title or text on the master or a layout (fractions of the slide; none: the master's place) */
  const holder = (id: number, type: string, idx: string, ...at: number[]) => {
    const title = /^(t|ctrT)itle$/.test(type), list = type === 'ctrTitle' ? '<a:lvl1pPr algn="ctr"><a:defRPr sz="4400"/></a:lvl1pPr>' : type === 'subTitle' ? '<a:lvl1pPr marL="0" indent="0" algn="ctr"><a:buNone/><a:defRPr sz="2200"/></a:lvl1pPr>' : '';
    const place = at.length ? `<a:xfrm><a:off x="${Math.round(cx * at[0])}" y="${Math.round(cy * at[1])}"/><a:ext cx="${Math.round(cx * at[2])}" cy="${Math.round(cy * at[3])}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>` : '';
    return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${title ? 'Title' : 'Text'} ${id}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph${type ? ` type="${type}"` : ''}${idx ? ` idx="${idx}"` : ''}/></p:nvPr></p:nvSpPr><p:spPr>${place}</p:spPr><p:txBody><a:bodyPr${type === 'ctrTitle' ? ' anchor="b"' : type === 'title' ? ' anchor="ctr"' : ''}><a:normAutofit/></a:bodyPr><a:lstStyle>${list}</a:lstStyle><a:p><a:r><a:rPr lang="en-US"/><a:t>${title ? 'Click to edit Master title style' : 'Click to edit Master text styles'}</a:t></a:r></a:p></p:txBody></p:sp>`;
  };
  files['ppt/slideMasters/slideMaster1.xml'] = `${XML}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${holder(2, 'title', '', 0.07, 0.05, 0.86, 0.16)}${holder(3, 'body', '1', 0.07, 0.25, 0.86, 0.65)}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst>${LAYOUTS.map((_, k) => `<p:sldLayoutId id="${2147483649 + k}" r:id="rIdL${k + 1}"/>`).join('')}</p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr algn="l"><a:spcBef><a:spcPct val="0"/></a:spcBef><a:buNone/><a:defRPr sz="3600"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mj-lt"/><a:ea typeface="+mj-ea"/><a:cs typeface="+mj-cs"/></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle>${[2400, 2000, 1800, 1600, 1600].map((z, k) => `<a:lvl${k + 1}pPr marL="${228600 + 457200 * k}" indent="-228600" algn="l"><a:spcBef><a:spcPts val="600"/></a:spcBef><a:buFont typeface="Arial"/><a:buChar char="•"/><a:defRPr sz="${z}"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl${k + 1}pPr>`).join('')}</p:bodyStyle><p:otherStyle/></p:txStyles></p:sldMaster>`;
  files['ppt/slideMasters/_rels/slideMaster1.xml.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${LAYOUTS.map((_, k) => `<Relationship Id="rIdL${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout${k + 1}.xml"/>`).join('')}<Relationship Id="rIdT" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`;
  LAYOUTS.forEach(([type, name], k) => {
    const on = type === 'title' ? holder(2, 'ctrTitle', '', 0.08, 0.28, 0.84, 0.24) + holder(3, 'subTitle', '1', 0.12, 0.55, 0.76, 0.2) : type === 'blank' ? '' : holder(2, 'title', '') + (type === 'obj' ? holder(3, '', '1') : '');
    files[`ppt/slideLayouts/slideLayout${k + 1}.xml`] = `${XML}<p:sldLayout ${NS} type="${type}" preserve="1"><p:cSld name="${name}"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${on}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
    files[`ppt/slideLayouts/_rels/slideLayout${k + 1}.xml.rels`] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdM" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`;
  });
  const fill = (c: string) => `<a:solidFill><a:schemeClr val="${c}"/></a:solidFill>`;
  /* the deck's design: its fonts and accent colour in the theme, so PowerPoint offers them too */
  const th = theme && /^#[0-9A-Fa-f]{6}$/.test(theme.accent) ? theme : undefined;
  files['ppt/theme/theme1.xml'] = `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="PDFBrick"><a:themeElements><a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="${th ? th.accent.slice(1).toUpperCase() : '4472C4'}"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Office"><a:majorFont><a:latin typeface="${th ? x(th.head) : 'Calibri Light'}"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="${th ? x(th.body) : 'Calibri'}"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst>${fill('phClr')}${fill('phClr')}${fill('phClr')}</a:fillStyleLst><a:lnStyleLst><a:ln w="6350">${fill('phClr')}</a:ln><a:ln w="12700">${fill('phClr')}</a:ln><a:ln w="19050">${fill('phClr')}</a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst>${fill('phClr')}${fill('phClr')}${fill('phClr')}</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;
  if (notes.length) {
    files['ppt/theme/theme2.xml'] = files['ppt/theme/theme1.xml'];
    files['ppt/notesMasters/notesMaster1.xml'] = `${XML}<p:notesMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="3086100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="12700"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln></p:spPr></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:notesStyle><a:lvl1pPr><a:defRPr sz="1200"/></a:lvl1pPr></p:notesStyle></p:notesMaster>`;
    files['ppt/notesMasters/_rels/notesMaster1.xml.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme2.xml"/></Relationships>`;
  }
  files['docProps/core.xml'] = coreProps(title);
  files['_rels/.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
  files['[Content_Types].xml'] = `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>${LAYOUTS.map((_, k) => `<Override PartName="/ppt/slideLayouts/slideLayout${k + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>`).join('')}<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${slides.map(s => `<Override PartName="/ppt/slides/${s}" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('')}${notes.length ? '<Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/><Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' : ''}${notes.map(s => `<Override PartName="/${s}" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`).join('')}${Object.keys(files).filter(k => /^ppt\/charts\/chart\d+\.xml$/.test(k)).map(k => `<Override PartName="/${k}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`).join('')}</Types>`;
  return zip(files);
}

// ---------------------------------------------------------------- .pptx → slides
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
/** A shape's own place and size: its spPr/grpSpPr xfrm, or a table frame's p:xfrm. */
const xfrmOf = (el: Element) => { const pr = [...el.children].find(c => c.localName === 'spPr' || c.localName === 'grpSpPr'); return [...(pr ?? el).children].find(c => c.localName === 'xfrm') ?? null; };

/** turns and crops: by picture id, made when the pictures are made into PNG (picturesToPng); hidden: slides hidden in
 *  the show; turned: text boxes that open upright. */
export function pptxToSlides(bytes: Uint8Array, /** only these slide parts (the rest are left out) */ only?: Set<string>): { size: { w: number; h: number }; slides: DPage[]; missing: number; unreadable: number; unseen: number; turns: Map<string, number>; crops: Map<string, [number, number, number, number]>; hidden: number; turned: number; /** which slides are hidden (indexes in slides) */ hiddenAt: number[] } {
  const z = safeUnzip(bytes);
  if (!z['ppt/presentation.xml']) throw new Error(t('it has no presentation part (ppt/presentation.xml): it is damaged or not a PowerPoint file'));
  const read = (p: string) => (z[p] ? strFromU8(z[p]) : '');
  /* each part read once (a master's or layout's for every slide that uses it) */
  const parsed = new Map<string, Document>();
  const xml = (p: string) => { let d = parsed.get(p); if (!d) { d = parseSafeXml(read(p) || '<x/>'); parsed.set(p, d); } return d; };
  /* each picture made once: a master's logo on 200 slides is one picture, not 200 copies */
  const pictures = new Map<string, string | null>();
  const pres = xml('ppt/presentation.xml'), prels = xml('ppt/_rels/presentation.xml.rels');
  const sz = pres.getElementsByTagName('p:sldSz')[0] ?? [...pres.getElementsByTagName('*')].find(e => e.localName === 'sldSz');
  const size = { w: Number(sz?.getAttribute('cx') ?? 12192000) / 12700, h: Number(sz?.getAttribute('cy') ?? 6858000) / 12700 };
  // the theme's colours, so text, fills and lines in scheme colours (accent1, dark 1…) keep them
  const themePath = Object.keys(z).find(k => /^ppt\/theme\/theme\d+\.xml$/.test(k));
  scheme = new Map();
  if (themePath) for (const e of parseSafeXml(read(themePath)).getElementsByTagName('*')) {
    if (!['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'].includes(e.localName)) continue;
    const c = byLocal(e, 'srgbClr')[0]?.getAttribute('val') ?? byLocal(e, 'sysClr')[0]?.getAttribute('lastClr');
    if (c) scheme.set(e.localName, c);
  }
  const relMap = (doc: Document) => new Map([...doc.getElementsByTagName('Relationship')].map(r => [r.getAttribute('Id')!, r.getAttribute('Target')!]));
  const pr = relMap(prels);
  /* the slides in order: sldIdLst's own (a section list names them too, by id only) */
  const ids = [...pres.getElementsByTagName('*')].filter(e => e.localName === 'sldId' && e.parentElement?.localName === 'sldIdLst' && e.parentElement.parentElement?.localName === 'presentation').map(e => e.getAttributeNS(R, 'id') || e.getAttribute('r:id'));
  // the slide order straight from the text too: some XML parsers drop prefixed attributes such as r:id
  if (!ids.some(Boolean)) ids.splice(0, ids.length, ...[...(/<(?:\w+:)?sldIdLst\b[^>]*>([\s\S]*?)<\/(?:\w+:)?sldIdLst>/.exec(read('ppt/presentation.xml'))?.[1] ?? '').matchAll(/<(?:\w+:)?sldId\b[^>]*?\br:id="([^"]+)"/g)].map(m => m[1]));
  /* the slide parts in the order they are shown (for links between slides) */
  const slideOrder = ids.map(rid => { const t = pr.get(rid ?? ''); return t ? (t.startsWith('/') ? t.slice(1) : `ppt/${t.replace(/^\.\//, '')}`) : ''; }).filter(p => p && z[p]);
  const slides: DPage[] = [];
  let missing = 0, unreadable = 0, unseen = 0, hidden = 0, turned = 0;
  const hiddenAt: number[] = [], ownLook: string[] = [];
  const turns = new Map<string, number>(), crops = new Map<string, [number, number, number, number]>();
  /* the deck's sections: the name of each, by the id of the slide it starts with */
  const numIds = [...pres.getElementsByTagName('*')].filter(e => e.localName === 'sldId' && e.parentElement?.localName === 'sldIdLst' && e.parentElement.parentElement?.localName === 'presentation').map(e => e.getAttribute('id') ?? '');
  const sectionAt = new Map<string, string>();
  for (const sec of [...pres.getElementsByTagName('*')].filter(e => e.localName === 'section')) {
    const first = [...sec.getElementsByTagName('*')].find(e => e.localName === 'sldId')?.getAttribute('id'), name = (sec.getAttribute('name') ?? '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 60);
    if (first && name && !sectionAt.has(first) && !(name === 'Default Section' && first === numIds[0])) sectionAt.set(first, name);
  }
  for (const [k, rid] of ids.entries()) {
    // a slide listed but missing from the file is counted, not silently dropped or shown blank
    const target = pr.get(rid ?? ''); if (!target) { missing++; continue; }
    // a target written from the package root (/ppt/slides/slide1.xml) is already a full path
    const path = target.startsWith('/') ? target.slice(1) : `ppt/${target.replace(/^\.\//, '')}`;
    if (!z[path]) { missing++; continue; }
    if (only && !only.has(path)) continue;
    // a slide that is not well-formed XML is left out and counted with the missing ones, never shown blank
    let s: Document;
    try { s = xml(path); } catch { missing++; continue; }
    const relsOf = (part: string) => relMap(xml(part.replace(/([^/]+)$/, '_rels/$1.rels')));
    /* the relationships pictures are looked up in: the slide's, or its layout's or master's while their own shapes are read */
    let rels = relsOf(path);
    const page = emptyPage();
    let skipPh = false;
    /* the master or layout part being read (its texts carry where they came from), else null */
    let decorPart: string | null = null, decorIds = new Map<string, number>();
    const cNvPrId = (sp: Element) => { const nv = [...sp.children].find(c => c.localName.startsWith('nv')); const c = nv ? [...nv.children].find(e => e.localName === 'cNvPr') : undefined; const v = c?.getAttribute('id'); return v && /^\d{1,10}$/.test(v) ? v : null; };
    // PNG and JPEG are used as they are; GIF, BMP, WebP and SVG are carried along and turned into PNG afterwards
    // (picturesToPng), Windows drawings (EMF, WMF) too; pictures nothing here reads (TIFF) are counted as left out
    const media = (r: string | null) => { const t = r ? rels.get(r) : null; if (!t) return null; const p = t.startsWith('/') ? t.slice(1) : `ppt/${t.replace(/^\.\.\//, '')}`; if (pictures.has(p)) return pictures.get(p)!; const d = z[p]; const kind = /\.png$/i.test(p) ? 'png' : /\.jpe?g$/i.test(p) ? 'jpeg' : /\.gif$/i.test(p) ? 'gif' : /\.bmp$/i.test(p) ? 'bmp' : /\.webp$/i.test(p) ? 'webp' : /\.svg$/i.test(p) ? 'svg+xml' : ''; if (d && !kind && /\.(emf|wmf|emz|wmz)$/i.test(p)) { const url = metafileUrl(d); if (url) { pictures.set(p, url); return url; } } if (!d || !kind) { /* (a picture whose part is missing from the file is told about too) */ unreadable++; pictures.set(p, null); return null; } let b = ''; for (let i = 0; i < d.length; i += 32768) b += String.fromCharCode(...d.subarray(i, i + 32768)); const url = `data:image/${kind};base64,${btoa(b)}`; pictures.set(p, url); return url; };
    const first = (el: Element, name: string) => byLocal(el, name)[0] ?? null;
    /* a link in text: a web or mail address as it is; a jump to another slide as #page=N (its place in this deck) */
    const linkOf = (rid: string, action: string): string | null => {
      const t = rels.get(rid); if (!t) return null;
      if (/hlinksldjump/.test(action) || /(^|\/)slide(PB)?\d+\.xml$/i.test(t)) { const sp = t.startsWith('/') ? t.slice(1) : `ppt/slides/${t.split('/').pop()}`, n = slideOrder.indexOf(sp); return n >= 0 ? `#page=${n + 1}` : null; }
      return /^(https?:\/\/|mailto:)[^\s"<>]+$/i.test(t) ? t : null;
    };
    const color = (el: Element | null) => { const v = el ? colourOf(el) : null; return v ? `#${v}` : undefined; };
    // background colour
    // (a slide with no background of its own has its layout's, or else its master's)
    const bgIn = (d: Document) => [...d.getElementsByTagName('*')].find(e => e.localName === 'bgPr');
    // the slide's layout and the layout's master
    const partFrom = (from: string, re: RegExp) => { const r = [...relsOf(from).values()].find(t => re.test(t)); return r ? (r.startsWith('/') ? r.slice(1) : `ppt/${from.split('/').slice(1, -1).join('/')}/${r}`.replace(/[^/]+\/\.\.\//g, '')) : null; };
    const layoutPath = partFrom(path, /slideLayout/), masterPath = layoutPath ? partFrom(layoutPath, /slideMaster/) : null;
    const layout = layoutPath && z[layoutPath] ? xml(layoutPath) : null, master = masterPath && z[masterPath] ? xml(masterPath) : null;
    let bgFill = bgIn(s), bgPart = path;
    const own = !!bgFill;
    if (!bgFill && layout) { bgFill = bgIn(layout); bgPart = layoutPath!; }
    if (!bgFill && master) { bgFill = bgIn(master); bgPart = masterPath!; }
    const bgc = bgFill ? color(bgFill) : undefined;
    // a background picture (a photo or texture under the whole slide), from the part that sets it
    const bgBlip = bgFill ? byLocal(bgFill, 'blip')[0] : undefined;
    if (bgBlip) { const saved = rels; rels = relsOf(bgPart); const src = media(bgBlip.getAttributeNS(R, 'embed') || bgBlip.getAttribute('r:embed')); rels = saved; if (src) page.pics.push({ id: `LYbg${uid('DP:')}`, x: 0, y: 0, w: size.w, h: size.h, src, lock: true }); }
    /* (marked, so saving back into the file keeps the slide's own background instead of drawing it as a shape) */
    const grad = bgFill ? [...bgFill.children].find(c => c.localName === 'gradFill') : undefined, shade = grad ? gradientSvg(grad, size.w, size.h) : null;
    if (shade) page.pics.push({ id: `LYbg${uid('DP:')}`, x: 0, y: 0, w: size.w, h: size.h, src: `data:image/svg+xml;base64,${btoa(shade)}`, lock: true });
    else if (bgc) page.covers.push({ id: `CV:bg${uid('CV:').slice(3)}`, x: 0, y: 0, w: size.w, h: size.h, fill: bgc });
    ownLook.push(own ? page.pics.find(p => p.id.startsWith('LYbg'))?.src ?? bgc ?? '' : '');
    // a slide the show skips (hidden in PowerPoint) is counted, so the opening note can say so
    if (/^(0|false)$/.test(s.documentElement.getAttribute('show') ?? '')) { hidden++; hiddenAt.push(slides.length); page.hidden = true; }
    { const sec = sectionAt.get(numIds[k] ?? ''); if (sec) page.section = sec; }
    // placeholders (title, body): what the slide does not set (place, size, text styles) comes from the matching
    // placeholder on the layout, then on the master
    const phOf = (el: Element) => { const ph = byLocal(el, 'nvPr')[0] ? [...byLocal(el, 'nvPr')[0].children].find(c => c.localName === 'ph') : undefined; return ph ? { type: ph.getAttribute('type') ?? 'body', idx: ph.getAttribute('idx'), own: ph.getAttribute('type') ?? 'obj' } : null; };
    const kind = (t: string) => (/^(title|ctrTitle)$/.test(t) ? 'title' : /^(body|obj|subTitle)$/.test(t) ? 'body' : t);
    const phIn = (d: Document | null, ph: { type: string; idx: string | null }, byIdx: boolean) => {
      if (!d) return null;
      const shapes = byLocal(d, 'sp').map(e => ({ e, p: phOf(e) })).filter(o => o.p);
      return (byIdx && ph.idx !== null ? shapes.find(o => o.p!.idx === ph.idx) : undefined)?.e ?? shapes.find(o => kind(o.p!.type) === kind(ph.type))?.e ?? null;
    };
    const lstOf = (e: Element | null) => { const tb = e ? [...e.children].find(c => c.localName === 'txBody') : undefined; return tb ? [...tb.children].find(c => c.localName === 'lstStyle') ?? null : null; };
    const txStyle = (t: string) => { const ts = master ? byLocal(master, 'txStyles')[0] : undefined; return ts ? [...ts.children].find(c => c.localName === (kind(t) === 'title' ? 'titleStyle' : kind(t) === 'body' ? 'bodyStyle' : 'otherStyle')) ?? null : null; };
    const tree = [...s.getElementsByTagName('*')].find(e => e.localName === 'spTree');
    /* the items each of the slide's shapes became (by the shape's id), for its animations */
    const made = new Map<string, string[]>(), spids: Record<string, number> = {}, groups: { items: string[]; sp?: number }[] = [];
    /* the place each item's shape has in the slide's drawing order (the items one shape became share it) */
    const zs: Record<string, number> = {};
    let zc = 0;
    let groupDepth = 0;
    const lens = () => [page.frames.length, page.pics.length, page.covers.length, page.boxes.length, page.ink.length];
    const note = (el: Element, before: number[]) => {
      if (skipPh) return;
      const ids = [page.frames, page.pics, page.covers, page.boxes, page.ink].flatMap((l, i) => (l as { id: string }[]).slice(before[i]).map(x => x.id));
      { const z = ++zc; for (const id of ids) if (!(id in zs)) zs[id] = z; }
      const spid = byLocal(el, 'cNvPr')[0]?.getAttribute('id'); if (!spid) return;
      if (ids.length) made.set(spid, [...(made.get(spid) ?? []), ...ids]);
      /* (the innermost shape an item came from: shapes in a group are noted before the group) */
      const n = Number(spid); if (Number.isInteger(n) && n > 0 && n < 2 ** 31) { for (const id of ids) if (!(id in spids)) spids[id] = n; if (el.localName === 'grpSp' && !groupDepth && !keptDepth && ids.length > 1 && !ids.some(q => q.startsWith('KP'))) groups.push({ items: ids, sp: n }); }
    };
    const walk = (parent: Element, tx: (X: number, Y: number) => [number, number], k: [number, number]) => {
      for (const el of parent.children) {
        const before = lens();
        try { walkOne(el, tx, k); } finally { note(el, before); }
      }
    };
    /* items read from what saving back keeps as PowerPoint wrote it (a group holding a chart, an equation): shown and
       locked, never written again, so they are neither lost nor doubled */
    /* (inside a group kept whole as PowerPoint wrote it) */
    let keptDepth = 0;
    const asKept = (fn: () => void) => {
      const lists = [page.pics, page.frames, page.covers, page.boxes, page.ink] as { id: string; lock?: boolean }[][], at = lists.map(l => l.length);
      keptDepth++; try { fn(); } finally { keptDepth--; }
      const ren = new Map<string, string>();
      lists.forEach((l, i) => { for (const it of l.slice(at[i])) { if (!it.id.startsWith('KP')) { ren.set(it.id, `KP${it.id}`); it.id = `KP${it.id}`; } if (i < 2) it.lock = true; } });
      for (const [sp, ids] of made) made.set(sp, ids.map(id => ren.get(id) ?? id));
      for (const [a, b] of ren) if (a in spids) { spids[b] = spids[a]; delete spids[a]; }
    };
    /* (a SmartArt's shapes keep their words as written, over the shape) */
    let inSmart = false;
    const walkOne = (el: Element, tx: (X: number, Y: number) => [number, number], k: [number, number]) => {
      {
        const ln = el.localName;
        if ((ln === 'AlternateContent' || ln === 'grpSp') && !el.hasAttribute('data-kept') && keptWhole(el, rels, t => !!metafileUrl(z[t.startsWith('/') ? t.slice(1) : `ppt/${t.replace(/^\.\.\//, '')}`] ?? new Uint8Array(0)))) { el.setAttribute('data-kept', '1'); try { asKept(() => walkOne(el, tx, k)); } finally { el.removeAttribute('data-kept'); } return; }
        // the layout's and master's placeholders are the slide's to fill: only their other shapes are drawn
        if (skipPh && (ln === 'sp' || ln === 'pic') && phOf(el)) return;
        // content PowerPoint wraps for newer versions (a text box holding an equation): read as the newer version wrote it
        if (ln === 'AlternateContent') { const alt = [...el.children].find(c => c.localName === 'Choice') ?? [...el.children].find(c => c.localName === 'Fallback'); if (alt) walk(alt, tx, k); return; }
        // the shape's own place and size (never an extension inside its name, which has an a:ext of its own)
        const ph = ln === 'sp' ? phOf(el) : null;
        // (a layout placeholder often has no place of its own either: then the master's; failing both, a usual box:
        // a title across the top, anything else below it, never a zero-width box that stacks one letter per line)
        const own = xfrmOf(el), inherited = !own && ph ? [phIn(layout, ph, true), phIn(master, ph, true)].map(e => e && xfrmOf(e)).find(e => e) ?? null : null, xf = own ?? inherited;
        const box = !xf && ph ? (kind(ph.type) === 'title' ? [0.07, 0.05, 0.86, 0.16] : ph.type === 'dt' ? [0.07, 0.92, 0.22, 0.05] : ph.type === 'ftr' ? [0.33, 0.92, 0.34, 0.05] : ph.type === 'sldNum' ? [0.71, 0.92, 0.22, 0.05] : [0.07, 0.25, 0.86, 0.65]).map((v, i) => v * (i % 2 ? size.h : size.w)) : null;
        const off = xf ? [...xf.children].find(c => c.localName === 'off') ?? null : null, ext = xf ? [...xf.children].find(c => c.localName === 'ext') ?? null : null;
        const X = box ? box[0] : Number(off?.getAttribute('x') ?? 0) / 12700, Y = box ? box[1] : Number(off?.getAttribute('y') ?? 0) / 12700, W = (box ? box[2] : Number(ext?.getAttribute('cx') ?? 0) / 12700) * k[0], H = (box ? box[3] : Number(ext?.getAttribute('cy') ?? 0) / 12700) * k[1];
        const [px, py] = tx(X, Y);
        if (ln === 'grpSp') {
          const g = [...el.children].find(c => c.localName === 'grpSpPr');
          const ch = g ? first(g, 'chOff') : null, ce = g ? first(g, 'chExt') : null;
          const cx = Number(ch?.getAttribute('x') ?? 0) / 12700, cy = Number(ch?.getAttribute('y') ?? 0) / 12700;
          const kx = ce && Number(ce.getAttribute('cx')) ? (W / k[0]) / (Number(ce.getAttribute('cx')) / 12700) * k[0] : k[0];
          const ky = ce && Number(ce.getAttribute('cy')) ? (H / k[1]) / (Number(ce.getAttribute('cy')) / 12700) * k[1] : k[1];
          groupDepth++; try { walk(el, (a, b) => [px + (a - cx) * kx, py + (b - cy) * ky], [kx, ky]); } finally { groupDepth--; }
        } else if (ln === 'pic') {
          const blip = first(el, 'blip'), src = media(blip?.getAttributeNS(R, 'embed') || blip?.getAttribute('r:embed') || null);
          /* a picture that is only a link to a file elsewhere: not in this file, so not shown */
          if (!src && blip && !(blip.getAttributeNS(R, 'embed') || blip.getAttribute('r:embed')) && (blip.getAttributeNS(R, 'link') || blip.getAttribute('r:link'))) unseen++;
          // a turned picture keeps its turn: it is turned when it is made into PNG (the page has no turned pictures)
          const rot = Number(xf?.getAttribute('rot') ?? 0) / 60000;
          // a cropped picture shows only the part kept (cut when it is made into PNG)
          const cut = blip?.parentElement ? [...blip.parentElement.children].find(c => c.localName === 'srcRect') : undefined;
          const crop = cut ? (['l', 't', 'r', 'b'] as const).map(a => Math.min(0.99, Math.max(0, Number(cut.getAttribute(a) ?? 0) / 100000 || 0))) : null;
          // a video or sound shows its poster picture; PowerPoint's own is kept when saved back
          const isMedia = /<(?:\w+:)?(videoFile|audioFile|wavAudioFile|quickTimeFile)\b|<p14:media\b/.test(new XMLSerializer().serializeToString(el));
          /* (the file itself, when it is inside this one: Present plays it) */
          const mid = isMedia ? [...el.getElementsByTagName('*')].filter(e => /^(media|videoFile|audioFile|wavAudioFile|quickTimeFile)$/.test(e.localName)).flatMap(e => ['embed', 'link'].map(a => e.getAttributeNS(R, a) || e.getAttribute(`r:${a}`))).map(r => (r ? rels.get(r) ?? '' : '')).map(r => (r.startsWith('/') ? r.slice(1) : `ppt/${r.replace(/^\.\.\//, '')}`)).find(r => /^ppt\/media\/[\w.-]{1,80}$/.test(r) && !!z[r]) : undefined;
          /* a link on the picture itself (a web address, or a jump to a slide): kept, so the saved PDF can be clicked there too */
          const phl = byLocal(el, 'cNvPr')[0] ? [...byLocal(el, 'cNvPr')[0].children].find(c => c.localName === 'hlinkClick') : undefined;
          const href = phl ? linkOf(phl.getAttributeNS(R, 'id') || phl.getAttribute('r:id') || '', phl.getAttribute('action') ?? '') : null;
          if (src) { const id = isMedia ? `KP${uid('DP:')}` : uid('DP:'); page.pics.push({ id, x: px, y: py, w: W, h: H, src, ...(mid ? { media: mid } : {}), ...(href && !isMedia ? { href } : {}) }); const turn = rot % 360 || undefined, cut = crop?.some(v => v > 0) ? crop as Crop : undefined; if (turn) turns.set(id, turn); if (cut) crops.set(id, cut); if (turn || cut) asRead.set(page.pics[page.pics.length - 1], { crop: cut, turn }); }
        } else if (ln === 'cxnSp' || (ln === 'sp' && /^(line|straightConnector\d*)$/.test(first(el, 'prstGeom')?.getAttribute('prst') ?? ''))) {
          // a line or connector (PDFBrick writes its arrows this way): a straight line, with its arrow head
          const line = first(el, 'ln');
          const fh = xf?.getAttribute('flipH') === '1', fv = xf?.getAttribute('flipV') === '1';
          const w = Math.max(0.5, Number(line?.getAttribute('w') ?? 19050) / 12700);
          /* (a line with no colour of its own has its theme style's, as every connector PowerPoint inserts) */
          const sty = [...el.children].find(c => c.localName === 'style'), lnRef = sty ? [...sty.children].find(c => c.localName === 'lnRef' && Number(c.getAttribute('idx') ?? 0) > 0) : undefined;
          const ownCol = !!line && [...line.children].some(c => /^(solidFill|gradFill|pattFill)$/.test(c.localName));
          const col = line && first(line, 'noFill') ? '#16181D' : (ownCol ? color(line!) : lnRef ? color(lnRef) : undefined) ?? '#16181D';
          const head = first(el, 'tailEnd')?.getAttribute('type'), arrow = !!head && head !== 'none';
          /* an elbow connector keeps its bends (its middle run at adj1, half way unless set) */
          const prst = first(el, 'prstGeom')?.getAttribute('prst') ?? '', adj = Number(/^val (-?\d+)$/.exec(byLocal(el, 'gd').find(g => g.getAttribute('name') === 'adj1')?.getAttribute('fmla') ?? '')?.[1] ?? 50000) / 100000;
          const local: [number, number][] = prst === 'bentConnector2' ? [[0, 0], [1, 0], [1, 1]] : prst === 'bentConnector3' ? [[0, 0], [adj, 0], [adj, 1], [1, 1]] : [[0, 0], [1, 1]];
          const pts = local.map(([u, v]) => [px + (fh ? 1 - u : u) * W, py + (fv ? 1 - v : v) * H, w] as [number, number, number]);
          page.ink.push({ id: uid('K:'), col, kind: arrow ? 'arrow' : 'pen', straight: true, pts });
        } else if (ln === 'sp') {
          const spPr = [...el.children].find(c => c.localName === 'spPr');
          const fill = spPr ? [...spPr.children].find(c => /^(solidFill|gradFill)$/.test(c.localName)) : null, line = spPr ? [...spPr.children].find(c => c.localName === 'ln') : null;
          /* a shape PowerPoint styles from its theme (p:style, as every shape it inserts) and that sets no fill or line of
             its own has the style's: the theme's fill and line of that number, in the colour the style gives */
          const sty = [...el.children].find(c => c.localName === 'style'), ref = (n: string) => { const r = sty ? [...sty.children].find(c => c.localName === n) : undefined; return r && Number(r.getAttribute('idx') ?? 0) > 0 ? r : undefined; };
          const ownFill = !!spPr && [...spPr.children].some(c => /^(noFill|solidFill|gradFill|blipFill|pattFill|grpFill)$/.test(c.localName));
          const bgColor = fill ? color(fill) : !ownFill && ref('fillRef') ? color(ref('fillRef')!) : undefined;
          const lineColor = line && first(line, 'noFill') ? undefined : (line ? color(line) : undefined) ?? (ref('lnRef') && !(line && [...line.children].some(c => /^(solidFill|gradFill|pattFill)$/.test(c.localName))) ? color(ref('lnRef')!) : undefined);
          const tb = [...el.children].find(c => c.localName === 'txBody');
          // a title placeholder with no size of its own is a title size, not body text
          const pht = ph?.type ?? '';
          // text styles: the shape's own list styles, then its placeholder's on the layout and on the master, then the
          // master's title or body text style
          const styles = [lstOf(el), ...(ph ? [lstOf(phIn(layout, ph, true)), lstOf(phIn(master, ph, false)), txStyle(pht)] : [])].filter((e): e is Element => !!e);
          let html = tb ? txHtml(tb, ph && /title/i.test(pht) ? (pht === 'subTitle' ? 24 : 36) : 18, styles, linkOf) : '';
          /* words with no colour of their own have the one their shape's style gives them (white on PowerPoint's blue) */
          const fr = !ph && html ? first([...el.children].find(c => c.localName === 'style') ?? el, 'fontRef') : undefined, fc = fr ? color(fr) : undefined;
          if (fc) html = html.replace(/<(p|li)\b([^>]*)>/g, (w, tag, a: string) => (/[";\s]color:/.test(a) ? w : / style="/.test(a) ? `<${tag}${a.replace(/ style="/, () => ` style="color:${fc};`)}>` : `<${tag}${a} style="color:${fc}">`));
          /* a link on the whole shape (click it to go to a slide or a page) becomes a link over its words */
          const shl = byLocal(el, 'cNvPr')[0] ? [...byLocal(el, 'cNvPr')[0].children].find(c => c.localName === 'hlinkClick') : undefined;
          const shref = shl ? linkOf(shl.getAttributeNS(R, 'id') || shl.getAttribute('r:id') || '', shl.getAttribute('action') ?? '') : null;
          if (shref && html && !/<a\b/.test(html)) html = html.replace(/(<(p|li)\b[^>]*>)([\s\S]*?)(?=<\/\2>|<ul|<ol)/g, (w, open, _t, inner) => (inner && inner !== '<br>' ? `${open}<a href="${shref.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">${inner}</a>` : w));
          // a turned text box opens upright (text boxes here cannot be turned); the opening note says how many
          if (html && Number(xf?.getAttribute('rot') ?? 0) % 21600000) turned++;
          const geom = spPr ? first(spPr, 'prstGeom')?.getAttribute('prst') : null;
          // a freeform outline with no text (ink drawn here, or a scribble): its points come back as ink
          const cust = spPr ? first(spPr, 'custGeom') : null;
          if (cust && !html.replace(/<[^>]+>/g, '').trim()) {
            const path = first(cust, 'path'), pw = Number(path?.getAttribute('w') ?? 0), ph = Number(path?.getAttribute('h') ?? 0);
            const lw = Math.max(0.5, Number(line?.getAttribute('w') ?? 12700) / 12700), head = line ? first(line, 'tailEnd')?.getAttribute('type') : null;
            const pts = path ? [...byLocal(path, 'pt')].map(q => [px + (pw ? Number(q.getAttribute('x')) / pw * W : 0), py + (ph ? Number(q.getAttribute('y')) / ph * H : 0), lw] as [number, number, number]) : [];
            if (pts.length >= 2 && (lineColor || !bgColor)) { page.ink.push({ id: uid('K:'), col: lineColor ?? '#16181D', kind: head && head !== 'none' ? 'arrow' : 'pen', pts }); return; }
            // a filled freeform with no outline keeps its shape, drawn round in its fill colour (ink has no fill)
            if (pts.length >= 3 && bgColor) { page.ink.push({ id: uid('K:'), col: bgColor, kind: 'pen', pts: [...pts, pts[0]] }); return; }
          }
          // a shape (ellipse, diamond, parallelogram, others as a box) with a short text stays a shape with that text
          const plain = html.replace(/<br>/g, '\n').replace(/<\/p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\n+$/, '').trim();
          const shapeOfGeom = (g: string | null | undefined): DBox['shape'] => g === 'ellipse' ? 'circle' : g === 'diamond' ? 'diamond' : g === 'parallelogram' ? 'slant' : 'box';
          /* (a shape's own words have one size and weight: words that differ from one another within it are richer) */
          /* (words in the colour a shape's words are written in, dark on a fill, else the page's ink, are its own) */
          const look = !inSmart && geom && geom !== 'rect' && plain && plain.length <= 120 && !/<(table|ul|ol|img)/.test(html) ? sameLook(html, bgColor ? '#16181D' : pageInk(page)) : null;
          if (look) {
            page.boxes.push({ id: uid('DB:'), text: plain, shape: shapeOfGeom(geom), x: px + W / 2, y: py + H / 2, w: W, h: H, color: lineColor ?? bgColor ?? '#1F5FD6', fill: bgColor ?? 'none', ...(look.fs ? { fs: look.fs } : {}), ...(look.b ? {} : { b: false }) });
            return;
          }
          // a longer or richer text in a shape keeps the shape, with the text in a frame over it
          if ((geom === 'ellipse' || geom === 'diamond' || geom === 'parallelogram' || (geom && geom !== 'rect' && (inSmart || plain.length <= 120))) && plain) {
            page.boxes.push({ id: uid('DB:'), text: '', shape: shapeOfGeom(geom), x: px + W / 2, y: py + H / 2, w: W, h: H, color: lineColor ?? bgColor ?? '#1F5FD6', fill: bgColor ?? 'none' });
            /* (SmartArt's words are in the middle of their shape: about where, from their size and length) */
            /* (and a shape's words set in its middle, as PowerPoint's own shapes have them, the same) */
            const mid = inSmart || (tb ? first(tb, 'bodyPr')?.getAttribute('anchor') === 'ctr' : false);
            const high = mid ? html.split(/<\/(?:p|li)>/).slice(0, -1).reduce((a, q) => { const fs = Number(/font-size:([\d.]+)px/.exec(q)?.[1] ?? 18); return a + fs * 1.1 * Math.max(1, Math.ceil((q.replace(/<[^>]+>/g, '').length * fs * 0.5) / Math.max(20, W))); }, 0) : H, dy = Math.max(0, (H - high) / 2);
            page.frames.push({ id: uid('TF:'), x: px, y: py + dy, w: Math.max(W, 20), h: H - dy, html });
            return;
          }
          if (geom === 'ellipse' && !html.replace(/<[^>]+>/g, '').trim()) { page.boxes.push({ id: uid('DB:'), text: '', shape: 'circle', x: px + W / 2, y: py + H / 2, w: W, h: H, color: lineColor ?? bgColor, fill: bgColor ?? '#FFFFFF' }); return; }
          if (bgColor && geom && geom !== 'rect' && !html.replace(/<[^>]+>/g, '').trim()) { page.boxes.push({ id: uid('DB:'), text: '', shape: shapeOfGeom(geom), x: px + W / 2, y: py + H / 2, w: W, h: H, color: lineColor ?? bgColor, fill: bgColor }); return; }
          // an outline with no fill and no text (a frame around something): drawn as its outline, not dropped
          if (!bgColor && lineColor && !html.replace(/<[^>]+>/g, '').trim() && (!geom || geom === 'rect' || geom === 'roundRect')) {
            const w = Math.max(0.5, Number(line?.getAttribute('w') ?? 12700) / 12700);
            page.ink.push({ id: uid('K:'), col: lineColor, kind: 'pen', straight: true, pts: [[px, py, w], [px + W, py, w], [px + W, py + H, w], [px, py + H, w], [px, py, w]] });
            return;
          }
          if (bgColor && !html.replace(/<[^>]+>/g, '').trim()) { page.covers.push({ id: uid('CV:'), x: px, y: py, w: W, h: H, fill: bgColor }); return; }
          if (html) { const sid = decorPart && ln === 'sp' && !byLocal(el, 'fld').length ? cNvPrId(el) : null, once = sid && decorPart && (decorIds.get(sid) ?? 0) === 1; const nm = byLocal(el, 'cNvPr')[0]?.getAttribute('name'), foot = decorPart ? '' : nm === FOOT_T ? 'FT:t' : nm === FOOT_N ? 'FT:n' : nm === FOOT_D ? 'FT:d' : ''; page.frames.push({ id: foot ? `${foot}${slides.length + 1}` : uid('TF:'), x: px, y: py, w: Math.max(W, 20), h: H, html, fill: bgColor, border: lineColor, ...(foot ? { lock: true } : {}), ...(ph ? { ph: `${ph.own}${ph.idx !== null ? `:${ph.idx}` : ''}` } : {}), ...(once ? { src: `${decorPart}#${sid}` } : {}) }); }
        } else if (ln === 'graphicFrame' && !first(el, 'tbl')) {
          // a chart, drawn by Sheets' chart engine from the numbers PowerPoint saved with it; SmartArt, drawn from the
          // shapes PowerPoint saved for it. Both are shown as they are (marked, so saving back keeps PowerPoint's own)
          const before = [page.pics.length, page.frames.length, page.covers.length, page.boxes.length, page.ink.length];
          const chartRel = first(el, 'chart'), rid = chartRel ? (chartRel.getAttributeNS(R, 'id') || chartRel.getAttribute('r:id')) : null, target = rid ? rels.get(rid) : null;
          let chartFrame: DFrame | null = null;
          if (target) {
            const cp = target.startsWith('/') ? target.slice(1) : `ppt/${target.replace(/^\.\.\//, '')}`;
            /* a chart on the slide itself (not a master's): one that can be changed here, its numbers with its picture;
               PowerPoint's own is kept while it is not changed */
            const spec = z[cp] && !decorPart && !keptDepth && /^ppt\/charts\/[\w.-]{1,60}\.xml$/.test(cp) ? chartSpecFromXml(read(cp)) : null;
            if (spec) {
              const svg = chartSvg(spec.type, spec.data, spec.title, Math.max(80, W), Math.max(60, H), spec.opts);
              const json = JSON.stringify(spec).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
              chartFrame = { id: uid('TF:'), x: px, y: py, w: Math.max(W, 20), h: H, src: cp, html: `<p style="margin:0"><img src="data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}" alt="${x(spec.title)}" data-chart="${json}" style="width:${Math.round(W)}px;max-width:100%"></p>` };
            } else {
              const svg = z[cp] ? chartFromXml(read(cp), W, H) : null;
              if (svg) page.pics.push({ id: uid('DP:'), x: px, y: py, w: W, h: H, src: `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}` });
              /* (its numbers are only in a workbook, not kept with the chart) */
              else unseen++;
            }
          } else if (first(el, 'relIds')) {
            /* this frame's own drawing: its data part names it (dataModelExt relId); else the slide's first */
            const ri = first(el, 'relIds'), dm = ri ? ri.getAttributeNS(R, 'dm') || ri.getAttribute('r:dm') : null, dmT = dm ? rels.get(dm) : null;
            const dmPath = dmT ? (dmT.startsWith('/') ? dmT.slice(1) : `ppt/${dmT.replace(/^\.\.\//, '')}`) : '';
            const ext = dmPath && z[dmPath] ? [...xml(dmPath).getElementsByTagName('*')].find(e => e.localName === 'dataModelExt')?.getAttribute('relId') : null;
            const dp = (ext ? rels.get(ext) : undefined) ?? [...rels.values()].find(tt => /diagrams\/drawing(PB)?\d*\.xml$/.test(tt));
            const dpath = dp ? (dp.startsWith('/') ? dp.slice(1) : `ppt/${dp.replace(/^\.\.\//, '')}`) : '';
            const dtree = dpath && z[dpath] ? [...xml(dpath).getElementsByTagName('*')].find(e => e.localName === 'spTree') : undefined;
            inSmart = true;
            if (dtree) for (const sp of dtree.children) {
              const n0 = page.frames.length, model = sp.getAttribute('modelId') ?? '';
              walkOne(sp, (a, b) => [px + a, py + b], k);
              /* its words, when the diagram's data says where they come from, can be changed here */
              const f = page.frames.length === n0 + 1 ? page.frames[n0] : undefined;
              if (!f || decorPart || keptDepth || !/^[\w{}-]{1,60}$/.test(model) || !/^ppt\/diagrams\/[\w.-]{1,60}$/.test(dpath) || !z[dmPath]) continue;
              const said = smartWords(read(dmPath), read(dpath), model), here = boxWords(f.html);
              if (said && said.length === here.length && said.every((s, i) => s.trim() === here[i].trim())) f.src = `${dpath}#${model}`;
            }
            inSmart = false;
          }
          const lists = [page.pics, page.frames, page.covers, page.boxes, page.ink] as { id: string; lock?: boolean }[][];
          lists.forEach((l, i) => { for (const it of l.slice(before[i])) { it.id = `KP${it.id}`; if (i < 2) it.lock = true; } });
          if (chartFrame) { page.frames.push(chartFrame); (page.charts ??= []).push(chartFrame.src!); }
        } else if (ln === 'graphicFrame') {
          const tbl = first(el, 'tbl');
          if (tbl) {
            // each cell keeps its fill and its borders (a side with no line has none)
            const cellStyle = (tc: Element) => {
              const pr = [...tc.children].find(c => c.localName === 'tcPr'), st = ['padding:2px 5px'];
              const fill = pr ? [...pr.children].find(c => c.localName === 'solidFill') : undefined, fc = fill ? color(fill) : undefined;
              if (fc) st.push(`background-color:${fc}`);
              for (const [tag, side] of [['lnT', 'top'], ['lnR', 'right'], ['lnB', 'bottom'], ['lnL', 'left']]) {
                const ln = pr ? [...pr.children].find(c => c.localName === tag) : undefined;
                if (ln && first(ln, 'noFill')) st.push(`border-${side}:none`);
                else st.push(`border-${side}:${ln?.getAttribute('w') ? Math.max(0.25, Number(ln.getAttribute('w')) / 12700) : 0.75}px solid ${(ln ? color(ln) : undefined) ?? '#8E95A1'}`);
              }
              return st.join(';');
            };
            // merged cells: the first spans its columns and rows, the cells it covers (hMerge, vMerge) are left out
            /* (each column's width stands in the first row: left out, every deck's tables had columns of one width) */
            const grid = [...byLocal(tbl, 'gridCol')].map(g => Number(g.getAttribute('w')) || 0), whole = grid.reduce((a, b) => a + b, 0), over = (from: number, n: number) => (whole > 0 ? grid.slice(from, from + n).reduce((a, b) => a + b, 0) : 0);
            /* (a first row with merged cells does not say how wide each column is) */
            const cols = whole > 0 && grid.every(g => g > 0) && [...(byLocal(tbl, 'tr')[0]?.children ?? [])].some(tc => Number(tc.getAttribute('gridSpan') ?? 1) > 1) ? ` data-cols="${grid.map(g => Math.round((g / whole) * 10000) / 100).join(' ')}"` : '';
            const rows = [...byLocal(tbl, 'tr')].map((tr, ri) => `<tr>${[...byLocal(tr, 'tc')].map((tc, ci) => {
              if (/^(1|true)$/.test(tc.getAttribute('hMerge') ?? '') || /^(1|true)$/.test(tc.getAttribute('vMerge') ?? '')) return '';
              const cs = Number(tc.getAttribute('gridSpan') ?? 1), rs = Number(tc.getAttribute('rowSpan') ?? 1);
              return `<td${cs > 1 ? ` colspan="${cs}"` : ''}${rs > 1 ? ` rowspan="${rs}"` : ''} style="${cellStyle(tc)}${!ri && over(ci, cs) > 0 ? `;width:${Math.round((over(ci, cs) / whole) * 1000) / 10}%` : ''}">${tc.textContent?.trim() ? txHtml(tc) : '<br>'}</td>`;
            }).join('')}</tr>`).join('');
            /* the table's PowerPoint style and which of its parts it marks (header row, banded rows…), kept for saving back */
            const tp = [...tbl.children].find(c => c.localName === 'tblPr'), sid = (tp ? first(tp, 'tableStyleId')?.textContent ?? '' : '').trim();
            const tlook = tp ? TABLE_LOOK.filter(a => /^(1|true)$/.test(tp.getAttribute(a) ?? '')) : [];
            const ts = /^\{[0-9A-Fa-f-]{36}\}$/.test(sid) ? ` data-tstyle="${[sid, ...tlook].join(' ')}"` : '';
            page.frames.push({ id: uid('TF:'), x: px, y: py, w: W, h: H, html: sanitizeHtml(`<table data-style="grid"${ts}${cols} style="border-collapse:collapse;width:100%"><tbody>${rows}</tbody></table>`) });
          }
        }
      }
    };
    // the master's and the layout's own shapes (a logo, a band of colour, lines) under the slide's, unless the slide
    // or its layout hides them; marked, so saving back into the file does not copy them onto the slide
    const shows = (d: Document | null) => !!d && !/^(0|false)$/.test(d.documentElement.getAttribute('showMasterSp') ?? '');
    const decorate = (d: Document | null, part: string | null) => {
      const t0 = d && part ? [...d.getElementsByTagName('*')].find(e => e.localName === 'spTree') : undefined; if (!t0) return;
      const keys = ['frames', 'pics', 'covers', 'boxes', 'ink'] as const, before = keys.map(k => page[k].length);
      const saved = rels; rels = relsOf(part!); skipPh = true; decorPart = part;
      /* (a shape id used more than once in the part cannot say which shape a change goes to: not editable) */
      decorIds = new Map(); for (const e of d!.getElementsByTagName('*')) if (e.localName === 'cNvPr') { const v = e.getAttribute('id') ?? ''; decorIds.set(v, (decorIds.get(v) ?? 0) + 1); }
      try { walk(t0, (a, b) => [a, b], [1, 1]); } finally { rels = saved; skipPh = false; decorPart = null; }
      keys.forEach((k, i) => { for (const it of page[k].slice(before[i]) as { id: string; lock?: boolean }[]) { it.id = `LY${it.id}`; if (k === 'frames' || k === 'pics') it.lock = true; } });
    };
    if (shows(s)) { if (shows(layout)) decorate(master, masterPath); decorate(layout, layoutPath); }
    if (tree) walk(tree, (a, b) => [a, b], [1, 1]);
    // the speaker notes come back as a sticky note (the notes layer)
    const notesPart = [...rels.values()].find(t => /notesSlide(PB)?\d+\.xml$/.test(t));
    if (notesPart) {
      const np = notesPart.startsWith('/') ? notesPart.slice(1) : `ppt/${notesPart.replace(/^\.\.\//, '')}`;
      /* (LibreOffice can leave them in a plain text box: then that is the notes, here and in package.ts notesOf) */
      const all = z[np] ? byLocal(xml(np), 'sp') : [], placed = all.filter(sp => byLocal(sp, 'ph').some(ph => (ph.getAttribute('type') ?? 'body') === 'body')), body = placed.length ? placed : all.filter(sp => !byLocal(sp, 'ph').length);
      const said = body.map(b => byLocal(b, 'p').map(pp => byLocal(pp, 't').map(t => t.textContent ?? '').join('')).join('\n').trim()).filter(Boolean).join('\n');
      if (said) page.notes.push({ id: uid('DN:'), text: said, x: 10, y: 10 });
    }
    // the transition into the slide, and the shapes it brings in click by click (PowerPoint's common effects)
    const tr = [...s.documentElement.children].find(e => e.localName === 'transition') ?? byLocal(s, 'transition')[0];
    if (tr?.children.length) {
      const fx = [...tr.children].find(e => e.namespaceURI !== null && e.localName !== 'sndAc' && e.localName !== 'extLst');
      const name = fx?.localName ?? 'cut', dirOf = (v: string | null) => ((['l', 'r', 'u', 'd'] as const).find(d => d === v));
      const kind = ({ fade: 'fade', dissolve: 'fade', push: 'push', pull: 'cover', cover: 'cover', wipe: 'wipe', split: 'split', zoom: 'zoom', newsflash: 'zoom', cut: 'cut', randomBar: 'wipe', blinds: 'wipe', strips: 'wipe', circle: 'zoom', plus: 'zoom', diamond: 'zoom', wedge: 'wipe', wheel: 'wipe' } as Record<string, TransitionKind>)[name] ?? 'fade';
      const ms = Number(tr.getAttribute('p14:dur') ?? tr.getAttribute('dur') ?? NaN) || ({ fast: 300, med: 500, slow: 1000 } as Record<string, number>)[tr.getAttribute('spd') ?? 'fast'] || 500;
      /* (a split opens up and down, or to the sides) */
      const dir = kind === 'split' ? (fx?.getAttribute('orient') === 'vert' ? 'l' : 'u') : dirOf(fx?.getAttribute('dir') ?? null);
      page.transition = { kind, ...(dir ? { dir } : {}), ms: Math.min(5000, ms) };
    }
    /* (how long PowerPoint shows the slide, from a rehearsal) */
    const adv = Math.round(Number(tr?.getAttribute('advTm') ?? 0) / 1000); if (adv >= 1 && adv < 86400) page.secs = adv;
    const seq = byLocal(s, 'cTn').find(c => c.getAttribute('nodeType') === 'mainSeq');
    if (seq) {
      const clicks = byLocal(seq, 'childTnLst')[0] ? [...byLocal(seq, 'childTnLst')[0].children].filter(e => e.localName === 'par') : [];
      for (const click of clicks) {
        const effects = byLocal(click, 'cTn').filter(c => /^(entr|exit)$/.test(c.getAttribute('presetClass') ?? ''));
        for (const e of effects) {
          const ids = [...new Set(byLocal(e, 'spTgt').map(t => t.getAttribute('spid') ?? ''))].flatMap(sp => made.get(sp) ?? []);
          if (!ids.length) continue;
          const preset = Number(e.getAttribute('presetID')), sub = Number(e.getAttribute('presetSubtype'));
          const effect = preset === 1 ? 'appear' : preset === 2 ? 'fly' : preset === 53 || preset === 23 ? 'zoom' : 'fade';
          const dir = effect === 'fly' ? ({ 1: 'u', 2: 'r', 4: 'd', 8: 'l' } as Record<number, 'u' | 'r' | 'd' | 'l'>)[sub] : undefined;
          // effects that start with the one before (with or after previous) join its click
          const withPrev = /^(withEffect|afterEffect)$/.test(e.getAttribute('nodeType') ?? '') && (page.builds?.length ?? 0) > 0 && e !== effects[0];
          /* (what an exit effect takes away) */
          const out = e.getAttribute('presetClass') === 'exit';
          if (withPrev) { const b = page.builds!.at(-1)!; if (out) (b.out ??= []).push(...ids); else b.ids.push(...ids); }
          else (page.builds ??= []).push({ ids: out ? [] : ids, ...(out ? { out: ids } : {}), effect, ...(dir ? { dir } : {}) });
        }
      }
    }
    if (Object.keys(spids).length) page.spids = spids;
    if (Object.keys(zs).length) page.zs = zs;
    const here = new Set([...page.frames, ...page.pics, ...page.covers, ...page.boxes, ...page.ink].map(q => q.id)), kept = groups.filter(g => g.items.every(q => here.has(q)));
    if (kept.length) page.groups = kept;
    page.slide = path;
    const lang = spellOf(xml(path)); if (lang) page.spell = lang;
    slides.push(page);
  }
  /* a background set on the slide is its own, unless most slides are given the same one: then it is the deck's, written
     on each slide (as PDFBrick and some other programs save it) */
  const looks = new Map<string, number>(); for (const l of ownLook) if (l) looks.set(l, (looks.get(l) ?? 0) + 1);
  ownLook.forEach((l, i) => { if (l && slides[i] && !(looks.get(l)! > 1 && looks.get(l)! * 2 > slides.length)) slides[i].ownBg = true; });
  return { size, slides, missing, unreadable, unseen, turns, crops, hidden, turned, hiddenAt };
}

/** What saving back keeps whole, as PowerPoint wrote it (package.ts keeps the same): content wrapped for newer
 *  versions, and a group holding something PDFBrick does not write (a chart, SmartArt, video or sound, ink, a picture
 *  it cannot read or one only linked). `rels`: the slide's relationships (id to target). */
export function keptWhole(el: Element, rels: Map<string, string>, /** whether a Windows drawing can be read */ drawn: (target: string) => boolean = () => false): boolean {
  if (el.localName === 'AlternateContent') return true;
  for (const d of el.getElementsByTagName('*')) {
    const n = d.localName;
    if (n === 'AlternateContent' || n === 'contentPart' || (n === 'graphicFrame' && !byLocal(d, 'tbl').length)) return true;
    if (n === 'videoFile' || n === 'audioFile' || n === 'wavAudioFile' || n === 'quickTimeFile' || n === 'media') return true;
    if (n === 'blip') {
      const e = d.getAttributeNS(R, 'embed') || d.getAttribute('r:embed'), t = e ? rels.get(e) ?? '' : '';
      if (!e || !(/\.(png|jpe?g|gif|bmp|webp|svg)$/i.test(t) || (/\.[ew]m[fz]$/i.test(t) && drawn(t)))) return true;
    }
  }
  return false;
}


/** A gradient's stops, in order: how far along (0 to 100) and the colour. */
function stopsOf(grad: Element): { at: number; c: string }[] {
  return byLocal(grad, 'gs').flatMap(g => { const c = colourOf(g); return c && /^[0-9a-f]{6}$/i.test(c) ? [{ at: Math.min(100, Math.max(0, Number(g.getAttribute('pos') ?? 0) / 1000)), c }] : []; }).sort((a, b) => a.at - b.at);
}
/** A gradient over the whole slide as a picture: along its angle, or out from its middle. */
function gradientSvg(grad: Element, w: number, h: number): string | null {
  const stops = stopsOf(grad); if (stops.length < 2) return null;
  const list = stops.map(s => `<stop offset="${s.at}%" stop-color="#${s.c}"/>`).join(''), path = byLocal(grad, 'path')[0];
  const r2 = (n: number) => Math.abs(Math.round(n * 100) / 100) && Math.round(n * 100) / 100;
  const draw = (tag: string, at: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><${tag} id="g" gradientUnits="userSpaceOnUse" ${at}>${list}</${tag}><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`;
  if (path) {
    const f = byLocal(path, 'fillToRect')[0], v = (n: string) => Number(f?.getAttribute(n) ?? 0) / 100000, cx = f ? (v('l') + 1 - v('r')) / 2 : 0.5, cy = f ? (v('t') + 1 - v('b')) / 2 : 0.5;
    const r = Math.max(...[[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => Math.hypot((a - cx) * w, (b - cy) * h)));
    return draw('radialGradient', `cx="${cx * w}" cy="${cy * h}" r="${r}"`);
  }
  const a = (Number(byLocal(grad, 'lin')[0]?.getAttribute('ang') ?? 0) / 60000) * (Math.PI / 180), len = (Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * h) / 2, dx = Math.cos(a) * len, dy = Math.sin(a) * len;
  return draw('linearGradient', `x1="${r2(w / 2 - dx)}" y1="${r2(h / 2 - dy)}" x2="${r2(w / 2 + dx)}" y2="${r2(h / 2 + dy)}"`);
}

/** The theme's colours of the presentation being read (set by pptxToSlides). */
let scheme = new Map<string, string>();
/** A colour as RRGGBB: written out, a system colour, or one of the theme's (tx1 is dark 1, bg1 light 1), with its
 *  lighter or darker shade (lumMod, lumOff, tint, shade) applied as PowerPoint's colour picker writes them. */
function colourOf(el: Element): string | null {
  const fill = [...el.children].find(c => c.localName === 'solidFill') ?? el;
  /* (a gradient where only one colour can be shown: the colour between its stops) */
  const grad = fill !== el ? undefined : el.localName === 'gradFill' ? el : [...el.children].find(c => c.localName === 'gradFill'), stops = grad ? stopsOf(grad) : [];
  if (stops.length) return [0, 2, 4].map(i => Math.round(stops.reduce((n, q) => n + parseInt(q.c.slice(i, i + 2), 16), 0) / stops.length).toString(16).padStart(2, '0')).join('').toUpperCase();
  const c = [...fill.getElementsByTagName('*')].find(e => /^(srgbClr|sysClr|schemeClr)$/.test(e.localName));
  if (!c) return null;
  const sc = c.getAttribute('val') ?? '';
  const base = c.localName === 'srgbClr' ? sc : c.localName === 'sysClr' ? c.getAttribute('lastClr') : scheme.get(({ tx1: 'dk1', tx2: 'dk2', bg1: 'lt1', bg2: 'lt2' } as Record<string, string>)[sc] ?? sc);
  if (!base || !/^[0-9a-f]{6}$/i.test(base)) return base ?? null;
  const mods = [...c.children].filter(m => /^(lumMod|lumOff|tint|shade)$/.test(m.localName));
  if (!mods.length) return base;
  let rgb = [0, 2, 4].map(i => parseInt(base.slice(i, i + 2), 16) / 255);
  for (const m of mods) {
    const v = Number(m.getAttribute('val') ?? 100000) / 100000;
    if (m.localName === 'tint') rgb = rgb.map(x => x * v + (1 - v));
    else if (m.localName === 'shade') rgb = rgb.map(x => x * v);
    else {
      // lightness in HSL terms, changed and turned back to RGB
      const [r, g, b] = rgb, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l0 = (mx + mn) / 2, d = mx - mn;
      const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l0 - 1));
      const h = d === 0 ? 0 : mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      const l = Math.min(1, Math.max(0, m.localName === 'lumMod' ? l0 * v : l0 + v));
      const C = (1 - Math.abs(2 * l - 1)) * s, X = C * (1 - Math.abs((h % 2) - 1)), M = l - C / 2;
      const [a, bb, cc] = h < 1 ? [C, X, 0] : h < 2 ? [X, C, 0] : h < 3 ? [0, C, X] : h < 4 ? [0, X, C] : h < 5 ? [X, 0, C] : [C, 0, X];
      rgb = [a + M, bb + M, cc + M];
    }
  }
  return rgb.map(x => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** A text body as HTML. defaultSize: the size when nothing sets one; styles: list styles to take what a paragraph
 *  does not set (bullets, sizes, alignment, indents) by its level, nearest first (the shape's, its placeholder's on the
 *  layout and master, the master's text style). */
/** The look a shape's words share, when they all have one: their size and whether bold (a shape's text is written with
 *  those alone). Null when the words differ in it, or any is slanted, underlined, coloured, in a font of its own or a link. */
function sameLook(html: string, ink = ''): { fs?: number; b: boolean } | null {
  const body = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body, looks = new Set<string>();
  let fs: number | undefined, b = false;
  const w = body.ownerDocument.createTreeWalker(body, 4);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (!n.nodeValue?.trim()) continue;
    const el = n.parentElement!, span = el.closest('span[style]') as HTMLElement | null, par = el.closest('p, li') as HTMLElement | null;
    const st = span?.getAttribute('style') ?? '';
    if (el.closest('a, sup, sub') || /font-style|text-decoration|font-family|letter-spacing/.test(st)) return null;
    /* (a colour of their own, on the words or their paragraph, other than the one they are written in) */
    const col = /(?:^|[;\s"])color:\s*([^;"]+)/.exec(st)?.[1] ?? /(?:^|[;\s"])color:\s*([^;"]+)/.exec(par?.getAttribute('style') ?? '')?.[1];
    if (col && col.trim().toLowerCase() !== ink.toLowerCase()) return null;
    const size = Number(/font-size:([\d.]+)px/.exec(st)?.[1] ?? /font-size:([\d.]+)px/.exec(par?.getAttribute('style') ?? '')?.[1]) || undefined;
    fs = size; b = /font-weight:700/.test(st);
    looks.add(`${size}|${b}`);
    if (looks.size > 1) return null;
  }
  return { fs, b };
}

function txHtml(tb: Element, defaultSize = 18, styles: Element[] = [], linkOf?: (rid: string, action: string) => string | null): string {
  const kid = (el: Element | null | undefined, n: string) => (el ? [...el.children].find(c => c.localName === n) ?? null : null);
  const esc = (t: string) => t.replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]!));
  // text PowerPoint shrank to fit its box (shrink text on overflow) keeps that smaller size and spacing, so it still fits
  const fit = kid(kid(tb, 'bodyPr'), 'normAutofit');
  const scale = fit ? Number(fit.getAttribute('fontScale') ?? 100000) / 100000 || 1 : 1;
  const lineK = fit ? 1 - Number(fit.getAttribute('lnSpcReduction') ?? 0) / 100000 : 1;
  const items: { kind: string; lvl: number; html: string }[] = [];
  for (const p of byLocal(tb, 'p')) {
    const ppr = kid(p, 'pPr'), lvl = Math.min(8, Number(ppr?.getAttribute('lvl') ?? 0) || 0);
    const chain = [ppr, ...styles.map(s => kid(s, `lvl${lvl + 1}pPr`))].filter((e): e is Element => !!e);
    const pick = <T,>(f: (e: Element) => T | null | undefined): T | null => { for (const e of chain) { const v = f(e); if (v !== null && v !== undefined) return v; } return null; };
    const algn = pick(e => e.getAttribute('algn')), bullet = pick(e => kid(e, 'buNone') ?? kid(e, 'buChar') ?? kid(e, 'buAutoNum'));
    const baseSz = pick(e => kid(e, 'defRPr')?.getAttribute('sz')), marL = Number(pick(e => e.getAttribute('marL')) ?? 0) / 12700;
    let inner = '';
    for (const c of p.children) {
      if (c.localName === 'br') { inner += '<br>'; continue; }
      if (c.localName !== 'r' && c.localName !== 'fld') continue;
      const rpr = kid(c, 'rPr'), t = kid(c, 't')?.textContent ?? '';
      const st: string[] = [];
      if (rpr?.getAttribute('sz')) st.push(`font-size:${+(Number(rpr.getAttribute('sz')) / 100 * scale).toFixed(2)}px`);
      if (rpr?.getAttribute('b') === '1') st.push('font-weight:700');
      if (rpr?.getAttribute('i') === '1') st.push('font-style:italic');
      /* (a struck price stays struck: without its line it reads as the current one) */
      const under = !!rpr?.getAttribute('u') && rpr.getAttribute('u') !== 'none', strike = /^(sng|dbl)Strike$/.exec(rpr?.getAttribute('strike') ?? '')?.[1];
      if (under || strike) st.push(`text-decoration-line:${[under ? 'underline' : '', strike ? 'line-through' : ''].filter(Boolean).join(' ')}`);
      if (strike === 'dbl') st.push('text-decoration-style:double');
      const spc = Number(rpr?.getAttribute('spc') ?? 0) / 100; if (spc) st.push(`letter-spacing:${+spc.toFixed(2)}px`);
      const base = parseInt(rpr?.getAttribute('baseline') ?? '0') || 0, lift = base > 0 ? 'sup' : base < 0 ? 'sub' : '';
      const col = rpr ? colourOf(rpr) : null; if (col) st.push(`color:#${col}`);
      const font = (rpr ? byLocal(rpr, 'latin')[0] : undefined)?.getAttribute('typeface'); if (font && !font.startsWith('+')) st.push(`font-family:${cssStack(font)}`);
      /* a link (a web page, or a jump to another slide) stays one */
      const hl = rpr ? kid(rpr, 'hlinkClick') : null, hr = hl && linkOf ? linkOf(hl.getAttributeNS(R, 'id') || hl.getAttribute('r:id') || '', hl.getAttribute('action') ?? '') : null;
      /* a slide number or date PowerPoint keeps up to date: marked, so it is written as one again */
      const ft = c.localName === 'fld' ? c.getAttribute('type') ?? '' : '', fa = ft === 'slidenum' ? ' data-field="page"' : /^datetime\d{0,2}$/.test(ft) ? ` data-field="${ft}"` : '';
      /* (raised inside its own size: that size is the line's, as PowerPoint counts it) */
      const said = lift ? `<${lift}>${esc(t)}</${lift}>` : esc(t);
      const runHtml = fa ? `<span${fa}${st.length ? ` style="${st.join(';')}"` : ''}>${said}</span>` : st.length ? `<span style="${st.join(';')}">${said}</span>` : said;
      inner += hr ? `<a href="${esc(hr).replace(/"/g, '&quot;')}">${runHtml}</a>` : runHtml;
    }
    const end = kid(p, 'endParaRPr')?.getAttribute('sz');
    const size = +((end && !inner ? Number(end) / 100 : baseSz ? Number(baseSz) / 100 : defaultSize) * scale).toFixed(2);
    // numbered (1., a., i.) or bulleted; buNone switches off a bullet the master gives
    const auto = bullet?.localName === 'buAutoNum' ? bullet.getAttribute('type') ?? 'arabicPeriod' : null;
    // a bullet of its own (►, –, ✓) is kept as that character
    const ch = bullet?.localName === 'buChar' ? bullet.getAttribute('char') ?? '' : '';
    const kind = !bullet || bullet.localName === 'buNone' ? '' : auto ? `ol:${/^alphaL/.test(auto) ? 'lower-alpha' : /^alphaU/.test(auto) ? 'upper-alpha' : /^romanL/.test(auto) ? 'lower-roman' : /^romanU/.test(auto) ? 'upper-roman' : 'decimal'}${Number(bullet!.getAttribute('startAt')) > 1 ? `@${Number(bullet!.getAttribute('startAt'))}` : ''}~${/(ParenR|ParenBoth|Plain)$/.exec(auto)?.[1] ?? ''}` : ch && ch !== '•' && !/["\\\u0000]/.test(ch) ? `ul:${ch}` : 'ul';
    const style = `margin:0;line-height:${+(1.1 * lineK).toFixed(2)};font-size:${size}px;${algn === 'ctr' ? 'text-align:center;' : algn === 'r' ? 'text-align:right;' : algn === 'just' || algn === 'dist' ? 'text-align:justify;' : ''}${!kind && marL > 0 ? `margin-left:${+marL.toFixed(1)}px;` : ''}`;
    /* a right-to-left paragraph (Arabic, Hebrew) stays one, so it is written back with rtl="1" */
    const dir = /^(1|true)$/.test(pick(e => e.getAttribute('rtl')) ?? '') ? ' dir="rtl"' : '';
    items.push({ kind, lvl, html: kind ? `<li${dir} style="${style}">${inner || '<br>'}` : `<p${dir} style="${style}">${inner || '<br>'}</p>` });
  }
  // consecutive items of one kind make one list; a deeper level (lvl) is a list inside the item above it
  let html = '';
  const open: { kind: string; lvl: number }[] = [];
  const close = () => { const o = open.pop()!; html += `</li></${o.kind.startsWith('ol') ? 'ol' : 'ul'}>`; };
  for (const it of items) {
    if (!it.kind) { while (open.length) close(); html += it.html; continue; }
    while (open.length && open[open.length - 1].lvl > it.lvl) close();
    if (open.length && open[open.length - 1].lvl === it.lvl && open[open.length - 1].kind !== it.kind) close();
    if (open.length && open[open.length - 1].lvl === it.lvl) html += '</li>';
    else { html += it.kind.startsWith('ol') ? `<ol style="margin:0;padding-${it.html.startsWith('<li dir') ? 'right' : 'left'}:22px;list-style-type:${it.kind.slice(3).split(/[@~]/)[0]}"${it.kind.includes('@') ? ` start="${it.kind.split(/[@~]/)[1]}"` : ''}${({ ParenR: ' data-lvt="%n)"', ParenBoth: ' data-lvt="(%n)"', Plain: ' data-lvt="%n"' } as Record<string, string>)[it.kind.split('~')[1]] ?? ''}>` : it.kind.length > 3 ? `<ul style="margin:0;padding-${it.html.startsWith('<li dir') ? 'right' : 'left'}:22px;list-style-type:&quot;${esc(it.kind.slice(3))} &quot;">` : `<ul style="margin:0;padding-${it.html.startsWith('<li dir') ? 'right' : 'left'}:22px">`; open.push({ kind: it.kind, lvl: it.lvl }); }
    html += it.html;
  }
  while (open.length) close();
  return sanitizeHtml(html, true);  /* links kept: web and mail, and jumps to other slides */
}

/**
 * Pictures from a PowerPoint file made ready for the page: GIF, BMP, WebP and SVG become PNG, and a turned picture
 * is drawn turned, in a box that holds it turned, around the same middle. Returns how many could not be read.
 */
export async function picturesToPng(slides: DPage[], turns: Map<string, number>, crops = new Map<string, [number, number, number, number]>(), keepCharts = false): Promise<number> {
  let lost = 0;
  for (const p of slides) {
    const keep: typeof p.pics = [];
    for (const pic of p.pics) {
      const turn = turns.get(pic.id) ?? 0, crop = crops.get(pic.id);
      if (/^data:image\/(png|jpeg);base64,/.test(pic.src) && !turn && !crop) { keep.push(pic); continue; }
      try {
        const im = new Image(); im.src = pic.src; await im.decode();
        const a = (turn * Math.PI) / 180, cos = Math.abs(Math.cos(a)), sin = Math.abs(Math.sin(a));
        // drawn at the size it has on the slide (at most 2000 px a side), turned about its middle
        const k = Math.min(2, 2000 / Math.max(pic.w, pic.h, 1)), w = pic.w * k, h = pic.h * k;
        const W = Math.ceil(w * cos + h * sin), H = Math.ceil(w * sin + h * cos);
        const c = document.createElement('canvas'); c.width = Math.max(1, W); c.height = Math.max(1, H);
        const g = c.getContext('2d')!; g.translate(W / 2, H / 2); g.rotate(a);
        // a cropped picture: only the part kept (fractions cut from the left, top, right and bottom) fills the frame
        const [cl, ct, cr, cb] = crop ?? [0, 0, 0, 0], nw = im.naturalWidth, nh = im.naturalHeight;
        g.drawImage(im, cl * nw, ct * nh, Math.max(1, nw * (1 - cl - cr)), Math.max(1, nh * (1 - ct - cb)), -w / 2, -h / 2, w, h);
        const mx = pic.x + pic.w / 2, my = pic.y + pic.h / 2, bw = W / k, bh = H / k;
        const made = c.toDataURL('image/png');
        keep.push({ ...pic, src: made, x: mx - bw / 2, y: my - bh / 2, w: bw, h: bh });
        /* (a kind PowerPoint takes here as it is, PNG or JPEG: the others go out as the PNG made) */
        if (/^data:image\/(png|jpeg);base64,/.test(pic.src)) {
          const key = srcKey(made), had = madeFrom.get(key) ?? [];
          if (!had.some(o => o.src === pic.src && o.bw === bw && o.bh === bh && o.w === pic.w && o.h === pic.h)) madeFrom.set(key, [...had, { src: pic.src, crop, turn: turn || undefined, w: pic.w, h: pic.h, bw, bh }]);
        }
      } catch { lost++; }
    }
    p.pics = keep;
    /* a chart read as one that can be changed: its picture drawn as a PNG (what text boxes hold); one that cannot be
       drawn stays PowerPoint's own in the file */
    for (const f of [...p.frames]) {
      const m = f.src?.startsWith('ppt/charts/') ? /src="(data:image\/svg\+xml;base64,[^"]+)"/.exec(f.html) : null; if (!m) continue;
      try {
        const im = new Image(); im.src = m[1]; await im.decode();
        const k = Math.min(2, 2000 / Math.max(f.w, f.h, 1)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(f.w * k)); c.height = Math.max(1, Math.round(f.h * k));
        c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
        f.html = f.html.replace(m[1], () => c.toDataURL('image/png'));
      } catch {
        /* (its numbers are known: it stays, and is written as a chart; only its picture is missing) */
        if (keepCharts) continue;
        /* (PowerPoint's own stays in the file, unread: counted with the pictures that cannot be shown) */
        p.frames = p.frames.filter(x => x !== f); p.charts = p.charts?.filter(c => c !== f.src); lost++;
      }
    }
  }
  return lost;
}

/* how slides of a file come out written again as they are, page by page as saving writes them (saveas.ts pptBytes:
   PowerPoint's own charts, SmartArt and the master's shapes left to the file): what a changed slide's shapes are
   compared with when it is saved back (pptx-keep.ts) */
setOwnLook((original, parts) => {
  const { size, slides } = pptxToSlides(original, new Set(parts)), z = safeUnzip(original, { want: n => parts.includes(n) });
  const own = <T extends { id: string }>(l: T[]) => l.filter(q => !q.id.startsWith('LY') && !q.id.startsWith('KP'));
  const pages = slides.map(p => ({ ...p, covers: own(p.covers), pics: own(p.pics), frames: own(p.frames).filter(f => !(f.src?.startsWith('ppt/charts/') && p.charts?.includes(f.src) && p.frames.find(q => q.src === f.src) === f)), boxes: own(p.boxes), ink: own(p.ink) }));
  const above = pages.map(p => { let n = 1; for (const m of (p.slide && z[p.slide] ? strFromU8(z[p.slide]) : '').matchAll(/<(?:[\w-]+:)?cNvPr\b[^>]*\sid="(\d{1,10})"/g)) n = Math.max(n, Number(m[1])); return n; });
  const out = safeUnzip(slidesToPptx(pages, size, '', [], above));
  /* (what each relationship leads to, in the slide's own words: an address, a slide of the file, a picture's bytes) */
  const keyed = (i: number) => {
    const at = `ppt/slides/slide${i + 1}.xml`, rels = new Map([...strFromU8(out[`ppt/slides/_rels/slide${i + 1}.xml.rels`] ?? new Uint8Array()).matchAll(/<Relationship\b[^>]*>/g)].map(m => { const a = (n: string) => (new RegExp(`\\s${n}="([^"]*)"`).exec(m[0])?.[1] ?? '').replace(/&(?:amp|lt|gt|quot|apos|#39);/g, '_'); return [a('Id'), { to: a('Target'), type: a('Type'), out: a('TargetMode') === 'External' }] as const; }));
    return relKeyed(strFromU8(out[at]), id => {
      const r = rels.get(id); if (!r) return '';
      if (r.out) return r.to;
      return /\/slide$/.test(r.type) ? pages[Number(/slide(\d+)\.xml$/.exec(r.to)?.[1]) - 1]?.slide ?? '' : bytesKey(out[`ppt/${r.to.replace(/^\.\.\//, '')}`]);
    });
  };
  return new Map(pages.flatMap((p, i) => (p.slide && out[`ppt/slides/slide${i + 1}.xml`] ? [[p.slide, keyed(i)] as [string, string]] : [])));
});
