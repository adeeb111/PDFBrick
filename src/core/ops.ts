// Page operations built on pdf-lib. Each returns an Operation for the controller,
// so nothing here touches document state directly.

import { PDFDocument, PDFName, PDFDict, PDFNumber, degrees, type PDFPage } from 'pdf-lib';
import type { Operation } from './controller';
import { OperationError, stopIfAborted } from './controller';
import { carryAlong, readOutline, moveOutline, writeOutline, readLabels, writeLabels, labelRanges } from './carry';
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
      for (const i of [...gone].sort((a, b) => b - a)) doc.removePage(i);
      if (marks.length) writeOutline(doc, moveOutline(marks, p => (gone.has(p) ? undefined : p - [...gone].filter(g => g < p).length)), kept);
      if (labels) writeLabels(doc, labels.filter((_, i) => !gone.has(i)));
      return doc.save();
    },
  };
}

/** Form fields whose every box sits on the pages being deleted go with them, so no field is left pointing at a page
 *  that is no longer there (and listed or filled while nobody can see it). */
function dropFieldsOn(doc: PDFDocument, gone: Set<number>) {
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

export function merge(others: { name: string; bytes: Uint8Array }[]): Operation {
  return {
    kind: 'merge',
    label: tn(others.length, 'Merged {n} file', 'Merged {n} files'),
    async run(bytes, signal) {
      if (!others.length) throw new OperationError(t('Pick at least one file to merge.'));
      const out = await load(bytes, signal);
      for (const o of others) {
        const src = await readToMerge(o);
        stopIfAborted(signal);
        const at = out.getPageCount(), copied = await out.copyPages(src, src.getPageIndices());
        copied.forEach(p => out.addPage(p));
        // the added file's bookmarks, form fields and page labels come too
        carryAlong(src, out, src.getPageIndices(), copied, at);
        stopIfAborted(signal);
      }
      return out.save();
    },
  };
}

/** The source's title, author, subject and keywords on a new PDF made from it. */
function copyInfo(src: PDFDocument, out: PDFDocument) {
  const t = src.getTitle(), a = src.getAuthor(), s = src.getSubject(), k = src.getKeywords();
  if (t) out.setTitle(t); if (a) out.setAuthor(a); if (s) out.setSubject(s); if (k) out.setKeywords([k]);
}

export async function extractFrom(src: PDFDocument, indexes: number[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, indexes);
  copied.forEach(p => out.addPage(p));
  carryAlong(src, out, indexes, copied);
  copyInfo(src, out);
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
