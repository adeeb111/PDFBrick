// Page operations built on pdf-lib. Each returns an Operation for the controller,
// so nothing here touches document state directly.

import { infoDate, infoText } from './info-date';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFRef, PDFNull, PDFBool, PDFRawStream, decodePDFRawStream, degrees, type PDFPage } from 'pdf-lib';
import type { Operation } from './controller';
import { OperationError, stopIfAborted } from './controller';
import { notCarried } from './carry-left';
import { carryAlong, readOutline, moveOutline, writeOutline, readLabels, writeLabels, labelRanges, fixLinks, markLayers, named, destPage } from './carry';
import { collectGarbage } from './gc';
import { named as xmpName, prefixes } from './xmp-names';
import { dropPageScripts } from './page-scripts';
import { t, tn } from '../i18n/i18n';

/** A page listed twice is still one page in the label, as it is in the change. */
const pages = (list: number[]) => {
  const xs = [...new Set(list)];
  return xs;
};

/** Reads the PDF; a change whose time ran out while it was read stops here. */
async function load(bytes: Uint8Array, signal?: AbortSignal) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  stopIfAborted(signal);
  return doc;
}

function checkIndexes(doc: PDFDocument, idx: number[]) {
  const n = doc.getPageCount();
  if (!idx.length) throw new OperationError(t('No pages are selected.'));
  for (const i of idx) if (!Number.isInteger(i) || i < 0 || i >= n) throw new OperationError(t('Page {n} does not exist.', { n: i + 1 }));
}

export function rotate(indexes: number[], by: 90 | 180 | 270): Operation {
  return {
    kind: 'rotate',
    label: pages(indexes).length === 1 ? t('Rotated page {n}', { n: pages(indexes)[0] + 1 }) : t('Rotated {n} pages', { n: pages(indexes).length }),
    async run(bytes, signal) {
      const doc = await load(bytes, signal);
      checkIndexes(doc, indexes);
      // a page listed twice is still turned once, as the label says
      for (const i of [...new Set(indexes)]) {
        const p = doc.getPage(i);
        p.setRotation(degrees((p.getRotation().angle + by) % 360));
      }
      return doc.save();
    },
  };
}

export function deletePages(indexes: number[]): Operation {
  return {
    kind: 'delete-pages',
    pageMap: n => { const gone = new Set(indexes); let k = 0; return [...Array(n).keys()].map(i => (gone.has(i) ? -1 : k++)); },
    label: pages(indexes).length === 1 ? t('Deleted page {n}', { n: pages(indexes)[0] + 1 }) : t('Deleted {n} pages', { n: pages(indexes).length }),
    async run(bytes, signal) {
      const doc = await load(bytes, signal);
      checkIndexes(doc, indexes);
      if (new Set(indexes).size >= doc.getPageCount()) throw new OperationError(t('A PDF needs at least one page; keep one or close the file instead.'));
      dropFieldsOn(doc, new Set(indexes));
      // a bookmark that opened a deleted page would open nothing: it goes, and the others follow their pages
      const gone = new Set(indexes), marks = readOutline(doc), kept = doc.getPages().filter((_, i) => !gone.has(i));
      // page labels (i, ii, 1, 2 …) stay with their pages, as they do when pages are reordered
      const labels = readLabels(doc);
      // links and named places that opened a deleted page would open nothing (and keep the page in the file)
      const keptIdx = doc.getPageIndices().filter(i => !gone.has(i));
      fixLinks(doc, doc, keptIdx, kept, s => (gone.has(s) ? undefined : doc.getPage(s).ref));
      dropPlacesOn(doc, gone);
      dropThreadsAndTagsOn(doc, gone);
      for (const i of [...gone].sort((a, b) => b - a)) doc.removePage(i);
      if (marks.length) writeOutline(doc, moveOutline(marks, p => (gone.has(p) ? undefined : p - [...gone].filter(g => g < p).length)), kept);
      if (labels) writeLabels(doc, labels.filter((_, i) => !gone.has(i)));
      if (doc.catalog.get(PDFName.of('PageMode'))?.toString() === '/UseOutlines' && !doc.catalog.has(PDFName.of('Outlines'))) doc.catalog.delete(PDFName.of('PageMode'));
      collectGarbage(doc);
      return doc.save();
    },
  };
}

/** Before pages are deleted: the file's opening view, its named places and its print range stop naming them. */
function dropPlacesOn(doc: PDFDocument, gone: Set<number>) {
  const pages = doc.getPages(), pageOf = new Map(pages.map((p, i) => [p.ref.toString(), i]));
  const target = (d: unknown): number | undefined => {
    let v = named(doc, d);
    if (v instanceof PDFDict) v = v.lookup(PDFName.of('D'));
    const first = v instanceof PDFArray && v.size() ? v.get(0) : undefined;
    return first instanceof PDFRef ? pageOf.get(first.toString()) : first instanceof PDFNumber ? first.asNumber() : undefined;
  };
  const isGone = (d: unknown) => { const i = target(d); return i !== undefined && gone.has(i); };
  const cat = doc.catalog, open = cat.lookup(PDFName.of('OpenAction'));
  const openDest = open instanceof PDFDict ? (open.get(PDFName.of('S'))?.toString() === '/GoTo' ? open.lookup(PDFName.of('D')) : undefined) : open;
  if (isGone(openDest)) cat.delete(PDFName.of('OpenAction'));
  const dests = cat.lookup(PDFName.of('Dests'));
  if (dests instanceof PDFDict) for (const [k] of dests.entries()) if (isGone(dests.lookup(k))) dests.delete(k);
  const prune = (node: unknown, depth: number) => {
    if (!(node instanceof PDFDict) || depth > 30) return;
    const list = node.lookup(PDFName.of('Names'));
    if (list instanceof PDFArray) for (let k = list.size() - 2; k >= 0; k -= 2) if (isGone(list.lookup(k + 1))) { list.remove(k + 1); list.remove(k); }
    const kids = node.lookup(PDFName.of('Kids'));
    if (kids instanceof PDFArray) for (let k = 0; k < kids.size(); k++) prune(kids.lookup(k), depth + 1);
  };
  const names = cat.lookup(PDFName.of('Names'));
  if (names instanceof PDFDict) prune(names.lookup(PDFName.of('Dests')), 0);
  /* print ranges count pages from 1; each moves with its pages, and pages deleted from it leave the range */
  const prefs = cat.lookup(PDFName.of('ViewerPreferences')), range = prefs instanceof PDFDict ? prefs.lookup(PDFName.of('PrintPageRange')) : undefined;
  if (prefs instanceof PDFDict && range instanceof PDFArray) {
    const nums = range.asArray().map(x => (x instanceof PDFNumber ? x.asNumber() : NaN)), left: number[] = [], now: number[] = [];
    const newIndex = (i: number) => i - [...gone].filter(g => g < i).length;
    for (let k = 0; k + 1 < nums.length; k += 2) {
      for (let p = Math.max(1, Math.ceil(nums[k])); p <= Math.min(nums[k + 1], pages.length); p++) if (!gone.has(p - 1)) left.push(newIndex(p - 1) + 1);
      left.push(0);
    }
    for (let k = 0; k < left.length; k++) {
      if (!left[k]) continue;
      let e = k; while (left[e + 1] === left[e] + 1) e++;
      now.push(left[k], left[e]); k = e;
    }
    if (now.length) prefs.set(PDFName.of('PrintPageRange'), doc.context.obj(now)); else prefs.delete(PDFName.of('PrintPageRange'));
  }
}

/** Before pages are deleted: article threads lose the parts (beads) on them, and a tagged file's structure loses the
 *  parts that only name them, so neither points at a page that is no longer in the file (nor keeps it there). */
function dropThreadsAndTagsOn(doc: PDFDocument, gone: Set<number>) {
  const ctx = doc.context, cat = doc.catalog, P = (k: string) => PDFName.of(k);
  const goneRefs = new Set(doc.getPages().filter((_, i) => gone.has(i)).map(p => p.ref.toString()));
  const isGone = (v: unknown) => v instanceof PDFRef && goneRefs.has(v.toString());
  // article threads: the beads are a ring (/N next, /V back); those on deleted pages leave it
  const threads = cat.lookup(P('Threads'));
  if (threads instanceof PDFArray) for (let k = threads.size() - 1; k >= 0; k--) {
    const th = threads.lookup(k);
    if (!(th instanceof PDFDict)) continue;
    const ring: PDFRef[] = [], seen = new Set<string>();
    let r = th.get(P('F'));
    while (r instanceof PDFRef && !seen.has(r.toString()) && ring.length < 100_000) { seen.add(r.toString()); ring.push(r); const b = ctx.lookup(r); r = b instanceof PDFDict ? b.get(P('N')) : undefined; }
    const left = ring.filter(b => !isGone((ctx.lookup(b) as PDFDict | undefined)?.get(P('P'))));
    if (left.length === ring.length) continue;
    if (!left.length) { threads.remove(k); continue; }
    left.forEach((b, i) => {
      const d = ctx.lookup(b) as PDFDict;
      d.set(P('N'), left[(i + 1) % left.length]); d.set(P('V'), left[(i - 1 + left.length) % left.length]);
      if (i === 0) d.set(P('T'), threads.get(k)); else d.delete(P('T'));
    });
    th.set(P('F'), left[0]);
  }
  // the structure tree: marked content and objects on deleted pages leave it, and so do the parts left with nothing
  const root = cat.lookup(P('StructTreeRoot'));
  if (!(root instanceof PDFDict)) return;
  const dropped = new Set<string>(), visited = new Set<PDFDict>();
  /* returns false when the part is left with nothing and should go */
  const prune = (el: PDFDict, page: unknown, depth: number): boolean => {
    if (visited.has(el) || depth > 200) return true;
    visited.add(el);
    const own = el.get(P('Pg')), pg = own ?? page;
    const keep = (kid: unknown): boolean => {
      if (kid instanceof PDFNumber) return !isGone(pg);
      const d = kid instanceof PDFRef ? ctx.lookup(kid) : kid;
      if (!(d instanceof PDFDict)) return true;
      const type = d.get(P('Type'))?.toString();
      if (type === '/MCR' || type === '/OBJR') return !isGone(d.get(P('Pg')) ?? pg);
      const ok = prune(d, pg, depth + 1);
      if (!ok && kid instanceof PDFRef) dropped.add(kid.toString());
      return ok;
    };
    const k = el.get(P('K')), kids = k instanceof PDFRef ? ctx.lookup(k) : k;
    let had = false, left = 0;
    if (kids instanceof PDFArray) {
      had = kids.size() > 0;
      for (let i = kids.size() - 1; i >= 0; i--) if (!keep(kids.get(i))) kids.remove(i);
      left = kids.size();
    } else if (k !== undefined) {
      had = true;
      if (keep(k)) left = 1; else el.delete(P('K'));
    }
    if (isGone(own)) el.delete(P('Pg'));
    if (el === root) return true;
    return had ? left > 0 : !isGone(own);
  };
  prune(root, undefined, 0);
  // the lookup from each page's and box's numbers to its parts: the deleted pages' entries go, and parts that went
  // are no longer named in what is left
  const keys = new Set<number>();
  for (const i of gone) {
    const pg = doc.getPage(i).node, n = pg.get(P('StructParents'));
    if (n instanceof PDFNumber) keys.add(n.asNumber());
    const annots = pg.lookup(P('Annots'));
    if (annots instanceof PDFArray) for (let a = 0; a < annots.size(); a++) { const ad = annots.lookup(a), sp = ad instanceof PDFDict ? ad.get(P('StructParent')) : undefined; if (sp instanceof PDFNumber) keys.add(sp.asNumber()); }
  }
  const isDropped = (v: unknown) => v instanceof PDFRef && dropped.has(v.toString());
  const walk = (node: unknown, depth: number) => {
    if (!(node instanceof PDFDict) || depth > 30) return;
    const nums = node.lookup(P('Nums'));
    if (nums instanceof PDFArray) for (let i = nums.size() - 2; i >= 0; i -= 2) {
      const key = nums.get(i), v = nums.get(i + 1), list = v instanceof PDFRef ? ctx.lookup(v) : v;
      if ((key instanceof PDFNumber && keys.has(key.asNumber())) || isDropped(v)) { nums.remove(i + 1); nums.remove(i); continue; }
      if (list instanceof PDFArray) for (let j = 0; j < list.size(); j++) if (isDropped(list.get(j))) list.set(j, PDFNull);
    }
    const kids = node.lookup(P('Kids'));
    if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) walk(kids.lookup(i), depth + 1);
  };
  walk(root.lookup(P('ParentTree')), 0);
  /* parts named by their id */
  const ids = (node: unknown, depth: number) => {
    if (!(node instanceof PDFDict) || depth > 30) return;
    const names = node.lookup(P('Names'));
    if (names instanceof PDFArray) for (let i = names.size() - 2; i >= 0; i -= 2) if (isDropped(names.get(i + 1))) { names.remove(i + 1); names.remove(i); }
    const kids = node.lookup(P('Kids'));
    if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) ids(kids.lookup(i), depth + 1);
  };
  ids(root.lookup(P('IDTree')), 0);
}

/** Form fields whose every box sits on the pages being deleted go with them, so no field is left pointing at a page
 *  that is no longer there (and listed or filled while nobody can see it). */
function dropFieldsOn(doc: PDFDocument, gone: Set<number>) {
  /* (asked of the file first: pdf-lib's getForm makes a form, with a font, in a file that has none, and the whole file was
     then written a second time to take them out) */
  if (!doc.catalog.has(PDFName.of('AcroForm'))) return;
  let form; try { form = doc.getForm(); } catch { return; }
  const fields = form.getFields();
  if (!fields.length) return;
  const pageOf = new Map<string, number>();
  doc.getPages().forEach((p, i) => { const a = p.node.Annots(); if (a) for (let k = 0; k < a.size(); k++) pageOf.set(String(a.get(k)), i); });
  const refOf = new Map<unknown, unknown>();
  for (const [ref, o] of doc.context.enumerateIndirectObjects()) refOf.set(o, ref);
  for (const f of fields) {
    const widgets = f.acroField.getWidgets();
    /* (a box written inside its field has no number of its own: the page it names is asked) */
    const on = widgets.map(w => { const r = refOf.get(w.dict), at = r ? pageOf.get(String(r)) : undefined, p = w.dict.get(PDFName.of('P')); return at ?? doc.getPages().findIndex(x => String(x.ref) === String(p)); });
    if (!widgets.length || !on.every(i => gone.has(i))) continue;
    // pdf-lib's removeField also looks for each box's page, and fails on a box it cannot place: the field is then
    // taken out of the form's list directly (its boxes go with the deleted pages anyway)
    try { form.removeField(f); } catch {
      try { form.acroForm.removeField(f.acroField); } catch { throw new OperationError(t('The form field "{name}" on those pages could not be removed, so no pages were deleted.', { name: f.getName() })); }
    }
  }
}

/** Puts the pages in a new order inside the same document (used by drag-to-reorder and reverse), so its bookmarks,
 *  form, attached files, labels and properties stay; rebuilding into a new PDF used to drop them all. */
export function reorder(order: number[], label = t('Reordered pages')): Operation {
  return {
    kind: 'reorder',
    label,
    pageMap: n => { const m = Array<number>(n).fill(-1); order.forEach((old, at) => { if (old >= 0 && old < n) m[old] = at; }); return m; },
    async run(bytes, signal) {
      const doc = await load(bytes, signal);
      const n = doc.getPageCount();
      if (order.length !== n || new Set(order).size !== n) throw new OperationError(t('The new page order must use every page once.'));
      checkIndexes(doc, order);
      // the same order: the file as it is, so the change is no undo step and leaves the file saved
      if (order.every((p, i) => p === i)) return bytes;
      const pages = doc.getPages();
      pinInherited(pages);
      for (let i = n - 1; i >= 0; i--) doc.removePage(i);
      for (const i of order) doc.addPage(pages[i]);
      relabel(doc, order);
      return doc.save();
    },
  };
}

/** A page's turn, size, crop and resources written on the page itself where it takes them from a page group above
 *  it: moved out of that group, it keeps them. */
export function pinInherited(pages: PDFPage[]) {
  for (const p of pages) for (const k of ['Rotate', 'MediaBox', 'CropBox', 'Resources']) {
    const key = PDFName.of(k);
    if (p.node.get(key)) continue;
    const v = p.node.getInheritableAttribute(key);
    if (v) p.node.set(key, v);
  }
}

/** Page labels (i, ii, 1, 2 …) are kept by page position: after a new order each page keeps the label it had, so
 *  the ranges are worked out again from the pages' own labels. */
function relabel(doc: PDFDocument, order: number[]) {
  const labels = doc.catalog.lookup(PDFName.of('PageLabels'));
  const ranges = labelRanges(doc);
  if (!(labels instanceof PDFDict) || !ranges.length) return;
  const str = (d: PDFDict, key: string) => d.lookup(PDFName.of(key))?.toString() ?? '';
  // each page's own label: its range's style and prefix, and its number in that range
  const own = order.map(i => {
    const r = [...ranges].reverse().find(x => x.from <= i) ?? ranges[0];
    const st = r.dict.lookup(PDFName.of('St'));
    return { style: str(r.dict, 'S'), prefix: str(r.dict, 'P'), dict: r.dict, n: (st instanceof PDFNumber ? st.asNumber() : 1) + Math.max(0, i - r.from) };
  });
  const out: unknown[] = [];
  own.forEach((l, j) => {
    const prev = own[j - 1];
    // a page goes on its previous page's range when it has the same style and prefix and the next number
    if (prev && l.style === prev.style && l.prefix === prev.prefix && (!l.style || l.n === prev.n + 1)) return;
    const dict = l.dict.clone(doc.context);
    if (l.n !== 1) dict.set(PDFName.of('St'), PDFNumber.of(l.n)); else dict.delete(PDFName.of('St'));
    out.push(j, doc.context.register(dict));
  });
  /* (one list again, when it was in parts) */
  labels.delete(PDFName.of('Kids'));
  labels.set(PDFName.of('Nums'), doc.context.obj(out as never));
}

export function reverse(pageCount: number): Operation {
  return reorder([...Array(pageCount).keys()].reverse(), t('Reversed page order'));
}

/** Appends other PDFs after this one. */
/** Another PDF to merge, read in full first: a password-protected file is said to be one, and a damaged or cut-short
 *  file (whose pages fail only when read) is said to be damaged, never an internal error (R1 round 1, WEBTOOLS-1/2). */
async function readToMerge(o: { name: string; bytes: Uint8Array }): Promise<PDFDocument> {
  const unread = () => new OperationError(t('{name} could not be read, so nothing was merged.', { name: o.name }));
  let src: PDFDocument;
  try { src = await PDFDocument.load(o.bytes, { ignoreEncryption: true, updateMetadata: false }); } catch { throw unread(); }
  if (src.isEncrypted) throw new OperationError(t('{name} is protected (a password, or locked against changes), so nothing was merged. Open it in PDFBrick, save a copy with Save as, and merge that copy.', { name: o.name }));
  try { src.getPageIndices(); src.getPages(); } catch { throw unread(); }
  return src;
}

/** `left`: what did not come along from them, in words, once it has run (carry-left.ts): said with the result. */
export function merge(others: { name: string; bytes: Uint8Array }[]): Operation & { left: string[] } {
  const left: string[] = [];
  return {
    left,
    kind: 'merge',
    label: tn(others.length, 'Merged {n} file', 'Merged {n} files'),
    async run(bytes, signal) {
      if (!others.length) throw new OperationError(t('Pick at least one file to merge.'));
      const out = await load(bytes, signal); left.length = 0;
      for (const o of others) {
        const src = await readToMerge(o);
        left.push(...notCarried(src, o.name));
        stopIfAborted(signal);
        markLayers(src);
        const at = out.getPageCount(), copied = await out.copyPages(src, src.getPageIndices());
        dropPageScripts(copied);
        copied.forEach(p => out.addPage(p));
        // the added file's bookmarks, form fields and page labels come too
        carryAlong(src, out, src.getPageIndices(), copied, at);
        stopIfAborted(signal);
      }
      return out.save();
    },
  };
}

/** The source's title, author, subject and keywords on a new PDF made from it, with its language. */
export function copyInfo(src: PDFDocument, out: PDFDocument) {
  const t = infoText(() => src.getTitle()), a = infoText(() => src.getAuthor()), s = infoText(() => src.getSubject()), k = infoText(() => src.getKeywords());
  if (t) out.setTitle(t); if (a) out.setAuthor(a); if (s) out.setSubject(s); if (k) out.setKeywords([k]);
  /* the program that made the original and when; the new file's own change date stays today */
  const c = infoText(() => src.getCreator()), d = infoDate(src, 'CreationDate');
  if (c) out.setCreator(c); if (d) out.setCreationDate(d);
  /* the language a screen reader reads it in, and whether the window shows the title and which way pages run (the
     tagged structure goes with the pages, in carryAlong, where they are copied) */
  const lang = src.catalog.lookup(PDFName.of('Lang'));
  if (lang && !out.catalog.has(PDFName.of('Lang'))) out.catalog.set(PDFName.of('Lang'), lang);
  const sp = src.catalog.lookup(PDFName.of('ViewerPreferences'));
  if (sp instanceof PDFDict) for (const key of ['DisplayDocTitle', 'Direction']) {
    const v = sp.get(PDFName.of(key));
    if (!(v instanceof PDFName) && !(v instanceof PDFBool)) continue;
    let op = out.catalog.lookup(PDFName.of('ViewerPreferences'));
    if (!(op instanceof PDFDict)) { op = out.context.obj({}); out.catalog.set(PDFName.of('ViewerPreferences'), op as PDFDict); }
    if (!(op as PDFDict).has(PDFName.of(key))) (op as PDFDict).set(PDFName.of(key), v);
  }
  const xmp = carriedXmp(src, out.catalog.has(PDFName.of('StructTreeRoot')));
  if (xmp && !out.catalog.has(PDFName.of('Metadata'))) out.catalog.set(PDFName.of('Metadata'), out.context.register(out.context.stream(xmp, { Type: 'Metadata', Subtype: 'XML' })));
}

/** The source's XMP metadata for a new file made from it: what it says of the document (its title, authors, its own
 *  properties) kept, written as of now (its change dates, a new instance id), and with no claim to be PDF/A, which
 *  the new file is not checked for (pdf-lib leaves out what PDF/A needs), nor, when the new file is not tagged (a
 *  layout made again), to be PDF/UA. Undefined when there is none, or it cannot be read. */
function carriedXmp(src: PDFDocument, tagged: boolean): string | undefined {
  try {
    const s = src.catalog.lookup(PDFName.of('Metadata'));
    if (!(s instanceof PDFRawStream)) return undefined;
    let xml = new TextDecoder().decode(decodePDFRawStream(s).decode());
    if (!/<x:xmpmeta|<rdf:RDF/.test(xml)) return undefined;
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z'), id = typeof crypto !== 'undefined' && crypto.randomUUID ? `uuid:${crypto.randomUUID()}` : undefined;
    const set = (prop: string, value: string | undefined) => {
      const p = xmpName(xml, prop);
      xml = xml.replace(new RegExp(`(<${p}(?=[\\s>])[^>]*>)[^<]*(</${p}\\s*>)`, 'g'), (_w, a, b) => (value === undefined ? '' : `${a}${value}${b}`))
        .replace(new RegExp(`(\\s${p}\\s*=\\s*)("[^"]*"|'[^']*')`, 'g'), (_w, a) => (value === undefined ? '' : `${a}"${value}"`));
    };
    for (const p of ['xmp:ModifyDate', 'xmp:MetadataDate']) set(p, now);
    set('xmpMM:InstanceID', id);
    /* (the PDF/A part, conformance and amendment, and PDF/UA's part when untagged: elements and attributes) */
    for (const ns of (tagged ? ['pdfaid'] : ['pdfaid', 'pdfuaid']).map(n => prefixes(xml, n))) xml = xml.replace(new RegExp(`<${ns}:(\\w+)(?=[\\s/>])[^>]*?/>|<${ns}:(\\w+)(?=[\\s>])[^>]*>[\\s\\S]*?</${ns}:\\2\\s*>`, 'g'), '').replace(new RegExp(`\\s${ns}:\\w+\\s*=\\s*("[^"]*"|'[^']*')`, 'g'), '');
    return xml;
  } catch { return undefined; }
}

/** How the file opens, on a new file made from its pages: its layout, its panel (bookmarks only when it has them),
 *  and the page it opens on when that page came along (`to`, by the source page's index). */
export function copyOpening(src: PDFDocument, out: PDFDocument, to: (srcIndex: number) => PDFRef | undefined, keepView = true) {
  const layout = src.catalog.get(PDFName.of('PageLayout')), mode = src.catalog.get(PDFName.of('PageMode'));
  if (layout instanceof PDFName) out.catalog.set(PDFName.of('PageLayout'), layout);
  if (mode instanceof PDFName && (mode.toString() !== '/UseOutlines' || out.catalog.has(PDFName.of('Outlines')))) out.catalog.set(PDFName.of('PageMode'), mode);
  const open = src.catalog.lookup(PDFName.of('OpenAction'));
  const at = destPage(src, open instanceof PDFDict ? (open.get(PDFName.of('S'))?.toString() === '/GoTo' ? open.lookup(PDFName.of('D')) : undefined) : open);
  const ref = at ? to(at.page) : undefined;
  if (at && ref) out.catalog.set(PDFName.of('OpenAction'), out.context.obj([ref, ...(keepView && at.view.length ? at.view : [PDFName.of('Fit')])]));
}

/** A new PDF of some pages of `src` (extract, each file of a split): the files attached to `src` as a whole are not
 *  in it, as whoever gets a part was not meant to get them (those attached by a comment on these pages are). */
export async function extractFrom(src: PDFDocument, indexes: number[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  markLayers(src);
  const copied = await out.copyPages(src, indexes);
  dropPageScripts(copied);
  copied.forEach(p => out.addPage(p));
  carryAlong(src, out, indexes, copied, 0, true);
  copyInfo(src, out);
  copyOpening(src, out, s => { const k = indexes.indexOf(s); return k >= 0 ? copied[k].ref : undefined; });
  return out.save();
}

/** Makes a new PDF from some pages. Not an Operation: it creates a new document. */
export async function extract(bytes: Uint8Array, indexes: number[]): Promise<Uint8Array> {
  const src = await load(bytes);
  checkIndexes(src, indexes);
  return extractFrom(src, indexes);
}

/** Called before each file of a split is made, with the pages done and the pages in all; it may throw to stop. */
export type SplitStep = (done: number, all: number) => void | Promise<void>;

/** Splits into chunks of `every` pages. */
export async function splitEvery(bytes: Uint8Array, every: number, step?: SplitStep): Promise<Uint8Array[]> {
  if (!Number.isInteger(every) || every < 1) throw new OperationError(t('Pages per file must be 1 or more.'));
  // read once, not once per part
  const src = await load(bytes), n = src.getPageCount();
  const parts: Uint8Array[] = [];
  for (let s = 0; s < n; s += every) { await step?.(s, n); parts.push(await extractFrom(src, [...Array(Math.min(every, n - s)).keys()].map(i => i + s))); }
  return parts;
}
