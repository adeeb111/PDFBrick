// Write's picture tools: text flowing round a picture (on the left or the right of the column), and the picture
// turned, flipped or cropped. Turning and cropping make the picture again (a PNG, or a JPEG for a photo), so what is
// saved to Word or a PDF is exactly what is shown; Ctrl+Z gives the one before.

/** How text goes round a picture: in its line (as a letter would), or the picture on the left or the right with the
 *  text flowing beside it. */
export type Wrap = 'inline' | 'left' | 'right';

export function wrapOf(img: HTMLImageElement): Wrap {
  return img.dataset.wrap === 'left' || img.dataset.wrap === 'right' ? img.dataset.wrap : 'inline';
}

export function setWrap(img: HTMLImageElement, w: Wrap) {
  /* (a floating picture read from a Word file: its wrapping is now the one chosen here) */
  delete img.dataset.fl;
  if (w === 'inline') { delete img.dataset.wrap; img.style.removeProperty('float'); img.style.removeProperty('margin'); return; }
  img.dataset.wrap = w;
  img.style.setProperty('float', w);
  img.style.setProperty('margin', w === 'left' ? '0 9px 6px 0' : '0 0 6px 9px');
}

/** The picture's width as a share of the text's width (100: the whole width). */
export function setWidth(img: HTMLImageElement, percent: number) {
  img.style.setProperty('width', `${Math.max(5, Math.min(100, Math.round(percent)))}%`);
  img.style.removeProperty('height');
}

export interface Change { rotate?: 90 | -90 | 180; flip?: 'h' | 'v'; /** shares of each side cut off: top, right, bottom, left (0 to 0.9) */ crop?: [number, number, number, number] }

/** The picture made again turned, flipped or cropped. Its shown width follows: a picture turned on its side keeps its
 *  height on the page, a cropped one the part kept. */
export async function changePicture(img: HTMLImageElement, ch: Change): Promise<boolean> {
  const src = img.getAttribute('src') ?? '';
  if (!/^data:image\/(png|jpeg|gif|webp|bmp);base64,/.test(src)) return false;
  const pic = new Image(); pic.src = src;
  try { await pic.decode(); } catch { return false; }
  const W0 = pic.naturalWidth, H0 = pic.naturalHeight;
  if (!W0 || !H0) return false;
  const [ct, cr, cb, cl] = (ch.crop ?? [0, 0, 0, 0]).map(v => Math.max(0, Math.min(0.9, v || 0)));
  if (cl + cr >= 0.95 || ct + cb >= 0.95) return false;
  const sx = Math.round(W0 * cl), sy = Math.round(H0 * ct), sw = Math.max(1, Math.round(W0 * (1 - cl - cr))), sh = Math.max(1, Math.round(H0 * (1 - ct - cb)));
  const side = ch.rotate === 90 || ch.rotate === -90;
  const c = document.createElement('canvas'); c.width = side ? sh : sw; c.height = side ? sw : sh;
  const g = c.getContext('2d'); if (!g) return false;
  g.translate(c.width / 2, c.height / 2);
  if (ch.rotate) g.rotate((ch.rotate * Math.PI) / 180);
  if (ch.flip) g.scale(ch.flip === 'h' ? -1 : 1, ch.flip === 'v' ? -1 : 1);
  g.drawImage(pic, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
  const jpeg = /^data:image\/jpeg/.test(src);
  const out = c.toDataURL(jpeg ? 'image/jpeg' : 'image/png', 0.92);
  if (!/^data:image\/(png|jpeg);base64,/.test(out)) return false;
  /* the shown size: in points when it was set so, kept in proportion to what is shown now */
  const shown = img.getBoundingClientRect(), k = shown.width && W0 ? shown.width / W0 : 0;
  const pct = /%$/.test(img.style.width) ? parseFloat(img.style.width) : 0;
  img.setAttribute('src', out);
  if (pct) img.style.setProperty('width', `${Math.max(5, Math.min(100, Math.round(pct * (c.width / W0))))}%`);
  else if (k) img.style.setProperty('width', `${Math.round(c.width * k)}px`);
  img.style.removeProperty('height');
  return true;
}
