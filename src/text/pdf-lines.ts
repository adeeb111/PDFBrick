// The PDF's own text as lines (runs on one line joined), and an editable copy of a line: a cover over the original
// and a text frame in the closest font on top. Used by Edit PDF text and by Document Factory on a plain PDF.
import { renderer } from '../app/state';
import { esc } from '../app/dom';
import { cssStack, listFamilies, type FontFamily } from './fonts';
import { uid } from '../draw/model';

export interface Line { text: string; x: number; y: number; w: number; h: number; size: number; family: string; bold: boolean; italic: boolean; color: string }

/** The text lines of one page of a loaded document, in page points (top-left origin). */
/* scripts whose letters join into clusters (the Indic ones, Thai, Lao, Myanmar, Khmer, Arabic, Hebrew) */
const COMPLEX = /[\u0590-\u06FF\u0900-\u0DFF\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF]/;
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
export async function pageLines(docKey: string, page: number): Promise<Line[]> {
  const runs = await renderer.textRuns(docKey, page);
  const lines: Line[] = [];
  /* (the run before: a space at its end is the engine's own when it is not a run of its own) */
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
    if (last && near && Math.abs(last.y + last.h / 2 - (run.y + run.h / 2)) < Math.max(run.size, last.size) * 0.45 && Math.abs(last.size - run.size) < 0.6) {
      const gap = rtl ? last.x - (run.x + run.w) : run.x - (last.x + last.w);
      /* a script whose letters join (Bangla, Hindi, Arabic, Thai…): the engine cuts its words into pieces and puts a
         space after some of them; a space between two pieces of one word is taken out, and none is added for the
         small gaps between them */
      const joined = COMPLEX.test(last.text.trimEnd().slice(-1)) && COMPLEX.test(run.text.charAt(0));
      if (joined) {
        /* (a space the file has is in the piece's width, so the next piece starts where it ends, give or take the
           point the engine rounds to; the engine's own space leaves a gap) */
        if (/\S $/.test(prev) && gap > Math.max(1.2, run.size * 0.06) && gap < run.size * 0.2) last.text = last.text.slice(0, -1);
        /* (a word's gap, wider than between pieces: a space, the file's or not) */
        last.text += ((sawSpace || gap >= run.size * 0.25) && !last.text.endsWith(' ') ? ' ' : '') + run.text;
      } else last.text += (gap > run.size * 0.15 && !last.text.endsWith(' ') && !run.text.startsWith(' ') ? ' ' : '') + run.text;
      /* (the line's box: from the highest piece's top to the lowest one's bottom) */
      const top = Math.min(last.y, run.y), bottom = Math.max(last.y + last.h, run.y + run.h), left = Math.min(last.x, run.x), right = Math.max(last.x + last.w, run.x + run.w);
      last.x = left; last.w = right - left; last.y = top; last.h = bottom - top;
    } else lines.push(run);
    prev = r.text; sawSpace = false;
  }
  /* a page whose text is drawn scaled down (Chrome prints at three quarters): its sizes are as high as the lines'
     boxes, where a true size is well under the box; the size seen is three quarters */
  const ratios = lines.filter(l => l.h > 0).map(l => l.size / l.h).sort((p, q) => p - q), mid = ratios[Math.floor(ratios.length / 2)];
  if (mid > 1.1) for (const l of lines) l.size = +(l.size * 0.75).toFixed(2);
  return lines;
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
