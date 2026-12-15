/* The trees Inspect ▸ Structure shows besides the objects themselves: bookmarks by title, tags by kind (with the words
   a picture is described by), and the page tree as the file nests it. Read only, and each kept to a limit: a crafted
   file can point back at itself or hold millions. */
import { PDFDocument, PDFDict, PDFArray, PDFName, PDFRef, PDFString, PDFHexString, PDFNumber, type PDFObject } from 'pdf-lib';

export interface TreeNode { label: string; ref?: PDFRef; kids: TreeNode[]; /** a page: its number from 0 */ page?: number }
export interface Tree { nodes: TreeNode[]; /** there were more than the limit */ more: boolean }

const DEEP = 60;
const str = (o: PDFObject | undefined) => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : '');
const short = (s: string) => (s.length > 80 ? `${s.slice(0, 80)}…` : s);

/** The bookmarks, by title. */
export function outlineTree(doc: PDFDocument, max = 500): Tree {
  const root = doc.catalog.lookup(PDFName.of('Outlines')), seen = new Set<PDFDict>();
  let n = 0, more = false;
  const list = (first: PDFObject | undefined, depth: number): TreeNode[] => {
    const out: TreeNode[] = [];
    for (let at = first; at;) {
      const d = at instanceof PDFRef ? doc.context.lookup(at) : at;
      if (!(d instanceof PDFDict) || seen.has(d)) break;
      if (n >= max || depth > DEEP) { more = true; break; }
      seen.add(d); n++;
      out.push({ label: short(str(d.lookup(PDFName.of('Title')))) || '?', ref: at instanceof PDFRef ? at : undefined, kids: list(d.get(PDFName.of('First')), depth + 1) });
      at = d.get(PDFName.of('Next'));
    }
    return out;
  };
  return { nodes: root instanceof PDFDict ? list(root.get(PDFName.of('First')), 0) : [], more };
}

/** The tags: each element's kind (what the file's role map says it stands for), its title and its description. */
export function tagTree(doc: PDFDocument, max = 1000): Tree {
  const root = doc.catalog.lookup(PDFName.of('StructTreeRoot')), seen = new Set<PDFDict>();
  const roles = root instanceof PDFDict ? root.lookup(PDFName.of('RoleMap')) : undefined;
  let n = 0, more = false;
  const list = (k: PDFObject | undefined, depth: number): TreeNode[] => {
    const v = k instanceof PDFRef ? doc.context.lookup(k) : k, items = v instanceof PDFArray ? v.asArray() : k ? [k] : [], out: TreeNode[] = [];
    for (const it of items) {
      const d = it instanceof PDFRef ? doc.context.lookup(it) : it, s = d instanceof PDFDict ? d.lookup(PDFName.of('S')) : undefined;
      /* (a number or a reference to marked content is the page's own text, not an element) */
      if (!(d instanceof PDFDict) || !(s instanceof PDFName) || seen.has(d)) continue;
      if (n >= max || depth > DEEP) { more = true; break; }
      seen.add(d); n++;
      const kind = s.decodeText(), std = roles instanceof PDFDict ? roles.lookup(PDFName.of(kind)) : undefined;
      const says = [str(d.lookup(PDFName.of('T'))), str(d.lookup(PDFName.of('Alt')))].filter(Boolean).map(short);
      out.push({ label: `${kind}${std instanceof PDFName && std !== s ? ` (${std.decodeText()})` : ''}${says.length ? `: ${says.join(' · ')}` : ''}`, ref: it instanceof PDFRef ? it : undefined, kids: list(d.get(PDFName.of('K')), depth + 1) });
    }
    return out;
  };
  return { nodes: root instanceof PDFDict ? list(root.get(PDFName.of('K')), 0) : [], more };
}

/** The page tree as the file nests it: its groups, and in them the pages by number. `label(n)` names a group of n. */
export function pageTree(doc: PDFDocument, label: (n: number) => string, max = 200): Tree {
  const root = doc.catalog.get(PDFName.of('Pages')), seen = new Set<PDFDict>();
  let page = 0, more = false;
  const list = (d: PDFDict, depth: number): TreeNode[] => {
    const kids = d.lookup(PDFName.of('Kids')), out: TreeNode[] = [];
    if (!(kids instanceof PDFArray)) return out;
    for (const it of kids.asArray()) {
      const k = it instanceof PDFRef ? doc.context.lookup(it) : it;
      if (!(k instanceof PDFDict) || seen.has(k)) continue;
      if (page >= max || depth > DEEP) { more = true; break; }
      seen.add(k);
      const ref = it instanceof PDFRef ? it : undefined;
      if (k.lookup(PDFName.of('Kids')) instanceof PDFArray) { const c = k.lookup(PDFName.of('Count')); out.push({ label: label(c instanceof PDFNumber ? c.asNumber() : 0), ref, kids: list(k, depth + 1) }); }
      else out.push({ label: '', ref, kids: [], page: page++ });
    }
    return out;
  };
  const top = root instanceof PDFRef ? doc.context.lookup(root) : root;
  return { nodes: top instanceof PDFDict ? list(top, 0) : [], more };
}
