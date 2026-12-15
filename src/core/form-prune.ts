// Takes form fields out of the form once their boxes are gone from the pages (a page made a picture, boxes drawn into
// the page for printing), so the form does not list fields that have nothing left to show or fill in.
import { PDFDocument, PDFName, PDFArray, PDFDict, type PDFObject } from 'pdf-lib';

/** `widgets`: field boxes (Widget annotations, or references to them) taken off their pages. Each is taken out of its
 *  field's Kids (or out of the form's Fields when the box is the field itself); a field left with no boxes goes too,
 *  up through its parents. Calculation-order entries for fields that went, or that point at nothing, are dropped, and
 *  a form left with no fields is removed (one kept by an XFA part stays). Returns how many entries were taken out. */
export function dropWidgets(doc: PDFDocument, widgets: Iterable<PDFObject | undefined>): number {
  const ctx = doc.context, acro = doc.catalog.lookup(PDFName.of('AcroForm'));
  if (!(acro instanceof PDFDict)) return 0;
  const fields = acro.lookup(PDFName.of('Fields')), gone = new Set<PDFDict>();
  const detach = (node: PDFDict, depth: number) => {
    if (gone.has(node) || depth > 30) return;
    gone.add(node);
    const parent = node.lookup(PDFName.of('Parent')), list = parent instanceof PDFDict ? parent.lookup(PDFName.of('Kids')) : fields;
    if (!(list instanceof PDFArray)) return;
    for (let i = list.size() - 1; i >= 0; i--) if (list.lookup(i) === node) list.remove(i);
    /* a parent field with no kids left has nothing to show either */
    if (parent instanceof PDFDict && list.size() === 0) detach(parent, depth + 1);
  };
  for (const w of widgets) {
    const a = w === undefined ? undefined : ctx.lookup(w);
    if (a instanceof PDFDict && a.get(PDFName.of('Subtype'))?.toString() === '/Widget') detach(a, 0);
  }
  const co = acro.lookup(PDFName.of('CO'));
  if (co instanceof PDFArray) {
    for (let i = co.size() - 1; i >= 0; i--) { const f = co.lookup(i); if (!(f instanceof PDFDict) || gone.has(f)) co.remove(i); }
    if (!co.size()) acro.delete(PDFName.of('CO'));
  }
  if (fields instanceof PDFArray && !fields.size() && !acro.get(PDFName.of('XFA'))) doc.catalog.delete(PDFName.of('AcroForm'));
  return gone.size;
}
