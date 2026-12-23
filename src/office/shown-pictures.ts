// Pictures of Office files in kinds the page and a PDF do not take (Windows drawings, GIF, BMP, WebP, SVG). Before such a
// file is read each is drawn once as a PNG (readyPictures); the readers then show that PNG (shownAs), and saving knows it
// as the file's own picture (samePicture), so the file keeps the one it had.
import { safeUnzip } from '../formats/zip';
import { metafileUrl } from './metafile';

const keyOf = (b: Uint8Array) => { let h = 0x811c9dc5; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193); return `${b.length}:${h >>> 0}`; };
const b64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 8190) s += btoa(String.fromCharCode(...b.subarray(i, i + 8190))); return s; };
const made = new Map<string, string>(), madeOf = new Map<string, string>(); let held = 0;
const KIND = /\/media\/[^/]+\.(emf|wmf|emz|wmz|gif|bmp|webp|svg)$/i;

/** A picture's bytes as a PNG data URL, or '' when it cannot be drawn. Windows drawings are made at twice their size. */
async function drawn(name: string, b: Uint8Array): Promise<string> {
  const kind = KIND.exec(name)![1].toLowerCase(), src = /[ew]m[fz]/.test(kind) ? metafileUrl(b) : `data:image/${kind === 'svg' ? 'svg+xml' : kind};base64,${b64(b)}`; if (!src) return '';
  try {
    const im = new Image(); im.src = src; await im.decode(); const k = src.startsWith('data:image/svg') ? Math.min(2, 4000 / Math.max(im.naturalWidth, im.naturalHeight, 1)) : 1, c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
    const g = c.getContext('2d'); if (!g) return ''; g.drawImage(im, 0, 0, c.width, c.height); const out = c.toDataURL('image/png'); return out.startsWith('data:image/png;base64,') ? out : '';
  } catch { return ''; }
}
/** Draws the pictures of an Office file that need it. A file that cannot be opened is left to its reader to say so. */
export async function readyPictures(bytes: Uint8Array): Promise<void> {
  if (typeof document === 'undefined') return; let z: Record<string, Uint8Array>; try { z = safeUnzip(bytes, { want: k => KIND.test(k) }); } catch { return; }
  for (const [name, b] of Object.entries(z)) { const k = keyOf(b); if (made.has(k) || b.length > 20_000_000) continue; const png = await drawn(name, b); held += png.length; if (held > 200_000_000) { made.clear(); madeOf.clear(); held = png.length; } made.set(k, png); if (png) madeOf.set(keyOf(Uint8Array.from(atob(png.slice(22)), c => c.charCodeAt(0))), k); }
}
/** The PNG a picture is shown as, when readyPictures made one. */
export const shownAs = (b: Uint8Array | undefined): string | null => (b && made.get(keyOf(b))) || null;
/** Whether a picture written here is the file's own: the same bytes, or the PNG it is shown as. */
export function samePicture(own: Uint8Array | undefined, now: Uint8Array | undefined): boolean {
  if (!own || !now) return false; if (own.length === now.length && own.every((v, i) => v === now[i])) return true;
  return madeOf.get(keyOf(now)) === keyOf(own);
}
