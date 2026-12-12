/* Why a PDF is as big as it is: its bytes by kind (pictures, fonts, page content, drawings kept as forms, attached
   files, page thumbnails, metadata, earlier saves, objects nothing uses), and its biggest pictures and fonts. Read
   only; the fixes are the ordinary tools (Compress, cleaning out what is unused). */
import { PDFDocument, PDFDict, PDFArray, PDFName, PDFRef, PDFStream, PDFRawStream, PDFNumber, PDFString, PDFHexString, type PDFObject } from 'pdf-lib';
import { scanFile } from './structure-scan';
import { drawnOf } from './preflight';
import { shrinkable, saving } from '../core/shrinkable';

export type Kind = 'pictures' | 'fonts' | 'content' | 'forms' | 'attachments' | 'thumbnails' | 'metadata' | 'earlier' | 'unused' | 'other';
export interface Picture { ref: string; w: number; h: number; bytes: number; filter: string; pages: number[]; /** about what Compress would save on it */ saves: number }
export interface Font { name: string; bytes: number; subset: boolean }
export interface SizeReport { /** locked with a password: it can be measured, not changed */ locked: boolean; /** some page content was too large to follow: a picture's pages may be more */ partly: boolean; total: number; parts: Record<Kind, number>; pictures: Picture[]; fonts: Font[]; attachments: { name: string; bytes: number }[] }

const num = (o: PDFObject | undefined) => (o instanceof PDFNumber ? o.asNumber() : 0);
/* an object's size in the file, near enough: a stream's content and its dictionary, or the object as written */
const sizeOf = (o: PDFObject) => (o instanceof PDFRawStream ? o.contents.length + o.dict.toString().length + 30 : o.toString().length + 20);

export async function sizeOfFile(bytes: Uint8Array): Promise<SizeReport> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true, throwOnInvalidObject: false });
  const ctx = doc.context, kind = new Map<string, Kind>(), parts = Object.fromEntries((['pictures', 'fonts', 'content', 'forms', 'attachments', 'thumbnails', 'metadata', 'earlier', 'unused', 'other'] as Kind[]).map(k => [k, 0])) as Record<Kind, number>;
  const look = (o: PDFObject | undefined) => (o instanceof PDFRef ? ctx.lookup(o) : o);
  const mark = (o: PDFObject | undefined, k: Kind) => { if (o instanceof PDFRef && !kind.has(o.toString())) kind.set(o.toString(), k); };

  /* reachable from the trailer: everything else is unused */
  const seen = new Set<string>(), stack: PDFObject[] = [], specs = new Set<PDFDict>();
  for (const r of [ctx.trailerInfo.Root, ctx.trailerInfo.Info, ctx.trailerInfo.Encrypt]) if (r) stack.push(r as PDFObject);
  while (stack.length) {
    const o = stack.pop()!;
    if (o instanceof PDFRef) { const k = o.toString(); if (seen.has(k)) continue; seen.add(k); const v = ctx.lookup(o); if (v) stack.push(v); }
    else if (o instanceof PDFDict) { if (look(o.get(PDFName.of('EF'))) instanceof PDFDict) specs.add(o); for (const [, v] of o.entries()) stack.push(v); }
    else if (o instanceof PDFArray) for (const v of o.asArray()) stack.push(v);
    else if (o instanceof PDFStream) for (const [, v] of o.dict.entries()) stack.push(v);
  }

  /* what each page uses: its content, thumbnails; the pages each picture is drawn on, followed through the content */
  let onPages = new Map<string, Set<number>>(), partly = false;
  try { if (!doc.isEncrypted) { const d = await drawnOf(doc); onPages = d.pictures; partly = !!d.cut; } } catch { /* pages left out */ }
  const masks = new Set<string>(), thumbs = new Set<string>();
  doc.getPages().forEach((p, i) => {
    const c = p.node.get(PDFName.of('Contents'));
    if (c instanceof PDFRef) mark(c, 'content'); else if (c instanceof PDFArray) for (const x of c.asArray()) mark(x, 'content');
    const th = p.node.get(PDFName.of('Thumb')); mark(th, 'thumbnails'); if (th instanceof PDFRef) { thumbs.add(th.toString()); const s = ctx.lookup(th), sm = s instanceof PDFStream ? s.dict.get(PDFName.of('SMask')) : undefined; if (sm instanceof PDFRef) { mark(sm, 'thumbnails'); thumbs.add(sm.toString()); } }
    void i;
  });
  mark(doc.catalog.get(PDFName.of('Metadata')), 'metadata');
  mark(ctx.trailerInfo.Info, 'metadata');

  const pictures: Picture[] = [], fonts: Font[] = [], attachments: SizeReport['attachments'] = [];
  for (const [ref, o] of ctx.enumerateIndirectObjects()) {
    const key = ref.toString(), d = o instanceof PDFStream ? o.dict : o instanceof PDFDict ? o : null;
    if (!d) continue;
    const type = d.get(PDFName.of('Type'))?.toString(), sub = d.get(PDFName.of('Subtype'))?.toString();
    if (o instanceof PDFStream && sub === '/Image') {
      /* (a thumbnail is counted with thumbnails, a soft mask with its picture, a picture nothing uses with unused parts) */
      if (thumbs.has(key)) continue;
      const sm0 = d.get(PDFName.of('SMask')); if (sm0 instanceof PDFRef) masks.add(sm0.toString());
      mark(ref, 'pictures');
      /* a soft mask is part of its picture */
      const sm = d.get(PDFName.of('SMask')); if (sm instanceof PDFRef) kind.set(sm.toString(), 'pictures');
      const f = d.get(PDFName.of('Filter'));
      pictures.push({ ref: key, w: num(d.get(PDFName.of('Width'))), h: num(d.get(PDFName.of('Height'))), saves: 0, bytes: sizeOf(o) + (sm instanceof PDFRef && ctx.lookup(sm) ? sizeOf(ctx.lookup(sm)!) : 0), filter: (f instanceof PDFArray ? f.asArray().map(x => x.toString()).join(' ') : f?.toString() ?? '').replace(/\//g, ''), pages: [...(onPages.get(key) ?? [])] });
      const can = o instanceof PDFRawStream ? shrinkable(d, ctx) : null;
      if (can) pictures[pictures.length - 1].saves = saving(can, (o as PDFRawStream).contents.length);
    } else if (o instanceof PDFStream && sub === '/Form') mark(ref, 'forms');
    else if (type === '/FontDescriptor') {
      const ff = d.get(PDFName.of('FontFile')) ?? d.get(PDFName.of('FontFile2')) ?? d.get(PDFName.of('FontFile3'));
      if (ff instanceof PDFRef && ctx.lookup(ff)) {
        kind.set(ff.toString(), 'fonts');
        const raw = (d.get(PDFName.of('FontName')) as PDFName | undefined)?.decodeText() ?? '';
        fonts.push({ name: raw.replace(/^[A-Z]{6}\+/, '') || '?', bytes: sizeOf(ctx.lookup(ff)!), subset: /^[A-Z]{6}\+/.test(raw) });
      }
      mark(ref, 'fonts');
    } else if (type === '/Font') mark(ref, 'fonts');
  }
  /* attached files are the ones a file description leads to. (A form's XFA parts are marked as embedded files too, but
     nothing attaches them: they are the form.) */
  for (const d of specs) {
    const ef = look(d.get(PDFName.of('EF'))) as PDFDict, files = new Set(ef.values().filter((f): f is PDFRef => f instanceof PDFRef && !!ctx.lookup(f)));
    const own = [...files].filter(f => kind.get(f.toString()) !== 'attachments');
    if (!own.length) continue;
    for (const f of own) kind.set(f.toString(), 'attachments');
    const nm = look(d.get(PDFName.of('UF')) ?? d.get(PDFName.of('F')));
    attachments.push({ name: nm instanceof PDFString || nm instanceof PDFHexString ? nm.decodeText() : '?', bytes: own.reduce((n, f) => n + sizeOf(ctx.lookup(f)!), 0) });
  }
  /* streams' sizes are as written; other objects' are estimates (packed in an object stream they take less), kept
     apart so that only the estimates give way when they pass the file's size */
  const loose = Object.fromEntries(Object.keys(parts).map(k => [k, 0])) as Record<Kind, number>;
  let scan: ReturnType<typeof scanFile> | null = null;
  try { scan = scanFile(bytes); } catch { /* the file's own bytes could not be followed */ }
  /* (what makes a file open fast over the web is reached from nothing, and is not waste) */
  const fast = (key: string, o: PDFObject) => !!scan?.hints.has(key.replace(/ R$/, '')) || (o instanceof PDFDict && !!o.get(PDFName.of('Linearized')));
  const freed = (key: string) => !!scan?.freed.has(key.replace(/ R$/, ''));
  for (const [ref, o] of ctx.enumerateIndirectObjects()) {
    const key = ref.toString(), k: Kind = freed(key) ? 'earlier' : !seen.has(key) ? (fast(key, o) ? 'other' : 'unused') : kind.get(key) ?? 'other';
    if (o instanceof PDFRawStream) parts[k] += sizeOf(o); else loose[k] += sizeOf(o);
  }
  /* earlier saves: the objects a later save replaced or deleted, still written in the file */
  try {
    const s = scan!, text = new TextDecoder('latin1').decode(bytes), newest = new Map<string, number>();
    const re = /(?:^|[\s>\]])(\d{1,10})\s+(\d{1,5})\s+obj\b/g;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const k = `${+m[1]} ${+m[2]}`, from = m.index + m[0].length, st = text.indexOf('stream', from);
      let end = text.indexOf('endobj', from);
      /* (a stream's own bytes are passed over, as the scan does: text in them that reads "5 0 obj" is no copy) */
      if (st > 0 && (end < 0 || st < end)) { const es = text.indexOf('endstream', st + 6); end = es < 0 ? -1 : text.indexOf('endobj', es); }
      if (end > 0) re.lastIndex = end + 6;
      /* (a deleted object is counted above, from the document; only earlier copies of changed ones here) */
      if (!s.replaced.has(k)) continue;
      /* every copy but the last one written, which is the one in use and counted above */
      if (end > 0) { parts.earlier += newest.get(k) ?? 0; newest.set(k, end - m.index!); }
    }
  } catch { /* the file's own bytes could not be followed: no earlier saves counted */ }
  const fixed = Object.values(parts).reduce((a, b) => a + b, 0), est = Object.values(loose).reduce((a, b) => a + b, 0);
  const k = est > 0 ? Math.min(1, Math.max(0, bytes.length - fixed) / est) : 1;
  for (const x of Object.keys(parts) as Kind[]) parts[x] += Math.floor(loose[x] * k);
  const counted = Object.values(parts).reduce((a, b) => a + b, 0);
  parts.other += Math.max(0, bytes.length - counted);
  /* (the streams themselves can pass the file's size only by rounding: the largest part gives way) */
  if (counted > bytes.length) { const big = (Object.keys(parts) as Kind[]).sort((a, b) => parts[b] - parts[a])[0]; parts[big] = Math.max(0, parts[big] - (counted - bytes.length)); }
  fonts.sort((a, b) => b.bytes - a.bytes);
  const shown = pictures.filter(p => !masks.has(p.ref) && seen.has(p.ref) && !freed(p.ref)).sort((a, b) => b.bytes - a.bytes);
  return { locked: doc.isEncrypted, partly, total: bytes.length, parts, pictures: shown, fonts, attachments };
}

/** Takes every attached file out of a document, as sizeOfFile counts them: the attached-files list, every file
 *  spec's embedded file (/EF) wherever it is, every file associated with something (/AF) on the catalog, a page, a
 *  comment, a picture or a structure element, and the paper-clip comments. Deleting /AF from the catalog and the
 *  pages only left a file associated with a comment, picture or structure element in the saved file, though the
 *  saving promised counted it. Unused objects are left for collectGarbage. */
export function dropAttachedFiles(doc: PDFDocument): void {
  const ctx = doc.context, EF = PDFName.of('EF'), AF = PDFName.of('AF');
  const names = doc.catalog.lookup(PDFName.of('Names'));
  if (names instanceof PDFDict) names.delete(PDFName.of('EmbeddedFiles'));
  for (const p of doc.getPages()) {
    const list = p.node.Annots();
    for (let i = (list?.size() ?? 0) - 1; i >= 0; i--) { const a = list!.lookup(i); if (a instanceof PDFDict && String(a.get(PDFName.of('Subtype'))) === '/FileAttachment') list!.remove(i); }
  }
  /* (every dictionary, held directly or by reference, a stream's included) */
  const clean = (o: PDFObject | undefined): void => {
    const d = o instanceof PDFStream ? o.dict : o instanceof PDFDict ? o : undefined;
    if (d) { d.delete(AF); d.delete(EF); for (const [, v] of d.entries()) clean(v); }
    else if (o instanceof PDFArray) for (const v of o.asArray()) clean(v);
  };
  for (const [, o] of ctx.enumerateIndirectObjects()) clean(o);
}
