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

/* a cell's sides as the editor shows them (none, or a colour) and its fill: what the reader takes from the file */
const sides = (tc: string | undefined) => {
  const b = kid(tc, 'w:tcBorders');
  return ['top', 'right', 'bottom', 'left'].map(sd => {
    const e = kid(b, `w:${sd}`) ?? kid(b, `w:${sd === 'left' ? 'start' : sd === 'right' ? 'end' : ''}`);
    const v = e && /\bw:val="([^"]*)"/.exec(open(e))?.[1], c = e && /\bw:color="([0-9A-Fa-f]{6})"/.exec(open(e))?.[1];
    return !e || !v || /^(nil|none)$/.test(v) ? 'none' : (c ?? '000000').toUpperCase();
  }).join(',');
};
const fill = (pr: string | undefined) => { const e = kid(pr, 'w:shd'), f = e && /\bw:fill="([0-9A-Fa-f]{6})"/.exec(open(e))?.[1]; return f ? f.toUpperCase() : ''; };
const shape = (tr: string) => kidsOf(tr).filter(k => nameOf(k) === 'w:tc').map(tc => { const pr = kid(tc, 'w:tcPr'); return `${/w:val="(\d+)"/.exec(kid(pr, 'w:gridSpan') ?? '')?.[1] ?? 1}${kid(pr, 'w:vMerge') ? (/restart/.test(kid(pr, 'w:vMerge')!) ? 'r' : 'c') : ''}`; }).join(' ');

/** A table written new here, with the original's own look laid back on it: the table's borders, margins, indent and
 *  alignment; each row's settings and each cell's borders, fill, margins and alignment where the rows still match and
 *  the editor shows the same. What was changed here (width, fitting, style, heading rows, heights, a cell's borders or
 *  fill) stays as written. */
export function restoreTable(fresh: string, orig: string | undefined): string {
  if (!orig || nameOf(orig) !== 'w:tbl' || nameOf(fresh) !== 'w:tbl') return fresh;
  const fk = kidsOf(fresh), ok = kidsOf(orig);
  const oPr = ok.find(k => nameOf(k) === 'w:tblPr'), oRows = ok.filter(k => nameOf(k) === 'w:tr');
  let r = 0;
  const out = fk.map(k => {
    if (nameOf(k) === 'w:tblPr') {
      if (!oPr) return k;
      /* (its width and fitting as Word wrote them, unless fitting to contents was turned on or off here) */
      const autoOf = (pr: string) => { const lay = /\bw:type="(\w+)"/.exec(kid(pr, 'w:tblLayout') ?? '')?.[1]; return lay === 'autofit' || (!lay && /\bw:type="auto"/.test(kid(pr, 'w:tblW') ?? '')); };
      return withKids(oPr, k, autoOf(oPr) === autoOf(k) ? ['w:tblStyle'] : ['w:tblStyle', 'w:tblW', 'w:tblLayout'], TBLPR);
    }
    if (nameOf(k) !== 'w:tr') return k;
    const o = oRows[r++];
    /* (a row of the same cells, its spans and merges as they were; one with cells left out at its sides is left as written) */
    if (!o || shape(o) !== shape(k) || kidsOf(o).some(x => nameOf(x) !== 'w:tc' && nameOf(x) !== 'w:trPr' && nameOf(x) !== 'w:tblPrEx')) return k;
    const oTrPr = kid(o, 'w:trPr');
    if (oTrPr && /<w:grid(Before|After)\b/.test(oTrPr)) return k;
    const oCells = kidsOf(o).filter(x => nameOf(x) === 'w:tc');
    let c = 0, rowKids = kidsOf(k);
    if (oTrPr) { const f = kid(k, 'w:trPr'); const pr = withKids(oTrPr, f ?? '<w:trPr/>', ['w:trHeight', 'w:tblHeader'], TRPR); rowKids = f ? rowKids.map(x => (x === f ? pr : x)) : [pr, ...rowKids]; }
    rowKids = rowKids.map(x => {
      if (nameOf(x) !== 'w:tc') return x;
      const oc = oCells[c++], fPr = kid(x, 'w:tcPr'), oPr2 = kid(oc, 'w:tcPr');
      if (!fPr || !oPr2) return x;
      /* the cell's borders and fill as Word wrote them while they show the same; its margins and alignment always */
      const take = ['w:cnfStyle', 'w:noWrap', 'w:tcMar', 'w:textDirection', 'w:tcFitText', 'w:vAlign', 'w:hideMark'];
      if (sides(oc) === sides(x)) take.push('w:tcBorders');
      if (fill(oPr2) === fill(fPr)) take.push('w:shd');
      const pr = withKids(fPr, oPr2, take, TCPR);
      return make(x, kidsOf(x).map(y => (y === fPr ? pr : y)));
    });
    return make(k, rowKids);
  });
  return make(fresh, out);
}

/** A block written new here, with what held it in the file laid back around it: a content control's settings (its
 *  link to stored data dropped, so what was typed here stays), a table's own look. */
export function around(made: string, orig: string | undefined): string {
  if (!orig) return made;
  const kids = childrenOf(made);
  if (nameOf(orig) === 'w:tbl') return kids.map((k, i) => (i === 0 ? restoreTable(k, orig) : k)).join('');
  if (nameOf(orig) === 'w:sdt' && kids.length && kids.every(k => /^w:(p|tbl)$/.test(nameOf(k)))) {
    const pr = kid(orig, 'w:sdtPr'), end = kid(orig, 'w:sdtEndPr');
    if (!pr) return made;
    const pr2 = make(pr, kidsOf(pr).filter(k => nameOf(k) !== 'w:dataBinding' && !/^w:(placeholder|showingPlcHdr)$/.test(nameOf(k))));
    return `<w:sdt>${pr2}${end ?? ''}<w:sdtContent>${made}</w:sdtContent></w:sdt>`;
  }
  return made;
}
