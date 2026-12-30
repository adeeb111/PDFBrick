// Notepad++-style search across every open PDF. Plain and whole-word searches use
// PDFium (with highlight boxes); regex searches scan each page's text.
import { state, controller, renderer, refresh, type SearchHit } from '../app/state';
import { switchDoc } from '../app/actions';
import { scrollToPage, revealActiveHit } from '../workspaces/home';
import { drawings } from '../draw/store';
import { SPLIT, HYPHEN_BREAK, joinedWithMap, crossesSplit } from './split-words';
import { t as tr, locale } from '../i18n/i18n';
import { PatternRun, TooSlow, type Found } from './pattern';
import { CAREFUL, carefulLines, linesPlaced } from '../text/page-text';

let runId = 0;
/** The files the results shown (or being found) cover. */
const covered = new Set<string>();
/** The most matches listed. One more is looked for, so that it is known, and said, when there are others. */
export const MOST_HITS = 2000;
const MAX_HITS = MOST_HITS + 1;
/** How many matches there are, as it is shown: "2,000+" when the search stopped at the most it lists. */
export const hitCount = (n: number, more = state.search.more): string => `${n.toLocaleString(locale())}${more ? '+' : ''}`;
const MAX_REGEX_MS = 4000;

/** `only`: one document changed; its hits are found again and the other documents' hits are kept as they are. */
export async function runSearch(only?: string) {
  const s = state.search;
  /* (closed in the moment between a change and this search of the changed file: it stays closed) */
  if (only && !s.open) return;
  // a search of one file is not widened by a change in another (PB-R1-005); a file closed since searches them all
  if (s.scope && !controller.list().some(d => d.id === s.scope)) s.scope = null;
  if (s.scope && only && only !== s.scope) return;
  const my = ++runId;
  if (only) covered.add(only); else { covered.clear(); for (const d of controller.list()) if (!s.scope || d.id === s.scope) covered.add(d.id); }
  const kept = only ? s.hits.filter(h => h.docId !== only) : [];
  s.open = true; s.error = ''; s.hits = []; s.active = -1;
  /* the status bar too: the last search's "1 of 31 hits" goes while this one runs (PDFCORE-3) */
  if (!s.query.trim()) { s.running = false; refresh('search', 'status'); return; }
  s.running = true; refresh('search', 'status');
  const hits: SearchHit[] = [...kept];
  let run: PatternRun | null = null;
  try {
    let re: RegExp | null = null;
    if (s.regex) {
      // whole word: no letter or digit right before or after (works for C++, end. and AT&T, where \b does not)
      // ^ and $ are the start and end of a line, as in Notepad++ (each page's text is searched with its lines)
      try { re = new RegExp(s.wholeWord ? `(?<![\\p{L}\\p{N}_])(?:${s.query})(?![\\p{L}\\p{N}_])` : s.query, (s.matchCase ? 'gm' : 'gim') + (s.wholeWord ? 'u' : '')); }
      catch { throw new Error(tr('That regular expression is not valid.')); }
    }
    const started = Date.now();
    if (re) run = new PatternRun(re);
    /* (the pattern runs off the window's thread, in the time that is left) */
    const slow = () => new Error(tr('The regex search took too long and was stopped. Try a narrower pattern.'));
    const places = async (text: string): Promise<Found> => {
      const left = MAX_REGEX_MS - (Date.now() - started); if (left < 0) throw slow();
      try { return (await run!.find([text], MAX_HITS - hits.length, Math.max(500, left)))[0]; } catch (e) { throw e instanceof TooSlow ? slow() : e; }
    };
    for (const d of controller.list().filter(x => (!only || x.id === only) && (!s.scope || x.id === s.scope))) {
      const rev = controller.current(d.id);
      /* the file being searched is said while it runs: a long file takes a while (round 1, WEBSPACES-3) */
      s.at = d.name; refresh('search');
      await renderer.sync(d.id, rev.id, rev.bytes);
      // where each match sits: the page renderer searches for the matched words themselves, and a match takes the box
      // of the occurrence of those words at the same place in the page's text (the k-th one before it on the page is
      // the k-th box found), so a match is never given the box of the same letters inside another word
      const boxes = new Map<string, Promise<{ pageIndex: number; rects: { origin: { x: number; y: number }; size: { width: number; height: number } }[] }[]>>();
      const rectsAt = async (raw: string, from: number, to: number, page: number) => {
        const piece = raw.slice(from, to);
        if (!piece.trim() || piece.length > 200) return [];
        if (!boxes.has(piece)) boxes.set(piece, renderer.search(d.id, piece, { matchCase: true, wholeWord: false }).catch(() => []));
        let n = 0;
        for (let k = raw.indexOf(piece); k >= 0 && k < from; k = raw.indexOf(piece, k + piece.length)) n++;
        const onPage = (await boxes.get(piece)!).filter(r => r.pageIndex === page);
        return (onPage[n]?.rects ?? []).map(x => ({ x: x.origin.x, y: x.origin.y, w: x.size.width, h: x.size.height }));
      };
      // a match in the joined text, given back as its pieces in the page's own text (a word split by a line-end hyphen
      // is two pieces, each with its box)
      const hitAt = async (raw: string, j: { text: string; at: number[] }, i: number, len: number, p: number): Promise<SearchHit> => {
        const rects: SearchHit['rects'] = [];
        let from = j.at[i];
        for (let k = i; k < i + len; k++) {
          const end = k + 1 < i + len ? j.at[k + 1] : j.at[k] + 1;
          if (k + 1 < i + len && !/[\uFFFE-]/.test(raw.slice(j.at[k] + 1, end))) continue;
          rects.push(...await rectsAt(raw, from, j.at[k] + 1, p));
          from = end;
        }
        return { docId: d.id, page: p, before: words(j.text.slice(Math.max(0, i - 60), i), -5), match: j.text.slice(i, i + len), after: words(j.text.slice(i + len, i + len + 60), 5), rects };
      };
      if (re) {
        for (let p = 0; p < rev.pageCount && hits.length < MAX_HITS; p++) {
          const raw = await renderer.pageText(d.id, p), j = joinedWithMap(raw);
          for (const [i, len] of await places(j.text)) hits.push(await hitAt(raw, j, i, len, p));
        }
      } else {
        const res = await renderer.search(d.id, s.query, { matchCase: s.matchCase, wholeWord: s.wholeWord });
        const mine: SearchHit[] = [];
        for (const r of res.slice(0, MAX_HITS - hits.length)) {
          mine.push({
            docId: d.id, page: r.pageIndex, before: r.context.before, match: r.context.match, after: r.context.after,
            rects: r.rects.map(x => ({ x: x.origin.x, y: x.origin.y, w: x.size.width, h: x.size.height })),
          });
        }
        // the page renderer does not find a word split by a line-end hyphen ("exam-" / "ple"), so pages with such a
        // split are searched in their joined text, and only matches across a split are added
        const plainRe = new RegExp(s.wholeWord ? `(?<![\\p{L}\\p{N}_])${esc(s.query)}(?![\\p{L}\\p{N}_])` : esc(s.query), s.matchCase ? 'gu' : 'giu');
        for (let p = 0; p < rev.pageCount && hits.length + mine.length < MAX_HITS; p++) {
          const raw = await renderer.pageText(d.id, p).catch(() => '');
          /* a split is the engine's marker or a plain "-" at a line end inside a word (round 3, H9-25) */
          if (!raw.includes(SPLIT) && !HYPHEN_BREAK.test(raw)) continue;
          const j = joinedWithMap(raw, true);
          for (const m of j.text.matchAll(plainRe)) {
            const i = m.index ?? 0;
            if (!crossesSplit(raw.slice(j.at[i], j.at[i + m[0].length - 1] + 1))) continue;
            mine.push(await hitAt(raw, j, i, m[0].length, p));
          }
        }
        /* pages in the Indic scripts, Burmese and Khmer: the engine's text can repeat parts of words, so a word is
           looked for in the lines read letter by letter, and its box is its share of the line's */
        if (CAREFUL.test(s.query)) for (let p = 0; p < rev.pageCount && hits.length + mine.length < MAX_HITS; p++) {
          const raw = await renderer.pageText(d.id, p).catch(() => '');
          if (!CAREFUL.test(raw)) continue;
          const lines = await carefulLines(d.id, p);
          if (!lines) continue;
          const found = lines.flatMap(l => [...l.text.matchAll(plainRe)].map(m => ({ l, i: m.index ?? 0, n: m[0].length })));
          if (!found.length) continue;
          /* (the engine's finds in these same places go; one anywhere else on the page stays) */
          const boxOf = ({ l, i, n }: typeof found[number]) => { const len = Math.max(1, l.text.length); return { x: l.x + (l.w * i) / len, y: l.y, w: (l.w * n) / len, h: l.h }; };
          const lineAt = (r: { x: number; y: number; w: number; h: number }) => found.some(({ l }) => { const cx = r.x + r.w / 2, cy = r.y + r.h / 2; return cx > l.x - 2 && cx < l.x + l.w + 2 && cy > l.y - 2 && cy < l.y + l.h + 2; });
          for (let k = mine.length - 1; k >= 0; k--) if (mine[k].page === p && (!mine[k].rects.length || mine[k].rects.some(lineAt))) mine.splice(k, 1);
          const { text: all, at: starts } = linesPlaced(lines);
          for (const f of found) {
            const { l, i, n } = f, at = (starts.get(l) ?? 0) - (l.text.length - l.text.trimStart().length);
            mine.push({ docId: d.id, page: p, before: words(all.slice(Math.max(0, at + i - 60), at + i), -5), match: l.text.slice(i, i + n), after: words(all.slice(at + i + n, at + i + n + 60), 5),
              rects: [boxOf(f)] });
          }
        }
        mine.sort((a, b) => a.page - b.page);
        hits.push(...mine.slice(0, MAX_HITS - hits.length));
      }
      // words in PDFBrick drawings (box names, fields, line labels, notes, table cells) are searched too
      const plain = new RegExp(s.wholeWord ? `(?<![\\p{L}\\p{N}_])${esc(s.query)}(?![\\p{L}\\p{N}_])` : esc(s.query), (s.matchCase ? 'g' : 'gi') + (s.wholeWord ? 'u' : ''));
      // (once a drawing is in the PDF its words are PDF text, found above, so only unsaved drawings are added)
      /* (draw/features is loaded only then: it is not needed at startup) */
      const drawingTexts = drawings.isDirty(d.id) ? (await import('../draw/features')).drawingTexts : null;
      if (drawingTexts) for (const [pg, dp] of drawings.allPages(d.id)) for (const t of drawingTexts(dp)) {
        if (hits.length >= MAX_HITS) break;
        // every match in the text, not only the first
        for (const [i, len] of re ? await places(t.text) : [...t.text.matchAll(plain)].map(m => [m.index ?? 0, m[0].length] as const)) {
          if (!len || hits.length >= MAX_HITS) continue;
          hits.push({ docId: d.id, page: pg, drawing: true, before: words(t.text.slice(0, i), -5), match: t.text.slice(i, i + len), after: words(t.text.slice(i + len), 5), rects: [{ x: t.at.x - 4, y: t.at.y - 12, w: Math.max(24, len * 6.5), h: 16 }] });
        }
      }
      if (my !== runId) return; /* a newer search started */
    }
  } catch (e) {
    if (my === runId) s.error = (e as Error).message;
  } finally { (run as PatternRun | null)?.end(); }
  if (my !== runId) return;
  // in the order of the open documents, as a full search lists them
  if (only) { const order = new Map(controller.list().map((d, i) => [d.id, i])); hits.sort((a, b) => (order.get(a.docId) ?? 0) - (order.get(b.docId) ?? 0)); }
  /* nothing found: the pages of the file shown that hold no text at all (a scan) are counted, so it is said why */
  let bare = 0; const shown = state.activeDoc;
  if (!hits.length && !s.error && shown && covered.has(shown) && controller.list().some(d => d.id === shown)) {
    const drawn = drawings.allPages(shown);
    for (let p = 0, n = controller.current(shown).pageCount; p < n; p++) if (!drawn.has(p) && !(await renderer.pageText(shown, p).catch(() => '?')).trim()) bare++;
    if (my !== runId) return;
  }
  s.bare = bare;
  s.more = hits.length > MOST_HITS; hits.splice(MOST_HITS);
  s.hits = hits; s.running = false; s.at = undefined;
  if (hits.length) s.active = 0;
  refresh('search', 'status');
}

/** Closes the search results (Escape, wherever the focus is, or the panel's close button): a search still running is
 *  stopped, so its results never open the panel again when it finishes. */
export function closeSearch() {
  runId++;
  Object.assign(state.search, { open: false, hits: [], active: -1, running: false, error: '', at: undefined });
  refresh('search', 'pages', 'status');
}

/** Another file is shown: results of a search in one file go with that file, and a search of every open file takes in
 *  one opened since. */
export function followFile() {
  const s = state.search, id = state.activeDoc;
  if (!s.open || !s.query.trim() || !id) return;
  if (s.scope && s.scope !== id) { runId++; Object.assign(s, { open: false, hits: [], active: -1, running: false, error: '', at: undefined }); refresh('search', 'pages', 'status'); return; }
  /* (while a search runs its hits are not there yet to be kept, so it starts again) */
  if (!covered.has(id)) void runSearch(s.running ? undefined : id);
}

const esc = (q: string) => q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function words(t: string, n: number) {
  const w = t.replace(/\s+/g, ' ').trim().split(' ');
  return (n < 0 ? w.slice(n) : w.slice(0, n)).join(' ');
}

export function gotoHit(k: number) {
  const h = state.search.hits[k];
  if (!h) return;
  state.search.active = k;
  if (state.activeDoc !== h.docId) switchDoc(h.docId);
  state.currentPage = h.page;
  refresh('search', 'status', 'pages');
  requestAnimationFrame(() => requestAnimationFrame(() => { scrollToPage(h.page); setTimeout(revealActiveHit, 0); }));
}

export function stepHit(dir: 1 | -1) {
  const n = state.search.hits.length;
  if (!n) return;
  const at = state.search.active, next = (at + dir + n) % n;
  // going past the last match starts again at the first, and says so
  if (n > 1 && at >= 0 && ((dir > 0 && next === 0) || (dir < 0 && next === n - 1))) void import('../app/dom').then(m => m.toast(dir > 0 ? tr('Back to the first match.') : tr('Back to the last match.')));
  gotoHit(next);
}
