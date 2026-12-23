// Signing a PDF with a certificate, and checking the signatures in one. Signing appends to the file (an incremental
// update), so what was there before, including earlier signatures, stays byte for byte as it was. Offline.
import { visibleBox } from '../core/page-size';
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFRef, PDFHexString, PDFString, PDFNumber, PDFSignature, type PDFObject } from 'pdf-lib';
import { checkCms, signCms, certSize, type Identity, type CmsCheck } from './certs';
import { shownMatrix } from './redact';
import { contentString } from './find-elsewhere';
import { t } from '../i18n/i18n';

const enc = new TextEncoder();
const latin1 = (u: Uint8Array) => new TextDecoder('latin1').decode(u);
/** Room for the signature: the CMS with a few certificates fits well within this; a long chain gets more. */
const roomFor = (id: Identity) => Math.max(24_000, 12_000 + id.info.der.length + id.chain.reduce((n, c) => n + certSize(c), 0));

export interface SignOptions { reason?: string; location?: string; contact?: string; page?: number; visible?: 'none' | 'bottom-right' | 'bottom-left'; when?: Date }

const pdfDate = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0'), off = -d.getTimezoneOffset(), s = off >= 0 ? '+' : '-';
  return `D:${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${s}${p(Math.floor(Math.abs(off) / 60))}'${p(Math.abs(off) % 60)}'`;
};
const text = (s: string) => PDFHexString.fromText(s).toString();
const serialize = (o: PDFObject) => { const b = new Uint8Array(o.sizeInBytes()); o.copyBytesInto(b, 0); return b; };

/** Where the signatures on a page show, as boxes in the page's own space. */
function signatureBoxes(page: ReturnType<PDFDocument['getPage']>): number[][] {
  const N = PDFName.of, l = page.node.lookup(N('Annots')), out: number[][] = [];
  if (l instanceof PDFArray) for (let i = 0; i < l.size(); i++) {
    const a = l.lookup(i); if (!(a instanceof PDFDict)) continue;
    /* (the field's kind may be said by the field its box belongs to) */
    const up = a.lookup(N('Parent')), kind = a.lookup(N('FT')) ?? (up instanceof PDFDict ? up.lookup(N('FT')) : undefined), r = a.lookup(N('Rect'));
    if (String(kind) !== '/Sig' || !(r instanceof PDFArray) || r.size() < 4) continue;
    const n = [0, 1, 2, 3].map(k => { const v = r.lookup(k); return v instanceof PDFNumber ? v.asNumber() : 0; });
    out.push([Math.min(n[0], n[2]), Math.min(n[1], n[3]), Math.max(n[0], n[2]), Math.max(n[1], n[3])]);
  }
  return out;
}

/** Signs with the identity. Returns the new file: the old bytes, then the signature as an added update. */
export async function signPdf(original: Uint8Array, id: Identity, opt: SignOptions = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.load(original, { updateMetadata: false, ignoreEncryption: true });
  if (doc.isEncrypted) throw new Error(t('This file has a password. Remove it first (Tools, Remove password), then sign'));
  /* a document certified as final would no longer count as certified with anything added, a signature included */
  if (certifiedRule(doc) === 1) throw new Error(t('This document was certified with no changes allowed after it, so adding a signature would break that. Ask its author for a version that can be signed'));
  const ctx = doc.context, when = opt.when ?? new Date(), ROOM = roomFor(id);
  const pageIndex = Math.min(Math.max(0, opt.page ?? doc.getPageCount() - 1), doc.getPageCount() - 1);
  const page = doc.getPage(pageIndex);
  const changed = new Set<PDFRef>();
  // objects made while signing are numbered after everything already in the file, including the object and
  // cross-reference streams pdf-lib does not keep (the file's own /Size says how many numbers are taken)
  const size = lastXref(original).size;
  if (size - 1 > ctx.largestObjectNumber) ctx.largestObjectNumber = size - 1;
  const firstNew = ctx.largestObjectNumber + 1;
  const sigRef = ctx.nextRef(), widgetRef = ctx.nextRef();

  // the visible box, if wanted: name, date and reason in plain Helvetica
  const crop = visibleBox(page);
  const W = 200, H = 54, M = 28;
  let rect = [0, 0, 0, 0], apRef: PDFRef | null = null, turnBack: number[] | null = null;
  if (opt.visible && opt.visible !== 'none') {
    // placed in the visible area (the crop box) as the page is shown, turned or not, never off a small or offset page
    const turn = ((page.getRotation().angle % 360) + 360) % 360, sideways = turn === 90 || turn === 270;
    const SW = sideways ? crop.height : crop.width, SH = sideways ? crop.width : crop.height;
    const sx = Math.max(0, opt.visible === 'bottom-right' ? SW - W - M : M), sy = Math.max(0, SH - H - Math.min(M, Math.max(0, SH - H)));
    const m = shownMatrix(page), pt = (x: number, y: number) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];
    const at = (x: number, y: number) => { const a = pt(x, y), b = pt(x + W, y + H); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; };
    /* never over a signature already there: the next free place is above it, then beside that column */
    const there = signatureBoxes(page), step = opt.visible === 'bottom-right' ? -(W + 8) : W + 8, tries: number[][] = [];
    for (let x = sx; x >= 0 && x + W <= Math.max(SW, W); x += step) for (let y = sy; y >= 0; y -= H + 6) tries.push(at(x, y));
    const free = tries.find(r => !there.some(b => Math.min(r[2], b[2]) - Math.max(r[0], b[0]) > 0.5 && Math.min(r[3], b[3]) - Math.max(r[1], b[1]) > 0.5));
    if (!free) throw new Error(t('No free place is left on this page for a signature box. Sign without a box, or remove one'));
    rect = free;
    // on a turned page the box's drawing is turned back, so it reads upright
    turnBack = turn === 90 ? [0, 1, -1, 0, 0, 0] : turn === 180 ? [-1, 0, 0, -1, 0, 0] : turn === 270 ? [0, -1, 1, 0, 0, 0] : null;
    const lines = [`Digitally signed by ${id.info.subject}`, `Date: ${when.toLocaleString()}`, ...(opt.reason ? [`Reason: ${opt.reason}`] : []), ...(opt.location ? [`Location: ${opt.location}`] : [])].slice(0, 4);
    const box = 'q 0.2 0.35 0.75 RG 0.8 w 0.4 0.4 199.2 53.2 re S Q';
    // names and reasons in any language: the app's own fonts, shaped like everywhere else; Helvetica only when no
    // font can be loaded (then letters outside Western ones show as ?)
    const shaped = await shapedLines(doc, lines);
    let ops: string, fonts: Record<string, PDFRef>;
    if (shaped) { ops = `${box}\n${shaped.ops}`; fonts = shaped.fonts; }
    else {
      const fontRef = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica', Encoding: 'WinAnsiEncoding' }));
      const safe = (t: string) => t.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?').replace(/([\\()])/g, '\\$1');
      ops = [box, 'BT /Helv 7.5 Tf 0.1 0.1 0.12 rg 6 42 Td 9.5 TL', ...lines.map((l, i) => `${i ? 'T* ' : ''}(${safe(l)}) Tj`), 'ET'].join('\n');
      fonts = { Helv: fontRef };
    }
    apRef = ctx.register(ctx.stream(ops, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, W, H], ...(turnBack ? { Matrix: turnBack } : {}), Resources: { Font: fonts } }));
  }
  // the widget, on the page and in the form. The form is only read when the file has one: getForm() would make a new
  // one and point the catalog at it, and the catalog would then not be written below, leaving the form unreachable
  const hasForm = doc.catalog.get(PDFName.of('AcroForm')) !== undefined;
  /* (told by its class, not its class's name, which a built app shortens; and never the name of a field already there:
     two fields of one name are one field to a reader, and the earlier signature would be lost in it) */
  const fieldsNow = hasForm ? doc.getForm().getFields() : [], taken = new Set(fieldsNow.map(f => f.getName()));
  let count = fieldsNow.filter(f => f instanceof PDFSignature).length + 1;
  while (taken.has(`Signature ${count}`)) count++;
  ctx.assign(widgetRef, ctx.obj({
    Type: 'Annot', Subtype: 'Widget', FT: 'Sig', Rect: rect, V: sigRef, T: PDFHexString.fromText(`Signature ${count}`), F: 132, P: page.ref,
    ...(apRef ? { AP: { N: apRef } } : {}),
  }));
  const annots = page.node.get(PDFName.of('Annots'));
  if (annots instanceof PDFRef) { ctx.lookup(annots, PDFArray).push(widgetRef); changed.add(annots); }
  else { if (annots instanceof PDFArray) annots.push(widgetRef); else page.node.set(PDFName.of('Annots'), ctx.obj([widgetRef])); changed.add(page.ref); }
  const rootRef = ctx.trailerInfo.Root as PDFRef, catalog = doc.catalog;
  const afRaw = catalog.get(PDFName.of('AcroForm'));
  let af: PDFDict;
  if (afRaw instanceof PDFRef) { af = ctx.lookup(afRaw, PDFDict); changed.add(afRaw); }
  else if (afRaw instanceof PDFDict) { af = afRaw; changed.add(rootRef); }
  else { af = ctx.obj({ Fields: [] }); catalog.set(PDFName.of('AcroForm'), af); changed.add(rootRef); }
  const fields = af.get(PDFName.of('Fields'));
  if (fields instanceof PDFRef) { ctx.lookup(fields, PDFArray).push(widgetRef); changed.add(fields); }
  else if (fields instanceof PDFArray) fields.push(widgetRef);
  else af.set(PDFName.of('Fields'), ctx.obj([widgetRef]));
  af.set(PDFName.of('SigFlags'), PDFNumber.of(3));

  // the signature dictionary, written by hand so its two gaps (where the byte range and the signature go) are known
  const ph = '/ByteRange [0 ********** ********** **********]';
  const sigDict = `<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached ${ph} /Contents <${'0'.repeat(ROOM * 2)}> /M (${pdfDate(when)}) /Name ${text(id.info.subject)}${opt.reason ? ` /Reason ${text(opt.reason)}` : ''}${opt.location ? ` /Location ${text(opt.location)}` : ''}${opt.contact ? ` /ContactInfo ${text(opt.contact)}` : ''} /Prop_Build << /App << /Name /PDFBrick >> >> >>`;

  // the update: every new or changed object, then its cross-reference section
  const objects = new Map<number, { gen: number; body: Uint8Array }>();
  const add = (r: PDFRef, body: Uint8Array) => objects.set(r.objectNumber, { gen: r.generationNumber, body });
  for (const r of changed) add(r, serialize(ctx.lookup(r)!));
  for (const [r, o] of ctx.enumerateIndirectObjects()) if (r.objectNumber >= firstNew && !objects.has(r.objectNumber)) add(r, serialize(o));
  add(sigRef, enc.encode(sigDict));

  const parts: Uint8Array[] = [];
  let at = original.length;
  const push = (b: Uint8Array) => { parts.push(b); at += b.length; };
  if (original[original.length - 1] !== 0x0a) push(enc.encode('\n'));
  const offsets = new Map<number, number>();
  let sigAt = 0;
  for (const [n, o] of [...objects].sort((a, b) => a[0] - b[0])) {
    offsets.set(n, at);
    const head = enc.encode(`${n} ${o.gen} obj\n`);
    if (n === sigRef.objectNumber) sigAt = at + head.length;
    push(head); push(o.body); push(enc.encode('\nendobj\n'));
  }
  const prev = lastXref(original), info = ctx.trailerInfo;
  const idArr = info.ID instanceof PDFArray ? info.ID.get(0)?.toString() ?? '' : '';
  const fresh = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  const idText = `/ID [${idArr || `<${fresh}>`} <${fresh}>]`;
  const tail = `/Root ${rootRef.toString()}${info.Info ? ` /Info ${info.Info.toString()}` : ''} ${idText} /Prev ${prev.offset}`;
  if (prev.table) {
    const xrefAt = at, nums = [...offsets.keys()].sort((a, b) => a - b);
    let x = 'xref\n';
    for (const run of runs(nums)) { x += `${run[0]} ${run.length}\n`; for (const n of run) x += `${String(offsets.get(n)).padStart(10, '0')} ${String(objects.get(n)!.gen).padStart(5, '0')} n\r\n`; }
    x += `trailer\n<< /Size ${ctx.largestObjectNumber + 1} ${tail} >>\nstartxref\n${xrefAt}\n%%EOF\n`;
    push(enc.encode(x));
  } else {
    // the file uses a cross-reference stream, so the update does too (uncompressed, 1+4+2 bytes a row)
    const xn = ctx.largestObjectNumber + 1, xrefAt = at;
    offsets.set(xn, xrefAt);
    const nums = [...offsets.keys()].sort((a, b) => a - b), rows: number[] = [];
    for (const n of nums) { const o = offsets.get(n)!, g = n === xn ? 0 : objects.get(n)!.gen; rows.push(1, (o >>> 24) & 255, (o >>> 16) & 255, (o >>> 8) & 255, o & 255, (g >>> 8) & 255, g & 255); }
    const index = runs(nums).map(r => `${r[0]} ${r.length}`).join(' ');
    push(enc.encode(`${xn} 0 obj\n<< /Type /XRef /Size ${xn + 1} /W [1 4 2] /Index [${index}] ${tail} /Length ${rows.length} >>\nstream\n`));
    push(Uint8Array.from(rows));
    push(enc.encode(`\nendstream\nendobj\nstartxref\n${xrefAt}\n%%EOF\n`));
  }
  const out = new Uint8Array(at);
  out.set(original); let o = original.length; for (const p of parts) { out.set(p, o); o += p.length; }

  // fill the byte range, then sign everything but the gap for the signature
  const s = latin1(out.subarray(sigAt, sigAt + sigDict.length + 10));
  const c0 = sigAt + s.indexOf('/Contents <') + '/Contents '.length, c1 = c0 + ROOM * 2 + 2;
  const range = [0, c0, c1, out.length - c1];
  if (range.some(n => String(n).length > 10)) throw new Error(t('The file is too large to sign here'));
  const br = `/ByteRange [0 ${range.slice(1).map(n => String(n).padEnd(10, ' ')).join(' ')}]`;
  out.set(enc.encode(br), sigAt + s.indexOf(ph));
  const cms = signCms(id, concat(out.subarray(0, c0), out.subarray(c1)), when);
  if (cms.length > ROOM) throw new Error(t('The signature is larger than expected (a very long certificate chain)'));
  out.set(enc.encode([...cms].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase()), c0 + 1);
  return out;
}

/** The signature box lines drawn with the app's embedded fonts (one face per line, chosen for its letters). */
async function shapedLines(doc: PDFDocument, lines: string[]): Promise<{ ops: string; fonts: Record<string, PDFRef> } | null> {
  try {
    const [{ faceFor }, { EmbeddedFont, gidHex }] = await Promise.all([import('../text/fonts'), import('../text/embed')]);
    const made = new Map<string, Awaited<ReturnType<typeof EmbeddedFont.create>>>(), fonts: Record<string, PDFRef> = {};
    const out: string[] = [];
    for (const [i, line] of lines.entries()) {
      const face = await faceFor(line, 'Noto Sans', false, false);
      if (!face) return null;
      if (!made.has(face.key)) made.set(face.key, await EmbeddedFont.create(doc, face.bytes));
      const ef = made.get(face.key)!, name = `F${[...made.keys()].indexOf(face.key)}`;
      fonts[name] = ef.ref;
      const sh = ef.shape(line), size = 7.5, k = size / ef.upem, y = 42 - i * 9.5;
      let pen = 0;
      out.push(`BT /${name} ${size} Tf 0.1 0.1 0.12 rg`);
      sh.gids.forEach((g, j) => { out.push(`1 0 0 1 ${(6 + (pen + sh.dx[j]) * k).toFixed(3)} ${(y + sh.dy[j] * k).toFixed(3)} Tm ${gidHex([g])} Tj`); pen += sh.adv[j]; });
      out.push('ET');
    }
    for (const ef of made.values()) await ef.finalize();
    return { ops: out.join('\n'), fonts };
  } catch { return null; }
}

function concat(a: Uint8Array, b: Uint8Array) { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; }
function runs(nums: number[]) { const out: number[][] = []; for (const n of nums) { const r = out[out.length - 1]; if (r && r[r.length - 1] === n - 1) r.push(n); else out.push([n]); } return out; }

function lastXref(b: Uint8Array) {
  /* (near the end; a file may carry other bytes after it, so further back too) */
  const find = (n: number) => [...latin1(b.subarray(Math.max(0, b.length - n))).matchAll(/startxref\s+(\d+)/g)].pop();
  const m = find(4096) ?? find(1 << 20);
  if (!m) throw new Error(t('This PDF has no cross-reference table, so it cannot be signed safely. Use Repair first'));
  const offset = Number(m[1]);
  const at = latin1(b.subarray(offset, Math.min(b.length, offset + 65536)));
  let size = Number(at.match(/\/Size\s+(\d+)(?!\s+\d+\s+R)/)?.[1] ?? 0);
  /* not there (a long table puts it further on) or not a plain number: one past the highest object number in the file */
  if (!size) for (let i = 0, PIECE = 4 << 20; i < b.length; i += PIECE) for (const o of latin1(b.subarray(i, i + PIECE + 32)).matchAll(/(?<!\d)(\d{1,8})\s+\d{1,5}\s+obj\b/g)) size = Math.max(size, Number(o[1]) + 1);
  return { offset, size, table: at.trimStart().startsWith('xref') };
}

/** One signature in a file, checked. */
export interface SigReport extends CmsCheck {
  name: string; reason: string; location: string; when: string;
  coversAll: boolean; changedAfter: boolean; range: number[];
  /** Part of the document's signature fields (true), found only as loose bytes (false), or not known (null). */
  attached: boolean | null;
  /** A certifying signature's rule for later changes: 1 none, 2 form filling and signing, 3 also comments. */
  mdp: number | null;
}

/** A certifying signature's rule: /Reference [<< /TransformMethod /DocMDP /TransformParams << /P n >> >>], 2 unless it says. */
function ruleOf(sig: PDFDict, ctx: PDFDocument['context']): number {
  const ref = sig.lookup(PDFName.of('Reference'));
  const by = ref instanceof PDFArray ? ref.asArray().map(x => (x instanceof PDFRef ? ctx.lookup(x) : x)).find(x => x instanceof PDFDict && x.get(PDFName.of('TransformMethod'))?.toString() === '/DocMDP') : undefined;
  const tp = by instanceof PDFDict ? by.lookup(PDFName.of('TransformParams')) : undefined, n = tp instanceof PDFDict ? tp.lookup(PDFName.of('P')) : undefined;
  return n instanceof PDFNumber ? n.asNumber() : 2;
}
/** What the document's certifying signature allows afterwards (1 nothing, 2 filling in and signing, 3 comments too), or
 *  null when it is not certified. */
export function certifiedRule(doc: PDFDocument): number | null {
  const perms = doc.catalog.lookup(PDFName.of('Perms')), sig = perms instanceof PDFDict ? perms.lookup(PDFName.of('DocMDP')) : undefined;
  return sig instanceof PDFDict ? ruleOf(sig, doc.context) : null;
}

/** The signatures the document itself declares: each signature field's value, and the certifying (DocMDP) one. */
type Shown = { name: string; reason: string; location: string; when: string };
async function declared(b: Uint8Array): Promise<{ ranges: Map<string, number | null>; unread: number; shown: Map<string, Shown>; contents: Map<string, Uint8Array> } | null> {
  try {
    const doc = await PDFDocument.load(b, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
    const ctx = doc.context, ranges = new Map<string, number | null>(), contents = new Map<string, Uint8Array>();
    // the name, reason, place and date of every signature dictionary, read by the PDF parser (nested dictionaries and
    // all), keyed by its byte range: what is shown is the signature's own entry, never a neighbour's
    const shown = new Map<string, Shown>();
    const txt = (d: PDFDict, k: string) => { const v = d.lookup(PDFName.of(k)); return v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : ''; };
    for (const [, o] of ctx.enumerateIndirectObjects()) {
      if (!(o instanceof PDFDict)) continue;
      const br = o.lookup(PDFName.of('ByteRange'));
      if (!(br instanceof PDFArray) || br.size() !== 4 || !br.asArray().every(n => n instanceof PDFNumber)) continue;
      shown.set(br.asArray().map(n => (n as PDFNumber).asNumber()).join(' '), { name: txt(o, 'Name'), reason: txt(o, 'Reason'), location: txt(o, 'Location'), when: txt(o, 'M') });
    }
    const perms = doc.catalog.lookup(PDFName.of('Perms')), mdpSig = perms instanceof PDFDict ? perms.lookup(PDFName.of('DocMDP')) : undefined;
    let unread = 0;
    const seen = new Set<PDFDict>();
    for (const [, o] of ctx.enumerateIndirectObjects()) {
      if (!(o instanceof PDFDict) || o.get(PDFName.of('FT'))?.toString() !== '/Sig') continue;
      const v = o.lookup(PDFName.of('V'));
      if (!(v instanceof PDFDict) || seen.has(v)) continue;
      seen.add(v);
      const br = v.lookup(PDFName.of('ByteRange'));
      if (!(br instanceof PDFArray) || br.size() !== 4) { unread++; continue; }
      const key = br.asArray().map(n => (n as PDFNumber).asNumber()).join(' ');
      let p: number | null = null;
      if (v === mdpSig) p = ruleOf(v, ctx);
      ranges.set(key, p);
      const c = v.lookup(PDFName.of('Contents'));
      if (c instanceof PDFHexString || c instanceof PDFString) contents.set(key, c.asBytes());
    }
    return { ranges, unread, shown, contents };
  } catch { return null; }
}

/** Finds and checks every signature. The byte range says exactly which bytes were signed; nothing else is trusted. */
export async function checkSignatures(b: Uint8Array): Promise<SigReport[]> {
  const text = latin1(b), out: SigReport[] = [];
  const known = await declared(b), found = new Set<string>();
  for (const m of text.matchAll(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g)) {
    const r = m.slice(1, 5).map(Number);
    if (r[0] !== 0 || r[1] >= r[2] || r[2] + r[3] > b.length) continue;
    const raw = text.slice(r[1], r[2]), key = r.join(' ');
    /* (the words of a byte range inside a stream, a signed file carried in this one or text about signatures, are no
       signature of this document) */
    const st = text.lastIndexOf('stream', m.index!);
    if (known && !known.ranges.has(key) && st >= 0 && text.slice(st - 3, st) !== 'end') continue;
    // the unsigned gap must be exactly the signature's hex string: anything else there (a /Reason written into the
    // padding after signing) is outside what was signed, and would be shown as if it were part of the signature
    if (!/^<[0-9A-Fa-f\s]*>$/.test(raw)) {
      if (found.has(key)) continue;
      found.add(key);
      out.push({ name: '', reason: '', location: '', when: '', range: r, coversAll: r[2] + r[3] === b.length, changedAfter: r[2] + r[3] < b.length, attached: known ? known.ranges.has(key) : null, mdp: known?.ranges.get(key) ?? null, hash: '', signer: null, chain: [], digestOk: false, signatureOk: false, signingTime: null, issuedByIncluded: null, selfSigned: false, problem: t('Something other than the signature was written into the unsigned space it sits in, after signing: the signature is not valid') });
      continue;
    }
    const gap = raw.replace(/[<>\s]/g, '');
    const cms = Uint8Array.from(gap.match(/../g) ?? [], h => parseInt(h, 16));
    // name, reason, place and date come from the parsed signature dictionary; when the file cannot be parsed, from the
    // innermost dictionary round this byte range only (balanced << >>), so a nested or neighbouring entry is not taken
    const dict = known?.shown.get(key) ? '' : enclosingDict(text, m.index!);
    const field = (k: keyof Shown, pk: string) => { const v = known?.shown.get(key); if (v) return v[k]; const f = dict.match(new RegExp(`/${pk}\\s*(\\((?:\\\\.|[^\\\\)])*\\)|<[0-9A-Fa-f\\s]*>)`)); return f ? pdfText(f[1]) : ''; };
    if (found.has(key)) continue;
    found.add(key);
    const base = { name: field('name', 'Name'), reason: field('reason', 'Reason'), location: field('location', 'Location'), when: field('when', 'M'), range: r, coversAll: r[2] + r[3] === b.length, changedAfter: r[2] + r[3] < b.length,
      attached: known ? known.ranges.has(key) : null, mdp: known?.ranges.get(key) ?? null };
    try { out.push({ ...base, ...(await checkCms(cms, [b.subarray(0, r[1]), b.subarray(r[2], r[2] + r[3])])) }); }
    catch (e) { out.push({ ...base, hash: '', signer: null, chain: [], digestOk: false, signatureOk: null, signingTime: null, issuedByIncluded: null, selfSigned: false, problem: t('It could not be read ({why})', { why: (e as Error).message }) }); }
  }
  // signatures the form declares but whose bytes are not where their byte range says: the file was written again
  // after signing (a tool that rewrites the whole file moves the signature into a packed object). The signature is
  // still checked against the bytes its range now names, so it shows as no longer matching, not as unreadable.
  for (const key of known ? [...known.ranges.keys()].filter(k => !found.has(k)) : []) {
    const cms = known!.contents.get(key), r = key.split(' ').map(Number);
    if (!cms || r.length !== 4 || r.some(n => !Number.isFinite(n) || n < 0)) continue;
    const s = known!.shown.get(key);
    const base = { name: s?.name ?? '', reason: s?.reason ?? '', location: s?.location ?? '', when: s?.when ?? '', range: r, coversAll: false, changedAfter: true, attached: true, mdp: known!.ranges.get(key) ?? null };
    // a range is an offset and a length each time. Only a range that starts the file and leaves out nothing but the
    // signature's own hex string (its numbers written in an unusual way, not seen above) can hold: any other range
    // can name bytes that are not this document (a signed file carried inside it, whose signature would then match)
    const intact = r[0] === 0 && r[1] < r[2] && r[2] + r[3] <= b.length && /^<[0-9A-Fa-f\s]*>$/.test(text.slice(r[1], r[2]));
    const parts = [b.subarray(Math.min(r[0], b.length), Math.min(r[0] + r[1], b.length)), b.subarray(Math.min(r[2], b.length), Math.min(r[2] + r[3], b.length))];
    try {
      if (intact) {
        const gap = text.slice(r[1], r[2]).replace(/[<>\s]/g, '');
        out.push({ ...base, coversAll: r[2] + r[3] === b.length, changedAfter: r[2] + r[3] < b.length, ...(await checkCms(Uint8Array.from(gap.match(/../g) ?? [], h => parseInt(h, 16)), parts)) });
        found.add(key);
        continue;
      }
      const res = await checkCms(cms, parts);
      out.push({ ...base, ...res, digestOk: false, problem: res.problem ?? t('The file was saved again after signing, in a way that rewrote it: the signature no longer matches the document') });
      found.add(key);
    } catch { /* unreadable: counted below */ }
  }
  const missing = known ? [...known.ranges.keys()].filter(k => !found.has(k)).length + known.unread : 0;
  for (let i = 0; i < missing; i++) out.push({ name: '', reason: '', location: '', when: '', range: [], coversAll: false, changedAfter: false, attached: true, mdp: null, hash: '', signer: null, chain: [], digestOk: false, signatureOk: null, signingTime: null, issuedByIncluded: null, selfSigned: false, problem: t('A signature field holds a signature PDFBrick could not read (malformed or stored in an unusual way)') });
  return out;
}

/** The dictionary that directly holds position `at`, with nested dictionaries inside it blanked out. */
export function enclosingDict(t: string, at: number): string {
  /* read from the start of the object it is in, so a << or >> inside a text is not taken for a dictionary's edge */
  const from = Math.max(0, at - 200_000);
  let i = from, start = -1; for (const m of t.slice(from, at).matchAll(/\d\s+\d+\s+obj\b/g)) i = from + m.index! + m[0].length;
  const text = (k: number) => { let d = 0; for (; k < t.length; k++) { if (t[k] === '\\') { k++; continue; } if (t[k] === '(') d++; else if (t[k] === ')' && --d === 0) return k; } return k; };
  const open: number[] = [];
  for (; i < at; i++) {
    if (t[i] === '(') i = text(i);
    else if (t[i] === '<' && t[i + 1] === '<') { open.push(i); i++; }
    else if (t[i] === '>' && t[i + 1] === '>') { open.pop(); i++; }
  }
  start = open.pop() ?? -1;
  if (start < 0) return '';
  let d = 0, out = '';
  for (let i = start; i < t.length && i < start + 400_000; i++) {
    if (t[i] === '(') { const e = text(i); if (d === 1) out += t.slice(i, e + 1); i = e; continue; }
    if (t[i] === '<' && t[i + 1] === '<') { d++; i++; if (d === 1) out += '<<'; continue; }
    if (t[i] === '>' && t[i + 1] === '>') { d--; i++; if (d === 0) { out += '>>'; break; } continue; }
    if (d === 1) out += t[i];
  }
  return out;
}

/** A string as written in the file, (literal) with all its escapes (\\n, \\040) or <hex>, UTF-16 when it says so. */
const pdfText = contentString;
