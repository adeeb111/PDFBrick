// Signing a PDF with a certificate, and checking the signatures in one. Signing appends to the file (an incremental
// update), so what was there before, including earlier signatures, stays byte for byte as it was. Offline.
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFRef, PDFHexString, PDFNumber, type PDFObject } from 'pdf-lib';
import { checkCms, signCms, type Identity, type CmsCheck } from './certs';

const enc = new TextEncoder();
const latin1 = (u: Uint8Array) => new TextDecoder('latin1').decode(u);
/** Room for the signature: the CMS with a few certificates fits well within this. */
const ROOM = 24_000;

export interface SignOptions { reason?: string; location?: string; contact?: string; page?: number; visible?: 'none' | 'bottom-right' | 'bottom-left'; when?: Date }

const pdfDate = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0'), off = -d.getTimezoneOffset(), s = off >= 0 ? '+' : '-';
  return `D:${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${s}${p(Math.floor(Math.abs(off) / 60))}'${p(Math.abs(off) % 60)}'`;
};
const text = (s: string) => PDFHexString.fromText(s).toString();
const serialize = (o: PDFObject) => { const b = new Uint8Array(o.sizeInBytes()); o.copyBytesInto(b, 0); return b; };

/** Signs with the identity. Returns the new file: the old bytes, then the signature as an added update. */
export async function signPdf(original: Uint8Array, id: Identity, opt: SignOptions = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.load(original, { updateMetadata: false, ignoreEncryption: true });
  if (doc.isEncrypted) throw new Error('This file has a password. Remove it first (Tools, Remove password), then sign');
  const ctx = doc.context, when = opt.when ?? new Date();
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
  const { width } = page.getSize(), crop = page.getCropBox();
  const W = 200, H = 54, M = 28;
  let rect = [0, 0, 0, 0], apRef: PDFRef | null = null;
  if (opt.visible && opt.visible !== 'none') {
    const x = crop.x + (opt.visible === 'bottom-right' ? Math.min(width, crop.width) - W - M : M), y = crop.y + M;
    rect = [x, y, x + W, y + H];
    const fontRef = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica', Encoding: 'WinAnsiEncoding' }));
    const safe = (s: string) => s.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?').replace(/([\\()])/g, '\\$1');
    const lines = [`Digitally signed by ${id.info.subject}`, `Date: ${when.toLocaleString()}`, ...(opt.reason ? [`Reason: ${opt.reason}`] : []), ...(opt.location ? [`Location: ${opt.location}`] : [])].slice(0, 4);
    const ops = ['q 0.2 0.35 0.75 RG 0.8 w 0.4 0.4 199.2 53.2 re S Q', 'BT /Helv 7.5 Tf 0.1 0.1 0.12 rg 6 42 Td 9.5 TL', ...lines.map((l, i) => `${i ? 'T* ' : ''}(${safe(l)}) Tj`), 'ET'].join('\n');
    apRef = ctx.register(ctx.stream(ops, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, W, H], Resources: { Font: { Helv: fontRef } } }));
  }
  // the widget, on the page and in the form
  const count = (doc.getForm().getFields().filter(f => f.constructor.name === 'PDFSignature').length) + 1;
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
  if (range.some(n => String(n).length > 10)) throw new Error('The file is too large to sign here');
  const br = `/ByteRange [0 ${range.slice(1).map(n => String(n).padEnd(10, ' ')).join(' ')}]`;
  out.set(enc.encode(br), sigAt + s.indexOf(ph));
  const cms = signCms(id, concat(out.subarray(0, c0), out.subarray(c1)), when);
  if (cms.length > ROOM) throw new Error('The signature is larger than expected (a very long certificate chain)');
  out.set(enc.encode([...cms].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase()), c0 + 1);
  return out;
}

function concat(a: Uint8Array, b: Uint8Array) { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; }
function runs(nums: number[]) { const out: number[][] = []; for (const n of nums) { const r = out[out.length - 1]; if (r && r[r.length - 1] === n - 1) r.push(n); else out.push([n]); } return out; }

function lastXref(b: Uint8Array) {
  const tail = latin1(b.subarray(Math.max(0, b.length - 4096)));
  const m = [...tail.matchAll(/startxref\s+(\d+)/g)].pop();
  if (!m) throw new Error('This PDF has no cross-reference table, so it cannot be signed safely. Use Repair first');
  const offset = Number(m[1]);
  const at = latin1(b.subarray(offset, Math.min(b.length, offset + 65536)));
  const size = Number(at.match(/\/Size\s+(\d+)/)?.[1] ?? 0);
  return { offset, size, table: at.trimStart().startsWith('xref') };
}

/** One signature in a file, checked. */
export interface SigReport extends CmsCheck {
  name: string; reason: string; location: string; when: string;
  coversAll: boolean; changedAfter: boolean; range: number[];
}

/** Finds and checks every signature. The byte range says exactly which bytes were signed; nothing else is trusted. */
export async function checkSignatures(b: Uint8Array): Promise<SigReport[]> {
  const t = latin1(b), out: SigReport[] = [];
  for (const m of t.matchAll(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g)) {
    const r = m.slice(1, 5).map(Number);
    if (r[0] !== 0 || r[1] >= r[2] || r[2] + r[3] > b.length) continue;
    const gap = t.slice(r[1], r[2]).replace(/[<>\s]/g, '');
    const cms = Uint8Array.from(gap.match(/../g) ?? [], h => parseInt(h, 16));
    // the rest of the signature dictionary (name, reason, date), for showing only
    const start = t.lastIndexOf('<<', m.index), end = t.indexOf('>>', r[2]);
    const dict = t.slice(Math.max(0, start), end > 0 ? end : r[2]);
    const field = (k: string) => { const f = dict.match(new RegExp(`/${k}\\s*(\\((?:\\\\.|[^\\\\)])*\\)|<[0-9A-Fa-f\\s]*>)`)); return f ? pdfText(f[1]) : ''; };
    const base = { name: field('Name'), reason: field('Reason'), location: field('Location'), when: field('M'), range: r, coversAll: r[2] + r[3] === b.length, changedAfter: r[2] + r[3] < b.length };
    try { out.push({ ...base, ...(await checkCms(cms, [b.subarray(0, r[1]), b.subarray(r[2], r[2] + r[3])])) }); }
    catch (e) { out.push({ ...base, hash: '', signer: null, chain: [], digestOk: false, signatureOk: null, signingTime: null, issuedByIncluded: null, selfSigned: false, problem: `It could not be read (${(e as Error).message})` }); }
  }
  return out;
}

function pdfText(s: string) {
  if (s.startsWith('<')) {
    const h = s.slice(1, -1).replace(/\s/g, ''), u = Uint8Array.from(h.match(/../g) ?? [], x => parseInt(x, 16));
    return u[0] === 0xfe && u[1] === 0xff ? new TextDecoder('utf-16be').decode(u.subarray(2)) : latin1(u);
  }
  return s.slice(1, -1).replace(/\\([\\()])/g, '$1');
}
