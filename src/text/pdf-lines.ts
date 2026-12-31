// The PDF's own text as lines (runs on one line joined), and an editable copy of a line: a cover over the original
// and a text frame in the closest font on top. Used by Edit PDF text and by Document Factory on a plain PDF.
import { renderer } from '../app/state';
import { shownBox } from '../engine/char-runs';
import { COMPLEX, RTL, endHyphen, linesOf, lookOf, useFamilies, type Line } from './run-lines';
import { mendPage } from './repair';
import { esc } from '../core/esc';
import { cssStack, listFamilies } from './fonts';
import { uid } from '../draw/model';
export { shownBox };
export { linesOf, mapFont, knownFamilies, type Line } from './run-lines';

void listFamilies().then(useFamilies).catch(() => {});

/** The text lines of one page of a loaded document, in page points (top-left origin). */
export async function pageLines(docKey: string, page: number): Promise<Line[]> {
  /* the letters read one by one when the file can be (text-chars.ts); else the page engine's own runs */
  const file = renderer.fileOf(docKey);
  const exact = file ? await (await import('../engine/text-chars')).charRunsOf(file.key, file.bytes, page) : null;
  if (exact) {
    const ls = linesOf(exact), turn = exact.turn;
    /* (a turned page: each line's box where it shows) */
    if (turn) for (const l of ls) Object.assign(l, shownBox(l, turn), { base: undefined });
    return ls;
  }
  const runs = await renderer.textRuns(docKey, page);
  const lines: Line[] = [];
  /* (the run before: a space at its end is the engine's own when it is not a run of its own) */
  let prev = '', sawSpace = false, prevRun: { text: string; x: number; y: number } | null = null;
  for (const r of runs) {
    if (!r.text.trim()) { sawSpace = true; continue; }
    /* (a piece the engine gives twice, at the same place: once) */
    if (prevRun && prevRun.text === r.text && Math.abs(prevRun.x - r.rect.origin.x) < 1.5 && Math.abs(prevRun.y - r.rect.origin.y) < 1.5) continue;
    prevRun = { text: r.text, x: r.rect.origin.x, y: r.rect.origin.y };
    const run = lookOf(r);
    const last = lines[lines.length - 1];
    /* runs on the same line with the same size join into one line (right to left too, for Arabic and Hebrew) */
    /* (numbers and marks in a right-to-left line go with it) */
    const rtl = !!last && RTL.test(last.text) && (RTL.test(run.text) || /^[\d\s\p{P}\p{S}]+$/u.test(run.text));
    const near = !!last && (rtl ? last.x - (run.x + run.w) < run.size * 1.5 && run.x + run.w <= last.x + last.w + 1 : run.x - (last.x + last.w) < run.size * 1.5 && run.x >= last.x);
    const sameLine = !!last && Math.abs(last.y + last.h / 2 - (run.y + run.h / 2)) < Math.max(run.size, last.size) * 0.45;
    if (last && near && sameLine && Math.abs(last.size - run.size) < 0.6) {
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
  const mended = mendPage(lines.map(l => endHyphen(l.text)));
  lines.forEach((l, i) => { l.text = mended.lines[i]; if (mended.left.has(i)) l.eye = true; });
  return lines;
}

/* where a font's baseline sits in a line as high as its size, as a share of the size: from the font's own measures */
let measure: CanvasRenderingContext2D | null | undefined;
function baselineAt(l: Line): number {
  if (measure === undefined) measure = typeof document === 'undefined' ? null : document.createElement('canvas').getContext?.('2d') ?? null;
  if (!measure) return 0.82;
  measure.font = `${l.italic ? 'italic ' : ''}${l.bold ? '700 ' : ''}100px ${cssStack(l.family)}`;
  const m = measure.measureText('x'), up = m.fontBoundingBoxAscent, down = m.fontBoundingBoxDescent;
  return up > 0 && down >= 0 ? (100 - up - down) / 200 + up / 100 : 0.82;
}

/** A cover hiding the line and a text frame repeating it, ready to edit. */
export function lineCopy(l: Line, fill = '#FFFFFF') {
  const pad = l.size * 0.12;
  /* (the font names in single quotes: the style sits in a double-quoted attribute) */
  const style = `margin:0;line-height:1;font-family:${cssStack(l.family).replace(/"/g, "'")};font-size:${+l.size.toFixed(2)}px;color:${l.color};${l.bold ? 'font-weight:700;' : ''}${l.italic ? 'font-style:italic;' : ''}white-space:pre-wrap`;
  // with line-height 1 the baseline sits about 0.82 of the size below the top for most fonts
  /* (the baseline itself when read letter by letter: a line's box then fits its letters, without the font's descent) */
  const top = (l.base ?? l.y + l.h - l.size * 0.22) - l.size * baselineAt(l);
  /* (room to type more on the line; a right-to-left line grows to the left, from its right edge) */
  const w = Math.max(l.w * 1.3 + l.size * 2, 40), x = l.rtl ? l.x + l.w - w : l.x;
  return {
    cover: { id: uid('CV:'), x: l.x - pad, y: l.y - pad, w: l.w + 2 * pad, h: l.h + 2 * pad, fill, erase: true },
    frame: { id: uid('TF:'), x, y: top, w, h: 20, html: `<p data-style="pdf"${l.rtl ? ' dir="rtl"' : ''} style="${style}${l.rtl ? ';text-align:right' : ''}">${esc(l.text)}</p>` },
  };
}

/** The line of the page's own text at a point (page units), for a click on it in Edit; not one already covered by an
 *  editable copy (its copy is what is changed then). */
export function lineAt(lines: Line[], x: number, y: number, covers: { x: number; y: number; w: number; h: number }[] = []): Line | undefined {
  const inside = (r: { x: number; y: number; w: number; h: number }, px: number, py: number, pad = 0) => px >= r.x - pad && px <= r.x + r.w + pad && py >= r.y - pad && py <= r.y + r.h + pad;
  return lines.find(l => inside(l, x, y, 1) && !covers.some(c => inside(c, l.x + l.w / 2, l.y + l.h / 2)));
}

/** An editable copy of one line keeps to one line: its box grows to the right as it is typed into, up to the page's
 *  margin, rather than wrap (" edited" typed after "Beta3" went onto a second line, and the saved page had two lines).
 *  `ed` is the box's editable text, `pageW` the page's width. The box's width now, or 0 when it is not such a copy (a
 *  line typed right to left, or one the person has made into several lines with Enter, wraps as it is). */
export function growLine(ed: HTMLElement, pageW: number): number {
  const box = ed.closest<HTMLElement>('.ork-box'), p = ed.children.length === 1 ? ed.firstElementChild as HTMLElement : null;
  if (!box || !p || p.dataset.style !== 'pdf' || p.dir === 'rtl') return 0;
  const x = parseFloat(box.style.left) || 0, w = parseFloat(box.style.width) || box.offsetWidth;
  /* (its width on one line, measured unwrapped, with the room the box keeps round its text) */
  const was = p.style.whiteSpace;
  p.style.whiteSpace = 'pre';
  const need = p.scrollWidth + Math.max(0, w - p.clientWidth) + 2;
  p.style.whiteSpace = was;
  /* (the right margin as wide as the left one, at most half an inch) */
  const most = pageW - x - Math.min(Math.max(x, 0), 36);
  if (need <= w + 0.5 || most <= w) return w;
  const to = Math.min(need, most);
  box.style.width = `${to}px`;
  return to;
}
