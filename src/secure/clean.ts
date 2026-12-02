// Secure Export: a copy without the things that leak — metadata, scripts, attachments, comments,
// hidden layers, hidden text, PDFBrick's editable data, earlier versions — then checked again.
import { DATA_KEYS, ART_KEYS } from '../draw/pdf';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFRawStream, PDFStream, PDFHexString, decodePDFRawStream } from 'pdf-lib';
import { collectGarbage } from '../core/gc';

export interface CleanOptions {
  metadata: boolean; scripts: boolean; attachments: boolean; comments: boolean; layers: boolean;
  hiddenText: boolean; pdfbrick: boolean; forms: boolean;
}
export const CLEAN_DEFAULTS: CleanOptions = { metadata: true, scripts: true, attachments: true, comments: false, layers: true, hiddenText: true, pdfbrick: true, forms: false };

const latin = (b: Uint8Array) => new TextDecoder('latin1').decode(b);
const enc = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0) & 255);

/** Removes text drawn invisibly (render mode 3) and marked content of switched-off layers. `text` says whether any
 *  invisible text was removed (the report names only what was). */
function cleanStream(src: string, offNames: Set<string>, hiddenText: boolean, onDo?: OnDo): { s: string; text: boolean } {
  let s = src;
  if (offNames.size) {
    // /OC /Name BDC … EMC (nested marked content is counted)
    s = s.replace(/\/OC\s*\/([^\s/<>[\]()]+)\s*BDC/g, (m, n) => (offNames.has(n) ? `\u0000CUT${n}\u0000` : m));
    let out = '', i = 0;
    while (i < s.length) {
      const k = s.indexOf('\u0000CUT', i);
      if (k < 0) { out += s.slice(i); break; }
      out += s.slice(i, k);
      let depth = 1, j = s.indexOf('\u0000', k + 4) + 1;
      const re = /\b(BDC|BMC|EMC)\b/g; re.lastIndex = j;
      let m: RegExpExecArray | null;
      while (depth && (m = re.exec(s))) { if (m[1] === 'EMC') depth--; else depth++; j = re.lastIndex; }
      // a layer that is never closed (a damaged stream) is left in place: the rest of the page is not cut with it
      if (depth) { const end = s.indexOf('\u0000', k + 4); out += `/OC /${s.slice(k + 4, end)} BDC`; i = end + 1; continue; }
      i = j;
    }
    s = out;
  }
  if (!hiddenText) return { s, text: false };
  const t = withoutInvisibleText(s, 0, onDo);
  /* a part renamed to its copy without text is not text removed from this stream (the copy is counted) */
  return { s: t, text: onDo && t !== s ? withoutInvisibleText(s) !== s : t !== s };
}

/** Called for each `/Name Do` with the text render mode at that point; a new name returned replaces the old one. */
export type OnDo = (name: string, tr: number) => string | null;

/** Removes only the text that is drawn invisibly (render mode 3 or 7), wherever the mode was set: the mode is part of
 *  the graphics state, so it can be set before BT and is saved and restored by q and Q. Visible text in the same
 *  block stays (an earlier version dropped whole BT…ET blocks, taking visible words with it, and missed `3 Tr` set
 *  before BT and `3.0 Tr`). `startTr` is the mode the stream starts in: a reused part (form XObject) inherits the
 *  mode of the page that draws it. `onDo` sees each `/Name Do` with the mode there, and may rename it. */
export function withoutInvisibleText(src: string, startTr = 0, onDo?: OnDo): string {
  const out: string[] = [];
  let i = 0, opStart = 0, tr = startTr;
  const stack: number[] = [];
  const operands: string[] = [];
  let nameAt = 0;   /* where the last /Name operand starts */
  const ws = (c: string) => c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f' || c === '\0';
  const delim = (c: string) => ws(c) || '()<>[]{}/%'.includes(c);
  let kept = 0;   /* where the part not yet copied starts */
  while (i < src.length) {
    const c = src[i];
    if (ws(c)) { i++; continue; }
    if (c === '%') { while (i < src.length && src[i] !== '\n' && src[i] !== '\r') i++; continue; }
    const tokStart = i;
    if (c === '(') { let depth = 0; for (; i < src.length; i++) { const d = src[i]; if (d === '\\') { i++; continue; } if (d === '(') depth++; else if (d === ')' && --depth === 0) { i++; break; } } operands.push(''); }
    else if (c === '<' && src[i + 1] === '<') { i += 2; operands.push('<<'); }
    else if (c === '>' && src[i + 1] === '>') { i += 2; operands.push('>>'); }
    else if (c === '<') { const e = src.indexOf('>', i); i = e < 0 ? src.length : e + 1; operands.push(''); }
    else if (c === '[' || c === ']' || c === '{' || c === '}') { i++; operands.push(c); }
    else if (c === '/') { i++; while (i < src.length && !delim(src[i])) i++; operands.push(src.slice(tokStart, i)); nameAt = tokStart; }
    else {
      while (i < src.length && !delim(src[i])) i++;
      const w = src.slice(tokStart, i);
      if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) { operands.push(w); if (operands.length === 1) opStart = tokStart; continue; }
      // an operator
      if (operands.length === 0) opStart = tokStart;
      if (w === 'BI') {   /* inline image: skip to EI standing on its own, never reading the picture as operators */
        const m = /\sEI(?=[\s]|$)/g; m.lastIndex = i; const r = m.exec(src); i = r ? r.index + 3 : src.length;
      } else if (w === 'q') stack.push(tr);
      else if (w === 'Q') tr = stack.pop() ?? 0;
      else if (w === 'Tr') tr = Math.round(Number(operands[operands.length - 1] ?? 0));
      else if (w === 'Do' && onDo && operands[operands.length - 1]?.startsWith('/')) {
        const name = operands[operands.length - 1], renamed = onDo(name.slice(1), tr);
        if (renamed !== null) { out.push(src.slice(kept, nameAt), `/${renamed}`); kept = nameAt + name.length; }
      }
      else if ((w === 'Tj' || w === 'TJ' || w === "'" || w === '"') && (tr === 3 || tr === 7)) {
        // drop the operator and its operands; ' and " also move to the next line, which is kept as T*
        out.push(src.slice(kept, opStart));
        out.push(w === "'" || w === '"' ? ' T* ' : ' ');
        kept = i;
      }
      operands.length = 0; opStart = i;
      continue;
    }
    if (operands.length === 1) opStart = tokStart;
  }
  out.push(src.slice(kept));
  return out.join('');
}

const RISKY = new Set(['/JavaScript', '/Launch', '/SubmitForm', '/ImportData', '/GoToE', '/GoToR', '/Movie', '/Sound', '/RichMediaExecute', '/Rendition']);

export async function secureClean(bytes: Uint8Array, o: CleanOptions, flattenForms?: (b: Uint8Array) => Promise<Uint8Array>): Promise<{ out: Uint8Array; removed: string[] }> {
  let input = bytes;
  const removed: string[] = [];
  if (o.forms && flattenForms) { input = await flattenForms(bytes); removed.push('Form fields flattened into the pages'); }
  const doc = await PDFDocument.load(input, { updateMetadata: false });
  const ctx = doc.context, cat = doc.catalog;
  const drop = (d: PDFDict, key: string, what: string) => { if (d.get(PDFName.of(key))) { d.delete(PDFName.of(key)); removed.push(what); } };

  if (o.metadata) {
    if (ctx.trailerInfo.Info) { ctx.trailerInfo.Info = ctx.register(ctx.obj({})); removed.push('Document properties (title, author, programs, dates)'); }
    drop(cat, 'Metadata', 'XMP metadata (including edit history)');
    drop(cat, 'PieceInfo', 'Private application data');
    // and from every other object: pictures and reused parts carry their own XMP (camera owner, author) and private
    // application data too
    let parts = 0;
    for (const [, obj] of ctx.enumerateIndirectObjects()) {
      const d = obj instanceof PDFDict ? obj : obj instanceof PDFStream ? obj.dict : null;
      if (!d || d === cat) continue;
      let hit = false;
      for (const k of ['Metadata', 'PieceInfo']) if (d.get(PDFName.of(k))) { d.delete(PDFName.of(k)); hit = true; }
      if (hit && !(d.get(PDFName.of('Type'))?.toString() === '/Page')) parts++;
    }
    if (parts) removed.push(`Metadata or private data in ${parts} picture${parts === 1 ? '' : 's'} or other part${parts === 1 ? '' : 's'}`);
  }
  if (o.scripts) {
    let n = 0;
    drop(cat, 'OpenAction', 'Action that runs on opening'); drop(cat, 'AA', 'Document event actions');
    const names = cat.lookup(PDFName.of('Names'));
    if (names instanceof PDFDict && names.get(PDFName.of('JavaScript'))) { names.delete(PDFName.of('JavaScript')); n++; }
    for (const [, obj] of ctx.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFDict)) continue;
      const a = obj.lookup(PDFName.of('A'));
      const S = a instanceof PDFDict ? a.get(PDFName.of('S'))?.toString() ?? '' : '';
      // actions that run code, open other files (embedded or on disk), play media or send data; a link to a
      // javascript: address counts as code
      const uri = a instanceof PDFDict ? a.lookup(PDFName.of('URI'))?.toString() ?? '' : '';
      if (a instanceof PDFDict && (RISKY.has(S) || (S === '/URI' && /^\(?\s*javascript:/i.test(uri.replace(/^<|>$/g, ''))))) { obj.delete(PDFName.of('A')); n++; }
      if (obj.get(PDFName.of('AA'))) { obj.delete(PDFName.of('AA')); n++; }
      if (obj.get(PDFName.of('JS'))) { obj.delete(PDFName.of('JS')); n++; }
    }
    // XFA forms carry their own scripts
    const af = cat.lookup(PDFName.of('AcroForm'));
    if (af instanceof PDFDict && af.get(PDFName.of('XFA'))) { af.delete(PDFName.of('XFA')); n++; }
    if (n) removed.push(`${n} script, launch or media action${n === 1 ? '' : 's'}`);
  }
  if (o.attachments) {
    const names = cat.lookup(PDFName.of('Names'));
    if (names instanceof PDFDict) drop(names, 'EmbeddedFiles', 'Attached files');
    drop(cat, 'AF', 'Associated files');
  }
  // annotations: comments go when asked; file attachments always go with attachments
  let annRemoved = 0;
  for (const p of doc.getPages()) {
    const annots = p.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    for (let i = annots.size() - 1; i >= 0; i--) {
      const a = annots.lookup(i);
      const st = a instanceof PDFDict ? a.get(PDFName.of('Subtype'))?.toString() : '';
      const isComment = st && !['/Link', '/Widget'].includes(st);
      if ((o.comments && isComment) || (o.attachments && st === '/FileAttachment')) { annots.remove(i); annRemoved++; }
    }
  }
  if (annRemoved) removed.push(`${annRemoved} comment${annRemoved === 1 ? '' : 's'} or attachment icon${annRemoved === 1 ? '' : 's'}`);
  // hidden layers and hidden text inside the page content
  const offRefs = new Set<string>();
  const oc = cat.lookup(PDFName.of('OCProperties'));
  if (o.layers && oc instanceof PDFDict) {
    const d = oc.lookup(PDFName.of('D')), off = d instanceof PDFDict ? d.lookup(PDFName.of('OFF')) : undefined;
    if (off instanceof PDFArray) off.asArray().forEach(r => r instanceof PDFRef && offRefs.add(r.toString()));
  }
  if (offRefs.size || o.hiddenText) {
    let changed = 0;
    // a reused part drawn while text is invisible (3 Tr, then /Fx Do) inherits that mode, so its text is invisible
    // there too. It is drawn instead from a copy without that text; where the same part is drawn visibly it stays.
    const hiddenCopies = new Map<PDFRef, PDFRef>();
    const formOf = (ref: unknown) => { const f = ref instanceof PDFRef ? ctx.lookup(ref) : undefined; return f instanceof PDFRawStream && f.dict.get(PDFName.of('Subtype'))?.toString() === '/Form' ? f : null; };
    const onDoIn = (resources: unknown, depth: number): OnDo => (raw, tr) => {
      if (tr !== 3 && tr !== 7 || depth > 8 || !(resources instanceof PDFDict)) return null;
      const xo = resources.lookup(PDFName.of('XObject')), name = raw.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
      const ref = xo instanceof PDFDict ? xo.get(PDFName.of(name)) : undefined, form = formOf(ref);
      if (!(xo instanceof PDFDict) || !(ref instanceof PDFRef) || !form) return null;
      let copy = hiddenCopies.get(ref);
      if (!copy) {
        let src: string;
        try { src = latin(decodePDFRawStream(form).decode()); } catch { return null; }
        const cleaned = withoutInvisibleText(src, tr, onDoIn(form.dict.lookup(PDFName.of('Resources')), depth + 1));
        if (cleaned === src) return null;
        const ns = ctx.flateStream(enc(cleaned));
        for (const [k, v] of form.dict.entries()) if (!['/Filter', '/DecodeParms', '/Length'].includes(k.toString())) ns.dict.set(k, v);
        copy = ctx.register(ns);
        hiddenCopies.set(ref, copy);
      }
      let n = 1, fresh = `${name}H${n}`;
      while (xo.get(PDFName.of(fresh)) && xo.get(PDFName.of(fresh)) !== copy) fresh = `${name}H${++n}`;
      xo.set(PDFName.of(fresh), copy);
      return fresh.replace(/[^!-~]|[#()<>[\]{}/%]/g, c => `#${c.charCodeAt(0).toString(16).padStart(2, '0')}`);
    };
    for (const p of doc.getPages()) {
      const props = p.node.Resources()?.lookup(PDFName.of('Properties'));
      const offNames = new Set<string>();
      if (props instanceof PDFDict) for (const [k, v] of props.entries()) if (v instanceof PDFRef && offRefs.has(v.toString())) offNames.add(k.toString().slice(1));
      const c = p.node.get(PDFName.of('Contents'));
      const refs = c instanceof PDFArray ? c.asArray() : [c];
      const src = refs.map(r => { const s = r instanceof PDFRef ? ctx.lookup(r) : r; return s instanceof PDFRawStream ? latin(decodePDFRawStream(s).decode()) : ''; }).join('\n');
      const cleaned = cleanStream(src, offNames, o.hiddenText, onDoIn(p.node.Resources(), 0));
      if (cleaned.s !== src) p.node.set(PDFName.of('Contents'), ctx.register(ctx.flateStream(enc(cleaned.s))));
      if (cleaned.text) changed++;
    }
    // reused content (form XObjects: logos, stamps, imported pages) is cleaned the same way as the pages
    const copies = new Set([...hiddenCopies.values()].map(r => r.toString()));
    for (const [ref, obj] of [...ctx.enumerateIndirectObjects()]) {
      if (!(obj instanceof PDFRawStream) || obj.dict.get(PDFName.of('Subtype'))?.toString() !== '/Form') continue;
      const props = obj.dict.lookup(PDFName.of('Resources'));
      const pr = props instanceof PDFDict ? props.lookup(PDFName.of('Properties')) : undefined;
      const offNames = new Set<string>();
      if (pr instanceof PDFDict) for (const [k, v] of pr.entries()) if (v instanceof PDFRef && offRefs.has(v.toString())) offNames.add(k.toString().slice(1));
      let src: string;
      try { src = latin(decodePDFRawStream(obj).decode()); } catch { continue; }
      const cleaned = cleanStream(src, offNames, o.hiddenText, copies.has(ref.toString()) ? undefined : onDoIn(props, 0));
      if (cleaned.s === src) continue;
      const ns = ctx.flateStream(enc(cleaned.s));
      for (const [k, v] of obj.dict.entries()) if (!['/Filter', '/DecodeParms', '/Length'].includes(k.toString())) ns.dict.set(k, v);
      ctx.assign(ref, ns);
      if (cleaned.text) changed++;
    }
    changed += hiddenCopies.size;
    if (offRefs.size) { cat.delete(PDFName.of('OCProperties')); removed.push(`${offRefs.size} hidden layer${offRefs.size === 1 ? '' : 's'}`); }
    if (changed && o.hiddenText) removed.push(`Invisible text in ${changed} page${changed === 1 ? '' : 's'} or reused part${changed === 1 ? '' : 's'} (note: this also removes OCR text layers)`);
  }
  if (o.pdfbrick) { for (const k of DATA_KEYS) drop(cat, k, 'PDFBrick editable drawing data (the drawings stay on the pages)'); for (const k of ART_KEYS) cat.delete(PDFName.of(k)); }
  const gone = collectGarbage(doc);
  if (gone) removed.push(`${gone} unused object${gone === 1 ? '' : 's'}, including earlier versions of changed content`);
  // the file is written fresh with a new document ID, so it cannot be matched to the original by its ID
  const r = crypto.getRandomValues(new Uint8Array(16)), h = PDFHexString.of([...r].map(b => b.toString(16).padStart(2, '0')).join(''));
  ctx.trailerInfo.ID = ctx.obj([h, h]);
  // earlier versions are named only when the file had them (changes saved on top of the original)
  const saves = [...latin(bytes).matchAll(/startxref\s+\d+\s+%%EOF/g)].length;
  removed.push(saves > 1 ? `${saves - 1} earlier saved version${saves - 1 === 1 ? '' : 's'} and the document ID (the file is written fresh, in one piece, with a new ID)` : 'The document ID (the file is written fresh with a new ID)');
  // the programs named in the properties are left as they were unless properties are removed
  if (o.metadata) { doc.setProducer(''); doc.setCreator(''); }
  return { out: await doc.save({ useObjectStreams: true, updateFieldAppearances: false }), removed };
}
