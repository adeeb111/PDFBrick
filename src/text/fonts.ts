// Font registry: fonts bundled with PDFBrick (Noto, OFL) plus the fonts installed on the PC.
// The browser shows text with the same font files that get embedded in the PDF, so what you
// see is what is saved. Only the characters used are embedded (subsets).
import 'regenerator-runtime/runtime.js'; /* fontkit's Indic shaper needs it */
import fontkit from '@pdf-lib/fontkit';
import { t } from '../i18n/i18n';

/** scripts: for an installed font, the scripts PDFBrick has no font for that it can write (fonts.ts SCRIPT_RANGES) */
export interface Face { family: string; bold: boolean; italic: boolean; source: 'bundled' | 'system'; url?: string; path?: string; index?: number; scripts?: number }
export interface FontFamily { family: string; source: 'bundled' | 'system'; faces: Face[]; note?: string }

const B = (family: string, file: string, bold = false, italic = false): Face => ({ family, bold, italic, source: 'bundled', url: `./fonts/${file}.ttf` });
const BUNDLED: Face[] = [
  B('Noto Sans', 'NotoSans_400Regular'), B('Noto Sans', 'NotoSans_700Bold', true), B('Noto Sans', 'NotoSans_400Regular_Italic', false, true), B('Noto Sans', 'NotoSans_700Bold_Italic', true, true),
  B('Noto Serif', 'NotoSerif_400Regular'), B('Noto Serif', 'NotoSerif_700Bold', true), B('Noto Serif', 'NotoSerif_400Regular_Italic', false, true), B('Noto Serif', 'NotoSerif_700Bold_Italic', true, true),
  B('Noto Sans Mono', 'NotoSansMono_400Regular'), B('Noto Sans Mono', 'NotoSansMono_700Bold', true),
  B('Noto Sans Bengali', 'NotoSansBengali_400Regular'), B('Noto Sans Bengali', 'NotoSansBengali_700Bold', true),
  B('Noto Sans Arabic', 'NotoSansArabic_400Regular'), B('Noto Sans Arabic', 'NotoSansArabic_700Bold', true),
  B('Noto Sans Devanagari', 'NotoSansDevanagari_400Regular'), B('Noto Sans Devanagari', 'NotoSansDevanagari_700Bold', true),
];
/** What each bundled font is for, shown under its name in the font menu (in the chosen language when read; the
 *  languages' own names stay in their own script). */
export const BUNDLED_NOTES: Record<string, string> = {
  get 'Noto Sans'() { return t('Latin, Greek, Cyrillic'); }, get 'Noto Serif'() { return t('Latin, Greek, Cyrillic'); }, get 'Noto Sans Mono'() { return t('Code and command output'); },
  'Noto Sans Bengali': 'বাংলা', 'Noto Sans Arabic': 'العربية', 'Noto Sans Devanagari': 'हिन्दी',
};
/** The browser and the PDF both fall back through this list for characters a font lacks. */
export const FALLBACK = ['Noto Sans', 'Noto Sans Bengali', 'Noto Sans Arabic', 'Noto Sans Devanagari', 'Noto Sans Mono', 'Noto Serif'];
export const cssStack = (family: string) => [family, ...FALLBACK.filter(f => f !== family)].map(f => `"${f}"`).join(', ');

/** @font-face rules so the bundled faces render in the app exactly as they embed. */
export function installFontFaces() {
  if (document.getElementById('ork-fonts')) return;
  const css = BUNDLED.map(f => `@font-face{font-family:"${f.family}";src:url("${f.url}") format("truetype");font-weight:${f.bold ? 700 : 400};font-style:${f.italic ? 'italic' : 'normal'};font-display:block}`).join('\n');
  const st = document.createElement('style'); st.id = 'ork-fonts'; st.textContent = css; document.head.append(st);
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
  return ['Calibri', 'Aptos', 'Segoe UI', 'Arial'].find(n => all.some(f => f.family === n)) ?? 'Noto Sans';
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
    const fam = (await listFamilies()).find(f => f.family === family);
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
      const fk = fontkit.create(bytes) as unknown as FkFont;
      return { key: `${face.family}|${face.bold}|${face.italic}`, bytes, fk, fakeBold: bold && !face.bold, fakeItalic: italic && !face.italic };
    } catch { return null; }
  })());
  return cache.get(k)!;
}

/** First font in family + fallback list that has every character of the text. */
export async function faceFor(text: string, family: string, bold: boolean, italic: boolean): Promise<LoadedFace | null> {
  const cps = [...text].map(c => c.codePointAt(0)!).filter(c => c > 32 && !(c >= 0x200B && c <= 0x200F));
  for (const f of [family, ...FALLBACK]) {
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
  [14, 0x1000, 0x109F], [15, 0x1200, 0x137F], [16, 0x0530, 0x058F], [17, 0x10A0, 0x10FF],
];
const scriptBits = (cps: number[]) => cps.reduce((m, c) => { const r = SCRIPT_RANGES.find(([, a, b]) => c >= a && c <= b); return r ? m | (1 << r[0]) : m; }, 0);

/** In the Windows app, an installed font with every letter of the text (Chinese, Thai, Hebrew…, which the bundled
 *  fonts lack). Only fonts marked with the scripts the text uses are read, a few at most. */
async function installedFaceFor(cps: number[], bold: boolean, italic: boolean): Promise<LoadedFace | null> {
  const need = scriptBits(cps);
  if (!need) return null;
  const fams = (await listFamilies()).filter(f => f.source === 'system' && f.faces.some(x => ((x.scripts ?? 0) & need) === need));
  for (const fam of fams.slice(0, 6)) {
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
  if (!one || cover(one, text)) return one ? [{ s: text, at: 0, face: one }] : [];
  const faces: LoadedFace[] = [];
  for (const f of [family, ...FALLBACK]) { const lf = await loadFace(f, bold, italic); if (lf) faces.push(lf); }
  const out: { s: string; at: number; face: LoadedFace }[] = [];
  // letters no bundled font has (Chinese in a line of Arabic) are looked for in the installed fonts, once per script
  const installed = new Map<number, LoadedFace | null>();
  const fromPc = async (s: string) => {
    const cps = [...s].map(c => c.codePointAt(0)!), bits = scriptBits(cps);
    if (!bits) return null;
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
