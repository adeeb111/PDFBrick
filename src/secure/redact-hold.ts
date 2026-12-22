// Words taken out of an open file are still in the file on disk until it is saved. Until then its path is held: the
// index of your folders does not read it, and Ask does not learn from it, so the words just forgotten are not read back
// in. The hold is kept on this computer (in localStorage, with the app's other small notes), so a crash or a restart
// does not let it go. It is let go when the version with the words taken out is saved over that file (checked against
// the document's undo history: Undo past the change, then Save, keeps it held), or when the file is closed without
// that: the file on disk is then the original, as chosen.
import { controller } from '../app/state';
import type { Revision } from '../core/controller';
import { t } from '../i18n/i18n';

const KEY = 'pdfbrick.redact.held';
const norm = (p: string) => p.replace(/\\/g, '/').toLowerCase();
let held: Set<string> | null = null;
const paths = () => {
  if (!held) { held = new Set(); try { const v: unknown = JSON.parse(localStorage.getItem(KEY) || '[]'); if (Array.isArray(v)) for (const p of v) if (typeof p === 'string') held.add(p); } catch { /* none kept */ } }
  return held;
};
const keep = () => { try { if (paths().size) localStorage.setItem(KEY, JSON.stringify([...paths()])); else localStorage.removeItem(KEY); } catch { /* held for this session */ } };

/** True while the file at this path still has words taken out of it in an open document (or one not saved before the
 *  app last closed): the index and Ask leave it alone. */
export const isHeld = (path: string) => paths().has(norm(path));

/** The open documents that hold a path: the path, and the changes that took the words out (kept in the undo history
 *  until then, so a save can be checked against them; `was`: kept already for another reason). */
const owners = new Map<string, { path: string; revs: { id: number; was: boolean }[] }>();

/** MindBot told to forget a file, and whether it has nothing of it left: false when it could not be reached or the look
 *  after found something. */
const mindbotForgets = async (path: string, o: { saved: boolean; words?: string[] }): Promise<boolean> => {
  try {
    const r = await (await import('../mindbot/client')).forgetRedacted(path, o) as { error?: string; left?: string[]; named?: string[]; forgot?: { failed?: unknown[] } } | null | undefined;
    return !r || !(r.error !== undefined || r.left?.length || r.named?.length || r.forgot?.failed?.length);
  } catch { return false; }
};

/** Holds the file a document was opened from, after `rev` took words out of it. The file is held at once; the answer,
 *  which can take a moment, is whether Ask's memory of it is cleared (`words`: what must not be found there any more). */
export function hold(docId: string, path: string, rev: Revision, words: string[] = []): Promise<boolean> {
  paths().add(norm(path)); keep();
  /* (MindBot, in the trial, forgets what it read of the file now; it is not read again until the version without the
     words is saved) */
  const cleared = mindbotForgets(path, { saved: false, words });
  const o = owners.get(docId);
  const r = { id: rev.id, was: !!rev.keep };
  rev.keep = true;
  if (o && norm(o.path) === norm(path)) o.revs.push(r); else owners.set(docId, { path, revs: [...(o?.revs ?? []), r] });
  return cleared;
}

function letGo(docId: string, path: string) {
  const o = owners.get(docId);
  if (o) {
    owners.delete(docId);
    try { const d = controller.get(docId); for (const r of o.revs) if (!r.was) { const v = d.revisions.find(x => x.id === r.id); if (v) v.keep = false; } } catch { /* closed */ }
  }
  /* (another open document holding the same file keeps it held) */
  if ([...owners.values()].some(x => norm(x.path) === norm(path))) return;
  paths().delete(norm(path)); keep();
  /* (let go without the version without the words saved: the file on disk is the original, by choice, and MindBot may
     read it again as the index does; after a save, forgetRedacted does this once nothing of the old version is left) */
  if (!saving) void import('../mindbot/client').then(m => m.relearnFile(path)).catch(() => undefined);
}
/* set while savedTo lets a hold go: MindBot reads the file again only after its check (forgetRedacted) */
let saving = false;

/** Where the changes that took words out are in the document's history. One no longer there does not count: it was undone
 *  and another change made in its place (its words are back by choice), or a redaction that keeps no older version let
 *  the versions before it go (its words are out of that one too). */
const places = (o: { revs: { id: number }[] }, d: { revisions: { id: number }[] }) => o.revs.map(r => d.revisions.findIndex(x => x.id === r.id)).filter(i => i >= 0);

/** Whether the document as it is now has a change that took words out of the file at `path`: the version on disk has
 *  words this one must not leave behind. */
export function takesOut(docId: string, path: string): boolean {
  const o = owners.get(docId);
  if (!o || norm(o.path) !== norm(path)) return false;
  try { const d = controller.get(docId); return places(o, d).some(i => i <= d.cursor); } catch { return false; }
}

/** After a document was saved to `path`: when what was saved has a change that took words out, the copies kept of the
 *  file go; when it has all of them (none undone), the hold goes too. */
export function savedTo(docId: string, path: string) {
  const o = owners.get(docId);
  if (!o || norm(o.path) !== norm(path)) return;
  let d;
  try { d = controller.get(docId); } catch { return; }
  const saved = d.revisions.findIndex(r => r.id === d.savedRevisionId), at = places(o, d), file = o.path;
  if (!at.some(i => i <= saved)) return;
  /* the version with the words was kept as this save wrote over it (kept.rs), and earlier ones may hold them too: a
     save with words taken out leaves none of them on this PC */
  if ('__TAURI_INTERNALS__' in globalThis) void import('@tauri-apps/api/core').then(m => m.invoke('kept_forget', { path: file }))
    .catch(async () => (await import('../app/dom')).toast(t('An earlier version, with the words still in it, could not be removed from Kept copies. Clear them in Settings › Privacy and data.'), 'bad')).catch(() => undefined);
  if (!at.every(i => i <= saved)) return;
  saving = true;
  try { letGo(docId, file); } finally { saving = false; }
  /* MindBot forgets the file again and is checked to have nothing of it left, then may read the saved version */
  void mindbotForgets(file, { saved: true }).then(async ok => { if (!ok) (await import('../app/dom')).toast(`${t('Ask notes')}: ${t('NOT CLEARED: the words may still be found there')}`, 'bad'); }).catch(() => undefined);
}

/** A document closed (`file`: the file it was opened from, or its crash copy came from). Closed without the version
 *  with the words taken out saved there, the file on disk is the original, by choice: the hold goes. A hold left from
 *  before the app last closed goes the same way when that file is opened and closed again. */
export function closed(docId: string, file?: string) {
  const o = owners.get(docId);
  if (o) letGo(docId, o.path);
  if (file && isHeld(file) && ![...owners.values()].some(x => norm(x.path) === norm(file))) letGo(docId, file);
}

/** PDFBrick closing with its files let go (saved, or Don't save): each open document's hold goes with it. */
export function leaving() { for (const [docId, o] of [...owners]) letGo(docId, o.path); }
