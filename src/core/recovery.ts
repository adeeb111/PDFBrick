// Crash recovery: unsaved work is copied to local storage on this PC (IndexedDB)
// a few seconds after each change, and cleared on save or close.
import { t } from '../i18n/i18n';

/** `drawings`: the document's editable drawings and text boxes (JSON of their pages) when they had changes not yet in
 *  the PDF, so work done in Draw is kept too, and `states` its captured drawing states (JSON). `path`: where the
 *  document was opened from or last saved to, so the offer can say which file it is and Save can go back there, and
 *  `stamp` that file as it was read or written then, so Save after a restore writes back to it only while no other
 *  program has changed it (else it asks, as any Save does). */
export interface RecoveryEntry { key: string; name: string; at: number; bytes: Uint8Array; /** what its author allowed, when it was limited */ rights?: import('./rights').Rights; plain?: boolean; kind?: RecoveryMeta['kind']; drawings?: string; states?: string; path?: string; stamp?: string; /** the file that still has words taken out of this copy (redact-hold.ts heldWithout) */ redacted?: string; /** the Word or PowerPoint file the work is (office/origin.ts officeCopy) */ office?: { path?: string; stamp?: string; kind?: string; shown?: string; lost?: string[] }; /** what the tab was (Write, a deck, not saved anywhere yet), which its PDF does not say */ was?: { write?: boolean; deck?: boolean; fresh?: boolean }; /** a Sheets workbook: `bytes` is then the file it was opened from, or empty (app/sheet-copies.ts) */ book?: { id: string; title: string; sheets: string[]; file?: string; repack?: boolean; kind?: 'xlsx' | 'csv'; shown?: string } }

const DB = 'pdfbrick-recovery', STORE = 'docs', META = 'meta';
/** What a copy is (name, time, size) without its bytes: listed at start without reading every copy into memory. */
export interface RecoveryMeta { key: string; name: string; at: number; size: number; path?: string; /** opened, not changed (app/kept.ts) */ plain?: boolean; kind?: 'doc' | 'ppt' | 'xls' | 'pdf'; /** a small picture of its first page (a phone's Files) */ face?: string; /** the start of its words, for finding it by what it says */ words?: string }

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'key' });
      if (!r.result.objectStoreNames.contains(META)) r.result.createObjectStore(META, { keyPath: 'key' });
    };
    // storage held by another PDFBrick window (an upgrade waiting) or broken must not hang the start: after 5 s the
    // copies are skipped (every caller treats a failure as "no copies") and the app goes on
    let gaveUp = false;
    const late = setTimeout(() => { gaveUp = true; reject(new Error(t('crash copies are not reachable now'))); }, 5000);
    r.onsuccess = () => { clearTimeout(late); if (gaveUp) r.result.close(); else resolve(r.result); };
    r.onerror = () => { clearTimeout(late); reject(r.error); };
    r.onblocked = () => { clearTimeout(late); reject(new Error(t('crash copies are held by another PDFBrick window'))); };
  });
}

async function tx<T>(stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    // a full disk aborts the transaction (QuotaExceededError) with no error event: without onabort the copy never
    // finished, so the caller waited forever and the connection stayed open. A copy that cannot be made at all
    // (a request that throws) also lets the connection go
    let t: IDBTransaction, req: IDBRequest<T> | void;
    try { t = d.transaction(stores, mode); req = fn(t); } catch (e) { d.close(); reject(e); return; }
    t.oncomplete = () => { d.close(); resolve(req ? req.result : (undefined as T)); };
    t.onerror = () => { d.close(); reject(t.error); };
    t.onabort = () => { d.close(); reject(t.error ?? new Error('aborted')); };
  });
}

/** Copies above this size are not attempted: they would not fit in the browser's storage. */
export const MAX_RECOVERY_BYTES = 200 * 1024 * 1024;

/** All the copies together take at most this much of the disk (PB-A12). A copy past it is not made, and that is said:
 *  an older one is someone's unsaved work too, never thrown away to make room. */
export const MAX_ALL_BYTES = 1024 * 1024 * 1024;
/** What a copy takes: the PDF, and the drawings and states kept beside it (two bytes a letter). */
const sizeOf = (e: RecoveryEntry) => e.bytes.byteLength + 2 * ((e.drawings?.length ?? 0) + (e.states?.length ?? 0) + (e.book?.sheets.reduce((n, s) => n + s.length, 0) ?? 0));
/** The name it is offered under: the Word or PowerPoint file's own, not that of the PDF its copy is kept as. */
const nameOf = (e: RecoveryEntry) => e.office?.shown ?? e.name;

export const recovery = {
  /** False when the copy could not be kept (too large, the space for copies used up, storage full or blocked), so the
   *  caller can say so. */
  async put(e: RecoveryEntry): Promise<boolean> {
    const size = sizeOf(e);
    if (size > MAX_RECOVERY_BYTES) return false;
    try {
      /* (listed, not read: the sizes are kept beside the copies; its own last copy gives its place up). Counted and
         written as one, so two copies made at the same time, in two windows too, never go past the limit together */
      let fits = false;
      await tx([STORE, META], 'readwrite', t => {
        const r = t.objectStore(META).getAll();
        r.onsuccess = () => {
          fits = (r.result as RecoveryMeta[]).reduce((n, m) => n + (m.key === e.key ? 0 : m.size), 0) + size <= MAX_ALL_BYTES;
          if (!fits) return;
          t.objectStore(STORE).put(e); t.objectStore(META).put({ key: e.key, name: nameOf(e), at: e.at, size, ...(e.path ? { path: e.path } : {}), ...(e.plain ? { plain: true } : {}), ...(e.kind ? { kind: e.kind } : {}) });
        };
      });
      return fits;
    } catch { return false; }
  },
  /** Puts the small picture of its first page and its words beside a copy that is still kept. */
  async tag(key: string, tag: { face?: string; words?: string }) { try { await tx([META], 'readwrite', t => { const s = t.objectStore(META), r = s.get(key); r.onsuccess = () => { if (r.result) s.put({ ...r.result, ...tag }); }; }); } catch { /* it has none, then */ } },
  async remove(key: string) { try { await tx([STORE, META], 'readwrite', t => { t.objectStore(STORE).delete(key); t.objectStore(META).delete(key); }); } catch { /* ignore */ } },
  /** Takes a copy away and looks that it is gone: for words taken out for good, where "probably" is not enough. Throws
   *  when it is still there or the storage cannot be reached. */
  async erase(key: string): Promise<void> {
    await tx([STORE, META], 'readwrite', t => { t.objectStore(STORE).delete(key); t.objectStore(META).delete(key); });
    if (await tx<number>([STORE], 'readonly', t => t.objectStore(STORE).count(key)) || await tx<number>([META], 'readonly', t => t.objectStore(META).count(key))) throw new Error('still there');
  },
  /** The copies kept, without their bytes. Copies kept by an older PDFBrick (before the list) are listed once by reading them.
   *  With `strict`, storage that cannot be read throws (the start check tries again) instead of giving no copies. */
  async list(strict = false): Promise<RecoveryMeta[]> {
    try {
      const meta = await tx<RecoveryMeta[]>([META], 'readonly', t => t.objectStore(META).getAll());
      const keys = await tx<IDBValidKey[]>([STORE], 'readonly', t => t.objectStore(STORE).getAllKeys());
      /* (the same keys, not only as many: another window may have removed one copy and kept another in between) */
      const kept = new Set(keys.map(String)), have = new Set(meta.map(m => m.key));
      if (keys.length === meta.length && meta.every(m => kept.has(m.key))) return meta;
      /* (a listing without its copy is dropped) */
      const out = meta.filter(m => kept.has(m.key));
      for (const k of keys) {
        if (have.has(String(k))) continue;
        const e = await this.get(String(k));
        if (e) { out.push({ key: e.key, name: nameOf(e), at: e.at, size: sizeOf(e), ...(e.path ? { path: e.path } : {}) });
          /* (only while the copy is still there: it may have been removed since the list was read) */
          const m = out[out.length - 1];
          await tx([STORE, META], 'readwrite', t => { const r = t.objectStore(STORE).getKey(m.key); r.onsuccess = () => { if (r.result !== undefined) t.objectStore(META).put(m); }; }); }
      }
      return out;
    } catch (e) { if (strict) throw e; return []; }
  },
  async get(key: string): Promise<RecoveryEntry | null> { try { return (await tx<RecoveryEntry | undefined>([STORE], 'readonly', t => t.objectStore(STORE).get(key))) ?? null; } catch { return null; } },
  async clear() { try { await tx([STORE, META], 'readwrite', t => { t.objectStore(STORE).clear(); t.objectStore(META).clear(); }); } catch { /* ignore */ } },
};
