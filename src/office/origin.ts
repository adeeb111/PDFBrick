// Word, PowerPoint and Excel files opened from disk in the desktop app: where each came from, so Ctrl+S saves the work
// back into that file (as Word, PowerPoint or Excel) instead of making a PDF. This is what lets PDFBrick stand in on a
// PC without Office: open the file, change it, save, and it is still the same .docx. Kept light (the app's start
// imports it): the dialog and the loss notes load only when a save needs them.

import { plainPath } from '../core/paths';
import { nextTurn } from '../core/save-turn';
import type { RecoveryEntry } from '../core/recovery';
import { toast } from '../app/dom';
import { t } from '../i18n/i18n';

export type OfficeKind = 'docx' | 'pptx' | 'xlsx';
export type Origin = { path: string; stamp?: string; kind: OfficeKind; shown: string;
  /* shared through a cloud folder: a change elsewhere already said (its stamp), and whether PDFBrick's owner file is there */
  seen?: string; /** the owner file written for it (where, and the name in it) */ claim?: { path: string; who: string }; /** being saved now (its stamp changes on disk before the save returns) */ saving?: boolean;
  /* the answer to "save over it?" for a file PDFBrick does not keep everything of: asked once per open file */
  over?: boolean;
  /* what the person said may be fewer in the saved file than in the one opened (a chart they deleted): asked once */
  fewer?: string };

/** key: the open document's id (Write, Slides) or the workbook's id (Sheets). */
const at = new Map<string, Origin>();

export const kindOf = (name: string): OfficeKind | null => (/\.docx$/i.test(name) ? 'docx' : /\.pptx$/i.test(name) ? 'pptx' : /\.xlsx$/i.test(name) ? 'xlsx' : null);
export function rememberOrigin(key: string, o: Origin) { at.set(key, o); share(key, o); }
export const originOf = (key: string) => at.get(key);
export function forgetOrigin(key: string) { const o = at.get(key); if (o) unshare(key, o); at.delete(key); packages.delete(key); slideSigs.delete(key); without.delete(key); }

// ---------------------------------------------------------------- shared through a cloud folder (OneDrive, Dropbox…)
/* the files open here from disk, watched while they are open: `alive` says whether the window holding one is still
   open (Sheets' windows) */
const watched = new Map<string, { o: Origin; alive?: () => boolean }>();
let timer = 0;
/* owner files written here, by the file they are beside: the name in each and how many documents and windows use it */
const claims = new Map<string, { who: string; count: number }>();
/** The name owner files carry: the author set in Settings, at most 53 UTF-16 units (never half a letter). */
const who = () => {
  let name = 'PDFBrick';
  try { name = localStorage.getItem('pdfbrick.author')?.trim() || 'PDFBrick'; } catch { /* the default */ }
  let out = '';
  for (const ch of name) { if (out.length + ch.length > 53) break; out += ch; }
  return out;
};
/** Starts watching a file opened from disk: says who else has it open (their Office program's owner file), leaves
 *  PDFBrick's own beside it, and says when it changes on disk (someone's save, synced by the cloud folder). */
export function share(key: string, o: Origin, alive?: () => boolean) {
  const before = watched.get(key); if (before && before.o !== o) unshare(key, before.o);
  watched.set(key, { o, alive });
  const still = () => watched.get(key)?.o === o;
  void (async () => {
    const n = await import('../app/native'); if (!n.isTauri()) return;
    const path = o.path, mine = claims.get(path);
    /* the same file open here twice (a second window or tab): one owner file, kept until the last one closes */
    if (mine) { mine.count++; o.claim = { path, who: mine.who }; }
    else {
      const other = await n.fileOwner(path);
      if (!still()) return;
      if (other) toast(t('{name} is open in Office by {person}. Saves can cross: if they do, both are kept.', { name: o.shown, person: other }));
      else {
        const me = who();
        if (await n.claimFile(path, me)) {
          /* closed while the owner file was being written: it goes again at once */
          if (!still()) { void n.releaseFile(path, me); return; }
          const c = claims.get(path);
          if (c) c.count++; else claims.set(path, { who: me, count: 1 });
          o.claim = { path, who: me };
        }
      }
    }
    if (!timer && watched.size) timer = window.setInterval(() => void check(), 5000);
  })();
}
function unshare(key: string, o: Origin) {
  if (watched.get(key)?.o === o) watched.delete(key);
  /* the owner file written when it opened, under the name written then (a save as a copy moves o.path on) */
  const c = o.claim; o.claim = undefined;
  const left = c ? claims.get(c.path) : undefined;
  if (c && left && --left.count <= 0) { claims.delete(c.path); void import('../app/native').then(n => n.releaseFile(c.path, c.who)); }
  if (!watched.size && timer) { clearInterval(timer); timer = 0; }
}
/** The work now belongs to another file (Save as, or saved as a copy): the owner file moves from the old file to the
 *  new one, and the new one is watched instead. */
export function moveOrigin(o: Origin, to: Partial<Origin>) {
  const key = [...watched].find(([, w]) => w.o === o)?.[0], alive = key ? watched.get(key)!.alive : undefined;
  if (key) unshare(key, o);
  Object.assign(o, to);
  if (key) share(key, o, alive);
}
if (typeof addEventListener === 'function') addEventListener('beforeunload', () => { for (const [k, w] of watched) unshare(k, w.o); });
/* one check at a time: a share that stopped answering made each 5 s tick start another that waited behind it */
let checking = false;
async function check() {
  if (checking || document.visibilityState !== 'visible') return;
  checking = true;
  try { await checkNow(); } finally { checking = false; }
}
async function checkNow() {
  const n = await import('../app/native');
  for (const [key, w] of [...watched]) {
    if (w.alive && !w.alive()) { unshare(key, w.o); continue; }
    /* (its own save: the stamp on disk is new before the save returns) */
    if (w.o.saving) continue;
    const { path, stamp } = w.o, now = await n.fileStamp(path);
    /* (closed, saved or saved elsewhere meanwhile: what was read says nothing of the file as it is now) */
    if (watched.get(key) !== w || w.o.saving || w.o.path !== path || w.o.stamp !== stamp) continue;
    if (!now || !stamp || now === stamp || now === w.o.seen) continue;
    w.o.seen = now;
    toast(t('{name} was changed on disk (someone saved it, or another program did).', { name: w.o.shown }), 'ok', { label: t('Open it as it is now'), run: () => void reopen(w.o.path) });
  }
}
/** Both kept: their file and this copy side by side in Compare files, theirs as the base. */
async function compareBoth(theirs: string, yours: string) {
  const n = await import('../app/native'), files = await n.readPaths([theirs, yours], 'look'), short = (p: string) => p.split(/[\\/]/).pop() ?? p;
  const gone = [theirs, yours].find(p => !files.some(f => f.path === p));
  if (gone) { toast(t('{name} could not be read.', { name: short(gone) }), 'bad'); return; }
  /* a damaged file is said, never left as an error nobody sees */
  try { await (await import('../workspaces/compare-files')).compareThese(files); }
  catch (e) { toast((e as Error).message, 'bad'); return; }
  (await import('../workspaces/inspect')).openTab('files');
}
async function reopen(path: string) {
  const n = await import('../app/native'), files = await n.readPaths([path]);
  if (files.length) await (await import('../app/actions')).openFiles(files);
}

/* the Word file a document was opened from, as it was read: saving lays the edited body back into it, so the parts
   PDFBrick does not edit (headers, footers, settings, the theme…) come back as they were (office/package.ts).
   Always the file as opened, never a later save: what is saved is worked out from it every time, so Undo stays right. */
const packages = new Map<string, Uint8Array>();
export function rememberPackage(key: string, bytes: Uint8Array) { packages.set(key, bytes); }
export const packageOf = (key: string) => packages.get(key);
/* what a save without that original would leave out: a crash copy keeps this list, not the file */
const without = new Map<string, string[]>();
export function rememberWithout(key: string, lost: string[]) { without.set(key, lost); }
/** What a crash copy keeps of the Office file a document is. */
export function officeCopy(key: string, shown?: string): RecoveryEntry['office'] {
  const o = at.get(key), lost = without.get(key);
  return o || lost ? { ...(o ? { path: o.path, stamp: o.stamp, kind: o.kind } : {}), shown: o?.shown ?? shown, ...(lost ? { lost } : {}) } : undefined;
}
/** A document restored from a crash copy is its Office file again: Ctrl+S goes back into it, and says first what would go
 *  from it, since the original's parts were not in the copy. */
export async function officeAgain(key: string, c: NonNullable<RecoveryEntry['office']>, open: () => boolean): Promise<void> {
  if (c.lost) { (await import('./losses')).rememberLosses(key, c.lost); rememberWithout(key, c.lost); }
  const { path, stamp, kind } = c;
  if (!path || !stamp || !kind || [...at.values()].some(o => o.path.toLowerCase() === path.toLowerCase())) return;
  const n = await import('../app/native');
  if (n.isTauri() && await n.allowAgain(path) !== null && open()) rememberOrigin(key, { path, stamp, kind: kind as OfficeKind, shown: c.shown ?? path });
}
/* each Word original's paragraph styles (docxToHtml's bases), kept from when it was opened: saving needs them, and
   reading the whole file again for them costs as much as opening it */
const basesRead = new WeakMap<Uint8Array, Record<string, string> | undefined>();
export function rememberBases(bytes: Uint8Array, bases: Record<string, string> | undefined) { basesRead.set(bytes, bases); }
/** The original Word file's paragraph styles as read (nothing when it cannot be read again: then all is written out). */
export async function basesOf(orig: Uint8Array): Promise<Record<string, string> | undefined> {
  /* (read once for each original: saving again does not read the whole file again) */
  if (!basesRead.has(orig)) { let b: Record<string, string> | undefined; try { b = (await import('./docx-io')).docxToHtml(orig).bases; } catch { b = undefined; } basesRead.set(orig, b); }
  return basesRead.get(orig);
}
/* a PowerPoint file's slides as they were when it opened (each page's drawing, by the slide part it came from): a
   slide whose page is the same when saved stays the original's own slide, exactly */
const slideSigs = new Map<string, Map<string, string>>();
/* what a slide holds, the same whatever order its keys are in; speaker notes are left out (they are a part of their
   own, written back on their own, so changing them leaves the slide itself as the file's own) */
/* (a long text, a picture's data, stands in as its length and a hash, so 200 slides sharing a master's logo do not
   make 200 copies of it) */
const short = (t: string) => { if (t.length <= 512) return t; let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return `#${t.length}:${h}:${t.slice(-64)}`; };
const canon = (v: unknown): unknown => (typeof v === 'string' ? short(v) : Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v as object).sort().filter(k => (v as Record<string, unknown>)[k] !== undefined).map(k => [k, canon((v as Record<string, unknown>)[k])])) : v);
/* (the slide master's own texts are left out too: a change to them is saved into the master, not the slide; so are the
   deck's sections and design, how the slide is shown (written into the file's own slide: office/pptx-timing.ts), and the number PowerPoint works out) */
const unnumbered = <F extends { id: string }>(f0: F): F => {
  /* (SmartArt's words are in the diagram's own parts: the slide is as it was) */
  const f = ((f0 as { src?: unknown }).src as string | undefined)?.startsWith?.('ppt/diagrams/') ? { ...f0, html: '', h: 0, mEdit: undefined } : f0;
  const h = (f as { html?: unknown }).html; return typeof h === 'string' && h.includes('data-field="page"') ? { ...f, html: h.replace(/(<span\b[^>]*data-field="page"[^>]*>)\d+(?=<)/g, '$1#') } : f; };
export const slideSig = (page: { slide?: string; frames?: { id: string }[] }) => JSON.stringify(canon({ ...page, slide: undefined, notes: undefined, section: undefined, theme: undefined, secs: undefined, transition: undefined, builds: undefined, trEdit: undefined, buildEdit: undefined, spids: undefined, zs: undefined, spell: undefined, frames: page.frames?.filter(f => !/^LY/.test(f.id)).map(unnumbered) }));
export function rememberSlides(key: string, pages: { slide?: string }[]) { slideSigs.set(key, new Map(pages.filter(p => p.slide).map(p => [p.slide!, slideSig(p)]))); }
export const slidesOf = (key: string) => slideSigs.get(key);

export const MIME: Record<OfficeKind, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

/** Where Save goes: 'over' the original file, 'copy' (Save as, next to it), or null when the person cancelled. When
 *  PDFBrick keeps everything in the file it is always 'over'; when it does not (`lost`: comments, tracked changes…),
 *  the person is asked once, and Save a copy is the safe default. */
export async function whereToSave(o: Origin, lost: string[] | undefined): Promise<'over' | 'copy' | null> {
  if (!lost?.length) return 'over';
  if (o.over !== undefined) return o.over ? 'over' : 'copy';
  const [{ askForm }, { lossNote }] = await Promise.all([import('../app/form'), import('./losses')]);
  const v = await askForm(t('Save over {name}?', { name: o.shown }), [], t('Save a copy'), lossNote(o.shown, lost), { also: t('Save over it') });
  if (!v) return null;
  o.over = !!v.also;
  return o.over ? 'over' : 'copy';
}

/** The copy's suggested name: "Report (PDFBrick).docx" beside "Report.docx". */
export const copyName = (o: Origin) => o.shown.replace(/(\.[^.]+)?$/, () => ` (PDFBrick).${o.kind}`);

/** Writes `bytes` over the original file. True when written; false when it could not be (said, and the caller then
 *  offers Save as): the file was changed by another program, moved or deleted since it was opened. */
export async function writeBack(o: Origin, bytes: Uint8Array, turn = nextTurn()): Promise<boolean> {
  const n = await import('../app/native');
  try {
    o.saving = true;
    try { o.stamp = await n.saveToPath(o.path, bytes, false, o.stamp, undefined, false, turn) ?? o.stamp; } finally { o.saving = false; }
    toast(t('Saved to {path}.', { path: plainPath(o.path) }));
    return true;
  } catch (e) {
    // both kept: someone's save is left as it is, this work goes beside it under the person's name, and Save goes on
    // writing there
    if (n.changedElsewhere(e)) {
      try {
        /* (a name Windows takes: no < > : " / \\ | ? *, no dot or space at the end, not too long) */
        const stem = Array.from(o.shown.replace(/\.[^.]+$/, '')).slice(0, 150).join(''), ext = /\.[^.]+$/.exec(o.shown)?.[0] ?? '';
        const person = who().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '') || 'PDFBrick';
        /* (without the marks that keep a name apart in right-to-left text: they are not for a file name) */
        const name = `${stem} (${t("{person}'s copy", { person }).replace(/[\u2066-\u2069]/g, '')})${ext}`;
        o.saving = true;
        let got: { path: string; stamp?: string };
        try { got = await n.saveBeside(o.path, name, bytes); } finally { o.saving = false; }
        const theirs = o.path;
        /* (the owner file beside theirs goes, and the copy is watched instead) */
        moveOrigin(o, { path: got.path, stamp: got.stamp, shown: got.path.split(/[\\/]/).pop() ?? name, over: true });
        toast(t('Someone saved {theirs} while it was open here. Theirs is kept as it is; yours was saved beside it as {yours}.', { theirs: theirs.split(/[\\/]/).pop() ?? '', yours: o.shown }), 'ok', { label: t('Compare'), run: () => void compareBoth(theirs, got.path) });
        return true;
      } catch { /* not possible here: Save as below */ }
    }
    toast(n.changedElsewhere(e) ? t('{name} was changed by another program after it was opened here, so it was not saved over. Choose where to save.', { name: o.shown })
      : n.missingFile(e) ? t('{name} is no longer where it was opened from. Choose where to save.', { name: o.shown })
      : t('Not saved: {reason}', { reason: String((e as Error)?.message ?? e) }), 'bad');
    return false;
  }
}

/** Saves `bytes` as the file the work came from: over it, or as a copy beside it (the Save as dialog, in its folder).
 *  True when saved. `original`: the file as it was opened. `turn`: which save it is, taken with the content. */
export async function saveOffice(o: Origin, bytes: Uint8Array, lost: string[] | undefined, original?: Uint8Array, turn = nextTurn()): Promise<boolean> {
  /* looked at before it can take the file's place */
  const bad = (await import('./check-package')).brokenPart(bytes, o.kind, original);
  if (bad) { toast(t('Not saved: {reason}', { reason: t('it was checked before saving and kept as it was ({why})', { why: bad }) }), 'bad'); return false; }
  let where = await whereToSave(o, lost);
  if (!where) return false;
  /* (a chart or an embedded file gone without a word from anything above: the person says whether they took it out) */
  const gone = where === 'over' && !lost?.length && original ? (await import('./check-package')).fewer(original, bytes) : [];
  if (gone.length && o.fewer !== gone.join()) {
    const { askForm } = await import('../app/form');
    const v = await askForm(t('Save over {name}?', { name: o.shown }), [], t('Save a copy'), t('The saved file would have fewer of these than the one you opened: {things}. If you took them out yourself, save over it.', { things: gone.join(', ') }), { also: t('Save over it') });
    if (!v) return false;
    if (v.also) o.fewer = gone.join(); else where = 'copy';
  }
  if (where === 'over' && await writeBack(o, bytes, turn)) return true;
  const n = await import('../app/native');
  const dir = o.path.replace(/[\\/][^\\/]*$/, '');
  try {
    const got: { stamp?: string } = {};
    o.saving = true;
    let chosen: string | null | undefined;
    try { chosen = await n.saveAsPath(copyName(o), bytes, dir, o.kind, got, turn); } finally { o.saving = false; }
    if (!chosen) return false;
    /* from now on Ctrl+S saves into the copy: it was written by PDFBrick, so nothing more is lost by saving over it */
    moveOrigin(o, { path: chosen, stamp: got.stamp, shown: chosen.split(/[\\/]/).pop() ?? o.shown, over: true });
    toast(t('Saved to {path}.', { path: plainPath(chosen) }));
    return true;
  } catch (e) { toast(t('Not saved: {reason}', { reason: String((e as Error)?.message ?? e) }), 'bad'); return false; }
}
