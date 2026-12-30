// What is written when an open document leaves PDFBrick as a PDF. One from a rights server stays protected; one whose
// author limits what may be done with it keeps those limits, so saving is not a way round them; any other goes as it is.
import { limited, rightsOf } from '../core/rights';
import { lockOf } from '../core/kept-lock';
import { flagsOf, lockWithPassword } from '../secure/lock';
import { renderer } from './state';

/** The PDF as it goes out: with the lock it was opened with, if it had one, and its author's limits. The password that
 *  would lift those is made anew and kept nowhere (the author's own, in the original file, is not known). */
export async function goingOut(docId: string, pdf: Uint8Array): Promise<Uint8Array> {
  const r = rightsOf(docId), lock = lockOf(docId);
  if (r.source === 'server') return (await import('./rights-window')).forSaving(docId, pdf);
  /* (what each person may do stands in their envelope) */
  if (lock && 'envelopes' in lock) return (await import('../secure/cert-lock')).lockAgain(pdf, lock);
  if (!lock && !limited(r)) return pdf;
  return lockWithPassword(renderer, pdf, { user: lock?.password ?? '', flags: flagsOf(r) });
}
/** Whether it may be kept somewhere as plain bytes (a project, for one). */
export const plainAllowed = (docId: string) => { const r = rightsOf(docId); return r.source !== 'server' && !limited(r) && !lockOf(docId); };
