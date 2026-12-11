// Round-3 follow-up PDFA-rest: the PDF/A-2b rules still missing from the check (src/tools/convert/pdfa.ts pdfaProblems):
// picture depths (T32-1, 6.2.8-4/5), halftone types and names, TR2, external streams (T31-7, 6.2.5-2/4/5, 6.1.7.1-3),
// same-name spot colours (T32-4, 6.2.4.4-2), font dictionary shapes (T32-5, 6.2.11.2, 6.2.11.3.1-1, 6.2.11.3.2-1,
// 6.2.11.3.3-1, 6.2.11.6-2/3) and CMaps built on a non-standard CMap (T33-1, 6.2.11.3.3-3).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument, PDFName, PDFString, PDFRef, PDFDict } from 'pdf-lib';
import { pdfaProblems } from '../src/tools/convert/pdfa';

async function base() { const d = await PDFDocument.create(); d.addPage([612, 792]); return d; }
const has = (d: PDFDocument, re: RegExp) => pdfaProblems(d).some(p => re.test(p));
const entries = (d: PDFDocument) => pdfaProblems(d).find(p => /entries PDF\/A does not allow/.test(p)) ?? '';
function colourSpaces(d: PDFDocument, cs: Record<string, unknown>) {
  d.getPage(0).node.set(PDFName.of('Resources'), d.context.obj({ ColorSpace: d.context.obj(cs as never) }));
}
/** an embedded simple TrueType font, complete as PDF/A asks, with changes */
function trueType(d: PDFDocument, change: Record<string, unknown> = {}, flags = 32) {
  const file = d.context.register(d.context.flateStream(new Uint8Array([0, 1, 0, 0]), {}));
  const fd = d.context.register(d.context.obj({ Type: 'FontDescriptor', FontName: 'Demo', Flags: flags, FontFile2: file }));
  const f = { Type: 'Font', Subtype: 'TrueType', BaseFont: 'Demo', FirstChar: 32, LastChar: 34, Widths: [250, 300, 400], Encoding: 'WinAnsiEncoding', FontDescriptor: fd, ...change };
  for (const k of Object.keys(f)) if ((f as Record<string, unknown>)[k] === undefined) delete (f as Record<string, unknown>)[k];
  const ref = d.context.register(d.context.obj(f as never));
  d.getPage(0).node.set(PDFName.of('Resources'), d.context.obj({ Font: d.context.obj({ F1: ref }) }));
  return ref;
}
/** a composite font with an embedded TrueType CIDFont, complete as PDF/A asks, with changes to the font or the CIDFont */
function type0(d: PDFDocument, font: Record<string, unknown> = {}, cidFont: Record<string, unknown> = {}) {
  const file = d.context.register(d.context.flateStream(new Uint8Array([0, 1, 0, 0]), {}));
  const fd = d.context.register(d.context.obj({ Type: 'FontDescriptor', FontName: 'DemoCID', Flags: 4, FontFile2: file }));
  const info = { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 };
  const c = { Type: 'Font', Subtype: 'CIDFontType2', BaseFont: 'DemoCID', CIDSystemInfo: info, FontDescriptor: fd, CIDToGIDMap: 'Identity', ...cidFont };
  for (const k of Object.keys(c)) if ((c as Record<string, unknown>)[k] === undefined) delete (c as Record<string, unknown>)[k];
  const cid = d.context.register(d.context.obj(c as never));
  d.context.register(d.context.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: 'DemoCID', Encoding: 'Identity-H', DescendantFonts: [cid], ...font } as never));
}

describe('a clean file still passes', () => {
  it('pictures, halftones, spot colours and fonts written as PDF/A asks give no report', async () => {
    const d = await base(), tint = d.context.register(d.context.obj({ FunctionType: 2, Domain: [0, 1], C0: [0, 0, 0, 0], C1: [1, 0, 0, 0], N: 1 }));
    d.context.register(d.context.stream('', { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, BitsPerComponent: 16, ColorSpace: 'DeviceGray' }));
    d.context.register(d.context.stream('', { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, BitsPerComponent: 1, ImageMask: true }));
    d.context.register(d.context.obj({ Type: 'ExtGState', TR2: 'Default', HT: { Type: 'Halftone', HalftoneType: 1, Frequency: 60, Angle: 45, SpotFunction: 'Round' } }));
    const sep = () => d.context.obj([PDFName.of('Separation'), PDFName.of('Spot1'), PDFName.of('DeviceCMYK'), tint]);
    colourSpaces(d, { CS0: sep(), CS1: sep() });
    trueType(d);
    type0(d);
    expect(pdfaProblems(d)).toEqual([]);
  });
  it('a font embedded by the PDF library itself passes', async () => {
    const d = await base(), fontkit = (await import('@pdf-lib/fontkit')).default;
    d.registerFontkit(fontkit);
    const f = await d.embedFont(new Uint8Array(readFileSync('public/fonts/NotoSansMono_400Regular.ttf')), { subset: true });
    d.getPage(0).drawText('Hello', { font: f, size: 12 });
    const back = await PDFDocument.load(await d.save());
    expect(pdfaProblems(back)).toEqual([]);
  });
});

describe('picture depths (T32-1, 6.2.8-4 and 6.2.8-5)', () => {
  it('a picture of 12 bits per component is reported', async () => {
    const d = await base(); d.context.register(d.context.stream('', { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, BitsPerComponent: 12, ColorSpace: 'DeviceGray' }));
    expect(entries(d)).toContain('BitsPerComponent 12');
  });
  it('an image mask of 8 bits is reported', async () => {
    const d = await base(); d.context.register(d.context.stream('', { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, BitsPerComponent: 8, ImageMask: true }));
    expect(entries(d)).toContain('BitsPerComponent 8');
  });
});

describe('graphics states, halftones and external streams (T31-7)', () => {
  it('a TR2 other than Default is reported (6.2.5-2)', async () => {
    const d = await base(); d.context.register(d.context.obj({ Type: 'ExtGState', TR2: 'Identity' }));
    expect(entries(d)).toContain('TR2');
  });
  it('a halftone of type 6 is reported, also as a part of a type 5 halftone (6.2.5-4)', async () => {
    const d = await base(); d.context.register(d.context.stream('', { Type: 'Halftone', HalftoneType: 6, Width: 1, Height: 1 }));
    expect(entries(d)).toContain('HalftoneType 6');
    const e = await base();
    e.context.register(e.context.obj({ Type: 'ExtGState', HT: { Type: 'Halftone', HalftoneType: 5, Default: { Type: 'Halftone', HalftoneType: 10, Xsquare: 1, Ysquare: 1 } } }));
    expect(entries(e)).toContain('HalftoneType 10');
  });
  it('a halftone with a name is reported (6.2.5-5)', async () => {
    const d = await base(); d.context.register(d.context.obj({ Type: 'ExtGState', HT: { Type: 'Halftone', HalftoneType: 1, HalftoneName: PDFString.of('Mine'), Frequency: 60, Angle: 45, SpotFunction: 'Round' } }));
    expect(entries(d)).toContain('HalftoneName');
  });
  it('a stream with FFilter or FDecodeParms is reported (6.1.7.1-3)', async () => {
    const d = await base(); d.context.register(d.context.stream('', { FFilter: 'FlateDecode' }));
    expect(entries(d)).toContain('FFilter');
    const e = await base(); e.context.register(e.context.stream('', { FDecodeParms: {} }));
    expect(entries(e)).toContain('FDecodeParms');
  });
});

describe('spot colours with one name (T32-4, 6.2.4.4-2)', () => {
  it('two Spot1 colours with different alternate spaces are reported', async () => {
    const d = await base(), tint = d.context.register(d.context.obj({ FunctionType: 2, Domain: [0, 1], N: 1 }));
    colourSpaces(d, {
      CS0: d.context.obj([PDFName.of('Separation'), PDFName.of('Spot1'), PDFName.of('DeviceCMYK'), tint]),
      CS1: d.context.obj([PDFName.of('Separation'), PDFName.of('Spot1'), PDFName.of('DeviceRGB'), tint]),
    });
    expect(has(d, /same name/)).toBe(true);
  });
  it('a Spot1 in a DeviceN Colorants entry with another tint transform is reported', async () => {
    const d = await base(), t1 = d.context.register(d.context.obj({ FunctionType: 2, Domain: [0, 1], C1: [1, 0, 0, 0], N: 1 })), t2 = d.context.register(d.context.obj({ FunctionType: 2, Domain: [0, 1], C1: [0, 1, 0, 0], N: 1 }));
    const inner = d.context.obj([PDFName.of('Separation'), PDFName.of('Spot1'), PDFName.of('DeviceCMYK'), t2]);
    colourSpaces(d, {
      CS0: d.context.obj([PDFName.of('Separation'), PDFName.of('Spot1'), PDFName.of('DeviceCMYK'), t1]),
      CS1: d.context.obj([PDFName.of('DeviceN'), [PDFName.of('Spot1')], PDFName.of('DeviceCMYK'), t1, { Colorants: { Spot1: inner } }]),
    });
    expect(has(d, /same name/)).toBe(true);
  });
});

describe('font dictionaries (T32-5)', () => {
  it('a font named in resources whose Type is not Font is reported (6.2.11.2-1)', async () => {
    const d = await base(); trueType(d, { Type: 'Fnt' });
    expect(has(d, /fonts are written.*Demo/)).toBe(true);
  });
  it('a font of an unknown kind is reported (6.2.11.2-2)', async () => {
    const d = await base(); trueType(d, { Subtype: 'OpenType' });
    expect(has(d, /fonts are written/)).toBe(true);
  });
  it('a font with no BaseFont is reported (6.2.11.2-3)', async () => {
    const d = await base(); trueType(d, { BaseFont: undefined });
    expect(has(d, /fonts are written/)).toBe(true);
  });
  it('a simple font with no FirstChar, no LastChar, or widths of the wrong count is reported (6.2.11.2-4 to 6)', async () => {
    for (const change of [{ FirstChar: undefined }, { LastChar: undefined }, { Widths: [250, 300] }, { Widths: undefined }]) {
      const d = await base(); trueType(d, change);
      expect(has(d, /fonts are written/)).toBe(true);
    }
  });
  it('a font file of an unknown kind is reported (6.2.11.2-7)', async () => {
    const d = await base(), fd = d.context.lookup(trueType(d), PDFDict).lookup(PDFName.of('FontDescriptor'), PDFDict);
    fd.set(PDFName.of('FontFile3'), d.context.register(d.context.stream('', { Subtype: 'Type2' })));
    expect(has(d, /fonts are written/)).toBe(true);
  });
  it('a CIDFont whose CIDSystemInfo does not match its embedded CMap is reported (6.2.11.3.1-1)', async () => {
    const d = await base();
    const cmap = d.context.register(d.context.stream('', { Type: 'CMap', CMapName: 'Mine', CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Japan1'), Supplement: 2 } }));
    type0(d, { Encoding: cmap });
    expect(has(d, /fonts are written/)).toBe(true);
  });
  it('an embedded TrueType CIDFont with no CIDToGIDMap is reported (6.2.11.3.2-1)', async () => {
    const d = await base(); type0(d, {}, { CIDToGIDMap: undefined });
    expect(has(d, /fonts are written.*DemoCID/)).toBe(true);
  });
  it('a composite font naming a CMap that is not standard, and not embedded, is reported (6.2.11.3.3-1)', async () => {
    const d = await base(); type0(d, { Encoding: 'MyCustomCMap' });
    expect(has(d, /character map/)).toBe(true);
    const e = await base(); type0(e, { Encoding: '90ms-RKSJ-H' });
    expect(has(e, /character map/)).toBe(false);
  });
  it('a TrueType font that is not symbolic with another encoding, or symbolic with one, is reported (6.2.11.6-2 and 3)', async () => {
    const d = await base(); trueType(d, { Encoding: 'StandardEncoding' });
    expect(has(d, /fonts are written/)).toBe(true);
    const e = await base(); trueType(e, {}, 4);
    expect(has(e, /fonts are written/)).toBe(true);
    const ok = await base(); trueType(ok, { Encoding: undefined }, 4);
    expect(has(ok, /fonts are written/)).toBe(false);
  });
});

describe('CMaps built on another (T33-1, 6.2.11.3.3-3)', () => {
  it('an embedded CMap whose UseCMap names a CMap that is not standard is reported; a standard one passes', async () => {
    for (const [use, bad] of [['MyOtherCustomCMap', true], ['Identity-H', false]] as const) {
      const d = await base();
      const cmap = d.context.register(d.context.stream('', { Type: 'CMap', CMapName: 'Mine', UseCMap: use, CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 } }));
      type0(d, { Encoding: cmap });
      expect(has(d, /character map/)).toBe(bad);
    }
  });
  it('a UseCMap that is an embedded CMap with a name that is not standard is reported', async () => {
    const d = await base(), other: PDFRef = d.context.register(d.context.stream('', { Type: 'CMap', CMapName: 'Other' }));
    d.context.register(d.context.stream('', { Type: 'CMap', CMapName: 'Mine', UseCMap: other }));
    expect(has(d, /character map/)).toBe(true);
  });
});
