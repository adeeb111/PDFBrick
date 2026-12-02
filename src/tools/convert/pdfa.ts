import { PDFDocument, PDFName, PDFDict, PDFArray, PDFHexString, PDFString } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { OperationError } from '../../core/controller';
import { t } from '../../i18n/i18n';

/** A small sRGB ICC v2 profile (gamma 2.2 curves, D50 white, sRGB primaries), built in code. */
export function srgbIcc(): Uint8Array {
  const tags: [string, Uint8Array][] = [];
  const s15 = (v: number) => Math.round(v * 65536);
  const xyz = (x: number, y: number, z: number) => { const b = new DataView(new ArrayBuffer(20)); b.setUint32(0, 0x58595A20); [x, y, z].forEach((v, i) => b.setInt32(8 + i * 4, s15(v))); return new Uint8Array(b.buffer); };
  const curve = () => { const b = new DataView(new ArrayBuffer(14)); b.setUint32(0, 0x63757276); b.setUint32(8, 1); b.setUint16(12, Math.round(2.2 * 256)); return new Uint8Array(b.buffer); };
  const text = (t: string) => { const b = new Uint8Array(12 + t.length + 1); new DataView(b.buffer).setUint32(0, 0x74657874); for (let i = 0; i < t.length; i++) b[8 + i] = t.charCodeAt(i); return b; };
  const desc = (t: string) => { const b = new Uint8Array(12 + t.length + 1 + 12 + 67 + 3); const v = new DataView(b.buffer); v.setUint32(0, 0x64657363); v.setUint32(8, t.length + 1); for (let i = 0; i < t.length; i++) b[12 + i] = t.charCodeAt(i); return b; };
  tags.push(['desc', desc('sRGB (PDFBrick)')], ['cprt', text('No copyright, use freely')], ['wtpt', xyz(0.9642, 1, 0.8249)],
    ['rXYZ', xyz(0.4361, 0.2225, 0.0139)], ['gXYZ', xyz(0.3851, 0.7169, 0.0971)], ['bXYZ', xyz(0.1431, 0.0606, 0.7141)],
    ['rTRC', curve()], ['gTRC', curve()], ['bTRC', curve()]);
  const pad = (n: number) => (n + 3) & ~3;
  let off = 128 + 4 + tags.length * 12;
  const placed = tags.map(([t, d]) => { const at = off; off += pad(d.length); return { t, d, at }; });
  const out = new Uint8Array(off), v = new DataView(out.buffer);
  v.setUint32(0, off); v.setUint32(4, 0); v.setUint32(8, 0x02100000);
  [['mntr', 12], ['RGB ', 16], ['XYZ ', 20], ['acsp', 36]].forEach(([s, at]) => { for (let i = 0; i < 4; i++) out[(at as number) + i] = (s as string).charCodeAt(i); });
  v.setInt32(68, s15(0.9642)); v.setInt32(72, s15(1)); v.setInt32(76, s15(0.8249));
  v.setUint32(128, tags.length);
  placed.forEach((p, i) => { for (let k = 0; k < 4; k++) out[132 + i * 12 + k] = p.t.charCodeAt(k); v.setUint32(136 + i * 12, p.at); v.setUint32(140 + i * 12, p.d.length); out.set(p.d, p.at); });
  return out;
}

/** Things that stop a file from being valid PDF/A. Returned as plain sentences. */
export function pdfaProblems(doc: PDFDocument): string[] {
  const out: string[] = [], ctx = doc.context;
  if (ctx.trailerInfo.Encrypt) out.push(t('The file is encrypted. Remove the password first.'));
  const fonts = new Set<string>();
  for (const [, o] of ctx.enumerateIndirectObjects()) {
    if (!(o instanceof PDFDict)) continue;
    const type = o.get(PDFName.of('Type'))?.toString();
    if (type === '/Font' && o.get(PDFName.of('Subtype'))?.toString() !== '/Type0' && o.get(PDFName.of('Subtype'))?.toString() !== '/Type3') {
      const fd = o.lookup(PDFName.of('FontDescriptor'));
      const embedded = fd instanceof PDFDict && (fd.get(PDFName.of('FontFile')) || fd.get(PDFName.of('FontFile2')) || fd.get(PDFName.of('FontFile3')));
      if (!embedded) fonts.add(o.get(PDFName.of('BaseFont'))?.toString().slice(1) ?? 'unknown');
    }
    // a composite (CJK) font is checked through its CIDFont; one written inline in the array is not visited above
    if (type === '/Font' && o.get(PDFName.of('Subtype'))?.toString() === '/Type0') {
      const desc = o.lookup(PDFName.of('DescendantFonts'));
      // lookup, not get: the CIDFont is nearly always an indirect object, and get would give its reference
      const cid = desc instanceof PDFArray ? desc.lookup(0) : undefined;
      if (cid instanceof PDFDict) {
        const fd = cid.lookup(PDFName.of('FontDescriptor'));
        if (!(fd instanceof PDFDict && (fd.get(PDFName.of('FontFile')) || fd.get(PDFName.of('FontFile2')) || fd.get(PDFName.of('FontFile3'))))) fonts.add(o.get(PDFName.of('BaseFont'))?.toString().slice(1) ?? 'unknown');
      }
    }
    if (o.get(PDFName.of('S'))?.toString() === '/JavaScript' || o.get(PDFName.of('JS'))) out.push(t('The file contains JavaScript. Secure Export can remove it.'));
  }
  if (fonts.size) out.push(t('Fonts not embedded: {fonts}. Flatten drawings made with older versions, or print to PDF from the original app with fonts embedded.', { fonts: [...fonts].join(', ') }));
  return [...new Set(out)];
}

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const { out, problems } = await makePdfa(ctx.controller.current(id).bytes, baseName(ctx.docName()));
  // a copy that fails its own checks is not named as a PDF/A file
  ctx.download(`${baseName(ctx.docName())}-${problems.length ? 'archive-draft' : 'PDFA'}.pdf`, out);
  await ctx.report(t('PDF/A-2b copy'), [t('Check'), t('Result')], [
    [t('Colour profile (sRGB output intent)'), t('Added')], [t('PDF/A identification metadata'), t('Added')], [t('File ID'), t('Present')],
    ...problems.map(p => [t('Needs attention'), p]),
  ], problems.length ? t('The copy is saved, but these points stop it passing a strict PDF/A validator.') : t('The copy is saved. For legal archiving, confirm it with a validator such as veraPDF.'));
}

/** Used by the tool and by Workflow Studio. */
export async function makePdfa(bytes: Uint8Array, fallbackTitle: string): Promise<{ out: Uint8Array; problems: string[] }> {
  // read even when encrypted, so the answer is the plain one below and not the PDF library's own error
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  if (doc.isEncrypted) throw new OperationError(t('This file is encrypted, so it cannot become PDF/A. Remove the password first (Unlock), then try again.'));
  const title = doc.getTitle() || fallbackTitle;
  const ctxp = doc.context;
  const icc = ctxp.flateStream(srgbIcc(), { N: 3 });
  const intent = ctxp.obj({ Type: 'OutputIntent', S: 'GTS_PDFA1', OutputConditionIdentifier: PDFString.of('sRGB'), Info: PDFString.of('sRGB IEC61966-2.1'), DestOutputProfile: ctxp.register(icc) });
  doc.catalog.set(PDFName.of('OutputIntents'), ctxp.obj([ctxp.register(intent)]));
  const iso = (d: Date) => d.toISOString().replace(/\.\d+Z$/, 'Z');
  // the document keeps when it was first made; only the change date is now (both written the same in the properties
  // and the XMP, as PDF/A requires)
  const nowD = new Date(), made = doc.getCreationDate() ?? nowD, now = iso(nowD), created = iso(made);
  const esc = (s: string) => s.replace(/[<&>]/g, c => ({ '<': '&lt;', '&': '&amp;', '>': '&gt;' }[c]!));
  const xmp = `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><pdfaid:part>2</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${esc(title)}</rdf:li></rdf:Alt></dc:title><xmp:CreateDate>${created}</xmp:CreateDate><xmp:ModifyDate>${now}</xmp:ModifyDate><xmp:CreatorTool>PDFBrick</xmp:CreatorTool><pdf:Producer>PDFBrick</pdf:Producer></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
  const meta = ctxp.stream(new TextEncoder().encode(xmp), { Type: 'Metadata', Subtype: 'XML' });
  doc.catalog.set(PDFName.of('Metadata'), ctxp.register(meta));
  doc.setTitle(title); doc.setProducer('PDFBrick'); doc.setCreator('PDFBrick'); doc.setCreationDate(made); doc.setModificationDate(nowD);
  if (!ctxp.trailerInfo.ID) { const r = crypto.getRandomValues(new Uint8Array(16)); const h = PDFHexString.of([...r].map(b => b.toString(16).padStart(2, '0')).join('')); ctxp.trailerInfo.ID = ctxp.obj([h, h]); }
  const problems = pdfaProblems(doc);
  return { out: await doc.save({ useObjectStreams: false }), problems };
}
