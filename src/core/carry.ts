// What a new PDF made from another one's pages must take along besides the pages: the bookmarks that open those
// pages, the form the fields on them belong to, and their page labels. pdf-lib's copyPages copies a page and what it
// draws, nothing that hangs off the document, so split, extract, merge and the new layouts used to drop all three.
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFNumber, PDFString, PDFHexString, PDFNull, PDFObjectCopier, type PDFObject, type PDFPage } from 'pdf-lib';
import { collectGarbage } from './gc';

/** One bookmark, read from a file: its title, the page it opens (by index in that file) and how. */
export interface Mark { title: string; page?: number; view: PDFObject[]; uri?: string; color?: PDFObject; flags?: number; open: boolean; kids: Mark[] }

const text = (o: unknown) => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : '');

/** Looks a name up in a name tree (the file's /Names /Dests). */
function inNameTree(node: unknown, name: string, depth = 0): unknown {
  if (!(node instanceof PDFDict) || depth > 30) return undefined;
  const names = node.lookup(PDFName.of('Names'));
  if (names instanceof PDFArray) for (let k = 0; k + 1 < names.size(); k += 2) if (text(names.lookup(k)) === name) return names.lookup(k + 1);
  const kids = node.lookup(PDFName.of('Kids'));
  if (kids instanceof PDFArray) for (let k = 0; k < kids.size(); k++) { const v = inNameTree(kids.lookup(k), name, depth + 1); if (v !== undefined) return v; }
  return undefined;
}

/** A destination written as a name, looked up in the file's named destinations. */
export function named(doc: PDFDocument, d: unknown): unknown {
  const key = d instanceof PDFName ? d.decodeText() : text(d);
  if (!key) return d;
  const old = doc.catalog.lookup(PDFName.of('Dests'));
  let v: unknown = old instanceof PDFDict ? old.lookup(PDFName.of(key)) : undefined;
  if (v === undefined) { const names = doc.catalog.lookup(PDFName.of('Names')); if (names instanceof PDFDict) v = inNameTree(names.lookup(PDFName.of('Dests')), key); }
  if (v instanceof PDFRef) v = doc.context.lookup(v);
  return v instanceof PDFDict ? v.lookup(PDFName.of('D')) : v;
}

/** The bookmarks of a file as a tree, each with the page it opens. */
export function readOutline(doc: PDFDocument): Mark[] {
  const root = doc.catalog.lookup(PDFName.of('Outlines'));
  if (!(root instanceof PDFDict)) return [];
  const pageOf = new Map(doc.getPages().map((p, i) => [p.ref.toString(), i]));
  const seen = new Set<unknown>();
  const level = (parent: PDFDict, depth: number): Mark[] => {
    const out: Mark[] = [];
    let item = parent.lookup(PDFName.of('First'));
    while (item instanceof PDFDict && !seen.has(item) && depth < 50) {
      seen.add(item);
      const m: Mark = { title: text(item.lookup(PDFName.of('Title'))), view: [], open: false, kids: [] };
      let dest: unknown = item.lookup(PDFName.of('Dest'));
      const act = item.lookup(PDFName.of('A'));
      if (dest === undefined && act instanceof PDFDict) {
        const s = act.get(PDFName.of('S'))?.toString();
        if (s === '/GoTo') dest = act.lookup(PDFName.of('D'));
        else if (s === '/URI') m.uri = text(act.lookup(PDFName.of('URI')));
      }
      dest = named(doc, dest);
      if (dest instanceof PDFArray && dest.size()) {
        const target = dest.get(0);
        const page = target instanceof PDFRef ? pageOf.get(target.toString()) : target instanceof PDFNumber ? target.asNumber() : undefined;
        if (page !== undefined) { m.page = page; m.view = dest.asArray().slice(1).filter(v => v instanceof PDFName || v instanceof PDFNumber || v === PDFNull); }
      }
      const c = item.lookup(PDFName.of('C')), f = item.lookup(PDFName.of('F')), n = item.lookup(PDFName.of('Count'));
      if (c instanceof PDFArray) m.color = c.clone();
      if (f instanceof PDFNumber) m.flags = f.asNumber();
      m.open = n instanceof PDFNumber && n.asNumber() > 0;
      m.kids = level(item, depth + 1);
      out.push(m);
      item = item.lookup(PDFName.of('Next'));
    }
    return out;
  };
  return level(root, 0);
}

/** The bookmarks with each page moved to its new place; a bookmark whose page is gone is left out, and its own
 *  bookmarks move up a level so none of the kept pages lose theirs. A web-address bookmark stays. */
export function moveOutline(marks: Mark[], to: (page: number) => number | undefined, keepView = true): Mark[] {
  const out: Mark[] = [];
  for (const m of marks) {
    const kids = moveOutline(m.kids, to, keepView);
    const page = m.page === undefined ? undefined : to(m.page);
    if (page !== undefined || m.uri) out.push({ ...m, page, view: keepView ? m.view : [], kids });
    else out.push(...kids);
  }
  return out;
}

/** Writes the bookmarks into a file, replacing any it had. Pages are by index in that file (or in `pages`, given
 *  after pages were removed: pdf-lib's own page list is not updated by removePage). */
export function writeOutline(doc: PDFDocument, marks: Mark[], pages: PDFPage[] = doc.getPages()) {
  const ctx = doc.context;
  if (!marks.length) { doc.catalog.delete(PDFName.of('Outlines')); return; }
  const shown = (l: Mark[]): number => l.reduce((n, m) => n + 1 + (m.open ? shown(m.kids) : 0), 0);
  const rootRef = ctx.nextRef();
  const put = (list: Mark[], parent: PDFRef) => {
    const refs = list.map(() => ctx.nextRef());
    list.forEach((m, k) => {
      const d: Record<string, PDFObject> = { Title: PDFHexString.fromText(m.title), Parent: parent };
      if (k > 0) d.Prev = refs[k - 1];
      if (k < list.length - 1) d.Next = refs[k + 1];
      if (m.page !== undefined && pages[m.page]) d.Dest = ctx.obj([pages[m.page].ref, ...(m.view.length ? m.view : [PDFName.of('Fit')])]);
      else if (m.uri) d.A = ctx.obj({ S: 'URI', URI: PDFString.of(m.uri) });
      if (m.color) d.C = m.color;
      if (m.flags) d.F = PDFNumber.of(m.flags);
      if (m.kids.length) {
        const kids = put(m.kids, refs[k]);
        d.First = kids[0]; d.Last = kids[kids.length - 1];
        d.Count = PDFNumber.of(m.open ? shown(m.kids) : -m.kids.length);
      }
      ctx.assign(refs[k], ctx.obj(d));
    });
    return refs;
  };
  const top = put(marks, rootRef);
  ctx.assign(rootRef, ctx.obj({ Type: 'Outlines', First: top[0], Last: top[top.length - 1], Count: shown(marks) }));
  doc.catalog.set(PDFName.of('Outlines'), rootRef);
}

/** The file's page label ranges, from a list in one piece or in parts (Kids), in page order. */
export function labelRanges(doc: PDFDocument): { from: number; dict: PDFDict }[] {
  const ranges: { from: number; dict: PDFDict }[] = [], seen = new Set<unknown>();
  const todo: unknown[] = [doc.catalog.lookup(PDFName.of('PageLabels'))];
  while (todo.length) {
    const node = todo.pop();
    if (!(node instanceof PDFDict) || seen.has(node)) continue;
    seen.add(node);
    const nums = node.lookup(PDFName.of('Nums')), kids = node.lookup(PDFName.of('Kids'));
    if (nums instanceof PDFArray) for (let k = 0; k + 1 < nums.size(); k += 2) {
      const from = nums.lookup(k), dict = nums.lookup(k + 1);
      if (from instanceof PDFNumber && dict instanceof PDFDict) ranges.push({ from: from.asNumber(), dict });
    }
    if (kids instanceof PDFArray) for (let k = 0; k < kids.size(); k++) todo.push(kids.lookup(k));
  }
  return ranges.sort((a, b) => a.from - b.from);
}

/** Each page's label (its style, prefix and number), read from the file's /PageLabels; null when it has none. */
export function readLabels(doc: PDFDocument): { style: string; prefix: string; n: number }[] | null {
  const ranges = labelRanges(doc);
  if (!ranges.length) return null;
  const str = (d: PDFDict, key: string) => { const v = d.lookup(PDFName.of(key)); return v instanceof PDFName ? v.decodeText() : text(v); };
  return doc.getPages().map((_, i) => {
    const r = [...ranges].reverse().find(x => x.from <= i);
    /* (before the first range: plain numbers) */
    if (!r) return { style: 'D', prefix: '', n: i + 1 };
    const st = r.dict.lookup(PDFName.of('St'));
    return { style: str(r.dict, 'S'), prefix: str(r.dict, 'P'), n: (st instanceof PDFNumber ? st.asNumber() : 1) + Math.max(0, i - r.from) };
  });
}

/** Writes one label per page, as ranges (a page joins the range before it when it carries on its numbering). */
export function writeLabels(doc: PDFDocument, own: { style: string; prefix: string; n: number }[]) {
  const out: unknown[] = [];
  own.forEach((l, j) => {
    const prev = own[j - 1];
    if (prev && l.style === prev.style && l.prefix === prev.prefix && (!l.style || l.n === prev.n + 1)) return;
    const d: Record<string, PDFObject> = {};
    if (l.style) d.S = PDFName.of(l.style);
    if (l.prefix) d.P = PDFHexString.fromText(l.prefix);
    if (l.n !== 1) d.St = PDFNumber.of(l.n);
    out.push(j, doc.context.obj(d));
  });
  doc.catalog.set(PDFName.of('PageLabels'), doc.context.obj({ Nums: out as never }));
}

/** Annotations on a copied page point at pages: their own (/P) and, for a link, the page it opens. pdf-lib copies
 *  each page pointed at as a second, unused copy of the whole page (with all it draws, even a page that was left
 *  out). Each pointer is set to the real page in the new file; a link to a page that was left out is removed, as it
 *  would open nothing. The unused copies then go with the garbage. */
function fixPageRefs(out: PDFDocument, pages: PDFPage[]) {
  const ctx = out.context, real = new Map<string, PDFRef>(), same = new Map<string, PDFPage[]>();
  for (const p of out.getPages()) {
    real.set(p.ref.toString(), p.ref);
    // a stray copy shares its content with the page it copies (one copy of each content stream is made per call)
    const c = p.node.get(PDFName.of('Contents'));
    if (c) { const k = c.toString(); same.set(k, [...(same.get(k) ?? []), p]); }
  }
  const pageFor = (r: unknown): PDFRef | undefined => {
    if (!(r instanceof PDFRef)) return undefined;
    if (real.has(r.toString())) return r;
    const d = ctx.lookup(r), c = d instanceof PDFDict ? d.get(PDFName.of('Contents')) : undefined;
    const like = (c && same.get(c.toString())) || [];
    if (like.length < 2) return like[0]?.ref;
    /* several pages drawn from one content: the one with the same fonts and pictures too (alike in both, they look the same) */
    const res = (d as PDFDict).get(PDFName.of('Resources'))?.toString();
    return like.find(p => p.node.get(PDFName.of('Resources'))?.toString() === res)?.ref;
  };
  for (const p of pages) {
    const annots = p.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    const keep = annots.asArray().filter(r => {
      const a = ctx.lookup(r);
      if (!(a instanceof PDFDict)) return false;
      if (a.has(PDFName.of('P'))) a.set(PDFName.of('P'), p.ref);
      const act = a.lookup(PDFName.of('A'));
      const dest = a.lookup(PDFName.of('Dest')) ?? (act instanceof PDFDict && act.get(PDFName.of('S'))?.toString() === '/GoTo' ? act.lookup(PDFName.of('D')) : undefined);
      if (!(dest instanceof PDFArray) || !(dest.get(0) instanceof PDFRef)) return true;
      const to = pageFor(dest.get(0));
      if (!to) return false;
      dest.set(0, to);
      return true;
    });
    if (keep.length !== annots.size()) { if (keep.length) p.node.set(PDFName.of('Annots'), ctx.obj(keep)); else p.node.delete(PDFName.of('Annots')); }
  }
}

/** The form fields whose boxes are on the copied pages join the new file's form, with only those boxes. Fields with
 *  the same name as one already in the file get a number after the name, so two forms merged keep their own answers. */
function carryForm(src: PDFDocument, out: PDFDocument, pages: PDFPage[]) {
  const sAcro = src.catalog.lookup(PDFName.of('AcroForm'));
  if (!(sAcro instanceof PDFDict)) return;
  const ctx = out.context, kept = new Set<string>(), roots: PDFRef[] = [];
  for (const p of pages) {
    const annots = p.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    for (const r of annots.asArray()) {
      const a = r instanceof PDFRef ? ctx.lookup(r) : undefined;
      if (!(r instanceof PDFRef) || !(a instanceof PDFDict) || a.get(PDFName.of('Subtype'))?.toString() !== '/Widget') continue;
      kept.add(r.toString());
      // up to the field at the top of the name tree
      let ref = r, node: PDFDict = a, guard = 0;
      while (guard++ < 50) { const up = node.get(PDFName.of('Parent')), d = up instanceof PDFRef ? ctx.lookup(up) : undefined; if (!(up instanceof PDFRef) || !(d instanceof PDFDict)) break; ref = up; node = d; }
      if (!node.has(PDFName.of('T')) && !node.has(PDFName.of('FT'))) continue;
      if (!roots.some(x => x.toString() === ref.toString())) roots.push(ref);
    }
  }
  if (!roots.length) return;
  // a field's boxes on pages that were not copied are dropped from it (they would carry those pages along)
  const prune = (d: PDFDict, depth: number): boolean => {
    const kids = d.lookup(PDFName.of('Kids'));
    if (!(kids instanceof PDFArray)) return true;
    const left = kids.asArray().filter(k => {
      const kd = k instanceof PDFRef ? ctx.lookup(k) : undefined;
      if (!(kd instanceof PDFDict)) return false;
      if (kd.get(PDFName.of('Subtype'))?.toString() === '/Widget' && !kd.has(PDFName.of('Kids'))) return kept.has(k.toString());
      return depth < 50 && prune(kd, depth + 1);
    });
    d.set(PDFName.of('Kids'), ctx.obj(left));
    return left.length > 0;
  };
  let acro = out.catalog.lookup(PDFName.of('AcroForm'));
  const copier = PDFObjectCopier.for(src.context, ctx);
  if (!(acro instanceof PDFDict)) {
    acro = ctx.obj({ Fields: [] });
    for (const key of ['DA', 'DR', 'Q', 'NeedAppearances']) { const v = sAcro.get(PDFName.of(key)); if (v) (acro as PDFDict).set(PDFName.of(key), copier.copy(v)); }
    out.catalog.set(PDFName.of('AcroForm'), ctx.register(acro as PDFDict));
  } else {
    // fonts the added fields name must be in the form's resources
    const sFonts = (sAcro.lookup(PDFName.of('DR')) as PDFDict | undefined)?.lookup(PDFName.of('Font'));
    if (sFonts instanceof PDFDict) {
      let dr = acro.lookup(PDFName.of('DR'));
      if (!(dr instanceof PDFDict)) { dr = ctx.obj({}); acro.set(PDFName.of('DR'), dr as PDFDict); }
      let fonts = (dr as PDFDict).lookup(PDFName.of('Font'));
      if (!(fonts instanceof PDFDict)) { fonts = ctx.obj({}); (dr as PDFDict).set(PDFName.of('Font'), fonts as PDFDict); }
      for (const [k, v] of sFonts.entries()) if (!(fonts as PDFDict).has(k)) (fonts as PDFDict).set(k, copier.copy(v));
    }
    if (sAcro.get(PDFName.of('NeedAppearances'))) acro.set(PDFName.of('NeedAppearances'), copier.copy(sAcro.get(PDFName.of('NeedAppearances'))!));
  }
  let fields = (acro as PDFDict).lookup(PDFName.of('Fields'));
  if (!(fields instanceof PDFArray)) { fields = ctx.obj([]); (acro as PDFDict).set(PDFName.of('Fields'), fields as PDFArray); }
  const list = fields as PDFArray, names = new Set(list.asArray().map(r => text((ctx.lookup(r) as PDFDict | undefined)?.lookup(PDFName.of('T')))));
  for (const ref of roots) {
    const d = ctx.lookup(ref) as PDFDict;
    if (!prune(d, 0)) continue;
    const t = text(d.lookup(PDFName.of('T')));
    if (t && names.has(t)) {
      let k = 2; while (names.has(`${t} (${k})`)) k++;
      d.set(PDFName.of('T'), PDFHexString.fromText(`${t} (${k})`));
      names.add(`${t} (${k})`);
    } else names.add(t);
    list.push(ref);
  }
}

/** After pages of `src` were copied into `out` (as `pages`, from the source pages `from`): their bookmarks, form
 *  fields and page labels go with them, and nothing that only the left-out pages used stays in the file. `at` is
 *  where the copied pages start in `out` (after its own pages when merging). */
export function carryAlong(src: PDFDocument, out: PDFDocument, from: number[], pages: PDFPage[], at = 0) {
  fixPageRefs(out, pages);
  carryForm(src, out, pages);
  const where = new Map<number, number>();
  from.forEach((s, k) => { if (!where.has(s)) where.set(s, at + k); });
  const moved = moveOutline(readOutline(src), p => where.get(p));
  if (moved.length) writeOutline(out, [...readOutline(out), ...moved]);
  const sl = readLabels(src), ol = readLabels(out);
  if (sl || ol) {
    const n = out.getPageCount(), own = ol ?? Array.from({ length: at }, (_, i) => ({ style: 'D', prefix: '', n: i + 1 }));
    const added = from.map((s, k) => (sl ? sl[s] : { style: 'D', prefix: '', n: at + k + 1 }));
    writeLabels(out, [...own.slice(0, at), ...added].slice(0, n));
  }
  collectGarbage(out);
}
