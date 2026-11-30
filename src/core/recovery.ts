// Crash recovery: unsaved work is copied to local storage on this PC (IndexedDB)
// a few seconds after each change, and cleared on save or close.

export interface RecoveryEntry { key: string; name: string; at: number; bytes: Uint8Array }

const DB = 'pdfbrick-recovery', STORE = 'docs';

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'key' });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => { d.close(); resolve(req.result); };
    t.onerror = () => { d.close(); reject(t.error); };
  });
}

/** Copies above this size are not attempted: they would not fit in the browser's storage. */
export const MAX_RECOVERY_BYTES = 200 * 1024 * 1024;

export const recovery = {
  /** False when the copy could not be kept (too large, storage full or blocked), so the caller can say so. */
  async put(e: RecoveryEntry): Promise<boolean> {
    if (e.bytes.byteLength > MAX_RECOVERY_BYTES) return false;
    try { await tx('readwrite', s => s.put(e)); return true; } catch { return false; }
  },
  async remove(key: string) { try { await tx('readwrite', s => s.delete(key)); } catch { /* ignore */ } },
  async all(): Promise<RecoveryEntry[]> { try { return await tx('readonly', s => s.getAll()); } catch { return []; } },
  async clear() { try { await tx('readwrite', s => s.clear()); } catch { /* ignore */ } },
};
