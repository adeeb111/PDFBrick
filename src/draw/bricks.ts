// The brick library: anything drawn once (a logo, a signature block, a price table, a network
// diagram) saved by name on this PC and dropped into any page of any file.
import type { Clip } from './features';
import { ROW_H } from './display';
import { t } from '../i18n/i18n';

/** What a drawing was saved as (Draw, Export, Save for reuse); one without a kind is any other saved drawing. */
export const OWN_KINDS = ['signature', 'logo', 'banner', 'wordart'] as const;
export type OwnKind = (typeof OWN_KINDS)[number];
export interface Brick { id: string; name: string; clip: Clip; at: number; kind?: OwnKind }

const DB = 'pdfbrick-bricks', STORE = 'bricks';
/* one connection, opened when first needed and kept (each call opened its own, and none was ever closed) */
let opening: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  return opening ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); opening = null; }; d.onclose = () => { opening = null; }; res(d); };
    /* (one that fails is tried again next time) */
    r.onerror = () => { opening = null; rej(r.error); };
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((res, rej) => {
    const work = d.transaction(STORE, mode), q = fn(work.objectStore(STORE));
    /* (a write counts once it is all kept: a full disk can still refuse it after the request itself went well) */
    if (mode === 'readonly') q.onsuccess = () => res(q.result); else work.oncomplete = () => res(q.result);
    q.onerror = () => rej(q.error); work.onabort = () => rej(work.error ?? q.error);
  });
}

/** The saved drawings, newest first; fails when they cannot be read. */
export async function loadBricks(): Promise<Brick[]> { return ((await tx('readonly', s => s.getAll())) as Brick[]).sort((a, b) => b.at - a.at); }
export async function listBricks(): Promise<Brick[]> {
  try { return await loadBricks(); } catch { return []; }
}
/** The library's limits: bricks hold their pictures whole, and every list reads them all. */
const MAX_BRICKS = 200, MAX_BRICK_CHARS = 5_000_000;

export async function saveBrick(name: string, clip: Clip, kind?: OwnKind): Promise<Brick> {
  // covers hide content that is not part of the brick, and are never pasted from it (see pasteClip)
  clip = { ...clip, page: { ...clip.page, covers: [] } };
  if (JSON.stringify(clip).length > MAX_BRICK_CHARS) throw new Error(t('That is too big to keep (over 5 MB, mostly pictures). Pick fewer items, or smaller pictures.'));
  if ((await listBricks()).length >= MAX_BRICKS) throw new Error(t('Your drawings are full ({n} saved). Delete some you no longer use, then save this one.', { n: MAX_BRICKS }));
  const b: Brick = { id: `B${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: name.trim().slice(0, 80) || 'Brick', clip, at: Date.now(), ...(kind ? { kind } : {}) };
  await put(b);
  return b;
}
async function put(b: Brick) {
  try { await tx('readwrite', s => s.put(b)); }
  catch (e) { throw (e as DOMException)?.name === 'QuotaExceededError' ? new Error(t('This computer has no room left for it. Delete some of your drawings, or free some disk space.')) : e; }
}
export async function renameBrick(id: string, name: string) {
  const b = (await loadBricks()).find(x => x.id === id); if (!b) return;
  await put({ ...b, name: name.trim().slice(0, 80) || b.name });
}
/** The saved signatures only (Settings, Privacy and data). */
export async function clearSignatures() { for (const b of await listBricks()) if (b.kind === 'signature') await deleteBrick(b.id); }
export async function deleteBrick(id: string) { await tx('readwrite', s => s.delete(id)); }
/** Empties the library (Settings, Privacy and data). */
export async function clearBricks() { try { await tx('readwrite', s => s.clear()); } catch { /* no library yet */ } }

/** The brick's size, so it can be dropped in the middle of the visible page. */
export function brickBounds(c: Clip) {
  /* a running min and max, not Math.min(...all points): a big freehand drawing has more points than a call can take */
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x: number, y: number) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
  c.page.boxes.forEach(b => { add(b.x - b.w / 2, b.y - b.h / 2); add(b.x + b.w / 2, b.y + b.h / 2); });
  // text by its lines' extent (about 0.6 em a letter), not just where it starts; notes wrap at 26 letters
  c.page.texts.forEach(t => { const ls = t.text.split('\n'), sz = t.size || 12; add(t.x, t.y - sz); add(t.x + ls.reduce((m, l) => Math.max(m, l.length), 0) * sz * 0.6, t.y + (ls.length - 1) * sz * 1.3 + sz * 0.3); });
  c.page.notes.forEach(n => { add(n.x, n.y); add(n.x + 160, n.y + 16 + 16 * n.text.split('\n').reduce((k, l) => k + Math.max(1, Math.ceil(l.length / 26)), 0)); });
  [...c.page.pics, ...c.page.frames].forEach(p => { add(p.x, p.y); add(p.x + p.w, p.y + p.h); });
  c.page.tables.forEach(t => { add(t.x, t.y); add(t.x + t.cols.reduce((a, w) => a + w, 0), t.y + t.rows.length * ROW_H(t)); });   /* rows as tall as they are drawn */
  c.page.ink.forEach(k => k.pts.forEach(q => add(q[0], q[1])));
  if (x0 === Infinity) return { x: 0, y: 0, w: 0, h: 0 };
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
