// Checked saving: a file about to replace the one open is first opened and drawn, so a change that went wrong (a page
// lost, a page that no longer opens, a page changed that should not have been) is caught before it is kept.
import { t } from '../i18n/i18n';

type Px = { data: Uint8ClampedArray; width: number; height: number };
/* a page's words, without the spaces; null where the engine gives none (it is then not compared) */
async function wordsOf(e: unknown, doc: unknown, i: number): Promise<string | null> {
  const f = (e as { extractText?: (d: unknown, p: number[]) => { toPromise(): Promise<string> } })?.extractText;
  if (!f) return null;
  try { return (await f.call(e, doc, [i]).toPromise()).replace(/\s+/g, ''); } catch { return null; }
}
/* a page can look the same and have lost the words behind it (what is searched, copied and read aloud); a page whose
   words could be read before and cannot now has lost them too */
const lost = (was: (string | null)[], now: (string | null)[]) => was.findIndex((w, i) => w !== null && w !== now[i] && (now[i] !== null || w !== ''));

type Drawer = { withDoc<T>(bytes: Uint8Array, fn: (e: never, doc: { pages: unknown[] }) => Promise<T>): Promise<T>; pixels(e: never, doc: never, index: number, scale: number): Promise<Px> };

/* the share of pixels more than a little apart (anti-aliasing moves edges by a few levels) */
function apart(a: Px, b: Px): number {
  if (a.width !== b.width || a.height !== b.height) return 1;
  let n = 0;
  /* (small pieces of the page are counted on their own too: one changed line of small text is little of a whole page,
     and most of the pieces it is in) */
  const W = 16, H = 8, across = Math.ceil(a.width / W), piece = new Uint16Array(across * Math.ceil(a.height / H));
  for (let i = 0; i < a.data.length; i += 4) {
    const ga = (a.data[i] * 77 + a.data[i + 1] * 150 + a.data[i + 2] * 29) >> 8, gb = (b.data[i] * 77 + b.data[i + 1] * 150 + b.data[i + 2] * 29) >> 8;
    if (Math.abs(ga - gb) > 40) { n++; const p = i / 4; piece[Math.floor(Math.floor(p / a.width) / H) * across + Math.floor((p % a.width) / W)]++; }
  }
  return piece.some(k => k > W * H * 0.16) ? 1 : n / (a.data.length / 4);
}

/** At most `limit` of them, spread from the first to the last. */
const spread = <T>(all: T[], limit: number): T[] => (all.length <= limit ? all : Array.from({ length: limit }, (_, k) => all[Math.round((k * (all.length - 1)) / (limit - 1))]));

/** Why a change's result cannot be kept, or null when it can: it has `pages` pages, and each pair [old, new] in
 *  `pairs` (a page moved, or kept where it was) looks as it did (at most `limit` pairs drawn, spread over the file). */
export async function checkPairs(renderer: Drawer, before: Uint8Array, after: Uint8Array, pages: number, pairs: [number, number][], limit = 8): Promise<string | null> {
  const pick = spread(pairs, limit);
  let now: Px[] = [], was: Px[] = [];
  const said: (string | null)[] = [], says: (string | null)[] = [];
  const old = () => renderer.withDoc(before, async (e, doc) => { const out: Px[] = []; for (const [i] of pick) { out.push(await renderer.pixels(e, doc as never, i, 0.3)); said.push(await wordsOf(e, doc, i)); } return out; });
  try {
    const n = await renderer.withDoc(after, async (e, doc) => { for (const [, j] of pick) { now.push(await renderer.pixels(e, doc as never, j, 0.3)); says.push(await wordsOf(e, doc, j)); } return doc.pages.length; });
    if (n !== pages) return t('the result had {n} pages, not {m}', { n, m: pages });
  } catch {
    /* the result cannot be drawn: a fault of the change only when the file before it can be */
    try { await old(); } catch { return null; }
    return t('the saved file did not open');
  }
  try { was = await old(); } catch { return null; }
  const k = pick.findIndex((_, x) => apart(was[x], now[x]) > 0.002);
  const w = lost(said, says);
  try { return k >= 0 ? t('page {n} came out looking different', { n: pick[k][1] + 1 }) : w >= 0 ? t('the words of page {n} came out different', { n: pick[w][1] + 1 }) : null; } finally { now = []; was = []; }
}

/** Why `after` cannot replace `before`, or null when it can: it opens, has `pages` pages, and the pages listed in
 *  `same` look as they did (at most `limit` of them drawn, spread over the file, small, to keep saving quick). `words`: their words are the same too (not where old words were taken out on purpose). */
export async function checkCandidate(renderer: Drawer, before: Uint8Array, after: Uint8Array, pages: number, same: number[], words = true, limit = 12): Promise<string | null> {
  let shots: Px[] = [];
  const said: (string | null)[] = [], says: (string | null)[] = [];
  const pick = spread(same, limit);
  try {
    const n = await renderer.withDoc(after, async (e, doc) => {
      for (const i of pick) { shots.push(await renderer.pixels(e, doc as never, i, 0.4)); says.push(words ? await wordsOf(e, doc, i) : null); }
      return doc.pages.length;
    });
    if (n !== pages) return t('the saved file had {n} pages, not {m}', { n, m: pages });
  } catch { return t('the saved file did not open'); }
  if (!pick.length) return null;
  try {
    const was = await renderer.withDoc(before, async (e, doc) => { const out: Px[] = []; for (const i of pick) { out.push(await renderer.pixels(e, doc as never, i, 0.4)); said.push(words ? await wordsOf(e, doc, i) : null); } return out; });
    const k = pick.findIndex((_, j) => apart(was[j], shots[j]) > 0.002);
    if (k >= 0 || lost(said, says) >= 0) return t('page {n} changed though nothing was done to it', { n: pick[k >= 0 ? k : lost(said, says)] + 1 });
  } catch { /* the file as it was cannot be drawn: nothing to compare with */ }
  finally { shots = []; }
  return null;
}
