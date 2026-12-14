/* A page's text as it reads. The page engine's own text is quick, but in the Indic scripts, Burmese and Khmer it can
   give parts of a word twice ("पुनपुर् र्अपि" for "पुनर् अपि", Chrome's PDFs) or in the order they are drawn. Pages
   in those scripts are read letter by letter instead (text-chars.ts, as Edit PDF text does), and the engine's text is
   kept for everything else and whenever the careful reading cannot be made. */
import { renderer } from '../app/state';
import type { Line } from './pdf-lines';
import type { Renderer } from '../engine/pdfium';

/* scripts the engine's text is not trusted in */
export const CAREFUL = /[ऀ-෿က-႟ក-៿]/;

/** The lines read letter by letter, top to bottom; null when they cannot be read so. */
export async function carefulLines(docKey: string, page: number, r: Renderer = renderer): Promise<Line[] | null> {
  try {
    if (!r.fileOf(docKey)) return null;
    const lines = await (await import('./pdf-lines')).pageLines(docKey, page, r);
    return lines.length ? lines : null;
  } catch { return null; }
}

/** The lines as text: one line each, a space between pieces of one line that sit side by side. */
export function linesText(lines: Line[]): string { return linesPlaced(lines).text; }
/** The same, with where each line's words start in it. */
export function linesPlaced(lines: Line[]): { text: string; at: Map<Line, number> } {
  const rows: Line[][] = [];
  for (const l of [...lines].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2) || a.x - b.x)) {
    const row = rows[rows.length - 1], mid = l.y + l.h / 2;
    if (row && Math.abs(row[0].y + row[0].h / 2 - mid) < Math.max(row[0].h, l.h) * 0.4) row.push(l); else rows.push([l]);
  }
  const at = new Map<Line, number>();
  let text = '';
  rows.forEach((r, k) => r.sort((a, b) => a.x - b.x).forEach((l, j) => { text += j ? ' ' : k ? '\n' : ''; at.set(l, text.length); text += l.text.trim(); }));
  return { text, at };
}

/** A page's text: the engine's, or read letter by letter on a page in a script the engine misreads. With `eye`, the
 *  lines whose letters the file stores wrongly are read as they show (copying a page, reading it aloud; too slow for
 *  searching every page); `start` is called before the first of them. */
export async function pageTextRead(docKey: string, page: number, eye = false, start?: () => void, r: Renderer = renderer): Promise<string> {
  const raw = await r.pageText(docKey, page);
  if (!CAREFUL.test(raw)) return raw;
  const lines = await carefulLines(docKey, page, r);
  if (!lines) return raw;
  return linesText(eye ? await (await import('./line-eye')).readByEye(docKey, page, lines, start).catch(() => lines) : lines);
}
