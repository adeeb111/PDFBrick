// On a phone the copies of the work (core/recovery.ts) are its files: there is no disk to save to while typing, so a
// copy stays after a save or a close and is what Recent on the phone's home screen opens again.
import { recovery, type RecoveryMeta } from '../core/recovery';
import { controller, renderer } from './state';
import { may } from '../core/rights';
import { drawings } from '../draw/store';

const KEPT = 'kept:';
export const isKept = (key: string) => key.startsWith(KEPT);
export const newKept = () => `${KEPT}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
/** The phone screens are on (mobile/shell.ts mountMobile), so copies are kept as the phone's files. */
export const onPhone = () => typeof document !== 'undefined' && !!document.body?.classList?.contains('mobile');

/** Which copy an open document is: the same one for as long as it is open, and the one it was opened from. */
const keys = new Map<string, string>();
export const keptKey = (docId: string) => { let k = keys.get(docId); if (!k) keys.set(docId, k = newKept()); return k; };
export const joinKept = (docId: string, key: string) => { keys.set(docId, key); };
export const openedAs = (key: string) => controller.list().find(d => keys.get(d.id) === key)?.id;
export const keptOf = (docId: string) => keys.get(docId);

/** Files only opened and never changed: the newest are kept, the older ones make room. Changed work is never let go. */
const OPENED = 20;
export async function makeRoom() {
  const plain = (await recovery.list()).filter(m => m.plain && !openedAs(m.key)).sort((a, b) => b.at - a.at);
  for (const m of plain.slice(OPENED)) await recovery.remove(m.key);
}

/** How much of a file's text is kept beside it for finding it. */
const WORDS = 20_000;
const FACE = 320;
/** The canvas a small picture is drawn on: as wide as a card needs, and no taller than a page. */
function paper(ratio: number) {
  const c = document.createElement('canvas'); c.width = FACE; c.height = Math.min(Math.round(FACE * 1.3), Math.round(FACE * ratio));
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  return { c, g };
}
const loaded = async (src: string) => { const i = new Image(); i.src = src; await i.decode(); return i; };
const plainWords = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, WORDS);
/** A small picture of a file's first page and its words, for Files. Written beside its copy, so the list shows and finds
 *  it without opening it; made again at every change, so words taken out of the file are not kept here. */
export async function drawFace(docId: string, kind: 'pdf' | 'doc' | 'ppt' = 'pdf') {
  try {
    const rev = controller.current(docId), made = kind !== 'pdf';
    /* (what is written lies over the page until the file is saved: the page without its earlier print, then the writing) */
    const bytes = made ? await (await import('../draw/pdf')).withoutArt(rev.bytes) : rev.bytes, id = bytes === rev.bytes ? docId : `${docId}#base`;
    const doc = await renderer.sync(id, rev.id, bytes), s = doc.doc.pages[0].size, tall = FACE * s.height / s.width;
    const { c, g } = paper(s.height / s.width); g.drawImage(await loaded(await renderer.page(id, 0, FACE / s.width)), 0, 0, FACE, tall);
    let words = '';
    if (made) {
      const { toPrims, toSvg } = await import('../draw/display');
      const art = toSvg(toPrims(drawings.page(docId, 0), { notes: false, drawing: true }), new Set());
      g.drawImage(await loaded(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${FACE * 2}" height="${tall * 2}" viewBox="0 0 ${s.width} ${s.height}">${art}</svg>`)}`), 0, 0, FACE, tall);
      for (const p of [...drawings.allPages(docId).entries()].sort((a, b) => a[0] - b[0])) for (const f of p[1].frames) if (words.length < WORDS) words += ` ${new DOMParser().parseFromString(f.html.replace(/<(\/p|\/h\d|\/li|\/td|br)\b/gi, ' $&'), 'text/html').body.textContent ?? ''}`;
    } else for (let i = 0; i < doc.doc.pages.length && words.length < WORDS; i++) words += ` ${await renderer.pageText(docId, i)}`;
    const k = keys.get(docId); /* (no words where its author does not allow copying: it is found by its name) */
    if (k) await recovery.tag(k, { face: c.toDataURL('image/jpeg', 0.7), words: may(docId, 'copy') ? plainWords(words) : '' });
  } catch { /* the kind of file is shown instead */ }
}
/** The same for a workbook: the top left of its first sheet. */
export async function drawBookFace(key: string, sheets: string[]) {
  try {
    const [{ bookOfCopy, key: at }, { bookCalc }] = await Promise.all([import('../office/sheet-io'), import('../office/book-calc')]);
    const book = bookOfCopy(sheets), first = book[0], calc = bookCalc(() => book), { c, g } = paper(1.3), w = FACE / 3, h = 32;
    g.strokeStyle = '#d5d8dd'; g.fillStyle = '#16181d'; g.font = '19px sans-serif'; g.textBaseline = 'middle';
    for (let r = 0; r * h < c.height; r++) for (let k = 0; k < 3; k++) {
      g.strokeRect(k * w + 0.5, r * h + 0.5, w, h);
      if (!first.cells.get(at(r, k))) continue;
      const v = calc.value(first.name, r, k), x = String(v ?? ''), num = typeof v === 'number';
      g.save(); g.beginPath(); g.rect(k * w, r * h, w - 4, h); g.clip(); g.textAlign = num ? 'right' : 'left'; g.fillText(x, num ? (k + 1) * w - 7 : k * w + 7, r * h + h / 2 + 1); g.restore();
    }
    let words = ''; for (const s of book) for (const v of s.cells.values()) if (words.length < WORDS && !v.startsWith('=')) words += ` ${v}`;
    await recovery.tag(key, { face: c.toDataURL('image/jpeg', 0.7), words: plainWords(words) });
  } catch { /* the kind of file is shown instead */ }
}

const heard = new Set<(ok: boolean) => void>();
/** Told when a copy was written or taken away; false when one could not be written. */
export const onKept = (fn: (ok: boolean) => void) => { heard.add(fn); return () => { heard.delete(fn); }; };
export const keptChanged = (ok = true) => { for (const f of [...heard]) f(ok); };
/** What Recent shows, newest first. */
export const keptList = async (): Promise<RecoveryMeta[]> => (await recovery.list()).sort((a, b) => b.at - a.at);
export async function removeKept(key: string) { await recovery.remove(key); keptChanged(); }
