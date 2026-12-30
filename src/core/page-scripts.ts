// Pages copied into a new file (merge, extract, split, mix, divide, a project's PDF) lose the two kinds of script a
// copied page can carry: the action a page runs when it is opened (fires with no click) and a link that runs
// JavaScript, with the scripts either runs when it is closed, entered or left. A form field's own scripts go with the
// form. Everything else on the page is kept; Secure Export removes the rest.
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

/** Takes the actions that run JavaScript out of a list of them (/AA). Returns how many. */
function dropRuns(d: PDFDict, open: boolean): number {
  const AA = PDFName.of('AA'), aa = d.lookup(AA); let n = 0;
  if (!(aa instanceof PDFDict)) return 0;
  for (const k of aa.keys()) if ((open && k === PDFName.of('O')) || runsScript(aa.lookup(k))) { aa.delete(k); n++; }
  if (n && !aa.keys().length) d.delete(AA);
  return n;
}

/** Takes the page-open action off each page, and the action off each link that runs JavaScript. Returns how many. */
export function dropPageScripts(pages: PDFPage[]): number {
  let n = 0;
  const A = PDFName.of('A');
  for (const p of pages) {
    n += dropRuns(p.node, true);
    const annots = p.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    for (let k = 0; k < annots.size(); k++) {
      const a = annots.lookup(k);
      if (!(a instanceof PDFDict) || a.get(PDFName.of('Subtype'))?.toString() === '/Widget') continue;
      n += dropRuns(a, false);
      if (runsScript(a.lookup(A))) { a.delete(A); n++; }
    }
  }
  return n;
}
