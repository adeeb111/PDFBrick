// Font registry: fonts bundled with PDFBrick (Noto, OFL) plus the fonts installed on the PC.
// The browser shows text with the same font files that get embedded in the PDF, so what you
// see is what is saved. Only the characters used are embedded (subsets).
import { t } from '../i18n/i18n';

/** scripts: for an installed font, the scripts PDFBrick has no font for that it can write (fonts.ts SCRIPT_RANGES) */
export interface Face { family: string; bold: boolean; italic: boolean; source: 'bundled' | 'system'; url?: string; path?: string; index?: number; scripts?: number }
export interface FontFamily { family: string; source: 'bundled' | 'system'; faces: Face[]; note?: string }

const B = (family: string, file: string, bold = false, italic = false): Face => ({ family, bold, italic, source: 'bundled', url: `./fonts/${file}.ttf` });
export const BUNDLED: Face[] = [
  B('Noto Sans', 'NotoSans_400Regular'), B('Noto Sans', 'NotoSans_700Bold', true), B('Noto Sans', 'NotoSans_400Regular_Italic', false, true), B('Noto Sans', 'NotoSans_700Bold_Italic', true, true),
  B('Noto Serif', 'NotoSerif_400Regular'), B('Noto Serif', 'NotoSerif_700Bold', true), B('Noto Serif', 'NotoSerif_400Regular_Italic', false, true), B('Noto Serif', 'NotoSerif_700Bold_Italic', true, true),
  B('Noto Sans Mono', 'NotoSansMono_400Regular'), B('Noto Sans Mono', 'NotoSansMono_700Bold', true),
  B('Noto Sans Bengali', 'NotoSansBengali_400Regular'), B('Noto Sans Bengali', 'NotoSansBengali_700Bold', true),
  B('Noto Sans Arabic', 'NotoSansArabic_400Regular'), B('Noto Sans Arabic', 'NotoSansArabic_700Bold', true),
  B('Noto Sans Devanagari', 'NotoSansDevanagari_400Regular'), B('Noto Sans Devanagari', 'NotoSansDevanagari_700Bold', true),
  B('Noto Sans Tamil', 'NotoSansTamil_400Regular'), B('Noto Sans Tamil', 'NotoSansTamil_700Bold', true),
  B('Noto Sans Telugu', 'NotoSansTelugu_400Regular'), B('Noto Sans Telugu', 'NotoSansTelugu_700Bold', true),
  B('Noto Sans Gurmukhi', 'NotoSansGurmukhi_400Regular'), B('Noto Sans Gurmukhi', 'NotoSansGurmukhi_700Bold', true),
  B('Noto Sans Thai', 'NotoSansThai_400Regular'), B('Noto Sans Thai', 'NotoSansThai_700Bold', true),
  B('Noto Sans Hebrew', 'NotoSansHebrew_400Regular'), B('Noto Sans Hebrew', 'NotoSansHebrew_700Bold', true),
  B('Noto Nastaliq Urdu', 'NotoNastaliqUrdu_400Regular'), B('Noto Nastaliq Urdu', 'NotoNastaliqUrdu_700Bold', true),
  B('Noto Sans Gujarati', 'NotoSansGujarati_400Regular'), B('Noto Sans Gujarati', 'NotoSansGujarati_700Bold', true),
  B('Noto Sans Oriya', 'NotoSansOriya_400Regular'), B('Noto Sans Oriya', 'NotoSansOriya_700Bold', true),
  B('Noto Sans Malayalam', 'NotoSansMalayalam_400Regular'), B('Noto Sans Malayalam', 'NotoSansMalayalam_700Bold', true),
  B('Noto Sans Kannada', 'NotoSansKannada_400Regular'), B('Noto Sans Kannada', 'NotoSansKannada_700Bold', true),
  B('Noto Sans Sinhala', 'NotoSansSinhala_400Regular'), B('Noto Sans Sinhala', 'NotoSansSinhala_700Bold', true),
  B('Noto Sans Khmer', 'NotoSansKhmer_400Regular'), B('Noto Sans Khmer', 'NotoSansKhmer_700Bold', true),
  B('Noto Sans Lao', 'NotoSansLao_400Regular'), B('Noto Sans Lao', 'NotoSansLao_700Bold', true),
  B('Noto Sans Myanmar', 'NotoSansMyanmar_400Regular'), B('Noto Sans Myanmar', 'NotoSansMyanmar_700Bold', true),
  B('Noto Sans Ethiopic', 'NotoSansEthiopic_400Regular'), B('Noto Sans Ethiopic', 'NotoSansEthiopic_700Bold', true),
  B('Noto Sans Georgian', 'NotoSansGeorgian_400Regular'), B('Noto Sans Georgian', 'NotoSansGeorgian_700Bold', true),
  B('Noto Sans Armenian', 'NotoSansArmenian_400Regular'), B('Noto Sans Armenian', 'NotoSansArmenian_700Bold', true),
];
/** Stand-ins with the same letter widths as Word's default fonts (Carlito for Calibri, Caladea for Cambria), used when
 *  the PC does not have them: a Word file then runs to the same lines and pages as in Word. Fetched only when used. */
const STAND_INS: Record<string, string> = { Calibri: 'Carlito', Cambria: 'Caladea', 'Cambria Math': 'Caladea' };
const STAND_IN_FACES: Face[] = ['Carlito', 'Caladea'].flatMap(f => [B(f, `${f}-Regular`), B(f, `${f}-Bold`, true), B(f, `${f}-Italic`, false, true), B(f, `${f}-BoldItalic`, true, true)]);
/** Fonts used only for the letters the others lack, fetched only when text needs them (Noto Sans SC is 10 MB):
 *  the browser through each face's unicode-range, the PDF writers through LAZY_RANGES. Not in the font menu.
 *  Noto Sans SC also has Japanese kana; Noto Sans KR is cut down to Hangul. vite.config.ts keeps these files out of
 *  PDFBrick Web's first-visit offline download (they are kept once used). */
const LAZY_FACES: Face[] = [B('Noto Sans Symbols 2', 'NotoSansSymbols2_400Regular'), B('Noto Sans SC', 'NotoSansSC_400Regular'), B('Noto Sans KR', 'NotoSansKR_400Regular')];
export const LAZY_RANGES: Record<string, [number, number][]> = {
  'Noto Sans Symbols 2': [[0x2190, 0x21FF], [0x2300, 0x23FF], [0x2460, 0x24FF], [0x25A0, 0x27BF], [0x2900, 0x2BFF], [0x1F000, 0x1F0FF], [0x1F300, 0x1FBFF]],
  'Noto Sans SC': [[0x2E80, 0x2FDF], [0x3000, 0x30FF], [0x3100, 0x312F], [0x31A0, 0x31FF], [0x3200, 0x33FF], [0x3400, 0x4DBF], [0x4E00, 0x9FFF], [0xF900, 0xFAFF], [0xFE30, 0xFE4F], [0xFF00, 0xFFEF], [0x20000, 0x2FA1F]],
  'Noto Sans KR': [[0x1100, 0x11FF], [0x3130, 0x318F], [0xA960, 0xA97F], [0xAC00, 0xD7FF], [0xFFA0, 0xFFDC]],
};
const inLazy = (family: string, c: number) => (LAZY_RANGES[family] ?? []).some(([a, b]) => c >= a && c <= b);
/** The fallback fonts worth trying for these letters: a lazy one only when one of them is in its ranges. */
const fallbacksFor = (cps: number[]) => FALLBACK.filter(f => !LAZY_RANGES[f] || cps.some(c => inLazy(f, c)));

/** What each bundled font is for, shown under its name in the font menu (in the chosen language when read; the
 *  languages' own names stay in their own script). */
export const BUNDLED_NOTES: Record<string, string> = {
  get 'Noto Sans'() { return t('Latin, Greek, Cyrillic'); }, get 'Noto Serif'() { return t('Latin, Greek, Cyrillic'); }, get 'Noto Sans Mono'() { return t('Code and command output'); },
  'Noto Sans Bengali': 'বাংলা', 'Noto Sans Arabic': 'العربية', 'Noto Sans Devanagari': 'हिन्दी',
  'Noto Sans Tamil': 'தமிழ்', 'Noto Sans Telugu': 'తెలుగు', 'Noto Sans Gurmukhi': 'ਪੰਜਾਬੀ', 'Noto Sans Thai': 'ไทย', 'Noto Sans Hebrew': 'עברית', 'Noto Nastaliq Urdu': 'اردو',
  'Noto Sans Gujarati': 'ગુજરાતી', 'Noto Sans Oriya': 'ଓଡ଼ିଆ', 'Noto Sans Malayalam': 'മലയാളം', 'Noto Sans Kannada': 'ಕನ್ನಡ', 'Noto Sans Sinhala': 'සිංහල', 'Noto Sans Khmer': 'ខ្មែរ', 'Noto Sans Lao': 'ລາວ', 'Noto Sans Myanmar': 'မြန်မာ', 'Noto Sans Ethiopic': 'አማርኛ', 'Noto Sans Georgian': 'ქართული', 'Noto Sans Armenian': 'Հայերեն',
};
/** The browser and the PDF both fall back through this list for characters a font lacks. */
export const FALLBACK = ['Noto Sans', 'Noto Sans Bengali', 'Noto Sans Arabic', 'Noto Sans Devanagari', 'Noto Sans Tamil', 'Noto Sans Telugu', 'Noto Sans Gurmukhi', 'Noto Sans Thai', 'Noto Sans Hebrew', 'Noto Sans Gujarati', 'Noto Sans Oriya', 'Noto Sans Malayalam', 'Noto Sans Kannada', 'Noto Sans Sinhala', 'Noto Sans Khmer', 'Noto Sans Lao', 'Noto Sans Myanmar', 'Noto Sans Ethiopic', 'Noto Sans Georgian', 'Noto Sans Armenian', 'Noto Sans Mono', 'Noto Serif', 'Noto Sans Symbols 2', 'Noto Sans SC', 'Noto Sans KR'];
export const cssStack = (family: string) => [family, ...FALLBACK.filter(f => f !== family)].map(f => `"${f}"`).join(', ');

/** @font-face rules so the bundled faces render in the app exactly as they embed. */
export function installFontFaces() {
  if (document.getElementById('ork-fonts')) return;
  const range = (f: Face) => LAZY_RANGES[f.family]?.map(([a, b]) => `U+${a.toString(16)}-${b.toString(16)}`).join(',');
  /* a lazy face is fetched by the browser only for letters in its range, and shows the text in another font meanwhile */
  const css = [...BUNDLED, ...LAZY_FACES].map(f => `@font-face{font-family:"${f.family}";src:url("${f.url}") format("truetype");font-weight:${f.bold ? 700 : 400};font-style:${f.italic ? 'italic' : 'normal'};font-display:${range(f) ? `swap;unicode-range:${range(f)}` : 'block'}}`).join('\n');
  /* Calibri and Cambria: the PC's own when the desktop app found them, else the stand-in with the same widths (the
     web app always uses the stand-in, so the screen and the PDF agree: loadFace picks the same) */
  const standIn = Object.entries(STAND_INS).flatMap(([fam, sub]) => STAND_IN_FACES.filter(f => f.family === sub).map(f => `@font-face{font-family:"${fam}";src:${isTauri() ? `local("${fam}${f.bold ? ' Bold' : ''}${f.italic ? ' Italic' : ''}"),` : ''}url("${f.url}") format("truetype");font-weight:${f.bold ? 700 : 400};font-style:${f.italic ? 'italic' : 'normal'};font-display:swap}`)).join('');
  const st = document.createElement('style'); st.id = 'ork-fonts'; st.textContent = css + standIn; document.head.append(st);
}

const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
let families: Promise<FontFamily[]> | null = null;

/** All fonts the user can pick, bundled first under their own heading, then installed fonts A–Z. */
export function listFamilies(): Promise<FontFamily[]> {
  families ??= (async () => {
    const map = new Map<string, FontFamily>();
    for (const f of BUNDLED) { const e = map.get(f.family) ?? { family: f.family, source: 'bundled' as const, faces: [], note: BUNDLED_NOTES[f.family] }; e.faces.push(f); map.set(f.family, e); }
    let sys: Face[] = [];
    try {
      if (isTauri()) {
        const { invoke } = await import('@tauri-apps/api/core');
        sys = (await invoke<{ family: string; path: string; bold: boolean; italic: boolean; index: number; scripts?: number }[]>('list_system_fonts')).map(f => ({ ...f, source: 'system' as const }));
      }
    } catch { /* no installed fonts listed; the bundled ones still work */ }
    for (const f of sys) {
      if (map.get(f.family)?.source === 'bundled') continue;
      const e = map.get(f.family) ?? { family: f.family, source: 'system' as const, faces: [] };
      if (!e.faces.some(x => x.bold === f.bold && x.italic === f.italic)) e.faces.push(f);
      map.set(f.family, e);
    }
    const all = [...map.values()];
    return [...all.filter(f => f.source === 'bundled'), ...all.filter(f => f.source === 'system').sort((a, b) => a.family.localeCompare(b.family))];
  })();
  return families;
}

/** Word's default is Calibri; use it when the PC has it, otherwise Noto Sans. */
export async function defaultFamily(): Promise<string> {
  const all = await listFamilies();
  /* (with no Calibri on the PC, Calibri is still the font named: its stand-in shows and embeds with Calibri's widths) */
  return ['Calibri', 'Aptos', 'Segoe UI', 'Arial'].find(n => all.some(f => f.family === n)) ?? 'Calibri';
}

// ---------------------------------------------------------------- loading faces for embedding
export interface LoadedFace { key: string; bytes: Uint8Array; fk: FkFont; fakeBold: boolean; fakeItalic: boolean }
type FkFont = { hasGlyphForCodePoint(c: number): boolean; unitsPerEm: number; ascent: number; descent: number };
const cache = new Map<string, Promise<LoadedFace | null>>();

function pickFace(fam: FontFamily, bold: boolean, italic: boolean): Face {
  return fam.faces.find(f => f.bold === bold && f.italic === italic)
    ?? fam.faces.find(f => f.bold === bold) ?? fam.faces.find(f => f.italic === italic) ?? fam.faces.find(f => !f.bold && !f.italic) ?? fam.faces[0];
}

export function loadFace(family: string, bold: boolean, italic: boolean): Promise<LoadedFace | null> {
  const k = `${family}|${bold}|${italic}`;
  if (!cache.has(k)) cache.set(k, (async () => {
    const lazy = LAZY_FACES.filter(f => f.family === family);
    const sub = STAND_INS[family] ? STAND_IN_FACES.filter(f => f.family === STAND_INS[family]) : [];
    const fam = (await listFamilies()).find(f => f.family === family) ?? (lazy.length ? { family, source: 'bundled' as const, faces: lazy } : sub.length ? { family, source: 'bundled' as const, faces: sub } : undefined);
    if (!fam) return null;
    const face = pickFace(fam, bold, italic);
    let bytes: Uint8Array;
    try {
      if (face.url) bytes = new Uint8Array(await (await fetch(face.url)).arrayBuffer());
      else {
        const { invoke } = await import('@tauri-apps/api/core');
        bytes = new Uint8Array(await invoke<ArrayBuffer>('read_font', { path: face.path }));
        if (isCollection(bytes)) bytes = extractFromCollection(bytes, face.index ?? 0);
      }
      const fk = (await import('./fontkit')).default.create(bytes) as unknown as FkFont;
      return { key: `${face.family}|${face.bold}|${face.italic}`, bytes, fk, fakeBold: bold && !face.bold, fakeItalic: italic && !face.italic };
    } catch { return null; }
  })());
  return cache.get(k)!;
}

/** First font in family + fallback list that has every character of the text. */
export async function faceFor(text: string, family: string, bold: boolean, italic: boolean): Promise<LoadedFace | null> {
  const cps = [...text].map(c => c.codePointAt(0)!).filter(c => c > 32 && !(c >= 0x200B && c <= 0x200F));
  /* (a serif or monospaced family PDFBrick does not carry: the bundled serif or mono first, so it stays that kind) */
  const kind = /serif|times|roman|georgia|garamond|cambria|book|minion|palatino|baskerville|caslon|didot|bodoni|century/i.test(family) && !/sans/i.test(family) ? ['Noto Serif'] : /mono|courier|consolas|menlo|code/i.test(family) ? ['Noto Sans Mono'] : [];
  for (const f of [family, ...kind, ...fallbacksFor(cps)]) {
    const lf = await loadFace(f, bold, italic);
    if (lf && cps.every(c => lf.fk.hasGlyphForCodePoint(c))) return lf;
  }
  return (await installedFaceFor(cps, bold, italic)) ?? loadFace(family, bold, italic).then(f => f ?? loadFace('Noto Sans', bold, italic));
}

/** Scripts PDFBrick carries no font for, each found in an installed font by one of its letters (the desktop side marks
 *  each installed font with the ones it has, in this order: src-tauri/src/fonts.rs SCRIPTS). */
const SCRIPT_RANGES: [number, number, number][] = [
  [0, 0x2E80, 0x2FDF], [0, 0x3000, 0x303F], [0, 0x3400, 0x4DBF], [0, 0x4E00, 0x9FFF], [0, 0xF900, 0xFAFF], [0, 0xFF00, 0xFFEF],
  [1, 0x3040, 0x30FF], [1, 0x31F0, 0x31FF], [2, 0x1100, 0x11FF], [2, 0x3130, 0x318F], [2, 0xAC00, 0xD7AF],
  [3, 0x0E00, 0x0E7F], [4, 0x0590, 0x05FF], [4, 0xFB1D, 0xFB4F], [5, 0x0B80, 0x0BFF], [6, 0x0C00, 0x0C7F], [7, 0x0C80, 0x0CFF],
  [8, 0x0D00, 0x0D7F], [9, 0x0A80, 0x0AFF], [10, 0x0A00, 0x0A7F], [11, 0x0D80, 0x0DFF], [12, 0x1780, 0x17FF], [13, 0x0E80, 0x0EFF],
  [14, 0x1000, 0x109F], [15, 0x1200, 0x139F], [15, 0x2D80, 0x2DDF],
  [16, 0x0530, 0x058F], [16, 0xFB13, 0xFB17], [17, 0x10A0, 0x10FF], [17, 0x1C90, 0x1CBF], [17, 0x2D00, 0x2D2F],
  [18, 0x0F00, 0x0FFF], [19, 0x1800, 0x18AF], [20, 0x13A0, 0x13FF], [20, 0xAB70, 0xABBF], [21, 0xA000, 0xA4CF], [22, 0x1400, 0x167F], [22, 0x18B0, 0x18FF],
];
const scriptBits = (cps: number[]) => cps.reduce((m, c) => { const r = SCRIPT_RANGES.find(([, a, b]) => c >= a && c <= b); return r ? m | (1 << r[0]) : m; }, 0);

/* a sign no bundled font has (∑ and √ of Sheets' own Symbol menu): the fonts that have most of them, on the PC */
const SIGN_FONTS = ['Segoe UI', 'Segoe UI Symbol', 'Arial', 'DejaVu Sans'];
const isSign = (cps: number[]) => cps.some(c => c >= 0x2000 && c <= 0x2BFF);
async function signFace(cps: number[], bold: boolean, italic: boolean): Promise<LoadedFace | null> {
  const here = new Set((await listFamilies()).filter(f => f.source === 'system').map(f => f.family));
  for (const f of SIGN_FONTS) if (here.has(f)) { const lf = await loadFace(f, bold, italic); if (lf && cps.every(c => lf.fk.hasGlyphForCodePoint(c))) return lf; }
  return null;
}

/** In the Windows app, an installed font with every letter of the text (Chinese, Thai, Hebrew…, which the bundled
 *  fonts lack). Only fonts marked with the scripts the text uses are read, a few at most. */
async function installedFaceFor(cps: number[], bold: boolean, italic: boolean): Promise<LoadedFace | null> {
  const need = scriptBits(cps);
  if (!need) return isSign(cps) ? signFace(cps, bold, italic) : null;
  const fams = (await listFamilies()).filter(f => f.source === 'system' && f.faces.some(x => ((x.scripts ?? 0) & need) === need));
  for (const fam of fams.slice(0, 20)) {
    const lf = await loadFace(fam.family, bold, italic);
    if (lf && cps.every(c => lf.fk.hasGlyphForCodePoint(c))) return lf;
  }
  return null;
}

/**
 * The text cut into runs, each with a face that has its letters: the asked-for family where it can, a fallback only
 * for the letters it lacks (Latin text with one Chinese word keeps its own font for the Latin part).
 */
export async function facesFor(text: string, family: string, bold: boolean, italic: boolean): Promise<{ s: string; at: number; face: LoadedFace }[]> {
  const one = await faceFor(text, family, bold, italic);
  const cover = (f: LoadedFace | null, s: string) => !!f && [...s].every(c => { const cp = c.codePointAt(0)!; return cp <= 32 || (cp >= 0x200B && cp <= 0x200F) || f.fk.hasGlyphForCodePoint(cp); });
  // a lazy font has Latin letters too, but the screen shows only the letters of its ranges with it: the rest is
  // written in the font the screen shows it in
  const fam = one?.key.split('|')[0] ?? '';
  const onlyItsOwn = !LAZY_RANGES[fam] || fam === family || [...text].every(ch => { const c = ch.codePointAt(0)!; return c <= 32 || inLazy(fam, c); });
  if (!one || (cover(one, text) && onlyItsOwn)) return one ? [{ s: text, at: 0, face: one }] : [];
  const faces: LoadedFace[] = [];
  for (const f of [family, ...fallbacksFor([...text].map(c => c.codePointAt(0)!))]) { const lf = await loadFace(f, bold, italic); if (lf) faces.push(lf); }
  const out: { s: string; at: number; face: LoadedFace }[] = [];
  // letters no bundled font has (Chinese in a line of Arabic) are looked for in the installed fonts, once per script
  const installed = new Map<number, LoadedFace | null>();
  const fromPc = async (s: string) => {
    const cps = [...s].map(c => c.codePointAt(0)!), bits = scriptBits(cps);
    if (!bits) { const f = isSign(cps) ? await signFace(cps, bold, italic) : null; return cover(f, s) ? f : null; }
    if (!installed.has(bits)) installed.set(bits, await installedFaceFor(cps, bold, italic));
    const f = installed.get(bits)!;
    return cover(f, s) ? f : null;
  };
  let at = 0;
  for (const g of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) {
    const face = faces.find(f => cover(f, g.segment)) ?? (await fromPc(g.segment)) ?? one, last = out[out.length - 1];
    if (last && last.face === face) last.s += g.segment; else out.push({ s: g.segment, at, face });
    at += g.segment.length;
  }
  return out;
}

// ---------------------------------------------------------------- TrueType collections (.ttc)
const isCollection = (b: Uint8Array) => b[0] === 0x74 && b[1] === 0x74 && b[2] === 0x63 && b[3] === 0x66; /* 'ttcf' */

/** Copies one font out of a .ttc so it can be embedded on its own. */
export function extractFromCollection(b: Uint8Array, index: number): Uint8Array {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (index >= dv.getUint32(8)) throw new Error('this collection has no such font');
  const off = dv.getUint32(12 + 4 * index);
  const n = dv.getUint16(off + 4);
  const recs = Array.from({ length: n }, (_, i) => { const r = off + 12 + 16 * i; return { tag: dv.getUint32(r), sum: dv.getUint32(r + 4), o: dv.getUint32(r + 8), len: dv.getUint32(r + 12) }; });
  let size = 12 + 16 * n;
  const place = recs.map(r => { const at = size; size += (r.len + 3) & ~3; return at; });
  const out = new Uint8Array(size), ov = new DataView(out.buffer);
  out.set(b.subarray(off, off + 12), 0);
  recs.forEach((r, i) => {
    const rec = 12 + 16 * i;
    ov.setUint32(rec, r.tag); ov.setUint32(rec + 4, r.sum); ov.setUint32(rec + 8, place[i]); ov.setUint32(rec + 12, r.len);
    out.set(b.subarray(r.o, r.o + r.len), place[i]);
  });
  return out;
}
