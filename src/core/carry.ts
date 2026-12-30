// What a new PDF made from another one's pages must take along besides the pages: the bookmarks that open those
// pages, the form the fields on them belong to, and their page labels. pdf-lib's copyPages copies a page and what it
// draws, nothing that hangs off the document, so split, extract, merge and the new layouts used to drop all three.
import { uriString } from './info-date';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFNumber, PDFString, PDFHexString, PDFNull, PDFBool, PDFObjectCopier, type PDFObject, type PDFPage } from 'pdf-lib';
import { ART_KEYS, collectGarbage } from './gc';
import { tagsCarrier } from './tags-carry';

/** One bookmark, read from a file: its title, the page it opens (by index in that file) and how. */
export interface Mark { title: string; page?: number; view: PDFObject[]; uri?: string; color?: PDFObject; flags?: number; open: boolean; kids: Mark[]; /** another kind of action (another file, a menu command), with the file it was read from */ action?: { dict: PDFDict; doc: PDFDocument }; /** the bookmark as the file has it */ item?: PDFDict; /** written back into the file it was read from as `item` has it (where it opens, colour, everything): only its title and place in the list are new */ own?: boolean }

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
      const m: Mark = { title: text(item.lookup(PDFName.of('Title'))), view: [], open: false, kids: [], item };
      let dest: unknown = item.lookup(PDFName.of('Dest'));
      const act = item.lookup(PDFName.of('A'));
      if (dest === undefined && act instanceof PDFDict) {
        const s = act.get(PDFName.of('S'))?.toString();
        if (s === '/GoTo') dest = act.lookup(PDFName.of('D'));
        else if (s === '/URI') m.uri = text(act.lookup(PDFName.of('URI')));
        else if (s) m.action = { dict: act, doc };
      }
      dest = named(doc, dest);
      if (dest instanceof PDFDict) dest = dest.lookup(PDFName.of('D'));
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
    if (page !== undefined || m.uri || m.action) out.push({ ...m, page, view: keepView ? m.view : [], kids });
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
  /* a closed bookmark counts all below it, at every level */
  const all = (l: Mark[]): number => l.reduce((n, m) => n + 1 + all(m.kids), 0);
  const rootRef = ctx.nextRef();
  const put = (list: Mark[], parent: PDFRef) => {
    const refs = list.map(() => ctx.nextRef());
    list.forEach((m, k) => {
      const d: Record<string, PDFObject> = {};
      if (m.own && m.item) for (const [key, v] of m.item.entries()) if (!['Prev', 'Next', 'First', 'Last', 'Count'].includes(key.decodeText())) d[key.decodeText()] = v;
      d.Title = PDFHexString.fromText(m.title); d.Parent = parent;
      if (k > 0) d.Prev = refs[k - 1];
      if (k < list.length - 1) d.Next = refs[k + 1];
      if (m.own && m.item) { /* as it was */ }
      else if (m.page !== undefined && pages[m.page]) d.Dest = ctx.obj([pages[m.page].ref, ...(m.view.length ? m.view : [PDFName.of('Fit')])]);
      else if (m.uri) d.A = ctx.obj({ S: 'URI', URI: uriString(m.uri) });
      else if (m.action) d.A = m.action.doc.context === ctx ? m.action.dict : PDFObjectCopier.for(m.action.doc.context, ctx).copy(m.action.dict);
      if (m.color) d.C = m.color;
      if (m.flags) d.F = PDFNumber.of(m.flags);
      if (m.kids.length) {
        const kids = put(m.kids, refs[k]);
        d.First = kids[0]; d.Last = kids[kids.length - 1];
        d.Count = PDFNumber.of(m.open ? shown(m.kids) : -all(m.kids));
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

/** Where a destination of `doc` goes, written in any of its forms (a page, a page number, a name, a dictionary):
 *  the page's index in `doc` and the view after it. null: it names no page of the file, so it opens nothing.
 *  undefined: it cannot be read here (a name the file does not list). */
function destOf(doc: PDFDocument, d: unknown, pageOf: Map<string, number>): { page: number; view: PDFObject[] } | null | undefined {
  if (d === undefined) return undefined;
  let v = named(doc, d);
  if (v instanceof PDFDict) v = v.lookup(PDFName.of('D'));
  if (!(v instanceof PDFArray) || !v.size()) return undefined;
  const first = v.get(0), n = doc.getPageCount();
  const page = first instanceof PDFRef ? pageOf.get(first.toString()) : first instanceof PDFNumber && Number.isInteger(first.asNumber()) ? first.asNumber() : undefined;
  if (page === undefined) return first instanceof PDFRef ? null : undefined;
  if (page < 0 || page >= n) return null;
  return { page, view: v.asArray().slice(1).filter(x => x instanceof PDFName || x instanceof PDFNumber || x === PDFNull) };
}

/** The page (by index in `doc`) and view a destination opens, in any of its forms; undefined when it opens none. */
export function destPage(doc: PDFDocument, d: unknown): { page: number; view: PDFObject[] } | undefined {
  return destOf(doc, d, new Map(doc.getPages().map((p, i) => [p.ref.toString(), i]))) ?? undefined;
}

/** Annotations on copied pages point at pages: their own (/P) and, for a link, the page it opens (in /Dest, in a
 *  GoTo /A, or in a GoTo of its /AA). pdf-lib copies each page pointed at as a second, unused copy of the whole page,
 *  so each destination is read from the source annotation (page reference, page number, name or dictionary) and
 *  written again as the page it went to in `out` (`to`, by the source page's index). A link to a page that was not
 *  carried is removed, as it would open nothing; an extra action of that kind is dropped from the annotation. A name the
 *  source does not list opened nothing there, but could open a page of `out` that has that name: it goes too. Pages
 *  `pages` were copied from `src` pages `from`, one to one. The unused copies then go with the garbage. */
export function fixLinks(src: PDFDocument, out: PDFDocument, from: number[], pages: PDFPage[], to: (srcIndex: number) => PDFRef | undefined) {
  const ctx = out.context, pageOf = new Map(src.getPages().map((p, i) => [p.ref.toString(), i]));
  const goTo = (act: unknown) => act instanceof PDFDict && act.get(PDFName.of('S'))?.toString() === '/GoTo';
  /* the new destination: true to leave it, false when it opens nothing here */
  let unlisted = false;
  const remap = (srcDest: unknown, set: (d: PDFArray) => void): boolean => {
    const where = destOf(src, srcDest, pageOf);
    unlisted = where === undefined && src !== out && (srcDest instanceof PDFName || srcDest instanceof PDFString || srcDest instanceof PDFHexString);
    if (unlisted) return false;
    if (where === undefined) return true;
    const ref = where ? to(where.page) : undefined;
    if (!ref || !where) return false;
    set(ctx.obj([ref, ...where.view]) as PDFArray);
    return true;
  };
  /* pages of this same file, or a link that opened nothing before: one that opens nothing now but has a frame round it
     (as LaTeX draws them, and any link that does not say) keeps the frame, so the page looks as it did; without one it
     goes */
  const framed = (a: PDFDict): boolean => {
    if ((src !== out && !unlisted) || a.get(PDFName.of('Subtype'))?.toString() !== '/Link') return false;
    const bs = a.lookup(PDFName.of('BS')), b = a.lookup(PDFName.of('Border')), wide = bs instanceof PDFDict ? bs.lookup(PDFName.of('W')) : b instanceof PDFArray ? b.lookup(2) : undefined;
    if (!a.has(PDFName.of('AP')) && wide instanceof PDFNumber && wide.asNumber() <= 0) return false;
    for (const k of ['Dest', 'A', 'AA', 'PA']) a.delete(PDFName.of(k));
    return true;
  };
  pages.forEach((p, k) => {
    const annots = p.node.lookup(PDFName.of('Annots')), sAnnots = src.getPage(from[k]).node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) return;
    const paired = sAnnots instanceof PDFArray && sAnnots.size() === annots.size();
    const keep = annots.asArray().filter((r, j) => {
      const a = ctx.lookup(r), s = paired ? (sAnnots as PDFArray).lookup(j) : undefined;
      if (!(a instanceof PDFDict)) return false;
      if (a.has(PDFName.of('P'))) a.set(PDFName.of('P'), p.ref);
      if (!(s instanceof PDFDict)) return true;
      const sAct = s.lookup(PDFName.of('A')), act = a.lookup(PDFName.of('A'));
      if (s.has(PDFName.of('Dest')) && !remap(s.lookup(PDFName.of('Dest')), d => a.set(PDFName.of('Dest'), d))) return framed(a);
      if (goTo(sAct) && act instanceof PDFDict && !remap(sAct instanceof PDFDict ? sAct.lookup(PDFName.of('D')) : undefined, d => act.set(PDFName.of('D'), d))) return framed(a);
      const sAA = s.lookup(PDFName.of('AA')), aa = a.lookup(PDFName.of('AA'));
      if (sAA instanceof PDFDict && aa instanceof PDFDict) for (const [key, v] of sAA.entries()) {
        const sv = sAA.lookup(key), av = aa.lookup(key);
        if (v && goTo(sv) && av instanceof PDFDict && !remap((sv as PDFDict).lookup(PDFName.of('D')), d => av.set(PDFName.of('D'), d))) aa.delete(key);
      }
      return true;
    });
    if (keep.length !== annots.size()) { if (keep.length) p.node.set(PDFName.of('Annots'), ctx.obj(keep)); else p.node.delete(PDFName.of('Annots')); }
  });
}

/** What PDFBrick drew on a page is listed with it (PDFBrickArt), so the next save takes it out before drawing it again:
 *  a copy's is listed for the copy too, or its old text stays under the new. */
function artOf(doc: PDFDocument, from: PDFRef, copy: PDFPage) {
  for (const key of ART_KEYS) {
    const list = doc.catalog.lookup(key), was = (doc.context.lookup(from) as PDFDict | undefined)?.lookup(PDFName.of('Contents')), now = copy.node.lookup(PDFName.of('Contents'));
    if (!(list instanceof PDFArray) || !(was instanceof PDFArray) || !(now instanceof PDFArray)) continue;
    const items = list.asArray(), more: PDFRef[] = [];
    for (let k = 0; k + 1 < items.length; k += 2) {
      if (items[k].toString() !== from.toString()) continue;
      const at = was.asArray().findIndex(x => x.toString() === items[k + 1].toString()), own = at >= 0 && at < now.size() ? now.get(at) : undefined;
      if (own instanceof PDFRef) more.push(copy.ref, own);
    }
    for (const r of more) list.push(r);
  }
}

/** Copies of pages of `doc` put into `doc` itself at `at` (a page or slide duplicated), in order. pdf-lib copies every
 *  page a link on them points at as a second, unused copy, so their links would open those stray copies: each link
 *  opens the file's own page again (fixLinks), and the stray copies go. Returns the new pages. */
export async function duplicatePages(doc: PDFDocument, indexes: number[], at: number): Promise<PDFPage[]> {
  const copies = await doc.copyPages(doc, indexes), own = doc.getPages().map(p => p.ref);
  fixLinks(doc, doc, indexes, copies, s => own[s]);
  copies.forEach((p, k) => { artOf(doc, own[indexes[k]], p); doc.insertPage(at + k, p); });
  collectGarbage(doc);
  return copies;
}

/** The form fields whose boxes are on the copied pages join the new file's form, with only those boxes. Fields with
 *  the same name as one already in the file get a number after the name, so two forms merged keep their own answers.
 *  `from`: the source page each copied page came from, so the form's calculation order (/CO) can come along. */
export function carryForm(src: PDFDocument, out: PDFDocument, pages: PDFPage[], from?: number[]) {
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
    // the form's default look (font, size, alignment) goes onto each added field that has none of its own, as the
    // file's own form keeps its defaults
    for (const key of ['DA', 'Q']) {
      const v = sAcro.get(PDFName.of(key));
      if (v) for (const ref of roots) { const d = ctx.lookup(ref); if (d instanceof PDFDict && !d.has(PDFName.of(key))) d.set(PDFName.of(key), copier.copy(v)); }
    }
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
  // a signature signed the old file's bytes and would be shown as broken in the new one: its look stays, the
  // signature itself does not (as in placeFields)
  const unsign = (d: PDFDict, depth: number, above = false) => {
    const ft = d.get(PDFName.of('FT')), sig = ft ? ft.toString() === '/Sig' : above;
    if (sig) d.delete(PDFName.of('V'));
    const kids = d.lookup(PDFName.of('Kids'));
    if (kids instanceof PDFArray && depth < 50) for (let k = 0; k < kids.size(); k++) { const kd = kids.lookup(k); if (kd instanceof PDFDict) unsign(kd, depth + 1, sig); }
  };
  for (const ref of roots) {
    const d = ctx.lookup(ref) as PDFDict;
    if (!prune(d, 0)) continue;
    unsign(d, 0);
    const t = text(d.lookup(PDFName.of('T')));
    if (t && names.has(t)) {
      let k = 2; while (names.has(`${t} (${k})`)) k++;
      d.set(PDFName.of('T'), PDFHexString.fromText(`${t} (${k})`));
      names.add(`${t} (${k})`);
    } else names.add(t);
    list.push(ref);
  }
  if (from) carryOrder(src, out, sAcro, acro as PDFDict, pages, from);
}

/** The order calculated fields are worked out in (/CO) comes with the fields that came along, after any order the
 *  file already has. A copied box and its field are matched to the source's by walking both up from the same box. */
function carryOrder(src: PDFDocument, out: PDFDocument, sAcro: PDFDict, acro: PDFDict, pages: PDFPage[], from: number[]) {
  const sco = sAcro.lookup(PDFName.of('CO'));
  if (!(sco instanceof PDFArray) || !sco.size()) return;
  const ctx = out.context, srcPages = src.getPages(), map = new Map<string, PDFRef>();
  pages.forEach((p, k) => {
    const sp = srcPages[from[k]], sa = sp?.node.lookup(PDFName.of('Annots')), oa = p.node.lookup(PDFName.of('Annots'));
    if (!(sa instanceof PDFArray) || !(oa instanceof PDFArray)) return;
    for (let i = 0; i < Math.min(sa.size(), oa.size()); i++) {
      let s: PDFObject | undefined = sa.get(i), o: PDFObject | undefined = oa.get(i), guard = 0;
      while (s instanceof PDFRef && o instanceof PDFRef && guard++ < 50) {
        if (map.has(s.toString())) break;
        map.set(s.toString(), o);
        const sd: PDFObject | undefined = src.context.lookup(s), od: PDFObject | undefined = ctx.lookup(o);
        if (!(sd instanceof PDFDict) || !(od instanceof PDFDict)) break;
        s = sd.get(PDFName.of('Parent')); o = od.get(PDFName.of('Parent'));
      }
    }
  });
  /* only fields that are in the new file's form now (a field whose boxes were all left behind is not) */
  const inForm = new Set<string>(), walk = (r: unknown, depth: number) => {
    if (!(r instanceof PDFRef) || inForm.has(r.toString()) || depth > 50) return;
    inForm.add(r.toString());
    const d = ctx.lookup(r), kids = d instanceof PDFDict ? d.lookup(PDFName.of('Kids')) : undefined;
    if (kids instanceof PDFArray) for (const k of kids.asArray()) walk(k, depth + 1);
  };
  const fields = acro.lookup(PDFName.of('Fields'));
  if (fields instanceof PDFArray) for (const r of fields.asArray()) walk(r, 0);
  const add = sco.asArray().map(r => (r instanceof PDFRef ? map.get(r.toString()) : undefined)).filter((r): r is PDFRef => !!r && inForm.has(r.toString()));
  if (!add.length) return;
  const co = acro.lookup(PDFName.of('CO')), have = co instanceof PDFArray ? co.asArray().map(String) : [];
  const list = co instanceof PDFArray ? co : ctx.obj([]);
  for (const r of add) if (!have.includes(r.toString())) list.push(r);
  acro.set(PDFName.of('CO'), list);
}

/** The files attached to `src` (its /Names /EmbeddedFiles) are attached to `out` too; a name `out` already uses gets
 *  a number after it. pdf-lib's copyPages brings only files that a comment on a copied page points at. */
export function carryFiles(src: PDFDocument, out: PDFDocument) {
  const pairs = (doc: PDFDocument) => {
    const list: [string, PDFObject][] = [], names = doc.catalog.lookup(PDFName.of('Names'));
    const walk = (node: unknown, depth: number) => {
      if (!(node instanceof PDFDict) || depth > 30) return;
      const n = node.lookup(PDFName.of('Names'));
      if (n instanceof PDFArray) for (let k = 0; k + 1 < n.size(); k += 2) list.push([text(n.lookup(k)), n.get(k + 1)]);
      const kids = node.lookup(PDFName.of('Kids'));
      if (kids instanceof PDFArray) for (let k = 0; k < kids.size(); k++) walk(kids.lookup(k), depth + 1);
    };
    if (names instanceof PDFDict) walk(names.lookup(PDFName.of('EmbeddedFiles')), 0);
    return list;
  };
  const add = pairs(src);
  if (!add.length) return;
  const ctx = out.context, copier = PDFObjectCopier.for(src.context, ctx), have = pairs(out), used = new Set(have.map(([n]) => n));
  for (const [name, v] of add) {
    let n = name, k = 2;
    while (used.has(n)) n = `${name} (${k++})`;
    used.add(n);
    have.push([n, copier.copy(v)]);
  }
  have.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  let names = out.catalog.lookup(PDFName.of('Names'));
  if (!(names instanceof PDFDict)) { names = ctx.obj({}); out.catalog.set(PDFName.of('Names'), names as PDFDict); }
  (names as PDFDict).set(PDFName.of('EmbeddedFiles'), ctx.register(ctx.obj({ Names: have.flatMap(([n, v]) => [PDFHexString.fromText(n), v]) })));
}

/** Every entry of a name tree, in order: its key as written (kept byte for byte, as readers compare keys that way),
 *  the key read as text, and its value. */
function treeEntries(node: unknown, list: { key?: PDFObject; name: string; value: PDFObject }[] = [], depth = 0) {
  if (!(node instanceof PDFDict) || depth > 30) return list;
  const n = node.lookup(PDFName.of('Names'));
  if (n instanceof PDFArray) for (let k = 0; k + 1 < n.size(); k += 2) list.push({ key: n.get(k), name: text(n.lookup(k)), value: n.get(k + 1) });
  const kids = node.lookup(PDFName.of('Kids'));
  if (kids instanceof PDFArray) for (let k = 0; k < kids.size(); k++) treeEntries(kids.lookup(k), list, depth + 1);
  return list;
}

/** The named destinations of `src` (the places a link or a web address ending in #name opens: its catalog /Dests
 *  and its /Names /Dests tree) whose page was copied into `out` are named in `out` too, opening that page there (`to`,
 *  by the source page's index); those on pages left behind are not, as they would open nothing. A name `out` already
 *  uses gets a number after it. The links and bookmarks of the copied pages need no change for that: fixLinks and
 *  moveOutline have already written them as the page they open, not as the name. */
export function carryDests(src: PDFDocument, out: PDFDocument, to: (srcIndex: number) => PDFRef | undefined) {
  const pageOf = new Map(src.getPages().map((p, i) => [p.ref.toString(), i]));
  const found: { key?: PDFObject; name: string; value: PDFObject }[] = [];
  const old = src.catalog.lookup(PDFName.of('Dests'));
  if (old instanceof PDFDict) for (const [k, v] of old.entries()) found.push({ name: k.decodeText(), value: v });
  const sn = src.catalog.lookup(PDFName.of('Names'));
  if (sn instanceof PDFDict) treeEntries(sn.lookup(PDFName.of('Dests')), found);
  if (!found.length) return;
  const ctx = out.context, on = out.catalog.lookup(PDFName.of('Names'));
  const have = on instanceof PDFDict ? treeEntries(on.lookup(PDFName.of('Dests'))) : [], before = have.length;
  const outOld = out.catalog.lookup(PDFName.of('Dests'));
  const used = new Set([...have.map(e => e.name), ...(outOld instanceof PDFDict ? outOld.keys().map(k => k.decodeText()) : [])]);
  const added = new Set<string>();
  for (const { key, name, value } of found) {
    /* (a name in both the catalog's list and the tree is the same place: the first one read counts) */
    if (!name || added.has(name)) continue;
    added.add(name);
    const where = destOf(src, src.context.lookup(value), pageOf), ref = where ? to(where.page) : undefined;
    if (!where || !ref) continue;
    let n = name, k = 2;
    while (used.has(n)) n = `${name}-${k++}`;
    used.add(n);
    /* the key as the source wrote it when the name is unchanged; plain letters as a plain string otherwise */
    const nk = n === name && (key instanceof PDFString || key instanceof PDFHexString) ? key : /^[\x20-\x7e]*$/.test(n) ? PDFString.of(n.replace(/[\\()]/g, c => `\\${c}`)) : PDFHexString.fromText(n);
    have.push({ key: nk, name: n, value: ctx.obj([ref, ...where.view]) });
  }
  if (have.length === before) return;
  have.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  let names = on;
  if (!(names instanceof PDFDict)) { names = ctx.obj({}); out.catalog.set(PDFName.of('Names'), names as PDFDict); }
  (names as PDFDict).set(PDFName.of('Dests'), ctx.register(ctx.obj({ Names: have.flatMap(e => [e.key ?? PDFHexString.fromText(e.name), e.value]) })));
}

/** The layers of a file that do not show (`paper`: that do not print). */
function hiddenLayers(src: PDFDocument, paper: boolean): Set<PDFObject | undefined> {
  const so = src.catalog.lookup(PDFName.of('OCProperties'));
  if (!(so instanceof PDFDict)) return new Set();
  const sd = so.lookup(PDFName.of('D')), all = so.lookup(PDFName.of('OCGs'));
  const listed = (a: unknown) => (a instanceof PDFArray ? a.asArray().map(r => src.context.lookup(r)) : []);
  const baseOff = sd instanceof PDFDict && sd.get(PDFName.of('BaseState'))?.toString() === '/OFF';
  const on = new Set(listed(sd instanceof PDFDict ? sd.lookup(PDFName.of('ON')) : undefined));
  const off = new Set(baseOff ? listed(all).filter(g => !on.has(g)) : listed(sd instanceof PDFDict ? sd.lookup(PDFName.of('OFF')) : undefined));
  if (paper) for (const g of listed(all)) {
    const use = g instanceof PDFDict ? g.lookup(PDFName.of('Usage')) : undefined, pr = use instanceof PDFDict ? use.lookup(PDFName.of('Print')) : undefined;
    const state = pr instanceof PDFDict ? pr.get(PDFName.of('PrintState'))?.toString() : undefined;
    if (state === '/OFF') off.add(g); else if (state === '/ON') off.delete(g);
  }
  return off;
}

const HIDDEN_HERE = PDFName.of('PDFBrickHidden'), markedLayers = new WeakSet<PDFDocument>();
/** Called before pages of `src` are copied, with carryLayers (or carryAlong) after: its hidden layers carry a sign that is
 *  copied with them, so a layer is known by itself and not by its name (two may have one name, one shown and one not;
 *  and the other file may have a layer of that name). carryLayers takes the sign out of both files. */
export function markLayers(src: PDFDocument, paper = false) {
  for (const g of hiddenLayers(src, paper)) if (g instanceof PDFDict) g.set(HIDDEN_HERE, PDFBool.True);
  markedLayers.add(src);
}

/** The layers (optional content) of the copied pages keep the source's hidden ones hidden: pdf-lib copies the
 *  layers with the pages but not the file's list of them, and a reader shows every layer of a file with no list. Each
 *  copied layer not yet listed in `out` is listed, hidden when it was hidden in the source (markLayers; without it, when
 *  a source layer of that name is hidden). */
/** (`paper`: the copy is for printing, so a layer that says whether it prints goes by that, and the printout shows the
 *  same on any reader.) */
export function carryLayers(src: PDFDocument, out: PDFDocument, paper = false) {
  const signed = markedLayers.delete(src);
  if (!(src.catalog.lookup(PDFName.of('OCProperties')) instanceof PDFDict)) return;
  const nameOf = (d: unknown) => (d instanceof PDFDict ? text(d.lookup(PDFName.of('Name'))) : '');
  const off = hiddenLayers(src, paper), hidden = new Set([...off].map(nameOf));
  if (signed) for (const g of off) if (g instanceof PDFDict) g.delete(HIDDEN_HERE);
  const ctx = out.context;
  let oc = out.catalog.lookup(PDFName.of('OCProperties'));
  const have = new Set<string>();
  if (oc instanceof PDFDict) { const l = oc.lookup(PDFName.of('OCGs')); if (l instanceof PDFArray) for (const r of l.asArray()) have.add(r.toString()); }
  const add: PDFRef[] = [], hide: PDFRef[] = [];
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict) || obj.get(PDFName.of('Type'))?.toString() !== '/OCG' || have.has(ref.toString())) continue;
    add.push(ref);
    if (paper) obj.delete(PDFName.of('Usage'));
    if (signed ? obj.has(HIDDEN_HERE) : hidden.has(nameOf(obj))) hide.push(ref);
    obj.delete(HIDDEN_HERE);
  }
  if (!add.length) return;
  if (!(oc instanceof PDFDict)) { oc = ctx.obj({ OCGs: [], D: { Order: [], OFF: [] } }); out.catalog.set(PDFName.of('OCProperties'), oc as PDFDict); }
  const o = oc as PDFDict;
  let list = o.lookup(PDFName.of('OCGs'));
  if (!(list instanceof PDFArray)) { list = ctx.obj([]); o.set(PDFName.of('OCGs'), list as PDFArray); }
  let d = o.lookup(PDFName.of('D'));
  if (!(d instanceof PDFDict)) { d = ctx.obj({}); o.set(PDFName.of('D'), d as PDFDict); }
  for (const key of ['Order', 'OFF']) if (!((d as PDFDict).lookup(PDFName.of(key)) instanceof PDFArray)) (d as PDFDict).set(PDFName.of(key), ctx.obj([]));
  const order = (d as PDFDict).lookup(PDFName.of('Order')) as PDFArray, offList = (d as PDFDict).lookup(PDFName.of('OFF')) as PDFArray;
  /* a file whose layers start hidden lists the ones that show instead */
  const startsOff = (d as PDFDict).get(PDFName.of('BaseState'))?.toString() === '/OFF';
  let onList = (d as PDFDict).lookup(PDFName.of('ON'));
  if (startsOff && !(onList instanceof PDFArray)) { onList = ctx.obj([]); (d as PDFDict).set(PDFName.of('ON'), onList as PDFArray); }
  for (const r of add) {
    (list as PDFArray).push(r); order.push(r);
    const isHidden = hide.includes(r);
    if (startsOff) { if (!isHidden) (onList as PDFArray).push(r); } else if (isHidden) offList.push(r);
  }
}

/** After pages of `src` were copied into `out` (as `pages`, from the source pages `from`): their bookmarks, form
 *  fields, page labels, named destinations and tagged structure go with them, and nothing that only the left-out pages used stays in the file. `at` is
 *  where the copied pages start in `out` (after its own pages when merging). `part`: `out` is a new file made of a
 *  part of `src` (split, extract), so the files attached to `src` as a whole stay behind; one page shared must not
 *  send them along. Files attached by a comment on a copied page belong to that page and come with it either way.
 *  `tidy` false: what nothing uses stays for now, for a caller that adds many files and clears it out once at the end. */
export function carryAlong(src: PDFDocument, out: PDFDocument, from: number[], pages: PDFPage[], at = 0, part = false, tidy = true) {
  const where = new Map<number, number>();
  from.forEach((s, k) => { if (!where.has(s)) where.set(s, at + k); });
  const first = new Map<number, PDFRef>();
  from.forEach((s, k) => { if (!first.has(s)) first.set(s, pages[k].ref); });
  /* (the tagged structure: paired with the pages as copied, carried once the links are settled) */
  const tags = tagsCarrier(src, out, from, pages);
  fixLinks(src, out, from, pages, s => first.get(s));
  carryForm(src, out, pages, from);
  if (!part) carryFiles(src, out);
  carryDests(src, out, s => first.get(s));
  carryLayers(src, out);
  const moved = moveOutline(readOutline(src), p => where.get(p));
  if (moved.length) writeOutline(out, [...readOutline(out), ...moved]);
  const sl = readLabels(src), ol = readLabels(out);
  if (sl || ol) {
    const n = out.getPageCount(), own = ol ?? Array.from({ length: at }, (_, i) => ({ style: 'D', prefix: '', n: i + 1 }));
    const added = from.map((s, k) => (sl ? sl[s] : { style: 'D', prefix: '', n: at + k + 1 }));
    writeLabels(out, [...own.slice(0, at), ...added].slice(0, n));
  }
  tags();
  if (tidy) collectGarbage(out);
}
