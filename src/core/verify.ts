// Checked saving: a file about to replace the one open is first opened and drawn, so a change that went wrong (a page
// lost, a page that no longer opens, a page changed that should not have been) is caught before it is kept.
// Every page counts (PB-A01): in a file with more pages than are drawn at once, each page is first compared object for
// object (same-page.ts). A page that is the same there is the same page; every other one is drawn.
import { notProven } from './same-page';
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
    /* (each colour on its own, and how see-through it is: red and a green as dark as it are not alike, PB-A02) */
    if (Math.abs(a.data[i] - b.data[i]) > 40 || Math.abs(a.data[i + 1] - b.data[i + 1]) > 40 || Math.abs(a.data[i + 2] - b.data[i + 2]) > 40 || Math.abs(a.data[i + 3] - b.data[i + 3]) > 40) { n++; const p = i / 4; piece[Math.floor(Math.floor(p / a.width) / H) * across + Math.floor((p % a.width) / W)]++; }
  }
  return piece.some(k => k > W * H * 0.16) ? 1 : n / (a.data.length / 4);
}

/** At most `limit` of them, spread from the first to the last. */
const spread = <T>(all: T[], limit: number): T[] => (all.length <= limit ? all : Array.from({ length: limit }, (_, k) => all[Math.round((k * (all.length - 1)) / (limit - 1))]));

/* the longest the pages past the first few are drawn for: a save is not held up for minutes by a file of thousands of
   pages, every one of them written anew */
const REST_MS = 20_000;
/** The pages to draw at once (at most `limit`, spread over the file), and those to draw after them: every page not
 *  proven to be the one it was. With all of them proven, a few are drawn all the same. */
async function toDraw(before: Uint8Array, after: Uint8Array, pairs: [number, number][], limit: number) {
  if (pairs.length <= limit) return { pick: pairs, rest: [] };
  const open = await notProven(before, after, pairs), pick = spread(open.length ? open : pairs, limit), now = new Set(pick);
  return { pick, rest: open.filter(p => !now.has(p)) };
}
/** The first of `rest` that does not look (or, with `words`, read) as it did; one page of each file in memory at a time. */
async function firstApart(renderer: Drawer, before: Uint8Array, after: Uint8Array, rest: [number, number][], scale: number, words: boolean, left: (pages: number) => boolean = () => false): Promise<{ page: number; look: boolean } | null> {
  if (!rest.length) return null;
  const end = Date.now() + REST_MS;
  let blind = 0;
  return renderer.withDoc(before, (ea, da) => renderer.withDoc(after, async (eb, db) => {
    for (const [at, [i, j]] of rest.entries()) {
      /* what was not looked at is never passed over without a word */
      if (left(rest.length - at)) return null;
      if (Date.now() > end) { unchecked(rest.length - at + blind); return null; }
      let was: Px, now: Px;
      /* a page that could not be drawn before either says nothing against the change, nor for it: it is counted as one
         not compared (PB-S11) */
      try { was = await renderer.pixels(ea, da as never, i, scale); } catch { blind++; continue; }
      try { now = await renderer.pixels(eb, db as never, j, scale); } catch { return { page: j, look: true }; }
      if (apart(was, now) > 0.002) return { page: j, look: true };
      if (words && lost([await wordsOf(ea, da, i)], [await wordsOf(eb, db, j)]) >= 0) return { page: j, look: false };
    }
    if (blind) unchecked(blind);
    return null;
  }));
}
/** Told how many pages a check did not get to (set by the app, which says it; not in tests). */
let unchecked: (pages: number) => void = () => {};
export const onUnchecked = (f: typeof unchecked) => { unchecked = f; };
const looksOther = (page: number) => t('page {n} came out looking different', { n: page + 1 });
const readsOther = (page: number) => t('the words of page {n} came out different', { n: page + 1 });

/** Why a change's result cannot be kept, or null when it can: it has `pages` pages, and each pair [old, new] in
 *  `pairs` (a page moved, or kept where it was) looks as it did (`limit`: how many are drawn at once). */
export async function checkPairs(renderer: Drawer, before: Uint8Array, after: Uint8Array, pages: number, pairs: [number, number][], limit = 8, stop?: AbortSignal): Promise<string | null> {
  const { pick, rest } = await toDraw(before, after, pairs, limit);
  /* told to stop (its caller waits no longer): the pages not yet compared are said once, and no more are drawn */
  let todo = pick.length + rest.length;
  const left = (n: number) => { todo = n; return !!stop?.aborted; };
  const tell = () => { if (todo && stop?.reason !== 'cancelled') unchecked(todo); };
  if (stop?.aborted) tell(); else stop?.addEventListener('abort', tell, { once: true });
  let now: Px[] = [], was: Px[] = [];
  const said: (string | null)[] = [], says: (string | null)[] = [];
  const old = () => renderer.withDoc(before, async (e, doc) => { const out: Px[] = []; for (const [i] of pick) { out.push(await renderer.pixels(e, doc as never, i, 0.3)); said.push(await wordsOf(e, doc, i)); } return out; });
  try {
    const n = await renderer.withDoc(after, async (e, doc) => { for (const [, j] of pick) { now.push(await renderer.pixels(e, doc as never, j, 0.3)); says.push(await wordsOf(e, doc, j)); } return doc.pages.length; });
    if (n !== pages) return t('the result had {n} pages, not {m}', { n, m: pages });
  } catch {
    /* the result cannot be drawn: a fault of the change only when the file before it can be */
    try { await old(); } catch { if (!stop?.aborted) unchecked(todo); todo = 0; return null; }
    return t('the saved file did not open');
  }
  try { was = await old(); } catch { if (!stop?.aborted) unchecked(todo); todo = 0; return null; }
  const k = pick.findIndex((_, x) => apart(was[x], now[x]) > 0.002);
  const w = lost(said, says);
  now = []; was = [];
  if (k >= 0) return looksOther(pick[k][1]);
  if (w >= 0) return readsOther(pick[w][1]);
  const more = await firstApart(renderer, before, after, rest, 0.3, true, left).catch(() => { if (!stop?.aborted) unchecked(todo); return null; });
  left(0);
  return more ? (more.look ? looksOther : readsOther)(more.page) : null;
}

/** Why `after` cannot replace `before`, or null when it can: it opens, has `pages` pages, and the pages listed in
 *  `same` look as they did (`limit`: how many are drawn at once; small, to keep saving quick). `words`: their words are the same too (not where old words were taken out on purpose). */
export async function checkCandidate(renderer: Drawer, before: Uint8Array, after: Uint8Array, pages: number, same: number[], words = true, limit = 12): Promise<string | null> {
  let shots: Px[] = [];
  const said: (string | null)[] = [], says: (string | null)[] = [];
  const todo = await toDraw(before, after, same.map(i => [i, i] as [number, number]), limit), pick = todo.pick.map(p => p[0]);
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
    const bad = k >= 0 || lost(said, says) >= 0 ? pick[k >= 0 ? k : lost(said, says)] : (await firstApart(renderer, before, after, todo.rest, 0.4, words))?.page;
    if (bad !== undefined) return t('page {n} changed though nothing was done to it', { n: bad + 1 });
  } catch { /* the file as it was cannot be drawn: nothing to compare with, which is said */ unchecked(todo.pick.length + todo.rest.length); }
  finally { shots = []; }
  return null;
}
