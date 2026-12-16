// A small in-memory IndexedDB, enough for reader/store.ts and search/folders.ts (open, upgrade, object stores with a
// key path or keys of their own, get/getAll/getAllKeys/count/put/delete/clear, key ranges, transaction complete). Test
// harness only.
type Req = { result?: any; error?: any; onsuccess?: any; onerror?: any; onupgradeneeded?: any; onblocked?: any };
const dbs = new Map<string, { version: number; stores: Map<string, { keyPath?: string; rows: Map<string, { k: any; v: any }> }> }>();
/* keys in IndexedDB's order: numbers, then strings, then arrays (element by element) */
const rank = (k: any) => (typeof k === 'number' ? 0 : typeof k === 'string' ? 1 : 2);
export function cmp(a: any, b: any): number {
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (Array.isArray(a)) { for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = cmp(a[i], b[i]); if (c) return c; } return a.length - b.length; }
  return a < b ? -1 : a > b ? 1 : 0;
}
const id = (k: any) => JSON.stringify(k);
type Range = { lower?: any; upper?: any; lo?: boolean; uo?: boolean };
const inRange = (k: any, r: any) => {
  if (r === null || r === undefined) return true;
  if (!(r && typeof r === 'object' && 'isRange' in r)) return cmp(k, r) === 0;
  const q = r as Range;
  if (q.lower !== undefined) { const c = cmp(k, q.lower); if (c < 0 || (c === 0 && q.lo)) return false; }
  if (q.upper !== undefined) { const c = cmp(k, q.upper); if (c > 0 || (c === 0 && q.uo)) return false; }
  return true;
};
(globalThis as any).IDBKeyRange = {
  lowerBound: (lower: any, lo = false) => ({ isRange: true, lower, lo }),
  upperBound: (upper: any, uo = false) => ({ isRange: true, upper, uo }),
  bound: (lower: any, upper: any, lo = false, uo = false) => ({ isRange: true, lower, upper, lo, uo }),
  only: (k: any) => ({ isRange: true, lower: k, upper: k }),
};
const later = (f: () => void) => setTimeout(f, 0);
/** Writes fail (a full disk, a locked profile) or never answer, while set. */
export const idbWrites = { fail: false, hang: false };
/** A store's rows, by key (for a test to look at). */
export const idbRows = (db: string, store: string) => new Map([...(dbs.get(db)?.stores.get(store)?.rows.values() ?? [])].map(x => [x.k, x.v]));
/** Puts a row in a store before the app opens it (the store is made if need be). */
export function idbSeed(db: string, store: string, key: any, value: any, keyPath?: string, version = 1) {
  let d = dbs.get(db); if (!d) { d = { version, stores: new Map() }; dbs.set(db, d); }
  let s = d.stores.get(store); if (!s) { s = { keyPath, rows: new Map() }; d.stores.set(store, s); }
  s.rows.set(JSON.stringify(key), { k: key, v: structuredClone(value) });
}
function makeDb(name: string) {
  const d = dbs.get(name)!;
  const db: any = {
    objectStoreNames: { contains: (n: string) => d.stores.has(n) },
    createObjectStore: (n: string, o?: { keyPath?: string }) => { const had = d.stores.get(n); d.stores.set(n, { keyPath: o?.keyPath, rows: had?.rows ?? new Map() }); return {}; },
    deleteObjectStore: (n: string) => { d.stores.delete(n); },
    close() {},
    transaction() {
      let pending = 0, done = false;
      const tx: any = { oncomplete: null, onerror: null, onabort: null };
      const finish = () => later(() => { if (!pending && !done) { done = true; tx.oncomplete?.(); } });
      const req = (fn: () => any): Req => { const r: Req = {}; pending++; later(() => { r.result = fn(); pending--; r.onsuccess?.({ target: r }); finish(); }); return r; };
      /* a write that fails aborts its transaction; one that hangs never answers */
      const write = (fn: () => any): Req => {
        if (idbWrites.hang) { pending++; return {}; }
        if (idbWrites.fail) { const r: Req = {}; pending++; later(() => { done = true; r.error = new Error('write failed'); r.onerror?.({ target: r }); tx.onerror?.(); tx.onabort?.(); }); return r; }
        return req(fn);
      };
      tx.objectStore = (n: string) => {
        const s = d.stores.get(n)!;
        const sorted = (r?: any, most?: number) => [...s.rows.values()].filter(x => inRange(x.k, r)).sort((a, b) => cmp(a.k, b.k)).slice(0, most || undefined);
        return {
          get: (k: any) => req(() => structuredClone(s.rows.get(id(k))?.v)),
          getAll: (r?: any, most?: number) => req(() => sorted(r, most).map(x => structuredClone(x.v))),
          getAllKeys: (r?: any, most?: number) => req(() => sorted(r, most).map(x => structuredClone(x.k))),
          count: (r?: any) => req(() => sorted(r).length),
          openCursor: () => { let i = 0; const all = sorted(), r: Req = {}, step = () => { pending++; later(() => { const x = all[i++]; r.result = x ? { key: x.k, value: structuredClone(x.v), continue: step } : null; pending--; r.onsuccess?.({ target: r }); finish(); }); }; step(); return r; },
          put: (v: any, key?: any) => write(() => { const k = s.keyPath ? v[s.keyPath] : key; s.rows.set(id(k), { k: structuredClone(k), v: structuredClone(v) }); return k; }),
          delete: (k: any) => write(() => { for (const x of sorted(k)) s.rows.delete(id(x.k)); }),
          clear: () => write(() => { s.rows.clear(); }),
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
      let d = dbs.get(name); const upgrade = !d || d.version < version, oldVersion = d ? d.version : 0;
      if (!d) { d = { version, stores: new Map() }; dbs.set(name, d); }
      d.version = Math.max(d.version, version);
      r.result = makeDb(name);
      if (upgrade) r.onupgradeneeded?.({ target: r, oldVersion });
      r.onsuccess?.({ target: r });
    });
    return r;
  },
  deleteDatabase(name: string) { const r: Req = {}; later(() => { dbs.delete(name); r.onsuccess?.({}); }); return r; },
};
