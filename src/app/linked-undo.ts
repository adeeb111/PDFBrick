// One step back for a change that went into several files at once (an approved update of live values): each file
// keeps its own Undo, and "Undo everywhere" takes the whole update back in every file it touched.
import { drawings } from '../draw/store';
import { toast } from './dom';
import { t } from '../i18n/i18n';

/** Undoes each recorded step (a document's id, once per change made to it). */
export function undoAll(steps: string[]) { for (const id of [...steps].reverse()) drawings.undo(id); }
/** The message, with Undo everywhere when the change touched more than one file. */
export function linkedToast(message: string, steps: string[]) {
  toast(message, 'ok', new Set(steps).size > 1 ? { label: t('Undo everywhere'), run: () => undoAll(steps) } : undefined);
}
