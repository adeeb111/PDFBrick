// One step back for a change that went into several files at once (an approved update of live values): each file
// keeps its own Undo, and "Undo everywhere" takes the whole update back in every file it touched.
import { drawings } from '../draw/store';
import { toast } from './dom';
import { t, tn } from '../i18n/i18n';

/** Each file's change count now, to know later whether anything changed in it since. */
export const marks = (steps: string[]) => new Map(steps.map(id => [id, drawings.version(id)]));
/** Undoes each recorded step (a document's id, once per change made to it). A file changed since (`at`) or closed is left
 *  as it is: its last step is no longer this one. Returns how many files were left. */
export function undoAll(steps: string[], at: Map<string, number> = marks(steps)): number {
  const left = new Set([...at].filter(([id, v]) => drawings.version(id) !== v).map(([id]) => id));
  for (const id of [...steps].reverse()) if (!left.has(id)) drawings.undo(id);
  return left.size;
}
/** The message, with Undo everywhere when the change touched more than one file. */
export function linkedToast(message: string, steps: string[]) {
  const at = marks(steps);
  toast(message, 'ok', at.size > 1 ? { label: t('Undo everywhere'), run: () => {
    const left = undoAll(steps, at);
    if (left) toast(tn(left, '{n} file was changed since, so it was left as it is. Use Undo in it.', '{n} files were changed since, so they were left as they are. Use Undo in each.'), 'bad');
  } } : undefined);
}
