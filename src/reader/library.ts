// The reading library: every PDF read in the reading view, with where reading stopped, how far it got, time spent,
// collections and a small cover. Files stay where they are; the library only remembers them (and, in the desktop
// app, where they are, so a book opens again with one click).
import { controller, renderer } from '../app/state';
import { all, put, change, remove, keysFor, findBook, placeFrom, fitPages, mergeKeys, type Book, type Clip } from './store';
import { pathKey } from '../core/paths';

/** `known`: the library had this book before this session, so its saved place (even page 1) is the real one. */
interface Session { book: Book | null; ready: Promise<Book | null>; timer: number; lastMove: number; known: boolean; /** reading time not saved yet, in ms */ pending: number }
const sessions = new Map<string, Session>();
const ACTIVE = 5 * 60_000; /* page turns closer together than this count as reading time */

/** The open document that is this book, when its reading session knows it. */
export const openAs = (fid: string) => [...sessions].find(([, s]) => s.book?.fid === fid)?.[0];
/** Starts (or finds) the library entry for an open document. */
export function session(docId: string): Promise<Book | null> {
  const had = sessions.get(docId);
  if (had) return had.ready;
  const s: Session = { book: null, ready: Promise.resolve(null), timer: 0, lastMove: Date.now(), known: false, pending: 0 };
  s.ready = (async () => {
    const d = controller.list().find(x => x.id === docId); if (!d) return null;
    // the bytes as opened, so highlighting and saving while reading do not make it a different book
    const first = d.revisions[0] ?? controller.current(docId);
    const keys = await keysFor(first.bytes, d.name, first.pageCount);
    const { pathOf } = await import('../app/actions');
    let b = await findBook(keys);
    const now = Date.now();
    s.known = !!b;
    if (!b) b = { fid: keys[0], keys, name: d.name, pages: first.pageCount, page: 0, furthest: 0, opened: now, updated: now, minutes: 0, collections: [] };
    else b = fitPages({ ...b, keys: mergeKeys(b.keys, keys), name: d.name, opened: now }, first.pageCount);
    b.path = pathOf(docId) ?? b.path;
    s.book = b;
    await put('books', b);
    if (!b.cover) void cover(docId, b);
    return b;
  })().catch(() => null);
  sessions.set(docId, s);
  return s.ready;
}

/** A small picture of the first page for the shelf (about 120 pixels wide, a few kilobytes). */
async function cover(docId: string, b: Book) {
  try {
    const l = renderer.get(docId); if (!l) return;
    const p = l.doc.pages[0], scale = 120 / p.size.width;
    const url = await renderer.page(docId, 0, scale);
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d')!.drawImage(img, 0, 0);
    b.cover = c.toDataURL('image/jpeg', 0.7);
    await update(b.fid, { cover: b.cover });
  } catch { /* a shelf without a cover */ }
}

/** Remembers the page (and the sentence, for read aloud). Each document has its own timer, so switching tabs never
 *  drops another book's place. */
export function remember(docId: string, page: number, sentence?: number) {
  const s = sessions.get(docId);
  if (!s) { void session(docId).then(() => remember(docId, page, sentence)); return; }
  clearTimeout(s.timer);
  const now = Date.now();
  const gap = now - s.lastMove; s.lastMove = now;
  /* the time is kept until a save takes it: a page turned before the last one's save still counts its time */
  if (gap < ACTIVE) s.pending += gap;
  s.timer = window.setTimeout(async () => {
    const b = s.book ?? await s.ready; if (!b) return;
    const read = s.pending; s.pending = 0;
    // changed in one transaction against the stored record, so a collection or favourite set in the library
    // meanwhile is kept
    const saved = await change<Book>('books', b.fid, cur => {
      const x = { ...(cur ?? b) };
      const moved = page !== x.page;
      page = Math.max(0, Math.min(page, (x.pages || Infinity) - 1));
      x.page = page;
      if (sentence !== undefined) x.sentence = sentence; else if (moved) delete x.sentence;
      x.furthest = Math.max(x.furthest, page);
      x.minutes += read / 60_000;
      x.updated = now;
      return x;
    });
    if (saved) s.book = saved;
    s.known = true;
  }, 500);
}

export async function placeOf(docId: string): Promise<{ page: number; sentence?: number } | null> {
  const b = await session(docId);
  return placeFrom(b, !!sessions.get(docId)?.known);
}

export const books = () => all<Book>('books');
/** Changes some of a book's fields without touching the rest (a page turn saved meanwhile is kept). */
export async function update(fid: string, patch: Partial<Book>) {
  const saved = await change<Book>('books', fid, cur => cur && { ...cur, ...patch });
  if (saved) for (const s of sessions.values()) if (s.book?.fid === fid) s.book = saved;
  return saved;
}
/** A file renamed in Your files: its book opens from the new place, under the new name when it had the file's. */
export async function bookRenamed(from: string, to: string) {
  const same = (p?: string) => !!p && pathKey(p) === pathKey(from), nameOf = (p: string) => p.split(/[\\/]/).pop()!;
  for (const b of await books()) if (same(b.path)) await update(b.fid, { path: to, ...(b.name === nameOf(from) ? { name: nameOf(to) } : {}) });
  for (const c of await all<Clip>('clips')) if (same(c.source.path)) await change<Clip>('clips', c.id, x => x && { ...x, source: { ...x.source, path: to } });
}
export async function forgetBook(fid: string) { await remove('books', fid); }
/** A closed document: a save still waiting on its timer goes ahead. */
export function forgetSession(docId: string) { sessions.delete(docId); }

/** Reading progress, 0 to 1: the furthest page reached (a one-page book read is read to the end). */
export const progress = (b: Book) => (b.pages > 0 ? Math.min(1, (b.furthest + 1) / b.pages) : 0);
