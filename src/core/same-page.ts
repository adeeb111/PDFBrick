// Which pages of a changed file are, object for object, the pages they were (PB-A01): everything a page is drawn from
// (its boxes, turn, content, fonts, pictures, transparency, notes and form fields) is followed in both files and
// compared, byte for byte. Object numbers and what only points back at the page tree do not count. A page that is not
// the same is not wrong: it is one that has to be drawn to know.
import { PDFDocument, PDFRef, PDFDict, PDFArray, PDFStream, PDFRawStream, PDFName, type PDFObject } from 'pdf-lib';

const N = (s: string) => PDFName.of(s);
const INHERITED = ['Resources', 'MediaBox', 'CropBox', 'Rotate'].map(N);
const OWN = ['Contents', 'Annots', 'Group', 'BleedBox', 'TrimBox', 'ArtBox', 'UserUnit', 'VP'].map(N);
/* (a stream's length is seen in its bytes; the structure tree and an app's private data draw nothing) */
const SKIP = new Set(['Length', 'StructParent', 'StructParents', 'PieceInfo', 'LastModified', 'Metadata']);
/* both files are read whole to compare them: past this the memory is better left to drawing */
const MAX_BYTES = 200 * 1024 * 1024;

const sameBytes = (a: Uint8Array, b: Uint8Array) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};
const contents = (s: PDFStream) => (s instanceof PDFRawStream ? s.contents : s.getContents());

/** Of `pairs` ([old page, new page]), those not proven to be the same page. All of them when the files cannot be read
 *  this way (locked, damaged, or too large). */
export async function notProven(before: Uint8Array, after: Uint8Array, pairs: [number, number][]): Promise<[number, number][]> {
  if (before.length + after.length > MAX_BYTES) return pairs;
  let a: PDFDocument, b: PDFDocument;
  try { a = await PDFDocument.load(before, { updateMetadata: false }); b = await PDFDocument.load(after, { updateMetadata: false }); } catch { return pairs; }
  const A = a.getPages(), B = b.getPages();
  const pagesA = new Set<PDFObject>(A.map(p => p.node)), pagesB = new Set<PDFObject>(B.map(p => p.node));
  /* objects found the same (old number > new number): shared fonts and pictures are compared once. A pair is taken as
     the same while it is being compared, so a loop ends; what a page that failed took for granted is taken back */
  const known = new Set<string>();
  const same = (x0: PDFObject | undefined, y0: PDFObject | undefined, took: string[]): boolean => {
    /* (a list of work, not calls within calls: a file can nest its objects deeper than calls can go) */
    const work: [PDFObject | undefined, PDFObject | undefined][] = [[x0, y0]];
    while (work.length) {
      let [x, y] = work.pop()!;
      if (x instanceof PDFRef && y instanceof PDFRef) {
        const k = `${x}>${y}`;
        if (known.has(k)) continue;
        known.add(k); took.push(k);
      }
      if (x instanceof PDFRef) x = a.context.lookup(x);
      if (y instanceof PDFRef) y = b.context.lookup(y);
      if (x === undefined || y === undefined) { if (x !== y) return false; continue; }
      /* (a link or a note that points at a page) */
      if (pagesA.has(x) || pagesB.has(y)) { if (!(pagesA.has(x) && pagesB.has(y))) return false; continue; }
      if (x instanceof PDFStream) {
        if (!(y instanceof PDFStream) || !sameBytes(contents(x), contents(y))) return false;
        work.push([x.dict, y.dict]);
      } else if (x instanceof PDFDict) {
        if (!(y instanceof PDFDict)) return false;
        const keep = (d: PDFDict) => d.entries().filter(([k]) => !SKIP.has(k.decodeText()));
        const xs = keep(x);
        if (xs.length !== keep(y).length) return false;
        for (const [k, v] of xs) { const w = y.get(k); if (w === undefined) return false; work.push([v, w]); }
      } else if (x instanceof PDFArray) {
        if (!(y instanceof PDFArray) || x.size() !== y.size()) return false;
        for (let i = 0; i < x.size(); i++) work.push([x.get(i), y.get(i)]);
      } else if (x.toString() !== y.toString()) return false;
    }
    return true;
  };
  /* what every page is drawn with: the layers that show, and how form answers are written */
  const shared: string[] = [], form = (d: PDFDocument) => { const f = d.catalog.lookup(N('AcroForm')); return f instanceof PDFDict ? f : undefined; };
  if (!same(a.catalog.get(N('OCProperties')), b.catalog.get(N('OCProperties')), shared)
    || !['DR', 'DA', 'NeedAppearances'].every(k => same(form(a)?.get(N(k)), form(b)?.get(N(k)), shared))) return pairs;
  const out: [number, number][] = [];
  let at = Date.now();
  for (const pair of pairs) {
    const p = A[pair[0]]?.node, q = B[pair[1]]?.node, took: string[] = [];
    if (!p || !q || !INHERITED.every(k => same(p.getInheritableAttribute(k), q.getInheritableAttribute(k), took)) || !OWN.every(k => same(p.get(k), q.get(k), took))) {
      for (const k of took) known.delete(k);
      out.push(pair);
    }
    /* the window is let through now and then in a long file */
    if (Date.now() - at > 30) { await new Promise(r => setTimeout(r)); at = Date.now(); }
  }
  return out;
}
