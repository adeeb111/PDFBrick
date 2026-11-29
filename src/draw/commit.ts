// Puts the drawings and text boxes of a document into its PDF (shared by Draw and Edit).
import { controller } from '../app/state';
import { toast } from '../app/dom';
import { drawings } from './store';
import { saveDrawingsOp } from './pdf';
import { layoutPages } from '../text/layout';
import { flowFrame, documentOp, PAPER } from '../office/flow';

export async function commitDrawings(docId: string, mode: 'editable' | 'flatten', quiet = false): Promise<boolean> {
  const all = new Map(drawings.allPages(docId));
  const flow = flowFrame(all.get(0));
  if (flow) {
    // a Word-style document: lay the body out over as many pages as it needs
    const [w, h] = PAPER[flow.flow!.paper ?? 'a4'];
    try { await controller.apply(docId, await documentOp(all, mode, { w, h })); drawings.markSaved(docId); if (!quiet) toast('Pages laid out. Save the file to keep it.'); return true; }
    catch (e) { toast(`The document could not be laid out: ${(e as Error).message}`, 'bad'); return false; }
  }
  if (mode === 'flatten' && !confirm('Flatten the drawings and text boxes into the pages? They can no longer be edited afterwards (Undo still works until you close the file).')) return false;
  try {
    const layout = await layoutPages(all);
    await controller.apply(docId, saveDrawingsOp(all, mode, layout, mode === 'editable' ? drawings.states(docId) : []));
    if (mode === 'flatten') drawings.load(docId, new Map()); else drawings.markSaved(docId);
    if (!quiet) toast(mode === 'flatten' ? 'Flattened into the pages. Save the file to keep it.' : 'Put into the PDF. Save the file to keep it.');
    return true;
  } catch (e) { toast(`It was not put into the PDF: ${(e as Error).message}`, 'bad'); return false; }
}
