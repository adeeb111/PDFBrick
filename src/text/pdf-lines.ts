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
export async function pageLines(docKey: string, page: number): Promise<Line[]> {
  const runs = await renderer.textRuns(docKey, page);
  const lines: Line[] = [];
  /* (the run before: a space at its end is the engine's own when it is not a run of its own) */
  let prev = '', sawSpace = false;
  for (const r of runs) {
    if (!r.text.trim()) { sawSpace = true; continue; }
    const fam = mapFont(r.font.familyName || r.font.name, r.font.monospaced), c = r.color;
    const run: Line = { text: r.text, x: r.rect.origin.x, y: r.rect.origin.y, w: r.rect.size.width, h: r.rect.size.height, size: r.fontSize, family: fam, bold: r.font.weight >= 600 || /bold/i.test(r.font.name), italic: r.font.italic || /italic|oblique/i.test(r.font.name), color: `#${[c.red, c.green, c.blue].map(v => v.toString(16).padStart(2, '0')).join('')}` };
    const last = lines[lines.length - 1];
    // runs on the same line with the same size join into one line
    if (last && Math.abs(last.y + last.h / 2 - (run.y + run.h / 2)) < run.size * 0.3 && Math.abs(last.size - run.size) < 0.6 && run.x - (last.x + last.w) < run.size * 1.5 && run.x >= last.x) {
      const gap = run.x - (last.x + last.w);
      /* a script whose letters join (Bangla, Hindi, Arabic, Thai…): the engine cuts its words into pieces and puts a
         space after some of them; a space between two pieces of one word is taken out, and none is added for the
         small gaps between them */
      const joined = COMPLEX.test(last.text.trimEnd().slice(-1)) && COMPLEX.test(run.text.charAt(0));
      if (joined) {
        /* (its words end where the file has a space; the gaps between pieces, which the engine measures wrongly for
           joined letters, say nothing) */
        /* (a space the file has is in the piece's width, so the next piece starts where it ends; the engine's own leaves
           a small gap) */
        if (/\S $/.test(prev) && gap >= run.size * 0.05 && gap < run.size * 0.2) last.text = last.text.slice(0, -1);
        last.text += (sawSpace && !last.text.endsWith(' ') ? ' ' : '') + run.text;
      } else last.text += (gap > run.size * 0.15 && !last.text.endsWith(' ') && !run.text.startsWith(' ') ? ' ' : '') + run.text;
      last.w = run.x + run.w - last.x; last.h = Math.max(last.h, run.h);
    } else lines.push(run);
    prev = r.text; sawSpace = false;
  }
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
