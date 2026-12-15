// Ask's larger stores (what it learned across your files, how they connect) in IndexedDB ('pdfbrick-ask'), which has
// room for them, instead of the browser's small localStorage, which the rest of the app shares. Where IndexedDB cannot
// be opened, localStorage is used, cut to fit. Kept on this computer.

const DB = 'pdfbrick-ask', STORE = 'kv';
let opening: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  return opening ??= new Promise<IDBDatabase | null>(res => {
    if (typeof indexedDB === 'undefined') { res(null); return; }
    let r: IDBOpenDBRequest; try { r = indexedDB.open(DB, 1); } catch { res(null); return; }
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
    r.onsuccess = () => { const d = r.result; d.onclose = () => { opening = null; }; res(d); };
    r.onerror = () => { opening = null; res(null); };
  });
}

/** A value kept under a name, or null. */
export async function kvGet<T>(key: string): Promise<T | null> {
  const d = await db().catch(() => null);
  if (!d) { try { return JSON.parse(localStorage.getItem(key) || 'null') as T | null; } catch { return null; } }
  const got = await new Promise<T | null>(res => { try { const q = d.transaction(STORE).objectStore(STORE).get(key); q.onsuccess = () => res((q.result as T) ?? null); q.onerror = () => res(null); } catch { res(null); } });
  if (got !== null) return got;
  /* (what an older version kept in localStorage: read once, and moved here on the next save) */
  try { return JSON.parse(localStorage.getItem(key) || 'null') as T | null; } catch { return null; }
}
/** Keeps a value under a name; `cap` is how much of localStorage it may use when IndexedDB cannot be opened. True when
 *  it was kept (false: this session only). */
export async function kvSet(key: string, value: unknown, cap = 1_000_000): Promise<boolean> {
  const d = await db().catch(() => null);
  if (!d) { try { const s = JSON.stringify(value); if (s.length <= cap) { localStorage.setItem(key, s); return true; } localStorage.removeItem(key); } catch { /* this session only */ } return false; }
  const kept = await new Promise<boolean>(res => { try { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(value, key); t.oncomplete = () => res(true); t.onerror = t.onabort = () => res(false); } catch { res(false); } });
  /* (a copy left in localStorage by an older version goes, to give that room back) */
  try { localStorage.removeItem(key); } catch { /* nothing there */ }
  return kept;
}
export async function kvDel(key: string): Promise<void> {
  try { localStorage.removeItem(key); } catch { /* nothing there */ }
  const d = await db().catch(() => null);
  if (d) await new Promise<void>(res => { try { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).delete(key); t.oncomplete = t.onerror = () => res(); } catch { res(); } });
}
