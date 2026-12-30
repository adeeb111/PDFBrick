// Font Doctor: for each font of a PDF, whether its letters copy as the text shown, and why not when they do not: the
// file's letter table (ToUnicode) missing or wrong, shapes it names as another alphabet's, letters stored in the
// order they are drawn, a font not in the file. What PDFBrick does about each is said too: the letters read from the
// font itself, or the line read by eye.
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFStream } from 'pdf-lib';
import type { Char, FontRef, PageChars } from '../engine/text-read';
import { drawnOrder } from '../text/repair';

export type Health = 'ok' | 'fixed' | 'eye' | 'order' | 'empty';
/** Letters drawn in a font (on the pages looked at), each place counted once: those PDFBrick named itself (the file
 *  named them wrongly or not at all), those still unsure (read by eye when edited), and those on lines stored in
 *  drawing order. */
export type Counts = { letters: number; fixed: number; unsure: number; order: number };
export interface FontInfo { kind: string; embedded: boolean; subset: boolean; table: boolean; standard: boolean }

/* the name a font is listed by: no subset prefix, no CMap suffix, #xx escapes undone; none gives one for all */
export const NAMELESS = '?';
export const bare = (n: string) => n.replace(/^\/?([A-Z]{6}\+)?/, '').replace(/-(Identity|Uni[\w]*?|[\w]+-UCS2)-[HV]$/, '').trim() || NAMELESS;
/* the 14 fonts every reader has: not in the file, and no stand-in needed (Arial and Times New Roman are not among
   them: a PC without them shows a stand-in) */
export const STANDARD = /^(Helvetica|Times|Courier|Symbol|ZapfDingbats)(,|-|$)/i;
/* fonts with no visible letters: PDFBrick's and Tesseract's text layers over a scan */
const INVISIBLE = /^(PDFBrickUnicode|GlyphLessFont)$/;

/* scripts written with signs drawn before their letter, whose files can store words in drawing order */
const DRAWN = /[ऀ-෿က-႟ក-៿]/;
/* letters of a joining script, beside which another alphabet's letter or an odd shape is a misnamed glyph */
const JOINS = /[֐-෿฀-໿က-႟ក-៿]/;
const ODD = /[À-ɏɐ-˿Ͱ-ϿЀ-ӿ⦀-⧿-]/;
/* never text: C1 controls, the replacement sign */
const NEVER = /[\u0080-\u009F�]/;

/** Whether a font's descriptor has the font's file: an entry that is null, or names nothing in the file, is none. */
export const hasFontFile = (fd: unknown): boolean => fd instanceof PDFDict && ['FontFile', 'FontFile2', 'FontFile3'].some(k => fd.lookup(PDFName.of(k)) instanceof PDFStream);

/** The fonts of a file, from its objects and from each page's resources (a font may be written inline). */
export async function fontsOf(bytes: Uint8Array): Promise<Map<string, FontInfo>> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true }), out = new Map<string, FontInfo>();
  const add = (o: PDFDict) => {
    if (o.get(PDFName.of('Type'))?.toString() !== '/Font' && !o.get(PDFName.of('Subtype'))) return;
    const kind = o.get(PDFName.of('Subtype'))?.toString().slice(1) ?? '';
    if (kind === 'CIDFontType0' || kind === 'CIDFontType2') return;
    let fd = o.lookup(PDFName.of('FontDescriptor')), named = o.get(PDFName.of('BaseFont'));
    const desc = o.lookup(PDFName.of('DescendantFonts'));
    if (desc instanceof PDFArray) { const c = desc.lookup(0); if (c instanceof PDFDict) { fd ??= c.lookup(PDFName.of('FontDescriptor')); named = c.get(PDFName.of('BaseFont')) ?? named; } }
    const raw = named instanceof PDFName ? named.decodeText() : '', name = bare(raw);
    const embedded = kind === 'Type3' || hasFontFile(fd);
    /* (two fonts of one name are one row, which says the worse of each: one not in the file does not hide behind one
       that is) */
    const same = out.get(name), table = !!o.get(PDFName.of('ToUnicode'));
    if (same) { same.embedded &&= embedded; same.table &&= table; same.subset &&= /^[A-Z]{6}\+/.test(raw); same.standard = !same.embedded && STANDARD.test(name); }
    else out.set(name, { kind, embedded, subset: /^[A-Z]{6}\+/.test(raw), table, standard: !embedded && STANDARD.test(name) });
  };
  for (const [, o] of doc.context.enumerateIndirectObjects()) if (o instanceof PDFDict && o.get(PDFName.of('Type'))?.toString() === '/Font') add(o);
  for (const p of doc.getPages()) {
    const res = p.node.Resources(), fonts = res?.lookup(PDFName.of('Font'));
    if (fonts instanceof PDFDict) for (const [, v] of fonts.entries()) if (!(v instanceof PDFRef) && v instanceof PDFDict) add(v);
  }
  return out;
}

export const nameOf = (fonts: FontRef[], c: Char) => bare(fonts[c.font]?.name ?? '');
export const invisible = (name: string) => INVISIBLE.test(name);

/** Counts a page's letters by font: as read, and as named from the fonts where the file named them wrongly. */
export function tally(into: Map<string, Counts>, read: NonNullable<PageChars>, fonts: FontRef[], fixed: NonNullable<PageChars> | null) {
  const after = fixed?.chars ?? read.chars, pos = (c: Char) => `${c.obj}|${Math.round(c.ox * 10)}|${Math.round(c.oy * 10)}`;
  const was = new Map<string, Char[]>();
  for (const c of read.chars) { if (c.gen) continue; const k = pos(c), l = was.get(k); if (l) l.push(c); else was.set(k, [c]); }
  const now = new Map<string, Char[]>();
  for (const c of after) { if (c.gen) continue; const k = pos(c), l = now.get(k); if (l) l.push(c); else now.set(k, [c]); }
  const seen = new Set<string>();
  after.forEach((c, i) => {
    if (c.gen || c.u <= 32 || c.u === 0xA0) return;
    const k = pos(c); if (seen.has(k)) return; seen.add(k);
    const name = nameOf(fonts, c), t = into.get(name) ?? { letters: 0, fixed: 0, unsure: 0, order: 0 }; into.set(name, t);
    const before = was.get(k) ?? [], here = now.get(k) ?? [c];
    t.letters++;
    const ch = here.map(x => String.fromCodePoint(x.u)).join('');
    const prev = after[i - 1], next = after[i + 1];
    const touching = [prev, next].some(x => x && !x.gen && x.u > 32 && JOINS.test(String.fromCodePoint(x.u)));
    if (here.some(x => x.err) || NEVER.test(ch) || (ODD.test(ch) && touching)) t.unsure++;
    else if (before.some(b => b.err) || (fixed && before.length && before.map(b => b.u).join() !== here.map(x => x.u).join())) t.fixed++;
  });
  /* each font's own lines: words stored in drawing order copy jumbled (only scripts with signs drawn first) */
  const lines = new Map<string, string[]>();
  let line = 0;
  for (const c of after) {
    if (c.gen && (c.u === 10 || c.u === 13)) { line++; continue; }
    if (c.gen) continue;
    const name = nameOf(fonts, c), l = lines.get(name) ?? []; lines.set(name, l);
    l[line] = (l[line] ?? '') + String.fromCodePoint(c.u);
  }
  for (const [name, l] of lines) {
    const text = l.filter(Boolean);
    if (!text.some(x => DRAWN.test(x)) || !drawnOrder(text)) continue;
    const t = into.get(name); if (!t) continue;
    let n = 0; for (const x of text) for (const ch of x) if (DRAWN.test(ch)) n++;
    t.order = Math.min(t.letters - t.unsure, t.order + n);
  }
}

/** Each font's health from its counts. */
export function health(t: Counts): Health {
  return !t.letters ? 'empty' : t.unsure ? 'eye' : t.order ? 'order' : t.fixed ? 'fixed' : 'ok';
}

/** The shares the bar and the report show, the same numbers in both: good, named by PDFBrick, unsure. */
export function shares(t: Counts) {
  const all = Math.max(1, t.letters), bad = Math.min(all, t.unsure + t.order), fix = Math.min(all - bad, t.fixed);
  return { all, bad, fix, good: all - bad - fix };
}
