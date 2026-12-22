// Form fields drawn into their pages, for every tool that makes a page of them (Flatten forms, pages per sheet, booklet,
// poster, the reading copy, a compiled PDF, printing). What is drawn is what a reader shows: a hidden field stays
// unseen, and a field whose stored drawing is older than its answer is drawn again first.
import { PDFDict, PDFDropdown, PDFName, PDFBool, PDFNumber, PDFOptionList, PDFRef, PDFStream, PDFTextField, type PDFDocument, type PDFField } from 'pdf-lib';
import { streamText } from './content';
import { choiceValue } from '../forms/choices';

const HIDDEN = 2, PRINT = 4, NO_VIEW = 32;
const N = PDFName.of('N'), AP = PDFName.of('AP');
/** Whether a field's box (or a comment) with these flags shows: on the screen, or on paper. A box that says nothing
 *  about printing is printed, as many programs forget to say it. */
export const showsOn = (flags: number, where: 'screen' | 'paper') => !(flags & HIDDEN) && (!(flags & NO_VIEW) || (where === 'paper' && !!(flags & PRINT)));
const flagsOf = (d: PDFDict) => { const f = d.lookup(PDFName.of('F')); return f instanceof PDFNumber ? f.asNumber() : 0; };
const letters = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '');

/** The words a field's stored drawing shows, as far as they can be read from it. */
function drawn(doc: PDFDocument, w: PDFDict): string {
  const ap = w.lookup(AP), n = ap instanceof PDFDict ? ap.lookup(N) : undefined;
  if (!(n instanceof PDFStream)) return '';
  let out = '';
  for (const m of streamText(doc, n).matchAll(/\(((?:\\[\s\S]|[^\\()])*)\)|<([0-9A-Fa-f\s]+)>/g))
    out += m[2] !== undefined ? (m[2].replace(/\s/g, '').match(/../g) ?? []).map(h => String.fromCharCode(parseInt(h, 16))).join('') : m[1].replace(/\\([0-7]{1,3})|\\([\s\S])/g, (_w, o, c) => (o ? String.fromCharCode(parseInt(o, 8)) : c));
  return out;
}
const answer = (f: PDFField): string | null => {
  try { return f instanceof PDFTextField ? f.getText() ?? '' : f instanceof PDFDropdown || f instanceof PDFOptionList ? choiceValue(f).replace(/\n/g, '') : null; } catch { return null; /* rich text: as it is drawn */ }
};

/** Draws again the fields with no drawing, and in a form that asks readers to draw its answers (NeedAppearances) those
 *  whose drawing says something else, and a password drawn in clear. Returns the names of fields no font here can write. */
export async function refreshFields(doc: PDFDocument): Promise<string[]> {
  let form; try { form = doc.getForm(); if (!form.getFields().length) return []; } catch { return []; }
  const asks = form.acroForm.dict.lookup(PDFName.of('NeedAppearances')) === PDFBool.True;
  const stale = form.getFields().filter(f => {
    try { if (f.needsAppearancesUpdate()) return true; } catch { return false; }
    /* a password is drawn as stars, whatever the form asks: letters in its drawing are the password */
    const v = f instanceof PDFTextField && f.isPassword() ? '' : asks ? answer(f) : null;
    /* (1000 shown as $1,000.00 by the form's own format is the same answer) */
    return v !== null && !f.acroField.getWidgets().every(w => { const d = letters(drawn(doc, w.dict)), a = letters(v); return a ? d.includes(a) : !d; });
  });
  if (!stale.length) return [];
  const { drawFields } = await import('./pages-tools');
  return drawFields(doc, stale, false);
}

/** Every field becomes part of its page. `keep`: fields left as they are. Throws when the form cannot be read. */
export function flattenFields(doc: PDFDocument, where: 'screen' | 'paper', keep: string[] = []) {
  const form = doc.getForm(), fields = form.getFields(); if (!fields.length) return;
  const held = fields.filter(f => keep.includes(f.getName()));
  let none: PDFRef | undefined;
  const empty = () => (none ??= doc.context.register(doc.context.stream('', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 1, 1] })));
  for (const f of fields) if (!held.includes(f)) for (const w of f.acroField.getWidgets()) {
    const ap = w.dict.lookup(AP), n = ap instanceof PDFDict ? ap.lookup(N) : undefined, states = n instanceof PDFDict && !(n instanceof PDFStream);
    if (n && showsOn(flagsOf(w.dict), where)) continue;
    /* a box that does not show, or has nothing to show, is drawn as nothing (a tick box: in each of its states) */
    const to = states ? doc.context.obj({}) : undefined;
    if (to) for (const k of [...(n as PDFDict).keys(), PDFName.of('Off')]) to.set(k, empty());
    w.dict.set(AP, doc.context.obj({ N: to ?? empty() }));
  }
  if (!held.length) { form.flatten({ updateFieldAppearances: false }); return; }
  /* (pdf-lib flattens the form whole: the fields kept step aside meanwhile) */
  const all = form.getFields.bind(form);
  form.getFields = () => all().filter(f => !keep.includes(f.getName()));
  try { form.flatten({ updateFieldAppearances: false }); } finally { form.getFields = all; }
}
