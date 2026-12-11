// Pages copied into a new file (merge, extract, split, mix, divide, a project's PDF) lose the two kinds of script a
// copied page can carry: the action a page runs when it is opened (fires with no click) and a link that runs
// JavaScript. Everything else on the page is kept; Secure Export removes the rest.
import { PDFArray, PDFDict, PDFName, type PDFPage } from 'pdf-lib';

const S = PDFName.of('S'), NEXT = PDFName.of('Next');

/** Whether an action, or any action it runs after itself, is JavaScript. */
function runsScript(a: unknown, depth = 0): boolean {
  if (depth > 20) return true;
  if (a instanceof PDFArray) return a.asArray().some((_, k) => runsScript(a.lookup(k), depth + 1));
  if (!(a instanceof PDFDict)) return false;
  if (a.get(S)?.toString() === '/JavaScript' || a.has(PDFName.of('JS'))) return true;
  return runsScript(a.lookup(NEXT), depth + 1);
}

/** Takes the page-open action off each page, and the action off each link that runs JavaScript. Returns how many. */
export function dropPageScripts(pages: PDFPage[]): number {
  let n = 0;
  const AA = PDFName.of('AA'), A = PDFName.of('A');
  for (const p of pages) {
    const aa = p.node.lookup(AA);
    if (aa instanceof PDFDict && aa.has(PDFName.of('O'))) {
      aa.delete(PDFName.of('O')); n++;
      if (!aa.keys().length) p.node.delete(AA);
    }
    const annots = p.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    for (let k = 0; k < annots.size(); k++) {
      const a = annots.lookup(k);
      if (!(a instanceof PDFDict) || a.get(PDFName.of('Subtype'))?.toString() !== '/Link') continue;
      if (runsScript(a.lookup(A))) { a.delete(A); n++; }
    }
  }
  return n;
}
