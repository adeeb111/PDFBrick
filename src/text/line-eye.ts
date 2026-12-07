// A line of a page read by eye: the page drawn sharp, the line cut out of it, and the offline reader (OCR) set on it.
// For lines whose letters a PDF stores wrongly and that could not be put right from its fonts.
import { renderer } from '../app/state';
import type { Line } from './pdf-lines';

/** The reader's language for each line of a page that must be read by eye, by the line's place in `lines`. */
export async function linesForEye(lines: Line[]): Promise<Map<number, string>> {
  const I = await import('./indic-ocr'), R = await import('./repair');
  const broken = I.brokenIndic(lines.filter(l => !l.eye).map(l => l.text)), whole = lines.map(l => l.text).join('\n'), out = new Map<number, string>();
  lines.forEach((l, i) => {
    const lang = I.ocrLangOf(l.text, whole);
    if (lang && ((broken && /[ऀ-෿]/.test(l.text)) || l.eye || R.needsEye(l.text, l.unmapped))) out.set(i, lang);
  });
  return out;
}

/** A page as shown, drawn sharp enough to read small letters (about 216 dots an inch); null when it cannot be. */
export async function sharpPage(docKey: string, page: number): Promise<HTMLImageElement | null> {
  const img = new Image();
  try { img.src = await renderer.page(docKey, page, 3); await img.decode(); } catch { return null; }
  return img.naturalWidth ? img : null;
}

/** One line read from such a picture of its page (`pageW`: the page's width in points; `all`: the page's lines). */
export async function readLine(img: HTMLImageElement, pageW: number, l: Line, lang: string, all: Line[] = []): Promise<string> {
  const k = img.naturalWidth / pageW, pad = l.h * 0.3;
  const x = Math.max(0, (l.x - pad) * k), y = Math.max(0, (l.y - pad) * k), w = Math.min(img.naturalWidth - x, (l.w + 2 * pad) * k), h = Math.min(img.naturalHeight - y, (l.h + 2 * pad) * k);
  /* (letters as high as the language's reader reads best: about 48 pixels) */
  const I = await import('./indic-ocr'), up = Math.max(0.5, Math.min(4, I.letterPx(lang) / Math.max(1, l.h * k)));
  /* (with a white margin round it, as the reader likes; and the marks of the lines above and below that the crop
     catches whited out, which it would read into this line's words) */
  const m = Math.round(l.h * k * up * 0.5), c = document.createElement('canvas'); c.width = Math.round(w * up) + 2 * m; c.height = Math.round(h * up) + 2 * m;
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high';
  g.drawImage(img, x, y, w, h, m, m, c.width - 2 * m, c.height - 2 * m);
  const band = { x: 0, y: (l.y * k - y) * up + m, w: c.width, h: l.h * k * up };
  /* (only as near as the next line comes: signs above and below the letters can stand outside the line's own box) */
  const beside = all.filter(o => o !== l && o.x < l.x + l.w && o.x + o.w > l.x), mid = l.y + l.h / 2, near = 0.08;
  const above = beside.filter(o => o.y + o.h / 2 < mid - l.h * 0.4).map(o => l.y - (o.y + o.h)), below = beside.filter(o => o.y + o.h / 2 > mid + l.h * 0.4).map(o => o.y - (l.y + l.h));
  const room = (gaps: number[]) => (all.length ? Math.max(near, Math.min(0.3, (Math.min(Infinity, ...gaps) / l.h) * 0.6)) : near);
  g.fillRect(0, 0, c.width, Math.max(0, band.y - band.h * room(above))); g.fillRect(0, band.y + band.h * (1 + room(below)), c.width, c.height);
  const [text] = await I.readBoxes(c, [band], lang, 0, true);
  return text.trim();
}

/** A page's lines, with those that must be read by eye read so; one that cannot be keeps the file's letters. `start` is
 *  called before the first is read (it takes a moment). */
export async function readByEye(docKey: string, page: number, lines: Line[], start?: () => void): Promise<Line[]> {
  const eye = await linesForEye(lines);
  if (!eye.size) return lines;
  start?.();
  const img = await sharpPage(docKey, page), width = renderer.widthOf(docKey, page);
  if (!img || !width) return lines;
  const out = [...lines];
  for (const [i, lang] of eye) { const text = await readLine(img, width, lines[i], lang, lines).catch(() => ''); if (text) out[i] = { ...lines[i], text }; }
  return out;
}
