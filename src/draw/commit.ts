import { ask } from '../app/form';
// Puts the drawings and text boxes of a document into its PDF (shared by Draw and Edit).
import { controller } from '../app/state';
import { toast } from '../app/dom';
import { t } from '../i18n/i18n';
import { drawings } from './store';
import { saveDrawingsOp } from './pdf';
import { layoutPages } from '../text/layout';
import { flowFrame, documentOp, flowSize } from '../office/flow';
import type { DPage } from './model';
import type { Revision } from '../core/controller';

// Flattening removes the editable drawings. Undo goes back to the page before flattening, so the drawings are
// kept here against that revision and come back with it (and leave again on Redo), with the unsaved mark they had.
// That revision is kept in the undo history while it is listed here (rev.keep), or the drawings could never come back.
const beforeFlatten = new Map<number, { docId: string; pages: Map<number, DPage>; history: { undo: string[]; redo: string[] }; dirty: boolean; rev: Revision }>();
const flattened = new Map<number, string>(); /* revision id after flattening -> document */
// An editable commit: undoing it takes the drawings out of the PDF, so they count as not put in again
const putIn = new Map<number, string>(), notIn = new Map<number, string>();
let watching = false;
function watchUndo() {
  if (watching) return;
  watching = true;
  controller.on(e => {
    if (e.type === 'closed') {
      for (const [k, v] of beforeFlatten) if (v.docId === e.docId) { v.rev.keep = false; beforeFlatten.delete(k); }
      for (const m of [flattened, putIn, notIn]) for (const [k, v] of m) if (v === e.docId) m.delete(k);
      return;
    }
    if (e.type !== 'changed') return;
    const rev = controller.current(e.docId).id, back = beforeFlatten.get(rev);
    if (back?.docId === e.docId) { drawings.load(e.docId, new Map(back.pages), back.history); if (back.dirty) drawings.markUnsaved(e.docId); }
    else if (flattened.get(rev) === e.docId) drawings.load(e.docId, new Map());
    else if (notIn.get(rev) === e.docId) drawings.markUnsaved(e.docId);
    else if (putIn.get(rev) === e.docId) drawings.markSaved(e.docId);
  });
}

export async function commitDrawings(docId: string, mode: 'editable' | 'flatten', quiet = false, asked = false): Promise<boolean> {
  // what is put in is this version; a change made while it is laid out stays unsaved
  const version = drawings.version(docId), all = new Map(drawings.allPages(docId));
  const flow = flowFrame(all.get(0));
  if (flow) {
    // a Word-style document: lay the body out over as many pages as it needs
    const [w, h] = flowSize(flow.flow);
    try { await controller.apply(docId, await documentOp(all, mode, { w, h })); drawings.markSaved(docId, version); if (!quiet) toast(t('Pages laid out. Save the file to keep it.')); return true; }
    catch (e) { toast(t('The document could not be laid out: {why}', { why: (e as Error).message }), 'bad'); return false; }
  }
  if (mode === 'flatten' && !asked && !await ask(t('Flatten the drawings and text boxes into the pages? They can no longer be edited afterwards (Undo still works until you close the file).'))) return false;
  try {
    const layout = await layoutPages(all);
    const base = controller.current(docId), before = base.id, wasDirty = drawings.isDirty(docId), kept = base.keep;
    // the revision the drawings come back with is held from before the flatten runs (trimming happens as it lands)
    if (mode === 'flatten') base.keep = true;
    try { await controller.apply(docId, saveDrawingsOp(all, mode, layout, mode === 'editable' ? drawings.states(docId) : [])); }
    catch (e) { if (mode === 'flatten') base.keep = kept; throw e; }
    if (mode === 'flatten') { watchUndo(); beforeFlatten.set(before, { docId, pages: all, history: drawings.history(docId), dirty: wasDirty, rev: base });
      // only the flattens undo can still reach are kept (the controller keeps at most about 30 versions)
      while (beforeFlatten.size > 40) { const k = beforeFlatten.keys().next().value as number; beforeFlatten.get(k)!.rev.keep = false; beforeFlatten.delete(k); }
      while (flattened.size > 40) flattened.delete(flattened.keys().next().value as number);
      flattened.set(controller.current(docId).id, docId); drawings.load(docId, new Map()); }
    else { watchUndo(); notIn.set(before, docId); putIn.set(controller.current(docId).id, docId); drawings.markSaved(docId, version); }
    if (!quiet) toast(mode === 'flatten' ? t('Flattened into the pages. Save the file to keep it.') : t('Put into the PDF. Save the file to keep it.'));
    return true;
  } catch (e) { toast(t('It was not put into the PDF: {why}', { why: (e as Error).message }), 'bad'); return false; }
}
