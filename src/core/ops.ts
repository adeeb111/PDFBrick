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
      for (const i of indexes) {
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
      for (const i of [...new Set(indexes)].sort((a, b) => b - a)) doc.removePage(i);
      return doc.save();
    },
  };
}

/** Rebuilds the document in a new page order (used by drag-to-reorder and reverse). */
export function reorder(order: number[], label = 'Reordered pages'): Operation {
  return {
    kind: 'reorder',
    label,
    async run(bytes) {
      const src = await load(bytes);
      const n = src.getPageCount();
      if (order.length !== n || new Set(order).size !== n) throw new OperationError('The new page order must use every page once.');
      checkIndexes(src, order);
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, order);
      copied.forEach(p => out.addPage(p));
      return out.save();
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

/** Makes a new PDF from some pages. Not an Operation: it creates a new document. */
export async function extract(bytes: Uint8Array, indexes: number[]): Promise<Uint8Array> {
  const src = await load(bytes);
  checkIndexes(src, indexes);
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, indexes);
  copied.forEach(p => out.addPage(p));
  return out.save();
}

/** Splits into chunks of `every` pages. */
export async function splitEvery(bytes: Uint8Array, every: number): Promise<Uint8Array[]> {
  if (!Number.isInteger(every) || every < 1) throw new OperationError('Pages per file must be 1 or more.');
  const n = (await load(bytes)).getPageCount();
  const parts: Uint8Array[] = [];
  for (let s = 0; s < n; s += every) parts.push(await extract(bytes, [...Array(Math.min(every, n - s)).keys()].map(i => i + s)));
  return parts;
}
