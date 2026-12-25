// Crash copies of Sheets workbooks: the same store, times and limits as the open files' (actions.ts wireController).
import { recovery, type RecoveryEntry } from '../core/recovery';
import { SESSION } from '../core/session';
import { onPhone, newKept, keptChanged, drawBookFace } from './kept';
import { toast } from './dom';
import { t } from '../i18n/i18n';

/** What a copy keeps of a workbook, besides the file it was opened from. */
export type BookWork = Pick<RecoveryEntry, 'name' | 'bytes' | 'path' | 'stamp'> & { book: NonNullable<RecoveryEntry['book']> };
export interface BookWindow {
  open: () => boolean; unsaved: () => boolean;
  /** Changes with every edit; asked at each redraw, so it must cost nothing. */
  mark: () => string;
  /** The whole workbook as it is now. */
  work: () => BookWork;
  /** Puts what is being typed into its cell (the page is going away). */
  finish: () => void;
  /** The copy it was restored from: kept until this window has its own. */
  from?: string;
  /** Opened from a file (a phone lists it under Recent before it is changed). */
  opened?: boolean;
}

const BIG = 25 * 1024 * 1024;
const books = new Set<{ keys: () => string[]; unsaved: () => boolean; flush: () => void; drop: () => Promise<void> }>();
/* (off until the app starts them: a command-line run keeps none) */
let on = false, count = 0;
export function sheetCopies(keep: boolean) { on = keep; }
/** The copies of workbooks open now with unsaved work: clearing the crash copies leaves them. */
export const bookKeys = () => [...books].filter(b => b.unsaved()).flatMap(b => b.keys());
/** The page is going away: what waits for its copy is copied now. */
export const flushBooks = () => { for (const b of [...books]) b.flush(); };
/** Closed without saving: nothing is offered back. */
export async function dropBooks() { on = false; await Promise.all([...books].map(b => b.drop())); }

/** Follows a workbook's window: `touch` after a redraw or a save, `drop` when it closes. */
export function keepBook(w: BookWindow): { touch: () => void; drop: () => void } {
  /* (on a phone the copy is the workbook itself: it stays after a save or a close, app/kept.ts) */
  const phone = onPhone(), key = phone ? w.from ?? newKept() : `${SESSION}:sheet${++count}`;
  let old = phone ? undefined : w.from, timer: ReturnType<typeof setTimeout> | undefined, first = 0, seen = '', big = false, warned = false, stored = false;
  let kept: string[] | null = null;
  const calm = () => { clearTimeout(timer); timer = undefined; first = 0; };
  const drop = async () => {
    if (phone) { if (timer) copy(); calm(); return; }
    calm(); seen = ''; kept = null;
    const gone = [...(stored ? [key] : []), ...(old ? [old] : [])]; stored = false; old = undefined;
    for (const k of gone) await recovery.remove(k);
  };
  const copy = () => {
    calm();
    if (!on) return;
    if (!phone && (!w.open() || !w.unsaved())) { void drop(); return; }
    const k = w.work(), texts = k.book.sheets;
    /* (a change undone and done again: the same work is not written twice) */
    if (kept && kept.length === texts.length && kept.every((x, i) => x === texts[i])) return;
    kept = texts; stored = true;
    big = k.bytes.byteLength + 2 * texts.reduce((n, x) => n + x.length, 0) > BIG;
    void recovery.put({ key, at: Date.now(), ...k, ...(phone ? { kind: 'xls' as const } : {}) }).then(async ok => {
      if (ok) {
        if (phone) { if (!big) await drawBookFace(key, texts); keptChanged(); return; }
        /* (saved or closed while the copy was being written) */
        if (!stored || !w.open() || !w.unsaved()) { stored = true; await drop(); if (!w.open()) books.delete(me); return; }
        if (old) { const o = old; old = undefined; await recovery.remove(o); }
        return;
      }
      kept = null;
      if (phone) keptChanged(false);
      if (warned) return;
      warned = true;
      toast(t('No crash copy of {name} is kept (it is too large, or the space for copies is full), so save it now and then.', { name: k.name }), 'bad');
    });
  };
  const touch = () => {
    if (!on) return;
    if (!w.unsaved() && !(phone && (stored || w.opened || w.from))) { if (timer || stored || old) void drop(); return; }
    const m = w.mark(); if (m === seen) return;
    seen = m;
    const now = Date.now(); first ||= now;
    clearTimeout(timer);
    timer = setTimeout(copy, Math.max(0, Math.min(big ? 10000 : 3000, first + (big ? 60000 : 20000) - now)));
  };
  const me = { keys: () => [key, ...(old ? [old] : [])], unsaved: () => w.open() && w.unsaved(), flush: () => { if (on && w.open()) { w.finish(); copy(); } }, drop };
  books.add(me);
  return { touch, drop: () => { books.delete(me); void drop(); } };
}

/** Opens a workbook's crash copy in Sheets, unsaved, and joined to its file again when that can be reached. */
export async function openBookCopy(e: RecoveryEntry): Promise<boolean> {
  const b = e.book!, n = await import('./native');
  const back = e.path && e.stamp && n.isTauri() && await n.allowAgain(e.path) !== null ? { path: e.path, stamp: e.stamp } : undefined;
  if (b.repack) await (await import('../office/shown-pictures')).readyPictures(e.bytes);
  const { openSheet } = await import('../office/sheet');
  return openSheet(b.file ? { name: b.file, bytes: e.bytes } : undefined, { id: b.id, name: b.title, book: [] }, {
    repack: b.repack, again: { sheets: b.sheets, from: e.key },
    ...(back && b.kind === 'xlsx' ? { origin: { ...back, kind: 'xlsx' as const, shown: b.shown ?? e.name } } : {}), ...(back && b.kind === 'csv' ? { csv: back } : {}),
  });
}
