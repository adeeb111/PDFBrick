// Page operations built on pdf-lib. Each returns an Operation for the controller,
// so nothing here touches document state directly.

import { PDFDocument, degrees } from 'pdf-lib';
import type { Operation } from './controller';
import { OperationError } from './controller';

const pages = (xs: number[]) =>
  xs.length === 1 ? `page ${xs[0] + 1}` : `${xs.length} pages`;

async function load(bytes: Uint8Array) {
  return PDFDocument.load(bytes, { updateMetadata: false });
}

function checkIndexes(doc: PDFDocument, idx: number[]) {
  const n = doc.getPageCount();
  if (!idx.length) throw new OperationError('No pages are selected.');
  for (const i of idx) if (!Number.isInteger(i) || i < 0 || i >= n) throw new OperationError(`Page ${i + 1} does not exist.`);
}

export function rotate(indexes: number[], by: 90 | 180 | 270): Operation {
  return {
    kind: 'rotate',
    label: `Rotated ${pages(indexes)}`,
    async run(bytes) {
      const doc = await load(bytes);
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
    label: `Deleted ${pages(indexes)}`,
    async run(bytes) {
      const doc = await load(bytes);
      checkIndexes(doc, indexes);
      if (new Set(indexes).size >= doc.getPageCount()) throw new OperationError('A PDF needs at least one page; keep one or close the file instead.');
      dropFieldsOn(doc, new Set(indexes));
      for (const i of [...new Set(indexes)].sort((a, b) => b - a)) doc.removePage(i);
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
    const refs = widgets.map(w => refOf.get(w.dict));
    if (widgets.length && refs.every(r => r && gone.has(pageOf.get(String(r)) ?? -1))) { try { form.removeField(f); } catch { /* left as it was */ } }
  }
}

/** Puts the pages in a new order inside the same document (used by drag-to-reorder and reverse), so its bookmarks,
 *  form, attached files, labels and properties stay; rebuilding into a new PDF used to drop them all. */
export function reorder(order: number[], label = 'Reordered pages'): Operation {
  return {
    kind: 'reorder',
    label,
    async run(bytes) {
      const doc = await load(bytes);
      const n = doc.getPageCount();
      if (order.length !== n || new Set(order).size !== n) throw new OperationError('The new page order must use every page once.');
      checkIndexes(doc, order);
      const pages = doc.getPages();
      for (let i = n - 1; i >= 0; i--) doc.removePage(i);
      for (const i of order) doc.addPage(pages[i]);
      return doc.save();
    },
  };
}

export function reverse(pageCount: number): Operation {
  return reorder([...Array(pageCount).keys()].reverse(), 'Reversed page order');
}

/** Appends other PDFs after this one. */
export function merge(others: { name: string; bytes: Uint8Array }[]): Operation {
  return {
    kind: 'merge',
    label: `Merged ${others.length} file${others.length === 1 ? '' : 's'}`,
    async run(bytes) {
      if (!others.length) throw new OperationError('Pick at least one file to merge.');
      const out = await load(bytes);
      for (const o of others) {
        let src: PDFDocument;
        try { src = await load(o.bytes); } catch { throw new OperationError(`${o.name} could not be read, so nothing was merged.`); }
        const copied = await out.copyPages(src, src.getPageIndices());
        copied.forEach(p => out.addPage(p));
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

async function extractFrom(src: PDFDocument, indexes: number[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, indexes);
  copied.forEach(p => out.addPage(p));
  copyInfo(src, out);
  return out.save();
}

/** Makes a new PDF from some pages. Not an Operation: it creates a new document. */
export async function extract(bytes: Uint8Array, indexes: number[]): Promise<Uint8Array> {
  const src = await load(bytes);
  checkIndexes(src, indexes);
  return extractFrom(src, indexes);
}

/** Splits into chunks of `every` pages. */
export async function splitEvery(bytes: Uint8Array, every: number): Promise<Uint8Array[]> {
  if (!Number.isInteger(every) || every < 1) throw new OperationError('Pages per file must be 1 or more.');
  // read once, not once per part
  const src = await load(bytes), n = src.getPageCount();
  const parts: Uint8Array[] = [];
  for (let s = 0; s < n; s += every) parts.push(await extractFrom(src, [...Array(Math.min(every, n - s)).keys()].map(i => i + s)));
  return parts;
}
