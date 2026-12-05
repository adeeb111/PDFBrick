// A Word file saved back keeps its own paragraphs and tables, exactly as Word wrote them, wherever they were not
// changed here: their styles, borders, spacing, floating text boxes, bookmarks and links stay Word's own, and only
// what was edited is written new. When read, each such block is marked with its place in the original body and a
// fingerprint of how it looked (data-ox="index:fingerprint"); when saved, a block whose fingerprint still matches is
// put back from the original.

/** A fingerprint of blocks as they look: tags, attributes (styles in a set order) and text, so the same content read
 *  again, or put through the editor, gives the same fingerprint. */
export function fingerprint(els: Element[]): string {
  let h = 0x811c9dc5;
  const add = (s: string) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } };
  const walk = (n: Node) => {
    if (n.nodeType === 3) { add((n as Text).data.replace(/ /g, ' ')); return; }
    if (n.nodeType !== 1) return;
    const e = n as Element;
    add(`<${e.tagName.toLowerCase()}`);
    for (const a of [...e.attributes].filter(a => a.name !== 'data-ox').sort((p, q) => p.name.localeCompare(q.name))) {
      const v = a.name === 'style' ? a.value.split(';').map(d => d.trim().replace(/\s*:\s*/, ':')).filter(Boolean).sort().join(';') : a.value;
      add(` ${a.name}=${v}`);
    }
    add('>');
    for (const c of e.childNodes) walk(c);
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
    if (n.nodeType === 8) { const m = /^ox:(\d+(?:-\d+)?)$/.exec((n as Comment).data); at = m ? m[1] : null; n.remove(); continue; }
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
  const groups = new Map<string, Element[]>();
  for (const e of [...d.body.children]) { const i = /^(\d+(?:-\d+)?)/.exec(e.getAttribute('data-ox') ?? '')?.[1]; if (i !== undefined) (groups.get(i) ?? groups.set(i, []).get(i)!).push(e); }
  for (const [i, els] of groups) { const f = `${i}:${fingerprint(els)}`; for (const e of els) e.setAttribute('data-ox', f); }
  return d.body.innerHTML;
}

/** The original blocks a marker names: one ("4") or a run of them ("4-7", a list). */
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
const textOf = (el: string) => [...el.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g)].map(m => m[1]).join('').replace(/&(lt|gt|amp|quot|apos|#(\d+)|#x([0-9a-f]+));/gi, (_m, n: string, d?: string, h?: string) => (d ? String.fromCodePoint(+d) : h ? String.fromCodePoint(parseInt(h, 16)) : ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" } as Record<string, string>)[n.toLowerCase()])).replace(/\s+/g, ' ').trim();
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
export function restoreTable(fresh: string, orig: string | undefined): string {
  if (!orig || nameOf(orig) !== 'w:tbl' || nameOf(fresh) !== 'w:tbl') return fresh;
  const fk = kidsOf(fresh), ok = kidsOf(orig);
  const oPr = ok.find(k => nameOf(k) === 'w:tblPr'), oRows = rowsOf(orig), fRows = fk.filter(k => nameOf(k) === 'w:tr');
  const pair = pairRows(fRows, oRows);
  const oGrid = ok.find(x => nameOf(x) === 'w:tblGrid'), fGrid = fk.find(x => nameOf(x) === 'w:tblGrid');
  const cols = (g?: string) => (g ? kidsOf(g).map(c => Number(/\bw:w="(\d+)"/.exec(c)?.[1] ?? NaN)) : []), oc = cols(oGrid), fc = cols(fGrid);
  /* (a table fitted to its contents, as it was: Word works its columns out; the file's own are kept) */
  const fPr = fk.find(x => nameOf(x) === 'w:tblPr'), fitted = !!oPr && !!fPr && autoOf(oPr) && autoOf(fPr);
  const sameGrid = !!oGrid && oc.length > 0 && oc.length === fc.length && (fitted || oc.every((w, i) => Math.abs(w - fc[i]) <= Math.max(60, w * 0.06)));
  /* (a cell's grid that is only the editor's: left to the table) */
  const noGrid = (tc: string) => { const pr = kid(tc, 'w:tcPr'); return pr && onlyGrid(pr) ? make(tc, kidsOf(tc).map(y => (y === pr ? make(pr, kidsOf(pr).filter(z => nameOf(z) !== 'w:tcBorders')) : y))) : tc; };
  let r = 0;
  const out = fk.map(k => {
    if (nameOf(k) === 'w:tblPr') {
      if (!oPr) return k;
      /* (its width and fitting as Word wrote them, unless fitting to contents was turned on or off here) */
      /* (another style chosen here: the table's own borders and fill go with the old one) */
      const styleOf = (pr: string) => /\bw:val="([^"]*)"/.exec(kid(pr, 'w:tblStyle') ?? '')?.[1] ?? '';
      return withKids(oPr, k, [...(autoOf(oPr) === autoOf(k) ? ['w:tblStyle'] : ['w:tblStyle', 'w:tblW', 'w:tblLayout']), ...(styleOf(oPr) === styleOf(k) ? [] : ['w:tblBorders', 'w:shd'])], TBLPR);
    }
    /* the columns as Word wrote them while they are as many and about as wide (no more than rounding apart) */
    if (nameOf(k) === 'w:tblGrid') return sameGrid ? oGrid! : k;
    if (nameOf(k) !== 'w:tr') return k;
    const pj = pair[r++], o = pj === undefined ? undefined : oRows[pj];
    const oTrPr = o && kid(o, 'w:trPr');
    /* (a row not paired, or one with cells left out at its sides, is as written) */
    if (!o || (oTrPr && /<w:grid(Before|After)\b/.test(oTrPr))) return make(k, kidsOf(k).map(x => (nameOf(x) === 'w:tc' ? noGrid(x) : x)));
    const oCells = kidsOf(o).filter(x => nameOf(x) === 'w:tc'), oEx = kid(o, 'w:tblPrEx');
    let c = 0, rowKids = kidsOf(k);
    if (oTrPr) { const f = kid(k, 'w:trPr'); const pr = withKids(oTrPr, f ?? '<w:trPr/>', ['w:trHeight', 'w:tblHeader'], TRPR); rowKids = f ? rowKids.map(x => (x === f ? pr : x)) : [pr, ...rowKids]; }
    if (oEx && !kid(k, 'w:tblPrEx')) rowKids = [oEx, ...rowKids];
    rowKids = rowKids.map(x => {
      if (nameOf(x) !== 'w:tc') return x;
      const oc = oCells[c++], fPr = kid(x, 'w:tcPr'), oPr2 = kid(oc, 'w:tcPr');
      if (!fPr || !oPr2) return noGrid(x);
      /* the cell's borders and fill as Word wrote them while they show the same; its margins and alignment always */
      const take = ['w:cnfStyle', 'w:noWrap', 'w:tcMar', 'w:textDirection', 'w:tcFitText', 'w:vAlign', 'w:hideMark'];
      if (sameGrid) take.push('w:tcW');
      if (sides(oPr2) === sides(fPr)) take.push('w:tcBorders');
      if (fill(oPr2) === fill(fPr)) take.push('w:shd');
      const pr = withKids(fPr, oPr2, take, TCPR);
      /* (a table in the cell gets its own look back too) */
      const inner = kidsOf(oc).find(y => nameOf(y) === 'w:tbl'), t = kidsOf(x).find(y => nameOf(y) === 'w:tbl');
      return noGrid(make(x, kidsOf(x).map(y => (y === fPr ? pr : y === t ? restoreTable(y, inner) : y))));
    });
    return make(k, rowKids);
  });
  return make(fresh, out);
}

/* whether a content control can hold these blocks: rich text holds anything; plain text, a date, a list or a check box
   one paragraph; a repeating section, or one holding controls of its own, is not filled here */
function canHold(pr: string, content: string | undefined, blocks: number): boolean {
  const kinds = kidsOf(pr).map(nameOf);
  if (kinds.some(n => /^w15:(repeatingSection|repeatingSectionItem)$/.test(n)) || (content && /<w:sdt\b/.test(content))) return false;
  return !kinds.some(n => /^(w:text|w:date|w:dropDownList|w:comboBox|w14:checkbox|w:picture|w:equation|w:citation|w:bibliography)$/.test(n)) || blocks === 1;
}

/** A kept content control with blocks added here at its end or start put inside it (nothing when it cannot hold them,
 *  or the block is no content control: then they stay beside it). */
export function addInto(orig: string | undefined, extra: string, atEnd: boolean): string | undefined {
  if (!orig || nameOf(orig) !== 'w:sdt') return undefined;
  const pr = kid(orig, 'w:sdtPr'), content = kid(orig, 'w:sdtContent'), add = childrenOf(extra);
  if (!pr || !content || !add.length || !add.every(k => /^w:(p|tbl)$/.test(nameOf(k)))) return undefined;
  if (!canHold(pr, content, kidsOf(content).length + add.length)) return undefined;
  const now = kidsOf(content), all = atEnd ? [...now, ...add] : [...add, ...now];
  return make(orig, kidsOf(orig).map(k => (k === content ? make(content, all) : k)));
}

/** A block written new here, with what held it in the file laid back around it: a content control's settings (its
 *  link to stored data dropped, so what was typed here stays), a table's own look. */
export function around(made: string, orig: string | undefined, same: SameImage = () => false): string {
  if (!orig) return made;
  const kids = childrenOf(made);
  const firstTbl = (xs: string[]) => xs.findIndex(k => nameOf(k) === 'w:tbl');
  if (nameOf(orig) === 'w:tbl') { const t = firstTbl(kids); return kids.map((k, i) => (i === t ? restoreTable(k, orig) : k)).join(''); }
  if (nameOf(orig) === 'w:p') return floatBack(made, orig, same);
  if (nameOf(orig) !== 'w:sdt') return made;
  const pr = kid(orig, 'w:sdtPr'), end = kid(orig, 'w:sdtEndPr'), content = kid(orig, 'w:sdtContent');
  if (!pr || !kids.length || !kids.every(k => /^w:(p|tbl)$/.test(nameOf(k)))) return made;
  /* only a control that can hold what it now holds: rich text holds anything; plain text, a date, a list or a check box
     one paragraph; a repeating section, or one holding controls of its own, is written as its contents (they stay) */
  if (!canHold(pr, content, kids.length)) return made;
  const pr2 = make(pr, kidsOf(pr).filter(k => !/^(w|w15):dataBinding$/.test(nameOf(k)) && !/^w:(placeholder|showingPlcHdr)$/.test(nameOf(k))));
  /* a table in it keeps its look too; the empty paragraph after a last table goes after the control */
  const oTbl = content ? kidsOf(content).find(k => nameOf(k) === 'w:tbl') : undefined, t = firstTbl(kids);
  let inner = kids.map((k, i) => (i === t ? restoreTable(k, oTbl) : k)), after = '';
  if (inner.length > 1 && inner[inner.length - 1] === '<w:p/>' && nameOf(inner[inner.length - 2]) === 'w:tbl') { after = '<w:p/>'; inner = inner.slice(0, -1); }
  return `<w:sdt>${pr2}${end ?? ''}<w:sdtContent>${inner.join('')}</w:sdtContent></w:sdt>${after}`;
}

/** Whether a picture written here (by its relationship in the new document) is the one the original showed (by its
 *  relationship there). */
export type SameImage = (origId: string, madeId: string) => boolean;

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
const isFloatPic = (r: string) => nameOf(r) === 'w:r' && /<wp:anchor\b/.test(r) && /<pic:pic\b/.test(r) && !/<w:txbxContent\b/.test(r);
const isPic = (r: string) => nameOf(r) === 'w:r' && /<w:drawing\b/.test(r) && /<pic:pic\b/.test(r) && !/<w:txbxContent\b/.test(r);
const embedOf = (x: string) => /\br:embed="([^"]+)"/.exec(x)?.[1] ?? '';
const sizeOf = (x: string) => { const m = /<wp:extent\b[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/.exec(x); return m ? [Number(m[1]), Number(m[2])] : [0, 0]; };

/** A paragraph written new here, with its floating text boxes and pictures put back where Word had them: each box's
 *  anchor, position and wrapping as in the file, holding the text as it is now; each floating picture as in the file
 *  (at its new size, when it was resized here). When the boxes or pictures do not match one for one (one added or
 *  taken away here), all is as written. */
export function floatBack(made: string, orig: string, same: SameImage): string {
  const oRuns = kidsOf(orig), kids = childrenOf(made);
  /* the text boxes: the original's box runs, each holding the boxes written here in their order */
  const oBoxRuns = oRuns.filter(isBoxRun), boxParas = kids.filter(k => nameOf(k) === 'w:p' && /<w:txbxContent\b/.test(k));
  let out = kids;
  if (oBoxRuns.length) {
    const want = oBoxRuns.reduce((a, r) => a + boxesIn(r).shown.length, 0);
    const fresh = boxParas.map(bp => { const sp = spans(bp, 'w:txbxContent'); return sp.length === 1 ? bp.slice(sp[0].at, sp[0].end) : ''; });
    if (want && fresh.length === want && fresh.every(Boolean)) {
      let k = 0;
      const runs = oBoxRuns.map(r => {
        const b = boxesIn(r), mine = fresh.slice(k, k + b.shown.length); k += b.shown.length;
        /* (the older copy gets the same text, where it has as many boxes) */
        const all = [...b.shown.map((x, i) => ({ ...x, by: mine[i] })), ...(b.old.length === b.shown.length ? b.old.map((x, i) => ({ ...x, by: mine[i] })) : [])].sort((p, q) => p.at - q.at);
        return replaceSpans(r, all, all.map(x => x.by));
      });
      out = kids.filter(k2 => !boxParas.includes(k2));
      const host = out.findIndex(k2 => nameOf(k2) === 'w:p');
      if (host >= 0) { const h = out[host], hk = kidsOf(h), at = hk.findIndex(x => nameOf(x) !== 'w:pPr'); out[host] = make(h, at < 0 ? [...hk, ...runs] : [...hk.slice(0, at), ...runs, ...hk.slice(at)]); }
      else { const pPr = kid(orig, 'w:pPr'); out = [`<w:p>${pPr ?? ''}${runs.join('')}</w:p>`, ...out]; }
    }
  }
  /* the floating pictures: in the paragraph written here, its pictures one for one with the original's */
  const oPics = oRuns.filter(isPic);
  if (oPics.some(isFloatPic)) {
    const host = out.findIndex(k2 => nameOf(k2) === 'w:p' && /<pic:pic\b/.test(k2));
    if (host >= 0) {
      const hk = kidsOf(out[host]), fPics = hk.filter(isPic);
      if (fPics.length === oPics.length && oPics.every((o, i) => same(embedOf(o), embedOf(fPics[i])))) {
        out[host] = make(out[host], hk.map(x => {
          const i = fPics.indexOf(x); if (i < 0 || !isFloatPic(oPics[i])) return x;
          /* (resized here: the new size, on the anchor and on the picture) */
          const [ow, oh] = sizeOf(oPics[i]), [fw, fh] = sizeOf(x);
          if (!fw || !ow || (Math.abs(fw - ow) <= ow * 0.02 && Math.abs(fh - oh) <= oh * 0.02)) return oPics[i];
          return oPics[i].replace(/(<wp:extent\b[^>]*\bcx=")\d+("[^>]*\bcy=")\d+/, `$1${fw}$2${fh}`).replace(/(<a:ext\b[^>]*\bcx=")\d+("[^>]*\bcy=")\d+/, `$1${fw}$2${fh}`);
        }));
      }
    }
  }
  return out.join('');
}
