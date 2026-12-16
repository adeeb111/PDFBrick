// Where MindBot keeps what it keeps in the app (its worker's own IndexedDB store, apart from the old engine's), and the
// check after a file is forgotten that nothing of it is left.
import type { KeptStore, MindBot } from 'mindbot';

/** MindBot's store: every key in memory (MindBot reads without waiting), each change written to IndexedDB after. */
export async function idbStore(name = 'pdfbrick-mindbot'): Promise<KeptStore & { flush(): Promise<void>; clearAll(): Promise<void>; entries(): [string, string][]; onDisk(): Promise<[string, string][]> }> {
  const db = await new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kept');
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const map = new Map<string, string>();
  await new Promise<void>((ok, no) => {
    const c = db.transaction('kept').objectStore('kept').openCursor();
    c.onsuccess = () => { const x = c.result; if (!x) { ok(); return; } map.set(String(x.key), String(x.value)); x.continue(); };
    c.onerror = () => no(c.error);
  });
  let writes: Promise<void> = Promise.resolve();
  /* the keys whose last change is not on the disk (the disk is full, the storage is broken): tried again when asked
     whether everything is kept, and said then if it still is not (PB-S03) */
  const failing = new Set<string>();
  const write = (k: string, v: string | null) => new Promise<void>(ok => {
    const no = () => { failing.add(k); ok(); };
    try {
      const tx = db.transaction('kept', 'readwrite'), s = tx.objectStore('kept');
      if (v === null) s.delete(k); else s.put(v, k);
      tx.oncomplete = () => { failing.delete(k); ok(); }; tx.onerror = no; tx.onabort = no;
    } catch { no(); }
  });
  const put = (k: string, v: string | null) => { writes = writes.then(() => write(k, v)); };
  const flush = async () => {
    await writes;
    if (!failing.size) return;
    for (const k of [...failing]) put(k, map.get(k) ?? null);
    await writes;
    if (failing.size) throw new Error('not kept');
  };
  return {
    getItem: k => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, String(v)); put(k, String(v)); },
    removeItem: k => { map.delete(k); put(k, null); },
    keys: prefix => [...map.keys()].filter(k => k.startsWith(prefix)),
    flush,
    clearAll: async () => { for (const k of [...map.keys()]) { map.delete(k); put(k, null); } await flush(); },
    entries: () => [...map.entries()],
    onDisk: () => new Promise((ok, no) => {
      const out: [string, string][] = [], c = db.transaction('kept').objectStore('kept').openCursor();
      c.onsuccess = () => { const x = c.result; if (!x) { ok(out); return; } out.push([String(x.key), String(x.value)]); x.continue(); };
      c.onerror = () => no(c.error);
    }),
  };
}

/** Forgets a file in every store MindBot has (forgetSource), then looks for it: in what it keeps (facts, the
 *  conversation, pending forgets, its ledger), in memory and as it is on the disk. `words`: words that must be gone too.
 *  Throws when what it forgot could not be written. */
export async function forgetAndCheck(bot: MindBot, store: { entries(): [string, string][]; flush?(): Promise<void>; onDisk?(): Promise<[string, string][]> }, path: string, words: string[]) {
  const forgot = await bot.forgetSource(path);
  await store.flush?.();
  const low = (s: string) => s.toLowerCase();
  /* (the words must be gone everywhere; the path itself stays only in the ledger's tombstone, which keeps it from being
     read back) */
  const all = [...store.entries(), ...await store.onDisk?.() ?? []], keys = (l: [string, string][]) => [...new Set(l.map(([k]) => k))];
  const left = keys(all.filter(([, v]) => words.some(w => w && low(v).includes(low(w)))));
  const named = keys(all.filter(([k, v]) => low(v).includes(low(path)) && !/(^|\.)life\.sources$/.test(k)));
  const src = bot.sources().find(s => s.path === path) as { state?: string } | undefined;
  return { forgot, left, named, state: src?.state, pending: bot.status().sources.pending };
}
