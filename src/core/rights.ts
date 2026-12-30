// What may be done with each open document. The rules can come from the PDF itself (its author locked it against changes)
// or, later, from a rights server; everything else asks only here, and does not know where they came from. Changes are
// held back in one place, DocumentController.apply; tools that make another file from a document ask before they start
// (tools/allowed.ts). A document nothing was set for may be used in every way.
import { t } from '../i18n/i18n';

export interface Rights {
  print: boolean;
  /** taking its words and pictures out: copying, converting */
  copy: boolean;
  /** any change that is not one of the next three */
  edit: boolean;
  /** highlights, notes, marks */
  annotate: boolean;
  /** answers in its form, and signing it */
  fill: boolean;
  /** adding, removing, moving and turning pages, and bookmarks */
  assemble: boolean;
  /** an AI assistant may read it */
  ai: boolean;
  /** the time (ms) from which none of it is allowed any more */
  until?: number;
  /** printing only as a rough picture (kept, so that a saved copy allows no more than its author did) */
  lowPrint?: true;
  source: 'none' | 'pdf' | 'server';
  /** the reader's name, to be shown on the pages (a rights server asks for it) */
  mark?: string;
}
export type What = 'print' | 'copy' | 'edit' | 'annotate' | 'fill' | 'assemble' | 'ai';

export const FULL: Readonly<Rights> = Object.freeze({ print: true, copy: true, edit: true, annotate: true, fill: true, assemble: true, ai: true, source: 'none' as const });

/** The rights in a PDF's /P number (ISO 32000, table 22; its bits are counted from 1). `revision`: the lock's /R. The
 *  oldest kind (2) has no bits of its own for filling and assembling. Bit 2 (certificate files only) allows everything.
 *  There is none for AI: it follows copying. */
export function rightsFromP(p: number, revision = 3): Rights {
  const bit = (n: number) => (p & (1 << (n - 1))) !== 0;
  if (bit(2)) return { ...FULL, source: 'pdf' };
  const own = revision >= 3;
  return { print: bit(3), copy: bit(5), edit: bit(4), annotate: bit(6), fill: bit(6) || (own && bit(9)), assemble: bit(4) || (own && bit(11)), ai: bit(5), ...(own && bit(3) && !bit(12) ? { lowPrint: true as const } : {}), source: 'pdf' };
}

const kept = new Map<string, Rights>();
export function setRights(docId: string, rights: Rights) { kept.set(docId, { ...rights }); }
export const rightsOf = (docId: string): Readonly<Rights> => kept.get(docId) ?? FULL;
const over = (r: Readonly<Rights>) => r.until !== undefined && Date.now() >= r.until;
export const may = (docId: string, what: What): boolean => { const r = rightsOf(docId); return r[what] && !over(r); };
/** Whether something is not allowed with it. */
export const limited = (r: Readonly<Rights>) => r.source !== 'none' && !(r.print && !r.lowPrint && r.copy && r.edit && r.annotate && r.fill && r.assemble);
export function forgetRights(docId: string) { kept.delete(docId); }
/** The person showed they may do everything (the owner's password). The window is redrawn by whoever asked. */
export function raise(docId: string) { kept.set(docId, { ...FULL }); }

/** Why something is not done, in words for the person. */
export function refused(what: What, rights: Readonly<Rights> = FULL): string {
  if (over(rights)) return t('The time this file could be used is over.');
  switch (what) {
    case 'print': return t('The author of this PDF does not allow printing it.');
    case 'copy': return t('The author of this PDF does not allow copying its text or pictures.');
    case 'ai': return t('The author of this PDF does not allow AI assistants to read it.');
    case 'annotate': return t('The author of this PDF does not allow comments or marks on it.');
    case 'fill': return t('The author of this PDF does not allow filling it in.');
    case 'assemble': return t('The author of this PDF does not allow adding, removing or turning its pages.');
    default: return t('The author of this PDF does not allow changing it.');
  }
}

/* what each kind of change is (Operation.kind); one not named here is editing */
const KINDS: Record<string, What> = {
  'fill-form': 'fill', 'form-data': 'fill', sign: 'fill',
  mark: 'annotate', 'remove-annots': 'annotate',
  rotate: 'assemble', 'delete-pages': 'assemble', reorder: 'assemble', merge: 'assemble', 'add-blank': 'assemble', 'insert-blank': 'assemble', bookmarks: 'assemble',
};
export const needOf = (op: { kind: string; needs?: What }): What => op.needs ?? (Object.hasOwn(KINDS, op.kind) ? KINDS[op.kind] : 'edit');
