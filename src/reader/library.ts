// The reading library: every PDF read in the reading view, with where reading stopped, how far it got, time spent,
// collections and a small cover. Files stay where they are; the library only remembers them (and, in the desktop
// app, where they are, so a book opens again with one click).
import { controller, renderer } from '../app/state';
import { all, put, remove, keysFor, findBook, type Book } from './store';

interface Session { book: Book | null; ready: Promise<Book | null>; timer: number; lastMove: number }
const sessions = new Map<string, Session>();
const ACTIVE = 5 * 60_000; /* page turns closer together than this count as reading time */

/** Starts (or finds) the library entry for an open document. */
export function session(docId: string): Promise<Book | null> {
  const had = sessions.get(docId);
  if (had) return had.ready;
  const s: Session = { book: null, ready: Promise.resolve(null), timer: 0, lastMove: Date.now() };
  s.ready = (async () => {
    const d = controller.list().find(x => x.id === docId); if (!d) return null;
    // the bytes as opened, so highlighting and saving while reading do not make it a different book
    const first = d.revisions[0] ?? controller.current(docId);
    const keys = await keysFor(first.bytes, d.name, first.pageCount);
    const { pathOf } = await import('../app/actions');
    let b = await findBook(keys);
    const now = Date.now();
    if (!b) b = { fid: keys[0], keys, name: d.name, pages: first.pageCount, page: 0, furthest: 0, opened: now, updated: now, minutes: 0, collections: [] };
    else b = { ...b, keys: [...new Set([...b.keys, ...keys])], name: d.name, pages: first.pageCount, opened: now };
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
    await put('books', b);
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
  s.timer = window.setTimeout(async () => {
    const b = s.book ?? await s.ready; if (!b) return;
    const moved = page !== b.page;
    b.page = Math.max(0, page);
    if (sentence !== undefined) b.sentence = sentence; else if (moved) delete b.sentence;
    b.furthest = Math.max(b.furthest, page);
    if (gap < ACTIVE) b.minutes += gap / 60_000;
    b.updated = now;
    await put('books', b);
  }, 500);
}

export async function placeOf(docId: string): Promise<{ page: number; sentence?: number } | null> {
  const b = await session(docId);
  return b && b.page > 0 ? { page: b.page, sentence: b.sentence } : null;
}

export const books = () => all<Book>('books');
export async function update(b: Book) { await put('books', b); }
export async function forgetBook(fid: string) { await remove('books', fid); }
/** A closed document: a save still waiting on its timer goes ahead. */
export function forgetSession(docId: string) { sessions.delete(docId); }

/** Reading progress, 0 to 1: the furthest page reached. */
export const progress = (b: Book) => (b.pages > 1 ? Math.min(1, (b.furthest + 1) / b.pages) : b.furthest > 0 ? 1 : 0);
