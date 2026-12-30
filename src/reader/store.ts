// What PDFBrick keeps about reading, on this computer only: the library (each book's place, progress, collections and
// a small cover), study cards, and passages collected for a Research Board. It lives in the browser's own database
// (IndexedDB), versioned, and every record read back is checked before it is used, so a damaged entry is skipped rather
// than breaking the reader.
//
// A book is known by more than its file name, so two books called "Notes.pdf" never share a bookmark: the PDF's own
// permanent ID when it has one, a fingerprint of its bytes, and (for files read before this) name and page count.
// Highlighting and saving changes the bytes but not the PDF's ID, so the place is kept.

const DB = 'pdfbrick-reader', VERSION = 1;

export interface Book {
  fid: string; keys: string[]; name: string; path?: string; pages: number;
  /** where reading stopped: page, and sentence within it for read aloud */
  page: number; sentence?: number;
  /** furthest page reached, for the progress bar */
  furthest: number;
  opened: number; updated: number; minutes: number;
  collections: string[]; fav?: boolean; cover?: string; author?: string;
}
export interface Card { id: string; front: string; back: string; deck: string; source?: { name: string; page: number; fid?: string }; due: number; interval: number; ease: number; reps: number; created: number }
export interface Clip { id: string; text: string; note?: string; source: { name: string; page: number; fid?: string; path?: string }; created: number; boxes?: { x: number; y: number; w: number; h: number }[] }

type Store = 'books' | 'cards' | 'clips';
let opening: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
  if (opening) return opening;
  opening = new Promise(res => {
    if (typeof indexedDB === 'undefined') { res(null); return; }
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('books')) d.createObjectStore('books', { keyPath: 'fid' });
      if (!d.objectStoreNames.contains('cards')) d.createObjectStore('cards', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('clips')) d.createObjectStore('clips', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    /* a failed open is tried again next time, not kept for the rest of the session */
    r.onerror = () => { opening = null; res(null); };
    r.onblocked = () => { opening = null; res(null); };
  });
  return opening;
}

/* numbers and lists a record lacks (a half-written or older one) are given their start, so it still shows; one without
   what names it is skipped */
const num = (v: unknown, or = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : or), words = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []), text = (v: unknown) => (typeof v === 'string' ? v : undefined);
type From = { name: string; page: number; fid?: string; path?: string };
const placeOf = (v: From): From => ({ ...v, name: text(v?.name) ?? '', page: num(v?.page) });
const whole = {
  books: (b: Book): Book => ({ ...b, keys: words(b.keys), pages: num(b.pages), furthest: num(b.furthest, b.page), opened: num(b.opened), updated: num(b.updated), minutes: num(b.minutes), collections: words(b.collections), cover: text(b.cover), author: text(b.author) }),
  cards: (c: Card): Card => ({ ...c, deck: text(c.deck) ?? '', interval: num(c.interval), ease: num(c.ease, 2.5), reps: num(c.reps), created: num(c.created), source: c.source && placeOf(c.source) }),
  clips: (c: Clip): Clip => ({ ...c, created: num(c.created), source: placeOf(c.source) }),
};
/** A record as it should be, or undefined when it cannot be used. */
const checked = <T>(store: Store, x: unknown): T | undefined => (valid[store](x) ? (whole[store] as unknown as (v: T) => T)(x as T) : undefined);
const valid: Record<Store, (x: unknown) => boolean> = {
  books: x => !!x && typeof (x as Book).fid === 'string' && Array.isArray((x as Book).keys) && typeof (x as Book).name === 'string' && Number.isFinite((x as Book).page),
  cards: x => !!x && typeof (x as Card).id === 'string' && typeof (x as Card).front === 'string' && typeof (x as Card).back === 'string' && Number.isFinite((x as Card).due),
  clips: x => !!x && typeof (x as Clip).id === 'string' && typeof (x as Clip).text === 'string' && !!(x as Clip).source,
};

export async function all<T>(store: Store): Promise<T[]> {
  const d = await db(); if (!d) return [];
  return new Promise(res => {
    const r = d.transaction(store).objectStore(store).getAll();
    r.onsuccess = () => res((r.result as unknown[]).flatMap(x => { const v = checked<T>(store, x); return v === undefined ? [] : [v]; }));
    r.onerror = () => res([]);
  });
}
export async function put<T>(store: Store, v: T): Promise<boolean> {
  const d = await db(); if (!d) return false;
  return new Promise(res => {
    const t = d.transaction(store, 'readwrite'); t.objectStore(store).put(v);
    t.oncomplete = () => res(true); t.onerror = () => res(false); t.onabort = () => res(false);
  });
}
/** Reads a record, changes it and writes it back in one transaction, so two writers (a page turn and a collection
 *  edit, or two windows) never overwrite each other's fields with an old copy. */
export async function change<T>(store: Store, key: string, fn: (v: T | undefined) => T | undefined): Promise<T | undefined> {
  const d = await db(); if (!d) return undefined;
  return new Promise(res => {
    const t = d.transaction(store, 'readwrite'), os = t.objectStore(store);
    let out: T | undefined;
    const r = os.get(key);
    r.onsuccess = () => {
      out = fn(checked<T>(store, r.result));
      if (out !== undefined) os.put(out);
    };
    t.oncomplete = () => res(out); t.onerror = () => res(undefined); t.onabort = () => res(undefined);
  });
}
export async function remove(store: Store, key: string): Promise<void> {
  const d = await db(); if (!d) return;
  await new Promise<void>(res => { const t = d.transaction(store, 'readwrite'); t.objectStore(store).delete(key); t.oncomplete = () => res(); t.onerror = () => res(); });
}

/** Where to open a book. A book the library already knew answers with its own place, page 1 (0) included; only a
 *  book it has never seen (and has not moved in yet) falls back to places saved before the library existed. */
export function placeFrom(b: Book | null, known: boolean): { page: number; sentence?: number } | null {
  return b && (known || b.page > 0) ? { page: b.page, sentence: b.sentence } : null;
}

/** The book with the page count the file has now. A file that got shorter since (pages removed, a repaired copy, a
 *  different file with the same PDF ID) keeps a place on its last page, never past its end ("Page 5 of 1"). */
export function fitPages(b: Book, pages: number): Book {
  const last = Math.max(0, pages - 1), x = { ...b, pages };
  if (x.page > last) { x.page = last; delete x.sentence; }
  if (x.furthest > last) x.furthest = last;
  return x;
}

/** Empties one store (the person's own "remove all"). */
export async function clear(store: Store): Promise<void> {
  const d = await db(); if (!d) return;
  await new Promise<void>(res => { const t = d.transaction(store, 'readwrite'); t.objectStore(store).clear(); t.oncomplete = () => res(); t.onerror = () => res(); });
}

/** The keys a file can be found by, strongest first: its permanent PDF ID, a fingerprint of its bytes, name and
 *  page count. */
export async function keysFor(bytes: Uint8Array, name: string, pages: number): Promise<string[]> {
  const keys: string[] = [];
  // the trailer (or cross-reference stream) near the end holds /ID [<first> <second>]; the first never changes
  const tail = new TextDecoder('latin1').decode(bytes.subarray(Math.max(0, bytes.length - 65536)));
  const id = [...tail.matchAll(/\/ID\s*\[\s*<([0-9A-Fa-f]{8,64})>/g)].pop()?.[1];
  if (id && !/^0+$/.test(id)) keys.push(`id:${id.toLowerCase()}`);
  const hex = (h: ArrayBuffer) => [...new Uint8Array(h).slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('');
  /* the whole file, so two versions that differ only in the middle are two books */
  try { keys.push(`fx:${hex(await crypto.subtle.digest('SHA-256', bytes as BufferSource))}`); } catch { /* no crypto here */ }
  try {
    // (a place kept before that is found by this one) first and last 64 KB and the length: quick on large books, and different for different files
    const head = bytes.subarray(0, 65536), end = bytes.subarray(Math.max(0, bytes.length - 65536));
    const buf = new Uint8Array(head.length + end.length + 8); buf.set(head); buf.set(end, head.length); new DataView(buf.buffer).setFloat64(head.length + end.length, bytes.length);
    keys.push(`fp:${hex(await crypto.subtle.digest('SHA-256', buf))}`);
  } catch { /* no crypto here: the other keys still work */ }
  keys.push(`nm:${name}|${pages}`);
  return keys;
}

/** The most keys a book keeps. */
export const MOST_KEYS = 24;
/** A book's keys with the ones its file has now: those first, then the ones it had, at most MOST_KEYS. Every saved
 *  version of a file brings a new fingerprint and a renamed one a new name, so the keys of a book edited often would
 *  otherwise grow for good (and every book is looked through by them each time a file is opened). Its PDF ID is among
 *  the file's own keys each time, so it is never the one let go. */
export const mergeKeys = (had: string[], now: string[]) => [...new Set([...now, ...had])].slice(0, MOST_KEYS);

/** The book a file is, by its keys. The name and page count only find a book that has no ID or fingerprint of its
 *  own (a place kept before those were saved): two different files called Notes.pdf with the same number of pages
 *  are two books, and the second must not open at the first's place and be merged into it. */
export async function findBook(keys: string[]): Promise<Book | null> {
  const books = await all<Book>('books');
  const strong = (k: string) => !k.startsWith('nm:'), whole = keys.filter(k => k.startsWith('fx:'));
  /* (a book whose whole file is known, and is another, is not found by its first and last parts. The ID is not held to
     this on purpose: it finds a book again after it was edited and saved; two files made from one template share an
     ID, and so a place) */
  const other = (x: Book) => whole.length > 0 && x.keys.some(k => k.startsWith('fx:')) && !whole.some(k => x.keys.includes(k));
  for (const k of keys) {
    const b = books.find(x => x.keys.includes(k) && !(k.startsWith('fp:') && other(x)) && (strong(k) || !x.keys.some(strong)));
    if (b) return b;
  }
  return null;
}
