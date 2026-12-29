import { ask } from '../app/form';
// Puts the drawings and text boxes of a document into its PDF (shared by Draw and Edit).
import { controller } from '../app/state';
import { toast } from '../app/dom';
import { t, tn } from '../i18n/i18n';
import { besideRemarks, drawings } from './store';
import { saveDrawingsOp, statesToKeep } from './pdf';
import { layoutPages } from '../text/layout';
import { flowFrame, documentOp, flowSize } from '../office/flow';
import { emptyPage, isEmpty, normalizePage, type DPage } from './model';
import { may, type What } from '../core/rights';
import { isDeck } from '../office/hidden-slides';
import type { Operation } from '../core/controller';

// Flattening removes the editable drawings. Undo goes back to the page before flattening, so the drawings are
// kept here against that revision and come back with it (and leave again on Redo), with the unsaved mark they had.
// That revision is marked in the undo history (rev.keep), which then never goes from between two others: it is offered
// with its drawings, or not at all. (Its id, not the revision itself: that is a whole copy of the file.)
const beforeFlatten = new Map<number, { docId: string; pages: Map<number, DPage>; history: { undo: string[]; redo: string[] }; dirty: boolean; late?: Map<number, DPage> }>();
const flattened = new Map<number, string>(); /* revision id after flattening -> document */
/** Drawn while a flatten ran (not in its pages), by the revision after it: they stay through Undo and Redo. */
const lateDrawn = new Map<number, Map<number, DPage>>();
// An editable commit: undoing it takes the drawings out of the PDF, so they count as not put in again
const putIn = new Map<number, string>(), notIn = new Map<number, string>();
/** The drawings each of those commits put in, for Redo; and the drawings an Undo or Redo brought back, until they are
 *  changed. */
const putPages = new Map<number, Map<number, DPage>>(), broughtBack = new Map<string, number>();
/* Pages moved or removed with their drawings kept (a slide deck): the drawings as they were before and after, by
   revision, so Undo and Redo bring back the drawings that belong to those pages */
const moved = new Map<number, { docId: string; pages: Map<number, DPage>; history: { undo: string[]; redo: string[] }; dirty: boolean }>();
const versionOf = (docId: string, rev: number) => controller.list().find(d => d.id === docId)?.revisions.find(r => r.id === rev);
/** Lets go of the drawings of versions no longer in the undo history (over its limits, or undone and changed since). */
function forgetGone() { for (const m of [beforeFlatten, moved]) for (const [k, v] of m) if (!versionOf(v.docId, k)) m.delete(k); }
/** Lets go of the drawings kept for a document's other versions (it closed, or those versions are gone for good). */
export function forgetVersions(docId: string) {
  for (const [k, v] of beforeFlatten) if (v.docId === docId) { const r = versionOf(docId, k); if (r) r.keep = false; beforeFlatten.delete(k); }
  for (const [k, v] of moved) if (v.docId === docId) moved.delete(k);
  for (const m of [ordered, leftAt]) for (const [k, v] of m) if (v.docId === docId) m.delete(k);
  shownAt.delete(docId); statesSaid.delete(docId);
  for (const m of [flattened, putIn, notIn]) for (const [k, v] of m) if (v === docId) { m.delete(k); if (m === flattened) lateDrawn.delete(k); if (m === putIn) putPages.delete(k); }
  broughtBack.delete(docId);
}
/** The versions made by putting in, moving or taking out pages with their drawings, each a step among the drawing
 *  steps, with the version it was made from. */
const ordered = new Map<number, { docId: string; before: number }>();
/** Versions undone (here, in the reading view, or gone back past in Time Machine): how many changes there had been by
 *  then. More since is new work, and Redo stays away from it. */
const leftAt = new Map<number, { docId: string; n: number }>();
/** The version each document showed last. */
const shownAt = new Map<string, number>();
/** The drawings and their steps as they are now, kept with a version: coming back to it goes on from here. */
function keepWith(rev: number, docId: string, dirty = drawings.isDirty(docId)) {
  moved.set(rev, { docId, pages: new Map([...drawings.allPages(docId)].map(([i, p]) => [i, structuredClone(p)])), history: drawings.history(docId), dirty });
}
/** Whether Save flattens the drawings, as chosen where the person works (Edit, Draw): asked by every way of saving. */
export const flattenOnSave = new Map<string, () => boolean>();
let watching = false;
function watchUndo() {
  if (watching) return;
  watching = true;
  for (const d of controller.list()) shownAt.set(d.id, d.revisions[d.cursor].id);
  controller.mayRedo = id => { const d = controller.get(id), was = leftAt.get(d.revisions[d.cursor + 1]?.id); return !was || was.n === drawings.freshCount(id); };
  controller.on(e => {
    if (e.type === 'closed') { forgetVersions(e.docId); return; }
    if (e.type !== 'changed') return;
    const d = controller.get(e.docId);
    d.revisions.forEach((r, i) => { if (i <= d.cursor) leftAt.delete(r.id); else if (!leftAt.has(r.id)) leftAt.set(r.id, { docId: e.docId, n: drawings.freshCount(e.docId) }); });
    forgetGone();
    const rev = controller.current(e.docId).id, back = beforeFlatten.get(rev);
    const mv = moved.get(rev), put = putPages.get(rev);
    /* (still the ones the last step brought back: an older set, so Redo brings the ones put in here) */
    const older = broughtBack.get(e.docId) === drawings.version(e.docId);
    let loaded = true;
    /* other drawings come in their place: these stay with the version they were made on */
    const left = shownAt.get(e.docId); shownAt.set(e.docId, rev);
    if (left !== undefined && left !== rev && versionOf(e.docId, left) && (mv?.docId === e.docId || back?.docId === e.docId || flattened.get(rev) === e.docId || (older && put))) keepWith(left, e.docId);
    if (mv?.docId === e.docId) { drawings.load(e.docId, new Map([...mv.pages].map(([i, p]) => [i, structuredClone(p)])), mv.history); if (mv.dirty) drawings.markUnsaved(e.docId); else drawings.markSaved(e.docId); }
    else if (back?.docId === e.docId) { drawings.load(e.docId, withLate(back.pages, back.late), back.history); if (back.dirty || back.late?.size) drawings.markUnsaved(e.docId); }
    else if (flattened.get(rev) === e.docId) { const late = lateDrawn.get(rev); drawings.load(e.docId, new Map(late ?? [])); if (late?.size) drawings.markUnsaved(e.docId); }
    else if (older && put) drawings.load(e.docId, new Map(put), drawings.history(e.docId));
    else {
      loaded = older;
      if (notIn.get(rev) === e.docId) drawings.markUnsaved(e.docId);
      /* (saved only if this version holds what is drawn now) */
      else if (putIn.get(rev) === e.docId) { if (put && samePages(put, drawings.allPages(e.docId))) drawings.markSaved(e.docId); else drawings.markUnsaved(e.docId); }
    }
    if (loaded) broughtBack.set(e.docId, drawings.version(e.docId)); else broughtBack.delete(e.docId);
  });
}

/** Drawings made since the pages were moved or flattened go into the PDF from this version: it keeps them, so Undo back
 *  to it does not bring back the ones it had before they were made. */
function keepAt(rev: number, docId: string, pages: Map<number, DPage>) {
  const mv = moved.get(rev);
  if (mv?.docId === docId) moved.set(rev, { ...mv, pages, history: drawings.history(docId), dirty: true });
  if (flattened.get(rev) === docId) lateDrawn.set(rev, pages);
  const back = beforeFlatten.get(rev);
  if (back?.docId === docId) beforeFlatten.set(rev, { ...back, pages, history: drawings.history(docId), dirty: true, late: undefined });
}
/** Whether every version after `shown`, up to the one now, only put the drawings in: what is on screen is right as it is. */
export function onlySavedSince(docId: string, shown: number | null): boolean {
  const revs = controller.list().find(d => d.id === docId)?.revisions ?? [], now = shown === null ? -1 : controller.current(docId).id;
  const from = revs.findIndex(r => r.id === shown), to = revs.findIndex(r => r.id === now);
  return from >= 0 && to > from && revs.slice(from + 1, to + 1).every(r => putIn.get(r.id) === docId);
}
/** Whether that version of the file has this stroke put in on that page. */
export const inVersion = (rev: number, page: number, inkId: string) => !!putPages.get(rev)?.get(page)?.ink.some(k => k.id === inkId);
/** Whether that version of the file still shows a stroke on that page that has been taken back since. */
export const staleIn = (docId: string, rev: number, page: number) => drawings.isDirty(docId) && !!putPages.get(rev)?.get(page)?.ink.some(k => !drawings.page(docId, page).ink.some(x => x.id === k.id));
/** A commit that keeps the drawings editable went in as `after`. */
function wasPutIn(before: number, docId: string, pages: Map<number, DPage>) {
  watchUndo();
  const after = controller.current(docId).id;
  /* (nothing to put in: the file is the same, and there is no new version) */
  if (after === before) return;
  keepAt(before, docId, new Map(drawings.allPages(docId)));
  notIn.set(before, docId); putIn.set(after, docId); putPages.set(after, pages);
  while (putPages.size > 40) putPages.delete(putPages.keys().next().value as number);
}

/** The drawings from before a flatten with those drawn while it ran added (Undo of that flatten). */
function withLate(pages: Map<number, DPage>, late?: Map<number, DPage>): Map<number, DPage> {
  const out = new Map(pages);
  for (const [i, extra] of late ?? []) {
    const page = structuredClone(out.get(i) ?? emptyPage());
    for (const k of Object.keys(extra) as (keyof DPage)[]) { const a = page[k], b = extra[k]; if (Array.isArray(a) && Array.isArray(b)) (page[k] as unknown[]) = [...a, ...b]; }
    out.set(i, page);
  }
  return out;
}

/** The drawings now that were not among those flattened (`was`): a page left as it was is all in the PDF; on a page
 *  changed since, every item not flattened as it is now stays. An item moved meanwhile stays too (its old place is in
 *  the page): a copy too many is better than work lost. */
function notFlattened(was: Map<number, DPage>, now: Map<number, DPage>): Map<number, DPage> {
  const out = new Map<number, DPage>();
  for (const [i, page] of now) {
    const before = was.get(i);
    if (page === before) continue;
    const left = emptyPage();
    for (const k of Object.keys(left) as (keyof DPage)[]) {
      const items = page[k], old = before?.[k];
      if (!Array.isArray(items)) continue;
      // counted, not a set: the same stamp placed twice, once during the flatten, keeps its second copy
      const seen = new Map<string, number>();
      for (const x of Array.isArray(old) ? old : []) { const j = JSON.stringify(x); seen.set(j, (seen.get(j) ?? 0) + 1); }
      (left[k] as unknown[]) = items.filter(x => { const j = JSON.stringify(x), n = seen.get(j) ?? 0; if (n) { seen.set(j, n - 1); return false; } return true; });
    }
    if (!isEmpty(left)) out.set(i, left);
  }
  return out;
}

/** Where each page goes when one is put in at `at`. */
export const pagesAfter = (at: number) => (count: number) => Array.from({ length: count }, (_, i) => (i >= at ? i + 1 : i));

/** Adds, removes or reorders pages and keeps their drawings with them (`map(pageCount)[old] = new` or -1), instead of
 *  flattening them first; Undo and Redo bring back the drawings that went with each revision. `fill` draws on a page
 *  just put in, as part of the same step. */
export async function movePages(docId: string, op: Operation, map: (count: number) => number[], apply = (d: string, o: Operation): Promise<unknown> => controller.apply(d, o), fill?: () => void): Promise<void> {
  watchUndo();
  const snap = () => ({ docId, pages: new Map([...drawings.allPages(docId)].map(([i, p]) => [i, structuredClone(p)])), history: drawings.history(docId), dirty: drawings.isDirty(docId) });
  const before = controller.current(docId), was = snap();
  await apply(docId, op);
  const after = controller.current(docId);
  if (after.id === before.id) return;
  drawings.remap(docId, map(before.pageCount));
  fill?.();
  drawings.setFloor(docId); ordered.set(after.id, { docId, before: before.id });
  moved.set(before.id, was);
  /* the pages moved, so the drawings count as changed until saved */
  drawings.markUnsaved(docId);
  moved.set(after.id, snap());
  /* (only the moves undo can still reach: the controller keeps about 30 versions) */
  while (moved.size > 80) moved.delete(moved.keys().next().value as number);
  while (ordered.size > 400) ordered.delete(ordered.keys().next().value as number);
  while (leftAt.size > 2000) leftAt.delete(leftAt.keys().next().value as number);
  for (const m of [putIn, notIn]) while (m.size > 400) m.delete(m.keys().next().value as number);
}

/** Undo and Redo in the order things were done, for drawings and page changes together: what was drawn since a page was
 *  put in, moved or taken out goes first, then that page change in one go, then what was drawn before it. `pagesToo`:
 *  other changes of the file (a page turned) as well. A page change whose version is no longer kept (about 30 are) stays,
 *  and the drawing steps go on past it. Returns the page the step was on, where it was on one. */
export function stepBack(docId: string, redo: boolean, pagesToo = true): number | undefined {
  if (controller.isBusy(docId)) return undefined;
  const at = drawings.nextPage(docId, redo), d = controller.get(docId), idAt = (i: number) => d.revisions[i]?.id;
  const keep = (rev: number, dirty = true) => keepWith(rev, docId, dirty);
  /* (a version that only put the drawings in the file, a save, shows the same as the one before it) */
  const onlyPut = (rev?: number) => rev !== undefined && putIn.get(rev) === docId;
  /* another change of the file, one version on or back: the drawings stay as they are now, but for a flatten */
  const plain = (to: number) => {
    const next = idAt(to), later = Math.max(to, d.cursor);
    if (next === undefined || (redo && !controller.canRedo(docId))) return;
    /* (just brought back and not touched since: that version's own drawings are the newer ones) */
    const older = redo && broughtBack.get(docId) === drawings.version(docId);
    if (moved.has(next) && !older && !flattened.has(idAt(later))) { const put = onlyPut(next) ? putPages.get(next) : undefined; keep(next, !put || !samePages(put, drawings.allPages(docId))); }
    if (redo) controller.redo(docId); else controller.undo(docId);
    if (!older) broughtBack.delete(docId);
  };
  if (redo) {
    if (drawings.canRedo(docId)) { drawings.redo(docId); return at; }
    let k = d.cursor + 1; while (onlyPut(idAt(k))) k++;
    const next = idAt(k);
    if (next === undefined || !ordered.has(next)) { if (pagesToo) plain(d.cursor + 1); return undefined; }
    /* (something new was drawn since the page change was undone: doing that again would lose it) */
    if (!controller.canRedo(docId) || (leftAt.get(next)?.n ?? drawings.freshCount(docId)) !== drawings.freshCount(docId)) return undefined;
    while (d.cursor < k) { const to = idAt(d.cursor + 1); keep(idAt(d.cursor), drawings.isDirty(docId)); if (to !== next) keep(to); if (!controller.redo(docId)) break; }
    return undefined;
  }
  /* a page change made between the version shown and the one before it, which is no longer kept: going back there would
     show the drawings on the wrong pages */
  const now = idAt(d.cursor), before = idAt(d.cursor - 1);
  const lost = [...ordered].some(([o, v]) => v.docId === docId && !leftAt.has(o) && o > (before ?? -1) && (o < now || (o === now && v.before !== before)));
  if (drawings.atFloor(docId)) {
    let k = d.cursor; while (k > 0 && onlyPut(idAt(k))) k--;
    const change = ordered.get(idAt(k));
    if (change && k > 0 && change.before === idAt(k - 1)) {
      while (d.cursor >= k) {
        /* what was drawn after it and undone can be done again after it */
        keep(idAt(d.cursor), drawings.isDirty(docId)); if (d.cursor > k) keep(idAt(d.cursor - 1));
        if (!controller.undo(docId)) break;
      }
      return undefined;
    }
    if (!change && k > 0 && pagesToo && !lost) { plain(d.cursor - 1); return undefined; }
    if (change || k === 0) drawings.dropFloor(docId);
  }
  if (drawings.canUndo(docId)) { drawings.undo(docId); return at; }
  if (pagesToo && !lost && before !== undefined) plain(d.cursor - 1);
  return undefined;
}
/** (pages are replaced, not changed, so most are the same object) */
function samePages(a: Map<number, DPage>, b: Map<number, DPage>): boolean {
  const flat = (p?: DPage) => (!p || isEmpty(p) ? '' : JSON.stringify(p));
  return [...new Set([...a.keys(), ...b.keys()])].every(i => a.get(i) === b.get(i) || flat(a.get(i)) === flat(b.get(i)));
}
/** Whether its drawings were flattened into the pages, and that was not undone. */
export const wasFlattened = (docId: string) => { const now = controller.current(docId).id; return [...flattened].some(([k, v]) => v === docId && k <= now && !leftAt.has(k)); };
/** Captured drawings too large for the file: said once for each document, and again when there are more. */
const statesSaid = new Map<string, number>();
function sayStatesLeft(docId: string) {
  const all = drawings.states(docId), n = all.length - statesToKeep(all).length;
  if (n > (statesSaid.get(docId) ?? 0)) toast(tn(n, '{n} captured drawing is too large to be kept in the file. It is there until you close it.', '{n} captured drawings are too large to be kept in the file. They are there until you close it.'), 'bad');
  statesSaid.set(docId, n);
}

/** Time Machine: goes to another version of the file with the drawings that version has. Drawings not in the file yet
 *  are put in first, as a version of their own, so going back loses nothing. A Write document or a deck keeps its work
 *  outside the pages, and stays as it is. False when it could not go there. */
export async function goToVersion(docId: string, revisionId: number, office: boolean): Promise<boolean> {
  const d = controller.get(docId);
  if (!office && drawings.isDirty(docId)) {
    /* (putting them in would drop the versions after this one, the one asked for among them) */
    if (d.revisions.findIndex(r => r.id === revisionId) > d.cursor) { toast(t('Drawings here are not saved yet. Save or undo them first: going to a newer version would lose them.'), 'bad'); return false; }
    if (!(await commitDrawings(docId, 'editable', true))) return false;
  }
  if (!controller.restore(docId, revisionId)) { toast(t('A change is still running on this file; try again when it finishes.')); return false; }
  if (office || moved.has(revisionId) || beforeFlatten.has(revisionId) || flattened.has(revisionId)) return true;
  const { readDrawings } = await import('./pdf');
  const pages = await readDrawings(controller.current(docId).bytes);
  if (controller.current(docId).id === revisionId) drawings.load(docId, pages);
  return true;
}

/** The file as it is on screen: drawings and typing not put into it yet are in these bytes, and the document itself is
 *  not changed. */
export async function bytesOnScreen(docId: string): Promise<Uint8Array> {
  const bytes = controller.current(docId).bytes;
  if (!drawings.isDirty(docId)) return bytes;
  const all = new Map(drawings.allPages(docId)), flow = flowFrame(all.get(0));
  if (flow) { const [w, h] = flowSize(flow.flow); return (await documentOp(all, 'editable', { w, h })).run(bytes, new AbortController().signal); }
  return saveDrawingsOp(all, 'editable', await layoutPages(all), [], { slides: isDeck(docId) }).run(bytes, new AbortController().signal);
}

/** What putting the drawings in needs, in a document that may not be edited: highlights and notes can still be allowed,
 *  and pages moved with the drawings on them change where those stand, not what they are. */
async function needsFor(docId: string, all: Map<number, DPage>): Promise<What> {
  const { readDrawings } = await import('./pdf'), had = await readDrawings(controller.current(docId).bytes);
  const same = (what: (p?: DPage) => string) => [...new Set([...had.keys(), ...all.keys()])].every(i => what(had.get(i)) === what(all.get(i)));
  if (same(besideRemarks)) return 'annotate';
  /* (each drawn page is one the file has, on whichever page it now stands) */
  const among = (what: (p?: DPage) => string) => { const left = [...had.values()].map(what).filter(Boolean); return [...all.values()].map(what).filter(Boolean).every(w => { const at = left.indexOf(w); if (at >= 0) left.splice(at, 1); return at >= 0; }); };
  const whole = (p?: DPage) => (!p || isEmpty(p) ? '' : JSON.stringify(normalizePage(structuredClone(p))));
  if (!may(docId, 'assemble') || !among(besideRemarks)) return 'edit';
  return among(whole) ? 'assemble' : 'annotate';
}

export async function commitDrawings(docId: string, mode: 'editable' | 'flatten', quiet = false, asked = false): Promise<boolean> {
  // what is put in is this version; a change made while it is laid out stays unsaved
  const version = drawings.version(docId), all = new Map(drawings.allPages(docId));
  const flow = flowFrame(all.get(0));
  if (flow) {
    // a Word-style document: lay the body out over as many pages as it needs
    const [w, h] = flowSize(flow.flow);
    try { const before = controller.current(docId).id; await controller.apply(docId, await documentOp(all, mode, { w, h })); wasPutIn(before, docId, all); drawings.markSaved(docId, version); if (!quiet) toast(t('Pages laid out. Save the file to keep it.')); return true; }
    catch (e) { toast(t('The document could not be laid out: {why}', { why: (e as Error).message }), 'bad'); return false; }
  }
  if (mode === 'flatten' && !asked && !await ask(t('Flatten the drawings and text boxes into the pages? They can no longer be edited afterwards (Undo still works until you close the file).'))) return false;
  try {
    const layout = await layoutPages(all);
    const base = controller.current(docId), before = base.id, wasDirty = drawings.isDirty(docId), kept = base.keep;
    // the revision the drawings come back with is held from before the flatten runs (trimming happens as it lands)
    if (mode === 'flatten') base.keep = true;
    /* (a deck's speaker notes stay with it, off its slides) */
    const op = saveDrawingsOp(all, mode, layout, mode === 'editable' ? drawings.states(docId) : [], { slides: isDeck(docId) });
    if (!may(docId, 'edit') && mode === 'editable') op.needs = await needsFor(docId, all);
    try { await controller.apply(docId, op); }
    catch (e) { if (mode === 'flatten') base.keep = kept; throw e; }
    if (mode === 'flatten') { watchUndo(); if (moved.get(before)?.docId === docId) moved.delete(before); beforeFlatten.set(before, { docId, pages: all, history: drawings.history(docId), dirty: wasDirty });
      while (flattened.size > 40) { const k = flattened.keys().next().value as number; flattened.delete(k); lateDrawn.delete(k); }
      const after = controller.current(docId).id;
      flattened.set(after, docId);
      // what was drawn while the flatten ran is not in the pages: it stays, editable and unsaved (R1)
      const later = drawings.version(docId) === version ? new Map<number, DPage>() : notFlattened(all, drawings.allPages(docId));
      if (later.size) { lateDrawn.set(after, later); beforeFlatten.get(before)!.late = later; }
      drawings.load(docId, new Map(later));
      if (later.size) drawings.markUnsaved(docId); }
    else { wasPutIn(before, docId, all); drawings.markSaved(docId, version); sayStatesLeft(docId); }
    if (!quiet) toast(mode === 'flatten' ? t('Flattened into the pages. Save the file to keep it.') : t('Put into the PDF. Save the file to keep it.'));
    return true;
  } catch (e) { toast(t('It was not put into the PDF: {why}', { why: (e as Error).message }), 'bad'); return false; }
}
