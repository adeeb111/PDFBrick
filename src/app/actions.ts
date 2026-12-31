import { pathCase, plainPath } from '../core/paths';
import { nextTurn, SaveLine } from '../core/save-turn';
import { keepTyping } from './typing';
import { state, controller, renderer, refresh, saveUi, shownName, shownNames, decks, writes, fresh } from './state';
import { isReading, reads } from './reader';
import { csvSafe } from '../office/delimited';
import { originOf, forgetOrigin, officeCopy, officeAgain } from '../office/origin';
import { routeOf } from '../formats/registry';
import { toast, askNumber, pickPdfs, pickWith, download, esc } from './dom';
import { askForm, ask, askUnsaved, setFormTool } from './form';
import { unlockForOpen, ownerOpened, passwordOf } from './unlock';
import { forgetLock, keepLock, lockOf } from '../core/kept-lock';
import { goingOut } from './going-out';
import { forgetRights, limited, rightsOf, setRights, type Rights } from '../core/rights';
import { PAGE_SHAPE_TOOLS } from './pageshape';
import { toolById } from '../tools/registry';
import type { ToolContext } from '../tools/types';
import { OperationError, type Operation, type AtomicWriter } from '../core/controller';
import { recovery, type RecoveryMeta } from '../core/recovery';
import { SESSION } from '../core/session';
import { onPhone, keptKey, joinKept, openedAs, isKept, makeRoom, keptChanged, drawFace } from './kept';
import { sheetCopies, flushBooks, dropBooks, bookKeys } from './sheet-copies';
import { runSearch } from '../search/search';
import { drawings } from '../draw/store';
import { readStored } from '../draw/pdf';
import { keepReading, letReadingGo } from '../core/reading';
import { isEmpty } from '../draw/model';
import { pickNative, readPaths, rememberRecent, isTauri, allowAgain, saveToPath, saveAsPath, pickSave, writePlace, forgetPlace, type Place, baseName, changedElsewhere, missingFile, fileKey, keepFile } from './native';
import { topLayer } from './layers';
import { parkSheet } from './sheet-tabs';
import { t, tn, plain } from '../i18n/i18n';
import { hold, heldWithout } from '../secure/redact-hold';

// Recovery entries are keyed per app session so a new session never overwrites an older one.
/* (on a phone the copy is the phone's own file, with a name that lasts: kept.ts) */
const rkey = (docId: string) => onPhone() ? keptKey(docId) : `${SESSION}:${docId}`;
/* Each open window holds a lock by its session's name for as long as it is open, so another window can tell its crash
   copies (work being done there) from those of a window that is gone. Without the Locks API nothing is known, and every
   other session's copies are offered. */
const LOCK = 'pdfbrick-window:', locks = () => (typeof navigator === 'undefined' ? undefined : navigator.locks);
const holdWindow = () => { try { void locks()?.request(LOCK + SESSION, () => new Promise<void>(() => {})).catch(() => undefined); } catch { /* not known, then */ } };
/** Whether a crash copy belongs to a window that is open now. */
async function inOpenWindow(): Promise<(key: string) => boolean> {
  let names: string[] = [];
  try { names = ((await locks()?.query())?.held ?? []).map(l => l.name ?? ''); } catch { /* not known */ }
  const on = new Set(names.filter(n => n.startsWith(LOCK)).map(n => n.slice(LOCK.length)));
  return key => on.has(key.split(':')[0]);
}
/** What each document's crash copy holds now (its revision, drawings, name and place): a copy of the same is not
 *  written again. Forgotten whenever the copy is removed. */
const copied = new Map<string, string>();
/** Removes a document's crash copy. */
const removeCopy = async (docId: string) => {
  /* (on a phone it is the file itself: it stays after a save or a close, and goes from Recent) */
  if (onPhone()) { copied.delete(docId); restoredFrom.delete(docId); return; }
  copied.delete(docId); const old = restoredFrom.get(docId); restoredFrom.delete(docId);
  await recovery.remove(rkey(docId)); if (old) await recovery.remove(old);
};
/** The crash copy a restored document came from, while it is still kept under its old name (it could not be moved to the
 *  document's own, or part of it could not be read): it goes when the document is saved or closed. */
const restoredFrom = new Map<string, string>();
/** Confidential documents: no crash copy is ever written of them (their own choice, in Redact). */
const noCopies = new Set<string>();
/** Takes away what PDFBrick keeps on this PC of a document's earlier versions: its crash copy at once; `forGood` also
 *  its undo history and the drawings kept with it, and no crash copy is made of it again (PB-A10). Throws when the crash
 *  copy is still there, so the check says so. */
export async function forgetEarlier(docId: string, forGood: boolean) {
  if (forGood) {
    noCopies.add(docId);
    (await import('../draw/commit')).forgetVersions(docId);
    drawings.load(docId, new Map());
    controller.forgetOthers(docId);
  }
  copied.delete(docId);
  await recovery.erase(rkey(docId));
}
/** After the work was saved elsewhere (Save as Word or PowerPoint): its crash copy goes when nothing is left unsaved. */
export async function savedElsewhere(docId: string) {
  /* (a new document saved as Word or PowerPoint keeps its name without ".pdf") */
  const d = controller.list().find(x => x.id === docId);
  if (d && fresh.has(docId)) shownNames.set(docId, shownName(d));
  fresh.delete(docId); refresh('chrome', 'status');
  if (!controller.isDirty(docId) && !drawings.isDirty(docId)) await removeCopy(docId);
}
/** The PDF the tab was opened from or saved to, or the file a restored crash copy came from. */
export const fileOf = (docId: string) => savedAt.get(docId) ?? recoveredFrom.get(docId);
/** The tab no longer belongs to the PDF it was opened from or saved to (it was saved as another file). */
/** Tabs opened from a PDF (in the browser, which has no path to keep): Save gives a PDF back, not a Word file. */
const openedPdf = new Set<string>();
export function leaveFile(docId: string) { openedPdf.delete(docId); savedAt.delete(docId); fileKeys.delete(docId); stamps.delete(docId); recoveredFrom.delete(docId); }

const PICTURE = /\.(png|jpe?g)$/i;

/** `inProject`: the documents of a project being opened, which open as plain PDFs (one carrying a project of its own
 *  never replaces the project mid-open). */
/** Opens files; gives the ids of the documents it opened, in order, so a caller works on exactly those (never "the last
 *  one in the list", which another opening at the same time could change: review PB-01). */
type Opening = { name: string; bytes: Uint8Array; path?: string; stamp?: string; /** opened from a copy kept of this file: Save asks where, starting there */ copyOf?: string; /** what its author allowed, for a crash copy (its bytes no longer say it) */ rights?: Rights }[];
/** `shown`: filled with every PDF this put in front, one that was open already included (a tool page works on that one). */
export async function openFiles(files?: Opening, inProject = false, shown: string[] = []): Promise<string[]> {
  const turn = { done: () => {} };
  keepReading();
  try { return await openEach(files, inProject, shown, turn); } finally { turn.done(); letReadingGo(); }
}
/** Files being opened now, by their key: the same file given twice at once (Explorer and a drop) waits for the first, and
 *  is then found open. */
const beingOpened = new Map<string, Promise<void>>();
async function openEach(files: Opening | undefined, inProject: boolean, shown: string[], turn: { done: () => void }): Promise<string[]> {
  const opened: string[] = [];
  /* what was just typed in Edit is kept first (the file opening takes its place on screen) */
  if (state.workspace === 'edit') (await import('../workspaces/edit')).flushEdits();
  const list = files ?? (await pickNative(true)) ?? await pickPdfs(true);
  let readingOpened = false;
  // only the files that opened go into Recent (in the order given), not one refused or broken
  const failed = new Set<object>();
  for (const given of list) {
    turn.done();
    /* a BrickNote notebook goes into Notes (kept on this computer from then on) */
    if (/\.bricknote$/i.test(given.name)) { if (!(await (await import('../notes/notebook')).importNotebook(given.name, given.bytes))) failed.add(given); continue; }
    /* an Evernote export goes into Notes as a notebook; a OneNote file gets the advice on bringing it in */
    if (/\.(enex|one|onepkg)$/i.test(given.name)) { if (!(await (await import('../notes/notebook')).importFromApps([given]))) failed.add(given); continue; }
    /* a website kept as one file opens in its own window */
    if (/\.(brickweb|wacz|warc|warc\.gz)$/i.test(given.name)) { if (!(await (await import('../web/brickweb/view')).openWeb(given as { name: string; bytes: Uint8Array; path?: string }))) failed.add(given); continue; }
    /* a file opened over Notes is shown: Notes closes, keeping what was typed */
    if (document.querySelector('.noteapp')) (await import('../notes/notebook')).closeNotes();
    const found = await trueName(given);
    if (!found) { failed.add(given); continue; }
    let f = found;
    let repairedCopy = false, guarded: import('../rights/client').Opened | null = null, byCert: Awaited<ReturnType<typeof import('./cert-open').openCertLocked>> = null;
    // a file already open is shown, not opened a second time: two tabs on one file would each save over the other's work.
    // The file is known by its full real path, so C:\Docs\a.pdf and C:\Docs\sub\..\a.pdf (or a mapped drive and
    // its network path) are one file
    const givenPath = (given as { path?: string }).path, key = givenPath ? await keyOf(givenPath) : undefined;
    while (key && beingOpened.has(key)) await beingOpened.get(key);
    if (key) { let free = () => {}; beingOpened.set(key, new Promise<void>(r => { free = r; })); turn.done = () => { beingOpened.delete(key); turn.done = () => {}; free(); }; }
    const open = openAt(key);
    if (open) { keepTyping(); shown.push(open); state.activeDoc = open; state.atStart = false; toast(t('{name} is already open.', { name: f.name })); refresh('chrome', 'doc', 'workspace', 'status'); continue; }
    const { isOfficeName, openOffice } = await import('../office/newfile');
    /* a Word, PowerPoint or Excel file from disk keeps its path, so Ctrl+S saves back into it (office/origin.ts) */
    if (isOfficeName(f.name)) { if (!(await openOffice(f === given && givenPath ? await (await import('../office/ai-review')).reviewFirst({ ...f, path: givenPath, stamp: (given as { stamp?: string }).stamp }) : f))) failed.add(given); continue; }
    /* diagrams from other tools, web pages, text and code, RTF, OpenDocument, more picture kinds (formats/open-more.ts) */
    const More = await import('../formats/open-more');
    if (More.isMore(f.name, f.bytes)) { if (!(await More.openMore(f === given && givenPath ? { ...f, path: givenPath, stamp: (given as { stamp?: string }).stamp } : f))) failed.add(given); continue; }
    if (/\.vsdx$/i.test(f.name)) {
      try {
        const { readVsdx, visioNotes } = await import('../draw/visio');
        const pages = readVsdx(f.bytes), skipped = pages.reduce((n, p) => n + p.skipped, 0);
        await (await import('../office/newfile')).openDrawingPages(f.name.replace(/\.vsdx$/i, '.pdf'), pages);
        const P = await import('../formats/passport'), rep = P.newPassport(f, 'Visio drawing');
        rep.into = t('A drawing'); rep.imported.push(tn(pages.length, '{n} page: {names}', '{n} pages: {names}', { names: pages.map(p => p.name).slice(0, 10).join(', ') }), t('{shapes} shapes and {links} connectors', { shapes: pages.reduce((n, p) => n + p.page.boxes.length, 0), links: pages.reduce((n, p) => n + p.page.links.length, 0) }));
        if (skipped) rep.left.push(t('{n} pictures in EMF, TIFF or other formats this does not read', { n: skipped }));
        rep.left.push(...visioNotes);
        if (visioNotes.length) toast(t('{name}: not everything came in ({notes}).', { name: f.name, notes: visioNotes.join('; ') }), 'bad');
        P.keepPassport(rep);
      } catch (e) { failed.add(given); toast(t('{name} could not be opened: {reason}.', { name: f.name, reason: (await import('../formats/open')).friendly(e) }), 'bad'); }
      continue;
    }
    const { SPECIAL, openSpecial } = await import('../formats/open');
    if (SPECIAL.test(f.name)) { if (!(await openSpecial(f))) failed.add(given); continue; }
    if (/\.(pcap|pcapng|cap)$/i.test(f.name)) { await (await import('../workspaces/packets')).openCapture(f).catch(e => { failed.add(given); toast(t('{name} could not be opened: {reason}', { name: f.name, reason: (e as Error).message }), 'bad'); }); continue; }
    if (/\.brick$/i.test(f.name)) { await (await import('../project/project')).openProject(f, undefined, () => { failed.add(given); }); continue; }
    if (PICTURE.test(f.name)) {
      // a damaged picture is named here like every other kind of file; nothing outside catches it
      let pdf: Uint8Array;
      try { pdf = await picturesToPdf([f]); } catch (e) { failed.add(given); toast(t('{name} could not be opened: {reason}.', { name: f.name, reason: (e as Error).message }), 'bad'); continue; }
      const made = await openFiles([{ name: f.name.replace(/\.[^.]+$/, '.pdf'), bytes: pdf }]);
      for (const id of made) { controller.get(id).savedRevisionId = null; opened.push(id); shown.push(id); }
      if (!made.length) failed.add(given);
      continue;
    }
    /* a file no reader here takes (an SVG, a text file) that is not a PDF inside is said to be so, never called
       a damaged PDF (round 1, WEBSPACES-2) */
    if (!/\.pdf$/i.test(f.name) && !looksPdf(f.bytes)) {
      failed.add(given);
      toast(`${f.name}: ${t('PDFBrick does not open this type of file.')}`, 'bad');
      continue;
    }
    // a PDF that carries a PDFBrick project (Save project inside a PDF) can open as the project
    if (/\.pdf$/i.test(f.name) && !inProject) {
      const pr = await import('../project/project');
      if (pr.carriesProject(f.bytes)) {
        const brick = await pr.projectInPdf(f.bytes);
        if (brick && 'note' in brick) toast(`${f.name}: ${brick.note}`);
        else if (brick && await ask(t('{name} carries a PDFBrick project ({project}).\n\nOK opens the whole project: every file, workbook and the story.\nCancel opens just this PDF.', { name: f.name, project: brick.name }))) { await pr.openProject(brick, { inPdf: f.name }); continue; }
      }
    }
    // a damaged PDF is never shown as if it were whole: the best reading of it opens as a new unsaved copy, and what was
    // found is said (R1, PB-R1-002). The file on disk is never written to
    if (/\.pdf$/i.test(f.name)) {
      /* an empty file, or one that is not a PDF at all, is said to be so rather than called damaged (WEBTOOLS-4) */
      if (!f.bytes.length) { failed.add(given); toast(t('{name} could not be opened: the file is empty (0 bytes).', { name: f.name }), 'bad'); continue; }
      if (!looksPdf(f.bytes)) { failed.add(given); toast(t('{name} could not be opened: it is not a PDF, although its name ends in .pdf.', { name: f.name }), 'bad'); continue; }
      const D = await import('../core/damage');
      f.bytes = D.fromHeader(f.bytes);
      /* (a file protected with a rights server: what opens is the document inside, once the server says yes) */
      const sealed = await (await import('../rights/format')).sealedIn(f.bytes);
      if (sealed) {
        const o = await (await import('./rights-window')).openRights(f.name, sealed);
        if (!o) { failed.add(given); continue; }
        f = { ...f, bytes: o.bytes }; guarded = o;
      }
      const lock = await (await import('../core/publisher-lock')).publisherLock(f.bytes);
      if (lock?.by === 'drm') { failed.add(given); await (await import('./protected')).sayProtected(f.name, lock.system, givenPath); continue; }
      /* (locked for people's certificates: from here on it is the plain working copy, as with a password) */
      if (lock?.by === 'certificate') {
        byCert = await (await import('./cert-open')).openCertLocked(f.name, f.bytes, pickFiles);
        if (!byCert) { failed.add(given); continue; }
        f = { ...f, bytes: byCert.bytes };
      }
      if (await D.checkPdf(f.bytes) === 'damaged') {
        const bytes = f.bytes;
        const best = await D.bestReading(bytes, () => renderer.withDoc(bytes, async (e, doc) => new Uint8Array(await e.saveAsCopy(doc).toPromise())).catch(() => null));
        if (!best) { failed.add(given); toast(t('{name} could not be opened: the PDF is damaged or cut short, and PDFBrick could not repair it. The file is unchanged.', { name: f.name }), 'bad'); continue; }
        const vars = { name: f.name, n: best.pages, m: best.declared ?? best.pages };
        if (best.countOnly) { toast(t('{name} says it has {m} pages, but {n} could be read. Save asks where to keep it; the file itself is unchanged.', vars)); repairedCopy = true; }
        else {
          toast(best.declared && best.declared > best.pages
            ? t('{name} is damaged: {n} of its {m} pages could be read, and some may be incomplete. A repaired copy is open; the file itself is unchanged. Save asks where to keep the copy.', vars)
            : t('{name} is damaged: PDFBrick repaired what it could ({n} pages), and some content may be missing. The file itself is unchanged. Save asks where to keep the copy.', vars), 'bad');
          f = { name: f.name.replace(/(\.pdf)?$/i, ' (repaired).pdf'), bytes: best.bytes };
          repairedCopy = true;
        }
      }
    }
    try {
      // a locked PDF (tax forms often are: anyone may open them, but printing or changing is limited by an owner
      // password) is opened as an unlocked working copy, as other readers open it; one that needs a password to open
      // asks for it. The copy never overwrites the locked original: Save asks where to save it.
      const unlocked = byCert ? byCert.bytes : await unlockForOpen(f);
      if (unlocked === null) { failed.add(given); continue; }
      /* (read from the file as it came: the unlocked copy no longer says what its author allows) */
      const limits = byCert ? byCert.rights : unlocked && !ownerOpened.has(unlocked) ? await (await import('../core/pdf-rights')).pdfRights(f.bytes) : (given as Opening[number]).rights;
      const id = await controller.open(f.name, unlocked ?? f.bytes);
      if (limits) setRights(id, limits);
      const password = unlocked && passwordOf.get(unlocked);
      if (byCert?.lock) keepLock(id, byCert.lock); else if (password) keepLock(id, { password });
      opened.push(id); shown.push(id);
      /* (before anything can be done with it; its plain bytes are kept nowhere on the disk, crash copies included) */
      if (guarded) { locked.add(id); (await import('./rights-window')).watch(id, guarded); }
      /* (looked at while the first page is drawn: opening does not wait for it) */
      const { name: said, bytes: held } = f;
      void import('../core/damage').then(async D => { const cut = unlocked ? [] : await D.cutPages(held); if (cut.length) toast(tn(cut.length, '{name}: page {pages} is damaged and may show only a part, or nothing. The file itself is unchanged.', '{name}: pages {pages} are damaged and may show only a part, or nothing. The file itself is unchanged.', { name: said, pages: cut.length > 12 ? `${cut.slice(0, 12).join(', ')}…` : cut.join(', ') }), 'bad'); }).catch(() => undefined);
      if (repairedCopy) controller.get(id).savedRevisionId = null;
      // Save writes back only to a real PDF the person opened, never to a .docx or picture it was made from
      const from = (given as { path?: string }).path;
      /* never for a file opened as a repaired or recounted copy: Save asks where, and the original is never written over (round 2, CODE-1) */
      if (!unlocked && !repairedCopy && from && (f === given || guarded) && /\.pdf$/i.test(from)) { savedAt.set(id, from); if (key) fileKeys.set(id, key); const st = (given as { stamp?: string }).stamp; if (st) stamps.set(id, st); }
      const copyOf = (given as Opening[number]).copyOf; if (copyOf) recoveredFrom.set(id, copyOf);
      // a file that needs a password to open is never copied in plain form to the crash copies
      if (byCert || password) locked.add(id);
      if (unlocked) wasEncrypted.add(id);
      if (!isTauri() && f === given && /\.pdf$/i.test(f.name)) openedPdf.add(id);
      /* (drawings, captured states and the deck mark from one reading of the PDF) */
      const kept = await readStored(unlocked ?? f.bytes);
      drawings.load(id, kept.drawings);
      drawings.loadStates(id, kept.states);
      /* a deck's PDF saved here opens as a deck again: its notes stay the speaker's, Save as offers PowerPoint */
      if (kept.deck) decks.add(id);
      keepTyping();
      state.activeDoc = id; state.atStart = false; state.currentPage = 0; state.selection = [];
      // a PDF from disk opens in the reading view (Settings › Opening a PDF), with Edit for the tools
      if (/\.pdf$/i.test(f.name) && state.prefs.openPdf !== 'edit') { (await import('./reader')).startReading(id); readingOpened = true; }
    } catch (e) {
      failed.add(given);
      // the reader's own words (a library's "Expected instance of …") are never shown: PB-R1-006
      const reason = e instanceof OperationError ? (e as Error).message : (await import('../formats/open')).friendly(e);
      toast(t('{name} could not be opened: {reason}', { name: f.name, reason }), 'bad');
    }
  }
  /* (one that could not be opened is there too: from Recent it can be tried again, or handed to another program) */
  rememberRecent(list);
  if (list.length && list.every(f => { const r = routeOf(f.name); return r === 'special' || r === 'capture' || r === 'visio'; })) return opened;
  if (list.length) { state.workspace = readingOpened || state.workspace === 'settings' ? 'home' : state.workspace; refresh('chrome', 'doc', 'workspace', 'status'); }
  return opened;
}

/** A file opens as what its contents are, as the kit tells (kit/src/identify.ts). A general extension (.xml) is opened only when the contents name a format
 *  PDFBrick reads; a file whose name says one format and whose contents say another is offered as the real one (the
 *  person decides; no means the usual "its contents are not…" refusal). Returns the file to open, or null to skip. */
export async function trueName(f: { name: string; bytes: Uint8Array; path?: string }) {
  const [R, { kit }] = await Promise.all([import('../formats/registry'), import('../core/kit')]), is = await kit.identify(f.name, f.bytes, { quick: true }), real = is.ok ? is.opensAs : undefined;
  const dot = f.name.lastIndexOf('.'), base = dot > 0 ? f.name.slice(0, dot) : f.name, ext = dot > 0 ? f.name.slice(dot + 1).toLowerCase() : '';
  /* each way of telling has its own whole sentence: by its contents, or its real format */
  const as = (e: string, how: 'contents' | 'real') => {
    const vars = { name: f.name, format: R.formatOf(`x.${e}`)?.name ?? e };
    toast(how === 'contents' ? t('{name} opened as {format} (by its contents).', vars) : t('{name} opened as {format} (its real format).', vars));
    /* shown: the name as picked, for messages and the tab (SAFETY-5) */
    return { ...f, name: `${base}.${e}`, shown: f.name };
  };
  if (R.BY_CONTENT.includes(ext)) {
    if (real) return as(real, 'contents');
    /* a draw.io diagram saved as .xml: the other openers read it (open-more.ts) */
    if ((await import('../formats/open-more')).isMore(f.name, f.bytes)) return f;
    toast(t('{name} was not opened: PDFBrick opens .{ext} files that are bank statements (CAMT.053), graphs, outlines or maps, and this one is none of those.', { name: f.name, ext }), 'bad');
    return null;
  }
  /* a file of Office 97 to 2003 opens as today's kind, a copy with no place on disk: Save asks where it goes */
  const O = await import('../office/old-office');
  if (O.isOld(f.name, f.bytes)) {
    try {
      const n = await O.fromOld(f.name, f.bytes);
      toast(n.left.length ? t('{name} opened as an editable copy. Left out: {what}.', { name: f.name, what: O.leftWords(n.left) }) : t('{name} opened as an editable copy.', { name: f.name }), n.left.length ? 'bad' : 'ok');
      return { name: n.name, bytes: n.bytes, shown: f.name };
    } catch (e) { toast(t('{name} could not be opened: {why}. The tool Office to PDF may still make a PDF of it.', { name: f.name, why: String((e as Error)?.message ?? e) }), 'bad'); return null; }
  }
  const said = R.formatOf(f.name);
  // a name that says nothing PDFBrick knows (.txt, no extension): the contents may still say what it is
  if (!said && real) return as(real, 'contents');
  if (!said || !is.ok || is.fits) return f;
  const realFmt = real ? R.formatOf(`x.${real}`) : undefined;
  if (!real || !realFmt || realFmt.id === said.id) return f;
  return await ask(t('{name} is named as {said}, but its contents are {real}.\n\nOpen it as {real}? The file itself is not changed or renamed.', { name: f.name, said: said.name, real: realFmt.name })) ? as(real, 'real') : f;
}

export function switchDoc(id: string) {
  keepTyping();
  /* a document or slides being written: back in Edit, not on a page where typing does nothing, unless Read was chosen for it */
  const kind = originOf(id)?.kind, write = (writes.has(id) || decks.has(id) || kind === 'docx' || kind === 'pptx') && !reads(id);
  if (state.atStart) {
    state.atStart = false; state.workspace = write ? 'edit' : 'home';
    if (state.activeDoc !== id) { state.activeDoc = id; state.currentPage = 0; state.selection = []; }
    refresh('chrome', 'workspace', 'doc', 'search', 'status'); return;
  }
  if (state.activeDoc === id) return;
  const toEdit = write && isReading();
  if (toEdit) state.workspace = 'edit';
  state.activeDoc = id; state.currentPage = 0; state.selection = [];
  refresh('chrome', ...(toEdit ? ['workspace'] as const : []), 'doc', 'search', 'status');
}

/** Writes a document's copy now; false when none could be kept. */
let keepNow: (docId: string) => Promise<boolean> = async () => false;
/** force: no question (a copy the Terminal made for a moment, closed again). */
export async function closeDoc(id: string, force = false) {
  keepTyping();
  /* (on a phone the work is kept in Recent: closed without a question once its copy is written) */
  if (!force && (controller.isDirty(id) || drawings.isDirty(id)) && !(onPhone() && await keepNow(id))) {
    /* Save, Don't save or Cancel (PDFCORE-1): Save closes only when the save went through */
    const how = await askUnsaved(t('{name} has unsaved changes. Save before closing?', { name: shownName(controller.get(id)) }));
    if (!how) return;
    if (how === 'save') {
      if (!controller.list().some(d => d.id === id)) return;
      if (state.activeDoc !== id) switchDoc(id);
      if (!await saveActive() || controller.isDirty(id) || drawings.isDirty(id)) return;
      /* in the browser a save is a download, which the person may still cancel or the browser may block: the tab and
         its crash copy stay until the person closes it again (final review P2-1) */
      if (!isTauri()) { toast(t('Downloaded. Close the tab again once the file is in your downloads.')); return; }
    }
  }
  const file = fileOf(id);
  controller.close(id);
  /* (closed without the version with the words taken out saved there: the file is let go to the index and Ask) */
  void import('../secure/redact-hold').then(h => h.closed(id, file)).catch(() => undefined);
  // the app moves off the closed file at once: a refresh during the awaits below (status bar, suggestions, reading view)
  // read the closed document and threw "That document is no longer open" on the page
  if (state.activeDoc === id) { state.activeDoc = controller.list().at(-1)?.id ?? null; state.currentPage = 0; state.selection = []; }
  drawings.close(id);
  forgetLock(id);
  savedAt.delete(id); lines.delete(id); putBack.delete(id); shownNames.delete(id); fresh.delete(id); decks.delete(id); fileKeys.delete(id); stamps.delete(id); recoveredFrom.delete(id); locked.delete(id); wasEncrypted.delete(id); writes.delete(id); openedPdf.delete(id);
  if (wasRights(id)) void import('./rights-window').then(w => w.forget(id)); else forgetRights(id);
  forgetOrigin(id);
  void import('../office/losses').then(l => l.forgetLosses(id));
  void import('./aloud').then(m => m.closed(id));
  await renderer.close(id);
  await renderer.close(`${id}#base`);
  await removeCopy(id);
  void import('../workspaces/home').then(m => m.forgetHomeDoc(id));
  void import('./reader').then(m => m.forget(id));
  void import('../reader/library').then(m => m.forgetSession(id));
  state.search.hits = state.search.hits.filter(h => h.docId !== id);
  /* the last file closed: the start screen, not an empty editor saying "No file open" (Settings stays where it is, and
     so does the screen behind a copy the Terminal closed by itself) */
  if (!force && !controller.list().length && state.workspace !== 'settings') { state.atStart = true; state.workspace = 'home'; refresh('chrome', 'workspace', 'doc', 'search', 'status'); return; }
  refresh('chrome', 'doc', 'search', 'status');
}

/** Where each document was opened from, when Save may write back to it (PDFs opened in the desktop app only). */
const savedAt = new Map<string, string>();
/** Files opened from an encrypted PDF (as an unlocked working copy): Inspect says so. */
export const wasEncrypted = new Set<string>();
/** Whether a tab came from a rights server: what Save writes stays protected. */
const wasRights = (docId: string) => rightsOf(docId).source === 'server';
/** Each document's file as it last read or wrote it (from the app): Save hands it back, so a file saved since by another
 *  tab, or changed by another program, is never written over without asking. */
const stamps = new Map<string, string>();
/** The same documents by their file's key (keyOf), to find the tab a file is open in. */
const fileKeys = new Map<string, string>();
/** Restored crash copies whose file cannot be saved back to now (no stamp kept, not reachable, or open in another tab):
 *  where the document was before the crash. Save then offers that folder (the file there may be older or newer than
 *  the copy, so it is never written over without the person choosing it). */
const recoveredFrom = new Map<string, string>();
/** Documents that needed a password to open: no crash copy is kept of them (it would be the file without its password). */
const locked = new Set<string>();
/** A path in one spelling: the real full path from the desktop app (it resolves .., links and mapped drives), else the
 *  path with . and .. worked out; Windows paths, so case does not matter. */
async function keyOf(path: string): Promise<string> {
  const real = await fileKey(path);
  if (real) return real;
  const parts: string[] = [];
  for (const s of path.replace(/\//g, '\\').split('\\')) {
    if (s === '.') continue;
    if (s === '..' && parts.length > 1 && parts[parts.length - 1] !== '') { parts.pop(); continue; }
    parts.push(s);
  }
  return pathCase(parts.join('\\'));
}
/** The open document whose file has this key, if any. */
function openAt(key?: string) {
  if (!key) return null;
  for (const [id, k] of fileKeys) if (k === key && savedAt.has(id) && controller.list().some(d => d.id === id)) return id;
  return null;
}
/** Where an open PDF lives on disk (the desktop app), for the reading library. */
export const pathOf = (id: string) => savedAt.get(id);

class SaveCancelled extends Error {}
/** After a write: the tab now knows its file as written (an app without stamps keeps the path's own check). */
function keepStamp(id: string, stamp: string | undefined) { putBack.delete(id); if (stamp) stamps.set(id, stamp); else stamps.delete(id); }

/** Browser preview writer: validates, then hands the file to the browser's download. */
const downloadWriter = (docId: string): AtomicWriter => ({
  async writeAtomic(name, bytes, check) { await check(bytes); download(name, await goingOut(docId, bytes)); },
});

/** Tabs whose file was put back to an earlier version from History while it was open here: Save says so, not that another
 *  program changed it. */
const putBack = new Set<string>();
export async function wasPutBack(path: string) { const id = openAt(await keyOf(path)); if (id) putBack.add(id); }

/** Whether saving this tab over its file takes words out of it (Redact, not undone). */
const takesOut = (docId: string, path: string) => import('../secure/redact-hold').then(h => h.takesOut(docId, path));

/** Desktop writer: back to the file it came from, or Save as when there is none (or when asked). `wrote` gets the
 *  path written. */
function desktopWriter(docId: string, as: boolean, wrote: { path?: string }, place?: Place): AtomicWriter {
  return {
    async writeAtomic(name, bytes, check) {
      const turn = nextTurn();
      await check(bytes);
      const out = await goingOut(docId, bytes), copy = out === bytes ? bytes.slice() : out;
      const path = as || place ? undefined : savedAt.get(docId);
      let mine: string | undefined;
      if (path) {
        try { const st = await saveToPath(path, copy, false, stamps.get(docId), undefined, await takesOut(docId, path), turn); if (controller.list().some(d => d.id === docId)) keepStamp(docId, st); wrote.path = path; return; }
        catch (e) {
          if (missingFile(e)) {
            // moved, renamed or deleted since it was opened: nothing is written there, the person picks a place
            if (!await ask(t('{name} is no longer at {path}. It may have been moved, renamed or deleted.\n\nSave it somewhere else?', { name: baseName(path), path: plainPath(path) }), t('Save as'))) throw new SaveCancelled();
          } else {
            if (!changedElsewhere(e)) throw e;
            // another program saved over it since it was opened here (or an earlier version was put back): never overwrite
            // that without asking
            const back = putBack.has(docId);
            const v = await askForm(back ? t('{name} was put back to an earlier version', { name: baseName(path) }) : t('{name} was changed outside PDFBrick', { name: baseName(path) }), [
              { k: 'select', id: 'how', label: t('What to do'), value: 'copy', options: [['copy', t('Save my version as a new file (recommended)')], ['over', back ? t('Overwrite the version put back') : t('Overwrite: the other changes are lost')]] },
            ], t('Save'), back ? t('You put back an earlier version from History while this file was open here. Saving now would replace it with yours.') : t('Another program saved this file after you opened it here. Saving now would replace those changes with yours.'));
            if (!v) throw new SaveCancelled();
            if (v.how === 'over') { const st = await saveToPath(path, copy, true, undefined, undefined, await takesOut(docId, path), turn); if (controller.list().some(d => d.id === docId)) keepStamp(docId, st); wrote.path = path; return; }
            /* a new file: the suggested name is not the one the other program saved, so one Enter never replaces it */
            mine = plain(t('{name} (my version)', { name: name.replace(/\.pdf$/i, '') })) + '.pdf';
          }
        }
      }
      const from = path ?? recoveredFrom.get(docId);
      const got: { stamp?: string } = {};
      /* the place was picked already when the Save as offered other types too (saveActive) */
      const chosen = place ? await writePlace(place, copy, got, turn) : await saveAsPath(mine ?? name, copy, from ? from.replace(/[\\/][^\\/]*$/, '') : undefined, 'pdf', got, turn);
      if (!chosen) throw new SaveCancelled();
      wrote.path = chosen;
      // the file is written; the tab may have been closed while the dialog was open
      const key = await keyOf(chosen), other = openAt(key);
      if (other && other !== docId) {
        // another tab was saved to that file: it no longer saves there, and its work is no longer on disk anywhere, so
        // it counts as unsaved (closing it asks, and it gets a crash copy)
        savedAt.delete(other); fileKeys.delete(other); stamps.delete(other);
        controller.get(other).savedRevisionId = null;
        copySoon(other);
        refresh('chrome', 'status');
      }
      if (controller.list().some(d => d.id === docId)) { savedAt.set(docId, chosen); fileKeys.set(docId, key); keepStamp(docId, got.stamp); recoveredFrom.delete(docId); controller.get(docId).name = baseName(chosen); }
      rememberRecent([{ name: baseName(chosen), bytes: new Uint8Array(), path: chosen }]);
    },
  };
}

/** A save failure in plain words: no system error codes, a full stop, and "The original file is unchanged." only when
 *  there was an original file it was being saved over (a failed save never touches it). */
function saveFailed(e: unknown, original: boolean) {
  let m = plainPath(String((e as Error)?.message ?? e)).replace(/\s*\(os error \d+\)/gi, '').trim();
  const noRight = /^The folder could not be written to\b.*(access is denied|permission denied)/i.test(m);
  if (noRight) m = t("You can't save in this folder (no permission). Use Save as to put it somewhere else.");
  else { m = t(m); if (!/[.?!。।][\u200e\u200f\u2066-\u2069]*$/.test(m)) m += '.'; }
  /* the reason and the note on the original are each whole sentences */
  return t('Not saved: {reason}', { reason: m }) + (original && !/original/i.test(m) ? ` ${t('The original file is unchanged.')}` : '');
}

/** The website's tool pages: a result handed over by its Download button (or one that is the file as it came) counts as
 *  saved, so leaving the page does not ask about unsaved changes and no crash copy of it is kept. `hand` gets the bytes
 *  to download; without it nothing is downloaded. */
export async function savedOnToolPage(id: string, hand?: (bytes: Uint8Array) => void) {
  if (!controller.list().some(d => d.id === id)) return;
  await controller.save(id, { async writeAtomic(_name, bytes, check) { await check(bytes); hand?.(bytes); } });
  if (!controller.isDirty(id) && !drawings.isDirty(id)) await removeCopy(id);
}

/** A PDF's header, anywhere in the file's start (some files have bytes before it; readers look further than 1 KB). */
function looksPdf(b: Uint8Array): boolean { return new TextDecoder('latin1').decode(b.subarray(0, 64 * 1024)).includes('%PDF-'); }

/** Ctrl+S. In the desktop app it saves over the opened PDF safely; "as" always asks where. */
/** True when it was saved. */
export async function saveActive(as = false): Promise<boolean> {
  const id = state.activeDoc;
  if (!id) return false;
  keepTyping();
  /* (Ctrl+S again while it is being written: the next save begins once that one ended, with the work as it is then.
     Save as never waits, so a drive that stopped answering does not keep the work from being saved elsewhere) */
  if (as) return saveDoc(id, true);
  let line = lines.get(id); if (!line) lines.set(id, line = new SaveLine());
  return line.run(() => (controller.list().some(d => d.id === id) ? saveDoc(id, false) : Promise.resolve(false)));
}
const lines = new Map<string, SaveLine>();
async function saveDoc(id: string, as: boolean): Promise<boolean> {
  /* Save as makes the copy that goes out: the file's own tests run first (Ctrl+S on the file being worked on does not:
     a draft can always be kept) */
  if (as && !(await (await import('./doc-tests')).mayPublish(id, 'saveas'))) return false;
  /* a Word or PowerPoint file opened from disk is saved back into it, as Word or PowerPoint (Ctrl+Shift+S still makes a
     PDF); it falls through to a PDF only when the work can no longer be one (office/saveas.ts saveBack) */
  if (!as && isTauri()) {
    /* (the tab keeps its file until the PDF is saved: a Save as left without an answer changes nothing) */
    if (originOf(id)) { const S = await import('../office/saveas'); if (await S.canSaveBack(id)) { const ok = await S.saveBack(id); if (ok) refresh('chrome', 'status'); return ok; } }
  }
  /* a Write document from no file (new, or a letter or report template) is a Word document: Ctrl+S saves it as one */
  /* (one opened from a PDF of its own is saved back into that PDF) */
  if (!as && !originOf(id) && !savedAt.has(id) && !recoveredFrom.has(id) && !openedPdf.has(id)) {
    const { flowFrame } = await import('../office/flow');
    if (flowFrame(drawings.allPages(id).get(0))) { const { saveNewWord } = await import('../office/saveas'); const ok = await saveNewWord(id); if (ok) refresh('chrome', 'status'); return ok; }
    /* a deck in the browser is downloaded as PowerPoint (its slides made plain pages by a tool: a PDF) */
    if (!isTauri() && (await officeKindOf(id)) === 'pptx' && [...drawings.allPages(id).values()].some(p => !isEmpty(p))) { const { downloadOffice } = await import('../office/saveas'); const ok = await downloadOffice(id, 'pptx'); if (ok) refresh('chrome', 'status'); return ok; }
  }
  /* Save as in the desktop app offers every type the work can be, as Word does: a Write document as Word or PDF, a
     deck as PowerPoint or PDF. The place and type are picked first; the file is made for the type chosen */
  let place: Place | undefined;
  /* (Ctrl+S on work with no file of its own asks too) */
  if (isTauri() && (as || (!savedAt.has(id) && !originOf(id)))) {
    const other = await officeKindOf(id);
    if (other) {
      const from = savedAt.get(id) ?? originOf(id)?.path ?? recoveredFrom.get(id);
      const p = await pickSave(`${controller.get(id).name.replace(/\.[^.]+$/, '')}.pdf`, ['pdf', other], from ? from.replace(/[\\/][^\\/]*$/, '') : undefined).catch(e => { toast(saveFailed(e, false), 'bad'); return null; });
      if (!p) return false;
      if (p.kind !== 'pdf') { const ok = await (await import('../office/saveas')).saveOfficeAt(id, p); if (ok) refresh('chrome', 'status'); return ok; }
      place = p;
    }
  }
  return savePdf(id, as, place);
}

/** Word when the tab is a Write document, PowerPoint when it is a deck (from a PowerPoint file or made as one here); else
 *  null: a plain PDF is saved as a PDF only. */
export async function officeKindOf(id: string): Promise<'docx' | 'pptx' | null> {
  const { flowFrame } = await import('../office/flow');
  if (flowFrame(drawings.allPages(id).get(0))) return 'docx';
  if (originOf(id)?.kind === 'pptx' || decks.has(id)) return 'pptx';
  for (const p of drawings.allPages(id).values()) if (p.slide) return 'pptx';
  return null;
}

/** Signed files whose person said yes to saving them without a signature that matches. */
const signedAsked = new Set<string>();
/** Saves the tab as a PDF: over its own file, or where the person picks (`place`: picked already). */
export async function savePdf(id: string, as: boolean, place?: Place): Promise<boolean> {
  /* a PDF made from a deck (Save as, or a deck with no file yet) leaves out its hidden slides, as PowerPoint's does; a PDF
     being worked in is saved whole, or they would be lost */
  if ((as || place || (!isTauri() && !openedPdf.has(id))) && (await officeKindOf(id)) === 'pptx') {
    const H = await import('../office/hidden-slides'), hid = H.hiddenSlides(id);
    if (hid.length) return saveShown(id, hid, place);
  }
  /* (a highlight being put into the file, or another change still running, is waited for, not refused) */
  for (let k = 0; controller.isBusy(id) && k < 300; k++) await new Promise(r => setTimeout(r, 50));
  // drawings, text boxes and documents are kept editable inside the PDF, then saved with it
  if (drawings.isDirty(id)) { const { commitDrawings, flattenOnSave } = await import('../draw/commit'); if (!(await commitDrawings(id, id === state.activeDoc && flattenOnSave.get(state.workspace)?.() ? 'flatten' : 'editable', true))) { if (place) void forgetPlace(place); return false; } }
  /* a signature no longer matches once anything is changed: said before the file is written, once for each file */
  if (!signedAsked.has(id)) {
    /* (signed before it was opened, or here since) */
    const d = controller.get(id), gone = await (await import('../inspect/doc-tests')).signatureLost(d.revisions.slice(0, d.cursor).map(r => r.bytes), controller.current(id).bytes)
      /* (its lock and its author's limits are put back as it is saved, which writes a signed file anew too) */
      || ((lockOf(id) || (rightsOf(id).source === 'pdf' && limited(rightsOf(id)))) && await (await import('../inspect/doc-tests')).isSigned(controller.current(id).bytes));
    if (gone && !(await ask(t('This file is signed. With your changes, its signatures no longer match it.'), t('Save anyway')))) { if (place) void forgetPlace(place); return false; }
    if (gone) signedAsked.add(id);
  }
  // there is an original file only when saving back to the file it came from
  const original = !as && !place && isTauri() && savedAt.has(id), wrote: { path?: string } = {};
  const writer = isTauri() ? desktopWriter(id, as, wrote, place) : downloadWriter(id);
  try {
    await controller.save(id, writer);
    /* (saved over the file it holds, with the words taken out: the index and Ask may read that file again) */
    if (wrote.path) { const written = wrote.path; await import('../secure/redact-hold').then(async h => { const held = h.heldBy(id); h.savedTo(id, held && held !== written && await keyOf(held) === await keyOf(written) ? held : written); }).catch(() => undefined); }
    // the crash copy goes only when nothing is left unsaved: a change made while this was saving keeps its copy. The
    // tab may have been closed while it was written (its copy went with it)
    const open = controller.list().some(d => d.id === id);
    if (!open || (!controller.isDirty(id) && !drawings.isDirty(id))) await removeCopy(id); else copySoon(id);
    /* once saved as a PDF of its own, the tab is named for that file, not the Office file it came from (final review P2-2) */
    if (wrote.path) shownNames.delete(id);
    fresh.delete(id);
    /* a Word or PowerPoint file saved as a PDF in Save as: the tab is now that PDF, and Ctrl+S saves into it */
    if (wrote.path && originOf(id) && (place || !(await (await import('../office/saveas')).canSaveBack(id)))) forgetOrigin(id);
    /* (a deck's speaker notes are private to the speaker, so its PDF has none: said, or they are taken to be kept) */
    const spoken = [...drawings.allPages(id).values()].some(p => p.notes.some(n => n.text?.trim())) && (await officeKindOf(id)) === 'pptx';
    toast([wrote.path ? t('Saved to {path}.', { path: plainPath(wrote.path) }) : t('Saved.'), ...(spoken ? [t('Speaker notes are not in a PDF. Save as PowerPoint to keep them.')] : [])].join(' '));
    refresh('chrome', 'status');
    return true;
  } catch (e) {
    if (place && !wrote.path) void forgetPlace(place);
    if (e instanceof SaveCancelled) return false;
    toast(saveFailed(e, original), 'bad');
    return false;
  }
}

/** A deck as a PDF without its hidden slides: a copy to send. The tab stays the deck (and unsaved, if it was). */
async function saveShown(id: string, hid: number[], place?: Place): Promise<boolean> {
  const turn = nextTurn();
  try {
    const bytes = await goingOut(id, await (await import('../office/hidden-slides')).withoutHidden(id, hid)), name = `${controller.get(id).name.replace(/\.[^.]+$/, '')}.pdf`;
    const note = tn(hid.length, '{n} hidden slide was left out of the PDF. Save the deck as PowerPoint to keep it.', '{n} hidden slides were left out of the PDF. Save the deck as PowerPoint to keep them.');
    if (!isTauri()) { download(name, bytes); toast(note); return true; }
    const path = place ? await writePlace(place, bytes, undefined, turn) : await saveAsPath(name, bytes, undefined, 'pdf', undefined, turn);
    if (!path) return false;
    /* (written over the PDF of an open tab, this one's among them: that tab's work is no longer in a file) */
    const h = await import('../secure/redact-hold'), held = h.heldBy(id);
    h.copiedTo(held && await keyOf(held) === await keyOf(path) ? held : path);
    const over = openAt(await keyOf(path));
    if (over) { savedAt.delete(over); fileKeys.delete(over); stamps.delete(over); controller.get(over).savedRevisionId = null; copySoon(over); refresh('chrome', 'status'); }
    toast(`${t('Saved to {path}.', { path: plainPath(path) })} ${note}`);
    return true;
  } catch (e) { if (place) void forgetPlace(place); toast(saveFailed(e, false), 'bad'); return false; }
}

/** A tool's file picker (dom.ts pickWith: it also works when a phone's tap was used up by loading the tool). */
export function pickFiles(accept: string, multiple: boolean): Promise<{ name: string; bytes: Uint8Array }[]> {
  return pickWith(accept, multiple);
}

async function saveFiles(files: { name: string; bytes: Uint8Array; type?: string }[], zipName: string, put: (name: string, bytes: Uint8Array, type: string) => void = download) {
  if (!files.length) return;
  // names can come from inside a PDF (attachments): only the last part is kept, with nothing that could climb out of
  // the folder the zip is unpacked into (../, C:\, a leading /), upset Windows, or show a false type (direction marks)
  const safe = (raw: string) => (raw.split(/[\\/]/).pop() ?? '').replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\u0000-\u001f<>:"|?*]/g, '_').replace(/^\.+/, '').trim().slice(0, 180) || 'file';
  if (files.length === 1) { const nm = safe(files[0].name); put(nm, files[0].bytes, files[0].type ?? mimeOf(nm)); return; }
  const { zipSync } = await import('fflate');
  const entries: Record<string, Uint8Array> = {};
  zipNames(files.map(f => safe(f.name))).forEach((nm, k) => { entries[nm] = files[k].bytes; });
  put(zipName, zipSync(entries, { level: 0 }), 'application/zip');
}
/** One name each inside a zip, compared without case as Windows does: a name taken gets -2, -3… until it is free, so
 *  a.pdf, a-2.pdf, a.pdf keep all three (a.pdf, a-2.pdf, a-3.pdf) and none is written over. */
export function zipNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map(nm => {
    let key = nm;
    for (let n = 2; used.has(key.toLowerCase()); n++) key = nm.replace(/(\.[^.]+)?$/, `-${n}$1`);
    used.add(key.toLowerCase());
    return key;
  });
}
const mimeOf = (n: string) => ({ pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', csv: 'text/csv', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', txt: 'text/plain', json: 'application/json' } as Record<string, string>)[n.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream';

/** A count column (every row a number, not an identifier like a page number) gets a bar behind each number, so the
 *  biggest stand out without reading every figure. The column's largest value is the full bar. */
const numOf = (c: string) => (/^\s*-?[\d,]+(\.\d+)?\s*(%|KB|MB|GB|kB|B)?\s*$/.test(c) ? Number(c.replace(/[^\d.-]/g, '')) : NaN);
const barCell = (c: string, max: number) => `<span class="rbarcell"><i style="width:${Math.max(1, (numOf(c) / max) * 100)}%"></i><span>${esc(c)}</span></span>`;

/** A report's CSV file name from its title: letters of any script stay (a Chinese or Arabic title is not reduced to
 *  dashes), with the vowel signs of Bengali and Hindi, which are marks and not letters ("শব্দ গণনা" was cut into
 *  "শব-দ-গণন"). */
export const reportCsvName = (title: string) => `${title.replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').toLocaleLowerCase() || 'report'}.csv`;

function report(title: string, columns: string[], rows: string[][], note = ''): Promise<void> {
  /* the headings arrive translated: page and row columns are known by the chosen language's words too */
  const idWords = [t('Page'), t('Row')].map(w => w.toLocaleLowerCase());
  const bars = columns.map((h, j) => {
    if (j === 0 || rows.length < 2 || /page|row|#|^no\.?$|year|id$/i.test(h) || idWords.includes(h.toLocaleLowerCase())) return null;
    const v = rows.map(r => numOf(r[j] ?? ''));
    return v.every(x => Number.isFinite(x) && x >= 0) && Math.max(...v) > 0 ? Math.max(...v) : null;
  });
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    wrap.innerHTML = `<div class="dialog report" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2>${note ? `<p class="hint">${esc(note)}</p>` : ''}
      <div style="max-height:55vh;overflow:auto">${rows.length ? `<table><thead><tr>${columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, j) => `<td>${bars[j] ? barCell(c, bars[j]!) : esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : `<p class="hint">${esc(t('Nothing found.'))}</p>`}</div>
      <div class="row">${rows.length ? `<button class="secondary press" data-csv>${esc(t('Save as CSV'))}</button>` : ''}<button class="primary press" data-x>${esc(t('Close'))}</button></div></div>`;
    document.body.append(wrap);
    const done = () => { wrap.remove(); resolve(); };
    wrap.querySelector('[data-x]')!.addEventListener('click', done);
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') done(); });
    wrap.querySelector('[data-csv]')?.addEventListener('click', () => {
      /* (a cell can be the file's own words: never one a spreadsheet would run) */
      const q = (x: string, v = csvSafe(x)) => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
      const csv = [columns, ...rows].map(r => r.map(c => q(c)).join(',')).join('\r\n');
      download(reportCsvName(title), new TextEncoder().encode('\uFEFF' + csv), 'text/csv');
    });
    (wrap.querySelector('[data-x]') as HTMLElement).focus();
  });
}

/** Files a tool saves that PDFBrick can open again: its "saved" message offers Open for them. */
const REOPENS = /\.(pdf|docx|pptx|xlsx|xlsm|csv|tsv|md|markdown|json|png|jpe?g)$/i;

export function context(toolId?: string): ToolContext & { finish(): Promise<void> } {
  /* the one file this run saved, until its message has offered to open it (a zip or several files: none) */
  let made: { name: string; bytes: Uint8Array; path?: string } | null = null, saved = 0;
  /* desktop: where the person chose to save the last file (null: they cancelled), until a message has said so */
  let pending: Promise<string | null> | null = null;
  const keep = (name: string, bytes: Uint8Array) => { saved++; made = saved === 1 && REOPENS.test(name) ? { name, bytes } : null; };
  /* the desktop app asks where every file goes and saves it there only; a browser downloads it */
  let whySaid = false;
  /* the tool's last message, while it waits to say where the file went */
  let saying: Promise<void> | null = null;
  const put = (name: string, bytes: Uint8Array, type: string) => {
    keep(name, bytes);
    if (!isTauri()) { download(name, bytes, type); return; }
    const mine = made;
    whySaid = false;
    pending = keepFile(name, bytes, type, () => { whySaid = true; }).then(p => { const at = p && p !== 'download' ? p : null; if (at && mine) mine.path = at; return at; });
  };
  /** Says where the file went (the folder chosen on the desktop), with the tool's own words and Open. */
  const said = async (message: string, kind?: 'ok' | 'bad') => {
    const wait = pending; pending = null;
    const at = wait ? await wait : undefined;
    /* (a save that failed has said why) */
    if (at === null) { if (!whySaid) toast(t('Not saved.')); made = null; return; }
    /* said once: a failure says where the file went, without Open, and nothing is said again after the tool */
    const f = kind === 'bad' ? null : made;
    made = null;
    const where = at ? t('Saved to {path}.', { path: plainPath(at) }) : !message && saved ? t('Saved to your downloads.') : '';
    const text = [where, message].filter(Boolean).join(' ');
    /* opened from where it was saved, so Ctrl+S saves back into that file */
    if (text) toast(text, kind, f ? { label: t('Open'), run: () => void openFiles([f.path ? { name: f.name, bytes: f.bytes, path: f.path } : f]) } : undefined);
  };
  return {
    controller, docId: state.activeDoc, selection: state.selection, currentPage: state.currentPage,
    pickPdfs, askNumber, pickFiles, report, renderer,
    download(name, bytes, type) { put(name, bytes, type ?? mimeOf(name)); },
    async saveFiles(files, zipName) {
      if (files.length > 1) saved += 1;
      await saveFiles(files, zipName, put);
      if (pending) await pending;
    },
    /* the tool's message after a file was saved gets where it went and an Open button (a failure: where it went, no Open); an empty message says only where */
    toast(message, kind) {
      if (!pending && !made) { if (message) toast(message, kind === 'warn' ? 'ok' : kind); return; }
      saying = said(message, kind === 'warn' ? 'ok' : kind);
    },
    /** After the tool: a file it saved without saying so (a report shown instead) is still said, with where it went. */
    /* (a message still being said is waited for first: it once ran beside this one, and a cancelled save showed both
       "Not saved." and "Saved to your downloads.") */
    async finish() { if (saying) await saying; if (pending || made) await said(''); },
    // with the Terminal open, a window's settings are also shown as the command that does the same (learn by doing)
    async form(title, fields, ok, intro) {
      const v = await askForm(title, fields, ok, intro);
      if (v && toolId && document.querySelector('.term-head')) void import('../terminal/unattended').then(u => import('../terminal/terminal').then(t => t.did(u.commandFor(toolId, fields, v))));
      return v;
    },
    goto: ws => { state.workspace = ws; refresh('chrome', 'workspace', 'status'); },
    docName: () => (state.activeDoc ? controller.get(state.activeDoc).name : 'document.pdf'),
    openAsNew: async (name, bytes) => { for (const id of await openFiles([{ name, bytes }])) controller.get(id).savedRevisionId = null; },
  };
}

/** Runs a tool by id (loading its code on first use), or a ready-made operation. */
function hasDrawings(docId: string | null) {
  return !!docId && [...drawings.allPages(docId).values()].some(p => !isEmpty(p));
}

export async function runTool(id: string, op?: Operation) {
  keepTyping();
  /* the file it was started on: another one put in front while it was getting ready is not changed in its place */
  const on = state.activeDoc, other = () => { if (state.activeDoc === on) return false; toast(t('{tool} was not started: another file is in front now. Start it again on the file you want.', { tool: op?.label ?? toolById(id)?.label ?? t('This tool') })); return true; };
  try {
    if (op?.pageMap && state.activeDoc && hasDrawings(state.activeDoc)) {
      /* pages only removed or reordered: the drawings go with their pages, still editable (a slide deck keeps its
         slides' own text, charts and notes for saving back) */
      const { movePages } = await import('../draw/commit');
      await movePages(state.activeDoc, op, op.pageMap);
      return;
    }
    if (PAGE_SHAPE_TOOLS.has(id) && !['remove-pages', 'reverse'].includes(id) && hasDrawings(state.activeDoc)) {
      // drawings are kept per page, so they are flattened first or they would end up on the wrong pages
      const label = toolById(id)?.label ?? t('This tool');
      const go = await askForm(t('{tool} needs the drawings flattened', { tool: label }), [], t('Flatten and continue'),
        t('This file has drawings or text boxes you can still edit. {tool} moves pages around, so they are first flattened into the pages, where they can no longer be edited. Undo still brings them back until you close the file.', { tool: label }));
      if (!go || !state.activeDoc) return;
      const { commitDrawings } = await import('../draw/commit');
      if (other()) return;
      if (!(await commitDrawings(state.activeDoc, 'flatten', true, true))) return;
    }
    else if (state.activeDoc && drawings.isDirty(state.activeDoc)) {
      // every other tool works from the PDF itself (copies, exports, signing), so unsaved drawings go in first, as Save does
      const { commitDrawings } = await import('../draw/commit');
      if (!(await commitDrawings(state.activeDoc, 'editable', true))) return;
    }
    const { cancellable } = await import('./tool-run');
    if (other()) return;
    if (op) {
      const doc = state.activeDoc; if (!doc) throw new Error(t('Open a PDF first.'));
      const r = cancellable(context(), op.label);
      if (await r.run(() => r.ctx.controller.apply(doc, op))) toast(t('Stopped. Nothing was changed.'));
      return;
    }
    const def = toolById(id);
    if (!def) return;
    if (!def.load) { toast(t('{tool} arrives in milestone {milestone}.', { tool: def.label, milestone: def.milestone ?? '' })); return; }
    if (def.needsDocument && !state.activeDoc) { toast(t('Open a PDF first, then pick the tool.')); return; }
    /* a phone has its own screens for the tools done by hand on the page */
    if (document.body.classList.contains('mobile') && await import('../mobile/shell').then(m => m.phoneScreen(id))) return;
    state.recentTools = [id, ...state.recentTools.filter(x => x !== id)].slice(0, 5);
    saveUi();
    const mod = await def.load();
    if (other()) return;
    setFormTool(id);
    const ctx = context(id);
    const r = cancellable(ctx, `${def.label}…`);
    if (await r.run(() => mod.run(r.ctx))) { toast(t('Stopped. Nothing was changed.')); return; }
    await ctx.finish();
    /* your own words for "a file is done", if you gave Ask some */
    const own = (await import('../agent/talk')).moment('done.file', def.label);
    if (own) toast(own);
  } catch (e) {
    /* the error is said as it is; your words for "something fails" only go before it */
    const own = await import('../agent/talk').then(T => T.moment('error.soft'), () => null);
    toast(own ? `${own} ${(e as Error).message}` : (e as Error).message, 'bad');
  } finally { setFormTool(''); }
}

/** What a crash copy says the tab was. One opened from a PDF stays a PDF: it says nothing. */
const wasOf = (id: string) => (openedPdf.has(id) || savedAt.has(id) || !(writes.has(id) || decks.has(id)) ? {} : { was: { write: writes.has(id), deck: decks.has(id), fresh: fresh.has(id) } });

/** Above this size a crash copy is made less often (each one writes the whole file). */
const BIG_COPY = 25 * 1024 * 1024;

/** Schedules a crash copy of a document (set up by wireController). */
let copySoon: (docId: string) => void = () => {};

/** Writes the crash copies still waiting for their timer now (set up by wireController). */
export let flushCopies: () => void = () => {};

/** Set when the window closes without saving: no more crash copies are made on the way out. */
let leaving = false;

/** Close without saving (the whole window): the copies of the files let go go with them, as when a tab is closed. */
/* (`sheets`: the workbooks too, when the person was asked about them) */
export async function dropCopies(ids: string[], sheets = false) {
  leaving = true;
  if (sheets) await dropBooks();
  for (const id of ids) await removeCopy(id);
}

/** A file only opened on a phone is kept for Recent up to this size (changed work always is, as a crash copy is). */
const OPENED_MAX = 50 * 1024 * 1024;
/** Keeps the renderer and UI in step with the controller, and stores unsaved work. `copies` false: no crash copies
 *  (a command-line run, where nothing is offered back and the run's storage is a temporary folder). */
export function wireController(copies = true) {
  if (copies) holdWindow();
  sheetCopies(copies);
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const firstChange = new Map<string, number>();
  const warned = new Set<string>();
  const unsaved = (docId: string) => controller.isDirty(docId) || drawings.isDirty(docId);
  /* what a copy of the document would hold now, and one text that tells it from any other */
  const workOf = (docId: string) => {
    const dirty = drawings.isDirty(docId), path = savedAt.get(docId) ?? recoveredFrom.get(docId);
    const drawn = dirty ? JSON.stringify([...drawings.allPages(docId)]) : undefined, states = dirty && drawings.states(docId).length ? JSON.stringify(drawings.states(docId)) : undefined;
    return { drawn, states, path, sig: [controller.current(docId).id, drawn ?? '', states ?? '', controller.get(docId).name, path ?? ''].join('\u0000') };
  };
  /* documents whose last copy could not be written: tried once more on the way out, when there may be room again */
  const failed = new Set<string>();
  const snapshot = async (docId: string): Promise<boolean> => {
    timers.delete(docId); firstChange.delete(docId); failed.delete(docId);
    if (!copies || leaving || !controller.list().some(d => d.id === docId)) return false;
    // back on the saved version (undone to it): nothing is unsaved, so an older copy would offer work that is not lost
    if (!unsaved(docId) && !onPhone()) { void removeCopy(docId); return false; }
    const d = controller.get(docId);
    if (noCopies.has(docId)) return false;
    if (locked.has(docId)) {
      if (!warned.has(docId)) { warned.add(docId); toast(t('{name} is protected by a password, so no crash copy of it is kept. Save it now and then.', { name: d.name })); }
      return false;
    }
    // drawings not yet put into the PDF are kept beside it, so work done only in Draw is copied too (with the drawing's
    // captured states, which are put into the PDF with the drawings)
    const { drawn, states, path, sig } = workOf(docId), redacted = heldWithout(docId), office = officeCopy(docId, shownNames.get(docId)), stamp = savedAt.has(docId) ? stamps.get(docId) : undefined;
    // the same work as the copy already kept (a change undone and redone, a drawing put back as it was): the whole
    // file is not written again
    if (copied.get(docId) === sig) return true;
    copied.delete(docId);
    /* (a phone's Recent: what kind of file it is, and whether it was only opened) */
    const plain = onPhone() && !unsaved(docId), was = wasOf(docId).was;
    const kind = decks.has(docId) || office?.kind === 'pptx' ? 'ppt' as const : was?.write || office?.kind === 'docx' || writes.has(docId) ? 'doc' as const : 'pdf' as const;
    return recovery.put({ ...(onPhone() ? { kind } : {}), ...(plain ? { plain } : {}), key: rkey(docId), name: d.name, at: Date.now(), bytes: controller.current(docId).bytes, ...(rightsOf(docId).source === 'pdf' ? { rights: { ...rightsOf(docId) } } : {}), drawings: drawn, ...(states ? { states } : {}), ...(path ? { path } : {}), ...(stamp ? { stamp } : {}), ...(redacted ? { redacted } : {}), ...(office ? { office } : {}), ...wasOf(docId) }).then(async ok => {
      // saved, closed or made confidential while the copy was being written: it is not needed
      if (ok && onPhone()) { if (noCopies.has(docId)) await recovery.remove(rkey(docId)); if (plain) await makeRoom(); if (controller.list().some(x => x.id === docId)) await drawFace(docId, kind); keptChanged(); }
      else if (ok && (!controller.list().some(x => x.id === docId) || !unsaved(docId) || noCopies.has(docId))) { await removeCopy(docId); return true; }
      /* the work has moved on while this copy was being written (a box undone): what is kept is out of date, so another
         is made, whether or not anything is drawn now */
      if (ok && workOf(docId).sig !== sig) { copied.delete(docId); copySoon(docId); return true; }
      if (ok) { copied.set(docId, sig); return true; }
      if (controller.list().some(x => x.id === docId)) failed.add(docId);
      if (onPhone()) keptChanged(false);
      if (warned.has(docId)) return false;
      warned.add(docId);
      toast(t('No crash copy of {name} is kept (it is too large, or the space for copies is full), so save it now and then.', { name: d.name }), 'bad');
      return false;
    });
  };
  keepNow = snapshot;
  // a copy 3 s after the last change, but never more than 20 s after the first, so steady editing is copied too; a
  // big file (each copy writes all of it) waits longer once it has a copy: 10 s after the last change, at most 60 s
  // after the first. Its first change is copied as soon as a small file's, so the work is never left with no copy.
  copySoon = (docId: string) => {
    const now = Date.now(), first = firstChange.get(docId) ?? now;
    const big = copied.has(docId) && controller.list().some(x => x.id === docId) && controller.current(docId).bytes.byteLength > BIG_COPY;
    clearTimeout(timers.get(docId));
    // back on the saved version (a change undone): the copy goes at once, so a reload or crash straight after the undo
    // never offers the undone work back
    if (controller.list().some(x => x.id === docId) && !unsaved(docId)) { void snapshot(docId); return; }
    firstChange.set(docId, first);
    timers.set(docId, setTimeout(() => void snapshot(docId), Math.max(0, Math.min(big ? 10000 : 3000, first + (big ? 60000 : 20000) - now))));
  };
  // on the way out (a reload, or the window going without the close question) the copies still waiting are written now
  flushCopies = () => { for (const id of new Set([...timers.keys(), ...failed])) { clearTimeout(timers.get(id)); void snapshot(id); } };
  /* (begun before the page is let go: at pagehide alone the storage did not open in time, and the last seconds were lost) */
  if (copies && typeof addEventListener === 'function') for (const ev of ['beforeunload', 'pagehide']) addEventListener(ev, () => { keepTyping(); flushCopies(); flushBooks(); });
  const searchTimers = new Map<string, number>();
  controller.on(e => {
    if (e.type === 'changed') {
      refresh('chrome', 'doc', 'status');
      // Hits point into the old revision; search again so boxes match the new pages.
      // only the changed document is searched again, a moment after the last change (not on every step of a burst)
      if (state.search.open && state.search.query) { clearTimeout(searchTimers.get(e.docId)); searchTimers.set(e.docId, window.setTimeout(() => { if (controller.list().some(x => x.id === e.docId)) void runSearch(e.docId); }, 300)); }
      copySoon(e.docId);
    }
    if (e.type === 'saved') refresh('chrome', 'status');
    /* (a file opened on a phone is in Recent from then on; a new empty one only once something is in it) */
    if (e.type === 'opened' && onPhone()) setTimeout(() => { const d = controller.list().find(x => x.id === e.docId); if (d && !fresh.has(e.docId) && !copied.has(e.docId) && !timers.has(e.docId) && controller.current(e.docId).bytes.byteLength <= OPENED_MAX) void snapshot(e.docId); }, 1500);
    // a closed document's pending copy and warning go with it
    if (e.type === 'closed') { noCopies.delete(e.docId); clearTimeout(timers.get(e.docId)); timers.delete(e.docId); firstChange.delete(e.docId); warned.delete(e.docId); failed.delete(e.docId); }
  });
  // drawing changes are kept in the drawing store, not the PDF, so they are watched too
  const drawnAt = new Map<string, number>();
  drawings.on(() => {
    for (const d of controller.list()) {
      const v = drawings.version(d.id);
      if (drawnAt.get(d.id) === v) continue;
      drawnAt.set(d.id, v);
      // a drawing undone is copied too (or its copy goes, when nothing is left unsaved): only dirty drawings were
      // copied once, so an undone highlight came back on Restore
      if (drawings.isDirty(d.id) || copied.has(d.id) || timers.has(d.id)) copySoon(d.id);
    }
  });
}

/** At start: the crash copies left by earlier sessions, offered on the banner. Storage that cannot be read yet (just
 *  after a crash the old window's processes can hold it for a while) is tried again, and the person is told. */
export async function checkRecovery(tries = 0): Promise<void> {
  /* (a phone lists them under Recent) */
  if (onPhone()) { keptChanged(); return; }
  let all: RecoveryMeta[];
  // only the list of copies is read at start (not every copy's bytes)
  try { all = await recovery.list(true); }
  catch {
    if (tries < 6) {
      if (!tries) toast(t('Copies of unsaved work from last time cannot be read yet. PDFBrick tries again in a moment.'));
      setTimeout(() => void checkRecovery(tries + 1), 5000);
    } else toast(t('Copies of unsaved work from last time could not be read. Restart PDFBrick to try again; they are kept for two weeks.'), 'bad');
    return;
  }
  // copies older than two weeks are dropped. Every other copy is offered, even two with the same name: they can be
  // different files (two report.pdf from different folders), and each copy belongs to one open document. Copies this
  // session has made since it started (a check tried again later) are its own open documents', never offered
  const old = Date.now() - 14 * 864e5, entries: RecoveryMeta[] = [], open = await inOpenWindow();
  let elsewhere = false;
  for (const e of all) {
    if (e.key.startsWith(`${SESSION}:`)) continue;
    /* (another window's own work, not lost) */
    if (open(e.key)) { elsewhere = true; continue; }
    if (e.at < old && !isKept(e.key)) await recovery.remove(e.key);
    else entries.push(e);
  }
  entries.sort((a, b) => a.at - b.at);
  state.recoveryOffer = entries.map(e => ({ key: e.key, name: e.name, at: e.at, size: e.size, ...(e.path ? { path: e.path } : {}) }));
  if (entries.length) refresh('chrome');
  /* (a window that was just closing may still have held its lock) */
  else if (elsewhere && !tries) setTimeout(() => void checkRecovery(1), 5000);
}

/** Restores the offered copies (only those in `keys`, when given; the others stay offered). Only what the banner
 *  offered is restored: copies of documents open in this session belong to them. */
export async function restoreRecovered(keys?: string[]) {
  // the offer is taken before anything waits, so a second click restores nothing twice
  const offer = state.recoveryOffer, pick = keys ? offer.filter(o => keys.includes(o.key)) : offer;
  state.recoveryOffer = offer.filter(o => !pick.includes(o));
  refresh('chrome');
  let kept = 0, partly = 0, unread = 0, cut = 0;
  // one copy read and opened at a time
  for (const m of pick) {
    const e = await recovery.get(m.key);
    if (!e) {
      /* not read just now, though it is there: offered again. One that is really gone is said */
      const there = await recovery.list(true).then(l => l.some(x => x.key === m.key), () => true);
      if (there) { state.recoveryOffer = [...state.recoveryOffer, m]; unread++; } else toast(t('The copy of {name} is no longer there.', { name: m.name }), 'bad');
      continue;
    }
    /* (its window keeps this copy until it has made its own: a second crash before that still has it) */
    if (e.book) { if (!await (await import('./sheet-copies')).openBookCopy(e).catch(() => false)) kept++; continue; }
    // a copy is forgotten only once it is open again, so one that fails is still offered next time
    let ids: string[] = [];
    try { ids = await openFiles([{ name: e.name, bytes: e.bytes, ...(e.rights ? { rights: e.rights } : {}) }]); } catch { /* reported by openFiles */ }
    if (ids.length) {
      const d = controller.get(ids[0]);
      if (d) {
        d.savedRevisionId = null;
        /* a Word file or a deck again, not the PDF its copy was kept as (in the browser, Ctrl+S gave that PDF) */
        if (e.was) { openedPdf.delete(d.id); if (e.was.write) writes.add(d.id); if (e.was.deck) decks.add(d.id); if (e.was.fresh) fresh.add(d.id); }
        /* (words were taken out before the crash: the file still has them until this is saved over it) */
        if (e.redacted) void hold(d.id, e.redacted, controller.current(d.id));
        let broken = false;
        if (e.drawings) { try { drawings.load(d.id, new Map(JSON.parse(e.drawings))); drawings.markUnsaved(d.id); } catch { /* the PDF itself is still restored */ broken = true; } }
        if (e.states) { try { drawings.loadStates(d.id, JSON.parse(e.states)); drawings.markUnsaved(d.id); } catch { /* the drawing itself is still restored */ broken = true; } }
        // the copy's PDF may be older than its drawings (a Write or Slides file is laid out when saved): they are put
        // in now, so the reading view shows the restored work rather than an empty page (WEBSPACES-1)
        /* a reconstruction that fails is said (review PB-02): the drawings are still open for editing, only the page may
           not show them yet, and the copy is kept below as for every restored document */
        if (e.drawings && drawings.allPages(d.id).size) {
          const { commitDrawings } = await import('../draw/commit');
          if (!(await commitDrawings(d.id, 'editable', true).catch(() => false))) partly++;
        }
        // the file it came from is saved back to by Ctrl+S, as before the crash, when the copy knows the file as it was
        // then: a file changed since by another program is not written over without asking (the stamp is the old one)
        if (e.path && !(e.stamp && await backTo(d.id, e.path, e.stamp))) recoveredFrom.set(d.id, e.path);
        if (e.office) { if (e.office.shown) shownNames.set(d.id, e.office.shown); await officeAgain(d.id, e.office, () => controller.list().some(x => x.id === d.id)); }
        // the copy stays until the restored document is saved or closed, so a second crash before that still has it;
        // it moves to the restored document's own key
        /* (a copy part of which could not be read stays as it was, and so does one that could not be moved) */
        if (broken) cut++;
        if (onPhone()) joinKept(d.id, e.key);
        else if (broken || !(await recovery.put({ ...e, key: rkey(d.id) }))) restoredFrom.set(d.id, e.key); else await recovery.remove(e.key);
      }
    } else kept++;
  }
  if (partly) toast(tn(partly, '{n} document was restored only in part: its drawings and text are open for editing, but could not be put into the page yet.', '{n} documents were restored only in part: their drawings and text are open for editing, but could not be put into the pages yet.'), 'bad');
  if (cut) toast(tn(cut, '{n} document was restored only in part: some of its drawings could not be read. Its copy is kept until you save or close it.', '{n} documents were restored only in part: some of their drawings could not be read. Their copies are kept until you save or close them.'), 'bad');
  if (unread) toast(tn(unread, '{n} recovered copy could not be read just now. It is still offered: try again.', '{n} recovered copies could not be read just now. They are still offered: try again.'), 'bad');
  if (kept) toast(tn(kept, '{n} recovered copy could not be opened and is kept for next time.', '{n} recovered copies could not be opened and are kept for next time.'), 'bad');
  refresh('chrome', 'status');
}

/** Opens a file from the phone's Recent; the document it is open as already, when it is. */
export async function openKept(m: RecoveryMeta): Promise<string | null> {
  const there = openedAs(m.key);
  if (there) return there;
  state.recoveryOffer = [m];
  await restoreRecovered([m.key]);
  state.recoveryOffer = [];
  return openedAs(m.key) ?? null;
}

/** A restored document belongs to its file again, as it did before the crash: false when it cannot (the browser, the
 *  file gone or no longer allowed, or open in another tab). */
async function backTo(id: string, path: string, stamp: string) {
  if (!isTauri() || await allowAgain(path) === null || !controller.list().some(d => d.id === id)) return false;
  const key = await keyOf(path);
  if (openAt(key)) return false;
  savedAt.set(id, path); fileKeys.set(id, key); stamps.set(id, stamp);
  return true;
}

/** Discards the offered copies (only those in `keys`, when given). Copies of documents open in this session stay. */
export async function discardRecovered(keys?: string[]) {
  const offer = state.recoveryOffer, pick = keys ? offer.filter(o => keys.includes(o.key)) : offer;
  state.recoveryOffer = offer.filter(o => !pick.includes(o));
  refresh('chrome');
  for (const o of pick) await recovery.remove(o.key);
}

/** Clears the crash copies (Settings, Privacy and data), except those of documents open now with unsaved work: they
 *  are what a crash in this session would lose. */
export async function clearCrashCopies() {
  const keep = new Set(controller.list().filter(d => controller.isDirty(d.id) || drawings.isDirty(d.id)).map(d => rkey(d.id)));
  for (const k of bookKeys()) keep.add(k);
  for (const d of controller.list()) if (!keep.has(rkey(d.id))) copied.delete(d.id);
  state.recoveryOffer = [];
  refresh('chrome');
  /* (nor those of another window open now) */
  const open = await inOpenWindow();
  for (const m of await recovery.list()) if (!keep.has(m.key) && !(open(m.key) && !m.key.startsWith(`${SESSION}:`))) await recovery.remove(m.key);
}


/** The documents just opened from something else (made, combined, converted) have not been saved yet. */
const markUnsaved = (ids: string[]) => { for (const id of ids) controller.get(id).savedRevisionId = null; };

/** Pictures as one PDF, one picture per page at its own size. */
export async function picturesToPdf(files: { name: string; bytes: Uint8Array }[]): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib');
  const { embedPicture, drawPicture } = await import('../tools/convert/images-to-pdf');
  const doc = await PDFDocument.create();
  for (const f of files) {
    // the picture readers throw their own words ("Unknown JPEG channel."), and some throw plain text, not an Error
    if (!f.bytes.length) throw new Error(t('the file is empty'));
    // shown the way up the camera says (a phone photo held upright is stored on its side)
    let pic: Awaited<ReturnType<typeof embedPicture>>;
    try { pic = await embedPicture(doc, f.name, f.bytes); }
    catch { throw new Error(t('the picture is damaged or cut short')); }
    // at 96 dpi, with no side longer than the 200 inches PDF readers accept
    const k = Math.min(0.75, 14_400 / Math.max(pic.w, pic.h)), w = pic.w * k, h = pic.h * k;
    drawPicture(doc.addPage([w, h]), pic, 0, 0, w, h);
  }
  return doc.save();
}

/** A file opened from Explorer while Sheets, a website or another full-window view is in front opens under it: that is
 *  said, and Show it closes what is in front the way its own Close does (unsaved work is asked about first). */
export function offerBehind(was: HTMLElement | null, doc: string | null | undefined, shown: string[]) {
  const id = state.activeDoc;
  if (!id || !was || was.matches('.dialog-wrap') || topLayer() !== was || (id === doc && !shown.includes(id))) return;
  if (was.matches('.tabbed')) { parkSheet(); return; }
  toast(t('{name} is open behind this screen.', { name: controller.get(id).name }), 'ok', { label: t('Show it'), run: () => void closeLayers() });
}
async function closeLayers() {
  const { goBack } = await import('./nav'), rest = () => new Promise(r => setTimeout(r, 150));
  for (let on = topLayer(); on; on = topLayer()) {
    goBack(); await rest();
    while (topLayer()?.matches('.dialog-wrap')) await rest();
    /* kept open (Cancel, or a save still going on): the rest stays as it is */
    if (on.isConnected && !on.hidden) return;
  }
}

/** What Explorer's right-click menu asked for: open the files, combine them, convert them, or edit a web page in Web
 *  Studio. */
export async function fromExplorer(mode: 'open' | 'combine' | 'convert' | 'markdown' | 'studio', paths: string[]) {
  const files = await readPaths(paths);
  if (!files.length) return;
  if (mode === 'markdown') { await (await import('../formats/markdown-window')).markdownWindow(files); return; }
  /* one page at a time in Web Studio (the first chosen); Save writes back into the file */
  if (mode === 'studio') { const { editFile } = await import('../web/studio'); await editFile(files[0]); if (files.length > 1) toast(t('Web Studio edits one page at a time: {name} is open.', { name: files[0].name })); return; }
  // Open puts into Recent the files that opened; Combine and Convert remember their sources
  if (mode === 'open') { const was = topLayer(), doc = state.activeDoc, shown: string[] = []; await openFiles(files, false, shown); offerBehind(was, doc, shown); return; }
  rememberRecent(files);
  if (mode === 'combine') {
    const { PDFDocument } = await import('pdf-lib');
    /* as the Merge tool does (bookmarks, form fields and page labels come too), without the files that cannot be read */
    const list: { name: string; bytes: Uint8Array }[] = [];
    let skipped = 0;
    for (const f of files) {
      try {
        const bytes = PICTURE.test(f.name) ? await picturesToPdf([f]) : f.bytes;
        (await PDFDocument.load(bytes, { updateMetadata: false })).getPages();
        list.push({ name: f.name, bytes });
      } catch { skipped++; }
    }
    if (!list.length) { toast(t('None of the files could be combined. Password-protected PDFs need their password removed first.'), 'bad'); return; }
    let combined: Uint8Array, left: string[] = [];
    try { const op = (await import('../core/ops')).merge(list.slice(1)); combined = list.length > 1 ? await op.run(list[0].bytes) : list[0].bytes; left = op.left; }
    catch (e) { toast((e as Error).message, 'bad'); return; }
    markUnsaved(await openFiles([{ name: 'Combined.pdf', bytes: combined }]));
    toast(tn(files.length - skipped, 'Combined {n} file into one PDF. Save it with Ctrl+S.', 'Combined {n} files into one PDF. Save it with Ctrl+S.') + (skipped ? ` ${tn(skipped, '{n} could not be read.', '{n} could not be read.')}` : '') + left.map(s => ` ${s}`).join(''));
    return;
  }
  // convert: each file becomes its own PDF tab, ready to save; each PDF is read back and checked against its file
  let converted = 0;
  const checks: Promise<import('../inspect/receipt').Receipt | undefined>[] = [];
  const check = (f: { name: string; bytes: Uint8Array }, pdf: { name: string; bytes: Uint8Array }, engine: 'office' | 'pdfbrick', notes: string[] = []) =>
    checks.push(import('../inspect/receipt').then(r => r.checkConversion(f, pdf, { engine, notes })).catch(() => undefined));
  for (const f of files) {
    const pdfName = `${f.name.replace(/\.[^.]+$/, '')}.pdf`, before = controller.list().length;
    try {
      /* Word and PowerPoint: Office or LibreOffice on the PC lays them out; without them PDFBrick does (and says so) */
      if (/\.(docx|pptx|ppsx)$/i.test(f.name)) {
        const { toPdf } = await import('../office/own-pdf');
        const out = await toPdf(f.name, f.bytes);
        markUnsaved(await openFiles([{ name: pdfName, bytes: out.bytes }]));
        if (out.note) toast(out.note, out.warn ? 'bad' : undefined);
        check(f, { name: pdfName, bytes: out.bytes }, out.engine, out.note && out.warn ? [out.note] : []);
      }
      else if (/\.(xlsx|xlsm|csv|tsv)$/i.test(f.name)) { const { spreadsheetToPdf } = await import('../office/sheet'); const pdf = await spreadsheetToPdf(f); markUnsaved(await openFiles([{ name: pdfName, bytes: pdf }])); check(f, { name: pdfName, bytes: pdf }, 'pdfbrick'); }
      else if (PICTURE.test(f.name)) { markUnsaved(await openFiles([{ name: pdfName, bytes: await picturesToPdf([f]) }])); }
      else await openFiles([f]);
      if (controller.list().length > before) converted++;
    } catch (e) { toast(t('{name} could not be converted: {reason}', { name: f.name, reason: (e as Error).message }), 'bad'); }
  }
  /* the files that opened, not the ones that failed (each of those has its own message) */
  if (converted) toast(tn(converted, 'Converted {n} file. Each opened as a PDF; save with Ctrl+S.', 'Converted {n} files. Each opened as a PDF; save with Ctrl+S.'));
  /* the check: shown at once when something needs a look, else a button on a short line */
  const got = (await Promise.all(checks)).filter((r): r is import('../inspect/receipt').Receipt => !!r);
  if (!got.length) return;
  const [{ needsLook }, { showReceipts }] = await Promise.all([import('../inspect/receipt'), import('../inspect/receipt-view')]);
  if (got.some(needsLook)) showReceipts(got);
  /* (said only when it is so: every file was checked and not one word is missing) */
  else toast(got.length === checks.length && got.every(r => r.checks.every(c => c.every !== false)) ? t('Checked: every word and number of the original is in the PDF.') : t('Conversion check'), 'ok', { label: t('Receipt'), run: () => showReceipts(got) });
}
