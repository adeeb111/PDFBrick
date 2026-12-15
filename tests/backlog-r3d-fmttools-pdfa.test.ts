// Round-3 backlog, approved decisions T31-4, T32-4, T32-9, T33-2: PDF/A-2b rules that are a few lines each, added to
// the check (src/tools/convert/pdfa.ts pdfaProblems): layer settings, DeviceN colourants, colour profile headers,
// halftone transfer functions.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFString, PDFDict } from 'pdf-lib';
import { pdfaProblems } from '../src/tools/convert/pdfa';

async function base() { const d = await PDFDocument.create(); d.addPage([612, 792]); return d; }
const has = (d: PDFDocument, re: RegExp) => pdfaProblems(d).some(p => re.test(p));
/** a colour space written inside the first page's resources, as print files do */
function colourSpace(d: PDFDocument, name: string, cs: unknown) {
  d.getPage(0).node.set(PDFName.of('Resources'), d.context.obj({ ColorSpace: d.context.obj({ [name]: cs } as never) }));
}

describe('layer settings (T31-4, 6.9)', () => {
  async function layered(config: Record<string, unknown>, order = true) {
    const d = await base(), a = d.context.register(d.context.obj({ Type: 'OCG', Name: PDFString.of('A') })), b = d.context.register(d.context.obj({ Type: 'OCG', Name: PDFString.of('B') }));
    d.catalog.set(PDFName.of('OCProperties'), d.context.obj({ OCGs: [a, b], D: d.context.obj({ ...(order ? { Order: [a, b] } : {}), ...config } as never) }));
    return { d, a };
  }
  it('a named default with every layer in its order passes', async () => {
    expect(has((await layered({ Name: PDFString.of('Default') })).d, /layer settings/)).toBe(false);
    expect(has((await layered({ Name: PDFString.of('Default') }, false)).d, /layer settings/)).toBe(false);
  });
  it('no name, an /AS entry, or a layer missing from the order is reported', async () => {
    expect(has((await layered({})).d, /layer settings/)).toBe(true);
    expect(has((await layered({ Name: PDFString.of('D'), AS: [] })).d, /layer settings/)).toBe(true);
    const { d, a } = await layered({ Name: PDFString.of('D') }, false);
    (d.catalog.lookup(PDFName.of('OCProperties'), PDFDict).lookup(PDFName.of('D'), PDFDict)).set(PDFName.of('Order'), d.context.obj([a]));
    expect(has(d, /layer settings/)).toBe(true);
  });
  it('two settings with one name are reported', async () => {
    const { d } = await layered({ Name: PDFString.of('Same') });
    d.catalog.lookup(PDFName.of('OCProperties'), PDFDict).set(PDFName.of('Configs'), d.context.obj([d.context.obj({ Name: PDFString.of('Same') })]));
    expect(has(d, /layer settings/)).toBe(true);
  });
});

describe('DeviceN colours (T32-4, 6.1.13-9 and 6.2.4.4-1)', () => {
  it('a spot colour with no Colorants entry is reported; one with it passes', async () => {
    const d = await base(), tint = d.context.register(d.context.obj({ FunctionType: 2, Domain: [0, 1], N: 1 }));
    colourSpace(d, 'CS0', d.context.obj([PDFName.of('DeviceN'), [PDFName.of('PANTONE123'), PDFName.of('Black')], PDFName.of('DeviceCMYK'), tint]));
    expect(has(d, /Colorants/)).toBe(true);
    const sep = d.context.obj([PDFName.of('Separation'), PDFName.of('PANTONE123'), PDFName.of('DeviceCMYK'), tint]);
    colourSpace(d, 'CS0', d.context.obj([PDFName.of('DeviceN'), [PDFName.of('PANTONE123'), PDFName.of('Black')], PDFName.of('DeviceCMYK'), tint, { Colorants: { PANTONE123: sep } }]));
    expect(has(d, /Colorants/)).toBe(false);
  });
  it('more than 32 colourants are reported', async () => {
    const d = await base(), tint = d.context.register(d.context.obj({ FunctionType: 2, Domain: [0, 1], N: 1 }));
    colourSpace(d, 'CS0', d.context.obj([PDFName.of('DeviceN'), Array.from({ length: 33 }, () => PDFName.of('Black')), PDFName.of('DeviceCMYK'), tint]));
    expect(has(d, /more than 32 colourants/)).toBe(true);
  });
});

describe('colour profile headers (T33-2, 6.2.4.2-1)', () => {
  function profile(cls: string, space: string, major = 2) {
    const b = new Uint8Array(128); b[8] = major;
    [...cls].forEach((c, i) => { b[12 + i] = c.charCodeAt(0); });
    [...space].forEach((c, i) => { b[16 + i] = c.charCodeAt(0); });
    return b;
  }
  it('a link profile, an XYZ profile or a version 5 profile is reported; a screen RGB profile passes', async () => {
    for (const [cls, sp, v, bad] of [['link', 'RGB ', 2, true], ['mntr', 'XYZ ', 2, true], ['mntr', 'RGB ', 5, true], ['mntr', 'RGB ', 2, false], ['prtr', 'CMYK', 4, false]] as const) {
      const d = await base(), s = d.context.register(d.context.flateStream(profile(cls, sp, v), { N: 3 }));
      colourSpace(d, 'CS0', d.context.obj([PDFName.of('ICCBased'), s]));
      expect(has(d, /colour profile/)).toBe(bad);
    }
  });
});

describe('halftone transfer functions (T32-9, 6.2.5-6)', () => {
  async function screen(entries: Record<string, unknown>) {
    const d = await base(), fn = d.context.register(d.context.obj({ FunctionType: 2, Domain: [0, 1], N: 1 }));
    const h1 = (tf: boolean) => d.context.obj({ Type: 'Halftone', HalftoneType: 1, Frequency: 60, Angle: 45, SpotFunction: PDFName.of('Round'), ...(tf ? { TransferFunction: fn } : {}) });
    const ht = d.context.obj({ Type: 'Halftone', HalftoneType: 5, Default: h1(false), ...Object.fromEntries(Object.entries(entries).map(([k, tf]) => [k, h1(!!tf)])) } as never);
    d.context.register(d.context.obj({ Type: 'ExtGState', HT: ht }));
    return d;
  }
  it('a process colour with one, or a spot colour without one, is reported', async () => {
    expect(has(await screen({ Cyan: true }), /halftone/)).toBe(true);
    expect(has(await screen({ Spot1: false }), /halftone/)).toBe(true);
  });
  it('a process colour without one and a spot colour with one pass', async () => {
    expect(has(await screen({ Cyan: false, Spot1: true }), /halftone/)).toBe(false);
  });
});
