/* A page's text as it reads. The page engine's own text is quick, but in the Indic scripts, Burmese and Khmer it can
   give parts of a word twice ("पुनपुर् र्अपि" for "पुनर् अपि", Chrome's PDFs) or in the order they are drawn. Pages
   in those scripts are read letter by letter instead (text-chars.ts, as Edit PDF text does), and the engine's text is
   kept for everything else and whenever the careful reading cannot be made. */
import { renderer } from '../app/state';
import type { Line } from './pdf-lines';

/* scripts the engine's text is not trusted in */
export const CAREFUL = /[ऀ-෿က-႟ក-៿]/;

/** The lines read letter by letter, top to bottom; null when they cannot be read so. */
export async function carefulLines(docKey: string, page: number): Promise<Line[] | null> {
  try {
    if (!renderer.fileOf(docKey)) return null;
    const lines = await (await import('./pdf-lines')).pageLines(docKey, page);
    return lines.length ? lines : null;
  } catch { return null; }
}

/** The lines as text: one line each, a space between pieces of one line that sit side by side. */
export function linesText(lines: Line[]): string {
  const rows: Line[][] = [];
  for (const l of [...lines].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2) || a.x - b.x)) {
    const row = rows[rows.length - 1], mid = l.y + l.h / 2;
    if (row && Math.abs(row[0].y + row[0].h / 2 - mid) < Math.max(row[0].h, l.h) * 0.4) row.push(l); else rows.push([l]);
  }
  return rows.map(r => r.sort((a, b) => a.x - b.x).map(l => l.text.trim()).join(' ')).join('\n');
}

/** A page's text: the engine's, or read letter by letter on a page in a script the engine misreads. */
export async function pageTextRead(docKey: string, page: number): Promise<string> {
  const raw = await renderer.pageText(docKey, page);
  if (!CAREFUL.test(raw)) return raw;
  const lines = await carefulLines(docKey, page);
  return lines ? linesText(lines) : raw;
}
