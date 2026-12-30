/* Database Studio's databases, kept on this computer (IndexedDB 'pdfbrick-db'). A database marked Live is also kept in
   the open project as a workbook (one sheet a table, the sheet's id the table's, each record on a line of its own for
   good), so a value or chart from it can be put in Write, Slides, a drawing or a web page and is kept up to date like any
   Live Brick (Research ▸ Compile). */
import { cleanBase, liveGrid, sheetText, type Base } from './model';

const DB = 'pdfbrick-db';
let opening: Promise<IDBDatabase | null> | null = null;
/** The store; null when it cannot be opened now (the next call tries again). */
function db(): Promise<IDBDatabase | null> {
  const p = opening ??= new Promise<IDBDatabase | null>(res => {
    if (typeof indexedDB === 'undefined') { res(null); return; }
    let r: IDBOpenDBRequest; try { r = indexedDB.open(DB, 1); } catch { res(null); return; }
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('bases')) r.result.createObjectStore('bases', { keyPath: 'id' }); };
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); opening = null; }; d.onclose = () => { opening = null; }; res(d); };
    r.onerror = () => res(null);
  });
  void p.then(d => { if (!d && opening === p) opening = null; });
  return p;
}
/* (a transaction on a connection that has just closed throws) */
const within = async <T>(fail: T, run: (d: IDBDatabase, res: (v: T) => void) => void): Promise<T> => { const d = await db(); return d ? new Promise<T>(res => { try { run(d, res); } catch { opening = null; res(fail); } }) : fail; };

/** The databases kept, the last changed first; null when they cannot be read now. */
export const readBases = () => within<Base[] | null>(null, (d, res) => { const q = d.transaction('bases').objectStore('bases').getAll(); q.onsuccess = () => res((q.result as unknown[]).map(cleanBase).filter((b): b is Base => !!b).sort((a, b) => b.updated - a.updated)); q.onerror = () => res(null); });
export const bases = async (): Promise<Base[]> => (await readBases()) ?? [];
export const readBase = (id: string) => within<Base | null>(null, (d, res) => { const q = d.transaction('bases').objectStore('bases').get(id); q.onsuccess = () => res(cleanBase(q.result)); q.onerror = () => res(null); });

const channel = typeof BroadcastChannel === 'function' && typeof window !== 'undefined' ? new BroadcastChannel(DB) : null;
/** Tells when another window saved a database, or deleted it (`gone`). */
export function onSaved(f: (id: string, gone: boolean) => void) { if (channel) channel.onmessage = e => { if (typeof e.data === 'string') f(e.data, false); else if (typeof e.data?.gone === 'string') f(e.data.gone, true); }; }

/** Saves a database. `seen`: the `updated` of the one this was changed from; when another window has saved it since,
 *  or deleted it, nothing is written ('conflict'). */
export const saveBase = (b: Base, seen?: number) => within<'ok' | 'conflict' | 'failed'>('failed', (d, res) => {
  const tx = d.transaction('bases', 'readwrite'), s = tx.objectStore('bases'); let out: 'ok' | 'conflict' = 'ok';
  const g = s.get(b.id);
  g.onsuccess = () => { const now = g.result as Base | undefined; if (seen !== undefined && now?.updated !== seen) out = 'conflict'; else s.put(b); };
  tx.oncomplete = () => { if (out === 'ok') channel?.postMessage(b.id); res(out); };
  tx.onerror = tx.onabort = () => res('failed');
});
/** Deletes a database; false when it could not be. */
export const removeBase = (id: string) => within(false, (d, res) => { const tx = d.transaction('bases', 'readwrite'); tx.objectStore('bases').delete(id); tx.oncomplete = () => { channel?.postMessage({ gone: id }); res(true); }; tx.onerror = tx.onabort = () => res(false); });

/** The project workbook a Live database is kept as. */
export const liveBookId = (b: Base) => `db_${b.id}`.slice(0, 60);
/** Keeps a Live database in the project as a workbook (starting a project when none is open): documents showing its
 *  values are then offered the new ones, as with any workbook. */
export async function mirror(b: Base): Promise<void> {
  const [{ keepWorkbook }, io] = await Promise.all([import('../project/project'), import('../office/sheet-io')]);
  const book = b.tables.map(t => {
    const s = io.newSheet(t.name.slice(0, 31) || 'Table');
    s.id = t.id;
    liveGrid(t, b).forEach((row, r) => row.forEach((v, c) => { if (v !== '') s.cells.set(io.key(r, c), sheetText(v)); }));
    return s;
  });
  await keepWorkbook({ id: liveBookId(b), name: b.name, book });
}
