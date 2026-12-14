// Where MindBot keeps what it keeps in the app (its worker's own IndexedDB store, apart from the old engine's), and the
// check after a file is forgotten that nothing of it is left.
import type { KeptStore, MindBot } from 'mindbot';

/** MindBot's store: every key in memory (MindBot reads without waiting), each change written to IndexedDB after. */
export async function idbStore(name = 'pdfbrick-mindbot'): Promise<KeptStore & { flush(): Promise<void>; clearAll(): Promise<void>; entries(): [string, string][] }> {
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
  const put = (k: string, v: string | null) => {
    writes = writes.then(() => new Promise<void>(ok => {
      const tx = db.transaction('kept', 'readwrite'), s = tx.objectStore('kept');
      if (v === null) s.delete(k); else s.put(v, k);
      tx.oncomplete = () => ok(); tx.onerror = () => ok(); tx.onabort = () => ok();
    }));
  };
  return {
    getItem: k => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, String(v)); put(k, String(v)); },
    removeItem: k => { map.delete(k); put(k, null); },
    keys: prefix => [...map.keys()].filter(k => k.startsWith(prefix)),
    flush: () => writes,
    clearAll: async () => { for (const k of [...map.keys()]) { map.delete(k); put(k, null); } await writes; },
    entries: () => [...map.entries()],
  };
}

/** Forgets a file in every store MindBot has (forgetSource), then looks for it: in what it keeps (facts, the
 *  conversation, pending forgets, its ledger) and in what it holds in memory. `words`: words that must be gone too. */
export async function forgetAndCheck(bot: MindBot, store: { entries(): [string, string][]; flush?(): Promise<void> }, path: string, words: string[]) {
  const forgot = await bot.forgetSource(path);
  await store.flush?.();
  const low = (s: string) => s.toLowerCase();
  /* (the words must be gone everywhere; the path itself stays only in the ledger's tombstone, which keeps it from being
     read back) */
  const left = store.entries().filter(([, v]) => words.some(w => w && low(v).includes(low(w)))).map(([k]) => k);
  const named = store.entries().filter(([k, v]) => low(v).includes(low(path)) && !/(^|\.)life\.sources$/.test(k)).map(([k]) => k);
  const src = bot.sources().find(s => s.path === path) as { state?: string } | undefined;
  return { forgot, left, named, state: src?.state, pending: bot.status().sources.pending };
}
