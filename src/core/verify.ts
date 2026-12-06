// Checked saving: a file about to replace the one open is first opened and drawn, so a change that went wrong (a page
// lost, a page that no longer opens, a page changed that should not have been) is caught before it is kept.
import { t } from '../i18n/i18n';

type Px = { data: Uint8ClampedArray; width: number; height: number };
type Drawer = { withDoc<T>(bytes: Uint8Array, fn: (e: never, doc: { pages: unknown[] }) => Promise<T>): Promise<T>; pixels(e: never, doc: never, index: number, scale: number): Promise<Px> };

/* the share of pixels more than a little apart (anti-aliasing moves edges by a few levels) */
function apart(a: Px, b: Px): number {
  if (a.width !== b.width || a.height !== b.height) return 1;
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const ga = (a.data[i] * 77 + a.data[i + 1] * 150 + a.data[i + 2] * 29) >> 8, gb = (b.data[i] * 77 + b.data[i + 1] * 150 + b.data[i + 2] * 29) >> 8;
    if (Math.abs(ga - gb) > 40) n++;
  }
  return n / (a.data.length / 4);
}

/** Why `after` cannot replace `before`, or null when it can: it opens, has `pages` pages, and the pages listed in
 *  `same` look as they did (at most `limit` of them drawn, small, to keep saving quick). */
export async function checkCandidate(renderer: Drawer, before: Uint8Array, after: Uint8Array, pages: number, same: number[], limit = 12): Promise<string | null> {
  let shots: Px[] = [];
  const pick = same.slice(0, limit);
  try {
    const n = await renderer.withDoc(after, async (e, doc) => {
      for (const i of pick) shots.push(await renderer.pixels(e, doc as never, i, 0.4));
      return doc.pages.length;
    });
    if (n !== pages) return t('the saved file had {n} pages, not {m}', { n, m: pages });
  } catch { return t('the saved file did not open'); }
  if (!pick.length) return null;
  try {
    const was = await renderer.withDoc(before, async (e, doc) => { const out: Px[] = []; for (const i of pick) out.push(await renderer.pixels(e, doc as never, i, 0.4)); return out; });
    const k = pick.findIndex((_, j) => apart(was[j], shots[j]) > 0.002);
    if (k >= 0) return t('page {n} changed though nothing was done to it', { n: pick[k] + 1 });
  } catch { /* the file as it was cannot be drawn: nothing to compare with */ }
  finally { shots = []; }
  return null;
}
