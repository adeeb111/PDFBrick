// Words taken out of an open file are still in the file on disk until it is saved. Until then its path is held: the
// index of your folders does not read it, and Ask does not learn from it, so the words just forgotten are not read back
// in. The hold is kept on this computer (in localStorage, with the app's other small notes), so a crash or a restart
// does not let it go. It is let go when the version with the words taken out is saved over that file (checked against
// the document's undo history: Undo past the change, then Save, keeps it held), or when the file is closed without
// that: the file on disk is then the original, as chosen.
import { pathKey } from '../core/paths';
import { controller } from '../app/state';
import type { Revision } from '../core/controller';
import { t } from '../i18n/i18n';

const KEY = 'pdfbrick.redact.held';
const norm = pathKey;
let held: Set<string> | null = null;
const paths = () => {
  if (!held) { held = new Set(); try { const v: unknown = JSON.parse(localStorage.getItem(KEY) || '[]'); if (Array.isArray(v)) for (const p of v) if (typeof p === 'string') held.add(norm(p)); } catch { /* none kept */ } }
  /* (a file held by a link's path is held by its real one once that is known: one file, however its path is written) */
  for (const p of [...held]) if (norm(p) !== p) { held.delete(p); held.add(norm(p)); }
  return held;
};
const keep = () => { try { if (paths().size) localStorage.setItem(KEY, JSON.stringify([...paths()])); else localStorage.removeItem(KEY); } catch { /* held for this session */ } };

/** True while the file at this path still has words taken out of it in an open document (or one not saved before the
 *  app last closed): the index and Ask leave it alone. */
export const isHeld = (path: string) => paths().has(norm(path));

/** The open documents that hold a path: the path, and the changes that took the words out (kept in the undo history
 *  until then, so a save can be checked against them; `was`: kept already for another reason). `also`: files it held
 *  before it was saved as another one and had words taken out again. */
const owners = new Map<string, { path: string; revs: { id: number; was: boolean }[]; also?: string[] }>();
/** What a document held when it was saved without the words: undone and saved again, the file has them back, and the save
 *  after a Redo must clear the copies as the first one did. (`also`, as above, until it is closed.) */
const past = new Map<string, { path: string; revs: { id: number; was: boolean }[]; also?: string[] }>();

/** MindBot told to forget a file, and whether it has nothing of it left: false when it could not be reached or the look
 *  after found something. */
const mindbotForgets = async (path: string, o: { saved: boolean; words?: string[] }): Promise<boolean> => {
  try {
    const F = await import('../search/folders'), file = await F.asIndexed(path).catch(() => path);
    const r = await (await import('../mindbot/client')).forgetRedacted(file, o) as { error?: string; left?: string[]; named?: string[]; forgot?: { failed?: unknown[] } } | null | undefined;
    return !r || !(r.error !== undefined || r.left?.length || r.named?.length || r.forgot?.failed?.length);
  } catch { return false; }
};

/** Holds the file a document was opened from, after `rev` took words out of it. The file is held at once; the answer,
 *  which can take a moment, is whether Ask's memory of it is cleared (`words`: what must not be found there any more). */
export function hold(docId: string, path: string, rev: Revision, words: string[] = []): Promise<boolean> {
  paths().add(norm(path)); keep();
  /* (a crash copy put back may name it by a link not looked up yet) */
  void import('../app/native').then(n => n.fileKey(path)).then(keep).catch(() => undefined);
  /* (MindBot, in the trial, forgets what it read of the file now; it is not read again until the version without the
     words is saved) */
  const cleared = mindbotForgets(path, { saved: false, words });
  const o = owners.get(docId);
  const r = { id: rev.id, was: !!rev.keep };
  rev.keep = true;
  if (o && norm(o.path) === norm(path)) o.revs.push(r); else owners.set(docId, { path, revs: [...(o?.revs ?? []), r], ...(o ? { also: [...(o.also ?? []), o.path] } : {}) });
  return cleared;
}

function letGo(docId: string, path: string) {
  const o = owners.get(docId);
  if (o) {
    owners.delete(docId);
    if (saving) past.set(docId, { ...o, also: [...(o.also ?? []), ...(past.get(docId)?.also ?? [])] });
    try { const d = controller.get(docId); for (const r of o.revs) if (!r.was) { const v = d.revisions.find(x => x.id === r.id); if (v) v.keep = false; } } catch { /* closed */ }
  }
  if (!saving) for (const p of o?.also ?? []) if (norm(p) !== norm(path)) free(p, false);
  free(path, saving);
}
function free(path: string, saving: boolean) {
  /* (another open document holding the same file keeps it held) */
  if ([...owners.values()].some(x => norm(x.path) === norm(path))) return;
  paths().delete(norm(path)); keep();
  /* (let go without the version without the words saved: the file on disk is the original, by choice, and MindBot may
     read it again as the index does; after a save, forgetRedacted does this once nothing of the old version is left) */
  /* (it left the index when it was held: read again now, or it is missing from Your files until the next look) */
  const leaves = going;
  void import('../search/folders').then(async F => {
    if (!saving) void F.asIndexed(path).then(async p => (await import('../mindbot/client')).relearnFile(p)).catch(() => undefined);
    if (!leaves) await F.readAgain(path);
  }).catch(() => undefined);
}
/* set while PDFBrick closes: there is no time to read them, so the folders are looked at when Your files opens next */
let going = false;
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

/** The file a document holds, or undefined. */
export const heldBy = (docId: string): string | undefined => owners.get(docId)?.path;
/** What a crash copy of the document must say: the file that still has the words this version is without. Restored, the
 *  copy holds that file again (hold, with the version restored), or its Save would keep a copy with the words in it. */
export const heldWithout = (docId: string): string | undefined => { const p = heldBy(docId); return p !== undefined && takesOut(docId, p) ? p : undefined; };

/** The copies kept of a file go: a version with words taken out was written over it, and they may still have them. */
function forgetKept(file: string) {
  if ('__TAURI_INTERNALS__' in globalThis) void import('@tauri-apps/api/core').then(m => m.invoke('kept_forget', { path: file }))
    .catch(async () => (await import('../app/dom')).toast(t('An earlier version, with the words still in it, could not be removed from Kept copies. Clear them in Settings › Privacy and data.'), 'bad')).catch(() => undefined);
}
/** A copy of the open documents written over `path`, which stays none of theirs (a project inside a PDF, a deck without
 *  its hidden slides). */
export function copiedTo(path: string) { for (const [id, o] of owners) if (norm(o.path) === norm(path) && takesOut(id, o.path)) { forgetKept(o.path); return; } }

/** After a document was saved to `path`: when what was saved has a change that took words out, the copies kept of the
 *  file go; when it has all of them (none undone), the hold goes too. */
export function savedTo(docId: string, path: string) {
  const o = owners.get(docId) ?? past.get(docId);
  if (!o || norm(o.path) !== norm(path)) return;
  let d;
  try { d = controller.get(docId); } catch { return; }
  const saved = d.revisions.findIndex(r => r.id === d.savedRevisionId), at = places(o, d), file = o.path;
  if (!owners.has(docId)) {
    if (at.some(i => i > saved)) { past.delete(docId); owners.set(docId, o); paths().add(norm(file)); keep(); }
    return;
  }
  if (!at.some(i => i <= saved)) return;
  /* the version with the words was kept as this save wrote over it (kept.rs), and earlier ones may hold them too: a
     save with words taken out leaves none of them on this PC */
  forgetKept(file);
  if (!at.every(i => i <= saved)) return;
  saving = true;
  try { letGo(docId, file); } finally { saving = false; }
  /* MindBot forgets the file again and is checked to have nothing of it left, then may read the saved version */
  void mindbotForgets(file, { saved: true }).then(async ok => { if (!ok) (await import('../app/dom')).toast(`${t('Ask notes')}: ${t('NOT CLEARED: the words may still be found there')}`, 'bad'); }).catch(() => undefined);
}

const forgetPast = (docId: string) => { const also = past.get(docId)?.also ?? []; past.delete(docId); for (const p of also) free(p, false); };

/** A document closed (`file`: the file it was opened from, or its crash copy came from). Closed without the version
 *  with the words taken out saved there, the file on disk is the original, by choice: the hold goes. A hold left from
 *  before the app last closed goes the same way when that file is opened and closed again. */
export function closed(docId: string, file?: string) {
  const o = owners.get(docId);
  if (o) letGo(docId, o.path);
  forgetPast(docId);
  if (file && isHeld(file) && ![...owners.values()].some(x => norm(x.path) === norm(file))) letGo(docId, file);
}

/** PDFBrick closing with its files let go (saved, or Don't save): each open document's hold goes with it. */
export function leaving() {
  if (!owners.size && !past.size) return;
  going = true;
  try { localStorage.removeItem('pdfbrick.index.updated'); } catch { /* looked at when it is due */ }
  for (const [docId, o] of [...owners]) letGo(docId, o.path); for (const id of [...past.keys()]) forgetPast(id);
  going = false;
}
