// A PDF page's text as runs built letter by letter (text.worker.ts), for editing a PDF's text and for turning a PDF
// into Word or PowerPoint. Against the page engine's own runs: the spaces PDFium makes up inside a joined script's
// words (Bangla, Hindi, Thai…) are left out, a piece the file draws twice (Chrome's /ActualText) once, the true size
// (Chrome draws at three quarters), boxes to a fraction of a point, and each run's font by its own weight and name.
import type { PdfTextRun } from '@embedpdf/models';
import type { Char, Flat, FontRef, PageChars, Rule } from './text.worker';
import { plainLetters, mendLines, misplaced, needsEye, drawnOrder, readingOrderOf, mendWord } from '../text/repair';

/** A text run as the page engine gives it, built from the letters: its spaces are the file's (or a word's gap). */
/** base: the baseline (from the top); spaced: the page writes its own spaces between words. */
export type CharRun = PdfTextRun & { exact: true; unmapped: number; base: number; spaced: boolean };
/** A page's runs, with the upright rules drawn on it. */
export type PageRuns = CharRun[] & { rules?: Rule[]; /** the rules drawn across it, between a table's rows */ across?: Flat[];
  /** a turned page (read in its own space): quarter turns clockwise, and its size unturned */
  turn?: { rot: number; w: number; h: number };
  /** the size of the space the runs are in: the page as it shows (its crop box, not the media box), unturned */
  size?: { w: number; h: number };
  /** a page whose text lies on its side or upside down however the page is turned, read standing: how far it was turned
   *  for that (clockwise), and its size before */
  stood?: { rot: number; w: number; h: number } };

let worker: Worker | null = null, seq = 0, idle: ReturnType<typeof setTimeout> | undefined;
/* the reader holds its own PDFium (4.6 MB of code, and a heap that never shrinks after a large file): stopped after a
   minute with nothing to read, and started again by the next page that asks */
const IDLE_MS = 60_000;
/* how long one page may take before it is read the engine's way instead (generous, for a slow PC that is busy) */
const PAGE_MS = 60_000;
function rest() { clearTimeout(idle); idle = setTimeout(() => { if (!waiting.size) stop(); }, IDLE_MS); }
const waiting = new Map<number, (r: { page?: PageChars; fonts?: FontRef[]; error?: string }) => void>();
/* the reader is stopped, and started afresh for the next page; what waited for it is read the engine's way */
function stop() { for (const f of [...waiting.values()]) f({ error: 'stopped' }); waiting.clear(); worker?.terminate(); worker = null; }
function ask(key: string, page: number, bytes?: Uint8Array): Promise<{ page?: PageChars; fonts?: FontRef[]; error?: string }> {
  if (!worker) {
    worker = new Worker(new URL('./text.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = e => { const f = waiting.get(e.data.id); waiting.delete(e.data.id); f?.(e.data); if (!waiting.size) rest(); };
    worker.onerror = worker.onmessageerror = stop;
  }
  clearTimeout(idle);
  const id = ++seq, copy = bytes?.slice();
  return new Promise(res => {
    /* (a page that takes too long is read the engine's way) */
    /* (and the reader stopped: it would go on with that page, and every other would wait for it) */
    const timer = setTimeout(() => { if (waiting.delete(id)) { res({ error: 'too long' }); stop(); } }, PAGE_MS);
    waiting.set(id, r => { clearTimeout(timer); res(r); });
    worker!.postMessage({ id, key, page, bytes: copy }, copy ? [copy.buffer] : []);
  });
}

/** Lets go of a file the reader holds open (its key, or the start of its keys). */
/* (the glyph reader's module, once something was read with it: it keeps the files read last) */
let glyphMap: typeof import('../text/glyph-map') | null = null;
export function closeChars(key: string) { worker?.postMessage({ id: 0, key, page: 0, close: true }); glyphMap?.forgetGlyphs(key); }

/** The runs of one page of a file (by a key naming that file's revision), or null when they cannot be read this way
 *  (the page engine's own runs are used then). */
export async function charRunsOf(key: string, bytes: Uint8Array, page: number, /** lying text is read standing (see standing) */ stand = false): Promise<PageRuns | null> {
  if (typeof Worker === 'undefined') return null;
  try {
    let r = await ask(key, page);
    if (r.error === 'need the file') r = await ask(key, page, bytes);
    if (r.error || !r.page) return null;
    return await runsFrom(r.page, r.fonts ?? [], key, bytes, page, stand);
  } catch { return null; }
}

/** A page's letters as the file names them and, where it names them wrongly, as its fonts name them (Font Doctor). */
export async function pageLetters(key: string, bytes: Uint8Array, page: number): Promise<{ read: NonNullable<PageChars>; fonts: FontRef[]; fixed: NonNullable<PageChars> | null } | null> {
  if (typeof Worker === 'undefined') return null;
  let r = await ask(key, page);
  if (r.error === 'need the file') r = await ask(key, page, bytes);
  if (r.error || !r.page) return null;
  const fixed = doubtful(r.page) ? await byFonts(key, bytes, page, r.page).catch(() => null) : null;
  return { read: r.page, fonts: r.fonts ?? [], fixed };
}

/** How far most of a page's letters have to be turned (quarter turns clockwise) to stand upright: 0 when they do, or when
 *  no way has most of them. A letter's angle is counted the same way. */
export function lies(chars: Char[]): number {
  const n = [0, 0, 0, 0]; let all = 0;
  for (const c of chars) { if (c.gen || isSpace(c.u)) continue; all++; const q = c.angle / (Math.PI / 2); if (Math.abs(q - Math.round(q)) < 0.05) n[((Math.round(q) % 4) + 4) % 4]++; }
  const k = n.indexOf(Math.max(...n));
  return n[k] * 2 > all ? (4 - k) % 4 : 0;
}
/** Letters on a page of w by h (from the bottom left), the page turned clockwise by quarter turns. */
function standing(chars: Char[], rot: number, w: number, h: number): Char[] {
  const at = (x: number, y: number) => (rot === 1 ? [y, w - x] : rot === 2 ? [w - x, h - y] : [h - y, x]);
  return chars.map(c => { const [x1, y1] = at(c.l, c.b), [x2, y2] = at(c.r, c.t), [ox, oy] = at(c.ox, c.oy), a = c.angle + rot * Math.PI / 2;
    return { ...c, l: Math.min(x1, x2), r: Math.max(x1, x2), b: Math.min(y1, y2), t: Math.max(y1, y2), ox, oy, angle: Math.abs(a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI) < 0.02 ? 0 : a }; });
}

/** A page's runs from its letters as read (text-read.ts): the letters named from the fonts where the file names them
 *  wrongly, the page turned upright. */
export async function runsFrom(read: NonNullable<PageChars>, fonts: FontRef[], key: string, bytes: Uint8Array, page: number, stand = false): Promise<PageRuns> {
  /* (letters the file names wrongly or not at all: named from the fonts themselves, when that reads better) */
  const fixed = doubtful(read) ? await byFonts(key, bytes, page, read).catch(() => null) : null;
  /* (a turned page is read in its own space, where its words stand upright: its size there, unturned) */
  const pc = fixed ?? read, rot = ((pc.rot % 4) + 4) % 4;
  const lie = stand ? lies(pc.chars) : 0;
  if (lie) {
    const w = rot % 2 ? pc.h : pc.w, h = rot % 2 ? pc.w : pc.h, size = lie % 2 ? { w: h, h: w } : { w, h };
    return Object.assign(buildRuns({ ...pc, ...size, chars: standing(pc.chars, lie, w, h) }, fonts), { rules: [], across: [], size, stood: { rot: lie, w, h } });
  }
  const runs = buildRuns(rot % 2 ? { ...pc, w: pc.h, h: pc.w } : pc, fonts);
  /* (with the page's upright rules, which part a table's cells; and how the page is turned when shown) */
  const size = { w: rot % 2 ? pc.h : pc.w, h: rot % 2 ? pc.w : pc.h };
  return Object.assign(runs, { rules: pc.rules ?? [], across: pc.across ?? [], turn: rot ? { rot, ...size } : undefined, size });
}

/** Whether a turned page's words stand upright only as it is shown (a landscape page made by turning a portrait one,
 *  its text drawn turned; or an upside-down scan turned the right way up), so that they are read where they show: a
 *  quarter turn's lines stand on end unturned, a half turn's have their baselines at the top of their boxes. Words
 *  upright unturned (a page turned in a viewer) are read as they are. */
export function standsShown(runs: PdfTextRun[] & { turn?: { rot: number } }): boolean {
  const turn = runs.turn;
  if (!turn) return false;
  const long = runs.filter(r => r.text.trim().length >= 3);
  const wrong = (r: PdfTextRun) => turn.rot === 2 ? ((r as { base?: number }).base ?? Infinity) - r.rect.origin.y < r.rect.size.height / 2 : r.rect.size.height > r.rect.size.width;
  return long.length > 0 && long.filter(wrong).length * 2 > long.length;
}

/** A box on a turned page (its top-left space, unturned) where it shows on the page turned. */
export function shownBox(b: { x: number; y: number; w: number; h: number }, turn: { rot: number; w: number; h: number }) {
  const { w: W, h: H } = turn;
  const at = (x: number, y: number) => turn.rot === 1 ? [H - y, x] : turn.rot === 2 ? [W - x, H - y] : [y, W - x];
  const [ax, ay] = at(b.x, b.y), [bx, by] = at(b.x + b.w, b.y + b.h);
  return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) };
}

const linesIn = (pc: NonNullable<PageChars>) => pc.chars.map(c => (c.u === 13 || c.u === 10 ? '\n' : String.fromCodePoint(c.u))).join('').split('\n');
/* whether a page's text is worth checking against its fonts: it looks wrong, or it is in drawing order */
const doubtful = (pc: NonNullable<PageChars>) => badness(pc) > 0 || drawnOrder(linesIn(pc));

/* how wrong a page's text looks: signs where reading order cannot have them, lines with letters the file cannot
   name or that it names as another alphabet's */
export function badness(pc: NonNullable<PageChars>): number {
  const lines = linesIn(pc);
  if (!lines.some(l => JOINED.test(l)) && !pc.chars.some(c => c.err)) return 0;
  const mended = mendLines(lines);
  return misplaced(mended) + mended.filter(l => needsEye(l)).length * 3 + pc.chars.filter(c => c.err).length;
}

/** Finds the glyph a letter stands for, from glyph `gi` on: one of the next 8 (some are drawn without letters), else,
 *  after a longer row of such glyphs (ornaments, a line of symbols), the first one further on that stands where the
 *  letter does with the letter after it following. -1: none. */
function finder(chars: Char[], glyphs: import('../text/glyph-map').Glyph[]): (i: number, gi: number) => number {
  const near = (c: Char, g: typeof glyphs[number]) => Math.abs(g.x - c.ox) < 0.6 && Math.abs(g.y - c.oy) < 0.6;
  const within = (c: Char, from: number, n: number) => { for (let k = from; k < glyphs.length && k < from + n; k++) if (near(c, glyphs[k])) return k; return -1; };
  let places: Map<string, number[]> | null = null;
  return (i, gi) => {
    const c = chars[i], k = within(c, gi, 8);
    if (k >= 0) return k;
    if (!places) { places = new Map(); glyphs.forEach((g, j) => { const at = `${Math.round(g.x)},${Math.round(g.y)}`, l = places!.get(at); if (l) l.push(j); else places!.set(at, [j]); }); }
    let next = i + 1; while (next < chars.length && (chars[next].gen || !chars[next].obj)) next++;
    if (next >= chars.length) return -1;
    let best = -1;
    const X = Math.round(c.ox), Y = Math.round(c.oy);
    for (let x = X - 1; x <= X + 1; x++) for (let y = Y - 1; y <= Y + 1; y++) for (const j of places.get(`${x},${y}`) ?? []) if (j >= gi + 8 && (best < 0 || j < best) && near(c, glyphs[j]) && within(chars[next], j, 9) >= 0) best = j;
    return best;
  };
}

/** A page's letters named from its fonts (text/glyph-map.ts): each glyph drawn is matched to the letters PDFium gave
 *  for it (the same place, the same text object), which are put back with the font's letters for that glyph. Null
 *  when nothing could be named, or the page reads no better. */
export async function byFonts(key: string, bytes: Uint8Array, index: number, pc: NonNullable<PageChars>): Promise<NonNullable<PageChars> | null> {
  const G = glyphMap = await import('../text/glyph-map');
  const doc = await G.glyphDoc(key, bytes), glyphs = G.pageGlyphs(doc, index);
  if (!glyphs.length) return null;
  /* first whole words, where they can be known for certain; then the letters still not named */
  const words = await byWords(pc, glyphs).catch(() => null);
  if (words) pc = words;
  const fonts = [...new Set(glyphs.map(g => g.font))], letters = new Map(await Promise.all(fonts.map(async f => [f, await G.lettersOfCodes(f)] as const)));
  /* the page's letters and the glyphs walked together, both in drawing order: each glyph takes as many of PDFium's
     letters as the file's table gives it, when the first stands where the glyph does; letters of fonts not followed
     (and PDFium's made-up spaces) pass as they are */
  const out: Char[] = [];
  let changed = 0, gi = 0;
  const find = finder(pc.chars, glyphs);
  for (let i = 0; i < pc.chars.length;) {
    const c = pc.chars[i];
    if (c.gen || !c.obj) { out.push(c); i++; continue; }
    /* (a word settled already: its letters stay, and the walk goes on after its glyphs) */
    if (c.set) { out.push(c); gi = c.set; i++; continue; }
    /* (the glyph for this letter: the next one, or one a little further when some were drawn without letters) */
    const k = find(i, gi);
    if (k < 0) { out.push(c); i++; continue; }
    const g = glyphs[k]; gi = k + 1;
    let j = i + 1, n = 1;
    while (j < pc.chars.length && n < g.font.given(g.code)) { if (!pc.chars[j].gen) n++; j++; }
    const s = letters.get(g.font)?.get(g.code), grp = pc.chars.slice(i, j).filter(x => !x.gen);
    /* (only where the file's own letters are no letters: unnamed, or another alphabet's or a symbol standing for a
       shape of a script that joins; letters it does give are kept, the font's are not surer) */
    const had = grp.map(x => String.fromCodePoint(x.u)).join('');
    /* (or a sign the file gives for a shape that has none: XeLaTeX names Kannada's joined letters with the candrabindu) */
    const bad = grp.some(x => x.err) || (/[\u0590-\u0DFF\u0E00-\u0EFF]/.test(s ?? '') && /[\u00A1-\u024F\u0370-\u03FF\uE000-\uF8FF\uFFFD\u0C81]|\p{S}/u.test(had));
    if (!s || !bad) { out.push(...pc.chars.slice(i, j)); i = j; continue; }
    if (had !== s) changed++;
    const l = Math.min(...grp.map(x => x.l)), r = Math.max(...grp.map(x => x.r));
    [...s].forEach((ch, q) => out.push({ ...c, u: ch.codePointAt(0)!, err: 0, l: q ? r : l, r }));
    i = j;
  }
  if (!changed) return words;
  const next = { ...pc, chars: out };
  return badness(next) < badness(pc) ? next : words;
}

/* scripts whose words are drawn in another order than they are read */
const REORDERED = /[\u0900-\u0DFF\u1000-\u109F\u1780-\u17FF]/;
/** A page's words in the Indic scripts, Burmese and Khmer as their fonts prove them (text/prove.ts), put in place of the
 *  letters the file gives. On a page whose letters are given wrongly (Word with Vrinda or Nirmala UI), a word that
 *  cannot be proved is taken from the font's own character map when that names every shape in it; else its letters are
 *  marked as not known, so the line is read by eye. Null when nothing changed. */
async function byWords(pc: NonNullable<PageChars>, glyphs: import('../text/glyph-map').Glyph[]): Promise<NonNullable<PageChars> | null> {
  const G = await import('../text/glyph-map'), P = await import('../text/prove'), lines = linesIn(pc);
  if (!lines.some(l => REORDERED.test(l))) return null;
  const letters = lines.filter(l => REORDERED.test(l)).join('').length, drawn = drawnOrder(lines), wrong = misplaced(lines) >= Math.max(4, letters / 120) && !drawn;
  /* each glyph with the letters PDFium gives for it (from, to), both walked in drawing order */
  const spans: ([number, number] | null)[] = glyphs.map(() => null);
  let gi = 0;
  const find = finder(pc.chars, glyphs);
  for (let i = 0; i < pc.chars.length;) {
    const c = pc.chars[i];
    if (c.gen || !c.obj) { i++; continue; }
    const k = find(i, gi);
    if (k < 0) { i++; continue; }
    let j = i + 1, n = 1; const g = glyphs[k];
    while (j < pc.chars.length && n < g.font.given(g.code)) { if (!pc.chars[j].gen) n++; j++; }
    spans[k] = [i, j]; gi = k + 1; i = j;
  }
  const out: Char[][] = pc.chars.map(c => [c]), until = new Map<unknown, number>();
  let changed = 0, proved = 0, rest = performance.now();
  for (let a = 0; a < glyphs.length;) {
    const f = glyphs[a].font, whole = await G.wholeFont(f), prover = whole ? await P.proverOf(whole) : null, map = await G.lettersOfCodes(f);
    const blank = (g: typeof glyphs[number]) => map?.get(g.code) === ' ' || !!prover?.space(f.gidOf(g.code));
    if (blank(glyphs[a])) { a++; continue; }
    /* (a sign with no width of its own can stand a little past the letter it goes with) */
    const mark = (g: typeof glyphs[number]) => Math.abs(g.x2 - g.x) < g.size * 0.01;
    /* a word: glyphs of one font on one line, each where the ones before end, or set back over them (a sign) */
    let b = a + 1, end = glyphs[a].x2;
    while (b < glyphs.length && glyphs[b].font === f && !blank(glyphs[b]) && Math.abs(glyphs[b].y - glyphs[a].y) < glyphs[a].size * 0.6 && glyphs[b].x - end < glyphs[a].size * (mark(glyphs[b]) ? 0.6 : 0.14) && glyphs[b].x > end - glyphs[a].size * 1.6) { if (!mark(glyphs[b])) end = Math.max(end, glyphs[b].x2); b++; }
    const word = glyphs.slice(a, b), at = spans.slice(a, b), got = at.filter((s): s is [number, number] => !!s), set = b; a = b;
    if (!got.length) continue;
    const from = got[0][0], to = got[got.length - 1][1], own = pc.chars.slice(from, to).filter(c => !c.gen), had = own.map(c => String.fromCodePoint(c.u)).join('');
    const named = word.map(g => map?.get(g.code));
    if (!REORDERED.test(had) && !named.some(s => s && REORDERED.test(s))) continue;
    /* (Chrome gives a cluster's letters to its first shape, in reading order: nothing to put right) */
    if (!wrong && got.length < word.length) continue;
    /* (letters drawn between them that are not this word's, or ones out of order: left as they are) */
    /* (and where PDFium put a space of its own among one shape's letters, its order is not the drawing's) */
    if (got.some((s, i) => (i > 0 && s[0] < got[i - 1][1]) || pc.chars.slice(...s).some(c => c.gen)) || pc.chars.slice(from, to).some((c, i) => !c.gen && !got.some(s => from + i >= s[0] && from + i < s[1]))) continue;
    /* (a long page lets the window go on between words) */
    if (performance.now() - rest > 40) { await new Promise(r => setTimeout(r)); rest = performance.now(); }
    /* (so much work for a page and a font, no more) */
    if (prover && !until.has(prover)) until.set(prover, prover.used() + 120_000);
    let s = prover?.word(word.map(g => f.gidOf(g.code)), until.get(prover)) ?? null;
    if (s === null && wrong) {
      if (named.every(x => x && [...x].length === 1 && !/[\u094D\u09CD\u0A4D\u0ACD\u0B4D\u0BCD\u0C4D\u0CCD\u0D4D\u0DCA\u1039\u17D2]/.test(x))) { const r = readingOrderOf(named.join('')); if (!misplaced([r])) s = r; }
      if (s === null) { for (let i = from; i < to; i++) if (!pc.chars[i].gen) out[i] = [{ ...pc.chars[i], err: 1, set }]; changed++; continue; }
    }
    /* (a page in drawing order: an unproved word as the rest of the page is mended, and still for the eye) */
    const unsure = s === null && drawn && /\p{M}/u.test(had);
    if (unsure) s = mendWord(word.map((_g, i) => named[i] ?? (at[i] ? pc.chars.slice(...at[i]!).filter(c => !c.gen).map(c => String.fromCodePoint(c.u)).join('') : '')).join('')); else if (s !== null) proved++;
    if (unsure && s === had) { for (let i = from; i < to; i++) if (!pc.chars[i].gen) out[i] = [{ ...pc.chars[i], err: 1, set }]; changed++; continue; }
    if (s === null || !unsure && s.normalize('NFC') === had.normalize('NFC')) continue;
    changed++;
    /* the word's letters set out evenly over its place, in the order they are read */
    const l = Math.min(...own.map(c => c.l)), r = Math.max(...own.map(c => c.r)), lo = Math.min(...own.map(c => c.b)), hi = Math.max(...own.map(c => c.t)), ls = [...s], w = (r - l) / ls.length;
    for (let i = from; i < to; i++) out[i] = [];
    out[from] = ls.map((ch, q) => ({ ...own[0], u: ch.codePointAt(0)!, set, err: unsure ? 1 as const : 0 as const, gen: 0 as const, l: l + q * w, r: l + (q + 1) * w, b: lo, t: hi, ox: l + q * w }));
  }
  /* (none proved: the page is left to the mending of whole pages) */
  return changed && (proved || wrong) ? { ...pc, chars: out.flat() } : null;
}

/* scripts whose letters join into clusters (Indic, Thai, Lao, Myanmar, Khmer, Arabic, Hebrew, Syriac, Thaana; and
   Arabic and Hebrew stored as presentation forms) */
const JOINED = /[\u0590-\u08FF\u0900-\u0DFF\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF\uFB1D-\uFDFF\uFE70-\uFEFE]/;
/* Chinese and Japanese, and their punctuation: written without spaces made up between letters (not Korean: it
   spaces its words) */
const CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
/* a script, roughly: Arabic's blocks as one, otherwise its block of 128 */
const scriptOf = (u: number) => u >= 0x600 && u < 0x900 ? 0x600 : u >> 7;
const LATIN = -1, ALEFS = new Set([0x0627, 0x0623, 0x0625, 0x0622]);
/* the viramas of the Indic scripts and Sinhala's */
const VIRAMAS = /[\u094D\u09CD\u0A4D\u0ACD\u0B4D\u0BCD\u0C4D\u0CCD\u0D4D\u0DCA]/;
/* vowel signs drawn before their letter (Indic, Sinhala, Burmese, Khmer) */
const PRE_SIGN = /[\u093F\u09BF\u09C7\u09C8\u0A3F\u0ABF\u0B47\u0B48\u0BC6-\u0BC8\u0D46-\u0D48\u0DD9-\u0DDB\u1031\u17C1-\u17C3]/;
const isSpace = (u: number) => u === 32 || u === 0xA0 || u === 9;

/** The runs of a page from its letters: one run for each piece of one text object on one line, in one font. */
export function buildRuns(pc: NonNullable<PageChars>, fonts: FontRef[]): CharRun[] {
  /* (a letter with no text object is one PDFium made up too, as Chrome's Arabic shows: flagged or not) */
  const cs = pc.chars.map(c => c.obj === 0 && !c.gen ? { ...c, gen: 1 as const } : c);
  /* (Arabic's lam-alef drawn as one shape, its letters given alef first by LibreOffice, XeLaTeX and Chrome with some
     fonts ("دوالر"): lam first, as read. Read so, lam stands left of alef; this pair has it on alef's place or right) */
  for (let i = 0; i + 1 < cs.length; i++) {
    const a = cs[i], b = cs[i + 1];
    /* (the shape's letters are these two alone: "ﷲ" gives its four letters on one box, in reading order) */
    const same = (x?: Char) => !!x && Math.abs(x.l - a.l) < 0.01 && Math.abs(x.r - a.r) < 0.01 && x.r > x.l;
    if (ALEFS.has(a.u) && b.u === 0x0644 && b.l >= a.l - 0.01 && b.l <= a.r + 0.01 && a.r > a.l && !same(cs[i - 1]) && !(same(b) && same(cs[i + 2]))) { cs[i] = { ...b }; cs[i + 1] = { ...a }; i++; }
  }
  /* whether the page has spaces of its own (then no space is added for a gap) */
  /* (a stray one, in an address or a heading of a TeX page, where the gaps are the spaces, does not make it one) */
  const ownCount = cs.filter(c => !c.gen && c.u === 32).length, spaced = ownCount > 0 && ownCount * 50 >= cs.filter(c => c.gen && isSpace(c.u)).length;
  /* (LibreOffice draws a line's spaces apart, in a font of their own that draws no letters, all in one go: PDFium gives
     the first as the file's and makes up the rest, off their gaps. There the gaps say where words part) */
  /* (a font that draws numbers or signs draws more than spaces: a page number "1 / 2" in a grey of its own is not one) */
  const lettered = new Set(cs.filter(c => !c.gen && /[\p{L}\p{N}\p{P}\p{S}]/u.test(String.fromCodePoint(c.u))).map(c => c.font));
  const lone = cs.filter(c => !c.gen && isSpace(c.u) && !lettered.has(c.font)).length, rows = cs.filter(c => c.u === 10).length + 1;
  const madeUp = cs.filter(c => c.gen && isSpace(c.u)).length, apart = lone > 0 && lone <= rows * 1.5 && madeUp > lone;
  /* whether the file writes its own spaces between words in a joined script (Chrome, Word, LibreOffice do) */
  /* (by script: XeLaTeX writes none in Hindi though Hebrew on the same page has its own) */
  const ownSpaces = new Set<number>();
  cs.forEach((c, i) => {
    if (c.gen || !isSpace(c.u) || i === 0 || i + 1 >= cs.length) return;
    const a = String.fromCodePoint(cs[i - 1].u), b = String.fromCodePoint(cs[i + 1].u);
    if (JOINED.test(a) && JOINED.test(b)) ownSpaces.add(scriptOf(cs[i - 1].u)).add(scriptOf(cs[i + 1].u));
    /* (and between Latin or Cyrillic words: a file that spaces those spaces every script's, Chrome and Word do;
       TeX spaces none) */
    else if (/\p{L}/u.test(a) && /\p{L}/u.test(b) && !JOINED.test(a) && !JOINED.test(b) && !CJK.test(a) && !CJK.test(b)) ownSpaces.add(LATIN);
  });
  /* (a page of a joined script alone: spaced anywhere, spaced everywhere) */
  const latin = cs.some(c => !JOINED.test(String.fromCodePoint(c.u)) && !CJK.test(String.fromCodePoint(c.u)) && /\p{L}/u.test(String.fromCodePoint(c.u)));
  if (!latin && spaced) ownSpaces.add(LATIN);
  /* (by font, too: a font that draws spaces of its own has none missing) */
  const fontSpaces = new Set<number>();
  for (const c of cs) if (!c.gen && isSpace(c.u)) fontSpaces.add(c.font);
  const keep = cs.map((c, i) => {
    if (c.u === 13 || c.u === 10 || c.u === 0 || c.u === 0xFFFE && !c.gen) return false;
    if (!(c.gen && isSpace(c.u))) return true;
    /* a space PDFium made up: kept between words (a gap of a sixth of the size or more), or where either side is
       not a joined script; not inside a Bangla, Hindi or Thai word */
    let p = i - 1; while (p >= 0 && (isSpace(cs[p].u) || cs[p].u === 13 || cs[p].u === 10)) p--;
    let n = i + 1; while (n < cs.length && (isSpace(cs[n].u) || cs[n].u === 13 || cs[n].u === 10)) n++;
    if (p < 0 || n >= cs.length) return false;
    const a = cs[p], b = cs[n], size = Math.max(a.size, b.size, 1);
    const tight = [a, b].some(x => JOINED.test(String.fromCodePoint(x.u)) || CJK.test(String.fromCodePoint(x.u)));
    /* (the word before ends at its furthest letter: a sign set above or below (a nukta, a virama, the e sign) is left
       out, as XeLaTeX's end short of their letter ("केली", "বাড়িতে") or stand out past it ("पुनर् अन्तर्"); and a
       letter drawn again further back (LibreOffice's twins) does not shorten it) */
    let r = -Infinity, l = Infinity;
    /* (Indic and the like only: Arabic and Urdu letters reach over one another, their own box is the word's edge) */
    if (!RTL_LETTER.test(String.fromCodePoint(a.u))) for (let q = p; q >= 0 && q > p - 12 && !isSpace(cs[q].u) && cs[q].u !== 13 && cs[q].u !== 10 && Math.abs(cs[q].oy - a.oy) < size * 0.5; q--)
      if (cs[q].r > cs[q].l && !/\p{Mn}/u.test(String.fromCodePoint(cs[q].u))) { r = Math.max(r, cs[q].r); l = Math.min(l, cs[q].l); }
    if (!isFinite(r)) { r = a.r; l = a.l; }
    /* (a word-final virama: the nearer of its own edge and its letter's, as FreeSerif sets it inside the letter's box) */
    else if (VIRAMAS.test(String.fromCodePoint(a.u)) && a.r > a.l) { r = Math.min(r, a.r); l = Math.max(l, a.l); }
    const gap = b.l >= a.r ? b.l - (tight ? r : a.r) : a.l - b.r;
    /* (a file that writes its own spaces in these scripts has none missing: PDFium's are all made up) */
    /* (on such a page, one standing in its gap is a gap's too) */
    const inGap = lone > 0 && madeUp >= lone * 0.5 && c.l >= a.r - size * 0.15 && c.l <= b.l + size * 0.15 && gap >= size * 0.18;
    if (tight && !apart && !inGap && (fontSpaces.has(a.font) || fontSpaces.has(b.font) || ownSpaces.has(scriptOf(a.u)) || ownSpaces.has(scriptOf(b.u)) || ownSpaces.has(LATIN))) return false;
    /* (Thai, Lao, Khmer and Burmese put no spaces between words: between their letters only a wide gap that PDFium's
       space stands in, as TeX's between phrases (Chrome's boxes leave gaps that say nothing, its spaces put off them);
       beside other text, a wide gap) */
    const unspaced = [a, b].map(x => /[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF]/.test(String.fromCodePoint(x.u)));
    if (unspaced[0] && unspaced[1]) return c.l >= r - size * 0.1 && c.l <= b.l + size * 0.1 && gap >= size * 0.3;
    return gap >= size * (unspaced[0] || unspaced[1] ? 0.45 : tight ? 0.12 : 0.15);
  });
  type Piece = { text: string; l: number; r: number; b: number; t: number; sizes: number[]; font: number; obj: number; unmapped: number; oy: number; ys: number[]; turned: boolean };
  const pieces: Piece[] = [];
  let cur: Piece | null = null, lastY = NaN, last: Char | null = null;
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    if (c.u === 13 || c.u === 10) { cur = null; last = null; continue; }
    if (!keep[i]) continue;
    const ch = String.fromCodePoint(c.u), box = c.r > c.l || c.t > c.b;
    /* (a made-up space goes with the piece before it) */
    const own = !(c.gen && isSpace(c.u));
    /* (turned text, as a paper's side stamp: one piece for each text object, its letters' places along the turn) */
    const turned = Math.abs(c.angle) > 0.01;
    const newLine = own && box && !turned && !isNaN(lastY) && Math.abs(c.oy - lastY) > Math.max(1, c.size * 0.5);
    /* (a letter far from the one before, either side, starts a piece of its own: LibreOffice draws an Arabic line's
       closing stop at its far left in the middle of the line's letters) */
    const far = own && box && !turned && !!last && !isSpace(c.u) && Math.min(Math.abs(c.l - last.r), Math.abs(last.l - c.r)) > Math.max(c.size, 1) * 3;
    /* (left-to-right letters or digits drawn from the right, as a right-to-left paragraph's writer draws a word of
       them inside it: a piece each, put in their order by the line's reading) */
    const back = own && box && !turned && !!last && cur?.text.slice(-1) === String.fromCodePoint(last.u) && ltr(ch) && ltr(String.fromCodePoint(last.u)) && c.r <= last.l + Math.max(c.size, 1) * 0.2;
    if (!cur || (own && (c.obj !== cur.obj || c.font !== cur.font || (box && turned !== cur.turned))) || newLine || far || back) {
      cur = { text: '', l: Infinity, r: -Infinity, b: Infinity, t: -Infinity, sizes: [], font: c.font, obj: c.obj, unmapped: 0, oy: c.oy, ys: [], turned };
      pieces.push(cur);
    }
    cur.text += ch;
    /* (a piece's box is its letters': a space's box can reach far, as LibreOffice's do) */
    if (box && own && !isSpace(c.u)) { cur.l = Math.min(cur.l, c.l); cur.r = Math.max(cur.r, c.r); cur.b = Math.min(cur.b, c.b); cur.t = Math.max(cur.t, c.t); cur.sizes.push(c.size); cur.ys.push(c.oy); lastY = c.oy; last = c; }
    if (c.err) cur.unmapped++;
    /* (right-to-left words a piece each: a comma or a stop drawn apart can then go between them) */
    if (own && isSpace(c.u) && RTL_LETTER.test(cur.text)) cur = null;
  }
  /* a piece drawn twice at the same place (Chrome's ActualText marks): once */
  const out: Piece[] = [], paired = new Set<Piece>();
  for (const p of pieces) {
    if (!p.text.trim() || !isFinite(p.l)) { if (out.length && p.text.trim() === '' && !out[out.length - 1].text.endsWith(' ')) out[out.length - 1].text += ' '; continue; }
    /* (Chrome draws a joined cluster's marks as a small glyph of their own, above, carrying the cluster's letters again:
       the same letters, across inside a piece just before; or a small glyph mostly across one, as Thai's marks) */
    /* (on the same baseline, or just above: a value repeated in the rows of a table is not a twin) */
    const txt = p.text.trim(), near = (q: Piece) => { const z = Math.max(...q.sizes, 1); return Math.abs(p.oy - q.oy) < z * 0.5 || (p.b > q.b + z * 0.2 && p.b < q.t + z * 0.6); };
    /* (or a cluster's second glyph, a vowel sign right after it, carrying the cluster's letters again: narrow, touching) */
    const tail = (q: Piece) => q === out[out.length - 1] && q.text.trim() === txt && p.r - p.l < (q.r - q.l) * 0.6 && Math.abs(p.l - q.r) < Math.max(...q.sizes, 1) * 0.1 && JOINED.test(txt);
    /* (or a cluster with a vowel sign drawn before its letter, the sign's glyph and the letter's each carrying the
       cluster's letters, side by side: Khmer's and Burmese's e signs in Chrome; once per cluster, so "កេកេ" stays) */
    /* (a cluster of one glyph is never split so: "ကက", "កក" are written twice; nor is one drawn whole, LibreOffice's
       "কেকে") */
    const split = (q: Piece) => q === out[out.length - 1] && !paired.has(q) && q.text.trim() === txt && [...txt].length > 1 && (PRE_SIGN.test(txt) || /[\u1000-\u109F\u1780-\u17FF]/.test(txt)) && q.r - q.l < Math.max(...q.sizes, 1) * 0.75 && Math.abs(p.l - q.r) < Math.max(...q.sizes, 1) * 0.5;
    /* (or a small glyph of a cluster's marks carrying its letters again, set over the pieces just after it: Chrome's
       anusvara over "त्यांनी", "नहीं") */
    const small = (q: Piece) => q.text.trim() === txt && [...txt].length > 1 && JOINED.test(txt) && p.t - p.b < (q.t - q.b) * 0.5 && p.l >= q.l - 1 && p.r <= Math.max(...out.slice(-3).map(o => o.r)) + Math.max(...q.sizes, 1) * 0.5;
    /* (or the same cluster again, starting well inside the one just drawn: never so when written twice) */
    const inside = (q: Piece) => q === out[out.length - 1] && q.text.trim() === txt && [...txt].length > 1 && JOINED.test(txt) && p.l > q.l && p.l < q.r - Math.max(...q.sizes, 1) * 0.2 && Math.abs(p.oy - q.oy) < Math.max(...q.sizes, 1) * 0.3;
    /* (or drawn back into the gap before the piece just drawn, the same cluster as one a little before: Burmese in Chrome) */
    const last = out[out.length - 1], back = (q: Piece) => q !== last && !!last && q.text.trim() === txt && [...txt].length > 1 && /[\u1000-\u109F\u1780-\u17FF]/.test(txt) && p.l >= q.l - 1 && p.r <= last.l + Math.max(...last.sizes, 1) * 0.2 && Math.abs(p.oy - q.oy) < Math.max(...q.sizes, 1) * 0.5;
    const twin = out.slice(-3).find(q => (q.text.trim() === txt || q.text.trim().endsWith(txt)) && near(q) && (overlap(p, q) > 0.5 || across(p, q) > 0.7 || (p.t - p.b < (q.t - q.b) * 0.5 && across(p, q) > 0.4) || tail(q) || split(q) || back(q) || small(q) || inside(q)));
    if (twin && split(twin)) { paired.add(twin); twin.r = Math.max(twin.r, p.r); }
    /* (the space after a twin is the line's: kept on the piece before) */
    if (twin) { if (/\s$/.test(p.text) && out.length && !/\s$/.test(out[out.length - 1].text)) out[out.length - 1].text += ' '; continue; }
    out.push(p);
  }
  return out.map(p => {
    const f = fonts[p.font] ?? { name: '', weight: 400, italic: false, mono: false, color: [0, 0, 0] as [number, number, number] };
    const name = f.name.replace(/^[A-Z]{6}\+/, '');
    const size = p.sizes.length ? p.sizes.sort((a, b) => a - b)[Math.floor(p.sizes.length / 2)] : 0;
    return {
      text: plainLetters(p.text), rect: { origin: { x: p.l, y: pc.h - p.t }, size: { width: p.r - p.l, height: p.t - p.b } },
      font: { name, familyName: name.replace(/[,-](Bold|Italic|BoldItalic|Regular|Oblique|BoldOblique|Semibold|Light|Medium).*$/i, ''), weight: f.weight, italic: f.italic, monospaced: f.mono } as never,
      fontSize: +size.toFixed(2), color: { red: f.color[0], green: f.color[1], blue: f.color[2], alpha: 255 } as never,
      charIndex: 0, charCount: p.text.length, exact: true as const, unmapped: p.unmapped,
      base: pc.h - (p.ys.length ? p.ys.sort((a, b) => a - b)[Math.floor(p.ys.length / 2)] : p.b), spaced,
    };
  });
}

/* how much of a box's width lies within another's */
function across(a: { l: number; r: number }, b: { l: number; r: number }) {
  const w = Math.min(a.r, b.r) - Math.max(a.l, b.l), aw = a.r - a.l;
  return aw > 0 && w > 0 ? w / aw : 0;
}

/* how much of the smaller of two boxes the other covers */
function overlap(a: { l: number; r: number; b: number; t: number }, b: { l: number; r: number; b: number; t: number }) {
  const w = Math.min(a.r, b.r) - Math.max(a.l, b.l), h = Math.min(a.t, b.t) - Math.max(a.b, b.b);
  if (w <= 0 || h <= 0) return 0;
  const small = Math.min((a.r - a.l) * (a.t - a.b), (b.r - b.l) * (b.t - b.b));
  return small > 0 ? (w * h) / small : 0;
}

type Placed = { text: string; rect: { origin: { x: number }; size: { width: number } }; fontSize: number };
type Kind = 'R' | 'L' | 'D' | 'N';
const RTL_LETTER = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFE]/u;
/* a letter or digit written left to right, not of a joined script (whose signs are drawn before their letters) */
const ltr = (c: string) => /^[\p{L}\p{N}]$/u.test(c) && !JOINED.test(c) && !CJK.test(c);
/* a piece's direction by its first strong letter: right to left (Arabic, Hebrew…), left to right, digits, or neither */
function kindOf(t: string): Kind {
  for (const ch of t) {
    if (RTL_LETTER.test(ch) && /\p{L}/u.test(ch)) return 'R';
    if (/\p{L}/u.test(ch)) return 'L';
  }
  return /\p{Nd}/u.test(t) ? 'D' : 'N';
}
/* a sign that goes with the number it touches */
const SIGN = /^\s*[°%‰٪]\s*$/;
const MIRROR: Record<string, string> = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '«': '»', '»': '«' };

/** The way each line of a page reads by the margin it keeps (true: right to left), for a line mixing both ways; none
 *  where the page sets lines of one way alone against the other margin (a TeX page sets its Arabic lines on the left). */
export function marginWays<L extends { x: number; x2: number; size: number; text: string }>(lines: L[]): (l: L) => boolean | undefined {
  const left = Math.min(...lines.map(l => l.x)), right = Math.max(...lines.map(l => l.x2));
  const atL = (l: L) => l.x - left < l.size * 2, atR = (l: L) => right - l.x2 < l.size * 2;
  const only = (l: L, k: Kind) => { const ks = [...l.text].map(kindOf); return ks.includes(k) && !ks.includes(k === 'R' ? 'L' : 'R'); };
  const rOnLeft = lines.some(l => only(l, 'R') && atL(l) && !atR(l)), lOnRight = lines.some(l => only(l, 'L') && atR(l) && !atL(l));
  return l => (atR(l) && !atL(l) && !lOnRight ? true : atL(l) && !atR(l) && !rOnLeft ? false : undefined);
}

/** One line's pieces in reading order, from the order the page drew them (which is the order they are read in, a
 *  word or a letter at a time). Pieces drawn one after another, going the way their script is written, form a
 *  stretch; the stretches are put in place order and turned the way the line reads: the line's direction by its first
 *  letter, right-to-left stretches read right first, left-to-right ones (and numbers) left first, punctuation between
 *  two stretches going one way with them. With each piece, the gap before it and whether it starts a stretch; on a
 *  right-to-left stretch, brackets the page drew mirrored are turned back. */
export function readingOrder<T extends Placed>(parts: T[], hint?: boolean): { order: { r: T; text: string; gap: number; start: boolean }[]; rtl: boolean } {
  const x = (p: T) => p.rect.origin.x, x2 = (p: T) => p.rect.origin.x + p.rect.size.width;
  /* the line's way: its first letter's (a line mixing both ways: below) */
  const lead = parts.find(p => { const k = kindOf(p.text); return k === 'R' || k === 'L'; }), mixed = parts.some(p => kindOf(p.text) === 'R') && parts.some(p => kindOf(p.text) === 'L');
  let rtl = !!lead && kindOf(lead.text) === 'R';
  type U = { kind: Kind; ps: T[]; l: number; r: number };
  const units: U[] = [];
  /* going on: the next piece starts where the stretch's way leads, not far off */
  const goes = (u: U, p: T) => {
    const q = u.ps[u.ps.length - 1], left = u.kind === 'R' || (u.kind === 'N' && rtl);
    const apart = Math.max(x(p) - x2(q), x(q) - x2(p));
    return apart < p.fontSize * 3 && (left ? x2(p) <= x2(q) + 1 : x(p) >= x(q) - 1);
  };
  for (const p of parts) {
    const k = kindOf(p.text), u = units[units.length - 1];
    /* (stops and spaces go on with the stretch before them; a word or a number never joins stops before it: the stop
       closing an Arabic line is drawn before the number it follows) */
    const same = u && (k === 'N' || k === u.kind || (k === 'D' && u.kind === 'L') || (k === 'L' && u.kind === 'D'));
    if (u && same && goes(u, p)) { u.ps.push(p); u.l = Math.min(u.l, x(p)); u.r = Math.max(u.r, x2(p)); continue; }
    /* (a degree or percent sign touching a number's left goes with the number, whatever stretch it was drawn with) */
    const q = u?.ps[u.ps.length - 1];
    if (k === 'D' && q && SIGN.test(q.text) && x(p) - x2(q) >= -1 && x(p) - x2(q) < p.fontSize * 0.3) {
      u.ps.pop();
      if (u.ps.length) { u.l = Math.min(...u.ps.map(x)); u.r = Math.max(...u.ps.map(x2)); } else units.pop();
      units.push({ kind: k, ps: [q, p], l: x(q), r: x2(p) }); continue;
    }
    units.push({ kind: k, ps: [p], l: x(p), r: x2(p) });
  }
  /* (a mixed line starting with a left-to-right stretch at its right end: right to left, as an Arabic paragraph
     opening with "Microsoft Word") */
  const firstU = units.find(u => u.kind === 'R' || u.kind === 'L'), lineL = Math.min(...units.map(u => u.l)), lineR = Math.max(...units.map(u => u.r)), em = lead?.fontSize ?? 10;
  if (mixed) {
    /* (by what the line shows: words of one way at both ends; else the sentence's closing stop at one end, on the left
       in a right-to-left paragraph; else the margin the line keeps; else its first stretch, at the right end of a
       right-to-left line) */
    const byPlace = [...units].sort((a, b) => a.l + a.r - b.l - b.r), ends = byPlace.filter(u => u.kind === 'R' || u.kind === 'L');
    const pieces = [...parts].sort((a, b) => x(a) - x(b)), stop = (p: T | undefined) => !!p && /^\s*[.!?؟۔]+\s*$/.test(p.text);
    if (ends.length && ends[0].kind === ends[ends.length - 1].kind) rtl = ends[0].kind === 'R';
    else if (stop(pieces[0]) !== stop(pieces[pieces.length - 1])) rtl = stop(pieces[0]);
    else if (hint !== undefined) rtl = hint;
    else if (firstU?.kind === 'L' && lineR - firstU.r < em * 0.5 && firstU.l - lineL > em * 2) rtl = true;
  }
  /* a stop or comma drawn apart, inside a stretch's span: into it, between the words it falls between (LibreOffice
     draws an Arabic line's commas after its words) */
  for (const u of [...units]) {
    if (u.kind !== 'N' || u.ps.map(p => p.text).join('').replace(/\s/g, '').length > 2) continue;
    const mid = (u.l + u.r) / 2, host = units.find(c => c !== u && c.kind !== 'N' && c.l < mid && c.r > mid && c.ps.length > 1);
    if (!host) continue;
    const left = host.kind === 'R', at = host.ps.findIndex(p => left ? x2(p) < mid : x(p) > mid);
    host.ps.splice(at < 0 ? host.ps.length : at, 0, ...u.ps);
    units.splice(units.indexOf(u), 1);
  }
  /* in place order, left to right */
  const vis = [...units].sort((a, b) => (a.l + a.r) - (b.l + b.r));
  const strong = (u: U | undefined) => !u ? undefined : u.kind === 'D' ? 'L' : u.kind === 'N' ? undefined : u.kind;
  const side = vis.map((u, i) => {
    if (u.kind !== 'N') return strong(u)!;
    let a: U | undefined, b: U | undefined;
    for (let j = i - 1; j >= 0 && !a; j--) if (vis[j].kind !== 'N') a = vis[j];
    for (let j = i + 1; j < vis.length && !b; j++) if (vis[j].kind !== 'N') b = vis[j];
    /* (digits read as their line does for what lies between them and a word) */
    const sa = a?.kind === 'D' ? (rtl ? 'R' : 'L') : strong(a), sb = b?.kind === 'D' ? (rtl ? 'R' : 'L') : strong(b);
    return sa && sa === sb ? sa : rtl ? 'R' : 'L';
  });
  /* runs of one way, in place order; a right-to-left line reads its runs from the right */
  const runs: { dir: string; us: U[] }[] = [];
  vis.forEach((u, i) => { const r = runs[runs.length - 1]; if (r && r.dir === side[i]) r.us.push(u); else runs.push({ dir: side[i], us: [u] }); });
  if (rtl) runs.reverse();
  const ordered = runs.flatMap(r => r.dir === 'R' ? [...r.us].reverse().map(u => ({ u, dir: 'R' })) : r.us.map(u => ({ u, dir: 'L' })));
  const order: { r: T; text: string; gap: number; start: boolean }[] = [];
  let prev: U | null = null;
  for (const { u, dir } of ordered) {
    /* (in a right-to-left line the sign is read after its number, before the space that follows: "٣٠° اليوم") */
    const ps = rtl && u.kind === 'D' && u.ps.length > 1 && SIGN.test(u.ps[0].text) ? [...u.ps.slice(1), u.ps[0]] : u.ps;
    const moved = ps !== u.ps, tail = moved ? (/\s+$/.exec(ps[ps.length - 2].text)?.[0] ?? '') : '';
    ps.forEach((p, i) => {
      /* (the sign moved after its number stands at the number's left: its gap is to there) */
      const q = moved && i === ps.length - 1 ? ps[0] : i ? ps[i - 1] : null;
      const gap = q ? Math.max(x(p) - x2(q), x(q) - x2(p)) : prev ? Math.max(u.l - prev.r, prev.l - u.r) : 0;
      /* (a degree or percent sign drawn at a number's left in a right-to-left line follows it: "٣٠°") */
      let text = dir === 'R' ? p.text.replace(/[()[\]{}<>«»]/g, c => MIRROR[c]) : rtl && u.kind === 'D' ? p.text.replace(/^([°%‰٪]+)([\s\S]*)$/, '$2$1') : p.text;
      if (moved && i === ps.length - 2) text = text.replace(/\s+$/, '');
      if (moved && i === ps.length - 1) text += tail;
      order.push({ r: p, text, gap, start: !i && !!prev });
    });
    prev = u;
  }
  return { order, rtl };
}

/** Bold by a font's name, or by its weight when the name says nothing of its style: PDFium's weights are often off
 *  (an oblique font at 610, a bold one at 455, a regular one at 625). */
export function isBold(name: string, weight: number) {
  return /bold|black|heavy|semibold|demi/i.test(name) || (weight >= 700 && !/regular|book|light|medium|normal|italic|oblique|roman/i.test(name));
}

export type { Char };
