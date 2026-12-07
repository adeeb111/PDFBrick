/* Database Studio's databases, kept on this computer (IndexedDB 'pdfbrick-db'). A database marked Live is also kept in
   the open project as a workbook (one sheet a table, the sheet's id the table's), so a value or chart from it can be
   put in Write, Slides, a drawing or a web page and is kept up to date like any Live Brick (Research ▸ Compile). */
import { cleanBase, gridOf, type Base } from './model';

const DB = 'pdfbrick-db';
let opening: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  return opening ??= new Promise(res => {
    if (typeof indexedDB === 'undefined') { res(null); return; }
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('bases')) r.result.createObjectStore('bases', { keyPath: 'id' }); };
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); opening = null; }; res(d); };
    r.onerror = () => res(null); r.onblocked = () => res(null);
  });
}
export async function bases(): Promise<Base[]> {
  const d = await db(); if (!d) return [];
  return new Promise(res => { const q = d.transaction('bases').objectStore('bases').getAll(); q.onsuccess = () => res((q.result as unknown[]).map(cleanBase).filter((b): b is Base => !!b).sort((a, b) => b.updated - a.updated)); q.onerror = () => res([]); });
}
export async function saveBase(b: Base): Promise<boolean> {
  const d = await db(); if (!d) return false;
  return new Promise(res => { const tx = d.transaction('bases', 'readwrite'); tx.objectStore('bases').put(b); tx.oncomplete = () => res(true); tx.onerror = () => res(false); });
}
export async function removeBase(id: string) {
  const d = await db(); if (!d) return;
  await new Promise<void>(res => { const tx = d.transaction('bases', 'readwrite'); tx.objectStore('bases').delete(id); tx.oncomplete = tx.onerror = () => res(); });
}

/** The project workbook a Live database is kept as. */
export const liveBookId = (b: Base) => `db_${b.id}`.slice(0, 60);
/** Keeps a Live database in the project as a workbook (starting a project when none is open): documents showing its
 *  values are then offered the new ones, as with any workbook. */
export async function mirror(b: Base): Promise<void> {
  const [{ keepWorkbook }, io] = await Promise.all([import('../project/project'), import('../office/sheet-io')]);
  const book = b.tables.map(t => {
    const s = io.newSheet(t.name.slice(0, 31) || 'Table');
    s.id = t.id;
    gridOf(t, b).forEach((row, r) => row.forEach((v, c) => { if (v !== '') s.cells.set(io.key(r, c), v); }));
    return s;
  });
  await keepWorkbook({ id: liveBookId(b), name: b.name, book });
}
