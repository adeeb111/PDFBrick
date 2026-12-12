// What a redacted page stops drawing (the original of a picture blacked out for it, a font only the removed words were
// set in, all a page made a picture drew) can still be listed in a resources dictionary it inherited from the page tree
// or shares with other pages, or under a second name, and would then stay in the saved file. Each such thing that no
// page draws any more is taken out of every resources list that names it, so the save drops it.
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFRef, PDFStream, PDFRawStream } from 'pdf-lib';
import { tokens } from '../core/content';
import { decodeWhole, plainContents } from '../inspect/stream';

/** The resources list each operator names from. */
const CATS: Record<string, string> = { Do: 'XObject', Tf: 'Font', scn: 'Pattern', SCN: 'Pattern', gs: 'ExtGState', sh: 'Shading' };
const LISTS = [...new Set(Object.values(CATS))];

/** What a resources list names: an object of its own (by its reference), or a dictionary written in the list itself
 *  (a font or graphics state many producers write so). */
export type Named = PDFRef | PDFDict;

/** Each object drawn through a resources list, with the pages that draw it (-1: the form's resources): through their content, reused drawings,
 *  patterns, soft masks, Type 3 fonts and every look of their comments (but those never shown) and fields. Content that cannot be read counts
 *  as drawing everything its resources list. */
export function namedBy(doc: PDFDocument): Map<Named, Set<number>> {
  const out = new Map<Named, Set<number>>(), seen = new Map<unknown, Set<unknown>>();
  const look = (o: unknown) => (o instanceof PDFRef ? doc.context.lookup(o) : o);
  const dict = (o: unknown) => { const v = look(o); return v instanceof PDFDict ? v : v instanceof PDFStream ? v.dict : undefined; };
  const note = (r: unknown, i: number) => { if (r instanceof PDFRef || r instanceof PDFDict) { const s = out.get(r) ?? new Set<number>(); s.add(i); out.set(r, s); } };
  const text = (o: unknown): string | null => {
    const v = look(o);
    if (v instanceof PDFArray) { const parts = v.asArray().map(text); return parts.some(p => p === null) ? null : parts.join('\n'); }
    if (v instanceof PDFRawStream) { try { return new TextDecoder('latin1').decode(decodeWhole(v)); } catch { return null; } }
    if (v instanceof PDFStream) { try { return new TextDecoder('latin1').decode(plainContents(v)); } catch { return null; } }
    return '';
  };
  const visit = (src: unknown, res: PDFDict | undefined, i: number, depth: number) => {
    if (depth > 24 || src === undefined) return;
    const key = src instanceof PDFRef ? doc.context.lookup(src) : src, done = seen.get(key) ?? new Set<unknown>();
    if (done.has(res)) return;
    done.add(res); seen.set(key, done);
    const s = text(src);
    if (s === null) { for (const c of LISTS) for (const [, v] of dict(res?.get(PDFName.of(c)))?.entries() ?? []) uses(c, v, res, i, depth); return; }
    let last = '';
    for (const tk of tokens(s)) {
      if (tk.t === 'name') { last = tk.v; continue; }
      if (tk.t !== 'op') continue;
      const c = CATS[tk.v];
      if (c && last) uses(c, dict(res?.get(PDFName.of(c)))?.get(PDFName.of(last)), res, i, depth);
      last = '';
    }
  };
  const uses = (c: string, v: unknown, res: PDFDict | undefined, i: number, depth: number) => {
    note(v, i);
    const o = look(v), own = (d: PDFDict) => dict(d.get(PDFName.of('Resources'))) ?? res;
    if (o instanceof PDFStream && (c === 'Pattern' || (c === 'XObject' && o.dict.get(PDFName.of('Subtype'))?.toString() === '/Form'))) visit(o, own(o.dict), i, depth + 1);
    else if (c === 'Font' && o instanceof PDFDict && o.get(PDFName.of('Subtype'))?.toString() === '/Type3') for (const [, p] of dict(o.get(PDFName.of('CharProcs')))?.entries() ?? []) visit(p, own(o), i, depth + 1);
    else if (c === 'ExtGState' && o instanceof PDFDict) {
      const g = dict(o.get(PDFName.of('SMask')))?.get(PDFName.of('G')), gs = look(g);
      if (gs instanceof PDFStream) { note(g, i); visit(gs, own(gs.dict), i, depth + 1); }
      const f = look(o.get(PDFName.of('Font')));
      if (f instanceof PDFArray) note(f.get(0), i);
    }
  };
  /* (a comment never shown, nor printed: hidden, or kept off the screen and not printed. A form field's box counts
     even then, as the form's script may show it) */
  const hidden = (d: PDFDict | undefined) => {
    const f = look(d?.get(PDFName.of('F'))), n = f instanceof PDFNumber ? f.asNumber() : 0;
    return d?.get(PDFName.of('Subtype'))?.toString() !== '/Widget' && ((n & 2) !== 0 || ((n & 32) !== 0 && (n & 4) === 0));
  };
  doc.getPages().forEach((p, i) => {
    const res = p.node.Resources();
    visit(p.node.get(PDFName.of('Contents')), res, i, 0);
    const annots = look(p.node.get(PDFName.of('Annots')));
    if (annots instanceof PDFArray) for (const a of annots.asArray()) for (const [, v] of (hidden(dict(a)) ? [] : dict(dict(a)?.get(PDFName.of('AP')))?.entries()) ?? []) {
      const l = look(v), states = l instanceof PDFStream ? [v] : l instanceof PDFDict ? l.entries().map(([, x]) => x) : [];
      for (const s of states) { const st = look(s); if (st instanceof PDFStream) visit(st, dict(st.dict.get(PDFName.of('Resources'))) ?? res, i, 1); }
    }
  });
  /* (what the form's own resources list, for drawing its fields again, counts as drawn) */
  const dr = dict(dict(doc.catalog.get(PDFName.of('AcroForm')))?.get(PDFName.of('DR')));
  for (const c of LISTS) for (const [, v] of dict(dr?.get(PDFName.of(c)))?.entries() ?? []) note(v, -1);
  return out;
}

/** Takes the objects in `gone` that no page draws any more out of every resources list (a page's, the page tree's, a
 *  reused drawing's, a pattern's), so the save drops them. Returns how many it took out. */
export function dropOrphans(doc: PDFDocument, gone: Set<Named>): number {
  if (!gone.size) return 0;
  const drawn = namedBy(doc), out = new Set([...gone].filter(r => !drawn.has(r)));
  /* (a dictionary written in a list is written again wherever the list is: a page that took its resources from the page
     tree saves its own copy of them. The copies read the same, so one that no page draws goes with the one let go) */
  const like = new Set([...gone].filter(r => r instanceof PDFDict).map(d => d.toString()));
  if (!out.size && !like.size) return 0;
  let n = 0;
  const look = (o: unknown) => (o instanceof PDFRef ? doc.context.lookup(o) : o);
  for (const [, o] of [...doc.context.enumerateIndirectObjects()]) {
    const d = o instanceof PDFDict ? o : o instanceof PDFStream ? o.dict : undefined;
    if (!d) continue;
    const res = look(d.get(PDFName.of('Resources')));
    for (const holder of [d, res instanceof PDFDict ? res : undefined]) for (const c of LISTS) {
      const list = look(holder?.get(PDFName.of(c)));
      if (list instanceof PDFDict) for (const [k, v] of list.entries()) if (v instanceof PDFRef ? out.has(v) : v instanceof PDFDict && !drawn.has(v) && (out.has(v) || like.has(v.toString()))) { list.delete(k); n++; }
    }
  }
  return n;
}

/** Whether two streams hold the same bytes. */
export const sameBytes = (a: Uint8Array, b: Uint8Array) => { if (a.length !== b.length) return false; for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return false; return true; };

/** The pictures in the file whose stored bytes are one of `originals` (a picture blacked out, or a copy of it made for
 *  a page). */
export function picturesLike(doc: PDFDocument, originals: Uint8Array[]): PDFRef[] {
  if (!originals.length) return [];
  const out: PDFRef[] = [];
  for (const [ref, o] of doc.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype'))?.toString() === '/Image' && originals.some(b => sameBytes(b, o.contents))) out.push(ref);
  return out;
}
