// Round-3 follow-up T32-5b: the PDF/A-2b font rules that need the embedded font program (src/tools/convert/pdfa-fonts.ts
// fontProgramProblems, run by makePdfa): a program that cannot be read, glyphs drawn that the program lacks or that
// are .notdef (6.2.11.4.1-2, 6.2.11.8), widths that differ from the program's (6.2.11.5), a TrueType font's cmap
// subtables and Differences names (6.2.11.6-1, -2, -4), CharSet and CIDSet lists (6.2.11.4.2), and the limits on a
// large file. Fonts are real ones embedded with pdf-lib and fontkit (Noto Sans Mono, OFL), and a small Type 1 font
// written here.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFString } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { fontProgramProblems } from '../src/tools/convert/pdfa-fonts';
import { makePdfa } from '../src/tools/convert/pdfa';

const NOTO = new Uint8Array(readFileSync('public/fonts/NotoSansMono_400Regular.ttf'));
const reload = async (d: PDFDocument) => PDFDocument.load(await d.save());
const problems = async (d: PDFDocument) => fontProgramProblems(await reload(d));
const has = (ps: string[], re: RegExp) => ps.some(p => re.test(p));
const hex = (s: string) => [...s].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');

/** a page drawn with Noto Sans Mono, embedded by pdf-lib (a Type0 font with a TrueType CIDFont) */
async function libFont(text = 'Hello', subset = true) {
  const d = await PDFDocument.create();
  d.registerFontkit(fontkit);
  const f = await d.embedFont(NOTO, { subset });
  d.addPage([300, 200]).drawText(text, { font: f, size: 12, x: 20, y: 100 });
  const back = await reload(d);
  const fonts = back.getPage(0).node.Resources()!.lookup(PDFName.of('Font'), PDFDict);
  const key = fonts.keys()[0].decodeText(), font = fonts.lookup(PDFName.of(key), PDFDict);
  const cid = font.lookup(PDFName.of('DescendantFonts'), PDFArray).lookup(0, PDFDict);
  return { d: back, key, font, cid };
}
const addContent = (d: PDFDocument, src: string) => d.getPage(0).node.addContentStream(d.context.register(d.context.stream(src)));

/** a simple TrueType font with the whole Noto Sans Mono program, its widths taken from the program */
function simpleTT(d: PDFDocument, o: { flags?: number; encoding?: unknown; program?: Uint8Array; widths?: (w: number[]) => void; text?: string } = {}) {
  const fk = fontkit.create(NOTO), widths: number[] = [];
  for (let c = 32; c <= 126; c++) widths.push(Math.round(fk.glyphForCodePoint(c).advanceWidth * 1000 / fk.unitsPerEm));
  o.widths?.(widths);
  const file = d.context.register(d.context.flateStream(o.program ?? NOTO, { Length1: (o.program ?? NOTO).length }));
  const fd = d.context.register(d.context.obj({ Type: 'FontDescriptor', FontName: 'NotoSansMono', Flags: o.flags ?? 32, FontBBox: [0, -300, 600, 1000], ItalicAngle: 0, Ascent: 1000, Descent: -300, CapHeight: 700, StemV: 80, FontFile2: file }));
  const f: Record<string, unknown> = { Type: 'Font', Subtype: 'TrueType', BaseFont: 'NotoSansMono', FirstChar: 32, LastChar: 126, Widths: widths, FontDescriptor: fd };
  if (o.encoding !== null) f.Encoding = o.encoding ?? 'WinAnsiEncoding';
  const page = d.addPage([300, 200]);
  page.node.set(PDFName.of('Resources'), d.context.obj({ Font: { F1: d.context.register(d.context.obj(f as never)) } }));
  page.node.set(PDFName.of('Contents'), d.context.register(d.context.stream(`BT /F1 12 Tf 20 100 Td <${o.text ?? hex('Hello')}> Tj ET`)));
  return d;
}

/* ---- a small Type 1 font: glyphs A (600 wide) and B (500 wide) ---- */
const t1num = (v: number) => (v >= -107 && v <= 107 ? [v + 139] : [247 + ((v - 108) >> 8), (v - 108) & 255]);
function encrypt(plain: number[], r: number) { const out: number[] = []; for (const p of plain) { const c = p ^ (r >> 8); r = ((c + r) * 52845 + 22719) & 0xffff; out.push(c); } return out; }
function type1Program(glyphs: [string, number][]) {
  const enc = (s: string) => [...s].map(c => c.charCodeAt(0));
  const clear = enc('%!PS-AdobeFont-1.0: Demo 001\n/FontMatrix [0.001 0 0 0.001 0 0] readonly def\n/Encoding StandardEncoding def\ncurrentfile eexec\n');
  let priv = enc('dup /Private 8 dict dup begin /lenIV 4 def end\n/CharStrings ' + glyphs.length + ' dict dup begin\n');
  for (const [name, w] of glyphs) {
    const cs = encrypt([0, 0, 0, 0, ...t1num(0), ...t1num(w), 13, 14], 4330);
    priv = [...priv, ...enc(`/${name} ${cs.length} RD `), ...cs, ...enc(' ND\n')];
  }
  priv = [...priv, ...enc('end\nmark currentfile closefile\n')];
  const body = encrypt([0, 0, 0, 0, ...priv], 55665);
  return { bytes: new Uint8Array([...clear, ...body]), l1: clear.length, l2: body.length };
}
function type1(d: PDFDocument, o: { charSet?: string; text?: string; widths?: number[] } = {}) {
  const p = type1Program([['.notdef', 0], ['A', 600], ['B', 500]]);
  const file = d.context.register(d.context.flateStream(p.bytes, { Length1: p.l1, Length2: p.l2, Length3: 0 }));
  const desc: Record<string, unknown> = { Type: 'FontDescriptor', FontName: 'ABCDEF+Demo', Flags: 32, FontBBox: [0, 0, 600, 700], ItalicAngle: 0, Ascent: 700, Descent: 0, CapHeight: 700, StemV: 80, FontFile: file };
  if (o.charSet) desc.CharSet = PDFString.of(o.charSet);
  const font = d.context.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'ABCDEF+Demo', FirstChar: 65, LastChar: 66, Widths: o.widths ?? [600, 500], FontDescriptor: d.context.register(d.context.obj(desc as never)) });
  const page = d.addPage([300, 200]);
  page.node.set(PDFName.of('Resources'), d.context.obj({ Font: { F1: d.context.register(font) } }));
  page.node.set(PDFName.of('Contents'), d.context.register(d.context.stream(`BT /F1 12 Tf 20 100 Td (${o.text ?? 'ABBA'}) Tj ET`)));
  return d;
}

describe('fonts written as PDF/A asks pass', () => {
  it('a font pdf-lib embeds, subset or whole, gives no report', async () => {
    expect(await fontProgramProblems((await libFont()).d)).toEqual([]);
    expect(await fontProgramProblems((await libFont('Mono 0123', false)).d)).toEqual([]);
  });
  it('a simple TrueType font and a Type 1 font with their programs give no report', async () => {
    expect(await problems(simpleTT(await PDFDocument.create()))).toEqual([]);
    expect(await problems(type1(await PDFDocument.create(), { charSet: '/A/B' }))).toEqual([]);
  });
});

describe('a font program that cannot be read', () => {
  it('is reported by name', async () => {
    const d = simpleTT(await PDFDocument.create(), { program: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]) });
    const ps = await problems(d);
    expect(has(ps, /cannot be read \(NotoSansMono\)/)).toBe(true);
  });
});

describe('every glyph drawn is in the program and is not .notdef (6.2.11.4.1-2, 6.2.11.8)', () => {
  it('a CID beyond the subset\'s glyphs is reported', async () => {
    const { d, key } = await libFont();
    addContent(d, `BT /${key} 12 Tf 20 50 Td <0FFF> Tj ET`);
    expect(has(await problems(d), /no glyph for/)).toBe(true);
  });
  it('the same CID in invisible text (mode 3) is not', async () => {
    const { d, key } = await libFont();
    addContent(d, `BT 3 Tr /${key} 12 Tf 20 50 Td <0FFF> Tj ET`);
    expect(await problems(d)).toEqual([]);
  });
  it('a code that falls on .notdef in a simple TrueType font is reported', async () => {
    expect(has(await problems(simpleTT(await PDFDocument.create(), { text: hex('Hi') + '01' })), /no glyph for.*NotoSansMono/)).toBe(true);
  });
  it('a Type 1 glyph name the program lacks is reported', async () => {
    expect(has(await problems(type1(await PDFDocument.create(), { text: 'ABC' })), /no glyph for.*Demo/)).toBe(true);
  });
});

describe('widths agree with the program (6.2.11.5)', () => {
  it('a changed Widths entry is reported', async () => {
    const d = simpleTT(await PDFDocument.create(), { widths: w => { w['H'.charCodeAt(0) - 32] += 50; } });
    expect(has(await problems(d), /widths that differ.*NotoSansMono/)).toBe(true);
  });
  it('a changed W entry of a composite font is reported, a change under one unit is not', async () => {
    const { d, cid } = await libFont();
    const w = cid.lookup(PDFName.of('W'), PDFArray), inner = w.lookup(1, PDFArray), v = (inner.lookup(0) as PDFNumber).asNumber();
    inner.set(0, PDFNumber.of(v + 0.5));
    expect(await problems(d)).toEqual([]);
    inner.set(0, PDFNumber.of(v + 40));
    expect(has(await problems(d), /widths that differ/)).toBe(true);
  });
  it('a Type 1 width that differs from its charstring is reported', async () => {
    expect(has(await problems(type1(await PDFDocument.create(), { widths: [600, 520] })), /widths that differ.*Demo/)).toBe(true);
  });
});

describe('a TrueType font\'s cmap and glyph names (6.2.11.6)', () => {
  it('a non-symbolic font whose program has no cmap is reported', async () => {
    const p = NOTO.slice(), v = new DataView(p.buffer), n = v.getUint16(4);
    for (let i = 0; i < n; i++) if (String.fromCharCode(...p.subarray(12 + 16 * i, 16 + 16 * i)) === 'cmap') p[15 + 16 * i] = 0x71;
    expect(has(await problems(simpleTT(await PDFDocument.create(), { program: p })), /character map \(cmap\).*NotoSansMono/)).toBe(true);
  });
  it('a symbolic font with several subtables and no (3,0) one is reported', async () => {
    expect(has(await problems(simpleTT(await PDFDocument.create(), { flags: 4, encoding: null })), /character map \(cmap\)/)).toBe(true);
  });
  it('a Differences name that is not standard and not in the font is reported, a standard one is not', async () => {
    const enc = (n: string) => ({ Type: 'Encoding', BaseEncoding: 'WinAnsiEncoding', Differences: [72, n] });
    expect(await problems(simpleTT(await PDFDocument.create(), { encoding: enc('H') }))).toEqual([]);
    expect(has(await problems(simpleTT(await PDFDocument.create(), { encoding: enc('notaglyph.x') })), /glyph names that are not standard/)).toBe(true);
  });
});

describe('CharSet and CIDSet list exactly the glyphs present (6.2.11.4.2)', () => {
  it('a Type 1 CharSet naming a glyph the program lacks is reported', async () => {
    expect(has(await problems(type1(await PDFDocument.create(), { charSet: '/A/B/C' })), /CharSet or CIDSet/)).toBe(true);
  });
  it('a CIDSet with every glyph passes, one missing a glyph is reported', async () => {
    const { d, cid } = await libFont();
    const fdesc = cid.lookup(PDFName.of('FontDescriptor'), PDFDict), file = fdesc.lookup(PDFName.of('FontFile2'));
    const fk = fontkit.create((await import('pdf-lib')).decodePDFRawStream(file as never).decode() as Uint8Array), bits = new Uint8Array(Math.ceil(fk.numGlyphs / 8));
    for (let g = 0; g < fk.numGlyphs; g++) bits[g >> 3] |= 0x80 >> (g & 7);
    const set = (b: Uint8Array) => fdesc.set(PDFName.of('CIDSet'), d.context.register(d.context.flateStream(b)));
    set(bits);
    expect(await problems(d)).toEqual([]);
    const less = bits.slice(); less[0] &= ~0x40;
    set(less);
    expect(has(await problems(d), /CharSet or CIDSet/)).toBe(true);
  });
});

/* a CFF program (CID-keyed): Noto Sans KR from the PDF viewer's font package, when it is installed */
const KR = 'node_modules/@embedpdf/fonts-kr/fonts/NotoSansKR-Regular.otf';
describe('a CFF font program (FontFile3 CIDFontType0C)', () => {
  it.skipIf(!existsSync(KR))('passes as pdf-lib embeds it; a changed W entry and a CID it lacks are reported', async () => {
    const d = await PDFDocument.create();
    d.registerFontkit(fontkit);
    d.addPage([300, 200]).drawText('Hello 안녕', { font: await d.embedFont(new Uint8Array(readFileSync(KR)), { subset: true }), size: 12, x: 20, y: 100 });
    const back = await reload(d), fonts = back.getPage(0).node.Resources()!.lookup(PDFName.of('Font'), PDFDict), key = fonts.keys()[0].decodeText();
    const cid = fonts.lookup(PDFName.of(key), PDFDict).lookup(PDFName.of('DescendantFonts'), PDFArray).lookup(0, PDFDict);
    expect(cid.lookup(PDFName.of('FontDescriptor'), PDFDict).lookup(PDFName.of('FontFile3'))?.toString()).toMatch(/CIDFontType0C/);
    expect(await problems(back)).toEqual([]);
    const inner = cid.lookup(PDFName.of('W'), PDFArray).lookup(1, PDFArray);
    inner.set(0, PDFNumber.of((inner.lookup(0) as PDFNumber).asNumber() + 30));
    addContent(back, `BT /${key} 12 Tf 20 50 Td <7FFF> Tj ET`);
    const ps = await problems(back);
    expect(has(ps, /widths that differ/)).toBe(true);
    expect(has(ps, /no glyph for/)).toBe(true);
  });
});

describe('a large file is cut short and says so', () => {
  it('past the font or content limit the result says the check stopped early', async () => {
    const { d } = await libFont();
    expect(has(await fontProgramProblems(d, { fonts: 0, bytes: 50_000_000 }), /stopped early/)).toBe(true);
    expect(has(await fontProgramProblems(d, { fonts: 200, bytes: 4 }), /stopped early/)).toBe(true);
  });
});

describe('the PDF/A copy runs these checks', () => {
  it('makePdfa lists a width that differs from the program', async () => {
    const d = simpleTT(await PDFDocument.create(), { widths: w => { w[0] += 90; }, text: hex(' H') });
    const r = await makePdfa(await d.save(), 'x');
    expect(has(r.problems, /widths that differ/)).toBe(true);
  });
});

