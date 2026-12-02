// A small in-memory IndexedDB, enough for reader/store.ts and search/folders.ts (open, upgrade, object stores with a
// key path, get/getAll/put/delete/clear, transaction complete). Test harness only.
type Req = { result?: any; error?: any; onsuccess?: any; onerror?: any; onupgradeneeded?: any; onblocked?: any };
const dbs = new Map<string, { version: number; stores: Map<string, { keyPath: string; rows: Map<any, any> }> }>();
const later = (f: () => void) => setTimeout(f, 0);
function makeDb(name: string) {
  const d = dbs.get(name)!;
  const db: any = {
    objectStoreNames: { contains: (n: string) => d.stores.has(n) },
    createObjectStore: (n: string, o: { keyPath: string }) => { d.stores.set(n, { keyPath: o.keyPath, rows: new Map() }); return {}; },
    close() {},
    transaction(names: string | string[]) {
      let pending = 0, done = false;
      const tx: any = { oncomplete: null, onerror: null, onabort: null };
      const finish = () => later(() => { if (!pending && !done) { done = true; tx.oncomplete?.(); } });
      const req = (fn: () => any): Req => { const r: Req = {}; pending++; later(() => { r.result = fn(); pending--; r.onsuccess?.({ target: r }); finish(); }); return r; };
      tx.objectStore = (n: string) => {
        const s = d.stores.get(n)!;
        return {
          get: (k: any) => req(() => structuredClone(s.rows.get(k))),
          getAll: () => req(() => [...s.rows.values()].map(v => structuredClone(v))),
          put: (v: any) => req(() => { s.rows.set(v[s.keyPath], structuredClone(v)); return v[s.keyPath]; }),
          delete: (k: any) => req(() => { s.rows.delete(k); }),
          clear: () => req(() => { s.rows.clear(); }),
        };
      };
      finish();
      return tx;
    },
  };
  return db;
}
(globalThis as any).indexedDB = {
  open(name: string, version = 1) {
    const r: Req = {};
    later(() => {
      let d = dbs.get(name); const upgrade = !d || d.version < version;
      if (!d) { d = { version, stores: new Map() }; dbs.set(name, d); }
      d.version = Math.max(d.version, version);
      r.result = makeDb(name);
      if (upgrade) r.onupgradeneeded?.({ target: r });
      r.onsuccess?.({ target: r });
    });
    return r;
  },
  deleteDatabase(name: string) { const r: Req = {}; later(() => { dbs.delete(name); r.onsuccess?.({}); }); return r; },
};
