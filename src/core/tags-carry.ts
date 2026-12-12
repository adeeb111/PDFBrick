// The tagged structure of the pages a new PDF takes from another one (extract, split, merge): the structure elements
// whose content is on those pages, in the source's reading order, with their alternate text, language and roles, and
// the parent tree that ties each page's marked content and annotations to them, numbered again so that a merged
// file's trees do not clash. pdf-lib's copyPages copies a page and what it draws only, so the parts used to come out
// untagged (no reading order, headings, tables or alternate text for a screen reader), and a merged file's added pages
// kept /StructParents numbers that pointed into the first file's tree.
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFNumber, PDFNull, PDFBool, PDFStream, PDFRawStream, PDFString, PDFHexString, type PDFObject, type PDFPage } from 'pdf-lib';

const N = (s: string) => PDFName.of(s);

/** A number tree's entries (/Nums, through its /Kids), key to value. */
function numsOf(tree: unknown, look: (o: unknown) => unknown, out = new Map<number, PDFObject>(), depth = 0): Map<number, PDFObject> {
  tree = look(tree);
  if (!(tree instanceof PDFDict) || depth > 30) return out;
  const nums = look(tree.get(N('Nums')));
  if (nums instanceof PDFArray) for (let k = 0; k + 1 < nums.size(); k += 2) { const key = look(nums.get(k)); if (key instanceof PDFNumber) out.set(key.asNumber(), nums.get(k + 1)); }
  const kids = look(tree.get(N('Kids')));
  if (kids instanceof PDFArray) for (const kid of kids.asArray()) numsOf(kid, look, out, depth + 1);
  return out;
}

/** Carries `src`'s structure for its pages `from`, copied one to one as `pages` of `out`. Elements with nothing left
 *  on the pages taken are left out; a page taken twice has its content tied to the structure once, where it is first.
 *  `out`'s own structure, when it has one (a merge), stays, and the new elements follow it. Made straight after the
 *  pages are copied (their annotations are paired with the source's one to one then); run once the rest is carried, so
 *  that a link taken off (one to a page not taken) is not tied to the structure. */
export function tagsCarrier(src: PDFDocument, out: PDFDocument, from: number[], pages: PDFPage[]): () => void {
  /* the pages and annotations taken: source reference to the copy (the first copy of a page taken twice) */
  const pageTo = new Map<string, PDFPage>(), annotTo = new Map<string, PDFRef>();
  from.forEach((s, k) => {
    const sp = src.getPage(s), key = sp.ref.toString();
    if (pageTo.has(key)) return;
    pageTo.set(key, pages[k]);
    const a = sp.node.Annots()?.asArray() ?? [], b = pages[k].node.Annots()?.asArray() ?? [];
    if (a.length === b.length) a.forEach((r, i) => { const o = b[i]; if (r instanceof PDFRef && o instanceof PDFRef) annotTo.set(r.toString(), o); });
  });
  return () => carryTags(src, out, pages, pageTo, annotTo);
}

function carryTags(src: PDFDocument, out: PDFDocument, pages: PDFPage[], pageTo: Map<string, PDFPage>, annotTo: Map<string, PDFRef>): void {
  const sctx = src.context, octx = out.context;
  const look = (o: unknown) => (o instanceof PDFRef ? sctx.lookup(o) : o);
  const root = look(src.catalog.get(N('StructTreeRoot')));
  /* (numbers a page or annotation was given in the source mean nothing here unless they are given again below) */
  const still = new Set<string>();
  for (const p of pages) {
    p.node.delete(N('StructParents'));
    for (const a of p.node.Annots()?.asArray() ?? []) { if (a instanceof PDFRef) still.add(a.toString()); const d = octx.lookup(a); if (d instanceof PDFDict) d.delete(N('StructParent')); }
  }
  for (const [k, v] of annotTo) if (!still.has(v.toString())) annotTo.delete(k);
  if (!(root instanceof PDFDict)) return;
  const kept = (pg: unknown) => pg instanceof PDFRef && pageTo.has(pg.toString());

  /* the new elements, by the source element they come from; and what each page's marked content and each annotation
     are tied to */
  const elemTo = new Map<PDFDict, PDFRef>(), byMcid = new Map<PDFPage, PDFObject[]>(), byAnnot = new Map<PDFRef, PDFRef>();
  const later: (() => void)[] = [], ids: [PDFString | PDFHexString, PDFRef][] = [];
  /* a value copied as it is (alternate text, attributes, a class): a page, an annotation or an element named in it is
     its copy here, or nothing */
  const copied = new Map<string, PDFRef>();
  const copy = (o: PDFObject | undefined, depth = 0): PDFObject => {
    if (o === undefined || depth > 50) return PDFNull;
    if (o instanceof PDFRef) {
      const key = o.toString(), t = sctx.lookup(o);
      if (pageTo.has(key)) return pageTo.get(key)!.ref;
      if (annotTo.has(key)) return annotTo.get(key)!;
      if (t instanceof PDFDict && elemTo.has(t)) return elemTo.get(t)!;
      if (t instanceof PDFDict && ['/Page', '/Pages', '/Annot', '/StructElem'].includes(String(t.get(N('Type'))))) return PDFNull;
      const had = copied.get(key); if (had) return had;
      const ref = octx.nextRef(); copied.set(key, ref);
      octx.assign(ref, copy(t, depth + 1));
      return ref;
    }
    if (o instanceof PDFRawStream) { const d = copy(o.dict, depth + 1) as PDFDict; return PDFRawStream.of(d, o.contents); }
    if (o instanceof PDFStream) return PDFNull;
    if (o instanceof PDFDict) { const d = octx.obj({}); for (const [k, v] of o.entries()) d.set(k, copy(v, depth + 1)); return d; }
    if (o instanceof PDFArray) { const a = octx.obj([]); for (const v of o.asArray()) a.push(copy(v, depth + 1)); return a; }
    return o;
  };

  const seen = new Set<PDFDict>();
  /** The element's copy, or undefined when nothing of it is on the pages taken. */
  const carry = (el: PDFDict, parent: PDFRef, page: unknown, depth: number): PDFRef | undefined => {
    if (seen.has(el) || depth > 200) return undefined;
    seen.add(el);
    const pg = el.get(N('Pg')) ?? page, ref = octx.nextRef(), kids: PDFObject[] = [];
    const k0 = el.get(N('K')), list = look(k0) instanceof PDFArray ? (look(k0) as PDFArray).asArray() : k0 === undefined ? [] : [k0];
    for (const kid of list) {
      const d = look(kid);
      if (d instanceof PDFNumber) {
        if (!kept(pg)) continue;
        kids.push(d);
        const at = pageTo.get((pg as PDFRef).toString())!, row = byMcid.get(at) ?? [];
        row[d.asNumber()] = ref; byMcid.set(at, row);
      } else if (d instanceof PDFDict) {
        const type = String(d.get(N('Type'))), kpg = d.get(N('Pg')) ?? pg;
        if (type === '/MCR') {
          const id = look(d.get(N('MCID')));
          /* (marked content inside a form XObject is tied through the XObject, which is a copy here: left out) */
          if (!kept(kpg) || !(id instanceof PDFNumber) || d.has(N('Stm'))) continue;
          const at = pageTo.get((kpg as PDFRef).toString())!;
          kids.push(octx.obj({ Type: 'MCR', Pg: at.ref, MCID: id }));
          const row = byMcid.get(at) ?? []; row[id.asNumber()] = ref; byMcid.set(at, row);
        } else if (type === '/OBJR') {
          const obj = d.get(N('Obj')), to = obj instanceof PDFRef ? annotTo.get(obj.toString()) : undefined;
          if (!kept(kpg) || !to) continue;
          kids.push(octx.obj({ Type: 'OBJR', Pg: pageTo.get((kpg as PDFRef).toString())!.ref, Obj: to }));
          byAnnot.set(to, ref);
        } else {
          const c = carry(d, ref, pg, depth + 1);
          if (c) kids.push(c);
        }
      }
    }
    if (!kids.length) return undefined;
    elemTo.set(el, ref);
    /* (its other entries once every element is known: an attribute may name another element) */
    later.push(() => {
      const d = octx.obj({});
      for (const [k, v] of el.entries()) if (!['P', 'K', 'Pg'].includes(k.decodeText())) d.set(k, copy(v));
      d.set(N('P'), parent);
      /* (the page its marked content is on, written on it even where it had it from an element above) */
      if (kept(pg)) d.set(N('Pg'), pageTo.get((pg as PDFRef).toString())!.ref);
      d.set(N('K'), kids.length === 1 ? kids[0] : octx.obj(kids));
      octx.assign(ref, d);
      const id = d.get(N('ID'));
      if (id instanceof PDFString || id instanceof PDFHexString) ids.push([id, ref]);
    });
    return ref;
  };

  /* out's structure, or a new one */
  let oroot = out.catalog.lookup(N('StructTreeRoot'));
  const fresh = !(oroot instanceof PDFDict);
  if (fresh) { oroot = octx.obj({ Type: 'StructTreeRoot' }); out.catalog.set(N('StructTreeRoot'), octx.register(oroot as PDFDict)); }
  const ort = oroot as PDFDict, rootRef = out.catalog.get(N('StructTreeRoot')) as PDFRef;
  const top = root.get(N('K')), tops = look(top) instanceof PDFArray ? (look(top) as PDFArray).asArray() : top === undefined ? [] : [top];
  const added: PDFRef[] = [];
  for (const t of tops) { const d = look(t); if (d instanceof PDFDict) { const c = carry(d, rootRef, undefined, 0); if (c) added.push(c); } }
  for (const f of later) f();
  if (!added.length && fresh) { out.catalog.delete(N('StructTreeRoot')); return; }

  const okids = ort.lookup(N('K')), had = okids instanceof PDFArray ? okids.asArray() : ort.get(N('K')) ? [ort.get(N('K'))!] : [];
  ort.set(N('K'), octx.obj([...had, ...added]));
  /* the parent tree: out's entries, then a number for each page taken and each annotation tied to an element */
  const ptree = numsOf(ort.get(N('ParentTree')), o => (o instanceof PDFRef ? octx.lookup(o) : o));
  const next = ort.lookup(N('ParentTreeNextKey'));
  let key = Math.max(next instanceof PDFNumber ? next.asNumber() : 0, ...[...ptree.keys()].map(k => k + 1), 0);
  for (const [page, row] of byMcid) { page.node.set(N('StructParents'), PDFNumber.of(key)); ptree.set(key++, octx.obj(Array.from(row, r => r ?? PDFNull))); }
  for (const [annot, el] of byAnnot) { const d = octx.lookup(annot); if (d instanceof PDFDict) { d.set(N('StructParent'), PDFNumber.of(key)); ptree.set(key++, el); } }
  const nums: PDFObject[] = [];
  for (const k of [...ptree.keys()].sort((a, b) => a - b)) nums.push(PDFNumber.of(k), ptree.get(k)!);
  ort.set(N('ParentTree'), octx.register(octx.obj({ Nums: octx.obj(nums) })));
  ort.set(N('ParentTreeNextKey'), PDFNumber.of(key));
  /* the elements' identifiers, which a reader finds them by (out's own first) */
  if (ids.length) {
    const have: [PDFString | PDFHexString, PDFObject][] = [], walk = (n: unknown, depth: number) => {
      n = n instanceof PDFRef ? octx.lookup(n) : n;
      if (!(n instanceof PDFDict) || depth > 30) return;
      const list = n.lookup(N('Names'));
      if (list instanceof PDFArray) for (let k = 0; k + 1 < list.size(); k += 2) { const s = list.lookup(k); if (s instanceof PDFString || s instanceof PDFHexString) have.push([s, list.get(k + 1)]); }
      const kids = n.lookup(N('Kids'));
      if (kids instanceof PDFArray) for (const kid of kids.asArray()) walk(kid, depth + 1);
    };
    walk(ort.get(N('IDTree')), 0);
    const taken = new Set(have.map(([s]) => s.decodeText())), all = [...have, ...ids.filter(([s]) => !taken.has(s.decodeText()))].sort((a, b) => (a[0].decodeText() < b[0].decodeText() ? -1 : a[0].decodeText() > b[0].decodeText() ? 1 : 0));
    ort.set(N('IDTree'), octx.register(octx.obj({ Names: octx.obj(all.flat()) })));
  }
  /* the source's own names for its roles and its attribute classes, where out has none of that name */
  for (const name of ['RoleMap', 'ClassMap']) {
    const theirs = root.lookup(N(name));
    if (!(theirs instanceof PDFDict)) continue;
    let ours = ort.lookup(N(name));
    if (!(ours instanceof PDFDict)) { ours = octx.obj({}); ort.set(N(name), ours as PDFDict); }
    for (const [k, v] of theirs.entries()) if (!(ours as PDFDict).has(k)) (ours as PDFDict).set(k, copy(v));
  }
  /* (marked as tagged, as the source was) */
  const mi = src.catalog.lookup(N('MarkInfo'));
  if (mi instanceof PDFDict && String(mi.get(N('Marked'))) === 'true') {
    let om = out.catalog.lookup(N('MarkInfo'));
    if (!(om instanceof PDFDict)) { om = octx.obj({}); out.catalog.set(N('MarkInfo'), om as PDFDict); }
    (om as PDFDict).set(N('Marked'), PDFBool.True);
  }
}
