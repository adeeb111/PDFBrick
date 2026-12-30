import { infoDate } from '../../core/info-date';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFHexString, PDFString, PDFStream, PDFNumber, PDFBool, PDFRef, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import type { PDFContext } from 'pdf-lib';
import { collectGarbage } from '../../core/gc';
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

/* PDF/A-2b (ISO 19005-2) bars checked here besides fonts and JavaScript; the lists are written out so more can be added */
/** filters of ISO 32000 Table 6 that PDF/A allows (LZW is in the table but barred, 6.1.7.2) */
const FILTERS = new Set(['ASCIIHexDecode', 'ASCII85Decode', 'FlateDecode', 'RunLengthDecode', 'CCITTFaxDecode', 'JBIG2Decode', 'DCTDecode', 'JPXDecode', 'Crypt', 'AHx', 'A85', 'Fl', 'RL', 'CCF', 'DCT']);
/** annotation kinds PDF/A-2 bars (6.3.1) */
const BARRED_ANNOTS = new Set(['/3D', '/Sound', '/Screen', '/Movie', '/RichMedia']);
/** actions PDF/A-2 bars (6.5.1); Named actions are allowed only for turning pages */
const BARRED_ACTIONS = new Set(['/Launch', '/Sound', '/Movie', '/ResetForm', '/ImportData', '/Hide', '/SetOCGState', '/Rendition', '/Trans', '/GoTo3DView', '/JavaScript', '/RichMediaExecute']);
const PAGE_TURNS = new Set(['/NextPage', '/PrevPage', '/FirstPage', '/LastPage']);
/** entries PDF/A-2 bars wherever they are, and where (6.1.10, 6.1.13, 6.2.5, 6.2.8, 6.2.9, 6.10, 6.11) */
const BARRED_KEYS: [string, (d: PDFDict) => boolean][] = [
  ['Requirements', d => d.get(PDFName.of('Type'))?.toString() === '/Catalog'], ['NeedsRendering', d => d.get(PDFName.of('Type'))?.toString() === '/Catalog'],
  ['AlternatePresentations', () => true], ['PresSteps', d => d.get(PDFName.of('Type'))?.toString() === '/Page'],
  ['Alternates', () => true], ['OPI', () => true], ['PS', d => d.get(PDFName.of('Subtype'))?.toString() === '/Form'], ['Ref', d => d.get(PDFName.of('Subtype'))?.toString() === '/Form'],
  ['TR', d => d.get(PDFName.of('Type'))?.toString() === '/ExtGState'], ['HTP', d => d.get(PDFName.of('Type'))?.toString() === '/ExtGState'],
  ['TR2', d => d.get(PDFName.of('Type'))?.toString() === '/ExtGState' && d.get(PDFName.of('TR2'))?.toString() !== '/Default'],
  ['HalftoneName', d => !!d.get(PDFName.of('HalftoneType'))],
];
/** stream entries that point at data outside the file (6.1.7.1-3) */
const EXTERNAL_STREAM = ['F', 'FFilter', 'FDecodeParms'];
/** picture depths PDF/A allows (6.2.8-4; an image mask may only be 1, 6.2.8-5) and halftone types (6.2.5-4) */
const DEPTHS = new Set([1, 2, 4, 8, 16]), HALFTONE_TYPES = new Set(['1', '5']);
/** font kinds (6.2.11.2-2), the standard 14 that need no widths (6.2.11.2-4 to 6), font-file kinds (6.2.11.2-7) */
const FONT_KINDS = new Set(['/Type1', '/MMType1', '/TrueType', '/Type3', '/Type0', '/CIDFontType0', '/CIDFontType2']);
const SIMPLE_FONTS = new Set(['/Type1', '/MMType1', '/TrueType', '/Type3']);
const STANDARD14 = new Set(['Times-Roman', 'Times-Bold', 'Times-Italic', 'Times-BoldItalic', 'Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique', 'Courier', 'Courier-Bold', 'Courier-Oblique', 'Courier-BoldOblique', 'Symbol', 'ZapfDingbats']);
const FONT_FILE3 = new Set(['/Type1C', '/CIDFontType0C', '/OpenType']);
/** the predefined CMaps of ISO 32000-1 Table 118: any other CMap must be embedded (6.2.11.3.3-1), and an embedded one
 *  may build only on these (6.2.11.3.3-3) */
const CMAPS = new Set(('GB-EUC-H GB-EUC-V GBpc-EUC-H GBpc-EUC-V GBK-EUC-H GBK-EUC-V GBKp-EUC-H GBKp-EUC-V GBK2K-H GBK2K-V '
  + 'UniGB-UCS2-H UniGB-UCS2-V UniGB-UTF16-H UniGB-UTF16-V B5pc-H B5pc-V HKscs-B5-H HKscs-B5-V ETen-B5-H ETen-B5-V '
  + 'ETenms-B5-H ETenms-B5-V CNS-EUC-H CNS-EUC-V UniCNS-UCS2-H UniCNS-UCS2-V UniCNS-UTF16-H UniCNS-UTF16-V 83pv-RKSJ-H '
  + '90ms-RKSJ-H 90ms-RKSJ-V 90msp-RKSJ-H 90msp-RKSJ-V 90pv-RKSJ-H Add-RKSJ-H Add-RKSJ-V EUC-H EUC-V Ext-RKSJ-H Ext-RKSJ-V '
  + 'H V UniJIS-UCS2-H UniJIS-UCS2-V UniJIS-UCS2-HW-H UniJIS-UCS2-HW-V UniJIS-UTF16-H UniJIS-UTF16-V KSC-EUC-H KSC-EUC-V '
  + 'KSCms-UHC-H KSCms-UHC-V KSCms-UHC-HW-H KSCms-UHC-HW-V KSCpc-EUC-H UniKS-UCS2-H UniKS-UCS2-V UniKS-UTF16-H UniKS-UTF16-V '
  + 'Identity-H Identity-V').split(' '));
const BLENDS = new Set(['/Normal', '/Compatible', '/Multiply', '/Screen', '/Overlay', '/Darken', '/Lighten', '/ColorDodge', '/ColorBurn', '/HardLight', '/SoftLight', '/Difference', '/Exclusion', '/Hue', '/Saturation', '/Color', '/Luminosity']);
const INTENTS = new Set(['/RelativeColorimetric', '/AbsoluteColorimetric', '/Perceptual', '/Saturation']);
/** colourants a DeviceN colour may name without a Colorants entry (6.2.4.4) */
const PROCESS = new Set(['Cyan', 'Magenta', 'Yellow', 'Black', 'None', 'All']);
/** ICC profile classes and colour spaces PDF/A allows for a colour space's profile (6.2.4.2) */
const ICC_CLASSES = new Set(['prtr', 'mntr', 'scnr', 'spac']), ICC_SPACES = new Set(['RGB ', 'CMYK', 'GRAY', 'Lab ']);

/** An action PDF/A does not allow (actions written inside another dictionary are not objects of their own, so links' and
 *  fields' actions are looked at where they are) */
const barred = (o: unknown) => {
  if (!(o instanceof PDFDict)) return false;
  const s = o.get(PDFName.of('S'))?.toString();
  return !!s && (BARRED_ACTIONS.has(s) || (s === '/Named' && !PAGE_TURNS.has(o.get(PDFName.of('N'))?.toString() ?? '')));
};

/** Things that stop a file from being valid PDF/A. Returned as plain sentences. */
export function pdfaProblems(doc: PDFDocument): string[] {
  const out: string[] = [], ctx = doc.context;
  if (ctx.trailerInfo.Encrypt) out.push(t('The file is encrypted. Remove the password first.'));
  const fonts = new Set<string>(), filters = new Set<string>(), keys = new Set<string>();
  let attached = false, actions = false, signed = false;
  const names = (v: unknown) => (v instanceof PDFName ? [v] : v instanceof PDFArray ? v.asArray() : []).map(n => n.toString().slice(1));
  /* colour spaces (arrays, often written inside a page's resources) and halftones, looked at after the walk */
  const spaces = new Set<PDFArray>(), halftones = new Set<PDFDict>();
  /* font dictionaries (with the ones only named in resources, to check their Type) and CMaps that build on another */
  const fontDicts = new Set<PDFDict>(), cmaps = new Set<PDFDict>();
  /* the fonts some content can draw with: those in a resources list (a form's /DR fonts, which only a reader filling a
     field would use, are not counted unless an appearance uses them too; veraPDF does not either, R5B-07) */
  const reached = new Set<PDFDict>();
  const embedded = (f: PDFDict) => { const fd = f.lookup(PDFName.of('FontDescriptor')); return fd instanceof PDFDict && !!(fd.get(PDFName.of('FontFile')) || fd.get(PDFName.of('FontFile2')) || fd.get(PDFName.of('FontFile3'))); };
  const space = (v: unknown) => { if (v instanceof PDFArray) spaces.add(v); else if (v instanceof PDFDict) for (const k of v.keys()) { const s = v.lookup(k); if (s instanceof PDFArray) spaces.add(s); } };
  for (const [, obj] of ctx.enumerateIndirectObjects()) {
    if (obj instanceof PDFArray) spaces.add(obj);
    if (obj instanceof PDFStream) {
      for (const f of names(obj.dict.lookup(PDFName.of('Filter')))) if (!FILTERS.has(f)) filters.add(f);
      for (const k of EXTERNAL_STREAM) if (obj.dict.get(PDFName.of(k))) keys.add(k);
      if (obj.dict.get(PDFName.of('Type'))?.toString() === '/EmbeddedFile') attached = true;
      if (obj.dict.get(PDFName.of('UseCMap'))) cmaps.add(obj.dict);
    }
    const o = obj instanceof PDFStream ? obj.dict : obj;
    if (!(o instanceof PDFDict)) continue;
    space(o.lookup(PDFName.of('ColorSpace')));
    const res = o.lookup(PDFName.of('Resources'));
    if (res instanceof PDFDict) space(res.lookup(PDFName.of('ColorSpace')));
    const rf = res instanceof PDFDict ? res.lookup(PDFName.of('Font')) : undefined;
    if (rf instanceof PDFDict) for (const k of rf.keys()) { const f = rf.lookup(k); if (f instanceof PDFDict) { fontDicts.add(f); reached.add(f); } }
    if (o.get(PDFName.of('Type'))?.toString() === '/Font') fontDicts.add(o);
    if (o.get(PDFName.of('Subtype'))?.toString() === '/Image') {
      const bpc = o.lookup(PDFName.of('BitsPerComponent')), mask = o.lookup(PDFName.of('ImageMask')) === PDFBool.True;
      if (bpc instanceof PDFNumber && (mask ? bpc.asNumber() !== 1 : !DEPTHS.has(bpc.asNumber()))) keys.add(`BitsPerComponent ${bpc.asNumber()}`);
    }
    const ht = o.lookup(PDFName.of('HT'));
    if (ht instanceof PDFDict) halftones.add(ht);
    if (o.get(PDFName.of('HalftoneType'))) halftones.add(o);
    for (const [k, where] of BARRED_KEYS) if (o.get(PDFName.of(k)) && where(o)) keys.add(k);
    if (o.lookup(PDFName.of('Interpolate')) === PDFBool.True) keys.add('Interpolate');
    const bm = o.get(PDFName.of('BM')), ri = o.get(PDFName.of('RI')) ?? (o.get(PDFName.of('Subtype'))?.toString() === '/Image' ? o.get(PDFName.of('Intent')) : undefined);
    if (bm instanceof PDFName && !BLENDS.has(bm.toString())) keys.add(`BM ${bm.toString()}`);
    if (ri instanceof PDFName && !INTENTS.has(ri.toString())) keys.add(`RI ${ri.toString()}`);
    if (barred(o)) actions = true;
    /* (a signature's value: its byte range covers the file as it was signed) */
    if (o.get(PDFName.of('ByteRange')) && o.get(PDFName.of('Contents'))) signed = true;
    if (o.get(PDFName.of('S'))?.toString() === '/JavaScript' || o.get(PDFName.of('JS'))) out.push(t('The file contains JavaScript. Secure Export can remove it.'));
  }
  for (const o of reached) {
    const type = o.get(PDFName.of('Type'))?.toString();
    if (type === '/Font' && o.get(PDFName.of('Subtype'))?.toString() !== '/Type0' && o.get(PDFName.of('Subtype'))?.toString() !== '/Type3') {
      if (!embedded(o)) fonts.add(o.get(PDFName.of('BaseFont'))?.toString().slice(1) ?? 'unknown');
    }
    // a composite (CJK) font is checked through its CIDFont; one written inline in the array is not visited above
    if (type === '/Font' && o.get(PDFName.of('Subtype'))?.toString() === '/Type0') {
      const desc = o.lookup(PDFName.of('DescendantFonts'));
      // lookup, not get: the CIDFont is nearly always an indirect object, and get would give its reference
      const cid = desc instanceof PDFArray ? desc.lookup(0) : undefined;
      if (cid instanceof PDFDict && !embedded(cid)) fonts.add(o.get(PDFName.of('BaseFont'))?.toString().slice(1) ?? 'unknown');
    }
  }
  if (fonts.size) out.push(t('Fonts not embedded: {fonts}. Flatten drawings made with older versions, or print to PDF from the original app with fonts embedded.', { fonts: [...fonts].join(', ') }));
  const form = doc.catalog.lookup(PDFName.of('AcroForm'));
  if (form instanceof PDFDict && form.get(PDFName.of('XFA'))) out.push(t('The form has an XFA part, which PDF/A does not allow.'));
  if (form instanceof PDFDict && form.lookup(PDFName.of('NeedAppearances')) === PDFBool.True) out.push(t('The form asks readers to draw its fields (NeedAppearances), which PDF/A does not allow.'));
  if (doc.catalog.get(PDFName.of('AA')) || barred(doc.catalog.lookup(PDFName.of('OpenAction')))) actions = true;
  // comments and fields: kinds that are barred, ones that do not print or are hidden, and ones with no fixed look of their own
  let media = false, hidden = false, look = false;
  const small: number[] = [];
  const fieldType = (d: PDFDict) => { for (let n: unknown = d, k = 0; n instanceof PDFDict && k < 30; n = n.lookup(PDFName.of('Parent')), k++) { const ft = n.get(PDFName.of('FT')); if (ft) return ft.toString(); } return ''; };
  doc.getPages().forEach((p, i) => {
    const mb = p.getMediaBox();
    if (Math.min(mb.width, mb.height) < 3 || Math.max(mb.width, mb.height) > 14400) small.push(i + 1);
    if (p.node.get(PDFName.of('AA'))) actions = true;
    const annots = p.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) return;
    for (let k = 0; k < annots.size(); k++) {
      const a = annots.lookup(k);
      if (!(a instanceof PDFDict)) continue;
      const sub = a.get(PDFName.of('Subtype'))?.toString() ?? '';
      if (BARRED_ANNOTS.has(sub)) media = true;
      if (sub === '/FileAttachment') attached = true;
      if (sub === '/Widget' && (a.get(PDFName.of('A')) || a.get(PDFName.of('AA')))) actions = true;
      if (barred(a.lookup(PDFName.of('A')))) actions = true;
      const f = (a.lookup(PDFName.of('F')) as PDFNumber | undefined)?.asNumber?.() ?? 0;
      /* (a pop-up needs no F, but one written with it must print and not be hidden, 6.3.2) */
      if (sub === '/Popup') { if (a.get(PDFName.of('F')) && (!(f & 4) || f & (1 | 2 | 32 | 256))) hidden = true; continue; }
      if (!(f & 4) || f & (1 | 2 | 32 | 256)) hidden = true;
      if (sub === '/Link') continue;
      const r = a.lookup(PDFName.of('Rect')), rn = r instanceof PDFArray ? r.asArray().map(v => (v instanceof PDFNumber ? v.asNumber() : 0)) : [0, 0, 0, 0];
      if (rn.length < 4 || rn[0] === rn[2] || rn[1] === rn[3]) continue;
      const ap = a.lookup(PDFName.of('AP')), n = ap instanceof PDFDict ? ap.lookup(PDFName.of('N')) : undefined;
      const button = sub === '/Widget' && fieldType(a) === '/Btn';
      if (!(ap instanceof PDFDict) || !n || ap.get(PDFName.of('R')) || ap.get(PDFName.of('D')) || (button ? n instanceof PDFStream : !(n instanceof PDFStream))) look = true;
    }
  });
  if (media) out.push(t('The file has sound, video, 3D or other media, which PDF/A does not allow.'));
  if (hidden) out.push(t('Some comments or fields are hidden or not set to print, which PDF/A does not allow.'));
  if (look) out.push(t('Some comments or fields have no fixed appearance, or one PDF/A does not allow.'));
  if (actions) out.push(t('The file has actions PDF/A does not allow (opening programs, playing media, resetting forms and the like).'));
  if (filters.size) out.push(t('Some content is compressed in a way PDF/A does not allow ({filters}).', { filters: [...filters].join(', ') }));
  if (attached) out.push(t('The file has attachments: PDF/A-2 allows only attached files that are PDF/A themselves.'));
  if (small.length) out.push(t('Pages {pages} are smaller than 3 or larger than 14,400 units, which PDF/A does not allow.', { pages: small.join(', ') }));
  if (signed) out.push(t('The file is signed: the copy is saved anew, so its signatures no longer match it.'));
  const shapes = fontProblems(fontDicts, cmaps);
  out.push(...shapes, ...colourProblems(spaces, ctx), ...halftoneProblems(halftones, keys), ...layerProblems(doc));
  if (keys.size) out.push(t('The file has entries PDF/A does not allow ({keys}).', { keys: [...keys].join(', ') }));
  return [...new Set(out)];
}

/** DeviceN colours with too many colourants or spot colours not described (6.1.13-9, 6.2.4.4-1), and colour profiles
 *  of a class, colour space or version PDF/A does not allow (6.2.4.2-1: read from the profile's header) */
function colourProblems(spaces: Set<PDFArray>, ctx: PDFContext): string[] {
  const out: string[] = [];
  /* Separations with one name must share their alternate space and tint transform (6.2.4.4-2), those inside DeviceN
     Colorants entries too */
  const seps = new Map<string, PDFArray>();
  const separation = (a: PDFArray) => {
    if (a.get(0)?.toString() !== '/Separation' || a.size() < 4) return;
    const name = a.get(1)?.toString() ?? '', first = seps.get(name);
    if (!first) { seps.set(name, a); return; }
    if (!same(first.get(2), a.get(2), ctx) || !same(first.get(3), a.get(3), ctx)) out.push(t('Spot colours with the same name are set up differently, which PDF/A does not allow.'));
  };
  for (const a of spaces) {
    const kind = a.get(0)?.toString();
    separation(a);
    if (kind === '/DeviceN') {
      const inks = a.lookup(1), attrs = a.size() > 4 ? a.lookup(4) : undefined, cols = attrs instanceof PDFDict ? attrs.lookup(PDFName.of('Colorants')) : undefined;
      if (cols instanceof PDFDict) for (const k of cols.keys()) { const c = cols.lookup(k); if (c instanceof PDFArray) separation(c); }
      if (!(inks instanceof PDFArray)) continue;
      if (inks.size() > 32) out.push(t('A DeviceN colour has more than 32 colourants, which PDF/A does not allow.'));
      const spots = inks.asArray().map(n => n.toString().slice(1)).filter(n => !PROCESS.has(n));
      if (spots.some(n => !(cols instanceof PDFDict && cols.get(PDFName.of(n))))) out.push(t('A spot colour has no Colorants entry, which PDF/A asks for.'));
    } else if (kind === '/ICCBased') {
      const s = a.lookup(1);
      if (!(s instanceof PDFRawStream)) continue;
      let b: Uint8Array | null = null;
      try { b = decodePDFRawStream(s).decode(); } catch { /* said below */ }
      if (!b || b.length < 20) { out.push(t('A colour profile in the file cannot be read, which PDF/A does not allow.')); continue; }
      const tag = (at: number) => String.fromCharCode(...b.subarray(at, at + 4));
      if (!ICC_CLASSES.has(tag(12)) || !ICC_SPACES.has(tag(16)) || b[8] >= 5) out.push(t('A colour profile in the file is of a kind or version PDF/A does not allow.'));
    }
  }
  return out;
}

/** A halftone's transfer function where PDF/A bars it (for the process colours, or a halftone not for one colourant),
 *  or missing where it is needed (for a spot colour) (6.2.5-6). Halftone types other than 1 and 5 (6.2.5-4) and
 *  halftone names (6.2.5-5), also in the parts of a type 5 halftone, are added to the barred entries. */
function halftoneProblems(halftones: Set<PDFDict>, keys: Set<string>): string[] {
  const of = new Map<PDFDict, string>();
  for (const h of halftones) if (h.lookup(PDFName.of('HalftoneType'))?.toString() === '5') for (const k of h.keys()) { const l = h.lookup(k), v = l instanceof PDFStream ? l.dict : l; if (v instanceof PDFDict) of.set(v, k.toString().slice(1)); }
  for (const h of [...halftones, ...of.keys()]) {
    const type = h.lookup(PDFName.of('HalftoneType'))?.toString();
    if (type && !HALFTONE_TYPES.has(type)) keys.add(`HalftoneType ${type}`);
    if (h.get(PDFName.of('HalftoneName'))) keys.add('HalftoneName');
  }
  const wrong = (h: PDFDict, colourant: string | undefined) => {
    if (colourant === 'Default' || h.lookup(PDFName.of('HalftoneType'))?.toString() === '5') return false;
    const tf = !!h.get(PDFName.of('TransferFunction'));
    return colourant === undefined || ['Cyan', 'Magenta', 'Yellow', 'Black'].includes(colourant) ? tf : !tf;
  };
  return [...halftones, ...of.keys()].some(h => wrong(h, of.get(h))) ? [t('A halftone has a transfer function where PDF/A does not allow one, or lacks one it needs.')] : [];
}

/** Two entries of colour spaces are the same: one object, or written the same (a stream with the same bytes) */
function same(a: unknown, b: unknown, ctx: PDFContext, depth = 0): boolean {
  if (a === b || (a instanceof PDFRef && b instanceof PDFRef && String(a) === String(b))) return true;
  const x = a instanceof PDFRef ? ctx.lookup(a) : a, y = b instanceof PDFRef ? ctx.lookup(b) : b;
  if (x instanceof PDFRawStream && y instanceof PDFRawStream) {
    const cx = x.getContents(), cy = y.getContents();
    return x.dict.toString() === y.dict.toString() && cx.length === cy.length && cx.every((v, i) => v === cy[i]);
  }
  if (x instanceof PDFArray && y instanceof PDFArray) return depth < 10 && x.size() === y.size() && x.asArray().every((v, i) => same(v, y.get(i), ctx, depth + 1));
  return !!x && !!y && !(x instanceof PDFStream) && !(y instanceof PDFStream) && String(x) === String(y);
}

/** Font dictionaries PDF/A asks to be complete (6.2.11.2-1 to 7, 6.2.11.3.1-1, 6.2.11.3.2-1, 6.2.11.6-2 and 3), and
 *  CMaps that are neither standard nor embedded, or that build on a CMap that is not standard (6.2.11.3.3-1 and 3) */
function fontProblems(fontDicts: Set<PDFDict>, cmaps: Set<PDFDict>): string[] {
  const out: string[] = [], bad = new Set<string>();
  let cmapBad = false;
  const nm = (v: unknown) => (v instanceof PDFName ? v.toString().slice(1) : '');
  const num = (v: unknown) => (v instanceof PDFNumber ? v.asNumber() : undefined);
  const text = (v: unknown) => (v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : undefined);
  const usesOk = (c: PDFDict) => {
    const u = c.lookup(PDFName.of('UseCMap'));
    if (!u) return true;
    return CMAPS.has(nm(u instanceof PDFStream ? u.dict.lookup(PDFName.of('CMapName')) : u));
  };
  for (const c of cmaps) if (!usesOk(c)) cmapBad = true;
  for (const f of fontDicts) {
    const sub = f.get(PDFName.of('Subtype'))?.toString() ?? '', base = nm(f.lookup(PDFName.of('BaseFont')));
    const fd = f.lookup(PDFName.of('FontDescriptor'));
    const file = fd instanceof PDFDict ? (['FontFile', 'FontFile2', 'FontFile3'].map(k => fd.lookup(PDFName.of(k))).find(v => v instanceof PDFStream) as PDFStream | undefined) : undefined;
    let wrong = f.get(PDFName.of('Type'))?.toString() !== '/Font' || !FONT_KINDS.has(sub) || (sub !== '/Type3' && !base);
    if (SIMPLE_FONTS.has(sub) && !(sub === '/Type1' && STANDARD14.has(base) && !file)) {
      const first = num(f.lookup(PDFName.of('FirstChar'))), last = num(f.lookup(PDFName.of('LastChar'))), w = f.lookup(PDFName.of('Widths'));
      if (first === undefined || last === undefined || !(w instanceof PDFArray) || w.size() !== last - first + 1) wrong = true;
    }
    const ff3 = fd instanceof PDFDict ? fd.lookup(PDFName.of('FontFile3')) : undefined, ff3sub = ff3 instanceof PDFStream ? ff3.dict.get(PDFName.of('Subtype')) : undefined;
    if (ff3sub && !FONT_FILE3.has(ff3sub.toString())) wrong = true;
    if (sub === '/TrueType' && fd instanceof PDFDict) {
      const symbolic = ((num(fd.lookup(PDFName.of('Flags'))) ?? 0) & 4) !== 0, enc = f.lookup(PDFName.of('Encoding'));
      const encName = enc instanceof PDFDict ? nm(enc.lookup(PDFName.of('BaseEncoding'))) : nm(enc);
      if (symbolic ? !!enc : !['MacRomanEncoding', 'WinAnsiEncoding'].includes(encName)) wrong = true;
    }
    if (sub === '/CIDFontType2' && file && !f.get(PDFName.of('CIDToGIDMap'))) wrong = true;
    if (sub === '/Type0') {
      const enc = f.lookup(PDFName.of('Encoding')), desc = f.lookup(PDFName.of('DescendantFonts')), cid = desc instanceof PDFArray ? desc.lookup(0) : undefined;
      if (enc instanceof PDFName ? !CMAPS.has(nm(enc)) : !(enc instanceof PDFStream)) cmapBad = true;
      if (enc instanceof PDFStream && !usesOk(enc.dict)) cmapBad = true;
      const ci = enc instanceof PDFStream ? enc.dict.lookup(PDFName.of('CIDSystemInfo')) : undefined, fi = cid instanceof PDFDict ? cid.lookup(PDFName.of('CIDSystemInfo')) : undefined;
      if (ci instanceof PDFDict && fi instanceof PDFDict) {
        const k = (d: PDFDict, key: string) => text(d.lookup(PDFName.of(key)));
        if (k(ci, 'Registry') !== k(fi, 'Registry') || k(ci, 'Ordering') !== k(fi, 'Ordering') || (num(fi.lookup(PDFName.of('Supplement'))) ?? 0) > (num(ci.lookup(PDFName.of('Supplement'))) ?? 0)) wrong = true;
      }
    }
    if (wrong) bad.add(base || 'unknown');
  }
  if (bad.size) out.push(t('Some fonts are written in a way PDF/A does not allow ({fonts}): an entry is missing or of the wrong kind.', { fonts: [...bad].join(', ') }));
  if (cmapBad) out.push(t('A font\'s character map (CMap) is not a standard one and not embedded, or builds on one that is not standard. PDF/A does not allow this.'));
  return out;
}

/** Layer settings PDF/A asks for: each a name of its own, an order that lists every layer, no automatic states (6.9) */
function layerProblems(doc: PDFDocument): string[] {
  const ocp = doc.catalog.lookup(PDFName.of('OCProperties'));
  if (!(ocp instanceof PDFDict)) return [];
  const more = ocp.lookup(PDFName.of('Configs')), configs = [ocp.lookup(PDFName.of('D')), ...(more instanceof PDFArray ? more.asArray().map((_, i) => more.lookup(i)) : [])].filter((c): c is PDFDict => c instanceof PDFDict);
  const ocgs = ocp.lookup(PDFName.of('OCGs')), all = ocgs instanceof PDFArray ? ocgs.asArray().filter((r): r is PDFRef => r instanceof PDFRef).map(String) : [];
  const listed = (v: unknown, into: Set<string>, depth = 0): Set<string> => {
    if (v instanceof PDFArray && depth < 30) for (const x of v.asArray()) { if (x instanceof PDFRef) into.add(String(x)); listed(doc.context.lookup(x), into, depth + 1); }
    return into;
  };
  const seen = new Set<string>();
  const bad = configs.some(c => {
    const n = c.lookup(PDFName.of('Name')), name = n instanceof PDFString || n instanceof PDFHexString ? n.decodeText() : '';
    const order = c.lookup(PDFName.of('Order')), inOrder = order ? listed(order, new Set()) : null;
    const dup = seen.has(name); seen.add(name);
    return !name || dup || !!c.get(PDFName.of('AS')) || (inOrder !== null && all.some(r => !inOrder.has(r)));
  });
  return bad ? [t('The layer settings break PDF/A\'s rules: each needs its own name, its order must list every layer, and none may switch layers by itself.')] : [];
}

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const { out, problems, printed } = await makePdfa(ctx.controller.current(id).bytes, baseName(ctx.docName()));
  // a copy that fails its own checks is not named as a PDF/A file
  ctx.download(`${baseName(ctx.docName())}-${problems.length ? 'archive-draft' : 'PDFA'}.pdf`, out);
  const short = t('The copy is saved, but these points stop it passing a strict PDF/A validator.');
  /* (with no window to read, these are warnings: a script or an AI app looks there, not in a report) */
  if (ctx.unattended && problems.length) for (const p of [short, ...problems]) ctx.toast(p, 'warn');
  await ctx.report(t('PDF/A-2b copy'), [t('Check'), t('Result')], [
    [t('Colour profile (sRGB output intent)'), t('Added')], [t('PDF/A identification metadata'), t('Added')], [t('File ID'), t('Present')],
    ...(printed ? [[t('Comments and links set to print'), t('Done')]] : []),
    ...(ctx.unattended ? [] : problems.map(p => [t('Needs attention'), p])),
  ], problems.length ? (ctx.unattended ? undefined : short) : t('The copy is saved. For legal archiving, confirm it with a validator such as veraPDF.'));
}

/** Comments, links and fields that are shown but not set to print get the Print flag (PDF/A asks it of every one but
 *  pop-ups); hidden ones are left as they are and reported. Returns how many were set. */
function setToPrint(doc: PDFDocument): number {
  let n = 0;
  const F = PDFName.of('F');
  for (const p of doc.getPages()) {
    const annots = p.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    for (let k = 0; k < annots.size(); k++) {
      const a = annots.lookup(k);
      if (!(a instanceof PDFDict) || a.get(PDFName.of('Subtype'))?.toString() === '/Popup') continue;
      const v = a.lookup(F), f = v instanceof PDFNumber ? v.asNumber() : 0;
      /* (Hidden 2 and NoView 32: not shown on screen either, so not made to print) */
      if (f & (2 | 4 | 32)) continue;
      a.set(F, PDFNumber.of(f | 4));
      n++;
    }
  }
  return n;
}

/** Text for the XMP: XML's special characters escaped, and control characters XML does not allow left out. */
const noControls = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
function xmpText(s: string): string {
  return noControls(s).replace(/[<&>]/g, c => ({ '<': '&lt;', '&': '&amp;', '>': '&gt;' }[c]!));
}

/** Used by the tool and by Workflow Studio. */
export async function makePdfa(bytes: Uint8Array, fallbackTitle: string): Promise<{ out: Uint8Array; problems: string[]; printed: number }> {
  // read even when encrypted, so the answer is the plain one below and not the PDF library's own error
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  if (doc.isEncrypted) throw new OperationError(t('This file is encrypted, so it cannot become PDF/A. Remove the password first (Unlock), then try again.'));
  /* (control characters XML does not allow are left out of the properties too, so they still match the XMP) */
  const title = noControls(doc.getTitle() || fallbackTitle);
  const ctxp = doc.context;
  const icc = ctxp.flateStream(srgbIcc(), { N: 3 });
  const intent = ctxp.obj({ Type: 'OutputIntent', S: 'GTS_PDFA1', OutputConditionIdentifier: PDFString.of('sRGB'), Info: PDFString.of('sRGB IEC61966-2.1'), DestOutputProfile: ctxp.register(icc) });
  doc.catalog.set(PDFName.of('OutputIntents'), ctxp.obj([ctxp.register(intent)]));
  const iso = (d: Date) => d.toISOString().replace(/\.\d+Z$/, 'Z');
  // the document keeps when it was first made; only the change date is now (both written the same in the properties
  // and the XMP, as PDF/A requires)
  const nowD = new Date(), made = infoDate(doc, 'CreationDate') ?? nowD, now = iso(nowD), created = iso(made);
  const esc = xmpText;
  /* the document's author, subject and keywords, written the same in the XMP (PDF/A asks the two to match) */
  const clean = (v: string | undefined, set: (x: string) => void) => { if (v === undefined) return v; const c = noControls(v); if (c !== v) set(c); return c; };
  const author = clean(doc.getAuthor(), x => doc.setAuthor(x)), subject = clean(doc.getSubject(), x => doc.setSubject(x)), keywords = clean(doc.getKeywords(), x => doc.setKeywords([x]));
  const more = `${author ? `<dc:creator><rdf:Seq><rdf:li>${esc(author)}</rdf:li></rdf:Seq></dc:creator>` : ''}${subject ? `<dc:description><rdf:Alt><rdf:li xml:lang="x-default">${esc(subject)}</rdf:li></rdf:Alt></dc:description>` : ''}${keywords ? `<pdf:Keywords>${esc(keywords)}</pdf:Keywords>` : ''}`;
  const xmp = `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><pdfaid:part>2</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${esc(title)}</rdf:li></rdf:Alt></dc:title><xmp:CreateDate>${created}</xmp:CreateDate><xmp:ModifyDate>${now}</xmp:ModifyDate>${more}<xmp:CreatorTool>PDFBrick</xmp:CreatorTool><pdf:Producer>PDFBrick</pdf:Producer></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
  const meta = ctxp.stream(new TextEncoder().encode(xmp), { Type: 'Metadata', Subtype: 'XML' });
  doc.catalog.set(PDFName.of('Metadata'), ctxp.register(meta));
  doc.setTitle(title); doc.setProducer('PDFBrick'); doc.setCreator('PDFBrick'); doc.setCreationDate(made); doc.setModificationDate(nowD);
  if (!ctxp.trailerInfo.ID) { const r = crypto.getRandomValues(new Uint8Array(16)); const h = PDFHexString.of([...r].map(b => b.toString(16).padStart(2, '0')).join('')); ctxp.trailerInfo.ID = ctxp.obj([h, h]); }
  const printed = setToPrint(doc);
  /* LZW (inline pictures too) made Flate, metadata that is not XMP taken out, pop-ups' F put right (R5B-06) */
  const limits = await import('./pdfa-limits');
  limits.fixLimits(doc);
  // deleted pages and objects left over from earlier saves are not carried into the archive copy, so they are not checked
  collectGarbage(doc);
  const problems = [...pdfaProblems(doc), ...limits.limitProblems(doc)];
  // the rules that need the embedded font programs themselves (glyphs, widths, cmaps, CharSet and CIDSet)
  problems.push(...await (await import('./pdfa-fonts')).fontProgramProblems(doc));
  // colour in CMYK needs a CMYK profile; the copy has only sRGB
  try {
    const { drawnOf } = await import('../../inspect/preflight'), cmyk = [...(await drawnOf(doc)).cmyk];
    if (cmyk.length) problems.push(t('Pages {pages} use CMYK colour, but the copy has only an sRGB colour profile.', { pages: cmyk.slice(0, 8).join(', ') }));
  } catch { /* content that cannot be read: the other checks stand */ }
  return { out: await doc.save({ useObjectStreams: false }), problems, printed };
}
