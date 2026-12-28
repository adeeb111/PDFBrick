/* A page's text as it reads. The page engine's own text is quick, but in the Indic scripts, Burmese and Khmer it can
   give parts of a word twice ("पुनपुर् र्अपि" for "पुनर् अपि", Chrome's PDFs) or in the order they are drawn. Pages
   in those scripts are read letter by letter instead (text-chars.ts, as Edit PDF text does), and the engine's text is
   kept for everything else and whenever the careful reading cannot be made. */
import { renderer } from '../app/state';
import { linesText, type Line } from './run-lines';
export { linesText, linesPlaced } from './run-lines';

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

/** A page's text: the engine's, or read letter by letter on a page in a script the engine misreads. With `eye`, the
 *  lines whose letters the file stores wrongly are read as they show (copying a page, reading it aloud; too slow for
 *  searching every page); `start` is called before the first of them. */
export async function pageTextRead(docKey: string, page: number, eye = false, start?: () => void): Promise<string> {
  const raw = await renderer.pageText(docKey, page);
  if (!CAREFUL.test(raw)) return raw;
  const lines = await carefulLines(docKey, page);
  if (!lines) return raw;
  return linesText(eye ? await (await import('./line-eye')).readByEye(docKey, page, lines, start).catch(() => lines) : lines);
}
