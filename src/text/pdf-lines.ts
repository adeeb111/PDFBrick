// The PDF's own text as lines (runs on one line joined), and an editable copy of a line: a cover over the original
// and a text frame in the closest font on top. Used by Edit PDF text and by Document Factory on a plain PDF.
import { renderer } from '../app/state';
import { readingOrder, type CharRun } from '../engine/text-chars';
import type { PdfTextRun } from '@embedpdf/models';
import { esc } from '../app/dom';
import { cssStack, listFamilies, type FontFamily } from './fonts';
import { uid } from '../draw/model';

export interface Line { text: string; x: number; y: number; w: number; h: number; size: number; family: string; bold: boolean; italic: boolean; color: string }

/** The text lines of one page of a loaded document, in page points (top-left origin). */
/* scripts whose letters join into clusters (the Indic ones, Thai, Lao, Myanmar, Khmer, Arabic, Hebrew) */
const COMPLEX = /[\u0590-\u06FF\u0900-\u0DFF\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF]/;
/* Chinese and Japanese letters and punctuation: no space between them for a gap (Korean spaces its words) */
const CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
export async function pageLines(docKey: string, page: number): Promise<Line[]> {
  /* the letters read one by one when the file can be (text-chars.ts); else the page engine's own runs */
  const file = renderer.fileOf(docKey);
  const exact = file ? await (await import('../engine/text-chars')).charRunsOf(file.key, file.bytes, page) : null;
  if (exact) return linesOf(exact);
  const runs = await renderer.textRuns(docKey, page);
  const lines: Line[] = [];
  /* (the run before: a space at its end is the engine's own when it is not a run of its own) */
  let lastBase: number | undefined;
  let prev = '', sawSpace = false, prevRun: { text: string; x: number; y: number } | null = null;
  for (const r of runs) {
    if (!r.text.trim()) { sawSpace = true; continue; }
    /* (a piece the engine gives twice, at the same place: once) */
    if (prevRun && prevRun.text === r.text && Math.abs(prevRun.x - r.rect.origin.x) < 1.5 && Math.abs(prevRun.y - r.rect.origin.y) < 1.5) continue;
    prevRun = { text: r.text, x: r.rect.origin.x, y: r.rect.origin.y };
    const fam = mapFont(r.font.familyName || r.font.name, r.font.monospaced), c = r.color;
    /* (bold by its name, or by its weight when its name does not say Regular: some files give a regular font a heavy
       weight) */
    const bold = /bold|black|heavy/i.test(r.font.name) || (r.font.weight >= 600 && !/regular|book|light|medium|normal/i.test(r.font.name));
    const run: Line = { text: r.text, x: r.rect.origin.x, y: r.rect.origin.y, w: r.rect.size.width, h: r.rect.size.height, size: r.fontSize, family: fam, bold, italic: r.font.italic || /italic|oblique/i.test(r.font.name), color: `#${[c.red, c.green, c.blue].map(v => v.toString(16).padStart(2, '0')).join('')}` };
    const last = lines[lines.length - 1];
    /* runs on the same line with the same size join into one line (right to left too, for Arabic and Hebrew) */
    /* (numbers and marks in a right-to-left line go with it) */
    const rtl = !!last && RTL.test(last.text) && (RTL.test(run.text) || /^[\d\s\p{P}\p{S}]+$/u.test(run.text));
    const near = !!last && (rtl ? last.x - (run.x + run.w) < run.size * 1.5 && run.x + run.w <= last.x + last.w + 1 : run.x - (last.x + last.w) < run.size * 1.5 && run.x >= last.x);
    /* (letter by letter, the baselines say which line: a comma's or a mark's box is lower or higher than the letters';
       Urdu's slanted words stand on more than one) */
    const r0 = r as Partial<CharRun>, sameLine = exact && r0.base !== undefined && lastBase !== undefined ? Math.abs(r0.base - lastBase) < Math.max(run.size, 1) * (RTL.test(run.text) ? 0.6 : 0.3) : !!last && Math.abs(last.y + last.h / 2 - (run.y + run.h / 2)) < Math.max(run.size, last.size) * 0.45;
    if (last && near && sameLine && Math.abs(last.size - run.size) < 0.6) {
      const gap = rtl ? last.x - (run.x + run.w) : run.x - (last.x + last.w);
      /* a script whose letters join (Bangla, Hindi, Arabic, Thai…): the engine cuts its words into pieces and puts a
         space after some of them; a space between two pieces of one word is taken out, and none is added for the
         small gaps between them */
      const joined = COMPLEX.test(last.text.trimEnd().slice(-1)) && COMPLEX.test(run.text.charAt(0));
      if (joined && !exact) {
        /* (a space the file has is in the piece's width, so the next piece starts where it ends, give or take the
           point the engine rounds to; the engine's own space leaves a gap) */
        if (/\S $/.test(prev) && gap > Math.max(1.2, run.size * 0.06) && gap < run.size * 0.2) last.text = last.text.slice(0, -1);
        /* (a word's gap, wider than between pieces: a space, the file's or not) */
        last.text += ((sawSpace || gap >= run.size * 0.25) && !last.text.endsWith(' ') ? ' ' : '') + run.text;
      } else if (exact) {
        /* (letter by letter, the file's spaces are known: a space only where it has one, or a word's gap in a script
           written with spaces) */
        const cjk = CJK.test(last.text.trimEnd().slice(-1)) || CJK.test(run.text.charAt(0)), own = (r as Partial<CharRun>).spaced;
        last.text += (!last.text.endsWith(' ') && !run.text.startsWith(' ') && (sawSpace || (!own && !joined && !cjk && gap > run.size * 0.2)) ? ' ' : '') + run.text;
      } else last.text += (gap > run.size * 0.15 && !last.text.endsWith(' ') && !run.text.startsWith(' ') ? ' ' : '') + run.text;
      /* (the line's box: from the highest piece's top to the lowest one's bottom) */
      const top = Math.min(last.y, run.y), bottom = Math.max(last.y + last.h, run.y + run.h), left = Math.min(last.x, run.x), right = Math.max(last.x + last.w, run.x + run.w);
      last.x = left; last.w = right - left; last.y = top; last.h = bottom - top;
    } else { lines.push(run); lastBase = (r as Partial<CharRun>).base; }
    prev = r.text; sawSpace = false;
  }
  /* a page whose text is drawn scaled down (Chrome prints at three quarters): its sizes are as high as the lines'
     boxes, where a true size is well under the box; the size seen is three quarters */
  const ratios = lines.filter(l => l.h > 0).map(l => l.size / l.h).sort((p, q) => p - q), mid = ratios[Math.floor(ratios.length / 2)];
  if (!exact && mid > 1.1) for (const l of lines) l.size = +(l.size * 0.75).toFixed(2);
  return lines;
}

/* a run's look as a line */
function lookOf(r: PdfTextRun): Line {
  const fam = mapFont(r.font.familyName || r.font.name, r.font.monospaced), c = r.color;
  /* (bold by its name, or by its weight when its name does not say Regular: some files give a regular font a heavy
     weight) */
  const bold = /bold|black|heavy/i.test(r.font.name) || (r.font.weight >= 600 && !/regular|book|light|medium|normal/i.test(r.font.name));
  return { text: r.text, x: r.rect.origin.x, y: r.rect.origin.y, w: r.rect.size.width, h: r.rect.size.height, size: r.fontSize, family: fam, bold, italic: r.font.italic || /italic|oblique/i.test(r.font.name), color: `#${[c.red, c.green, c.blue].map(v => v.toString(16).padStart(2, '0')).join('')}` };
}

/** Lines from runs read letter by letter: runs on one baseline, near each other, in one size, are a line; its text in
 *  reading order (right to left on a line mostly in Arabic, Hebrew, Persian or Urdu), with the page's own spaces, or
 *  a word's gap where the page has none and the script is written with spaces. */
export function linesOf(runs: CharRun[]): Line[] {
  type P = { r: CharRun; at: Line; n: number };
  type L = { parts: P[]; lo: number; hi: number; size: number; x: number; x2: number };
  const ls: L[] = [], tolOf = (r: { text: string; fontSize: number }) => Math.max(r.fontSize, 1) * (RTL.test(r.text) ? 0.6 : 0.3);
  /* on one baseline (a band: Urdu's words slant), in one size, near in place */
  /* (further apart in a joined script: PDFium gives a Tamil cluster's vowel sign less width than it takes) */
  const reach = (t: string) => COMPLEX.test(t.trim().charAt(0)) ? 2.2 : 1.5;
  const fits = (q: L, base: number, size: number, x: number, x2: number, tol: number, far = 1.5) =>
    base > q.lo - tol && base < q.hi + tol && Math.abs(q.size - size) < 0.6 && x <= q.x2 + size * far && x2 >= q.x - size * far;
  runs.forEach((r, n) => {
    if (!r.text.trim()) return;
    const at = lookOf(r), tol = tolOf(r);
    const l = ls.slice(-4).reverse().find(q => fits(q, r.base, r.fontSize, at.x, at.x + at.w, tol, reach(r.text)));
    if (l) { l.parts.push({ r, at, n }); l.lo = Math.min(l.lo, r.base); l.hi = Math.max(l.hi, r.base); l.x = Math.min(l.x, at.x); l.x2 = Math.max(l.x2, at.x + at.w); }
    else ls.push({ parts: [{ r, at, n }], lo: r.base, hi: r.base, size: r.fontSize, x: at.x, x2: at.x + at.w });
  });
  /* pieces of one line read apart (Chrome draws an Arabic line's words in its own order): together again */
  for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length; j++) {
    const a = ls[i], b = ls[j];
    const t = tolOf(b.parts[0].r), far = reach(b.parts[0].r.text);
    if (!fits(a, b.lo, b.size, b.x, b.x2, t, far) && !fits(a, b.hi, b.size, b.x, b.x2, t, far)) continue;
    a.parts = [...a.parts, ...b.parts].sort((p, q) => p.n - q.n);
    a.lo = Math.min(a.lo, b.lo); a.hi = Math.max(a.hi, b.hi); a.x = Math.min(a.x, b.x); a.x2 = Math.max(a.x2, b.x2);
    ls.splice(j, 1); j = i;
  }
  return ls.map(l => {
    const all = l.parts.map(p => p.r.text).join(''), rtl = (all.match(/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/g) ?? []).length * 2 >= (all.match(/\p{L}/gu) ?? []).length && RTL.test(all);
    const order = readingOrder(l.parts.map(p => Object.assign(p.r, { at: p.at })), rtl);
    let text = '';
    order.forEach(({ r, gap, start }, i) => {
      const t = r.text;
      if (i) {
        const end = text.trimEnd().slice(-1), joined = COMPLEX.test(end) && COMPLEX.test(t.charAt(0)), cjk = CJK.test(end) || CJK.test(t.charAt(0));
        /* (the page's own spaces where it has them; between stretches, or across a wide gap as between cells, a word's gap) */
        const space = !cjk && (!joined || rtl) && gap > r.fontSize * (start ? 0.15 : 0.2) && (!r.spaced || start || gap > r.fontSize * 0.6);
        if (space && !text.endsWith(' ') && !t.startsWith(' ')) text += ' ';
      }
      text += t;
    });
    const ps = l.parts, first = order[0].r.at, top = Math.min(...ps.map(p => p.at.y)), bottom = Math.max(...ps.map(p => p.at.y + p.at.h));
    return { ...first, text: text.trim() ? text.replace(/\s+$/, '') : text, x: l.x, w: l.x2 - l.x, y: top, h: bottom - top };
  }).sort((a, b) => a.y - b.y || a.x - b.x);
}

/** A cover hiding the line and a text frame repeating it, ready to edit. */
export function lineCopy(l: Line, fill = '#FFFFFF') {
  const pad = l.size * 0.12;
  /* (the font names in single quotes: the style sits in a double-quoted attribute) */
  const style = `margin:0;line-height:1;font-family:${cssStack(l.family).replace(/"/g, "'")};font-size:${+l.size.toFixed(2)}px;color:${l.color};${l.bold ? 'font-weight:700;' : ''}${l.italic ? 'font-style:italic;' : ''}white-space:pre-wrap`;
  // with line-height 1 the baseline sits about 0.82 of the size below the top for most fonts
  const top = l.y + l.h - l.size * 0.22 - l.size * 0.82;
  return {
    cover: { id: uid('CV:'), x: l.x - pad, y: l.y - pad, w: l.w + 2 * pad, h: l.h + 2 * pad, fill },
    frame: { id: uid('TF:'), x: l.x, y: top, w: Math.max(l.w * 1.15 + 6, 40), h: 20, html: `<p data-style="pdf" style="${style}">${esc(l.text)}</p>` },
  };
}

const FONT_ALIASES: Record<string, string> = {
  arialmt: 'Arial', arial: 'Arial', helvetica: 'Arial', helveticaneue: 'Arial', timesnewromanpsmt: 'Times New Roman', timesnewroman: 'Times New Roman', times: 'Times New Roman', 'times-roman': 'Times New Roman',
  courier: 'Courier New', couriernewpsmt: 'Courier New', calibri: 'Calibri', cambria: 'Cambria', verdana: 'Verdana', tahoma: 'Tahoma', georgia: 'Georgia', segoeui: 'Segoe UI', consolas: 'Consolas',
};
let familiesCache: FontFamily[] = [];
/** The font families found so far (bundled and installed). */
export const knownFamilies = () => familiesCache;
void listFamilies().then(f => { familiesCache = f; }).catch(() => {});
export function mapFont(name: string, mono: boolean): string {
  const clean = name.replace(/^[A-Z]{6}\+/, '').replace(/[,-](Bold|Italic|BoldItalic|Regular|Oblique|BoldOblique|Semibold|Light).*$/i, '').replace(/(MT|PS|PSMT)$/, '').trim();
  const key = clean.toLowerCase().replace(/[\s_]/g, '');
  const want = FONT_ALIASES[key] ?? clean;
  const hit = familiesCache.find(f => f.family.toLowerCase() === want.toLowerCase()) ?? familiesCache.find(f => f.family.toLowerCase().replace(/\s/g, '') === key);
  if (hit) return hit.family;
  return mono ? 'Noto Sans Mono' : /times|serif|roman|garamond|georgia|cambria|minion|book/i.test(clean) ? 'Noto Serif' : 'Noto Sans';
}
