// A Word file saved back keeps its own paragraphs and tables, exactly as Word wrote them, wherever they were not
// changed here: their styles, borders, spacing, floating text boxes, bookmarks and links stay Word's own, and only
// what was edited is written new. When read, each such block is marked with its place in the original body and a
// fingerprint of how it looked (data-ox="index:fingerprint"); when saved, a block whose fingerprint still matches is
// put back from the original.

import { same as common } from './pairs';
import { answered } from './docx-forms';
import { listKeys } from './docx-lists';

/** A fingerprint of blocks as they look: tags, attributes (styles in a set order) and text, so the same content read
 *  again, or put through the editor, gives the same fingerprint. */
export function fingerprint(els: Element[]): string {
  let h = 0x811c9dc5;
  const add = (s: string) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } };
  const walk = (n: Node) => {
    /* (an editor may write a space at the edge of words as one that does not break; between two words, the two are not the same) */
    if (n.nodeType === 3) { add((n as Text).data.replace(/(?<![^\s\u00a0])\u00a0|\u00a0(?![^\s\u00a0])/g, ' ')); return; }
    if (n.nodeType !== 1) return;
    const e = n as Element;
    add(`<${e.tagName.toLowerCase()}`);
    for (const a of [...e.attributes].filter(a => a.name !== 'data-ox' && !(a.name === 'start' && e.hasAttribute('data-rs'))).sort((p, q) => p.name.localeCompare(q.name))) {
      const v = a.name === 'style' ? a.value.split(';').map(d => d.trim().replace(/\s*:\s*/, ':')).filter(Boolean).sort().join(';') : a.value;
      add(` ${a.name}=${v}`);
    }
    add('>');
    /* (a page number shows the page it was last on: not a change; nor is a contents, made again from the headings each time
       the document is laid out: whether those changed is seen when it is saved, see tocBack) */
    if (!e.hasAttribute('data-field') && !e.hasAttribute('data-toc')) for (const c of e.childNodes) walk(c);
    add(`</${e.tagName.toLowerCase()}>`);
  };
  for (const e of els) walk(e);
  return h.toString(36);
}

/** The body's HTML with each block made from a body part of the original (between <!--ox:i--> and <!--/ox-->) marked
 *  data-ox="i" (a section start between them is the editor's own and is not marked). */
export function markOriginal(html: string): string {
  if (!html.includes('<!--ox:')) return html;
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  let at: string | null = null;
  const groups = new Map<string, Element[]>();
  for (const n of [...d.body.childNodes]) {
    if (n.nodeType === 8) { const m = /^ox:(\d+(?:-\d+)?[SC]?)$/.exec((n as Comment).data); at = m ? m[1] : null; n.remove(); continue; }
    if (n.nodeType !== 1 || at === null) continue;
    const e = n as HTMLElement;
    if (e.dataset.sect) continue;
    (groups.get(at) ?? groups.set(at, []).get(at)!).push(e);
  }
  for (const [i, els] of groups) for (const e of els) e.setAttribute('data-ox', i);
  return d.body.innerHTML;
}

/** The marked blocks given their fingerprints (after the HTML is cleaned, so the fingerprint is of what is kept). */
export function fingerprintMarked(html: string): string {
  if (!html.includes('data-ox=')) return html;
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const groups = new Map<string, Element[]>(), kind = new Map<string, string>();
  for (const e of [...d.body.children]) { const [, i, k] = /^(\d+(?:-\d+)?)([SC]?)/.exec(e.getAttribute('data-ox') ?? '') ?? []; if (k) kind.set(i, k); if (i !== undefined) (groups.get(i) ?? groups.set(i, []).get(i)!).push(e); }
  for (const [i, els] of groups) { const f = `${i}:${kind.get(i) ?? ''}${fingerprint(els)}`; for (const e of els) e.setAttribute('data-ox', f); }
  return d.body.innerHTML;
}

/** The original blocks a marker names: one ("4") or a run of them ("4-7", a list). */
export const parasIn = (xml: string): string[] => spans(xml, 'w:p').map(s => xml.slice(s.at, s.end));
export function blocksOf(blocks: string[], at: string): string | undefined {
  const [a, b = a] = at.split('-').map(Number);
  if (!(a >= 0 && b >= a && b < blocks.length)) return undefined;
  return blocks.slice(a, b + 1).join('');
}

/** The blocks of a body (top-level elements, each whole) in order, as Word wrote them: the original's parts by the index
 *  the reader marked them with. */
export function bodyBlocks(documentXml: string): string[] {
  const b = /<w:body\b[^>]*>([\s\S]*)<\/w:body>/.exec(documentXml);
  return b ? childrenOf(b[1]) : [];
}

/** Whether the paragraph that ends each section (in order, the last section aside) has words or pictures of its own. */
export const endsInWords = (blocks: string[]): boolean[] => blocks.filter(b => nameOf(b) === 'w:p' && kid(kid(b, 'w:pPr'), 'w:sectPr')).map(b => /<w:(?:t|drawing|pict|object|sym)\b/.test(b));
/** A section's end written as an empty paragraph of its own (marked PBE), put into the paragraph before it where Word had
 *  it in a paragraph with words: an empty line more could start a page of its own. */
export function sectionEnds(documentXml: string, words: boolean[]): string {
  if (!documentXml.includes('<!--PBE-->')) return documentXml;
  const b = /(<w:body\b[^>]*>)([\s\S]*)(<\/w:body>)/.exec(documentXml); if (!b) return documentXml.replace(/<!--PBE-->/g, '');
  const out: string[] = [];
  for (const k of childrenOf(b[2])) {
    const last = out[out.length - 1], i = /^<w:p><!--PBE-->[\s\S]*?<!--PBS:(\d+)-->/.exec(k)?.[1];
    if (i === undefined || !words[Number(i)] || !last || nameOf(last) !== 'w:p' || kid(kid(last, 'w:pPr'), 'w:sectPr')) { out.push(k.replace('<!--PBE-->', '')); continue; }
    const pr = kid(last, 'w:pPr') ?? '<w:pPr/>', sect = kid(kid(k, 'w:pPr'), 'w:sectPr')!, mine = kidsOf(pr), at = mine.findIndex(x => nameOf(x) === 'w:pPrChange');
    mine.splice(at < 0 ? mine.length : at, 0, sect);
    out[out.length - 1] = make(last, [make(pr, mine), ...kidsOf(last).filter(x => nameOf(x) !== 'w:pPr')]);
  }
  return `${documentXml.slice(0, b.index)}${b[1]}${out.join('')}${b[3]}${documentXml.slice(b.index + b[0].length)}`;
}

/** The top-level elements of some XML (each whole, nested ones of the same name included), in order. */
export function childrenOf(inner: string): string[] {
  const kids: string[] = [];
  for (let k = 0; k < inner.length;) {
    /* (comments and processing instructions between blocks are not blocks: the reader does not count them) */
    const m = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<([\w-]+:)?([\w-]+)\b[^>]*?(\/?)>/g; m.lastIndex = k; const s0 = m.exec(inner); if (!s0) break;
    if (!s0[2]) { k = m.lastIndex; continue; }
    const name = `${s0[1] ?? ''}${s0[2]}`;
    if (s0[3]) { kids.push(inner.slice(s0.index, m.lastIndex)); k = m.lastIndex; continue; }
    let depth = 1; const re = new RegExp(`<(/?)${name.replace(/[-:]/g, c => `\\${c}`)}\\b[^>]*?(/?)>`, 'g'); re.lastIndex = m.lastIndex;
    let end = inner.length;
    for (let t = re.exec(inner); t; t = re.exec(inner)) { if (t[2]) continue; depth += t[1] ? -1 : 1; if (!depth) { end = re.lastIndex; break; } }
    kids.push(inner.slice(s0.index, end)); k = end;
  }
  return kids;
}

/* an element's name, its children, and putting it back together */
const nameOf = (el: string) => /^<([\w-]+:[\w-]+)/.exec(el)?.[1] ?? '';
const open = (el: string) => /^<[^>]*>/.exec(el)![0];
const inside = (el: string) => (/\/>$/.test(open(el)) ? '' : el.slice(open(el).length, el.lastIndexOf('</')));
const kidsOf = (el: string) => childrenOf(inside(el));
const make = (el: string, kids: string[]) => { const o = open(el).replace(/\s*\/>$/, '>'); return `${o}${kids.join('')}</${nameOf(el)}>`; };
const kid = (el: string | undefined, name: string) => (el ? kidsOf(el).find(k => nameOf(k) === name) : undefined);

/** A properties element with some children replaced: each named one taken from `from` (or dropped when it has none),
 *  in the schema's order. */
function withKids(base: string, from: string | undefined, names: string[], order: string[]): string {
  const keep = kidsOf(base).filter(k => !names.includes(nameOf(k)));
  for (const n of names) { const k = kid(from, n); if (k) keep.push(k); }
  const at = (k: string) => { const i = order.indexOf(nameOf(k)); return i < 0 ? order.length : i; };
  return make(base, keep.map((k, i) => [k, i] as const).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map(([k]) => k));
}

/* Word's Table Style Options (tblLook): each by its own attribute, or by its bit in the older w:val */
const LOOK = { firstRow: 0x20, lastRow: 0x40, firstColumn: 0x80, lastColumn: 0x100, noHBand: 0x200, noVBand: 0x400 } as const;
export type TableLook = Record<keyof typeof LOOK, boolean>;
/** The options a tblLook sets: an attribute wins over the w:val bits, as in Word. */
export function lookOf(get: (name: string) => string | null): TableLook {
  const bits = parseInt(get('val') ?? '', 16) || 0;
  return Object.fromEntries((Object.keys(LOOK) as (keyof typeof LOOK)[]).map(k => { const v = get(k); return [k, v === null ? !!(bits & LOOK[k]) : /^(1|true|on)$/i.test(v)]; })) as TableLook;
}
/** A tblLook with these options, written both ways (Word 2007 reads only w:val). */
export const lookXml = (l: TableLook) => `<w:tblLook w:val="${(Object.keys(LOOK) as (keyof typeof LOOK)[]).reduce((n, k) => n | (l[k] ? LOOK[k] : 0), 0).toString(16).toUpperCase().padStart(4, '0')}"${(Object.keys(LOOK) as (keyof typeof LOOK)[]).map(k => ` w:${k}="${l[k] ? 1 : 0}"`).join('')}/>`;
/* the options of a tblLook as text */
const lookIn = (xml: string) => lookOf(n => new RegExp(`\\bw:${n}="([^"]*)"`).exec(xml)?.[1] ?? null);

const TBLPR = ['w:tblStyle', 'w:tblpPr', 'w:tblOverlap', 'w:bidiVisual', 'w:tblStyleRowBandSize', 'w:tblStyleColBandSize', 'w:tblW', 'w:jc', 'w:tblCellSpacing', 'w:tblInd', 'w:tblBorders', 'w:shd', 'w:tblLayout', 'w:tblCellMar', 'w:tblLook', 'w:tblCaption', 'w:tblDescription', 'w:tblPrChange'];
const TRPR = ['w:cnfStyle', 'w:divId', 'w:gridBefore', 'w:gridAfter', 'w:wBefore', 'w:wAfter', 'w:cantSplit', 'w:trHeight', 'w:tblHeader', 'w:tblCellSpacing', 'w:jc', 'w:hidden', 'w:ins', 'w:del', 'w:trPrChange'];
const TCPR = ['w:cnfStyle', 'w:tcW', 'w:gridSpan', 'w:hMerge', 'w:vMerge', 'w:tcBorders', 'w:shd', 'w:noWrap', 'w:tcMar', 'w:textDirection', 'w:tcFitText', 'w:vAlign', 'w:hideMark', 'w:headers', 'w:cellIns', 'w:cellDel', 'w:cellMerge', 'w:tcPrChange'];

/* a cell's sides as the editor shows them (none, or a colour) and its fill: what the reader takes from the file; the
   editor's own light grid (8E95A1, on every cell read without borders of its own) counts as none */
const GRID = '8E95A1';
const sides = (tcPr: string | undefined) => {
  const b = kid(tcPr, 'w:tcBorders');
  return ['top', 'right', 'bottom', 'left'].map(sd => {
    const e = kid(b, `w:${sd}`) ?? kid(b, `w:${sd === 'left' ? 'start' : sd === 'right' ? 'end' : ''}`);
    const v = e && /\bw:val="([^"]*)"/.exec(open(e))?.[1], c = (e && /\bw:color="([0-9A-Fa-f]{6})"/.exec(open(e))?.[1] || '000000').toUpperCase();
    return !e || !v || /^(nil|none)$/.test(v) || c === GRID ? 'none' : c;
  }).join(',');
};
const onlyGrid = (tcPr: string) => { const b = kid(tcPr, 'w:tcBorders'); return !!b && kidsOf(b).length > 0 && kidsOf(b).every(e => /\bw:val="single"/.test(e) && new RegExp(`w:color="${GRID}"`, 'i').test(e)); };
const fill = (pr: string | undefined) => { const e = kid(pr, 'w:shd'), f = e && /\bw:fill="([0-9A-Fa-f]{6})"/.exec(open(e))?.[1]; return f ? f.toUpperCase() : ''; };
const shape = (tr: string) => kidsOf(tr).filter(k => nameOf(k) === 'w:tc').map(tc => { const pr = kid(tc, 'w:tcPr'); return `${/w:val="(\d+)"/.exec(kid(pr, 'w:gridSpan') ?? '')?.[1] ?? 1}${kid(pr, 'w:vMerge') ? (/restart/.test(kid(pr, 'w:vMerge')!) ? 'r' : 'c') : ''}`; }).join(' ');
/* a row's text, the same however it was escaped */
/* a character reference that names no character (past U+10FFFF, half a surrogate pair) stays as written */
export const refChar = (n: number, as: string) => (Number.isInteger(n) && n > 0 && n <= 0x10ffff && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : as);
const textOf = (el: string) => [...el.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g)].map(m => m[1]).join('').replace(/&(lt|gt|amp|quot|apos|#(\d+)|#x([0-9a-f]+));/gi, (_m, n: string, d?: string, h?: string) => (d ? refChar(+d, _m) : h ? refChar(parseInt(h, 16), _m) : ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" } as Record<string, string>)[n.toLowerCase()])).replace(/\s+/g, ' ').trim();
/* the original's rows in order, those inside a content control or custom XML too (as the reader shows them) */
const rowsOf = (el: string): string[] => kidsOf(el).flatMap(k => (nameOf(k) === 'w:tr' ? [k] : nameOf(k) === 'w:sdt' ? rowsOf(kid(k, 'w:sdtContent') ?? '<w:x/>') : nameOf(k) === 'w:customXml' ? rowsOf(k) : []));

/* whether a table fits its contents (as the reader takes it) */
const autoOf = (pr: string) => { const lay = /\bw:type="(\w+)"/.exec(kid(pr, 'w:tblLayout') ?? '')?.[1]; return lay === 'autofit' || (!lay && /\bw:type="auto"/.test(kid(pr, 'w:tblW') ?? '')); };

/** Which original row each row written here is (or none): rows the same in text and cells are paired in order; between
 *  two such pairs, rows changed here are paired by place only when as many are on each side (a row added or taken
 *  away there leaves them unpaired, so no row's settings land on another). */
function pairRows(fresh: string[], orig: string[]): (number | undefined)[] {
  const fk = fresh.map(r => `${shape(r)}|${textOf(r)}`), ok = orig.map(r => `${shape(r)}|${textOf(r)}`);
  const n = fk.length, m = ok.length, pair: (number | undefined)[] = new Array(n).fill(undefined);
  if (n * m > 4_000_000) { if (n === m) for (let i = 0; i < n; i++) if (shape(fresh[i]) === shape(orig[i])) pair[i] = i; return pair; }
  /* the longest run of rows the same on both sides, in order */
  const L = new Uint32Array((n + 1) * (m + 1)), at = (i: number, j: number) => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[at(i, j)] = fk[i] === ok[j] ? L[at(i + 1, j + 1)] + 1 : Math.max(L[at(i + 1, j)], L[at(i, j + 1)]);
  const anchors: [number, number][] = [];
  for (let i = 0, j = 0; i < n && j < m;) { if (fk[i] === ok[j]) { anchors.push([i, j]); i++; j++; } else if (L[at(i + 1, j)] >= L[at(i, j + 1)]) i++; else j++; }
  let pi = 0, pj = 0;
  for (const [ai, aj] of [...anchors, [n, m] as [number, number]]) {
    if (ai - pi === aj - pj) for (let k = 0; k < ai - pi; k++) if (shape(fresh[pi + k]) === shape(orig[pj + k])) pair[pi + k] = pj + k;
    if (ai < n) pair[ai] = aj;
    pi = ai + 1; pj = aj + 1;
  }
  return pair;
}

/** A table written new here, with the original's own look laid back on it: the table's borders, margins, indent and
 *  alignment; each row's settings and each cell's borders, fill, margins and alignment where the row is still the
 *  same row and the editor shows the same. What was changed here (width, fitting, style, heading rows, heights, a
 *  cell's borders or fill) stays as written; the editor's light grid on cells is left to the table's own borders. */
export function restoreTable(fresh: string, orig: string | undefined, same: Pics = NO_PICS, depth = 0): string {
  /* (tables nested past 100 deep are written as made: going on would run out of stack) */
  if (!orig || nameOf(orig) !== 'w:tbl' || nameOf(fresh) !== 'w:tbl' || depth > 100) return fresh;
  const fk = kidsOf(fresh), ok = kidsOf(orig);
  const oPr = ok.find(k => nameOf(k) === 'w:tblPr'), oRows = rowsOf(orig), fRows = fk.filter(k => nameOf(k) === 'w:tr');
  const pair = pairRows(fRows, oRows);
  const oGrid = ok.find(x => nameOf(x) === 'w:tblGrid'), fGrid = fk.find(x => nameOf(x) === 'w:tblGrid');
  const cols = (g?: string) => (g ? kidsOf(g).map(c => Number(/\bw:w="(\d+)"/.exec(c)?.[1] ?? NaN)) : []), oc = cols(oGrid), fc = cols(fGrid);
  /* (a table fitted to its contents, as it was: Word works its columns out; the file's own are kept) */
  const fPr = fk.find(x => nameOf(x) === 'w:tblPr'), fitted = !!oPr && !!fPr && autoOf(oPr) && autoOf(fPr);
  /* (written here over the whole width of the text: the table's own width is kept, so its columns are shares of that) */
  const sum = (l: number[]) => l.reduce((a, b) => a + b, 0), ratio = !!oPr && !!fPr && autoOf(oPr) === autoOf(fPr) && sum(oc) > 0 && sum(fc) > 0 ? sum(oc) / sum(fc) : 1;
  const sameGrid = !!oGrid && oc.length > 0 && oc.length === fc.length && (fitted || oc.every((w, i) => Math.abs(w - fc[i] * ratio) <= Math.max(60, w * 0.06)));
  const scaled = (x: string) => (ratio === 1 || Math.abs(ratio - 1) < 0.01 ? x : x.replace(/^(<w:(?:gridCol|tcW)\b[^>]*?\sw:w=")(\d+)(")/, (_m, a: string, n: string, b: string) => `${a}${Math.round(Number(n) * ratio)}${b}`));
  /* (a cell's grid that is only the editor's: left to the table) */
  const noGrid = (tc: string) => { const pr = kid(tc, 'w:tcPr'); return pr && onlyGrid(pr) ? make(tc, kidsOf(tc).map(y => (y === pr ? make(pr, kidsOf(pr).filter(z => nameOf(z) !== 'w:tcBorders')) : y))) : tc; };
  let r = 0;
  if (ratio !== 1 && !sameGrid) for (let i = 0; i < fk.length; i++) if (nameOf(fk[i]) === 'w:tr') fk[i] = make(fk[i], kidsOf(fk[i]).map(tc => (nameOf(tc) === 'w:tc' ? make(tc, kidsOf(tc).map(p => (nameOf(p) === 'w:tcPr' ? make(p, kidsOf(p).map(scaled)) : p))) : tc)));
  const out = fk.map(k => {
    if (nameOf(k) === 'w:tblPr') {
      if (!oPr) return k;
      /* (its width and fitting as Word wrote them, unless fitting to contents was turned on or off here) */
      /* (another style chosen here: the table's own borders and fill go with the old one) */
      const styleOf = (pr: string) => /\bw:val="([^"]*)"/.exec(kid(pr, 'w:tblStyle') ?? '')?.[1] ?? '';
      /* (the heading row and banding as set here, Word's other style options as it wrote them) */
      const oLook = kid(oPr, 'w:tblLook'), fLook = kid(k, 'w:tblLook');
      const look = fLook && oLook ? lookXml({ ...lookIn(oLook), firstRow: lookIn(fLook).firstRow, noHBand: lookIn(fLook).noHBand }) : fLook;
      const kk = look && look !== fLook ? k.replace(fLook!, () => look) : k;
      return withKids(oPr, kk, [...(autoOf(oPr) === autoOf(k) ? ['w:tblStyle'] : ['w:tblStyle', 'w:tblW', 'w:tblLayout']), ...(styleOf(oPr) === styleOf(k) ? [] : ['w:tblBorders', 'w:shd']), ...(look ? ['w:tblLook'] : [])], TBLPR);
    }
    /* the columns as Word wrote them while they are as many and about as wide (no more than rounding apart) */
    if (nameOf(k) === 'w:tblGrid') return sameGrid ? oGrid! : make(k, kidsOf(k).map(scaled));
    if (nameOf(k) !== 'w:tr') return k;
    const pj = pair[r++], o = pj === undefined ? undefined : oRows[pj];
    const oTrPr = o && kid(o, 'w:trPr');
    /* (a row not paired, or one with cells left out at its sides, is as written) */
    if (!o || (oTrPr && /<w:grid(Before|After)\b/.test(oTrPr))) return make(k, kidsOf(k).map(x => (nameOf(x) === 'w:tc' ? noGrid(x) : x)));
    const oCells = kidsOf(o).filter(x => nameOf(x) === 'w:tc'), oEx = kid(o, 'w:tblPrEx');
    let c = 0, rowKids = kidsOf(k);
    if (oTrPr) { const f = kid(k, 'w:trPr'); const pr = withKids(oTrPr, f ?? '<w:trPr/>', ['w:trHeight', 'w:tblHeader', 'w:ins', 'w:del'], TRPR); rowKids = f ? rowKids.map(x => (x === f ? pr : x)) : [pr, ...rowKids]; }
    if (oEx && !kid(k, 'w:tblPrEx')) rowKids = [oEx, ...rowKids];
    rowKids = rowKids.map(x => {
      if (nameOf(x) !== 'w:tc') return x;
      const oc = oCells[c++], fPr = kid(x, 'w:tcPr'), oPr2 = kid(oc, 'w:tcPr');
      if (!oc) return noGrid(x);
      /* the cell's borders and fill as Word wrote them while they show the same; its margins and alignment always */
      const take = ['w:cnfStyle', 'w:noWrap', 'w:tcMar', 'w:textDirection', 'w:tcFitText', 'w:vAlign', 'w:hideMark'];
      if (sameGrid) take.push('w:tcW');
      if (sides(oPr2) === sides(fPr)) take.push('w:tcBorders');
      if (fill(oPr2) === fill(fPr)) take.push('w:shd');
      const pr = fPr ? withKids(fPr, oPr2 ?? '<w:tcPr/>', take, TCPR) : '';
      /* (a table in the cell gets its own look back too) */
      const inner = kidsOf(oc).find(y => nameOf(y) === 'w:tbl'), t = kidsOf(x).find(y => nameOf(y) === 'w:tbl');
      let body = kidsOf(x).filter(y => y !== fPr).map(y => (y === t ? restoreTable(y, inner, same, depth + 1) : y)).join('');
      /* (a paragraph in the cell holding floating boxes or pictures: they stay floating, as in the body; hidden text goes
         back where it was, as in the body) */
      const oParas = kidsOf(oc).filter(y => nameOf(y) === 'w:p');
      body = inlines(body, oParas, same);
      if (oParas.some(y => /<w:txbxContent\b|<w:drawing\b|<w:pict\b|<w:object\b|<mc:AlternateContent\b|<w14:contentPart\b|<w:vanish\b/.test(y))) body = floatBack(body, joinParas(oParas), same);
      return noGrid(make(x, [...(pr ? [pr] : []), ...childrenOf(body)]));
    });
    return make(k, rowKids);
  });
  return make(fresh, out);
}

/* a content control's settings for holding this many blocks (nothing when it cannot): rich text holds anything; plain
   text, a date, a list or a check box one paragraph; a repeating section is filled item by item (below) */
function canHold(pr: string, blocks: number): string | undefined {
  const kinds = kidsOf(pr).map(nameOf);
  if (kinds.some(n => /^w15:(repeatingSection|repeatingSectionItem)$/.test(n))) return undefined;
  if (blocks === 1 || !kinds.some(n => ONE_LINE.test(n) || /^w:(picture|equation|citation|bibliography)$/.test(n))) return pr;
  /* a second paragraph typed in a field of one line: the field stays, with its title and tag, as one that holds any text */
  return kinds.some(n => ONE_LINE.test(n)) ? make(pr, kidsOf(pr).filter(k => !ONE_LINE.test(nameOf(k)))) : undefined;
}
const ONE_LINE = /^(w:text|w:date|w:dropDownList|w:comboBox|w14:checkbox)$/;

/** A kept content control with blocks added here at its end or start put inside it (nothing when it cannot hold them,
 *  or the block is no content control: then they stay beside it). */
export function addInto(orig: string | undefined, extra: string, atEnd: boolean): string | undefined {
  if (!orig || nameOf(orig) !== 'w:sdt') return undefined;
  const pr = kid(orig, 'w:sdtPr'), content = kid(orig, 'w:sdtContent'), add = childrenOf(extra);
  if (!pr || !content || !add.length || !add.every(k => /^w:(p|tbl)$/.test(nameOf(k)))) return undefined;
  const now = kidsOf(content), held = canHold(pr, now.length + add.length); if (!held) return undefined;
  const all = atEnd ? [...now, ...add] : [...add, ...now];
  return make(orig, kidsOf(orig).map(k => (k === content ? make(content, all) : k === pr ? held : k)));
}

/** A block written new here, with what held it in the file laid back around it: a content control's settings (its
 *  link to stored data dropped, so what was typed here stays), a table's own look. */
export function around(made: string, orig: string | undefined, same: Pics = NO_PICS): string {
  if (!orig) return made;
  const kids = childrenOf(made);
  const firstTbl = (xs: string[]) => xs.findIndex(k => nameOf(k) === 'w:tbl');
  if (nameOf(orig) === 'w:tbl') { const t = firstTbl(kids); return kids.map((k, i) => (i === t ? restoreTable(k, orig, same) : k)).join(''); }
  if (nameOf(orig) === 'w:p') return sectBack(columnsBack(marksBack(paraBack(floatBack(inlines(made, [orig], same), orig, same), orig), orig), orig), orig);
  /* (custom XML round blocks: its element and settings round them again) */
  if (nameOf(orig) === 'w:customXml') { const set = kid(orig, 'w:customXmlPr'); return kids.length ? make(orig, [...(set ? [set] : []), ...kids]) : made; }
  if (nameOf(orig) !== 'w:sdt') return made;
  const pr = kid(orig, 'w:sdtPr'), end = kid(orig, 'w:sdtEndPr'), content = kid(orig, 'w:sdtContent');
  if (!pr || !kids.length || !kids.every(k => /^w:(p|tbl)$/.test(nameOf(k)))) return made;
  /* a repeating section: its items round their blocks again; as many blocks as it had go to the items they were in, any
     other number into one item */
  const items = content && kidsOf(pr).some(k => nameOf(k) === 'w15:repeatingSection') ? kidsOf(content) : [];
  if (items.length && items.every(k => nameOf(k) === 'w:sdt' && kid(k, 'w:sdtContent'))) {
    const had = items.map(k => kidsOf(kid(k, 'w:sdtContent')!).length), one = had.reduce((a, b) => a + b, 0) !== kids.length;
    let at = 0;
    const filled = (one ? items.slice(0, 1) : items).map((k, i) => { const mine = one ? kids : kids.slice(at, at += had[i]), c = kid(k, 'w:sdtContent')!; return make(k, kidsOf(k).map(y => (y === c ? make(c, mine) : y))); });
    return make(orig, kidsOf(orig).map(y => (y === content ? make(content, filled) : y)));
  }
  /* only a control that can hold what it now holds (see canHold); else its contents as they are */
  const held = canHold(pr, kids.length); if (!held) return made;
  /* (a date, a choice or a box answered here: the value behind it too, see docx-forms.ts) */
  const pr2 = answered(held, plainText(kids.join('')), plainText(content ?? ''));
  /* a table in it keeps its look too; the empty paragraph after a last table goes after the control */
  const oTbl = content ? kidsOf(content).find(k => nameOf(k) === 'w:tbl') : undefined, t = firstTbl(kids);
  const own = content ? kidsOf(content).filter(k => nameOf(k) === 'w:p') : [];
  let inner = childrenOf(inlines(kids.join(''), own, same)).map((k, i) => (i === t ? restoreTable(k, oTbl, same) : k)), after = '';
  if (inner.length > 1 && inner[inner.length - 1] === '<w:p/>' && nameOf(inner[inner.length - 2]) === 'w:tbl') { after = '<w:p/>'; inner = inner.slice(0, -1); }
  return `<w:sdt>${pr2}${end ?? ''}<w:sdtContent>${inner.join('')}</w:sdtContent></w:sdt>${after}`;
}

/** Word's own blocks with the numbers their notes and comments have now (`map`, as htmlToDocx says them), and each page
 *  break marked: with the block it ends (it starts the block after it on a new page), or 'own' when it starts the
 *  paragraph's own words on one (written here as "page break before"). */
export function marksNow(blocks: string[], map: string): void {
  const to = new Map([...map.matchAll(/<w:(\w+)Reference w:was="([^"]*)" w:id="([^"]*)"\/>/g)].map(m => [`${m[1]}${m[2]}`, m[3]]));
  blocks.forEach((b, i) => {
    let x = b;
    if (/<w:(?:footnoteReference|endnoteReference|comment\w+)\b/.test(x)) x = x.replace(/(<w:(footnote|endnote|comment)(?:Reference|RangeStart|RangeEnd)\b[^>]*?\bw:id=")([^"]*)"/g, (m, a: string, k: string, id: string) => (to.has(k + id) ? `${a}${to.get(k + id)}"` : m));
    if (/^<w:p\b/.test(x) && /<w:br\b[^>]*w:type="page"/.test(x)) x = x.replace(/<w:br\b(?=[^>]*w:type="page")/g, (m, at: number, all: string) => `${m} w:pbr="${plainText(all.slice(0, at)).trim() && !plainText(all.slice(at)).trim() ? i : 'own'}"`);
    blocks[i] = x;
  });
}
/** A paragraph with page breaks among its words as the paragraphs Write shows it as, one from each break on. */
export function atBreaks(p: string): string[] {
  if (!/\sw:pbr="own"/.test(p)) return [p];
  const pr = kid(p, 'w:pPr'), parts: string[][] = [[]];
  for (const k of kidsOf(p)) {
    if (k === pr) continue;
    if (nameOf(k) !== 'w:r' || !/\sw:pbr="own"/.test(k)) { parts[parts.length - 1].push(k); continue; }
    const rp = kid(k, 'w:rPr'); let run: string[] = [];
    const end = () => { if (run.length) parts[parts.length - 1].push(make(k, [...(rp ? [rp] : []), ...run])); run = []; };
    for (const c of kidsOf(k)) {
      if (c === rp) continue;
      if (/\sw:pbr="own"/.test(c) && plainText([...parts[parts.length - 1], make(k, run)].join('')).trim()) { end(); parts.push([]); } else run.push(c);
    }
    end();
  }
  return parts.length < 2 ? [p] : parts.map(l => make(p, [...(pr ? [pr] : []), ...l]));
}
/** The note marks of some XML in order, and its comment marks: the same in two when neither lost, gained or moved one. */
export const marksIn = (x: string): string => {
  const all = [...x.matchAll(/<w:(footnoteReference|endnoteReference|commentRangeStart|commentRangeEnd|commentReference)\b[^>]*?\bw:id="([^"]*)"/g)].map(m => `${m[1]}${m[2]}`);
  return [...all.filter(m => /note/.test(m)), ...all.filter(m => !/note/.test(m)).sort()].join();
};
/** Notes with a mark of their own ("*") keep it: `blocks`, Word's own with the numbers their notes have now. */
export function ownMarks(xml: string, blocks: string[]): string {
  const own = new Map<string, string>();
  for (const b of blocks) if (b.includes('customMarkFollows')) for (const m of b.matchAll(/<w:(footnote|endnote)Reference\b(?=[^>]*\sw:customMarkFollows="(?:1|true|on)")[^>]*?\bw:id="([^"]*)"[^>]*>((?:(?!<\/w:r>)[\s\S])*)/g)) own.set(m[1] + m[2], plainText(m[3]).trim());
  if (!own.size) return xml;
  return xml.replace(/<w:(footnote|endnote)Reference\b(?![^>]*customMarkFollows)([^>]*?\bw:id="([^"]*)"[^>]*>)/g, (m, k: string, rest: string, id: string, at: number) => {
    const mark = own.get(k + id); if (mark === undefined) return m;
    /* (only while the mark still follows it) */
    const next = plainText(xml.slice(at, xml.indexOf('</w:p>', at))).trimStart();
    return next && next.startsWith(mark) ? `<w:${k}Reference w:customMarkFollows="1"${rest}` : m;
  });
}
/** A block a page break before it starts, marked so (see breaksBack): its own "page break before", written here, goes. */
export const afterBreak = (x: string, written: boolean): string => {
  if (written && !/<w:pageBreakBefore\/>/.test(x)) return x;
  return (written ? x.replace('<w:pageBreakBefore/>', '') : x).replace(/<w:p(?=[\s>/])/, '<w:p w:pbn="1"');
};
/** Page breaks once each: a break Word kept at the end of a paragraph stays while the block after it is still the one it
 *  starts; else it goes, and a block that still starts a page gets "page break before". `other`: blocks still here that a
 *  break before them could not be shown on (a list): it stays. */
export function breaksBack(documentXml: string, other: Set<number>): string {
  if (!/\sw:pb[rn]="/.test(documentXml)) return documentXml;
  const b = /(<w:body\b[^>]*>)([\s\S]*)(<\/w:body>)/.exec(documentXml); if (!b) return documentXml;
  const kids = childrenOf(b[2]);
  for (let i = 0; i < kids.length; i++) {
    const at = /\sw:pbr="(\d+)"/.exec(kids[i])?.[1]; if (at === undefined) continue;
    let j = i + 1; while (/^<w:(?:bookmarkStart|bookmarkEnd|altChunk)\b/.test(kids[j] ?? '')) j++;
    const next = kids[j];
    if (!next || nameOf(next) === 'w:sectPr') continue;
    if (/\sw:pbn="1"/.test(next)) kids[j] = next.replace(/\sw:pbn="1"/, '');
    else if (!other.has(Number(at) + 1) && !/^<w:p\b[^>]*>\s*<w:pPr\b(?:(?!<\/w:pPr>)[\s\S])*<w:numPr>/.test(next)) kids[i] = kids[i].replace(/<w:br\b[^>]*\sw:pbr="\d+"[^>]*\/>/g, '');
  }
  const out = kids.join('').replace(/<w:p w:pbn="1"([^>]*?)(\/?)>(<w:pPr(?:\s*\/>|>))?/g, (_m, a: string, end: string, pr?: string) => {
    if (end) return `<w:p${a}><w:pPr><w:pageBreakBefore/></w:pPr></w:p>`;
    if (!pr || /\/>$/.test(pr)) return `<w:p${a}><w:pPr><w:pageBreakBefore/></w:pPr>`;
    return `<w:p${a}><w:pPr><w:pbHere/>`;
  }).replace(/<w:pPr><w:pbHere\/>((?:<w:(?:pStyle|keepNext|keepLines)\b[^>]*\/>)*)/g, '<w:pPr>$1<w:pageBreakBefore/>').replace(/\sw:pbr="\w+"/g, '');
  return `${documentXml.slice(0, b.index)}${b[1]}${out}${b[3]}${documentXml.slice(b.index + b[0].length)}`;
}

/* paragraphs written here with what was not changed in each as Word wrote it, paired in order when there are as many (a
   paragraph split in two: the first part) */
const openFields = (x: string) => (x.match(/\bw:fldCharType="begin"/g)?.length ?? 0) - (x.match(/\bw:fldCharType="end"/g)?.length ?? 0);
function inlines(made: string, orig: string[], pics: Pics): string {
  if (!pics.inline) return made;
  const kids = childrenOf(made), ps = kids.filter(k => nameOf(k) === 'w:p' && !isBoxPara(k)); let i = 0;
  if (orig.length === 1 && ps.length > 1) { const parts = atBreaks(orig[0]); if (parts.length === ps.length) orig = parts; }
  if (orig.length !== 1 && ps.length !== orig.length) return made;
  const out = kids.map(k => { if (!ps.includes(k)) return k; const o = orig[i++]; return o ? pics.inline!(k, o) : k; }).join('');
  /* (a field over several paragraphs, a table of contents, begins in one and ends in another: with only one of the two
     Word's own, everything after it would be in the field, so then all of them are as written here) */
  return orig.length > 1 && openFields(out) !== openFields(made) ? made : out;
}

const PPR = ['pStyle', 'keepNext', 'keepLines', 'pageBreakBefore', 'framePr', 'widowControl', 'numPr', 'suppressLineNumbers', 'pBdr', 'shd', 'tabs', 'suppressAutoHyphens', 'kinsoku', 'wordWrap', 'overflowPunct', 'topLinePunct', 'autoSpaceDE', 'autoSpaceDN', 'bidi', 'adjustRightInd', 'snapToGrid', 'spacing', 'ind', 'contextualSpacing', 'mirrorIndents', 'suppressOverlap', 'jc', 'textDirection', 'textAlignment', 'textboxTightWrap', 'outlineLvl', 'divId', 'cnfStyle', 'rPr', 'sectPr', 'pPrChange'].map(n => `w:${n}`);
/* a paragraph's settings Write neither shows nor changes */
const PPR_UNSEEN = ['keepNext', 'keepLines', 'framePr', 'widowControl', 'suppressLineNumbers', 'pBdr', 'shd', 'tabs', 'suppressAutoHyphens', 'kinsoku', 'wordWrap', 'overflowPunct', 'topLinePunct', 'autoSpaceDE', 'autoSpaceDN', 'adjustRightInd', 'snapToGrid', 'contextualSpacing', 'mirrorIndents', 'textAlignment'].map(n => `w:${n}`);
/** A paragraph changed here (or split in two) with those settings as the file had them: borders, shading, tab stops,
 *  keep with next, a drop cap's frame, exact line spacing, the right indent. */
function paraBack(made: string, orig: string): string {
  const was = kid(orig, 'w:pPr'); if (!was) return made;
  const val = (el: string | undefined, a: string) => (el ? new RegExp(`\\sw:${a}="([^"]*)"`).exec(open(el))?.[1] : undefined);
  const oSp = kid(was, 'w:spacing'), oInd = kid(was, 'w:ind'), rule = val(oSp, 'lineRule'), line = val(oSp, 'line'), right = val(oInd, 'right') ?? val(oInd, 'end');
  /* (the reader leaves exact spacing to Write's own style, so a style's usual spacing means it was not set here) */
  const usual = (v: string | undefined) => v === undefined || /^(240|276|312)$/.test(v);
  let first = true;
  return childrenOf(made).map(k => {
    if (nameOf(k) !== 'w:p' || isBoxPara(k)) return k;
    const pr = kid(k, 'w:pPr') ?? '<w:pPr></w:pPr>', have = kidsOf(pr).map(nameOf);
    const add = kidsOf(was).filter(c => PPR_UNSEEN.includes(nameOf(c)) && !have.includes(nameOf(c)) && (first || nameOf(c) !== 'w:framePr'));
    first = false;
    let own = kidsOf(pr);
    const put = (name: string, attrs: string) => { own = own.some(c => nameOf(c) === name) ? own.map(c => (nameOf(c) === name ? c.replace(/\s*\/>$/, () => `${attrs}/>`) : c)) : [...own, `<${name}${attrs}/>`]; };
    if (line && (rule === 'exact' || rule === 'atLeast') && usual(val(own.find(c => nameOf(c) === 'w:spacing'), 'line'))) { own = own.map(c => (nameOf(c) === 'w:spacing' ? c.replace(/\s+w:line(?:Rule)?="[^"]*"/g, '') : c)); put('w:spacing', ` w:line="${line}" w:lineRule="${rule}"`); }
    if (right && ['right', 'end'].every(a => val(own.find(c => nameOf(c) === 'w:ind'), a) === undefined)) put('w:ind', ` w:right="${right}"`);
    const all = [...own, ...add]; if (!all.length) return k;
    const at = (c: string) => { const i = PPR.indexOf(nameOf(c)); return i < 0 ? PPR.length : i; };
    const next = make(pr, all.map((c, i) => [c, i] as const).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map(([c]) => c));
    return make(k, [next, ...kidsOf(k).filter(c => nameOf(c) !== 'w:pPr')]);
  }).join('');
}

/** The file's own lists: which one a paragraph is in (by itself or through its style), and how a level is counted. */
export interface Numbers { of: (p: string) => { id: string; lvl: number; /** the level Write shows it on */ shown: number; np?: string; style: string } | undefined; kind: (id: string, lvl: number) => string | undefined; /** its lists' keys (docx-lists.ts) */ keys: Set<string> }
export function numbersOf(numbering: string, styles: string): Numbers {
  const val = (el: string | undefined, a = 'val') => (el ? new RegExp(`\\sw:${a}="([^"]*)"`).exec(open(el))?.[1] : undefined), root = (x: string) => childrenOf(x).find(k => /^<w:(numbering|styles)\b/.test(k));
  const list = root(numbering) ? kidsOf(root(numbering)!) : [], kindOf = (l: string) => { const f = val(kid(l, 'w:numFmt')) ?? 'decimal'; return /^(bullet|lowerLetter|upperLetter|lowerRoman|upperRoman)$/.test(f) ? f : 'decimal'; };
  const levels = (el: string) => new Map(kidsOf(el).filter(k => nameOf(k) === 'w:lvl').map(l => [Number(val(l, 'ilvl')), kindOf(l)]));
  const abs = new Map(list.filter(k => nameOf(k) === 'w:abstractNum').map(k => [val(k, 'abstractNumId'), levels(k)]));
  const nums = new Map(list.filter(k => nameOf(k) === 'w:num').map(k => { const l = new Map(abs.get(val(kid(k, 'w:abstractNumId'))) ?? []); for (const o of kidsOf(k).filter(q => nameOf(q) === 'w:lvlOverride')) for (const [i, f] of levels(o)) l.set(i, f); return [val(k, 'numId') ?? '', l] as const; }));
  const style = new Map(root(styles) ? kidsOf(root(styles)!).filter(k => nameOf(k) === 'w:style').map(k => [val(k, 'styleId') ?? '', { on: val(kid(k, 'w:basedOn')), np: kid(kid(k, 'w:pPr'), 'w:numPr'), name: (val(kid(k, 'w:name')) ?? '').toLowerCase() }] as const) : []);
  const byStyle = (id: string) => { const seen = new Set<string>(); for (let s: string | undefined = id; s && !seen.has(s); s = style.get(s)?.on) { seen.add(s); const n = style.get(s)?.np; if (n) return n; } return undefined; };
  return {
    of(p) {
      const pr = kid(p, 'w:pPr'), np = kid(pr, 'w:numPr'), st = val(kid(pr, 'w:pStyle')) ?? '', from = byStyle(st), id = val(kid(np, 'w:numId')) ?? val(kid(from, 'w:numId')); if (!(np || from) || !id || id === '0') return undefined;
      const lvl = Number(val(kid(np, 'w:ilvl')) ?? val(kid(from, 'w:ilvl')) ?? 0) || 0, deep = lvl ? 0 : Number(/^list (?:bullet|number) ([2-5])$/.exec(style.get(st)?.name ?? '')?.[1] ?? 1) - 1;
      return { id, lvl, shown: deep || lvl, ...(np ? { np } : {}), style: st };
    },
    kind: (id, lvl) => nums.get(id)?.get(lvl), keys: new Set(listKeys(numbering).values()),
  };
}
/** Numbered paragraphs written here (marked with their kind of number, w:pbf) back in the list they were in, so its numbers
 *  look and go on as the file has them; one added here joins the list it stands in. `alone`: only next to one that was in the
 *  file. The list is written as w:pbo, so it is not taken for one of the new file's. */
export function numbersBack(made: string, orig: string[], N: Numbers, alone = false): string {
  if (!/\sw:pbf="/.test(made)) return made;
  const mine = spans(made, 'w:p').map(s => ({ ...s, x: made.slice(s.at, s.end) })).flatMap(s => { const m = /<w:numPr><w:ilvl w:val="(\d+)"\/><w:numId w:val="(\d+)"(?: w:pbl="([^"]*)")? w:pbf="(\w+)"\/><\/w:numPr>/.exec(s.x); return m ? [{ ...s, lvl: Number(m[1]), id: m[2], list: m[3] && N.keys.has(m[3]) ? m[3].split('-')[0] : undefined, kind: m[4], np: m[0], words: plainText(s.x).trim() }] : []; });
  type Theirs = NonNullable<ReturnType<Numbers['of']>> & { words: string };
  const theirs: Theirs[] = orig.flatMap(p => { const n = N.of(p); return n ? [{ ...n, words: plainText(p).trim() }] : []; }); if (!theirs.length && !mine.some(m => m.list)) return made;
  const pair = new Map(common(mine.map(m => m.words), theirs.map(o => o.words)));
  /* (a list of the file is known by its mark; a new numbered one stays a list of its own, counting as it shows) */
  const fits = (m: (typeof mine)[number], o: Theirs) => m.list ? o.id === m.list && o.lvl === m.lvl : m.kind === 'bullet' && (m.lvl === o.shown ? N.kind(o.id, o.lvl) : N.kind(o.id, m.lvl)) === m.kind;
  let out = made;
  for (let i = mine.length - 1; i >= 0; i--) {
    const m = mine[i], own = pair.get(i); let o = own === undefined ? undefined : theirs[own]; if (m.list && o && !fits(m, o)) o = undefined;
    if (!o) for (let d = 1; d < mine.length && !o; d++) for (const k of [i - d, i + d]) { const at = pair.get(k); if (!o && at !== undefined && (!alone || !!m.list || mine[k].id === m.id) && fits(m, theirs[at])) o = theirs[at]; }
    if (!o && !alone) o = theirs.find(q => q.shown === m.lvl && fits(m, q)) ?? theirs.find(q => fits(m, q));
    if (!o && m.list) o = { id: m.list, lvl: m.lvl, shown: m.lvl, np: 'own', style: 'ListParagraph', words: '' };
    if (!o || !fits(m, o)) continue;
    /* (an item added here, or in Word's own List Paragraph, is in the style of the items of its level) */
    const own2 = /<w:pStyle w:val="([^"]*)"/.exec(m.x)?.[1] ?? '', as = m.list ? o.lvl : o.shown, like = own2 === 'ListParagraph' && m.lvl === as, st = like ? o.style : own2;
    if (like && st !== own2) m.x = m.x.replace('<w:pStyle w:val="ListParagraph"/>', () => (st ? `<w:pStyle w:val="${st}"/>` : ''));
    const put = m.lvl === as && !o.np && st === o.style ? `<w:numPr w:pbf="${m.lvl}:${m.kind}"/>` : `<w:numPr><w:ilvl w:val="${m.lvl === as ? o.lvl : m.lvl}"/><w:numId w:pbo="${o.id}" w:pbf="${m.kind}"/></w:numPr>`;
    out = out.slice(0, m.at) + m.x.replace(m.np, () => put) + out.slice(m.end);
  }
  return out;
}
/** The font words have that name none: the Normal style's, else the document's own. */
export function fontsOf(styles: string, theme: string): (pStyle: string, rStyle: string) => string[] {
  const val = (x: string | undefined, a: string) => (x ? new RegExp(`\\sw:${a}="([^"]*)"`).exec(open(x))?.[1] : undefined);
  const face = (k: string) => new RegExp(`<a:${k}Font>[\\s\\S]*?<a:latin\\b[^>]*?\\stypeface="([^"]*)"`).exec(theme)?.[1];
  const font = (rPr: string | undefined) => { const f = kid(rPr, 'w:rFonts'), th = val(f, 'asciiTheme') ?? val(f, 'hAnsiTheme'); return val(f, 'ascii') ?? val(f, 'hAnsi') ?? (th ? face(/^major/.test(th) ? 'major' : 'minor') : undefined); };
  const root = childrenOf(styles).find(k => nameOf(k) === 'w:styles'), kids = root ? kidsOf(root) : [], list = new Map(kids.filter(k => nameOf(k) === 'w:style').map(k => [val(k, 'styleId') ?? '', { x: k, on: val(kid(k, 'w:basedOn'), 'val'), name: (val(kid(k, 'w:name'), 'val') ?? '').toLowerCase(), first: val(k, 'default') === '1' }] as const));
  const plain = font(kid([...list.values()].find(s => s.first && val(s.x, 'type') === 'paragraph')?.x, 'w:rPr')) ?? font(kid(kid(kids.find(k => nameOf(k) === 'w:docDefaults'), 'w:rPrDefault'), 'w:rPr')) ?? face('minor'), said = new Map<string, string[]>();
  const first = (id: string) => { const seen = new Set<string>(); let mine = false; for (let s: string | undefined = id; s && !seen.has(s); s = list.get(s)?.on) { seen.add(s); const e = list.get(s); if (!e || e.first) break; mine ||= /^(heading \d|title|subtitle|quote|intense quote|caption|no spacing|toc )/.test(e.name); const f = font(kid(e.x, 'w:rPr')); if (f) return { f, mine }; } return { f: undefined, mine }; };
  /* (a heading's own font is not shown in Write, which shows it in the document's) */
  return (p, r) => { const k = `${p}|${r}`; let l = said.get(k); if (!l) { const c = r ? first(r).f : undefined, s = first(p); l = c ? [c] : s.f && !s.mine ? [s.f] : [s.f, plain].filter((x): x is string => !!x); said.set(k, l); } return l; };
}
/** Words written here in the font they would have anyway name none: the file's style, or its theme, goes on saying it. */
export function styleFonts(xml: string, fonts: (pStyle: string, rStyle: string) => string[]): string {
  if (!/<w:rFonts w:ascii="([^"]*)" w:hAnsi="\1" w:cs="\1" w:eastAsia="\1"\/>/.test(xml)) return xml;
  let style = '';
  return xml.replace(/<w:p(?=[\s>])[^>]*>(?:<w:pPr>(?:<w:pStyle w:val="([^"]*)"\/>)?)?|<w:rPr>(?:<w:rStyle w:val="([^"]*)"\/>)?<w:rFonts w:ascii="([^"]*)" w:hAnsi="\3" w:cs="\3" w:eastAsia="\3"\/>(<\/w:rPr>)?/g, (m, p: string | undefined, r: string | undefined, f: string | undefined, shut: string | undefined) => {
    if (f === undefined) { style = p ?? ''; return m; }
    if (!fonts(style, r ?? '').includes(f)) return m;
    const rs = r ? `<w:rStyle w:val="${r}"/>` : ''; return shut && !rs ? '' : `<w:rPr>${rs}${shut ?? ''}`;
  });
}
/** Column breaks (shown as a line break) in a paragraph changed here, back as they were: by their place among its breaks, or
 *  by the words before them when breaks were added or taken out. */
function columnsBack(made: string, orig: string): string {
  if (!/<w:br\b[^>]*w:type="column"/.test(orig)) return made;
  const find = (x: string) => [...x.matchAll(/<w:br\b(?![^>]*w:type="page")[^>]*\/>/g)].map(m => ({ at: m.index, xml: m[0], before: plainText(x.slice(0, m.index)).trim().slice(-12), after: plainText(x.slice(m.index)).trim().slice(0, 12) }));
  const was = find(orig), now = find(made); let out = made;
  const at = was.length === now.length ? was.map((_x, i) => i) : was.map(w => now.findIndex(n => (n.before && n.before === w.before) || (n.after && n.after === w.after)));
  for (let i = was.length - 1; i >= 0; i--) if (/"column"/.test(was[i].xml) && at[i] >= 0) { const n = now[at[i]]; out = out.slice(0, n.at) + was[i].xml + out.slice(n.at + n.xml.length); }
  return out;
}
/** A paragraph that ended a section on the same page (columns) ends it still: its last part, when it was split. */
function sectBack(made: string, orig: string): string {
  const s = kid(kid(orig, 'w:pPr'), 'w:sectPr'); if (!s || !/\sw:pbs="/.test(s)) return made;
  const l = childrenOf(made), at = l.map(nameOf).lastIndexOf('w:p'); if (at < 0 || kid(kid(l[at], 'w:pPr'), 'w:sectPr')) return made;
  const pr = kid(l[at], 'w:pPr') ?? '<w:pPr></w:pPr>', k = kidsOf(pr), c = k.findIndex(x => nameOf(x) === 'w:pPrChange'); k.splice(c < 0 ? k.length : c, 0, s);
  l[at] = make(l[at], [make(pr, k), ...kidsOf(l[at]).filter(x => nameOf(x) !== 'w:pPr')]); return l.join('');
}

/** A list changed here and written new: each item gets back what floated beside it, and its settings. Items are
 *  matched from both ends by their words; between those, in order. */
export function listBack(made: string, orig: string[], pics: Pics = NO_PICS): string {
  const now = childrenOf(made);
  if (!now.length || !orig.every(o => nameOf(o) === 'w:p') || !now.every(k => nameOf(k) === 'w:p')) return made;
  const a = orig.map(o => plainText(o).trim()), b = now.map(k => plainText(k).trim());
  let s = 0, e = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const out = now.slice();
  orig.forEach((o, i) => {
    const j = i < s ? i : i >= a.length - e ? b.length - (a.length - i) : Math.min(i, b.length - e - 1);
    /* (an item taken away here takes what floated beside it) */
    if (j < 0 || (i >= s && i < a.length - e && j < s)) { if (now.length) out[Math.max(0, Math.min(j, out.length - 1))] = sectBack(out[Math.max(0, Math.min(j, out.length - 1))], o); return; }
    /* (an item as it was goes back as Word wrote it) */
    const whole = pics.asWas?.(out[j], o); if (whole) { out[j] = whole; return; }
    out[j] = inlines(out[j], [o], pics);
    if (/<w:(?:drawing|pict|object|vanish)\b/.test(o)) out[j] = floatBack(out[j], o, pics);
    if (i < s || i >= a.length - e || a.length === b.length) out[j] = paraBack(out[j], o);
    /* (an item in no style of its own is not put in Word's List Paragraph) */
    if (!kid(kid(o, 'w:pPr'), 'w:pStyle')) out[j] = out[j].replace(/^(<w:p\b[^>]*><w:pPr>)<w:pStyle w:val="ListParagraph"\/>/, '$1');
    out[j] = sectBack(columnsBack(out[j], o), o);
  });
  /* (a field over several of them stays whole: see inlines) */
  const back = out.join('');
  return openFields(back) === openFields(made) ? back : made;
}

/* the lines of a contents: its paragraphs with words, from the one its field begins in to the one it ends in */
const unXml = (s: string) => s.replace(/&(lt|gt|quot|apos|amp);/g, (_m, k: string) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[k]!));
function tocLines(xml: string): { at: number; end: number; words: string; num: string }[] {
  const out: { at: number; end: number; words: string; num: string }[] = []; let deep = 0, inside = false;
  for (const s of spans(xml, 'w:p')) {
    const p = xml.slice(s.at, s.end);
    if (!inside) { if (!/<w:instrText\b[^>]*>\s*TOC\b/.test(p)) continue; inside = true; }
    const all = unXml([...p.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>|<w:r\b[^>]*>(?:(?!<\/w:r>)[\s\S])*?<w:tab\/>/g)].map(m => m[1] ?? '\t').join('')), cut = all.lastIndexOf('\t');
    const words = (cut < 0 ? all : all.slice(0, cut)).replace(/\s+/g, ' ').trim();
    if (words) out.push({ at: s.at, end: s.end, words, num: cut < 0 ? '' : all.slice(cut + 1).trim() });
    deep += openFields(p); if (deep <= 0) break;
  }
  return out;
}
/** Bookmarks whole again after some blocks went back as Word wrote them and others were written new: one whose end is
 *  gone ends where it starts (what points at it still finds it), and an end without a start goes. */
export function mendBookmarks(xml: string): string {
  const id = (m: string) => /\bw:id="([^"]*)"/.exec(m)?.[1] ?? '', all = [...xml.matchAll(/<w:bookmark(Start|End)\b[^>]*?(\/?)>/g)];
  const starts = new Set(all.filter(m => m[1] === 'Start').map(m => id(m[0]))), ends = new Set(all.filter(m => m[1] === 'End').map(m => id(m[0])));
  if (starts.size === ends.size && [...starts].every(i => ends.has(i))) return xml;
  return xml.replace(/<w:bookmark(Start|End)\b[^>]*?\/>/g, (m, k: string) => (k === 'End' ? (starts.has(id(m)) ? m : '') : ends.has(id(m)) ? m : `${m}<w:bookmarkEnd w:id="${id(m)}"/>`));
}
/** The bookmarks of the file that went, or moved to another paragraph, with paragraphs written new (a clause of a list, a table's
 *  cell, one that was split or joined, one of several a bookmark goes over): put back where their words are now, so what refers
 *  to them still finds them. One whose paragraph was taken out stays away. */
export function bookmarksBack(xml: string, blocks: string[]): string {
  const orig = blocks.join(''); if (!/<w:bookmarkStart\b/.test(orig)) return xml;
  const O = marked(orig), M = marked(xml), names = [...O.marks].filter(([n]) => n !== '_GoBack');
  const settled = (n: string, o: Spot) => { const m = M.marks.get(n); return !!m && O.words(o.p) === M.words(m.p) && O.words(o.q) === M.words(m.q); };
  if (names.every(([n, o]) => settled(n, o))) return xml;
  const ow = O.paras.map((_p, i) => O.words(i)), mw = M.paras.map((_p, i) => M.words(i)), pair = new Map(common(ow, mw));
  const pre = (a: string, b: string) => { let k = 0; while (k < a.length && k < b.length && a[k] === b[k]) k++; return k; };
  const suf = (a: string, b: string) => { let k = 0; while (k < a.length && k < b.length && a[a.length - 1 - k] === b[b.length - 1 - k]) k++; return k; };
  /* the paragraphs between two that are as they were: the same one of as many, else the one with its words */
  const now = (i: number, end: boolean): number | undefined => {
    const same = pair.get(i); if (same !== undefined) return same;
    let a = i, b = i; while (a >= 0 && !pair.has(a)) a--; while (b < ow.length && !pair.has(b)) b++;
    const from = a < 0 ? 0 : pair.get(a)! + 1, to = b < ow.length ? pair.get(b)! : mw.length, w = ow[i];
    if (to - from === b - a - 1) return from + i - a - 1;
    let best = 0, at: number | undefined;
    for (let k = from; k < to; k++) { const n = w && mw[k].includes(w) ? 2 * w.length : (end ? suf : pre)(w, mw[k]) + (end ? pre : suf)(w, mw[k]) / 1000; if (n > best) { best = n; at = k; } }
    return at !== undefined && (best >= Math.min(8, w.length / 3) || Math.floor(best) >= mw[at].length) ? at : undefined;
  };
  const place = (i: number, k: number, off: number, end: boolean) => {
    const a = ow[i], b = mw[k], s = pre(a, b), e = suf(a, b);
    if (off === 0 && !end) { const j = a ? b.indexOf(a) : -1; return j > 0 && ow.some((w, n) => n < i && w && b.slice(0, j).endsWith(w)) ? j : 0; }
    if (off === a.length && end) { const j = a ? b.indexOf(a) : -1; return j >= 0 && ow.some((w, n) => n > i && w && b.slice(j + a.length).trimStart().startsWith(w)) ? j + a.length : b.length; }
    return off <= s ? off : a.length - off <= e ? b.length - (a.length - off) : Math.min(s, b.length);
  };
  let next = Math.max(0, ...[...xml.matchAll(/<w:bookmarkStart\b[^>]*?\bw:id="(\d+)"/g)].map(m => Number(m[1])), ...[...O.marks.values()].map(o => Number(o.id) || 0));
  const drop = new Set<string>(), put = new Map<number, { off: number; xml: string }[]>(), add = (p: number, off: number, x: string) => (put.get(p) ?? put.set(p, []).get(p)!).push({ off, xml: x });
  for (const [name, o] of names) {
    if (settled(name, o)) continue;
    /* (its start is there and its end went: the end alone goes back, where its paragraph still is) */
    const open = M.marks.has(name) ? undefined : M.open.get(name);
    if (open !== undefined) { const k = now(o.q, true); if (k !== undefined && k >= open.p) add(k, Math.max(k === open.p ? open.a : 0, place(o.q, k, o.b, true)), `<w:bookmarkEnd w:id="${open.id}"/>`); continue; }
    let p = now(o.p, false), q = o.q === o.p && p !== undefined && ow[o.p] === mw[p] ? p : now(o.q, true); const m = M.marks.get(name);
    p ??= q; q ??= p; if (p === undefined || q === undefined) continue;
    if (q < p) q = p;
    if (m && m.p === p && m.q === q) continue;
    if (m) drop.add(m.id);
    const id = ++next, start = o.open.replace(/\bw:id="[^"]*"/, `w:id="${id}"`), end = `<w:bookmarkEnd w:id="${id}"/>`;
    const a = place(o.p, p, o.a, false), b = q === p ? Math.max(a, place(o.q, q, o.b, true)) : place(o.q, q, o.b, true);
    if (p === q && a === b) add(p, a, start + end); else { add(p, a, start); add(q, b, end); }
  }
  let out = xml;
  for (const [p, l] of [...put].sort((x, y) => y[0] - x[0])) {
    const s = M.paras[p], el = xml.slice(s.at, s.end); let hk = kidsOf(el);
    for (const x of l.sort((x, y) => y.off - x.off)) hk = insertAt(hk, x.xml, graphemes(mw[p].slice(0, x.off)).length);
    out = out.slice(0, s.at) + make(el, hk) + out.slice(s.end);
  }
  return drop.size ? out.replace(/<w:bookmark(?:Start|End)\b[^>]*?\bw:id="([^"]*)"[^>]*\/>/g, (m, id: string) => (drop.has(id) ? '' : m)) : out;
}
interface Spot { id: string; open: string; /** the paragraph it starts in and after how many letters, and those it ends at */ p: number; a: number; q: number; b: number }
function marked(xml: string) {
  const paras = spans(xml, 'w:p'), said = new Map<number, string>(), words = (i: number) => { let w = said.get(i); if (w === undefined) said.set(i, w = paras[i] ? plainText(xml.slice(paras[i].at, paras[i].end)) : ''); return w; };
  const at = (x: number, end: boolean): [number, number] | undefined => {
    let lo = 0, hi = paras.length; while (lo < hi) { const m = (lo + hi) >> 1; if (paras[m].end <= x) lo = m + 1; else hi = m; }
    const s = paras[lo]; if (s && s.at < x) return [lo, plainText(xml.slice(s.at, x)).length];
    return end ? (lo ? [lo - 1, words(lo - 1).length] : undefined) : s ? [lo, 0] : undefined;
  };
  const ends = new Map([...xml.matchAll(/<w:bookmarkEnd\b[^>]*?\bw:id="([^"]*)"[^>]*>/g)].map(m => [m[1], m.index] as const)), marks = new Map<string, Spot>(), open = new Map<string, { id: string; p: number; a: number }>();
  for (const m of xml.matchAll(/<w:bookmarkStart\b[^>]*>/g)) {
    const id = /\bw:id="([^"]*)"/.exec(m[0])?.[1], name = /\bw:name="([^"]*)"/.exec(m[0])?.[1], e = id === undefined ? undefined : ends.get(id); if (id === undefined || !name || marks.has(name)) continue;
    const s = at(m.index, false); if (e === undefined) { if (s) open.set(name, { id, p: s[0], a: s[1] }); continue; }
    const t = at(e, true); if (s && t) marks.set(name, { id, open: m[0], p: s[0], a: s[1], q: Math.max(s[0], t[0]), b: t[0] < s[0] ? s[1] : t[1] });
  }
  return { paras, words, marks, open };
}
/** Bookmarks of the original gone from what was saved, though a cross-reference or a link there still points at them (not a
 *  contents' own: it is made again). */
export function bookmarksLost(orig: string, now: string): string[] {
  const names = (x: string) => new Set([...x.matchAll(/<w:bookmarkStart\b[^>]*?\bw:name="([^"]*)"/g)].map(m => m[1])), have = names(now), was = names(orig);
  const refs = [...now.matchAll(/<w:hyperlink\b[^>]*\bw:anchor="([^"]*)"/g), ...now.matchAll(/\b(?:REF|PAGEREF|NOTEREF|HYPERLINK\s+\\l)\s+(?:"|&quot;)?([^\s"&<\\]+)/g)].map(m => m[1]);
  return [...new Set(refs)].filter(n => was.has(n) && !have.has(n) && !n.startsWith('_Toc'));
}
/** A document's headings' words in order, as its contents lists them. */
export function headingWords(html: string): string[] {
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  return [...d.body.querySelectorAll('h1,h2,h3')].filter(h => !h.closest('[data-toc]')).map(h => { const c = h.cloneNode(true) as Element; c.querySelectorAll('span[data-xref]').forEach(x => x.remove()); return (c.textContent ?? '').replace(/\s+/g, ' ').trim(); }).filter(Boolean);
}
/** A contents as Word wrote it (its levels, numbering, links and page number fields), with the page numbers as laid out here.
 *  Undefined when the headings it lists were changed here: it is then written new. `heads`: the headings of the file. */
export function tocBack(orig: string, made: string, heads: () => string[]): string | undefined {
  const was = tocLines(orig), now = tocLines(made), same = (l: string[]) => l.length === now.length && l.every((w, i) => w === now[i].words);
  const asRead = same(was.map(l => l.words));
  if (!was.length || !(asRead || same(heads()))) return undefined;
  let out = orig, from = 0, listed = 0; const set: { at: number; end: number; xml: string }[] = [];
  for (const l of was) {
    /* (Word's line may start with the heading's own number) */
    const k = now.findIndex((n, i) => i >= from && (n.words === l.words || (l.words.endsWith(` ${n.words}`) && /^[\w.()-]+$/.test(l.words.slice(0, -n.words.length - 1)))));
    if (k < 0) continue;
    from = k + 1; listed++;
    const num = now[k].num; if (!/^\d+$/.test(num) || !/^\d+$/.test(l.num) || num === l.num) continue;
    const p = orig.slice(l.at, l.end), t = [...p.matchAll(/(<w:t\b[^>]*>)([^<]*)<\/w:t>/g)].pop();
    if (t && t[2].trim() === l.num) set.push({ at: l.at + t.index!, end: l.at + t.index! + t[0].length, xml: `${t[1]}${num}</w:t>` });
  }
  /* (one that does not list the headings yet, such as a line saying to update it, is filled in. A list with page numbers is
     Word's own, whatever it lists: one made from styles that are no headings here was cut down to the headings) */
  if (!asRead && listed * 2 < was.length && !was.some(l => /^[\divxlc]+$/i.test(l.num))) return undefined;
  for (const s of set.reverse()) out = `${out.slice(0, s.at)}${s.xml}${out.slice(s.end)}`;
  return out;
}

/** Whether a picture written here (by its relationship in the new document) is the one the original showed (by its
 *  relationship there). */
type SameImage = (origId: string, madeId: string) => boolean;
/** What saving into the file knows of the pictures: whether one written here is the original's, and whether Write
 *  shows the original's picture at all (a PNG or JPEG, not a drawing format it cannot show). */
export type Pics = { same: SameImage; shows: (origId: string) => boolean; /** a paragraph changed here with what was not changed in it as Word wrote it (docx-inline.ts) */ inline?: (made: string, orig: string) => string; /** Word's own paragraph, when the one written here is as it was read */ asWas?: (made: string, orig: string) => string | undefined };
const NO_PICS: Pics = { same: () => false, shows: () => true };

/* where the elements of one name are in some XML, outermost only (each whole), in order */
function spans(xml: string, name: string): { at: number; end: number }[] {
  const out: { at: number; end: number }[] = [], re = new RegExp(`<(/?)${name.replace(/[-:]/g, c => `\\${c}`)}\\b[^>]*?(/?)>`, 'g');
  let depth = 0, at = 0;
  for (let t = re.exec(xml); t; t = re.exec(xml)) {
    if (t[2]) { if (!depth) out.push({ at: t.index, end: re.lastIndex }); continue; }
    if (!t[1]) { if (!depth) at = t.index; depth++; } else if (depth && !--depth) out.push({ at, end: re.lastIndex });
  }
  return out;
}
const replaceSpans = (xml: string, sp: { at: number; end: number }[], by: string[]) => { let o = xml; for (let k = sp.length - 1; k >= 0; k--) o = o.slice(0, sp[k].at) + by[k] + o.slice(sp[k].end); return o; };
/* a run's text boxes: those Word shows (not its older copy, the Fallback), and those in the Fallback */
const boxesIn = (run: string) => {
  const fb = spans(run, 'mc:Fallback'), inFb = (x: { at: number }) => fb.some(f => x.at > f.at && x.at < f.end);
  const all = spans(run, 'w:txbxContent');
  return { shown: all.filter(x => !inFb(x)), old: all.filter(inFb) };
};
const isBoxRun = (r: string) => nameOf(r) === 'w:r' && /<w:txbxContent\b/.test(r);
const embedOf = (x: string) => /\br:embed="([^"]+)"/.exec(x)?.[1] ?? '';
/* a box's text, to pair boxes written here with the file's */
const boxText = (x: string) => textOf(x.replace(/<mc:Fallback\b[\s\S]*?<\/mc:Fallback>/g, ''));
/* the older copy of a box (VML) holds text only: pictures and boxes in it would be a second copy of each */
const plain = (x: string) => { let o = x; for (const n of ['mc:AlternateContent', 'w:drawing', 'w:pict', 'w:object']) { const sp = spans(o, n); o = replaceSpans(o, sp, sp.map(() => '')); } return o; };

/* a run of hidden text (Word's "hidden" font setting on the run itself; not what a tracked change says it was) */
const hiddenRun = (r: string) => { const pr = /^<w:r\b[^>]*>\s*(<w:rPr\b[\s\S]*?<\/w:rPr>)/.exec(r)?.[1].split('<w:rPrChange')[0]; return !!pr && /<w:vanish(?:\s*\/>|\s+w:val="(?:1|true|on)"\s*\/>)/.test(pr); };
/* a hidden run Write can put back where it was: words only, not deleted ones, a field's code or a drawing */
const keptHidden = (r: string) => hiddenRun(r) && /<w:t\b/.test(r) && !/<(w:delText|w:fldChar|w:instrText|w:drawing|w:pict|w:object|w:txbxContent|mc:AlternateContent)\b/.test(r);
/* hidden text out of some XML: the reader leaves it out, so places in the text are counted without it */
const unhidden = (x: string) => { if (!/<w:vanish\b/.test(x)) return x; const sp = spans(x, 'w:r').filter(v => hiddenRun(x.slice(v.at, v.end))); return replaceSpans(x, sp, sp.map(() => '')); };
/* the text of some XML as read (its pieces of text, escapes undone), not counting text in boxes or hidden text */
export const plainText = (x: string) => { const sp = spans(x, 'w:txbxContent'); return [...unhidden(replaceSpans(x, sp, sp.map(() => ''))).matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g)].map(m => m[1]).join('').replace(/&(lt|gt|amp|quot|apos|#(\d+)|#x([0-9a-f]+));/gi, (_m, n: string, d?: string, h?: string) => (d ? refChar(+d, _m) : h ? refChar(parseInt(h, 16), _m) : ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" } as Record<string, string>)[n.toLowerCase()])); };
/* letters (as people count them: a letter with its marks is one) */
const SEG = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter() : null;
export const graphemes = (t: string) => (SEG ? [...SEG.segment(t)].map(g => g.segment) : [...t]);
/* a run put into a paragraph's children after as many letters of its text as given */
function insertAt(hk: string[], run: string, before: number): string[] {
  let n = 0, at = hk.findIndex(x => nameOf(x) !== 'w:pPr'); if (at < 0) at = hk.length;
  if (before > 0) for (let i = at; i < hk.length; i++) {
    const len = graphemes(plainText(hk[i])).length;
    /* (inside a run of plain text: the run is cut there) */
    if (n < before && n + len > before) { const two = splitRun(hk[i], before - n); if (two) return [...hk.slice(0, i), two[0], run, two[1], ...hk.slice(i + 1)]; }
    n += len; at = i + 1; if (n >= before) break;
  }
  return [...hk.slice(0, at), run, ...hk.slice(at)];
}
/* a run of one piece of text cut in two after k letters (its formatting on both); nothing for any other run */
export function splitRun(r: string, k: number): [string, string] | undefined {
  const m = /^(<w:r\b[^>]*>)((?:<w:rPr\b[\s\S]*?<\/w:rPr>)?)<w:t\b[^>]*>([^<]*)<\/w:t><\/w:r>$/.exec(r); if (!m) return undefined;
  const g = graphemes(plainText(`<w:t>${m[3]}</w:t>`));
  if (k <= 0 || k >= g.length) return undefined;
  const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const t = (x: string) => `${m[1]}${m[2]}<w:t xml:space="preserve">${esc(x)}</w:t></w:r>`;
  return [t(g.slice(0, k).join('')), t(g.slice(k).join(''))];
}

/* boxes written here paired with the file's, by their text, then in order between those (as rows are) */
function pairBoxes(made: string[], orig: string[]): (number | undefined)[] {
  const pair: (number | undefined)[] = made.map(() => undefined), used = new Set<number>();
  made.forEach((m, i) => { const j = orig.findIndex((o, k) => !used.has(k) && boxText(o) === boxText(m)); if (j >= 0) { pair[i] = j; used.add(j); } });
  /* the rest: by place, where as many are left on each side */
  const fm = made.map((_, i) => i).filter(i => pair[i] === undefined), fo = orig.map((_, j) => j).filter(j => !used.has(j));
  if (fm.length === fo.length) fm.forEach((i, k) => { pair[i] = fo[k]; });
  return pair;
}

/* where something that was after `before` letters of the original text (`oText`, its letters) goes in the text now:
   after the words that were before it (or before those after it), else at the next gap between words */
function placeNow(oText: string[], before: number, t: string): number {
  const near = (ctx: string, from: number, after: boolean) => {
    if (ctx.trim().length < 3) return -1;
    let best = -1, gap = Infinity;
    for (let i = t.indexOf(ctx); i >= 0; i = t.indexOf(ctx, i + 1)) { const at = graphemes(t.slice(0, i)).length + (after ? graphemes(ctx).length : 0), d = Math.abs(at - from); if (d < gap) { gap = d; best = at; } }
    return best;
  };
  const b = near(oText.slice(Math.max(0, before - 12), before).join(''), before, true);
  if (b >= 0) return b;
  const a = near(oText.slice(before, before + 12).join(''), before, false);
  if (a >= 0) return a;
  /* (the words on both sides changed: at the next gap between words, never inside one) */
  const g = graphemes(t); let k = Math.min(before, g.length);
  while (k > 0 && k < g.length && g[k - 1].trim() && g[k].trim()) k++;
  return k;
}

/** A paragraph changed here with its bookmarks where Word had them in its words: one that held only some of the
 *  paragraph (a figure's number, the words a cross-reference shows) holds those words again, not the whole paragraph. */
function marksBack(made: string, orig: string): string {
  const oText = graphemes(plainText(orig)), len = oText.length, esc = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let out = made;
  for (const s of orig.matchAll(/<w:bookmarkStart\b[^>]*>/g)) {
    const name = /\bw:name="([^"]+)"/.exec(s[0])?.[1], id = /\bw:id="([^"]+)"/.exec(s[0])?.[1]; if (!name || id === undefined) continue;
    const e = new RegExp(`<w:bookmarkEnd\\b[^>]*\\bw:id="${esc(id)}"[^>]*>`).exec(orig.slice(s.index!)); if (!e) continue;
    const a = graphemes(plainText(orig.slice(0, s.index))).length, b = graphemes(plainText(orig.slice(0, s.index! + e.index))).length;
    /* (one round the whole paragraph is as written) */
    if (a === 0 && b >= len) continue;
    const ms = new RegExp(`<w:bookmarkStart\\b[^>]*\\bw:name="${esc(name)}"[^>]*/>`).exec(out), mid = ms ? /\bw:id="([^"]+)"/.exec(ms[0])?.[1] : undefined; if (!ms || mid === undefined) continue;
    const me = new RegExp(`<w:bookmarkEnd\\b[^>]*\\bw:id="${esc(mid)}"[^>]*/>`).exec(out); if (!me || me.index < ms.index) continue;
    const p = spans(out, 'w:p').find(x => x.at <= ms.index && me.index < x.end); if (!p) continue;
    const para = out.slice(p.at, p.end), bare = para.replace(ms[0], '').replace(me[0], ''), now = plainText(bare), n = graphemes(now).length;
    const na = a === 0 ? 0 : Math.min(n, placeNow(oText, a, now)), nb = b >= len ? n : Math.max(na, Math.min(n, placeNow(oText, b, now)));
    /* (the end first: a start put at the same place goes before it) */
    out = out.slice(0, p.at) + make(bare, insertAt(insertAt(kidsOf(bare), me[0], nb), ms[0], na)) + out.slice(p.end);
  }
  return out;
}

/** A paragraph written new here, with its floating text boxes and pictures put back where Word had them: each box's
 *  anchor, position and wrapping as in the file, holding the text as it is now (a box taken away here goes); each
 *  floating picture still floating as read (not given another wrapping here) as in the file, at its new size when
 *  resized here. What cannot be paired (a box added here) is as written. host: which paragraph written here (of
 *  those that are not boxes) the original is. */
export function floatBack(made: string, orig: string, pics: Pics = NO_PICS): string {
  const kids = childrenOf(made), oRunsAll = runsOf(orig);
  let out = kids;
  /* where something goes back: after the words that were before it (or before those after it), else after as many
     letters of the paragraph's text (not the boxes') as were before it */
  const oText = graphemes(plainText(orig));
  const beforeOf = (at: number) => graphemes(plainText(orig.slice(0, at))).length;
  const whereNow = (before: number, now: string[]) => placeNow(oText, before, now.join(''));
  /* the paragraphs written here that text goes in, in order (not those that are a box written in line) */
  const hostParas = () => out.map((k2, i) => (nameOf(k2) === 'w:p' && !isBoxPara(k2) ? i : -1)).filter(i => i >= 0);
  const place = (items: { run: string; before: number }[]) => {
    /* (last first: two at one place keep their order) */
    for (const { run, before } of [...items].reverse()) {
      const hs = hostParas();
      if (!hs.length) { out = [`<w:p>${kid(orig, 'w:pPr') ?? ''}${run}</w:p>`, ...out]; continue; }
      const texts = hs.map(h => graphemes(plainText(out[h])).join('')), want = whereNow(before, texts);
      let acc = 0, put = false;
      for (const h of hs) {
        const n = graphemes(plainText(out[h])).length;
        if (want <= acc + n || h === hs[hs.length - 1]) { out[h] = make(out[h], insertAt(kidsOf(out[h]), run, want - acc)); put = true; break; }
        acc += n;
      }
      if (!put) out[hs[hs.length - 1]] = make(out[hs[hs.length - 1]], [...kidsOf(out[hs[hs.length - 1]]), run]);
    }
  };
  /* the text boxes */
  const oBoxRuns = oRunsAll.filter(x => isBoxRun(x.run)), boxParas = kids.filter(isBoxPara);
  if (oBoxRuns.length) {
    const oBoxes = oBoxRuns.flatMap((r, ri) => boxesIn(r.run).shown.map(x => ({ ri, xml: r.run.slice(x.at, x.end) })));
    const fresh = boxParas.map(bp => { const sp = spans(bp, 'w:txbxContent'); return sp.length === 1 ? bp.slice(sp[0].at, sp[0].end) : ''; });
    const pair = pairBoxes(fresh, oBoxes.map(b => b.xml)), got = new Map<number, string>();
    pair.forEach((j, i) => { if (j !== undefined && fresh[i]) got.set(j, fresh[i]); });
    /* each of the file's box runs: all its boxes paired (filled with their text now), none (taken away), or else as
       written (a group partly taken away) */
    const whole = oBoxRuns.every((_r, ri) => { const mine = oBoxes.map((b, j) => (b.ri === ri ? got.has(j) : null)).filter(v => v !== null); return mine.every(Boolean) || mine.every(v => !v); });
    if (got.size && whole) {
      const runs: { run: string; before: number }[] = [];
      let j0 = 0;
      for (const r of oBoxRuns) {
        const b = boxesIn(r.run), mine = b.shown.map((_, k) => got.get(j0 + k)); j0 += b.shown.length;
        if (mine.every(v => v === undefined)) continue;
        const all = [...b.shown.map((x, i) => ({ ...x, by: mine[i]! })), ...(b.old.length === b.shown.length ? b.old.map((x, i) => ({ ...x, by: plain(mine[i]!) })) : [])].sort((p, q) => p.at - q.at);
        runs.push({ run: drawingOnly(replaceSpans(r.run, all, all.map(x => x.by))), before: beforeOf(r.at) });
      }
      const keepParas = new Set(pair.map((j, i) => (j === undefined || !fresh[i] ? boxParas[i] : '')).filter(Boolean));
      out = kids.filter(k2 => !boxParas.includes(k2) || keepParas.has(k2));
      place(runs);
    }
  }
  /* what Write does not show (a shape with no text, a chart, SmartArt, ink, an object whose picture it cannot show):
     it could not be changed or taken away here, so it goes back as Word wrote it, where it was in the text */
  place(oRunsAll.filter(x => isUnseen(x.run, pics.shows)).map(x => ({ run: drawingOnly(x.run), before: beforeOf(x.at) })));
  /* hidden text (not shown here, so it could not be changed or taken away here either): back as Word wrote it, where
     it was among the words shown */
  place(oRunsAll.filter(x => keptHidden(x.run)).map(x => ({ run: x.run, before: beforeOf(x.at) })));
  /* the pictures marked as still as read (floating, in a shape or group, an object's picture): each goes back as the
     file had it, paired by its image; resized here, at the new size */
  const oHeld = oRunsAll.map(x => x.run).filter(r => isHeld(r, pics.shows)), taken = new Set<number>();
  if (oHeld.length) out = out.map(k2 => {
    if (nameOf(k2) !== 'w:p' || !/<!--PBF:/.test(k2)) return k2;
    const sp = spans(k2, 'w:r').filter(x => /^<w:r\b[^>]*>\s*<!--PBF:/.test(k2.slice(x.at, x.end)));
    const by = sp.map(x => {
      const r = k2.slice(x.at, x.end), ratio = Number(/<!--PBF:([\d.]+)-->/.exec(r)?.[1] ?? 1);
      const j = oHeld.findIndex((o, i) => !taken.has(i) && pics.same(picIdOf(o), embedOf(r)));
      if (j < 0) return r;
      taken.add(j);
      const o = drawingOnly(oHeld[j]);
      if (!(ratio > 0) || Math.abs(ratio - 1) <= 0.01) return o;
      const scale = (_m: string, a: string, cx: string, b2: string, cy: string) => `${a}${Math.round(Number(cx) * ratio)}${b2}${Math.round(Number(cy) * ratio)}`;
      return o.replace(/(<wp:extent\b[^>]*\bcx=")(\d+)("[^>]*\bcy=")(\d+)/, scale).replace(/(<a:ext\b[^>]*\bcx=")(\d+)("[^>]*\bcy=")(\d+)/g, scale);
    });
    return replaceSpans(k2, sp, by);
  });
  return out.join('');
}

/* the runs of a paragraph (those in a link, a tracked change, a field or a control too), each with where it is; not
   those inside a text box */
function runsOf(p: string): { run: string; at: number }[] {
  const boxes = spans(p, 'w:txbxContent');
  return spans(p, 'w:r').filter(x => !boxes.some(b => x.at > b.at && x.at < b.end)).map(x => ({ run: p.slice(x.at, x.end), at: x.at }));
}
const isBoxPara = (k: string) => nameOf(k) === 'w:p' && /<w:txbxContent\b/.test(k) && !kidsOf(k).some(r => nameOf(r) === 'w:r' && !/<w:txbxContent\b/.test(r) && textOf(r));
/* a run with its drawing only (its text, if it had any beside it, is in the paragraph written here) */
const drawingOnly = (r: string) => (/<w:(t|tab|br|cr|sym|noBreakHyphen|softHyphen|fldChar|instrText|footnoteReference|endnoteReference)\b/.test(r) ? make(r, kidsOf(r).filter(k => /^(w:rPr|w:drawing|w:pict|w:object|mc:AlternateContent|w14:contentPart)$/.test(nameOf(k)))) : r);
/* the picture Write shows for a run (as the reader takes it), by its relationship */
function shownPic(r: string, shows: (id: string) => boolean): string {
  for (const k of kidsOf(r)) {
    if (nameOf(k) === 'w:drawing') { const id = embedOf(k); if (id && !/<w:txbxContent\b/.test(k) && shows(id)) return id; }
    /* (a chart with its picture beside it, as Write saves one) */
    else if (nameOf(k) === 'mc:AlternateContent' && /<c:chart\b/.test(k)) { const id = embedOf(k.slice(Math.max(0, k.indexOf('<mc:Fallback')))); if (id && shows(id)) return id; }
    /* (another choice of two, as the reader takes it: the newer one's picture, else the older copy's) */
    else if (nameOf(k) === 'mc:AlternateContent' && !/<w:txbxContent\b/.test(k)) {
      const at = k.indexOf('<mc:Fallback'), choice = at < 0 ? k : k.slice(0, at), fb = at < 0 ? '' : k.slice(at);
      const id = /<pic:pic\b[\s\S]*?\br:embed="([^"]+)"/.exec(choice)?.[1] || embedOf(fb) || /<v:imagedata\b[^>]*\br:id="([^"]+)"/.exec(fb)?.[1] || '';
      if (id && shows(id)) return id;
    }
    else if (nameOf(k) === 'w:pict' || nameOf(k) === 'w:object') { const id = /<v:imagedata\b[^>]*\br:id="([^"]+)"/.exec(k)?.[1]; if (id && shows(id)) return id; }
  }
  return '';
}
const picIdOf = (r: string) => shownPic(r, () => true) || embedOf(r) || /<v:imagedata\b[^>]*\br:id="([^"]+)"/.exec(r)?.[1] || '';
/* a run holding something Write does not show: a drawing, shape, chart, SmartArt, ink or object with no picture it shows */
const isUnseen = (r: string, shows: (id: string) => boolean) => /<(w:drawing|w:pict|w:object|w14:contentPart|mc:AlternateContent)\b/.test(r) && !/<w:txbxContent\b/.test(r) && !shownPic(r, shows);
/* a run whose picture Write shows but writes otherwise: floating, cropped or turned in Word, in a shape or a group, or an object's picture */
const isHeld = (r: string, shows: (id: string) => boolean) => !!shownPic(r, shows) && (/<wp:anchor\b/.test(r) || (/<mc:AlternateContent\b/.test(r) && !/<c:chart\b/.test(r)) || /<a:srcRect\s+[ltrb]=|<a:xfrm\b[^>]*\s(?:rot|flipH|flipV)=/.test(r) || /<w:object\b/.test(r) || (/<w:drawing\b/.test(r) && !/graphicData uri="http:\/\/schemas\.openxmlformats\.org\/drawingml\/2006\/picture"/.test(r)));

/** Paragraphs as one, for putting back what was in them (their runs in order, the first one's settings). */
export function joinParas(ps: string[]): string {
  if (ps.length <= 1) return ps[0] ?? '<w:p/>';
  return make(ps[0], [...kidsOf(ps[0]), ...ps.slice(1).flatMap(q => kidsOf(q).filter(k => nameOf(k) !== 'w:pPr'))]);
}
